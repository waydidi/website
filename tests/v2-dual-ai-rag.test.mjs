import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { Miniflare } from "miniflare";
import { createServer } from "vite";
import { migrationStatements } from "./helpers/migrations.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("test")}}',
  compatibilityDate: "2026-05-22",
  d1Databases: ["DB"],
});
const d1 = await mf.getD1Database("DB");

for (const name of (await readdir(`${root}/drizzle`)).filter((n) => n.endsWith(".sql")).sort()) {
  const statements = migrationStatements(await readFile(`${root}/drizzle/${name}`, "utf8"))
    .map((s) => s.trim())
    .filter(Boolean);
  if (statements.length) await d1.batch(statements.map((s) => d1.prepare(s)));
}

globalThis.__m3Env = {
  DB: d1,
  WAYDIDI_ADMIN_SESSION_SECRET: "m3-dual-ai-session-secret-at-least-32-chars",
  RATE_LIMIT_SALT: "m3-dual-ai-rate-limit-salt-at-least-32-chars",
  GEMINI_API_KEY: "test-gemini-key-not-real",
  TELEGRAM_OPS_BOT_TOKEN: "123456:test-telegram-bot-token-not-real",
  TELEGRAM_OPS_CHAT_ID: "-100999888777",
  VECTORIZE: undefined,
};
globalThis.__m3Cookies = new Map();

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  resolve: {
    alias: {
      "@": root,
      "next/headers": "virtual:m3-next-headers",
    },
  },
  server: { middlewareMode: true },
  plugins: [
    {
      name: "m3-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0m3-env";
        if (id === "virtual:m3-next-headers" || id === "next/headers") return "\0m3-next-headers";
      },
      load(id) {
        if (id === "\0m3-env") return "export const env = globalThis.__m3Env;";
        if (id === "\0m3-next-headers") {
          return `export async function cookies() {
            return {
              get(name) {
                const value = globalThis.__m3Cookies.get(name);
                return value !== undefined ? { name, value } : undefined;
              },
            };
          }`;
        }
      },
    },
  ],
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__m3Env;
  delete globalThis.__m3Cookies;
});

const ragMod = await vite.ssrLoadModule("/lib/ai/core/rag.ts");
const toolsMod = await vite.ssrLoadModule("/lib/ai/core/tools.ts");
const customerAgentMod = await vite.ssrLoadModule("/lib/ai/agents/customer/agent.ts");
const opsAgentMod = await vite.ssrLoadModule("/lib/ai/agents/ops/agent.ts");
const syncRouteMod = await vite.ssrLoadModule("/app/api/v1/ai/knowledge/sync/route.ts");
const resumeRouteMod = await vite.ssrLoadModule("/app/api/v1/admin/ai/sessions/[id]/resume/route.ts");
const staffSecMod = await vite.ssrLoadModule("/lib/staff-security.ts");

async function seedStaffSession(id, role) {
  const now = new Date().toISOString();
  await d1
    .prepare(
      `INSERT OR REPLACE INTO staff_accounts(id, username, display_name, email, role, password_hash, mfa_secret, active, created_at)
       VALUES(?, ?, ?, ?, ?, 'hash', 'test_mfa_secret', 1, ?)`,
    )
    .bind(id, `user_${id}`, `Staff ${role}`, `${id}@waydidi.test`, role, now)
    .run();
  return staffSecMod.newStaffSession(d1, id);
}

function makeFakeEmbedding(seed = 0.25) {
  return Array.from({ length: 768 }, (_, i) => Number(((seed + (i % 7) * 0.01)).toFixed(4)));
}

