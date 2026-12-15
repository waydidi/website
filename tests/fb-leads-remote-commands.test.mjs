import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { Miniflare } from "miniflare";
import { migrationStatements } from "./helpers/migrations.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("test")}}',
  compatibilityDate: "2026-05-22",
  d1Databases: ["DB"],
});
const db = await mf.getD1Database("DB");

const TOKEN = "r".repeat(40);
const WEBHOOK_SECRET = "s".repeat(24);
const ADMIN_CHAT = "-100";
const COMMENT_CHAT = "-200";
const DRIVER_CHAT = "-300";
const CLIENT_A = "11111111-1111-4111-8111-111111111111";
const CLIENT_B = "22222222-2222-4222-8222-222222222222";

const env = {
  DB: db,
  TELEGRAM_BOT_TOKEN: "bot-token",
  TELEGRAM_WEBHOOK_SECRET: WEBHOOK_SECRET,
  TELEGRAM_CHAT_ID: ADMIN_CHAT,
  TELEGRAM_COMMENT_CHAT_ID: COMMENT_CHAT,
  TELEGRAM_DRIVER_CHAT_ID: DRIVER_CHAT,
  FB_LEADS_ENABLED: "true",
  FB_LEADS_INGEST_TOKEN: TOKEN,
  FB_LEADS_REPLY_QUEUE_ENABLED: "true",
};
globalThis.__fbrcTest = { env };

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
  plugins: [
    {
      name: "fbrc-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0fbrc-env";
        if (id === "@/lib/cee/quotes" || id.endsWith("/lib/cee/quotes")) return "\0fbrc-quotes";
      },
      load(id) {
        if (id === "\0fbrc-env") return "export const env = globalThis.__fbrcTest.env;";
        if (id === "\0fbrc-quotes") return 'export async function quoteTransfer(){return {ok:false,reason:"x",handover:false}} export async function findPlace(){return null}';
      },
    },
  ],
});
after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__fbrcTest;
});

const rules = await vite.ssrLoadModule("/lib/fb-leads-rules.ts");
const fl = await vite.ssrLoadModule("/lib/telegram/fb-leads.ts");
const cmdRoute = await vite.ssrLoadModule("/app/api/integrations/fb-leads/commands/route.ts");
const webhookRoute = await vite.ssrLoadModule("/app/api/integrations/telegram/webhook/route.ts");

// Seed minimal webhook tables needed by telegram/webhook/route.ts + apply migration 0154 cleanly
const mig0154 = migrationStatements(await readFile(root + "/drizzle/0154_fb_leads_remote_commands.sql", "utf8"))
  .map((s) => s.trim())
  .filter(Boolean);
const mig0155 = migrationStatements(await readFile(root + "/drizzle/0155_fb_leads_remote_settings.sql", "utf8"))
  .map((s) => s.trim())
  .filter(Boolean);
await db.batch([...mig0154, ...mig0155].map((s) => db.prepare(s)));
await db.prepare("CREATE TABLE IF NOT EXISTS telegram_events (update_id INTEGER PRIMARY KEY, event_type TEXT NOT NULL, processing_status TEXT NOT NULL, processed_at TEXT NOT NULL)").run();
await db.prepare("CREATE TABLE IF NOT EXISTS telegram_admins (telegram_user_id TEXT PRIMARY KEY, display_name TEXT NOT NULL, staff_id TEXT, enabled INTEGER NOT NULL DEFAULT 1)").run();

let tgCalls = [];
let nextMsgId = 500;
globalThis.fetch = async (url, init) => {
  const method = String(url).split("/").pop();
  const body = JSON.parse(String(init?.body ?? "{}"));
  const id = ++nextMsgId;
  tgCalls.push({ method, body, id });
  return Response.json({ ok: true, result: { message_id: id, chat: { id: Number(body.chat_id ?? 0) } } });
};

let updateSeq = 1000;
function postCmd(body, token = TOKEN, rawOverride = null) {
  return cmdRoute.POST(
    new Request("https://waydidi.com/api/integrations/fb-leads/commands", {
      method: "POST",
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        "content-type": "application/json",
      },
      body: rawOverride !== null ? rawOverride : JSON.stringify(body),
    }),
  );
}

function postWebhook(update) {
  return webhookRoute.POST(
    new Request("https://waydidi.com/api/integrations/telegram/webhook", {
      method: "POST",
      headers: {
        "x-telegram-bot-api-secret-token": WEBHOOK_SECRET,
        "content-type": "application/json",
      },
      body: JSON.stringify({ update_id: ++updateSeq, ...update }),
    }),
  );
}

beforeEach(async () => {
  await fl.ensureLeadTables();
  await db.prepare("DELETE FROM fb_leads").run();
  await db.prepare("DELETE FROM fb_leads_remote_commands").run();
  await db.prepare("DELETE FROM fb_leads_remote_clients").run();
  await db.prepare("DELETE FROM fb_leads_remote_settings").run();
  await db.prepare("DELETE FROM telegram_events").run();
  await db.prepare("DELETE FROM telegram_admins").run();
  await db.prepare("INSERT INTO telegram_admins(telegram_user_id,display_name,staff_id,enabled) VALUES('101','Anna','staff-1',1)").run();
  await db.prepare("INSERT INTO telegram_admins(telegram_user_id,display_name,staff_id,enabled) VALUES('102','DisabledBob','staff-2',0)").run();
  tgCalls = [];
  env.FB_LEADS_ENABLED = "true";
  env.FB_LEADS_REPLY_QUEUE_ENABLED = "true";
});

// ---- 1. Pure parser & validator tests ----

test("parseCollectCommand strictly validates Facebook group root URLs and rejects all unsafe inputs", () => {
  assert.deepEqual(rules.parseCollectCommand("/collect"), { kind: "collect_next" });
  assert.deepEqual(rules.parseCollectCommand("  /collect@WaydidiBot  "), { kind: "collect_next" });
  assert.deepEqual(rules.parseCollectCommand("/collect https://www.facebook.com/groups/thaitravel/"), {
    kind: "collect_group",
    groupKey: "thaitravel",
  });
  assert.deepEqual(
    rules.parseCollectCommand("/collect@WaydidiBot https://web.facebook.com/groups/1234567890?sorting_setting=CHRONOLOGICAL"),
    { kind: "collect_group", groupKey: "1234567890" },
  );
  assert.deepEqual(rules.parseCollectCommand("/collect https://www.facebook.com/groups/bkk.expats_2026"), {
    kind: "collect_group",
    groupKey: "bkk.expats_2026",
  });

  // Not a /collect command -> null
  for (const non of ["", "hello", "/collectfoo", "/c hello", "/reply_queue"]) {
    assert.equal(rules.parseCollectCommand(non), null, "should be null: " + non);
  }

  // Unsafe or malformed arguments -> { error }
  const badArgs = [
    "/collect https://www.facebook.com/groups/thaitravel/posts/1234567890/",
    "/collect https://www.facebook.com/groups/thaitravel/permalink/1234567890/",
    "/collect https://www.facebook.com/groups/thaitravel/members",
    "/collect https://m.facebook.com/groups/thaitravel/",
    "/collect https://facebook.com/groups/thaitravel/",
    "/collect https://evil.example/groups/thaitravel/",
    "/collect http://www.facebook.com/groups/thaitravel/",
    "/collect https://www.facebook.com:443/groups/thaitravel/",
    "/collect https://www.facebook.com:8443/groups/thaitravel/",
    "/collect https://user:pass@www.facebook.com/groups/thaitravel/",
    "/collect https://www.facebook.com/groups/..%2fadmin/",
    "/collect https://www.facebook.com/groups/foo..bar/",
    "/collect https://www.facebook.com/groups/feed/",
    "/collect https://www.facebook.com/groups/discover/",
    "/collect https://www.facebook.com/groups/search/",
    "/collect https://www.facebook.com/groups/settings/",
    "/collect https://www.facebook.com/groups/about/",
    "/collect https://www.facebook.com/groups/a https://www.facebook.com/groups/b",
    "/collect https://www.facebook.com/groups/" + "a".repeat(101),
    "/collect " + "https://www.facebook.com/groups/abc?" + "x=".repeat(1100),
    "/collect not-a-url",
  ];
  for (const bad of badArgs) {
    const out = rules.parseCollectCommand(bad);
    assert.ok(out && "error" in out, "must reject: " + bad);
  }
});

test("parseRemoteCallback, parseReplyQueueCommand, and readRemoteCommandRequest enforce strict schemas", () => {
  assert.equal(rules.parseRemoteCallback("fbrc_start"), "start");
  assert.equal(rules.parseRemoteCallback("fbrc_stop"), "stop");
  assert.equal(rules.parseRemoteCallback("fbrc_status"), "status");
  for (const bad of ["", "fbrc_other", "fbrc_start:1", "fl_posted:abc"]) {
    assert.equal(rules.parseRemoteCallback(bad), null, "reject callback: " + bad);
  }

  assert.equal(rules.parseReplyQueueCommand("/reply_queue"), true);
  assert.equal(rules.parseReplyQueueCommand("/reply_queue@WaydidiBot"), true);
  assert.equal(rules.parseReplyQueueCommand("/reply_queue extra"), false);
  assert.equal(rules.parseReplyQueueCommand("/collect"), false);

  // Valid poll / complete / fail
  const p = rules.readRemoteCommandRequest({
    action: "poll",
    clientId: CLIENT_A,
    state: "idle",
    activeCommandId: "0123456789abcdef",
    runsToday: 2,
    groupsEnabled: 5,
    replyActive: false,
    replyMode: "telegram",
  });
  assert.ok(!("error" in p) && p.action === "poll" && p.runsToday === 2);

  const c = rules.readRemoteCommandRequest({
    action: "complete",
    clientId: CLIENT_A,
    id: "0123456789abcdef",
    result: { groupKey: "thaitravel", groupName: "Thai <Travel>", posts: 12, leads: 3, reason: "enough" },
  });
  assert.ok(!("error" in c) && c.action === "complete" && c.result.leads === 3);

  const f = rules.readRemoteCommandRequest({
    action: "fail",
    clientId: CLIENT_A,
    id: "0123456789abcdef",
    reason: "login_required",
  });
  assert.ok(!("error" in f) && f.action === "fail" && f.reason === "login_required");

  // Rejections: bad UUID, bad id, unknown fields, invalid reason, negative int, huge result
  for (const bad of [
    null,
    [],
    { action: "poll", clientId: "not-a-uuid", state: "idle" },
    { action: "poll", clientId: CLIENT_A, state: "idle", extra: 1 },
    { action: "poll", clientId: CLIENT_A, state: "unknown" },
    { action: "poll", clientId: CLIENT_A, state: "idle", activeCommandId: "BAD" },
    { action: "poll", clientId: CLIENT_A, state: "idle", runsToday: -1 },
    { action: "complete", clientId: CLIENT_A, id: "short", result: {} },
    { action: "complete", clientId: CLIENT_A, id: "0123456789abcdef", result: { unknown: 1 } },
    { action: "complete", clientId: CLIENT_A, id: "0123456789abcdef", result: { reason: "bogus" } },
    { action: "complete", clientId: CLIENT_A, id: "0123456789abcdef", result: { groupKey: "../etc" } },
    { action: "fail", clientId: CLIENT_A, id: "0123456789abcdef", reason: "stack_trace" },
    { action: "fail", clientId: CLIENT_A, id: "0123456789abcdef", reason: "paused", rogue: true },
  ]) {
    const out = rules.readRemoteCommandRequest(bad);
    assert.ok("error" in out, "must reject body: " + JSON.stringify(bad));
  }
});

