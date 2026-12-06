import assert from "node:assert/strict";
import test, { after } from "node:test";
import { build } from "esbuild";
import { Miniflare } from "miniflare";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import { readFile, readdir } from "node:fs/promises";
import { migrationStatements } from "./helpers/migrations.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("test")}}',
  compatibilityDate: "2026-05-22",
  d1Databases: ["DB"],
});
const db = await mf.getD1Database("DB");

for (const name of (await readdir(root + "/drizzle")).filter((n) => n.endsWith(".sql")).sort()) {
  const statements = migrationStatements(await readFile(root + "/drizzle/" + name, "utf8"));
  if (statements.length) await db.batch(statements.map((sql) => db.prepare(sql)));
}

const LINE_SECRET = "test-line-webhook-secret-xyz";
const LINE_CHANNEL_ID = "2001234567";

globalThis.__v2WfEnv = {
  DB: db,
  LINE_LOGIN_CHANNEL_ID: LINE_CHANNEL_ID,
  LINE_CHANNEL_SECRET: LINE_SECRET,
  LINE_CHANNEL_ACCESS_TOKEN: "test-line-access-token",
  TELEGRAM_OPS_BOT_TOKEN: "test-tg-ops-token",
  TELEGRAM_OPS_CHAT_ID: "-100999888",
  RATE_LIMIT_SALT: "v2-wf-test-salt",
  WAYDIDI_PUBLIC_URL: "https://waydidi.com",
};
globalThis.__v2WfAdmin = {
  id: "owner-1",
  displayName: "Owner",
  email: "owner@waydidi.test",
  fullName: "Owner",
  role: "owner",
};

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "v2-wf-test-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0v2-wf-env";
        if (id.endsWith("/lib/admin") || id === "@/lib/admin") return "\0v2-wf-admin";
      },
      load(id) {
        if (id === "\0v2-wf-env") return "export const env = globalThis.__v2WfEnv;";
        if (id === "\0v2-wf-admin") return "export async function getWaydidiAdmin(){ return globalThis.__v2WfAdmin; }";
      },
    },
  ],
  server: { middlewareMode: true, hmr: false },
});

// Intercept outbound LINE & Telegram HTTP calls deterministically
const originalFetch = globalThis.fetch;
const outboundCalls = {
  verify: [],
  push: [],
  multicast: [],
  reply: [],
  telegram: [],
};

const validTokens = {
  "hdr.valid_drv1_payload_token.sig": { iss: "https://access.line.me", aud: LINE_CHANNEL_ID, sub: "U_LINE_DRV_1", name: "Somchai LINE", exp: Math.floor(Date.now() / 1000) + 3600 },
  "hdr.valid_drv2_payload_token.sig": { iss: "https://access.line.me", aud: LINE_CHANNEL_ID, sub: "U_LINE_DRV_2", name: "Prasert LINE", exp: Math.floor(Date.now() / 1000) + 3600 },
  "hdr.valid_inact_payload_tok.sig": { iss: "https://access.line.me", aud: LINE_CHANNEL_ID, sub: "U_LINE_INACT", name: "Inactive Driver", exp: Math.floor(Date.now() / 1000) + 3600 },
  "hdr.valid_other_payload_tok.sig": { iss: "https://access.line.me", aud: LINE_CHANNEL_ID, sub: "U_LINE_OTHER", name: "Other User", exp: Math.floor(Date.now() / 1000) + 3600 },
};

globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u === "https://api.line.me/oauth2/v2.1/verify") {
    const params = new URLSearchParams(String(init.body ?? ""));
    const token = params.get("id_token") ?? "";
    const clientId = params.get("client_id") ?? "";
    outboundCalls.verify.push({ token, clientId });
    const claims = validTokens[token];
    if (!claims || clientId !== LINE_CHANNEL_ID) {
      return Response.json({ error: "invalid_request" }, { status: 400 });
    }
    return Response.json(claims, { status: 200 });
  }
  if (u === "https://api.line.me/v2/bot/message/push") {
    outboundCalls.push.push(JSON.parse(String(init.body ?? "{}")));
    return Response.json({ sentMessages: [{ id: "m1" }] }, { status: 200 });
  }
  if (u === "https://api.line.me/v2/bot/message/multicast") {
    outboundCalls.multicast.push(JSON.parse(String(init.body ?? "{}")));
    return Response.json({}, { status: 200 });
  }
  if (u === "https://api.line.me/v2/bot/message/reply") {
    outboundCalls.reply.push(JSON.parse(String(init.body ?? "{}")));
    return Response.json({}, { status: 200 });
  }
  if (u.startsWith("https://api.telegram.org/bot")) {
    outboundCalls.telegram.push({ url: u, body: JSON.parse(String(init.body ?? "{}")) });
    return Response.json({ ok: true, result: { message_id: 101 } }, { status: 200 });
  }
  throw new Error("Unexpected external fetch: " + u);
};