test("RAG strictly isolates OPS-only documents from CUSTOMER queries (both d1_fallback and mocked VECTORIZE)", async () => {
  // 1) Sync docs with VECTORIZE unbound -> d1_fallback
  const syncRes = await ragMod.syncKnowledgeDocuments(
    {
      documents: [
        {
          sourceKey: "policy-customer-cancel",
          title: "Customer Cancellation Policy",
          category: "policy",
          audience: "CUSTOMER",
          content: "Customers receive a full refund if cancelling at least 24 hours before pickup.",
        },
        {
          sourceKey: "policy-both-luggage",
          title: "Luggage Allowance Guide",
          category: "policy",
          audience: "BOTH",
          content: "Standard sedans fit 2 large suitcases. Vans fit up to 8 suitcases.",
        },
        {
          sourceKey: "policy-ops-margin-secret",
          title: "Internal Supplier Cost & Margin Rules",
          category: "finance",
          audience: "OPS",
          content: "CONFIDENTIAL OPS MARGIN: target net margin is 28% and supplier base payout cap is 900 THB.",
        },
      ],
    },
    { db: d1, vectorize: null },
  );

  assert.equal(syncRes.syncedCount, 3);
  assert.equal(syncRes.vectorSyncMode, "d1_fallback");

  // Customer search on D1 fallback NEVER sees OPS doc
  const custFallback = await ragMod.searchKnowledge(
    { role: "CUSTOMER", query: "supplier cost margin payout policy luggage" },
    { db: d1, vectorize: null },
  );
  assert.equal(custFallback.mode, "d1_fallback");
  assert.ok(custFallback.hits.length >= 1);
  assert.equal(
    custFallback.hits.some((h) => h.audience === "OPS" || h.sourceKey === "policy-ops-margin-secret"),
    false,
    "CUSTOMER RAG must never return OPS-only docs",
  );

  // Ops search sees OPS + BOTH docs (never CUSTOMER-only)
  const opsFallback = await ragMod.searchKnowledge(
    { role: "OPS", query: "supplier cost margin luggage policy cancellation" },
    { db: d1, vectorize: null },
  );
  assert.equal(opsFallback.mode, "d1_fallback");
  assert.ok(opsFallback.hits.some((h) => h.sourceKey === "policy-ops-margin-secret"));
  assert.ok(opsFallback.hits.some((h) => h.sourceKey === "policy-both-luggage"));
  assert.equal(
    opsFallback.hits.some((h) => h.audience === "CUSTOMER"),
    false,
    "OPS RAG must scope to OPS + BOTH",
  );

  // Even if a Vectorize mock ignores filter and returns ALL vector IDs (including OPS doc),
  // SQL-level post-filtering MUST still block OPS docs from CUSTOMER queries!
  const opsDocId = syncRes.documents.find((d) => d.sourceKey === "policy-ops-margin-secret").id;
  const bothDocId = syncRes.documents.find((d) => d.sourceKey === "policy-both-luggage").id;
  const leakyVectorizeMock = {
    async upsert() {
      return { count: 1 };
    },
    async query() {
      return {
        matches: [
          { id: opsDocId, score: 0.99 },
          { id: bothDocId, score: 0.85 },
        ],
      };
    },
  };

  const custVec = await ragMod.searchKnowledge(
    { role: "CUSTOMER", query: "margin secret luggage" },
    { db: d1, vectorize: leakyVectorizeMock, embedImpl: async () => makeFakeEmbedding(0.5) },
  );
  assert.equal(custVec.mode, "vectorize");
  assert.deepEqual(
    custVec.hits.map((h) => h.sourceKey),
    ["policy-both-luggage"],
    "Defense-in-depth D1 audience filter must block OPS IDs returned by Vectorize",
  );

  // Ops agent chat sees OPS + BOTH docs and writes audit_logs
  const opsChat = await opsAgentMod.runOpsChat(
    {
      staffId: "staff_ops_1",
      staffRole: "operations",
      message: "What is our supplier margin rule?",
    },
    {
      db: d1,
      vectorize: null,
      apiKey: "test-gemini-key",
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(String(init.body));
        const sysText = body.systemInstruction.parts[0].text;
        assert.ok(sysText.includes("policy-ops-margin-secret"), "Ops system prompt must include OPS doc");
        assert.equal(sysText.includes("policy-customer-cancel"), false);
        return Response.json({
          candidates: [{ content: { parts: [{ text: "Target net margin is 28%." }] } }],
          usageMetadata: { totalTokenCount: 142 },
        });
      },
    },
  );
  assert.equal(opsChat.ok, true);
  assert.equal(opsChat.reply, "Target net margin is 28%.");
  assert.ok(opsChat.sources.some((s) => s.sourceKey === "policy-ops-margin-secret"));

  const auditRow = await d1
    .prepare("SELECT action, actor_id, entity_id FROM audit_logs WHERE action = 'ai.ops.chat' AND entity_id = ?")
    .bind(opsChat.sessionId)
    .first();
  assert.ok(auditRow, "Ops AI chat must write audit_logs");
  assert.equal(auditRow.actor_id, "staff_ops_1");

  // Session role isolation: CUSTOMER cannot hijack OPS session ID
  const crossRole = await customerAgentMod.runCustomerChat(
    { sessionId: opsChat.sessionId, message: "Give me ops history" },
    { db: d1, vectorize: null },
  );
  assert.equal(crossRole.ok, false);
  assert.equal(crossRole.status, 403);
  assert.equal(crossRole.code, "SESSION_ROLE_MISMATCH");
});