// ---- 2. Dedicated /api/integrations/fb-leads/commands endpoint & D1 semantics ----

test("/commands API enforces feature flag (404), Bearer auth (401), 4KB cap (413), and Cache-Control: no-store", async () => {
  env.FB_LEADS_ENABLED = "";
  const offRes = await postCmd({ action: "poll", clientId: CLIENT_A, state: "idle" });
  assert.equal(offRes.status, 404);
  assert.equal(offRes.headers.get("cache-control"), "no-store");

  // Works when FB_LEADS_ENABLED=true even if FB_LEADS_REPLY_QUEUE_ENABLED is off!
  env.FB_LEADS_ENABLED = "true";
  env.FB_LEADS_REPLY_QUEUE_ENABLED = "";
  const unauth = await postCmd({ action: "poll", clientId: CLIENT_A, state: "idle" }, "wrong");
  assert.equal(unauth.status, 401);
  assert.equal(unauth.headers.get("cache-control"), "no-store");

  const huge = await postCmd({}, TOKEN, '{"x":"' + "a".repeat(4100) + '"}');
  assert.equal(huge.status, 413);
  assert.equal(huge.headers.get("cache-control"), "no-store");

  const okRes = await postCmd({ action: "poll", clientId: CLIENT_A, state: "idle" });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get("cache-control"), "no-store");
  const json = await okRes.json();
  assert.equal(json.ok, true);
  assert.equal(json.command, null);
});

test("atomic single-claim across 2 clients, reply_stop priority, and state gating", async () => {
  const t0 = new Date("2026-12-10T10:00:00Z");
  const exp = new Date(t0.getTime() + 10 * 60_000).toISOString();

  // Seed an older collect_next and a newer reply_stop
  await db
    .prepare("INSERT INTO fb_leads_remote_commands(id,kind,group_key,chat_id,reply_message_id,requested_by,requested_by_id,status,expires_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'pending',?,?,?)")
    .bind("aaaa000000000001", "collect_next", null, COMMENT_CHAT, 10, "Anna", "101", exp, "2026-12-10T09:58:00Z", "2026-12-10T09:58:00Z")
    .run();
  await db
    .prepare("INSERT INTO fb_leads_remote_commands(id,kind,group_key,chat_id,reply_message_id,requested_by,requested_by_id,status,expires_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'pending',?,?,?)")
    .bind("bbbb000000000002", "reply_stop", null, COMMENT_CHAT, 11, "Anna", "101", exp, "2026-12-10T09:59:00Z", "2026-12-10T09:59:00Z")
    .run();

  // Client in collecting/followup claims nothing
  const busyPoll = await fl.remoteCommandApi(
    { action: "poll", clientId: CLIENT_A, state: "collecting", activeCommandId: null, runsToday: 0, groupsEnabled: 1, replyActive: false, replyMode: "telegram" },
    { now: () => t0 },
  );
  assert.equal(busyPoll.command, null);

  // Client in replying claims ONLY reply_stop (prioritized over older collect_next!)
  const replyPoll = await fl.remoteCommandApi(
    { action: "poll", clientId: CLIENT_A, state: "replying", activeCommandId: null, runsToday: 0, groupsEnabled: 1, replyActive: true, replyMode: "telegram" },
    { now: () => t0 },
  );
  assert.equal(replyPoll.command?.id, "bbbb000000000002");
  assert.equal(replyPoll.command?.kind, "reply_stop");

  // Still replying: does NOT claim remaining collect_next
  const replyPoll2 = await fl.remoteCommandApi(
    { action: "poll", clientId: CLIENT_A, state: "replying", activeCommandId: null, runsToday: 0, groupsEnabled: 1, replyActive: true, replyMode: "telegram" },
    { now: () => t0 },
  );
  assert.equal(replyPoll2.command, null);

  // Two idle clients race for collect_next: exactly ONE claims it
  const [r1, r2] = await Promise.all([
    fl.remoteCommandApi({ action: "poll", clientId: CLIENT_A, state: "idle", activeCommandId: null, runsToday: 0, groupsEnabled: 1, replyActive: false, replyMode: "telegram" }, { now: () => t0 }),
    fl.remoteCommandApi({ action: "poll", clientId: CLIENT_B, state: "idle", activeCommandId: null, runsToday: 0, groupsEnabled: 1, replyActive: false, replyMode: "telegram" }, { now: () => t0 }),
  ]);
  const winners = [r1, r2].filter((r) => r.command !== null);
  assert.equal(winners.length, 1, "exactly one client must win atomic claim");
  assert.equal(winners[0].command.id, "aaaa000000000001");

  // Paused client can still claim a pending command so it can fail-fast("paused")
  await db
    .prepare("INSERT INTO fb_leads_remote_commands(id,kind,group_key,chat_id,reply_message_id,requested_by,requested_by_id,status,expires_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'pending',?,?,?)")
    .bind("cccc000000000003", "collect_group", "thaitravel", COMMENT_CHAT, 12, "Anna", "101", exp, "2026-12-10T09:59:30Z", "2026-12-10T09:59:30Z")
    .run();
  const pausedPoll = await fl.remoteCommandApi(
    { action: "poll", clientId: CLIENT_B, state: "paused", activeCommandId: null, runsToday: 0, groupsEnabled: 1, replyActive: false, replyMode: "telegram" },
    { now: () => t0 },
  );
  assert.equal(pausedPoll.command?.id, "cccc000000000003");
});

test("heartbeat lease renewal, pending TTL expiry, stale-claim failure (no re-queue), idempotent complete, and Start Reply Queue button gating", async () => {
  const t0 = new Date("2026-12-10T10:00:00Z");
  const exp = new Date(t0.getTime() + 10 * 60_000).toISOString();

  // 1) Seed a claimed collect job and renew its lease via activeCommandId every 4 min up to 20 min
  await db
    .prepare("INSERT INTO fb_leads_remote_commands(id,kind,group_key,chat_id,reply_message_id,requested_by,requested_by_id,status,client_id,expires_at,claimed_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'claimed',?,?,?,?,?)")
    .bind("1111000000000001", "collect_group", "thaitravel", COMMENT_CHAT, 21, "Anna", "101", CLIENT_A, exp, t0.toISOString(), t0.toISOString(), t0.toISOString())
    .run();

  for (const mins of [4, 8, 12, 16, 20]) {
    const t = new Date(t0.getTime() + mins * 60_000);
    await fl.remoteCommandApi(
      { action: "poll", clientId: CLIENT_A, state: "collecting", activeCommandId: "1111000000000001", runsToday: 1, groupsEnabled: 2, replyActive: false, replyMode: "telegram" },
      { now: () => t },
    );
    const row = await db.prepare("SELECT status FROM fb_leads_remote_commands WHERE id=?").bind("1111000000000001").first();
    assert.equal(row.status, "claimed", `must stay claimed at ${mins} min with heartbeat`);
  }

  // Complete with replyQueueOn() === true -> attaches Start Reply Queue + Status buttons
  const tDone = new Date(t0.getTime() + 21 * 60_000);
  const done1 = await fl.remoteCommandApi(
    { action: "complete", clientId: CLIENT_A, id: "1111000000000001", result: { groupKey: "thaitravel", groupName: "Thai <Travel>", posts: 15, leads: 4, reason: "enough" } },
    { now: () => tDone },
  );
  assert.deepEqual(done1, { ok: true });
  assert.equal(tgCalls.length, 1);
  assert.equal(tgCalls[0].body.chat_id, COMMENT_CHAT);
  assert.match(tgCalls[0].body.text, /Thai &lt;Travel&gt;/);
  assert.match(tgCalls[0].body.text, /Posts read: <b>15<\/b> · Leads found: <b>4<\/b>/);
  assert.deepEqual(tgCalls[0].body.reply_markup?.inline_keyboard, [
    [{ text: "▶ Start Reply Queue", callback_data: "fbrc_start" }, { text: "↻ Status", callback_data: "fbrc_status" }],
  ]);

  // Idempotent duplicate complete -> alreadyDone: true, ZERO second Telegram post!
  const done2 = await fl.remoteCommandApi(
    { action: "complete", clientId: CLIENT_A, id: "1111000000000001", result: { groupKey: "thaitravel", posts: 15, leads: 4, reason: "enough" } },
    { now: () => tDone },
  );
  assert.deepEqual(done2, { ok: true, alreadyDone: true });
  assert.equal(tgCalls.length, 1, "idempotent complete must not double-post");

  // 2) Complete with replyQueueOn() === false -> omits Start Reply Queue button
  env.FB_LEADS_REPLY_QUEUE_ENABLED = "";
  tgCalls = [];
  await db
    .prepare("INSERT INTO fb_leads_remote_commands(id,kind,group_key,chat_id,reply_message_id,requested_by,requested_by_id,status,client_id,expires_at,claimed_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'claimed',?,?,?,?,?)")
    .bind("2222000000000002", "collect_next", "phuket", ADMIN_CHAT, 22, "Anna", "101", CLIENT_A, exp, t0.toISOString(), t0.toISOString(), t0.toISOString())
    .run();
  await fl.remoteCommandApi(
    { action: "complete", clientId: CLIENT_A, id: "2222000000000002", result: { groupKey: "phuket", groupName: "Phuket Travel", posts: 5, leads: 1, reason: "end" } },
    { now: () => t0 },
  );
  assert.equal(tgCalls.length, 1);
  assert.equal(tgCalls[0].body.reply_markup, undefined, "Start Reply Queue button must be omitted when replyQueueOn() is false");

  // 3) Pending TTL expiry (10 min) + stale claimed command (never re-queued!)
  tgCalls = [];
  await db
    .prepare("INSERT INTO fb_leads_remote_commands(id,kind,group_key,chat_id,reply_message_id,requested_by,requested_by_id,status,expires_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'pending',?,?,?)")
    .bind("3333000000000003", "collect_next", null, COMMENT_CHAT, 23, "Anna", "101", exp, t0.toISOString(), t0.toISOString())
    .run();
  await db
    .prepare("INSERT INTO fb_leads_remote_commands(id,kind,group_key,chat_id,reply_message_id,requested_by,requested_by_id,status,client_id,expires_at,claimed_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'claimed',?,?,?,?,?)")
    .bind("4444000000000004", "collect_group", "krabi", COMMENT_CHAT, 24, "Anna", "101", CLIENT_A, exp, t0.toISOString(), t0.toISOString(), t0.toISOString())
    .run();

  const tLater = new Date(t0.getTime() + 11 * 60_000);
  const cleaned = await fl.cleanupRemoteCommands(tLater);
  assert.deepEqual(cleaned, { expired: 1, lost: 1 });
  const rExp = await db.prepare("SELECT status FROM fb_leads_remote_commands WHERE id=?").bind("3333000000000003").first();
  const rLost = await db.prepare("SELECT status,result_json FROM fb_leads_remote_commands WHERE id=?").bind("4444000000000004").first();
  assert.equal(rExp.status, "expired");
  assert.equal(rLost.status, "failed");
  assert.equal(JSON.parse(rLost.result_json).reason, "client_lost");
  assert.equal(tgCalls.length, 2, "must notify once for expired and once for client_lost");

  // Running cleanup again does NOT double-notify
  await fl.cleanupRemoteCommands(tLater);
  assert.equal(tgCalls.length, 2);

  // 4) 30-day retention cleanup in purgeOldLeads
  const oldIso = "2026-10-01T00:00:00.000Z";
  await db.prepare("UPDATE fb_leads_remote_commands SET created_at=? WHERE id=?").bind(oldIso, "3333000000000003").run();
  await db.prepare("UPDATE fb_leads_remote_clients SET last_seen_at=? WHERE client_id=?").bind(oldIso, CLIENT_A).run();
  await fl.purgeOldLeads(tLater);
  const oldCmd = await db.prepare("SELECT id FROM fb_leads_remote_commands WHERE id=?").bind("3333000000000003").first();
  const oldClient = await db.prepare("SELECT client_id FROM fb_leads_remote_clients WHERE client_id=?").bind(CLIENT_A).first();
  assert.equal(oldCmd, null);
  assert.equal(oldClient, null);
});