after(async () => {
  globalThis.fetch = originalFetch;
  await vite.close();
  await mf.dispose();
  delete globalThis.__v2WfEnv;
  delete globalThis.__v2WfAdmin;
});

const wf = await vite.ssrLoadModule("/lib/modules/dispatch/waterfall.ts");
const bindRoute = await vite.ssrLoadModule("/app/api/v1/drivers/bind-line/route.ts");
const triggerRoute = await vite.ssrLoadModule("/app/api/v1/admin/dispatch/waterfall/route.ts");
const webhookRoute = await vite.ssrLoadModule("/app/api/v1/webhooks/line/route.ts");

async function signLineBody(body, secret = LINE_SECRET) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  let bin = "";
  for (const b of new Uint8Array(sig)) bin += String.fromCharCode(b);
  return btoa(bin);
}

// Seed drivers: 2 active comfort_sedan drivers in Bangkok + 1 inactive driver
await db
  .prepare(
    `INSERT INTO drivers(id, full_name, phone, base_location, vehicle, vehicle_type, bank_code, bank_account_number, bank_account_name, status, created_at, updated_at)
     VALUES
       ('wf-drv-1', 'Somchai One', '081-111-1111', 'Bangkok', 'Toyota Camry', 'comfort_sedan', 'KBANK', '111-1-11111-1', 'Somchai One', 'active', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
       ('wf-drv-2', 'Prasert Two', '+66822222222', 'Bangkok', 'Toyota Camry', 'comfort_sedan', 'KTB', '222-2-22222-2', 'Prasert Two', 'active', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
       ('wf-drv-inactive', 'Suspended Driver', '0833333333', 'Bangkok', 'Toyota Camry', 'comfort_sedan', 'SCB', '333-3-33333-3', 'Suspended', 'inactive', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
  )
  .run();

// Seed bookings (pickup far enough in the future for normal waterfall, plus race booking)
const futureDate = "2028-06-15";
await db
  .prepare(
    `INSERT INTO bookings(reference, customer_name, customer_email, customer_phone, pickup, dropoff, pickup_date, pickup_time, passengers, luggage, vehicle, payment_method, payment_status, total, status, access_token_hash, created_at, updated_at)
     VALUES
       ('WD-WF-001', 'Secret Customer', 'secret@customer.invalid', '0899999999', 'Suvarnabhumi Airport (BKK), Gate 3', 'Grande Centre Point Pattaya, North Pattaya', ?, '14:00', 2, 2, 'comfort_sedan', 'stripe', 'paid', 1600, 'confirmed', 'tok-wf-1', '2026-12-06T00:00:00.000Z', '2026-12-06T00:00:00.000Z'),
       ('WD-WF-RACE', 'Race Customer', 'race@customer.invalid', '0898888888', 'Don Mueang Airport (DMK)', 'Bangkok Marriott Sukhumvit', ?, '16:00', 3, 2, 'comfort_sedan', 'stripe', 'paid', 900, 'confirmed', 'tok-wf-2', '2026-12-06T00:00:00.000Z', '2026-12-06T00:00:00.000Z')`,
  )
  .bind(futureDate, futureDate)
  .run();

test("LIFF bind-line verifies idToken server-side, binds active driver (lowercase 'active'), rejects forged tokens, raw userId, and inactive drivers", async () => {
  const postBind = (body, ip = "203.0.113.20") =>
    bindRoute.POST(
      new Request("https://waydidi.com/api/v1/drivers/bind-line", {
        method: "POST",
        headers: { origin: "https://waydidi.com", "content-type": "application/json", "cf-connecting-ip": ip },
        body: JSON.stringify(body),
      }),
    );

  // Rejects raw lineUserId in body (strict schema)
  const rawUserIdRes = await postBind({ idToken: "hdr.valid_drv1_payload_token.sig", phone: "0811111111", lineUserId: "U_FORGED" });
  assert.equal(rawUserIdRes.status, 400);

  // Rejects forged token
  const forgedRes = await postBind({ idToken: "hdr.forged_invalid_token_xyz.sig", phone: "0811111111" });
  assert.equal(forgedRes.status, 401);

  // Rejects inactive driver
  const inactiveRes = await postBind({ idToken: "hdr.valid_inact_payload_tok.sig", phone: "0833333333" });
  assert.equal(inactiveRes.status, 404);

  // Binds active driver #1 (normalizing Thai phone format 081-111-1111 -> +6681111111)
  const ok1 = await postBind({ idToken: "hdr.valid_drv1_payload_token.sig", phone: "081 111 1111" });
  assert.equal(ok1.status, 200);
  const ok1Body = await ok1.json();
  assert.equal(ok1Body.ok, true);
  assert.equal(ok1Body.data.bound, true);
  assert.equal(ok1Body.data.driver.id, "wf-drv-1");
  assert.equal(ok1Body.data.driver.driverScore, 100);
  assert.equal(JSON.stringify(ok1Body).includes("111-1-11111-1"), false);

  // Hijack protection: another LINE user cannot bind to already-bound wf-drv-1
  const hijackRes = await postBind({ idToken: "hdr.valid_other_payload_tok.sig", phone: "0811111111" }, "203.0.113.21");
  assert.equal(hijackRes.status, 409);

  // Binds active driver #2
  const ok2 = await postBind({ idToken: "hdr.valid_drv2_payload_token.sig", phone: "082-222-2222" }, "203.0.113.22");
  assert.equal(ok2.status, 200);
  assert.equal((await ok2.json()).data.driver.id, "wf-drv-2");

  // Verify audit_logs recorded driver.line_bound
  const auditRow = await db.prepare("SELECT action, entity_id FROM audit_logs WHERE action = 'driver.line_bound' AND entity_id = 'wf-drv-1'").first();
  assert.ok(auditRow);
});

test("waterfall offers driver #1 (30m TTL, zero PII), decline advances to #2, cron expiry triggers urgent multicast + single idempotent Telegram ops alert", async () => {
  outboundCalls.push.length = 0;
  outboundCalls.multicast.length = 0;
  outboundCalls.reply.length = 0;
  outboundCalls.telegram.length = 0;

  // Give driver #1 higher score so order is deterministic: wf-drv-1 (#1) -> wf-drv-2 (#2)
  await db.prepare("UPDATE driver_line_bindings SET driver_score = 100.0 WHERE driver_id = 'wf-drv-1'").run();
  await db.prepare("UPDATE driver_line_bindings SET driver_score = 95.0 WHERE driver_id = 'wf-drv-2'").run();

  const triggerRes = await triggerRoute.POST(
    new Request("https://waydidi.com/api/v1/admin/dispatch/waterfall", {
      method: "POST",
      headers: { origin: "https://waydidi.com", "content-type": "application/json" },
      body: JSON.stringify({
        bookingReference: "WD-WF-001",
        payoutAmountSatang: 100000,
        vehicleClass: "comfort_sedan",
        serviceArea: "Bangkok",
      }),
    }),
  );
  assert.equal(triggerRes.status, 201);
  const offer1 = (await triggerRes.json()).data;
  assert.equal(offer1.mode, "WATERFALL");
  assert.equal(offer1.driverId, "wf-drv-1");
  assert.equal(offer1.rankOrder, 1);

  // Verify LINE push Flex card shows driver payout ONLY (1,000 THB) and ZERO customer PII / customer fare (1,600)
  assert.equal(outboundCalls.push.length, 1);
  assert.equal(outboundCalls.push[0].to, "U_LINE_DRV_1");
  const flexJson = JSON.stringify(outboundCalls.push[0].messages[0]);
  assert.ok(flexJson.includes("1,000"), "Flex card must show driver payout");
  assert.ok(flexJson.includes(`action=wf_accept&offerId=${offer1.offerId}`));
  assert.ok(flexJson.includes(`action=wf_decline&offerId=${offer1.offerId}`));
  assert.equal(flexJson.includes("Secret Customer"), false, "Must omit customer name");
  assert.equal(flexJson.includes("0899999999"), false, "Must omit customer phone");
  assert.equal(flexJson.includes("1,600"), false, "Must omit customer fare");

  // Webhook rejects invalid HMAC signature (401)
  const badSigRes = await webhookRoute.POST(
    new Request("https://waydidi.com/api/v1/webhooks/line", {
      method: "POST",
      headers: { "content-type": "application/json", "x-line-signature": "invalid-sig" },
      body: JSON.stringify({ events: [] }),
    }),
  );
  assert.equal(badSigRes.status, 401);

  // Driver #1 declines via signed LINE webhook -> immediately advances to driver #2
  const declinePayload = JSON.stringify({
    events: [
      {
        type: "postback",
        webhookEventId: "evt-wf-decline-1",
        replyToken: "reply-dec-1",
        source: { type: "user", userId: "U_LINE_DRV_1" },
        postback: { data: `action=wf_decline&offerId=${offer1.offerId}` },
      },
    ],
  });
  const sig1 = await signLineBody(declinePayload);
  const declineRes = await webhookRoute.POST(
    new Request("https://waydidi.com/api/v1/webhooks/line", {
      method: "POST",
      headers: { "content-type": "application/json", "x-line-signature": sig1 },
      body: declinePayload,
    }),
  );
  assert.equal(declineRes.status, 200);
  const declineBody = await declineRes.json();
  assert.equal(declineBody.data.outcomes[0].outcome, "declined");
  assert.equal(declineBody.data.outcomes[0].nextOffer.driverId, "wf-drv-2");
  const offer2Id = declineBody.data.outcomes[0].nextOffer.offerId;

  // Replay of the exact same webhookEventId is deduplicated
  const replayRes = await webhookRoute.POST(
    new Request("https://waydidi.com/api/v1/webhooks/line", {
      method: "POST",
      headers: { "content-type": "application/json", "x-line-signature": sig1 },
      body: declinePayload,
    }),
  );
  assert.equal((await replayRes.json()).data.outcomes[0].outcome, "duplicate_event");

  // Forwarded Flex card hijack attempt by unrelated LINE user on driver #2's offer -> 403
  const hijackAttempt = await wf.handleWaterfallPostback(
    { action: "wf_accept", offerId: offer2Id, lineUserId: "U_LINE_OTHER", replyToken: "reply-hijack" },
    { db },
  );
  assert.equal(hijackAttempt.ok, false);
  assert.equal(hijackAttempt.status, 403);

  // Advance clock 31 minutes past driver #2's offer_expires_at and run 1-minute cron sweep
  const offer2Row = await db.prepare("SELECT offer_expires_at FROM dispatch_waterfalls WHERE id = ?").bind(offer2Id).first();
  const afterExpiry = new Date(Date.parse(offer2Row.offer_expires_at) + 60_000);
  const sweep1 = await wf.sweepExpiredWaterfallOffers(afterExpiry, { db });
  assert.equal(sweep1.expiredCount, 1);
  assert.equal(sweep1.escalatedCount, 1);

  // Driver #2 score deducted by -2.0 (95.0 -> 93.0)
  const drv2Score = (await db.prepare("SELECT driver_score FROM driver_line_bindings WHERE driver_id = 'wf-drv-2'").first()).driver_score;
  assert.equal(drv2Score, 93.0);

  // Urgent Multicast + Telegram Ops Alert sent ONCE
  assert.equal(outboundCalls.multicast.length, 1);
  assert.equal(outboundCalls.telegram.length, 1);
  assert.ok(outboundCalls.telegram[0].body.text.includes("WD-WF-001"));

  // Re-running cron 1 minute later MUST be idempotent (zero duplicate Telegram alerts or multicasts)
  const sweep2 = await wf.sweepExpiredWaterfallOffers(new Date(afterExpiry.getTime() + 60_000), { db });
  assert.equal(sweep2.expiredCount, 0);
  assert.equal(sweep2.escalatedCount, 0);
  assert.equal(outboundCalls.multicast.length, 1);
  assert.equal(outboundCalls.telegram.length, 1);
});

test("concurrent 2-driver accept race (Promise.all) guarantees exactly 1 winner, 1 'Job already taken' loser, and 1 booking_assignments row", async () => {
  outboundCalls.reply.length = 0;

  // Trigger Urgent Multicast for WD-WF-RACE so both bound active drivers receive URGENT_MULTICAST offers simultaneously
  const esc = await wf.triggerUrgentMulticast(
    {
      bookingReference: "WD-WF-RACE",
      reason: "pickup_under_4h",
      payoutAmountSatang: 70000,
      vehicleClass: "comfort_sedan",
      serviceArea: "Bangkok",
    },
    { db },
  );
  assert.equal(esc.escalated, true);
  assert.equal(esc.multicastCount, 2);

  const { results: offers } = await db
    .prepare("SELECT id, driver_id, line_user_id FROM dispatch_waterfalls WHERE booking_reference = 'WD-WF-RACE' ORDER BY driver_id")
    .all();
  assert.equal(offers.length, 2);

  const [r1, r2] = await Promise.all([
    wf.handleWaterfallPostback(
      { action: "wf_accept", offerId: offers[0].id, lineUserId: offers[0].line_user_id, replyToken: "reply-race-1" },
      { db },
    ),
    wf.handleWaterfallPostback(
      { action: "wf_accept", offerId: offers[1].id, lineUserId: offers[1].line_user_id, replyToken: "reply-race-2" },
      { db },
    ),
  ]);

  const outcomes = [r1, r2];
  const winners = outcomes.filter((r) => r.ok && r.outcome === "accepted");
  const losers = outcomes.filter((r) => !r.ok && r.code === "JOB_ALREADY_TAKEN");
  assert.equal(winners.length, 1, `Expected 1 winner, got ${JSON.stringify(outcomes)}`);
  assert.equal(losers.length, 1, `Expected 1 loser, got ${JSON.stringify(outcomes)}`);
  assert.equal(losers[0].message, "Job already taken");

  // Exactly 1 active row in booking_assignments
  const { results: assigns } = await db
    .prepare("SELECT driver_id, current_status FROM booking_assignments WHERE booking_reference = 'WD-WF-RACE' AND revoked_at IS NULL")
    .all();
  assert.equal(assigns.length, 1);
  assert.equal(assigns[0].driver_id, winners[0].driverId);
  assert.equal(assigns[0].current_status, "assigned");

  // Loser received polite "Job already taken" LINE reply
  assert.ok(outboundCalls.reply.some((call) => JSON.stringify(call.messages).includes("Job already taken")));
});

test("Worker CSP allows LIFF SDK on /driver/bind-line while keeping strict CSP on /", async () => {
  const stubs = {
    "vinext/server/image-optimization": "export const DEFAULT_DEVICE_SIZES=[];export const DEFAULT_IMAGE_SIZES=[];export async function handleImageOptimization(){return new Response('image')}",
    "vinext/server/app-router-entry": "export default {async fetch(){return new Response('<html><body>ok</body></html>',{headers:{'content-type':'text/html'}})}}",
    "../lib/site-translate": "export async function cachedTranslations(){return new Map()}",
    "../lib/staff-security": "export const STAFF_COOKIE='staff';export function readCookie(){return ''};export async function staffForToken(){return null};export function allowedStaffRoute(){return false}",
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
    entryPoints: [root + "/worker/index.ts"],
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    external: ["cloudflare:workers", "node:*"],
    plugins: [
      {
        name: "wf-csp-stubs",
        setup(b) {
          b.onResolve({ filter: /.*/ }, (args) => {
            if (args.importer.replaceAll("\\", "/").endsWith("/worker/index.ts") && args.path.startsWith("../lib/") && !realWorkerModules.has(args.path) && !stubs[args.path]) {
              stubs[args.path] = "export default {}";
            }
            return stubs[args.path] ? { path: args.path, namespace: "stub" } : null;
          });
          b.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({ contents: stubs[args.path], loader: "js" }));
        },
      },
    ],
  });
  const workerMf = new Miniflare({
    modules: true,
    script: bundled.outputFiles[0].text,
    compatibilityDate: "2026-05-15",
    compatibilityFlags: ["nodejs_compat"],
    d1Databases: ["DB"],
  });
  try {
    const wDb = await workerMf.getD1Database("DB");
    await wDb.prepare("CREATE TABLE site_settings(key TEXT PRIMARY KEY, value TEXT)").run();

    const bindRes = await workerMf.dispatchFetch("https://waydidi.com/driver/bind-line");
    const bindCsp = bindRes.headers.get("content-security-policy") ?? "";
    assert.ok(bindCsp.includes("https://static.line-scdn.net"), "/driver/bind-line must allow LIFF SDK script");
    assert.ok(bindCsp.includes("https://api.line.me"), "/driver/bind-line must allow LINE API");
    assert.ok(bindCsp.includes("https://*.line-scdn.net"), "/driver/bind-line must allow liffsdk.line-scdn.net");
    assert.ok(bindCsp.includes("frame-ancestors 'none'"));

    const homeRes = await workerMf.dispatchFetch("https://waydidi.com/");
    const homeCsp = homeRes.headers.get("content-security-policy") ?? "";
    assert.equal(homeCsp.includes("line-scdn.net"), false, "Homepage CSP must stay strict (no LIFF domains)");
    assert.equal(homeCsp.includes("api.line.me"), false, "Homepage CSP must stay strict (no api.line.me)");
  } finally {
    await workerMf.dispose();
  }
});