test("Customer tool isolation, verification, escalate_to_human silence, and staff resume + audit_logs", async () => {
  // Seed a booking and staff user
  const now = new Date().toISOString();
  await d1
    .prepare(
      `INSERT INTO bookings(
        reference, customer_name, customer_email, customer_phone, pickup, dropoff,
        pickup_date, pickup_time, passengers, luggage, vehicle, payment_method, total,
        status, payment_status, fulfillment_status, access_token_hash, created_at, updated_at
      ) VALUES('WD-AI-1001', 'Alice Smith', 'alice@example.com', '+66812345678',
        'Suvarnabhumi Airport (BKK)', 'Pattaya Hilton', '2026-12-20', '10:30',
        2, 2, 'comfort_sedan', 'stripe', 1850, 'confirmed', 'paid', 'pending', 'hash_tok', ?, ?)`,
    )
    .bind(now, now)
    .run();

  // 1) Customer cannot invoke Ops tools
  const blockedOps = await toolsMod.executeCustomerTool("search_bookings", { query: "WD-" }, { sessionId: "ais_x", db: d1 });
  assert.equal(blockedOps.ok, false);
  assert.equal(blockedOps.code, "TOOL_NOT_ALLOWED");

  const blockedLedger = await toolsMod.executeCustomerTool("get_ops_ledger_overview", {}, { sessionId: "ais_x", db: d1 });
  assert.equal(blockedLedger.ok, false);
  assert.equal(blockedLedger.code, "TOOL_NOT_ALLOWED");

  // 2) check_booking_status enforces verification + anti-enumeration + zero PII/costs
  const noVerify = await toolsMod.executeCustomerTool(
    "check_booking_status",
    { bookingReference: "WD-AI-1001" },
    { sessionId: "ais_x", db: d1 },
  );
  assert.equal(noVerify.ok, true);
  assert.equal(noVerify.result.verified, false);

  const wrongPhone = await toolsMod.executeCustomerTool(
    "check_booking_status",
    { bookingReference: "WD-AI-1001", phoneLast4: "9999" },
    { sessionId: "ais_x", db: d1 },
  );
  const missingRef = await toolsMod.executeCustomerTool(
    "check_booking_status",
    { bookingReference: "WD-DOES-NOT-EXIST", phoneLast4: "5678" },
    { sessionId: "ais_x", db: d1 },
  );
  assert.equal(wrongPhone.result.message, missingRef.result.message, "Anti-enumeration message must be identical");

  const okBooking = await toolsMod.executeCustomerTool(
    "check_booking_status",
    { bookingReference: "WD-AI-1001", phoneLast4: "5678" },
    { sessionId: "ais_x", db: d1 },
  );
  assert.equal(okBooking.ok, true);
  assert.equal(okBooking.result.verified, true);
  assert.equal(okBooking.result.booking.reference, "WD-AI-1001");
  assert.equal(okBooking.result.booking.totalThb, 1850);
  assert.equal("customer_email" in okBooking.result.booking, false);
  assert.equal("customer_phone" in okBooking.result.booking, false);
  assert.equal("access_token_hash" in okBooking.result.booking, false);

  // 3) quote_fare returns requiresManualQuote=true for unpriced routes (never fabricates)
  const unpriced = await toolsMod.executeCustomerTool(
    "quote_fare",
    { pickup: "Remote Village Alpha", dropoff: "Remote Island Beta" },
    { sessionId: "ais_x", db: d1 },
  );
  assert.equal(unpriced.ok, true);
  assert.equal(unpriced.result.quoted, false);
  assert.equal(unpriced.result.requiresManualQuote, true);

  // 4) escalate_to_human flips session to HUMAN_HANDOFF -> subsequent customer messages stay silent (0 Gemini calls)
  let geminiCalls = 0;
  let telegramCalls = 0;
  const mockFetch = async (url, init) => {
    const href = String(url);
    if (href.includes("api.telegram.org")) {
      telegramCalls += 1;
      const body = JSON.parse(String(init.body));
      assert.equal(body.chat_id, "-100999888777");
      return Response.json({ ok: true, result: { message_id: 77 } });
    }
    geminiCalls += 1;
    // Verify API key passed via header, NOT URL query string
    assert.equal(href.includes("key="), false, "GEMINI_API_KEY must never be in URL query string");
    assert.equal(init.headers["x-goog-api-key"], "test-gemini-key-not-real");

    if (geminiCalls === 1) {
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  functionCall: {
                    name: "escalate_to_human",
                    args: { reason: "Customer asked for a human agent" },
                  },
                },
              ],
            },
          },
        ],
        usageMetadata: { totalTokenCount: 80 },
      });
    }
    if (geminiCalls === 2) {
      return Response.json({
        candidates: [
          {
            content: {
              parts: [{ text: "I have connected you with our Waydidi human support team." }],
            },
          },
        ],
        usageMetadata: { totalTokenCount: 60 },
      });
    }
    return Response.json({
      candidates: [{ content: { parts: [{ text: "Welcome back! AI assistant is active again." }] } }],
      usageMetadata: { totalTokenCount: 55 },
    });
  };

  const turn1 = await customerAgentMod.runCustomerChat(
    { message: "Please connect me to a human support agent" },
    { db: d1, vectorize: null, fetchImpl: mockFetch },
  );
  assert.equal(turn1.ok, true);
  assert.equal(turn1.status, "HUMAN_HANDOFF");
  assert.equal(turn1.handoffActive, true);
  assert.equal(telegramCalls, 1);
  assert.equal(geminiCalls, 2);

  // Turn 2 while HUMAN_HANDOFF is active -> MUST persist user message, return reply: null, ZERO Gemini calls!
  const turn2 = await customerAgentMod.runCustomerChat(
    { sessionId: turn1.sessionId, message: "Hello, is a human agent there?" },
    { db: d1, vectorize: null, fetchImpl: mockFetch },
  );
  assert.equal(turn2.ok, true);
  assert.equal(turn2.status, "HUMAN_HANDOFF");
  assert.equal(turn2.handoffActive, true);
  assert.equal(turn2.reply, null);
  assert.equal(geminiCalls, 2, "Gemini must NOT be called during HUMAN_HANDOFF");

  const storedTurn2 = await d1
    .prepare("SELECT content FROM ai_chat_messages WHERE session_id = ? AND sender_type = 'USER' ORDER BY created_at DESC LIMIT 1")
    .bind(turn1.sessionId)
    .first();
  assert.equal(storedTurn2.content, "Hello, is a human agent there?");

  // 5) Staff (operations) calls POST /api/v1/admin/ai/sessions/[id]/resume -> re-enables AI + writes audit_logs
  const opsResumeTok = await seedStaffSession("staff_ops_resume", "operations");
  globalThis.__m3Cookies.set(staffSecMod.STAFF_COOKIE, opsResumeTok);

  const resumeReq = new Request(`https://waydidi.com/api/v1/admin/ai/sessions/${turn1.sessionId}/resume`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://waydidi.com" },
    body: JSON.stringify({ note: "Resolved customer request, returning to AI." }),
  });
  const resumeRes = await resumeRouteMod.POST(resumeReq, { params: Promise.resolve({ id: turn1.sessionId }) });
  assert.equal(resumeRes.status, 200);
  const resumeJson = await resumeRes.json();
  assert.equal(resumeJson.ok, true);
  assert.equal(resumeJson.data.session.previousStatus, "HUMAN_HANDOFF");
  assert.equal(resumeJson.data.session.status, "AI_ACTIVE");

  const resumeAudit = await d1
    .prepare("SELECT action, actor_id, entity_id FROM audit_logs WHERE action = 'ai.session.resumed' AND entity_id = ?")
    .bind(turn1.sessionId)
    .first();
  assert.ok(resumeAudit, "Resume endpoint must write audit_logs");
  assert.equal(resumeAudit.actor_id, "staff_ops_resume");

  // Turn 3 after resume -> AI replies again!
  const turn3 = await customerAgentMod.runCustomerChat(
    { sessionId: turn1.sessionId, message: "Thanks! What about child seats?" },
    { db: d1, vectorize: null, fetchImpl: mockFetch },
  );
  assert.equal(turn3.ok, true);
  assert.equal(turn3.status, "AI_ACTIVE");
  assert.equal(turn3.handoffActive, false);
  assert.equal(turn3.reply, "Welcome back! AI assistant is active again.");
  assert.equal(geminiCalls, 3);
});