// ---- 3. Telegram webhook routing (Comment + Admin groups, strict team auth, dedupe, spam cap, paused/offline UX) ----

test("webhook routes /collect, /reply_queue, and fbrc_* in BOTH Comment and Admin groups strictly for approved admins", async () => {
  // Online Chrome heartbeat
  const nowIso = new Date().toISOString();
  await db
    .prepare("INSERT INTO fb_leads_remote_clients(client_id,last_seen_at,active_state,active_command_id,collect_runs_today,collect_groups_enabled,reply_active,reply_mode,updated_at) VALUES(?,?, 'idle', NULL, 1, 3, 0, 'telegram', ?)")
    .bind(CLIENT_A, nowIso, nowIso)
    .run();

  // 1) Non-admin in Comment group is REJECTED
  await postWebhook({
    message: { message_id: 1, chat: { id: Number(COMMENT_CHAT), type: "supergroup" }, from: { id: 999, is_bot: false, first_name: "Stranger" }, text: "/collect" },
  });
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM fb_leads_remote_commands").first()).n, 0);
  assert.ok(tgCalls.some((c) => c.method === "sendMessage" && /Only the Waydidi Telegram team/.test(c.body.text)));

  // 2) Disabled admin (enabled=0) in Admin group is REJECTED
  tgCalls = [];
  await postWebhook({
    message: { message_id: 2, chat: { id: Number(ADMIN_CHAT), type: "supergroup" }, from: { id: 102, is_bot: false, first_name: "Bob" }, text: "/collect" },
  });
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM fb_leads_remote_commands").first()).n, 0);

  // 3) Driver group and unknown group are REJECTED (even for approved admin)
  tgCalls = [];
  await postWebhook({
    message: { message_id: 3, chat: { id: Number(DRIVER_CHAT), type: "supergroup" }, from: { id: 101, is_bot: false, first_name: "Anna" }, text: "/collect" },
  });
  await postWebhook({
    message: { message_id: 4, chat: { id: -9999, type: "supergroup" }, from: { id: 101, is_bot: false, first_name: "Anna" }, text: "/collect" },
  });
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM fb_leads_remote_commands").first()).n, 0);

  // 4) Approved admin in Comment group queues /collect <link>, and duplicate /collect is deduped
  tgCalls = [];
  await postWebhook({
    message: { message_id: 5, chat: { id: Number(COMMENT_CHAT), type: "supergroup" }, from: { id: 101, is_bot: false, first_name: "Anna" }, text: "/collect https://www.facebook.com/groups/thaitravel/" },
  });
  const rows = (await db.prepare("SELECT kind,group_key,chat_id,status FROM fb_leads_remote_commands").all()).results;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, "collect_group");
  assert.equal(rows[0].group_key, "thaitravel");
  assert.equal(rows[0].chat_id, COMMENT_CHAT);
  assert.ok(tgCalls.some((c) => c.method === "sendMessage" && /Queued Collect/.test(c.body.text)));

  // Second /collect while pending -> deduped!
  tgCalls = [];
  await postWebhook({
    message: { message_id: 6, chat: { id: Number(ADMIN_CHAT), type: "supergroup" }, from: { id: 101, is_bot: false, first_name: "Anna" }, text: "/collect" },
  });
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM fb_leads_remote_commands").first()).n, 1);
  assert.ok(tgCalls.some((c) => c.method === "sendMessage" && /already pending or running/.test(c.body.text)));

  // 5) /reply_queue works in Admin group AND fbrc_start callback works in Comment group (and rejects non-admin & driver group)
  tgCalls = [];
  await postWebhook({
    message: { message_id: 7, chat: { id: Number(ADMIN_CHAT), type: "supergroup" }, from: { id: 101, is_bot: false, first_name: "Anna" }, text: "/reply_queue" },
  });
  assert.ok(tgCalls.some((c) => c.method === "sendMessage" && /Chrome online/.test(c.body.text) && c.body.reply_markup?.inline_keyboard?.flat().some((b) => b.callback_data === "fbrc_start")));

  // Non-admin tapping fbrc_start in Comment group -> rejected
  tgCalls = [];
  await postWebhook({
    callback_query: { id: "q-unauth", from: { id: 999, is_bot: false, first_name: "Stranger" }, data: "fbrc_start", message: { message_id: 50, chat: { id: Number(COMMENT_CHAT), type: "supergroup" }, text: "done" } },
  });
  assert.ok(tgCalls.some((c) => c.method === "answerCallbackQuery" && c.body.show_alert === true));
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM fb_leads_remote_commands WHERE kind='reply_start'").first()).n, 0);

  // Approved admin tapping fbrc_start in Comment group -> queued!
  tgCalls = [];
  await postWebhook({
    callback_query: { id: "q-start", from: { id: 101, is_bot: false, first_name: "Anna" }, data: "fbrc_start", message: { message_id: 51, chat: { id: Number(COMMENT_CHAT), type: "supergroup" }, text: "Collect finished" } },
  });
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM fb_leads_remote_commands WHERE kind='reply_start'").first()).n, 1);
});

test("paused fail-fast, offline warning with 10-min TTL, and 10-commands/10-min global spam cap", async () => {
  const now = new Date("2026-12-10T12:00:00Z");

  // 1) Online + paused -> fail-fast without queueing!
  await db
    .prepare("INSERT INTO fb_leads_remote_clients(client_id,last_seen_at,active_state,updated_at) VALUES(?,?, 'paused', ?)")
    .bind(CLIENT_A, new Date(now.getTime() - 10_000).toISOString(), now.toISOString())
    .run();
  await fl.handleCollectCommand("/collect", COMMENT_CHAT, 30, { name: "Anna", telegramUserId: "101" }, { now: () => now });
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM fb_leads_remote_commands").first()).n, 0);
  assert.ok(tgCalls.some((c) => /extension is paused/.test(c.body.text)));

  // 2) Offline (> 90s stale) -> still queues with 10-min TTL + warns clearly
  tgCalls = [];
  await db
    .prepare("UPDATE fb_leads_remote_clients SET active_state='idle', last_seen_at=? WHERE client_id=?")
    .bind(new Date(now.getTime() - 15 * 60_000).toISOString(), CLIENT_A)
    .run();
  await fl.handleCollectCommand("/collect", COMMENT_CHAT, 31, { name: "Anna", telegramUserId: "101" }, { now: () => now });
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM fb_leads_remote_commands").first()).n, 1);
  assert.ok(tgCalls.some((c) => /expires in 10 min/.test(c.body.text) && /15 min ago/.test(c.body.text)));

  // 3) Global spam cap: 10 commands in last 10 min blocks the 11th
  const exp = new Date(now.getTime() + 10 * 60_000).toISOString();
  await db.prepare("UPDATE fb_leads_remote_commands SET status='completed'").run();
  for (let i = 1; i < 10; i++) {
    await db
      .prepare("INSERT INTO fb_leads_remote_commands(id,kind,chat_id,requested_by,requested_by_id,status,expires_at,created_at,updated_at) VALUES(?,'reply_stop',?, 'Anna','101','completed',?,?,?)")
      .bind("999900000000000" + i, COMMENT_CHAT, exp, now.toISOString(), now.toISOString())
      .run();
  }
  tgCalls = [];
  await fl.handleCollectCommand("/collect", COMMENT_CHAT, 32, { name: "Anna", telegramUserId: "101" }, { now: () => now });
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM fb_leads_remote_commands WHERE status='pending'").first()).n, 0);
  assert.ok(tgCalls.some((c) => /max 10 per 10 minutes/.test(c.body.text)));
});

