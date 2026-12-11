import assert from "node:assert/strict";
import test, { after } from "node:test";
import { createServer } from "vite";
import { Miniflare } from "miniflare";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";

const root = fileURLToPath(new URL("..", import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("test")}}',
  compatibilityDate: "2026-05-22",
  d1Databases: ["DB"],
});
const db = await mf.getD1Database("DB");
await db.exec("CREATE TABLE attractions(id TEXT PRIMARY KEY,name TEXT,customer_name TEXT,area TEXT DEFAULT '',category TEXT DEFAULT 'sight',tags_json TEXT DEFAULT '[]',open_time TEXT,close_time TEXT,closed_days_json TEXT DEFAULT '[]',exceptions_json TEXT DEFAULT '[]',duration_min INTEGER DEFAULT 60,dress_code TEXT,description TEXT,status TEXT DEFAULT 'active');");
for (const file of ["0061_website_chat.sql", "0072_cee_bot.sql", "0073_cee_knowledge_channels.sql", "0091_site_settings.sql", "0156_cee_knowledge_vectors.sql"]) {
  for (const sql of (await readFile(root + "/drizzle/" + file, "utf8")).split("--> statement-breakpoint")) {
    if (sql.trim()) await db.prepare(sql).run();
  }
}

globalThis.__semKnowledgeTest = { env: { DB: db, ANTHROPIC_API_KEY: "test-key" }, user: null };
const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "sem-knowledge-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0sk-env";
        if (id === "@/lib/admin" || id === root + "/lib/admin") return "\0sk-admin";
      },
      load(id) {
        if (id === "\0sk-env") {
          return "export const env=new Proxy({},{get:(_,k)=>globalThis.__semKnowledgeTest.env[k],has:(_,k)=>k in globalThis.__semKnowledgeTest.env});";
        }
        if (id === "\0sk-admin") return "export async function getWaydidiAdmin(){return globalThis.__semKnowledgeTest.user;}";
      },
    },
  ],
  server: { middlewareMode: true },
});
after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__semKnowledgeTest;
});

const semantic = await vite.ssrLoadModule("/lib/cee/semantic-knowledge.ts");
const knowledge = await vite.ssrLoadModule("/lib/cee/knowledge.ts");
const adminRoute = await vite.ssrLoadModule("/app/api/admin/cee/knowledge/route.ts");

/** Deterministic multilingual mock embedder mapping topics across EN/TH/ZH to 4D unit vectors. */
async function mockEmbed(text) {
  const t = text.toLowerCase();
  if (/booster|child seat|เบาะเสริมเด็ก|คาร์ซีท|儿童/.test(t)) return [1, 0, 0, 0];
  if (/pet|dog|หมา|สัตว์เลี้ยง/.test(t)) return [0, 1, 0, 0];
  if (/pier|ferry|ท่าเรือ/.test(t)) return [0, 0, 1, 0];
  return [0, 0, 0, 1];
}

test("cosineSimilarity handles identical, orthogonal, mismatched, and zero-norm vectors", () => {
  assert.ok(Math.abs(semantic.cosineSimilarity([1, 0, 0], [1, 0, 0]) - 1) < 1e-9);
  assert.equal(semantic.cosineSimilarity([1, 0], [0, 1]), 0);
  assert.equal(semantic.cosineSimilarity([1, 0], [1, 0, 0]), 0);
  assert.equal(semantic.cosineSimilarity([0, 0], [1, 0]), 0);
  assert.equal(semantic.cosineSimilarity([], []), 0);
});

test("graceful degradation: works cleanly in keyword_only mode when GEMINI_API_KEY is unset", async () => {
  delete globalThis.__semKnowledgeTest.env.GEMINI_API_KEY;
  delete globalThis.__semKnowledgeTest.env.VECTORIZE;

  const id = await knowledge.saveNote({ title: "Fallback note", kind: "faq", body: "Plain keyword fallback works." });
  const sem = await semantic.semanticSearchNotes("Fallback note");
  assert.deepEqual(sem, { mode: "keyword_only", hits: [] });

  const status = await semantic.semanticStatus();
  assert.equal(status.configured, false);
  assert.equal(status.mode, "keyword_only");

  const found = await knowledge.searchKnowledge("Fallback note");
  assert.equal(found.notes[0]?.title, "Fallback note");

  await knowledge.deleteNote(id);
});