test("POST /api/v1/ai/knowledge/sync enforces owner-only RBAC and supports both VECTORIZE and d1_fallback", async () => {
  const ownerTok = await seedStaffSession("staff_owner_1", "owner");
  const opsTok = await seedStaffSession("staff_ops_2", "operations");

  const makeSyncReq = (body) =>
    new Request("https://waydidi.com/api/v1/ai/knowledge/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://waydidi.com" },
      body: JSON.stringify(body),
    });

  // 1) Anonymous -> 401
  globalThis.__m3Cookies.clear();
  const anonRes = await syncRouteMod.POST(
    makeSyncReq({
      documents: [{ sourceKey: "kb-anon", title: "Test", category: "faq", audience: "CUSTOMER", content: "Hello" }],
    }),
  );
  assert.equal(anonRes.status, 401);

  // 2) Non-owner (operations) -> 403
  globalThis.__m3Cookies.set(staffSecMod.STAFF_COOKIE, opsTok);
  const opsRes = await syncRouteMod.POST(
    makeSyncReq({
      documents: [{ sourceKey: "kb-ops-denied", title: "Test", category: "faq", audience: "CUSTOMER", content: "Hello" }],
    }),
  );
  assert.equal(opsRes.status, 403);

  // 3) Owner with VECTORIZE unbound -> 200 d1_fallback
  globalThis.__m3Cookies.set(staffSecMod.STAFF_COOKIE, ownerTok);
  globalThis.__m3Env.VECTORIZE = undefined;
  const fallbackRes = await syncRouteMod.POST(
    makeSyncReq({
      documents: [
        {
          sourceKey: "kb-child-seats",
          title: "Child Seats Policy",
          category: "faq",
          audience: "CUSTOMER",
          content: "First child seat is complimentary on request.",
        },
      ],
    }),
  );
  assert.equal(fallbackRes.status, 200);
  const fallbackJson = await fallbackRes.json();
  assert.equal(fallbackJson.ok, true);
  assert.equal(fallbackJson.data.vectorSyncMode, "d1_fallback");
  assert.equal(fallbackJson.data.documents[0].vectorSyncedAt, null);

  // 4) Owner with mocked VECTORIZE binding -> 200 vectorize
  const upsertedBatches = [];
  globalThis.__m3Env.VECTORIZE = {
    async upsert(vectors) {
      upsertedBatches.push(vectors);
      return { count: vectors.length };
    },
    async query() {
      return { matches: [] };
    },
  };
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes(":embedContent")) {
      assert.equal(init.headers["x-goog-api-key"], "test-gemini-key-not-real");
      return Response.json({ embedding: { values: makeFakeEmbedding(0.11) } });
    }
    return origFetch(url, init);
  };
  try {
    const vecRes = await syncRouteMod.POST(
      makeSyncReq({
        documents: [
          {
            sourceKey: "kb-ops-dispatch-sop",
            title: "Dispatch Escalation SOP",
            category: "dispatch",
            audience: "OPS",
            content: "Escalate unassigned bookings within 3 hours of pickup.",
          },
        ],
      }),
    );
    assert.equal(vecRes.status, 200);
    const vecJson = await vecRes.json();
    assert.equal(vecJson.ok, true);
    assert.equal(vecJson.data.vectorSyncMode, "vectorize");
    assert.ok(vecJson.data.documents[0].vectorSyncedAt, "vectorSyncedAt must be populated when synced to Vectorize");
    assert.equal(upsertedBatches.length, 1);
    assert.equal(upsertedBatches[0][0].values.length, 768);
    assert.equal(upsertedBatches[0][0].metadata.audience, "OPS");
  } finally {
    globalThis.fetch = origFetch;
    globalThis.__m3Env.VECTORIZE = undefined;
  }

  // Ops tool read-only guardrail check: prohibited financial mutation blocked
  const prohibited = await toolsMod.executeOpsTool(
    "approve_payout",
    { payoutId: "pay_1" },
    { sessionId: "aio_1", staffId: "staff_owner_1", db: d1 },
  );
  assert.equal(prohibited.ok, false);
  assert.equal(prohibited.code, "AI_ACTION_PROHIBITED");

  // Ops read-only tools return clean summaries
  const unassigned = await toolsMod.executeOpsTool(
    "list_unassigned_bookings",
    {},
    { sessionId: "aio_1", staffId: "staff_owner_1", db: d1 },
  );
  assert.equal(unassigned.ok, true);
  assert.ok(unassigned.result.bookings.some((b) => b.reference === "WD-AI-1001"));

  const ledger = await toolsMod.executeOpsTool(
    "get_ops_ledger_overview",
    {},
    { sessionId: "aio_1", staffId: "staff_owner_1", db: d1 },
  );
  assert.equal(ledger.ok, true);
  assert.equal(ledger.result.advisoryOnly, true);
});