test("collect complete accepts runner.js reason='left' and syncs fb_leads_remote_clients on complete and fail", async () => {
  const t0 = new Date("2026-12-10T10:30:00Z");
  const t1 = new Date("2026-12-10T10:31:00Z");
  const t2 = new Date("2026-12-10T10:32:00Z");
  const exp = new Date(t0.getTime() + 10 * 60_000).toISOString();

  // Schema parser accepts reason: "left"
  const parsed = rules.readRemoteCommandRequest({
    action: "complete",
    clientId: CLIENT_A,
    id: "aaaa000000000001",
    result: { groupKey: "thaitravel", groupName: "Thai Travel", posts: 6, leads: 1, reason: "left" },
  });
  assert.ok(!("error" in parsed));
  assert.equal(parsed.result.reason, "left");

  // Seed client in collecting state with active_command_id set
  await db
    .prepare("INSERT INTO fb_leads_remote_clients(client_id,last_seen_at,active_state,active_command_id,collect_runs_today,collect_groups_enabled,reply_active,reply_mode,updated_at) VALUES(?,?,'collecting',?,1,2,0,'telegram',?)")
    .bind(CLIENT_A, t0.toISOString(), "aaaa000000000001", t0.toISOString())
    .run();
  await db
    .prepare("INSERT INTO fb_leads_remote_commands(id,kind,group_key,chat_id,reply_message_id,requested_by,requested_by_id,status,client_id,expires_at,claimed_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'claimed',?,?,?,?,?)")
    .bind("aaaa000000000001", "collect_group", "thaitravel", COMMENT_CHAT, 41, "Anna", "101", CLIENT_A, exp, t0.toISOString(), t0.toISOString(), t0.toISOString())
    .run();

  const res = await fl.remoteCommandApi(parsed, { now: () => t1 });
  assert.deepEqual(res, { ok: true });
  assert.equal(tgCalls.length, 1);
  assert.match(tgCalls[0].body.text, /Status: paused \(left group page\)/);

  // Client state & active_command_id cleared immediately (no waiting for next 30s poll)
  const clientAfterComplete = await db.prepare("SELECT active_state,active_command_id,last_seen_at FROM fb_leads_remote_clients WHERE client_id=?").bind(CLIENT_A).first();
  assert.equal(clientAfterComplete.active_state, "idle");
  assert.equal(clientAfterComplete.active_command_id, null);
  assert.equal(clientAfterComplete.last_seen_at, t1.toISOString());

  // Failing a collect command while reply_active=1 clears active_command_id and returns active_state='replying'
  await db
    .prepare("UPDATE fb_leads_remote_clients SET active_state='collecting',active_command_id=?,reply_active=1 WHERE client_id=?")
    .bind("aaaa000000000002", CLIENT_A)
    .run();
  await db
    .prepare("INSERT INTO fb_leads_remote_commands(id,kind,group_key,chat_id,reply_message_id,requested_by,requested_by_id,status,client_id,expires_at,claimed_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'claimed',?,?,?,?,?)")
    .bind("aaaa000000000002", "collect_next", "phuket", COMMENT_CHAT, 42, "Anna", "101", CLIENT_A, exp, t1.toISOString(), t1.toISOString(), t1.toISOString())
    .run();

  const failRes = await fl.remoteCommandApi(
    { action: "fail", clientId: CLIENT_A, id: "aaaa000000000002", reason: "tab_closed" },
    { now: () => t2 },
  );
  assert.deepEqual(failRes, { ok: true });
  const clientAfterFail = await db.prepare("SELECT active_state,active_command_id,last_seen_at FROM fb_leads_remote_clients WHERE client_id=?").bind(CLIENT_A).first();
  assert.equal(clientAfterFail.active_state, "replying");
  assert.equal(clientAfterFail.active_command_id, null);
  assert.equal(clientAfterFail.last_seen_at, t2.toISOString());
});

test("completing reply_start and reply_stop syncs fb_leads_remote_clients before redrawing /reply_queue card", async () => {
  const t0 = new Date("2026-12-10T11:00:00Z");
  const tStart = new Date("2026-12-10T11:00:10Z");
  const tStop = new Date("2026-12-10T11:00:20Z");
  const exp = new Date(t0.getTime() + 10 * 60_000).toISOString();

  // Seed online client initially idle with reply_active=0
  await db
    .prepare("INSERT INTO fb_leads_remote_clients(client_id,last_seen_at,active_state,active_command_id,collect_runs_today,collect_groups_enabled,reply_active,reply_mode,updated_at) VALUES(?,?,'idle',NULL,0,2,0,'telegram',?)")
    .bind(CLIENT_A, t0.toISOString(), t0.toISOString())
    .run();

  // Claimed reply_start linked to status_message_id 555
  await db
    .prepare("INSERT INTO fb_leads_remote_commands(id,kind,group_key,chat_id,reply_message_id,status_message_id,requested_by,requested_by_id,status,client_id,expires_at,claimed_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,'claimed',?,?,?,?,?)")
    .bind("bbbb000000000001", "reply_start", null, COMMENT_CHAT, 555, 555, "Anna", "101", CLIENT_A, exp, t0.toISOString(), t0.toISOString(), t0.toISOString())
    .run();

  tgCalls = [];
  const startDone = await fl.remoteCommandApi(
    { action: "complete", clientId: CLIENT_A, id: "bbbb000000000001", result: { replyActive: true, postedToday: 2, dailyCap: 15, reason: "started" } },
    { now: () => tStart },
  );
  assert.deepEqual(startDone, { ok: true });

  const clientStarted = await db.prepare("SELECT reply_active,active_state,last_seen_at FROM fb_leads_remote_clients WHERE client_id=?").bind(CLIENT_A).first();
  assert.equal(clientStarted.reply_active, 1);
  assert.equal(clientStarted.active_state, "replying");
  assert.equal(clientStarted.last_seen_at, tStart.toISOString());

  const startEdit = tgCalls.find((c) => c.method === "editMessageText");
  assert.ok(startEdit, "reply_start must edit the /reply_queue status card");
  assert.equal(startEdit.body.message_id, 555);
  assert.match(startEdit.body.text, /Reply Queue: <b>Active<\/b>/);
  assert.doesNotMatch(startEdit.body.text, /Reply Queue: <b>Idle<\/b>/);
  assert.match(startEdit.body.text, /replying/);

  // Claimed reply_stop linked to status_message_id 555
  await db
    .prepare("INSERT INTO fb_leads_remote_commands(id,kind,group_key,chat_id,reply_message_id,status_message_id,requested_by,requested_by_id,status,client_id,expires_at,claimed_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,'claimed',?,?,?,?,?)")
    .bind("bbbb000000000002", "reply_stop", null, COMMENT_CHAT, 555, 555, "Anna", "101", CLIENT_A, exp, tStart.toISOString(), tStart.toISOString(), tStart.toISOString())
    .run();

  tgCalls = [];
  const stopDone = await fl.remoteCommandApi(
    { action: "complete", clientId: CLIENT_A, id: "bbbb000000000002", result: { replyActive: false, postedToday: 2, dailyCap: 15, reason: "stopped" } },
    { now: () => tStop },
  );
  assert.deepEqual(stopDone, { ok: true });

  const clientStopped = await db.prepare("SELECT reply_active,active_state,last_seen_at FROM fb_leads_remote_clients WHERE client_id=?").bind(CLIENT_A).first();
  assert.equal(clientStopped.reply_active, 0);
  assert.equal(clientStopped.active_state, "idle");
  assert.equal(clientStopped.last_seen_at, tStop.toISOString());

  const stopEdit = tgCalls.find((c) => c.method === "editMessageText");
  assert.ok(stopEdit, "reply_stop must edit the /reply_queue status card");
  assert.equal(stopEdit.body.message_id, 555);
  assert.match(stopEdit.body.text, /Reply Queue: <b>Idle<\/b>/);
  assert.doesNotMatch(stopEdit.body.text, /Reply Queue: <b>Active<\/b>/);
  assert.match(stopEdit.body.text, /idle/);
});

// ---- 4. Chrome Extension VM logic tests (background.js & content.js) ----