test("cross-lingual semantic retrieval finds English note from Thai query via d1_vectors and respects active=1 and city", async () => {
  const deps = { embedImpl: mockEmbed, vectorize: null };

  const activeId = await knowledge.saveNote(
    { title: "Child booster seat rules", kind: "rule", city: null, body: "Booster seats are available on request for kids aged 4-8." },
    undefined,
    deps,
  );
  const draftId = await knowledge.saveNote(
    { title: "Draft child booster policy", kind: "rule", city: null, body: "Internal draft booster text.", active: false },
    undefined,
    deps,
  );
  const phuketId = await knowledge.saveNote(
    { title: "Phuket booster seat pickup", kind: "rule", city: "phuket", body: "Phuket-only booster seat note." },
    undefined,
    deps,
  );

  // Query in Thai (no keyword overlap with English title/body) for Bangkok
  const semRes = await semantic.semanticSearchNotes("มีเบาะเสริมเด็กไหม", "bangkok", 8, deps);
  assert.equal(semRes.mode, "d1_vectors");
  assert.deepEqual(
    semRes.hits.map((h) => h.id),
    [activeId],
  );

  // Hybrid searchKnowledge surfaces the English staff note for a Thai query, never leaks draft or Phuket note
  const hybrid = await knowledge.searchKnowledge("มีเบาะเสริมเด็กไหม", "bangkok", 8, deps);
  assert.equal(hybrid.notes[0]?.title, "Child booster seat rules");
  assert.ok(!hybrid.notes.some((n) => n.title === "Draft child booster policy"));
  assert.ok(!hybrid.notes.some((n) => n.title === "Phuket booster seat pickup"));

  // Unrelated gibberish returns zero semantic hits
  const unrelated = await semantic.semanticSearchNotes("zzzz unrelated", null, 8, deps);
  assert.equal(unrelated.hits.length, 0);

  // Cleanup
  await knowledge.deleteNote(activeId, deps);
  await knowledge.deleteNote(draftId, deps);
  await knowledge.deleteNote(phuketId, deps);
  const remaining = await db.prepare("SELECT COUNT(*) n FROM cee_knowledge_vectors WHERE note_id IN (?,?,?)").bind(activeId, draftId, phuketId).first();
  assert.equal(remaining.n, 0);
});

test("Vectorize path re-verifies D1 active=1 and city, cleans up on delete, and falls back to D1 on query error", async () => {
  const upserted = [];
  const deletedIds = [];
  let forceQueryError = false;
  let staleMatches = [];

  const mockVectorize = {
    async upsert(vectors) {
      upserted.push(...vectors);
    },
    async query() {
      if (forceQueryError) throw new Error("vectorize transient error");
      return { matches: staleMatches };
    },
    async deleteByIds(ids) {
      deletedIds.push(...ids);
    },
  };

  const deps = { embedImpl: mockEmbed, vectorize: mockVectorize };
  const liveId = await knowledge.saveNote(
    { title: "Pet travel policy", kind: "rule", city: "bangkok", body: "Small pets in carriers are allowed." },
    undefined,
    deps,
  );
  const draftId = await knowledge.saveNote(
    { title: "Unpublished pet draft", kind: "rule", city: "bangkok", body: "Draft pet rules.", active: false },
    undefined,
    deps,
  );
  const chiangMaiId = await knowledge.saveNote(
    { title: "Chiang Mai pet policy", kind: "rule", city: "chiang-mai", body: "Chiang Mai pet rules." },
    undefined,
    deps,
  );

  assert.ok(upserted.some((v) => v.id === `cee_note:${liveId}` && v.metadata.scope === "cee_note"));

  // Even if Vectorize returns stale IDs for draft + wrong-city notes, D1 re-fetch strictly filters them out
  staleMatches = [
    { id: `cee_note:${draftId}`, score: 0.99, metadata: { scope: "cee_note", noteId: draftId, active: 1 } },
    { id: `cee_note:${chiangMaiId}`, score: 0.95, metadata: { scope: "cee_note", noteId: chiangMaiId, active: 1 } },
    { id: `cee_note:${liveId}`, score: 0.91, metadata: { scope: "cee_note", noteId: liveId, active: 1 } },
  ];

  const vecRes = await semantic.semanticSearchNotes("พาสัตว์เลี้ยงขึ้นรถได้ไหม", "bangkok", 8, deps);
  assert.equal(vecRes.mode, "vectorize");
  assert.deepEqual(
    vecRes.hits.map((h) => h.id),
    [liveId],
  );

  // If Vectorize throws, falls through cleanly to D1 vectors
  forceQueryError = true;
  const fallbackRes = await semantic.semanticSearchNotes("พาสัตว์เลี้ยงขึ้นรถได้ไหม", "bangkok", 8, deps);
  assert.equal(fallbackRes.mode, "d1_vectors");
  assert.deepEqual(
    fallbackRes.hits.map((h) => h.id),
    [liveId],
  );

  // deleteNote cleans up D1 vector and calls vectorize.deleteByIds
  await knowledge.deleteNote(liveId, deps);
  assert.ok(deletedIds.includes(`cee_note:${liveId}`));
  const rowAfterDel = await db.prepare("SELECT note_id FROM cee_knowledge_vectors WHERE note_id=?").bind(liveId).first();
  assert.equal(rowAfterDel, null);

  await knowledge.deleteNote(draftId, deps);
  await knowledge.deleteNote(chiangMaiId, deps);
});