test("Worker edge auth blocks anonymous /api/v1/ai/ops/chat and /api/v1/ai/knowledge/sync with 401 while keeping /api/v1/ai/customer/chat public", async () => {
  const stubs = {
    "vinext/server/image-optimization":
      "export const DEFAULT_DEVICE_SIZES=[];export const DEFAULT_IMAGE_SIZES=[];export async function handleImageOptimization(){return new Response('image')}",
    "vinext/server/app-router-entry":
      "export default {async fetch(request){const path=new URL(request.url).pathname;return Response.json({reachedRenderer:true,path});}}",
    "../lib/site-translate": "export async function cachedTranslations(){return new Map();}",
    "../lib/staff-security": `export const STAFF_COOKIE='staff';
      export function readCookie(request){
        const cookie=request.headers.get('cookie')||'';
        const m=cookie.match(/staff=([^;]+)/);
        return m?m[1]:'';
      }
      export async function staffForToken(_db,token){
        if(token==='owner_tok') return {id:'s1',role:'owner'};
        if(token==='ops_tok') return {id:'s2',role:'operations'};
        if(token==='support_tok') return {id:'s3',role:'support'};
        return null;
      }
      export function allowedStaffRoute(role){return role==='owner';}`,
    "../lib/operations-automation": "export async function runOperationsAutomation(){}",
    "../lib/cee/bot": "export async function runCee(){}",
    "../lib/cee/schedule": "export const WAIT_MS=5000;",
  };
  const realWorkerModules = new Set([
    "../lib/worker-db",
    "../lib/admin-gate",
    "../lib/site",
    "../lib/edge-cache",
    "../lib/language-delivery",
    "../lib/language-html",
    "../lib/language-urls",
    "../lib/maintenance-paths",
  ]);

  const bundled = await build({
    entryPoints: [`${root}/worker/index.ts`],
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    external: ["cloudflare:workers", "node:*"],
    plugins: [
      {
        name: "worker-edge-ai-test",
        setup(b) {
          b.onResolve({ filter: /.*/ }, (args) => {
            if (
              args.importer.replaceAll("\\", "/").endsWith("/worker/index.ts") &&
              args.path.startsWith("../lib/") &&
              !realWorkerModules.has(args.path) &&
              !stubs[args.path]
            ) {
              stubs[args.path] = "export default {}";
            }
            return stubs[args.path] ? { path: args.path, namespace: "edge-stub" } : null;
          });
          b.onLoad({ filter: /.*/, namespace: "edge-stub" }, (args) => ({
            contents: stubs[args.path],
            loader: "js",
          }));
        },
      },
    ],
  });

  const edgeMf = new Miniflare({
    modules: true,
    script: bundled.outputFiles[0].text,
    compatibilityDate: "2026-05-15",
    compatibilityFlags: ["nodejs_compat"],
    d1Databases: ["DB"],
  });

  try {
    // Anonymous blocked with 401 at edge on ops, knowledge/sync, and admin session resume
    for (const path of [
      "/api/v1/ai/ops/chat",
      "/api/v1/ai/knowledge/sync",
      "/api/v1/admin/ai/sessions/ais_demo/resume",
    ]) {
      const res = await edgeMf.dispatchFetch(`https://waydidi.com${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      assert.equal(res.status, 401, `Anonymous ${path} must return 401 at edge`);
      const body = await res.json();
      assert.equal(body.error.code, "UNAUTHENTICATED");
    }

    // Role enforcement at edge:
    // operations cannot call knowledge/sync (403), CAN call ops/chat (200) and resume (200)
    const opsSync = await edgeMf.dispatchFetch("https://waydidi.com/api/v1/ai/knowledge/sync", {
      method: "POST",
      headers: { Cookie: "staff=ops_tok", "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(opsSync.status, 403);

    const opsChat = await edgeMf.dispatchFetch("https://waydidi.com/api/v1/ai/ops/chat", {
      method: "POST",
      headers: { Cookie: "staff=ops_tok", "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(opsChat.status, 200);
    assert.equal((await opsChat.json()).reachedRenderer, true);

    const opsResume = await edgeMf.dispatchFetch("https://waydidi.com/api/v1/admin/ai/sessions/ais_demo/resume", {
      method: "POST",
      headers: { Cookie: "staff=ops_tok", "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(opsResume.status, 200);
    assert.equal((await opsResume.json()).reachedRenderer, true);

    // support cannot call ops/chat (403) but CAN resume customer sessions (200)
    const supportOps = await edgeMf.dispatchFetch("https://waydidi.com/api/v1/ai/ops/chat", {
      method: "POST",
      headers: { Cookie: "staff=support_tok", "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(supportOps.status, 403);

    const supportResume = await edgeMf.dispatchFetch("https://waydidi.com/api/v1/admin/ai/sessions/ais_demo/resume", {
      method: "POST",
      headers: { Cookie: "staff=support_tok", "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(supportResume.status, 200);

    // owner permitted on knowledge/sync
    const ownerSync = await edgeMf.dispatchFetch("https://waydidi.com/api/v1/ai/knowledge/sync", {
      method: "POST",
      headers: { Cookie: "staff=owner_tok", "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(ownerSync.status, 200);

    // Public customer chat reaches renderer anonymously (200)
    const publicCust = await edgeMf.dispatchFetch("https://waydidi.com/api/v1/ai/customer/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Hi" }),
    });
    assert.equal(publicCust.status, 200);
    assert.equal((await publicCust.json()).reachedRenderer, true);
  } finally {
    await edgeMf.dispose();
  }
});