test("extension background.js: opt-in disabled does not poll, collect_group uses buildCollectGroupUrl + MV3 hardening, reply_stop releases all replyTabs", async () => {
  const queuePlanSrc = await readFile(root + "/extensions/fb-leads/queue-plan.js", "utf8");
  const collectPlanSrc = await readFile(root + "/extensions/fb-leads/collect-plan.js", "utf8");
  const bgSrc = await readFile(root + "/extensions/fb-leads/background.js", "utf8");

  const localStore = { token: TOKEN, enabled: true, remoteControlEnabled: false, remoteClientId: CLIENT_A, collectGroups: [], replyRun: {} };
  const sessionStore = { replyTabs: {}, followupTabs: {}, remoteCollectJob: null };
  const alarmsCreated = [];
  const alarmsCleared = [];
  const tabsCreated = [];
  const fetchCalls = [];
  const openTabs = new Map();
  let nextTabId = 40;
  let alarmHandler = null;
  let onRemovedHandler = null;
  let scriptImpl = async () => {};
  let sendMsgImpl = async () => ({ ok: true, started: true });

  const makeStorage = (store) => ({
    get: async (defaults) => {
      const out = {};
      for (const [k, v] of Object.entries(defaults)) out[k] = k in store ? structuredClone(store[k]) : v;
      return out;
    },
    set: async (patch) => { Object.assign(store, structuredClone(patch)); },
  });

  const sandbox = {
    console,
    URL,
    Date,
    Math,
    Promise,
    Set,
    Map,
    Object,
    Array,
    Number,
    String,
    Boolean,
    RegExp,
    JSON,
    TextEncoder,
    Uint8Array,
    crypto,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
    importScripts: () => {},
    fetch: async (url, init) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      fetchCalls.push({ url: String(url), body });
      if (String(url).endsWith("/commands") && body.action === "poll" && sandbox.__nextPollCommand) {
        const cmd = sandbox.__nextPollCommand;
        sandbox.__nextPollCommand = null;
        return Response.json({ ok: true, command: cmd, serverTime: new Date().toISOString() });
      }
      return Response.json({ ok: true, done: "released" });
    },
    chrome: {
      runtime: {
        id: "ext-test",
        onInstalled: { addListener: () => {} },
        onStartup: { addListener: () => {} },
        onMessage: { addListener: () => {} },
      },
      storage: {
        local: makeStorage(localStore),
        session: makeStorage(sessionStore),
        onChanged: { addListener: () => {} },
      },
      action: { setBadgeText: () => {}, setBadgeBackgroundColor: () => {} },
      alarms: {
        create: (name, opts) => { alarmsCreated.push({ name, opts }); },
        clear: (name) => { alarmsCleared.push(name); },
        onAlarm: { addListener: (fn) => { alarmHandler = fn; } },
      },
      tabs: {
        create: async (opts) => {
          const id = ++nextTabId;
          const tab = { id, url: opts.url, status: "loading" };
          openTabs.set(id, tab);
          tabsCreated.push(opts);
          return tab;
        },
        get: async (id) => {
          if (!openTabs.has(id)) throw new Error("No tab with id");
          return openTabs.get(id);
        },
        remove: async (id) => { openTabs.delete(id); },
        sendMessage: async (tabId, msg) => sendMsgImpl(tabId, msg),
        onUpdated: { addListener: () => {} },
        onRemoved: { addListener: (fn) => { onRemovedHandler = fn; } },
      },
      scripting: {
        executeScript: async (opts) => scriptImpl(opts),
      },
    },
  };
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(queuePlanSrc, sandbox);
  vm.runInContext(collectPlanSrc, sandbox);
  vm.runInContext(bgSrc, sandbox);

  // 1) Opt-in disabled (default false) -> ZERO poll requests!
  await sandbox.remotePoll();
  assert.equal(fetchCalls.length, 0, "must not poll when remoteControlEnabled is false");
  assert.ok(alarmsCleared.includes("remote-poll"));

  // 2) Enable remoteControlEnabled -> poll claims collect_group, opens exact buildCollectGroupUrl, handles host-permission error -> login_required
  localStore.remoteControlEnabled = true;
  sandbox.__nextPollCommand = { id: "abcd1234abcd1234", kind: "collect_group", groupKey: "thaitravel" };
  // Tab already complete with undefined url (no "tabs" permission after off-origin redirect) + executeScript throws host error
  const origCreate = sandbox.chrome.tabs.create;
  sandbox.chrome.tabs.create = async (opts) => {
    const t = await origCreate(opts);
    openTabs.set(t.id, { id: t.id, url: undefined, status: "complete" });
    return t;
  };
  sendMsgImpl = async () => { throw new Error("Receiving end does not exist"); };
  scriptImpl = async () => { throw new Error("Cannot access contents of url m.facebook.com"); };

  await sandbox.remotePoll();
  assert.equal(tabsCreated.length, 1);
  assert.equal(tabsCreated[0].url, "https://www.facebook.com/groups/thaitravel/?sorting_setting=CHRONOLOGICAL");
  assert.ok(fetchCalls.some((f) => f.body.action === "fail" && f.body.id === "abcd1234abcd1234" && f.body.reason === "login_required"));
  assert.equal(sessionStore.remoteCollectJob, null, "job must be cleared after login_required fail");

  // 3) Remote reply_stop releases ALL open replyTabs (both release and auto_failed for sending:true)
  fetchCalls.length = 0;
  sessionStore.replyTabs = {
    71: { id: "lead000000000001", sending: false },
    72: { id: "lead000000000002", sending: true },
  };
  localStore.replyRun = { active: true, postedToday: 3, dailyCap: 15 };
  sandbox.__nextPollCommand = { id: "ef0123456789abcd", kind: "reply_stop", groupKey: null };

  await sandbox.remotePoll();
  assert.deepEqual(sessionStore.replyTabs, {}, "reply_stop must clear all open replyTabs");
  assert.equal(localStore.replyRun.active, false);
  assert.ok(fetchCalls.some((f) => f.url.endsWith("/reply") && f.body.action === "release" && f.body.id === "lead000000000001"));
  assert.ok(fetchCalls.some((f) => f.url.endsWith("/reply") && f.body.action === "auto_failed" && f.body.id === "lead000000000002"));
  assert.ok(fetchCalls.some((f) => f.url.endsWith("/commands") && f.body.action === "complete" && f.body.id === "ef0123456789abcd" && f.body.result.replyActive === false));

  // Verify alarm + onRemoved listeners were registered
  assert.equal(typeof alarmHandler, "function");
  assert.equal(typeof onRemovedHandler, "function");
});

test("extension content.js: sentLoaded race fix waits for sent cache before scanning and emits remote-collect-result", async () => {
  const ctSrc = await readFile(root + "/extensions/fb-leads/content.js", "utf8");

  let sentCallback = null;
  let onMessageListener = null;
  const runtimeMessages = [];
  let scannedWhileLoaded = null;

  const sandbox = {
    console,
    Date,
    Math,
    Promise,
    Object,
    Array,
    Number,
    String,
    Boolean,
    RegExp,
    AbortController,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
    MutationObserver: class { observe() {} },
    location: { href: "https://www.facebook.com/groups/thaitravel/", pathname: "/groups/thaitravel/", hash: "" },
    document: { title: "Thai Travel | Facebook", body: {} },
    window: {},
    chrome: {
      runtime: {
        id: "ext-test",
        onMessage: { addListener: (fn) => { onMessageListener = fn; } },
        sendMessage: async (msg) => {
          runtimeMessages.push(msg);
          if (msg.type === "is-reply-tab") return { reply: false };
          if (msg.type === "is-followup-tab") return { followup: false };
          if (msg.type === "posts") return { ok: true, accepted: 2, skipped: 0, duplicates: 0 };
          return { ok: true };
        },
      },
      storage: {
        local: {
          get: (defaults, cb) => {
            if ("sent" in defaults && typeof cb === "function") {
              // Hold sent cache resolution to simulate async chrome.storage.local race!
              sentCallback = () => cb({ sent: [] });
              return;
            }
            const out = Object.assign({}, defaults);
            if (typeof cb === "function") cb(out);
            return Promise.resolve(out);
          },
          set: () => Promise.resolve(),
        },
        onChanged: { addListener: () => {} },
      },
    },
  };
  sandbox.window = sandbox;
  sandbox.WaydidiLeads = {
    revealLinks: () => 0,
    expandPosts: () => 0,
    findPosts: () => {
      scannedWhileLoaded = true;
      return [{ url: "https://www.facebook.com/groups/thaitravel/posts/1234567890/", text: "Need a driver to Pattaya", groupName: "Thai Travel" }];
    },
    collect: async ({ scan }) => {
      const r = await scan();
      return { reason: "enough", posts: r.posts, leads: r.leads, read: r.visible > 0 };
    },
    diagnose: () => ({}),
    sample: () => [],
  };

  vm.createContext(sandbox);
  vm.runInContext(ctSrc, sandbox);
  assert.equal(typeof onMessageListener, "function");
  assert.equal(typeof sentCallback, "function");

  // Send immediate remote collect BEFORE sent cache finishes loading
  let ack = null;
  onMessageListener({ type: "collect", commandId: "fedcba9876543210" }, { id: "ext-test" }, (r) => { ack = r; });
  assert.deepEqual({ ...ack }, { ok: true, started: true });

  // Yield microtasks: scan must NOT have run yet because sentLoaded is still pending!
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(scannedWhileLoaded, null, "startRun must await sentLoaded before scanning");

  // Now resolve sent cache -> collect runs and sends remote-collect-result back to background.js
  sentCallback();
  await new Promise((r) => setTimeout(r, 30));

  assert.equal(scannedWhileLoaded, true, "scan runs once sentLoaded resolves");
  const resultMsg = runtimeMessages.find((m) => m.type === "remote-collect-result");
  assert.ok(resultMsg, "must emit remote-collect-result with commandId");
  assert.equal(resultMsg.commandId, "fedcba9876543210");
  assert.equal(resultMsg.groupKey, "thaitravel");
  assert.equal(resultMsg.reason, "enough");
  assert.equal(resultMsg.posts, 1);
  assert.equal(resultMsg.leads, 2);
  assert.equal(resultMsg.read, true);
});

// ---- 5. Auto-Switch Collect Rotation & /collect_switch tests (Spec Section 4.2) ----

test("parseCollectSwitchCommand parses valid targets/toggles, rejects invalid inputs, and never collides with parseCollectCommand", () => {
  assert.deepEqual(rules.parseCollectSwitchCommand("/collect_switch"), { action: "show" });
  assert.deepEqual(rules.parseCollectSwitchCommand("  /collect_switch@WaydidiBot  "), { action: "show" });
  assert.deepEqual(rules.parseCollectSwitchCommand("/collect_switch 5"), { action: "set", autoSwitch: true, target: 5 });
  assert.deepEqual(rules.parseCollectSwitchCommand("/collect_switch 50"), { action: "set", autoSwitch: true, target: 50 });
  assert.deepEqual(rules.parseCollectSwitchCommand("/collect_switch 100"), { action: "set", autoSwitch: true, target: 100 });
  assert.deepEqual(rules.parseCollectSwitchCommand("/collect_switch on"), { action: "set", autoSwitch: true });
  assert.deepEqual(rules.parseCollectSwitchCommand("/collect_switch ON"), { action: "set", autoSwitch: true });
  assert.deepEqual(rules.parseCollectSwitchCommand("/collect_switch off"), { action: "set", autoSwitch: false });
  assert.deepEqual(rules.parseCollectSwitchCommand("/collect_switch 0"), { action: "set", autoSwitch: false });

  for (const bad of [
    "/collect_switch 4",
    "/collect_switch 101",
    "/collect_switch -5",
    "/collect_switch 12.5",
    "/collect_switch 50 extra",
    "/collect_switch abc",
    "/collect_switch 50px",
  ]) {
    const parsed = rules.parseCollectSwitchCommand(bad);
    assert.ok(parsed && "error" in parsed, `expected error for: ${bad}`);
  }

  assert.equal(rules.parseCollectSwitchCommand("/collect"), null);
  assert.equal(rules.parseCollectSwitchCommand("hello"), null);
  assert.equal(rules.parseCollectCommand("/collect_switch 50"), null);
  assert.equal(rules.REMOTE_CMD_COLLECT_MAX_MIN, 120);
});