test("Admin API exposes semantic status and POST action=reindex backfills unindexed notes with auth/CSRF checks", async () => {
  // Seed an unindexed note while GEMINI_API_KEY is unset
  delete globalThis.__semKnowledgeTest.env.GEMINI_API_KEY;
  delete globalThis.__semKnowledgeTest.env.VECTORIZE;
  const noteId = await knowledge.saveNote({ title: "Laem Chabang pier transfer", kind: "tip", body: "Meet at terminal gate." });

  // Unauthenticated GET -> 403
  globalThis.__semKnowledgeTest.user = null;
  const unauthGet = await adminRoute.GET(new Request("https://waydidi.com/api/admin/cee/knowledge"));
  assert.equal(unauthGet.status, 403);

  // Cross-origin POST -> 403
  globalThis.__semKnowledgeTest.user = { id: "anna", displayName: "Anna", role: "support" };
  const badOrigin = await adminRoute.POST(
    new Request("https://waydidi.com/api/admin/cee/knowledge", {
      method: "POST",
      headers: { origin: "https://evil.example", "content-type": "application/json" },
      body: JSON.stringify({ action: "reindex" }),
    }),
  );
  assert.equal(badOrigin.status, 403);

  // Enable GEMINI_API_KEY and stub global fetch for embedGeminiText
  globalThis.__semKnowledgeTest.env.GEMINI_API_KEY = "test-gemini-key";
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes(":embedContent")) {
      return new Response(JSON.stringify({ embedding: { values: [0, 0, 1, 0] } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return realFetch(url);
  };

  try {
    const getBefore = await adminRoute.GET(new Request("https://waydidi.com/api/admin/cee/knowledge"));
    assert.equal(getBefore.status, 200);
    const beforeBody = await getBefore.json();
    assert.equal(beforeBody.semantic.configured, true);
    assert.equal(beforeBody.semantic.mode, "d1_vectors");
    assert.ok(beforeBody.semantic.totalNotes >= 1);

    const reindexRes = await adminRoute.POST(
      new Request("https://waydidi.com/api/admin/cee/knowledge", {
        method: "POST",
        headers: { origin: "https://waydidi.com", "content-type": "application/json" },
        body: JSON.stringify({ action: "reindex" }),
      }),
    );
    assert.equal(reindexRes.status, 200);
    const reindexBody = await reindexRes.json();
    assert.equal(reindexBody.ok, true);
    assert.ok(reindexBody.indexed >= 1);
    assert.equal(reindexBody.failed, 0);
    assert.equal(reindexBody.mode, "d1_vectors");

    // Second reindex without force skips already up-to-date notes
    const secondRes = await adminRoute.POST(
      new Request("https://waydidi.com/api/admin/cee/knowledge", {
        method: "POST",
        headers: { origin: "https://waydidi.com", "content-type": "application/json" },
        body: JSON.stringify({ action: "reindex" }),
      }),
    );
    const secondBody = await secondRes.json();
    assert.equal(secondBody.indexed, 0);
    assert.equal(secondBody.skipped, secondBody.total);
  } finally {
    globalThis.fetch = realFetch;
    delete globalThis.__semKnowledgeTest.env.GEMINI_API_KEY;
    await knowledge.deleteNote(noteId);
  }
});

test("semantic-knowledge.ts and knowledge.ts contain zero 0x00 or 0x7F control bytes", async () => {
  for (const rel of ["/lib/cee/semantic-knowledge.ts", "/lib/cee/knowledge.ts"]) {
    const raw = await readFile(root + rel);
    assert.equal(raw.includes(0x00), false, `${rel} must not contain NULL byte 0x00`);
    assert.equal(raw.includes(0x7f), false, `${rel} must not contain DEL byte 0x7F`);
  }
});