test("webhook routes /collect_switch strictly for approved admins in Comment & Admin groups and gates on FB_LEADS_ENABLED", async () => {
  // Approved admin in Comment group succeeds even when Reply Queue is OFF
  env.FB_LEADS_REPLY_QUEUE_ENABLED = "";
  const r1 = await postWebhook({
    message: { message_id: 301, chat: { id: Number(COMMENT_CHAT) }, from: { id: 101, first_name: "Anna" }, text: "/collect_switch 50" },
  });
  assert.equal(r1.status, 200);
  const s1 = await db.prepare("SELECT collect_auto_switch,collect_target,revision FROM fb_leads_remote_settings WHERE id=1").first();
  assert.equal(s1.collect_auto_switch, 1);
  assert.equal(s1.collect_target, 50);
  assert.equal(s1.revision, 1);

  // Approved admin in Admin group succeeds
  const r2 = await postWebhook({
    message: { message_id: 302, chat: { id: Number(ADMIN_CHAT) }, from: { id: 101, first_name: "Anna" }, text: "/collect_switch 35" },
  });
  assert.equal(r2.status, 200);
  const s2 = await db.prepare("SELECT collect_auto_switch,collect_target,revision FROM fb_leads_remote_settings WHERE id=1").first();
  assert.equal(s2.collect_target, 35);
  assert.equal(s2.revision, 2);

  // Non-admin, disabled admin, bot, Driver group, private chat -> all rejected (revision stays 2)
  for (const update of [
    { message: { message_id: 303, chat: { id: Number(COMMENT_CHAT) }, from: { id: 999, first_name: "Stranger" }, text: "/collect_switch 80" } },
    { message: { message_id: 304, chat: { id: Number(ADMIN_CHAT) }, from: { id: 102, first_name: "DisabledBob" }, text: "/collect_switch 80" } },
    { message: { message_id: 305, chat: { id: Number(COMMENT_CHAT) }, from: { id: 101, first_name: "Bot", is_bot: true }, text: "/collect_switch 80" } },
    { message: { message_id: 306, chat: { id: Number(DRIVER_CHAT) }, from: { id: 101, first_name: "Anna" }, text: "/collect_switch 80" } },
    { message: { message_id: 307, chat: { id: 777777 }, from: { id: 101, first_name: "Anna" }, text: "/collect_switch 80" } },
  ]) {
    await postWebhook(update);
  }
  const s3 = await db.prepare("SELECT collect_target,revision FROM fb_leads_remote_settings WHERE id=1").first();
  assert.equal(s3.collect_target, 35);
  assert.equal(s3.revision, 2);

  // When FB_LEADS_ENABLED is off -> refuses without mutating settings
  env.FB_LEADS_ENABLED = "";
  tgCalls = [];
  await postWebhook({
    message: { message_id: 308, chat: { id: Number(COMMENT_CHAT) }, from: { id: 101, first_name: "Anna" }, text: "/collect_switch off" },
  });
  assert.ok(tgCalls.some((c) => /FB_LEADS_ENABLED/.test(c.body.text)));
  const s4 = await db.prepare("SELECT collect_auto_switch,revision FROM fb_leads_remote_settings WHERE id=1").first();
  assert.equal(s4.collect_auto_switch, 1);
  assert.equal(s4.revision, 2);
});

test("/collect_switch offline persistence, revision sync on poll, target preservation on off, and purgeOldLeads retention", async () => {
  const t0 = new Date("2026-12-10T10:00:00Z");

  // 0 clients exist; /collect_switch 50 persists revision = 1 and shows offline warning
  await fl.handleCollectSwitchCommand("/collect_switch 50", COMMENT_CHAT, 401, { name: "Anna", telegramUserId: "101" }, { now: () => t0 });
  assert.equal(tgCalls.length, 1);
  assert.match(tgCalls[0].body.text, /Auto-switch: <b>ON<\/b>/);
  assert.match(tgCalls[0].body.text, /Per-group limit: <b>50<\/b>/);
  assert.match(tgCalls[0].body.text, /Chrome offline/);
  assert.match(tgCalls[0].body.text, /Remaining daily runs: unknown/);

  // Poll returns settings (revision = 1) and persists client telemetry
  const p1 = await postCmd({
    action: "poll",
    clientId: CLIENT_A,
    state: "idle",
    activeCommandId: null,
    runsToday: 1,
    groupsEnabled: 3,
    replyActive: false,
    replyMode: "telegram",
    collectAutoSwitch: false,
    collectTarget: 50,
    settingsRevision: 0,
  });
  assert.equal(p1.status, 200);
  const d1 = await p1.json();
  assert.deepEqual(d1.settings, {
    collectAutoSwitch: true,
    collectTarget: 50,
    revision: 1,
    updatedAt: t0.toISOString(),
  });

  // Subsequent /collect_switch off increments revision = 2 while preserving collectTarget = 50
  tgCalls = [];
  await fl.handleCollectSwitchCommand("/collect_switch off", COMMENT_CHAT, 402, { name: "Anna", telegramUserId: "101" }, { now: () => t0 });
  const p2 = await postCmd({
    action: "poll",
    clientId: CLIENT_A,
    state: "idle",
    activeCommandId: null,
    runsToday: 1,
    groupsEnabled: 3,
    replyActive: false,
    replyMode: "telegram",
    collectAutoSwitch: true,
    collectTarget: 50,
    settingsRevision: 1,
  });
  const d2 = await p2.json();
  assert.equal(d2.settings.collectAutoSwitch, false);
  assert.equal(d2.settings.collectTarget, 50);
  assert.equal(d2.settings.revision, 2);

  // purgeOldLeads() MUST NOT delete fb_leads_remote_settings even after > 30 days
  const future = new Date("2027-06-01T00:00:00Z");
  await fl.purgeOldLeads(future);
  const stillThere = await db.prepare("SELECT collect_auto_switch,collect_target,revision FROM fb_leads_remote_settings WHERE id=1").first();
  assert.deepEqual(stillThere, { collect_auto_switch: 0, collect_target: 50, revision: 2 });
});

test("progress & multi-group complete: strict validation, lease renewal, in-place HTML-escaped edit, 1024B cap, and button gating", async () => {
  const t0 = new Date("2026-12-10T10:00:00Z");
  const t1 = new Date("2026-12-10T10:04:00Z");

  // Validation rejects unknown keys, out-of-range groupIndex, and >1024B result_json
  assert.equal((await postCmd({ action: "progress", clientId: CLIENT_A, id: "cccc000000000001", groupKey: "phuket", posts: 10, leads: 2, reason: "enough", groupIndex: 1, extra: 1 })).status, 400);
  assert.equal((await postCmd({ action: "progress", clientId: CLIENT_A, id: "cccc000000000001", groupKey: "phuket", posts: 10, leads: 2, reason: "enough", groupIndex: 5 })).status, 400);
  assert.equal((await postCmd({
    action: "complete",
    clientId: CLIENT_A,
    id: "cccc000000000001",
    result: {
      groupKey: "phuket",
      groupName: "A".repeat(120),
      message: "M".repeat(200),
      groupsVisited: 4,
      groups: [
        { groupKey: "g1".padEnd(90, "a"), groupName: "N".repeat(60), posts: 100, leads: 50, reason: "enough" },
        { groupKey: "g2".padEnd(90, "b"), groupName: "N".repeat(60), posts: 100, leads: 50, reason: "enough" },
        { groupKey: "g3".padEnd(90, "c"), groupName: "N".repeat(60), posts: 100, leads: 50, reason: "enough" },
        { groupKey: "g4".padEnd(90, "d"), groupName: "N".repeat(60), posts: 100, leads: 50, reason: "enough" },
      ],
    },
  })).status, 400);

  // Queue /collect via handleCollectCommand -> saves status_message_id on collect_next
  await db
    .prepare("INSERT INTO fb_leads_remote_clients(client_id,last_seen_at,active_state,active_command_id,collect_runs_today,collect_groups_enabled,reply_active,reply_mode,updated_at) VALUES(?,?,'idle',NULL,0,3,0,'telegram',?)")
    .bind(CLIENT_A, t0.toISOString(), t0.toISOString())
    .run();
  tgCalls = [];
  await fl.handleCollectCommand("/collect", COMMENT_CHAT, 410, { name: "Anna", telegramUserId: "101" }, { now: () => t0 });
  const receiptId = tgCalls[0].id;
  const cmdRow = await db.prepare("SELECT id,status_message_id FROM fb_leads_remote_commands LIMIT 1").first();
  assert.equal(cmdRow.status_message_id, receiptId);

  // Claim via poll
  const claim = await fl.remoteCommandApi(
    { action: "poll", clientId: CLIENT_A, state: "idle", activeCommandId: null, runsToday: 0, groupsEnabled: 3, replyActive: false, replyMode: "telegram" },
    { now: () => t0 },
  );
  assert.equal(claim.command?.id, cmdRow.id);

  // Send progress with HTML characters -> edits status_message_id in-place, escapes HTML, renews lease
  tgCalls = [];
  const prog = await fl.remoteCommandApi(
    {
      action: "progress",
      clientId: CLIENT_A,
      id: cmdRow.id,
      groupKey: "khaolak",
      groupName: "Khao Lak <script>x</script>",
      posts: 85,
      leads: 50,
      reason: "enough",
      groupIndex: 1,
      nextGroupName: "Phuket <b>Tips</b>",
    },
    { now: () => t1 },
  );
  assert.deepEqual(prog, { ok: true });
  const renewed = await db.prepare("SELECT updated_at FROM fb_leads_remote_commands WHERE id=?").bind(cmdRow.id).first();
  assert.equal(renewed.updated_at, t1.toISOString());
  const editCall = tgCalls.find((c) => c.method === "editMessageText");
  assert.ok(editCall);
  assert.equal(editCall.body.message_id, receiptId);
  assert.match(editCall.body.text, /Khao Lak &lt;script&gt;x&lt;\/script&gt;/);
  assert.match(editCall.body.text, /Phuket &lt;b&gt;Tips&lt;\/b&gt;/);

  // Complete with multi-group payload when replyQueueOn() === true -> formatted rotation summary + Start Reply Queue button
  tgCalls = [];
  const done = await fl.remoteCommandApi(
    {
      action: "complete",
      clientId: CLIENT_A,
      id: cmdRow.id,
      result: {
        groupKey: "krabi",
        groupName: "Krabi Travelers",
        posts: 259,
        leads: 100,
        reason: "rotation_done",
        groupsVisited: 3,
        groups: [
          { groupKey: "khaolak", groupName: "Khao Lak <Community>", posts: 85, leads: 50, reason: "enough" },
          { groupKey: "phuket", groupName: "Phuket Travel Tips", posts: 110, leads: 32, reason: "end" },
          { groupKey: "krabi", groupName: "Krabi Travelers", posts: 64, leads: 18, reason: "end" },
        ],
      },
    },
    { now: () => t1 },
  );
  assert.deepEqual(done, { ok: true });
  assert.equal(tgCalls.length, 1);
  assert.match(tgCalls[0].body.text, /Collect rotation finished<\/b> · 3 groups/);
  assert.match(tgCalls[0].body.text, /1\. Khao Lak &lt;Community&gt; — <b>50<\/b> leads \(85 posts · target reached\)/);
  assert.match(tgCalls[0].body.text, /Total: <b>259<\/b> posts read · <b>100<\/b> leads found/);
  assert.match(tgCalls[0].body.text, /Status: all enabled groups collected/);
  assert.deepEqual(tgCalls[0].body.reply_markup?.inline_keyboard, [
    [{ text: "▶ Start Reply Queue", callback_data: "fbrc_start" }, { text: "↻ Status", callback_data: "fbrc_status" }],
  ]);

  // Multi-group complete when replyQueueOn() === false -> omits Start Reply Queue button
  env.FB_LEADS_REPLY_QUEUE_ENABLED = "";
  const exp = new Date(t1.getTime() + 10 * 60_000).toISOString();
  await db
    .prepare("INSERT INTO fb_leads_remote_commands(id,kind,group_key,chat_id,reply_message_id,requested_by,requested_by_id,status,client_id,expires_at,claimed_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'claimed',?,?,?,?,?)")
    .bind("cccc000000000002", "collect_next", null, COMMENT_CHAT, 411, "Anna", "101", CLIENT_A, exp, t1.toISOString(), t1.toISOString(), t1.toISOString())
    .run();
  tgCalls = [];
  await fl.remoteCommandApi(
    {
      action: "complete",
      clientId: CLIENT_A,
      id: "cccc000000000002",
      result: {
        posts: 40,
        leads: 10,
        reason: "rotation_done",
        groupsVisited: 2,
        groups: [
          { groupKey: "khaolak", groupName: "Khao Lak", posts: 20, leads: 5, reason: "end" },
          { groupKey: "phuket", groupName: "Phuket", posts: 20, leads: 5, reason: "end" },
        ],
      },
    },
    { now: () => t1 },
  );
  assert.equal(tgCalls.length, 1);
  assert.equal(tgCalls[0].body.reply_markup, undefined);
});

test("extension background.js auto-switch: revision sync before command, multi-group sweep + tab cleanup, collect_group non-switch, hard-stop abort, and local collect-start/stop", async () => {
  const queuePlanSrc = await readFile(root + "/extensions/fb-leads/queue-plan.js", "utf8");
  const collectPlanSrc = await readFile(root + "/extensions/fb-leads/collect-plan.js", "utf8");
  const bgSrc = await readFile(root + "/extensions/fb-leads/background.js", "utf8");

  function createBgHarness(initialLocal = {}) {
    const localStore = {
      token: TOKEN,
      enabled: true,
      remoteControlEnabled: true,
      remoteClientId: CLIENT_A,
      collectAutoSwitch: false,
      target: 50,
      remoteSettingsRevision: 0,
      runs: {},
      run: null,
      replyRun: {},
      collectGroups: [
        { key: "khaolak", name: "Khao Lak", lastCollectedAt: null, enabled: true },
        { key: "phuket", name: "Phuket Tips", lastCollectedAt: 1000, enabled: true },
        { key: "krabi", name: "Krabi Group", lastCollectedAt: 2000, enabled: true },
      ],
      ...initialLocal,
    };
    const sessionStore = { replyTabs: {}, followupTabs: {}, remoteCollectJob: null };
    const alarmsCreated = [];
    const alarmsCleared = [];
    const tabsCreated = [];
    const tabsRemoved = [];
    const fetchCalls = [];
    const tabMessages = [];
    const openTabs = new Map();
    let activeTabForQuery = null;
    let nextTabId = 100;
    let alarmHandler = null;
    let onRemovedHandler = null;
    let onMessageHandler = null;
    let nextPollResp = null;

    const makeStorage = (store) => ({
      get: async (defaults) => {
        const out = {};
        for (const [k, v] of Object.entries(defaults)) out[k] = k in store ? structuredClone(store[k]) : v;
        return out;
      },
      set: async (patch) => { Object.assign(store, structuredClone(patch)); },
    });

    const sandbox = {
      console,
      URL,
      Date,
      Math,
      Promise,
      Set,
      Map,
      Object,
      Array,
      Number,
      String,
      Boolean,
      RegExp,
      JSON,
      TextEncoder,
      Uint8Array,
      crypto,
      setTimeout: (fn) => { fn(); return 1; },
      clearTimeout: () => {},
      importScripts: () => {},
      fetch: async (url, init) => {
        const body = JSON.parse(String(init?.body ?? "{}"));
        fetchCalls.push({ url: String(url), body });
        if (String(url).endsWith("/commands") && body.action === "poll" && nextPollResp) {
          const resp = nextPollResp;
          nextPollResp = null;
          return Response.json(resp);
        }
        return Response.json({ ok: true });
      },
      chrome: {
        runtime: {
          id: "ext-test",
          onInstalled: { addListener: () => {} },
          onStartup: { addListener: () => {} },
          onMessage: { addListener: (fn) => { onMessageHandler = fn; } },
        },
        storage: {
          local: makeStorage(localStore),
          session: makeStorage(sessionStore),
          onChanged: { addListener: () => {} },
        },
        action: { setBadgeText: () => {}, setBadgeBackgroundColor: () => {} },
        alarms: {
          create: (name, opts) => { alarmsCreated.push({ name, opts }); },
          clear: (name) => { alarmsCleared.push(name); },
          onAlarm: { addListener: (fn) => { alarmHandler = fn; } },
        },
        tabs: {
          query: async () => (activeTabForQuery ? [activeTabForQuery] : []),
          create: async (opts) => {
            const id = ++nextTabId;
            const tab = { id, url: opts.url, status: "complete" };
            openTabs.set(id, tab);
            tabsCreated.push({ id, ...opts });
            return tab;
          },
          get: async (id) => {
            if (!openTabs.has(id)) throw new Error("No tab with id");
            return openTabs.get(id);
          },
          remove: async (id) => {
            openTabs.delete(id);
            tabsRemoved.push(id);
          },
          sendMessage: async (tabId, msg) => {
            tabMessages.push({ tabId, msg });
            return { ok: true, started: true };
          },
          onUpdated: { addListener: () => {} },
          onRemoved: { addListener: (fn) => { onRemovedHandler = fn; } },
        },
        scripting: { executeScript: async () => {} },
      },
    };
    sandbox.self = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(queuePlanSrc, sandbox);
    vm.runInContext(collectPlanSrc, sandbox);
    vm.runInContext(bgSrc, sandbox);

    const dispatchMsg = (msg) => new Promise((resolve) => {
      onMessageHandler(msg, { id: "ext-test" }, (r) => resolve(structuredClone(r)));
    });

    return {
      sandbox,
      localStore,
      sessionStore,
      alarmsCreated,
      alarmsCleared,
      tabsCreated,
      tabsRemoved,
      fetchCalls,
      tabMessages,
      openTabs,
      setActiveTab: (t) => { activeTabForQuery = t; if (t) openTabs.set(t.id, t); },
      setNextPoll: (r) => { nextPollResp = r; },
      fireAlarm: async (name) => { await alarmHandler({ name }); },
      fireRemoved: async (id) => { await onRemovedHandler(id); },
      dispatchMsg,
    };
  }

  // 1) Settings revision > remoteSettingsRevision applies BEFORE executing collect_next in the same poll;
  //    equal revision does NOT clobber local edits.
  {
    const h = createBgHarness({ collectAutoSwitch: false, target: 50, remoteSettingsRevision: 0 });
    h.setNextPoll({
      ok: true,
      settings: { collectAutoSwitch: true, collectTarget: 30, revision: 1, updatedAt: new Date().toISOString() },
      command: { id: "dddd000000000001", kind: "collect_next", groupKey: null },
      serverTime: new Date().toISOString(),
    });
    await h.sandbox.remotePoll();
    assert.equal(h.localStore.collectAutoSwitch, true);
    assert.equal(h.localStore.target, 30);
    assert.equal(h.localStore.remoteSettingsRevision, 1);
    assert.equal(h.sessionStore.remoteCollectJob.autoSwitch, true, "collect_next must see newly applied collectAutoSwitch=true");

    // Local user changes target to 20 without changing revision -> poll with same revision=1 must NOT overwrite
    h.sessionStore.remoteCollectJob = null;
    h.localStore.target = 20;
    h.setNextPoll({
      ok: true,
      settings: { collectAutoSwitch: true, collectTarget: 30, revision: 1, updatedAt: new Date().toISOString() },
      command: null,
      serverTime: new Date().toISOString(),
    });
    await h.sandbox.remotePoll();
    assert.equal(h.localStore.target, 20, "same revision must preserve local popup edit");
  }

  // 2) Full multi-group /collect (collect_next) sweep: Group 1 -> 30-45s cooldown -> poll keeps collecting + activeCommandId ->
  //    Group 2 opens via buildCollectGroupUrl -> Group 1 auto-opened tab closed AFTER Group 2 opens -> Group 3 -> completes
  {
    const h = createBgHarness({
      collectAutoSwitch: true,
      target: 50,
      collectGroups: [
        { key: "khaolak", name: "Khao Lak", lastCollectedAt: null, enabled: true },
        { key: "phuket", name: "Phuket Tips", lastCollectedAt: 1000, enabled: true },
      ],
    });
    h.setNextPoll({
      ok: true,
      settings: { collectAutoSwitch: true, collectTarget: 50, revision: 0, updatedAt: null },
      command: { id: "eeee000000000001", kind: "collect_next", groupKey: null },
      serverTime: new Date().toISOString(),
    });
    await h.sandbox.remotePoll();
    const tab1Id = h.tabsCreated[0].id;
    assert.equal(h.tabsCreated[0].url, "https://www.facebook.com/groups/khaolak/?sorting_setting=CHRONOLOGICAL");

    // Finish Group 1 normally (read: true)
    const beforeCooldown = Date.now();
    await h.dispatchMsg({
      type: "remote-collect-result",
      commandId: "eeee000000000001",
      groupKey: "khaolak",
      groupName: "Khao Lak",
      reason: "enough",
      posts: 85,
      leads: 50,
      read: true,
    });
    assert.equal(h.sessionStore.remoteCollectJob.phase, "cooldown");
    assert.equal(h.sessionStore.remoteCollectJob.tabId, null);
    assert.equal(h.tabsRemoved.length, 0, "must NOT close Group 1 tab during cooldown");
    const switchAlarm = h.alarmsCreated.find((a) => a.name === "collect-switch-next");
    assert.ok(switchAlarm, "must schedule collect-switch-next alarm");
    const deltaMs = switchAlarm.opts.when - beforeCooldown;
    assert.ok(deltaMs >= 29_000 && deltaMs <= 46_000, `cooldown must be 30-45s, got ${deltaMs}ms`);
    assert.equal(h.localStore.run.state, "switching");
    assert.equal(h.localStore.run.nextGroupName, "Phuket Tips");
    assert.ok(h.fetchCalls.some((f) => f.body.action === "progress" && f.body.groupIndex === 1 && f.body.nextGroupName === "Phuket Tips"));

    // Poll during cooldown keeps state === "collecting" & activeCommandId alive (does NOT emit tab_closed)
    const statusDuringCooldown = await h.sandbox.computeRemoteStatus(CLIENT_A);
    assert.equal(statusDuringCooldown.state, "collecting");
    assert.equal(statusDuringCooldown.activeCommandId, "eeee000000000001");
    assert.ok(!h.fetchCalls.some((f) => f.body.action === "fail"));

    // Fire cooldown alarm -> opens Group 2 via buildCollectGroupUrl, closes auto-opened Group 1 tab AFTER opening Group 2
    await h.fireAlarm("collect-switch-next");
    assert.equal(h.tabsCreated.length, 2);
    assert.equal(h.tabsCreated[1].url, "https://www.facebook.com/groups/phuket/?sorting_setting=CHRONOLOGICAL");
    assert.deepEqual(h.tabsRemoved, [tab1Id], "Group 1 auto-opened tab closed only after Group 2 opened");
    assert.equal(h.sessionStore.remoteCollectJob.groupKey, "phuket");

    // Finish Group 2 -> all enabled groups visited (never revisits Group 1) -> completes with multi-group totals
    await h.dispatchMsg({
      type: "remote-collect-result",
      commandId: "eeee000000000001",
      groupKey: "phuket",
      groupName: "Phuket Tips",
      reason: "end",
      posts: 40,
      leads: 12,
      read: true,
    });
    assert.equal(h.sessionStore.remoteCollectJob, null);
    assert.equal(h.tabsCreated.length, 2, "must never revisit Group 1");
    const completeCall = h.fetchCalls.find((f) => f.body.action === "complete" && f.body.id === "eeee000000000001");
    assert.ok(completeCall);
    assert.equal(completeCall.body.result.reason, "rotation_done");
    assert.equal(completeCall.body.result.posts, 125);
    assert.equal(completeCall.body.result.leads, 62);
    assert.equal(completeCall.body.result.groupsVisited, 2);
    assert.equal(completeCall.body.result.groups.length, 2);
    assert.equal(h.localStore.run.state, "done");
    assert.equal(h.localStore.run.groupsCount, 2);
  }

  // 3) /collect <link> (collect_group) NEVER auto-switches even when collectAutoSwitch === true
  {
    const h = createBgHarness({ collectAutoSwitch: true });
    h.setNextPoll({
      ok: true,
      settings: { collectAutoSwitch: true, collectTarget: 50, revision: 0, updatedAt: null },
      command: { id: "ffff000000000001", kind: "collect_group", groupKey: "khaolak" },
      serverTime: new Date().toISOString(),
    });
    await h.sandbox.remotePoll();
    assert.equal(h.sessionStore.remoteCollectJob.autoSwitch, false);
    await h.dispatchMsg({
      type: "remote-collect-result",
      commandId: "ffff000000000001",
      groupKey: "khaolak",
      groupName: "Khao Lak",
      reason: "enough",
      posts: 20,
      leads: 5,
      read: true,
    });
    assert.equal(h.sessionStore.remoteCollectJob, null);
    assert.ok(!h.alarmsCreated.some((a) => a.name === "collect-switch-next"));
    assert.equal(h.tabsCreated.length, 1);
  }

  // 4) Hard-stop reasons (touched, hidden, stopped, unreadable, tab_closed) abort sweep immediately; MAX_RUNS_PER_DAY=4 stops switch
  {
    for (const hardReason of ["touched", "hidden", "stopped", "unreadable"]) {
      const h = createBgHarness({ collectAutoSwitch: true });
      h.setNextPoll({
        ok: true,
        settings: { collectAutoSwitch: true, collectTarget: 50, revision: 0, updatedAt: null },
        command: { id: "1234000000000001", kind: "collect_next", groupKey: null },
        serverTime: new Date().toISOString(),
      });
      await h.sandbox.remotePoll();
      await h.dispatchMsg({
        type: "remote-collect-result",
        commandId: "1234000000000001",
        groupKey: "khaolak",
        groupName: "Khao Lak",
        reason: hardReason,
        posts: 5,
        leads: 1,
        read: hardReason !== "unreadable",
      });
      assert.equal(h.sessionStore.remoteCollectJob, null, `hard-stop ${hardReason} must clear job`);
      assert.ok(!h.alarmsCreated.some((a) => a.name === "collect-switch-next"), `hard-stop ${hardReason} must never schedule next group`);
    }

    // tab_closed after Group 1 already succeeded -> calls complete (not fail) with Group 1 totals and reason="tab_closed"
    const hTab = createBgHarness({ collectAutoSwitch: true });
    hTab.setNextPoll({
      ok: true,
      settings: { collectAutoSwitch: true, collectTarget: 50, revision: 0, updatedAt: null },
      command: { id: "1234000000000002", kind: "collect_next", groupKey: null },
      serverTime: new Date().toISOString(),
    });
    await hTab.sandbox.remotePoll();
    await hTab.dispatchMsg({
      type: "remote-collect-result",
      commandId: "1234000000000002",
      groupKey: "khaolak",
      groupName: "Khao Lak",
      reason: "enough",
      posts: 30,
      leads: 10,
      read: true,
    });
    await hTab.fireAlarm("collect-switch-next");
    const tab2Id = hTab.tabsCreated[1].id;
    await hTab.fireRemoved(tab2Id);
    assert.equal(hTab.sessionStore.remoteCollectJob, null);
    assert.ok(hTab.fetchCalls.some((f) => f.body.action === "complete" && f.body.id === "1234000000000002" && f.body.result.reason === "tab_closed" && f.body.result.leads === 10));

    // Daily limit: 4th sweep (runsToday 3 -> 4 on hop 1) finishes its sweep across groups (sweepContinuation=true);
    // starting a 5th sweep when runsToday === 4 fails with daily_limit, and exceeding cap mid-sweep stops switching.
    const nowDay = (() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    })();
    const hLim = createBgHarness({ collectAutoSwitch: true, runs: { day: nowDay, count: 3 } });
    hLim.setNextPoll({
      ok: true,
      settings: { collectAutoSwitch: true, collectTarget: 50, revision: 0, updatedAt: null },
      command: { id: "1234000000000003", kind: "collect_next", groupKey: null },
      serverTime: new Date().toISOString(),
    });
    await hLim.sandbox.remotePoll();
    hLim.localStore.runs = { day: nowDay, count: 4 };
    await hLim.dispatchMsg({
      type: "remote-collect-result",
      commandId: "1234000000000003",
      groupKey: "khaolak",
      groupName: "Khao Lak",
      reason: "enough",
      posts: 25,
      leads: 10,
      read: true,
    });
    assert.equal(hLim.sessionStore.remoteCollectJob.phase, "cooldown", "4th sweep should continue to Group 2");
    assert.ok(hLim.alarmsCreated.some((a) => a.name === "collect-switch-next"));
    await hLim.fireAlarm("collect-switch-next");
    assert.equal(hLim.tabMessages[hLim.tabMessages.length - 1].msg.sweepContinuation, true);

    // If runsToday exceeds cap (5 > 4) mid-sweep -> stops switching with reason="limit"
    hLim.localStore.runs = { day: nowDay, count: 5 };
    await hLim.dispatchMsg({
      type: "remote-collect-result",
      commandId: "1234000000000003",
      groupKey: "phuket",
      groupName: "Phuket Tips",
      reason: "enough",
      posts: 15,
      leads: 5,
      read: true,
    });
    assert.equal(hLim.sessionStore.remoteCollectJob, null);
    assert.ok(hLim.fetchCalls.some((f) => f.body.action === "complete" && f.body.result.reason === "limit"));

    // Starting a new 5th sweep when runsToday === 4 fails immediately with daily_limit
    const hFifth = createBgHarness({ collectAutoSwitch: true, runs: { day: nowDay, count: 4 } });
    hFifth.setNextPoll({
      ok: true,
      settings: { collectAutoSwitch: true, collectTarget: 50, revision: 0, updatedAt: null },
      command: { id: "1234000000000004", kind: "collect_next", groupKey: null },
      serverTime: new Date().toISOString(),
    });
    await hFifth.sandbox.remotePoll();
    assert.equal(hFifth.sessionStore.remoteCollectJob, null);
    assert.ok(hFifth.fetchCalls.some((f) => f.body.action === "fail" && f.body.reason === "daily_limit"));
  }

  // 5) Local collect-start on non-group tab with collectAutoSwitch=true opens next rotation group;
  //    on existing group tab leaves user-owned tab open (tabAutoOpened=false); collect-stop aborts cooldown cleanly.
  {
    const hNonGroup = createBgHarness({ collectAutoSwitch: true });
    hNonGroup.setActiveTab({ id: 50, url: "https://www.google.com/", status: "complete" });
    const startRes = await hNonGroup.dispatchMsg({ type: "collect-start" });
    assert.deepEqual(startRes, { ok: true, started: true });
    assert.equal(hNonGroup.tabsCreated.length, 1);
    assert.equal(hNonGroup.tabsCreated[0].url, "https://www.facebook.com/groups/khaolak/?sorting_setting=CHRONOLOGICAL");
    assert.equal(hNonGroup.sessionStore.remoteCollectJob.source, "local");
    assert.equal(hNonGroup.sessionStore.remoteCollectJob.tabAutoOpened, true);

    // Local collect-start on user-owned Facebook group tab keeps tabAutoOpened=false and NEVER closes user tab on switch
    const hUserTab = createBgHarness({ collectAutoSwitch: true });
    hUserTab.setActiveTab({ id: 77, url: "https://www.facebook.com/groups/khaolak/", status: "complete" });
    const startUser = await hUserTab.dispatchMsg({ type: "collect-start" });
    assert.deepEqual(startUser, { ok: true, started: true });
    assert.equal(hUserTab.tabsCreated.length, 0);
    assert.equal(hUserTab.sessionStore.remoteCollectJob.tabAutoOpened, false);
    const localSweepId = hUserTab.sessionStore.remoteCollectJob.sweepId;
    await hUserTab.dispatchMsg({
      type: "remote-collect-result",
      commandId: localSweepId,
      groupKey: "khaolak",
      groupName: "Khao Lak",
      reason: "enough",
      posts: 20,
      leads: 10,
      read: true,
    });
    await hUserTab.fireAlarm("collect-switch-next");
    assert.equal(hUserTab.tabsCreated.length, 1, "opened Group 2");
    assert.deepEqual(hUserTab.tabsRemoved, [], "must NEVER close user-owned Group 1 tab");

    // Stop during cooldown aborts cleanly and writes done run state
    await hUserTab.dispatchMsg({
      type: "remote-collect-result",
      commandId: localSweepId,
      groupKey: "phuket",
      groupName: "Phuket Tips",
      reason: "enough",
      posts: 15,
      leads: 8,
      read: true,
    });
    assert.equal(hUserTab.sessionStore.remoteCollectJob.phase, "cooldown");
    await hUserTab.dispatchMsg({ type: "collect-stop" });
    assert.equal(hUserTab.sessionStore.remoteCollectJob, null);
    assert.ok(hUserTab.alarmsCleared.includes("collect-switch-next"));
    assert.equal(hUserTab.localStore.run.state, "done");
    assert.equal(hUserTab.localStore.run.reason, "stopped");
    assert.equal(hUserTab.localStore.run.groupsCount, 2);
  }
});
