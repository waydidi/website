import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { Miniflare } from "miniflare";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import { readdir, readFile } from "node:fs/promises";
import { migrationStatements } from "./helpers/migrations.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("test")}}',
  compatibilityDate: "2026-05-22",
  d1Databases: ["DB"],
});
const d1 = await mf.getD1Database("DB");
for (const name of (await readdir(root + "/drizzle")).filter((n) => n.endsWith(".sql")).sort()) {
  const statements = migrationStatements(await readFile(root + "/drizzle/" + name, "utf8")).map((s) => s.trim()).filter(Boolean);
  if (statements.length) await d1.batch(statements.map((s) => d1.prepare(s)));
}

const ADMIN = "-100222";
const storedFiles = new Map();
globalThis.__tb2Env = {
  DB: d1,
  TELEGRAM_BOT_TOKEN: "test-token",
  TELEGRAM_CHAT_ID: ADMIN,
  TELEGRAM_TRIP_BUILDER: "1",
  GOOGLE_MAPS_SERVER_KEY: "secret-google-maps-key",
  WAYDIDI_PUBLIC_URL: "https://waydidi.example",
  BUCKET: {
    put: async (key, body) => {
      storedFiles.set(key, new Uint8Array(body instanceof Uint8Array ? body : await new Response(body).arrayBuffer()));
    },
    get: async (key) => (storedFiles.has(key) ? { arrayBuffer: async () => storedFiles.get(key) } : null),
  },
};

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
  plugins: [
    {
      name: "tb2-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0tb2-env";
      },
      load(id) {
        if (id === "\0tb2-env") return "export const env = globalThis.__tb2Env;";
      },
    },
  ],
});
after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__tb2Env;
});

const rules = await vite.ssrLoadModule("/lib/telegram/trip-builder-rules.ts");
const draftRules = await vite.ssrLoadModule("/lib/telegram/trip-draft-rules.ts");
const templates = await vite.ssrLoadModule("/lib/telegram/trip-templates.ts");
const tb = await vite.ssrLoadModule("/lib/telegram/trip-builder.ts");
const smartTrips = await vite.ssrLoadModule("/lib/smart-trips.ts");

const nowIso = new Date().toISOString();
for (const [id, name, area, lat, lng, dur] of [
  ["grand-palace", "Grand Palace", "Bangkok", 13.75, 100.49, 120],
  ["wat-pho", "Wat Pho", "Bangkok", 13.746, 100.493, 90],
  ["wat-arun", "Wat Arun", "Bangkok", 13.743, 100.488, 90],
  ["siam-1", "Bang Pa-In Royal Palace", "Ayutthaya", 14.233, 100.579, 90],
  ["siam-2", "Wat Mahathat", "Ayutthaya", 14.356, 100.567, 60],
  ["hidden-place", "Hidden Secret Spot", "Bangkok", 13.7, 100.5, 60],
]) {
  await d1
    .prepare("INSERT INTO attractions(id,name,area,latitude,longitude,duration_min,open_time,close_time,status,created_at,updated_at) VALUES(?,?,?,?,?,?, '08:00','18:00',?,?,?)")
    .bind(id, name, area, lat, lng, dur, id === "hidden-place" ? "hidden" : "active", nowIso, nowIso)
    .run();
}

let sent = [];
let nextMsgId = 900;
let fetchMock = null;
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0, 0]);

globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (fetchMock) {
    const custom = await fetchMock(u, init);
    if (custom) return custom;
  }
  const method = u.split("/").pop();
  const body = init.body instanceof FormData
    ? Object.fromEntries([...init.body.entries()])
    : JSON.parse(String(init.body ?? "{}"));
  const id = nextMsgId++;
  sent.push({ method, body, id });
  return Response.json({ ok: true, result: { message_id: id } });
};

let seq = 100;
const anna = { display_name: "Anna" };
const msg = (text, extra = {}) => ({ message_id: ++seq, chat: { id: Number(ADMIN), type: "supergroup" }, from: { id: 77, first_name: "Anna" }, text, ...extra });
const fakeModel = (payload) => async () => JSON.stringify(payload);
const fakeLocate = (lat = 13.73, lng = 100.56, name = "Hilton Sukhumvit", address = "Bangkok, Thailand") =>
  async () => ({ lat, lng, name, address });

beforeEach(async () => {
  sent = [];
  fetchMock = null;
  storedFiles.clear();
  globalThis.__tb2Env.TRIP_MULTIDAY = "";
  await d1.prepare("DELETE FROM telegram_trip_drafts").run().catch(() => {});
  await d1.prepare("DELETE FROM telegram_trip_draft_messages").run().catch(() => {});
  await d1.prepare("DELETE FROM telegram_trip_prompts").run().catch(() => {});
  await d1.prepare("DELETE FROM telegram_trip_emails").run().catch(() => {});
});

test("pure v2 rules: strict numeric price parser, photo SSRF/magic-byte guards, contact extraction, and forward message PII isolation", () => {
  // Strict numeric price replies
  assert.equal(rules.parseNumericPriceReply("3500"), 3500);
  assert.equal(rules.parseNumericPriceReply("3,500"), 3500);
  assert.equal(rules.parseNumericPriceReply("THB 3,500"), 3500);
  assert.equal(rules.parseNumericPriceReply("3500 บาท"), 3500);
  assert.equal(rules.parseNumericPriceReply("฿12,500"), 12500);
  for (const bad of ["", "99", "1000001", "-3500", "3500.50", "3500 or 4000", "2 days 3500", "price for 4 pax is 3500", "free"]) {
    assert.equal(rules.parseNumericPriceReply(bad), null, "must reject: " + bad);
  }

  // Google photoName & photoUri SSRF allowlists
  assert.equal(rules.validateGooglePhotoName("places/ChIJ123_abc/photos/AUjq9j-xyz_123"), "places/ChIJ123_abc/photos/AUjq9j-xyz_123");
  for (const badName of ["../etc/passwd", "places/a..b/photos/c", "places/a/photos/b?key=1", "places/a/photos/b#x", "https://evil.com/a", "places/a/photos/b c"]) {
    assert.equal(rules.validateGooglePhotoName(badName), null, "must reject photoName: " + badName);
  }
  assert.equal(rules.validateGooglePhotoUri("https://lh3.googleusercontent.com/places/abc123=w1200"), "https://lh3.googleusercontent.com/places/abc123=w1200");
  assert.equal(rules.validateGooglePhotoUri("https://lh6.googleusercontent.com/p/xyz"), "https://lh6.googleusercontent.com/p/xyz");
  for (const badUri of [
    "http://lh3.googleusercontent.com/p/xyz",
    "https://lh2.googleusercontent.com/p/xyz",
    "https://lh3.googleusercontent.com:8443/p/xyz",
    "https://user:pass@lh3.googleusercontent.com/p/xyz",
    "https://127.0.0.1/secret",
    "https://evil.example/p/xyz",
  ]) {
    assert.equal(rules.validateGooglePhotoUri(badUri), null, "must reject photoUri: " + badUri);
  }

  // Magic-byte sniffing (ignores Content-Type)
  assert.deepEqual(rules.detectImageMagic(JPEG), { ext: "jpg", mime: "image/jpeg" });
  assert.deepEqual(rules.detectImageMagic(PNG), { ext: "png", mime: "image/png" });
  assert.deepEqual(rules.detectImageMagic(WEBP), { ext: "webp", mime: "image/webp" });
  assert.equal(rules.detectImageMagic(new TextEncoder().encode("<svg></svg>")), null);
  assert.equal(rules.detectImageMagic(new TextEncoder().encode("GIF89a123456")), null);

  // Contact extraction
  const c = rules.extractCustomerContact(
    ["Customer: Sarah Connor\nWhatsApp: +66 81-234-5678"],
    "Hi my email is Sarah.Connor@Example.COM",
  );
  assert.deepEqual(c, { customerName: "Sarah Connor", customerEmail: "sarah.connor@example.com", customerPhone: "+66812345678" });

  // Customer forward message in EN, TH, ZH contains zero PII or /admin links
  for (const lang of ["en", "th", "zh"]) {
    const out = draftRules.customerForwardMessage({
      language: lang,
      customerName: "Sarah Connor",
      title: "Bangkok Temples",
      date: "2026-12-20",
      startTime: "09:00",
      pickup: "Hilton Sukhumvit",
      days: [{ date: "2026-12-20", stops: ["Grand Palace", "Wat Pho"] }],
      vehicleName: "SUV",
      adults: 2,
      children: 1,
      total: 3500,
      link: "https://waydidi.example/itinerary/TOK123",
    });
    assert.match(out, /https:\/\/waydidi\.example\/itinerary\/TOK123/);
    assert.match(out, /Sarah/);
    assert.doesNotMatch(out, /Connor|@|\/admin|\+66/);
  }
});

test("cover photo ingestion: 2-step skipHttpRedirect, no key on step B, 3MB stream cap, magic check, SSRF reject, fail-open", async () => {
  const seenCalls = [];
  fetchMock = async (u, init) => {
    seenCalls.push({ u, headers: init.headers, redirect: init.redirect });
    if (u.startsWith("https://places.googleapis.com/v1/")) {
      return Response.json({ photoUri: "https://lh4.googleusercontent.com/p/photo-ok" });
    }
    if (u === "https://lh4.googleusercontent.com/p/photo-ok") {
      return new Response(PNG, { status: 200, headers: { "content-type": "text/html" } }); // untrusted Content-Type ignored
    }
    return null;
  };

  const photo = await tb.ingestGooglePlacePhoto("ChIJ_test_1", "places/ChIJ_test_1/photos/AUjq_abc", "Jane Photographer");
  assert.ok(photo);
  assert.match(photo.coverImage, /^\/api\/blog-images\/[0-9a-f-]{36}\.png$/);
  assert.equal(photo.imageCredit, "Google Maps / Jane Photographer");
  assert.equal(seenCalls.length, 2);
  // Step A: header key only (never in query string), redirect manual
  assert.equal(seenCalls[0].u.includes("secret-google-maps-key"), false);
  assert.equal(seenCalls[0].headers["X-Goog-Api-Key"], "secret-google-maps-key");
  assert.equal(seenCalls[0].redirect, "manual");
  // Step B: NO X-Goog-Api-Key header, redirect manual
  assert.equal(seenCalls[1].headers, undefined);
  assert.equal(seenCalls[1].redirect, "manual");
  assert.equal(storedFiles.size, 1);

  // Oversized stream (> 3MB) rejected cleanly (fail-open returns null)
  fetchMock = async (u) => {
    if (u.startsWith("https://places.googleapis.com/v1/")) {
      return Response.json({ photoUri: "https://lh3.googleusercontent.com/p/huge" });
    }
    if (u === "https://lh3.googleusercontent.com/p/huge") {
      const bigChunk = new Uint8Array(1024 * 1024);
      let count = 0;
      const stream = new ReadableStream({
        pull(ctrl) {
          if (count < 4) { count++; ctrl.enqueue(bigChunk); } else ctrl.close();
        },
      });
      return new Response(stream, { status: 200 });
    }
    return null;
  };
  assert.equal(await tb.ingestGooglePlacePhoto("ChIJ_big", "places/ChIJ_big/photos/AUjq_big"), null);

  // Disallowed host rejected before Step B fetch
  let evilFetched = false;
  fetchMock = async (u) => {
    if (u.startsWith("https://places.googleapis.com/v1/")) {
      return Response.json({ photoUri: "https://169.254.169.254/latest/meta-data" });
    }
    evilFetched = true;
    return new Response(JPEG);
  };
  assert.equal(await tb.ingestGooglePlacePhoto("ChIJ_ssrf", "places/ChIJ_ssrf/photos/AUjq_ssrf"), null);
  assert.equal(evilFetched, false);
});
test("1-tap quick-edits: <=49B callbacks, capacity check, CAS version bump, canonical lines_json, force_reply price, and stale-tap alert", async () => {
  const model = fakeModel({
    title: "Bangkok Day Trip",
    area: "Bangkok",
    date: "2026-12-20",
    startTime: "09:00",
    pickup: "Hilton Sukhumvit",
    hours: 8,
    adults: 4,
    children: 0,
    bags: 0,
    language: "en",
    stops: [
      { placeId: "grand-palace", name: "Grand Palace", durationMin: 120, priority: "must" },
      { placeId: "wat-pho", name: "Wat Pho", durationMin: 90, priority: "must" },
    ],
  });
  const rate = async (_city, hours, vehicle) => hours * (vehicle === "premium_minivan" ? 500 : 400);
  const deps = { call: model, locate: fakeLocate(), rate, today: "2026-12-10" };

  await tb.handleTripBuilder(msg("/add_trip 20/12 4 pax 09:00 Hilton Sukhumvit Grand Palace Wat Pho 8 hours"), anna, deps);
  const summaryCall = sent.find((s) => s.method === "sendMessage" && s.body.reply_markup?.inline_keyboard);
  assert.ok(summaryCall);
  const buttons = summaryCall.body.reply_markup.inline_keyboard.flat();
  for (const b of buttons) {
    assert.ok(Buffer.byteLength(b.callback_data, "utf8") <= 49, "callback_data <= 49B: " + b.callback_data);
  }
  const okBtn = buttons.find((b) => b.callback_data.startsWith("tpd_ok:"));
  assert.ok(okBtn);
  const [, draftId, verStr] = okBtn.callback_data.split(":");
  assert.equal(verStr, "1");

  // 1. Open car picker (tpd_c) -> 6 vehicle buttons <= 49B + Back (tpd_cb)
  sent = [];
  await tb.handleTripDraftCallbackRaw(`tpd_c:${draftId}:1`, anna, { id: "cb-1", from: { id: 77 }, message: { message_id: summaryCall.id, chat: { id: Number(ADMIN) } } }, deps);
  const pickerMarkup = sent.find((s) => s.method === "editMessageReplyMarkup")?.body.reply_markup.inline_keyboard.flat();
  assert.equal(pickerMarkup.filter((b) => b.callback_data.startsWith("tpd_cs:")).length, 6);
  for (const b of pickerMarkup) assert.ok(Buffer.byteLength(b.callback_data, "utf8") <= 49);

  // 2. Server-side capacity check rejects Economy sedan (idx 0, 2 pax) for 4 adults
  sent = [];
  await tb.handleTripDraftCallbackRaw(`tpd_cs:${draftId}:1.0`, anna, { id: "cb-2", from: { id: 77 }, message: { message_id: summaryCall.id, chat: { id: Number(ADMIN) } } }, deps);
  assert.equal(sent.find((s) => s.method === "answerCallbackQuery")?.body.show_alert, true);
  let row = await d1.prepare("SELECT version FROM telegram_trip_drafts WHERE id=?").bind(draftId).first();
  assert.equal(row.version, 1, "version unchanged on rejected vehicle");

  // 3. Pick Minivan (idx 4, 10 pax) -> version 2, rate recomputed (8 * 500 = 4000), canonical line appended, edited in place
  sent = [];
  await tb.handleTripDraftCallbackRaw(`tpd_cs:${draftId}:1.4`, anna, { id: "cb-3", from: { id: 77 }, message: { message_id: summaryCall.id, chat: { id: Number(ADMIN) } } }, deps);
  const edit1 = sent.find((s) => s.method === "editMessageText");
  assert.ok(edit1);
  assert.match(edit1.body.text, /Price: THB 4,000/);
  assert.ok(edit1.body.reply_markup.inline_keyboard.flat().some((b) => b.callback_data === `tpd_ok:${draftId}:2`));
  row = await d1.prepare("SELECT version, lines_json FROM telegram_trip_drafts WHERE id=?").bind(draftId).first();
  assert.equal(row.version, 2);
  assert.ok(JSON.parse(row.lines_json).includes("Vehicle: Minivan"));

  // 4. Stale tap with v1 fails cleanly with alert
  sent = [];
  await tb.handleTripDraftCallbackRaw(`tpd_h:${draftId}:1`, anna, { id: "cb-stale", from: { id: 77 }, message: { message_id: summaryCall.id, chat: { id: Number(ADMIN) } } }, deps);
  assert.match(sent.find((s) => s.method === "answerCallbackQuery")?.body.text ?? "", /ข้อมูลเปลี่ยนแล้ว/);

  // 5. +2 hours (tpd_h) -> 8 -> 10h, version 3, rate recomputed (10 * 500 = 5000)
  sent = [];
  await tb.handleTripDraftCallbackRaw(`tpd_h:${draftId}:2`, anna, { id: "cb-4", from: { id: 77 }, message: { message_id: summaryCall.id, chat: { id: Number(ADMIN) } } }, deps);
  const edit2 = sent.find((s) => s.method === "editMessageText");
  assert.match(edit2.body.text, /Price: THB 5,000/);
  row = await d1.prepare("SELECT version, lines_json, state_json FROM telegram_trip_drafts WHERE id=?").bind(draftId).first();
  assert.equal(row.version, 3);
  assert.equal(JSON.parse(row.state_json).hours, 10);
  assert.equal(JSON.parse(row.state_json).hoursGiven, true);
  assert.ok(JSON.parse(row.lines_json).includes("trip 10 hours"));

  // 6. Language cycle (tpd_l) -> en -> th, version 4
  sent = [];
  await tb.handleTripDraftCallbackRaw(`tpd_l:${draftId}:3`, anna, { id: "cb-5", from: { id: 77 }, message: { message_id: summaryCall.id, chat: { id: Number(ADMIN) } } }, deps);
  const edit3 = sent.find((s) => s.method === "editMessageText");
  assert.ok(edit3.body.reply_markup.inline_keyboard.flat().some((b) => b.text === "🌐 TH"));
  row = await d1.prepare("SELECT version, lines_json FROM telegram_trip_drafts WHERE id=?").bind(draftId).first();
  assert.equal(row.version, 4);
  assert.ok(JSON.parse(row.lines_json).includes("Language: th"));

  // 7. Edit price prompt (tpd_p) -> force_reply + single-use strict numeric reply
  sent = [];
  await tb.handleTripDraftCallbackRaw(`tpd_p:${draftId}:4`, anna, { id: "cb-6", from: { id: 77 }, message: { message_id: summaryCall.id, chat: { id: Number(ADMIN) } } }, deps);
  const promptCall = sent.find((s) => s.method === "sendMessage" && s.body.reply_markup?.force_reply);
  assert.ok(promptCall);

  // Invalid decimal reply rejected without consuming prompt
  sent = [];
  await tb.handleTripBuilder(msg("3500.50", { reply_to_message: { message_id: promptCall.id, from: { id: 1, is_bot: true } } }), anna, deps);
  assert.match(sent.find((s) => s.method === "sendMessage")?.body.text ?? "", /100 – 1,000,000/);

  // Valid numeric reply updates draft to version 5 and consumes prompt
  sent = [];
  await tb.handleTripBuilder(msg("THB 4,200", { reply_to_message: { message_id: promptCall.id, from: { id: 1, is_bot: true } } }), anna, deps);
  assert.match(sent.find((s) => s.method === "sendMessage")?.body.text ?? "", /Price: THB 4,200/);

  // Replay on same prompt is rejected (single-use)
  sent = [];
  await tb.handleTripBuilder(msg("4900", { reply_to_message: { message_id: promptCall.id, from: { id: 1, is_bot: true } } }), anna, deps);
  assert.match(sent.find((s) => s.method === "sendMessage")?.body.text ?? "", /ถูกใช้ไปแล้ว/);

  // 8. Cancel draft scrubs ALL PII (replied_chat, lines_json, state_json)
  await tb.handleTripDraftCallbackRaw(`tpd_no:${draftId}:5`, anna, { id: "cb-7", from: { id: 77 }, message: { message_id: summaryCall.id, chat: { id: Number(ADMIN) } } }, deps);
  const scrubbed = await d1.prepare("SELECT status, replied_chat, lines_json, state_json FROM telegram_trip_drafts WHERE id=?").bind(draftId).first();
  assert.deepEqual(scrubbed, { status: "cancelled", replied_chat: null, lines_json: "[]", state_json: null });
});

test("multi-day dry-run preview: zero DB writes before confirm + fail-closed pricing when any day lacks hourly rate", async () => {
  globalThis.__tb2Env.TRIP_MULTIDAY = "1";
  const model = fakeModel({
    title: "2-Day Bangkok Explorer",
    area: "Bangkok",
    date: "2026-12-20",
    startTime: "08:00",
    pickup: "Hilton Sukhumvit",
    hours: 10,
    days: 2,
    adults: 2,
    children: 0,
    bags: 0,
    language: "en",
    stops: [
      { placeId: "grand-palace", name: "Grand Palace", durationMin: 180, priority: "must" },
      { placeId: "wat-pho", name: "Wat Pho", durationMin: 180, priority: "must" },
      { placeId: "wat-arun", name: "Wat Arun", durationMin: 180, priority: "must" },
    ],
  });

  // Day 1 rated, Day 2 missing rate -> fail-closed (no tpd_ok button, zero smart_trips written)
  let callNum = 0;
  const failClosedRate = async () => (++callNum === 1 ? 3500 : null);
  const tripsBefore = (await d1.prepare("SELECT COUNT(*) AS n FROM smart_trips").first()).n;
  await tb.handleTripBuilder(msg("/add_trip 20/12 2 pax 2 days Hilton Sukhumvit"), anna, {
    call: model, locate: fakeLocate(), rate: failClosedRate, today: "2026-12-10",
  });
  const tripsAfter = (await d1.prepare("SELECT COUNT(*) AS n FROM smart_trips").first()).n;
  assert.equal(tripsAfter, tripsBefore, "dry-run preview must perform ZERO smart_trips writes before confirm");
  const summaryCall = sent.find((s) => s.method === "sendMessage" && s.body.reply_markup?.inline_keyboard);
  assert.match(summaryCall.body.text, /Multi-day preview \(2 days/);
  assert.match(summaryCall.body.text, /Missing hourly rate for Day 2/);
  assert.equal(summaryCall.body.reply_markup.inline_keyboard.flat().some((b) => b.callback_data.startsWith("tpd_ok:")), false, "tpd_ok withheld on fail-closed unrated day");
});
test("contact extraction, PDPA scrubbing on build, customer forward message, and 2-step email itinerary with dedupe & caps", async () => {
  const model = fakeModel({
    title: "Bangkok Highlights",
    area: "Bangkok",
    date: "2026-12-22",
    startTime: "09:00",
    pickup: "Hilton Sukhumvit",
    hours: 8,
    adults: 2,
    children: 0,
    bags: 0,
    language: "th",
    stops: [
      { placeId: "grand-palace", name: "Grand Palace", durationMin: 120, priority: "must" },
      { placeId: "wat-pho", name: "Wat Pho", durationMin: 90, priority: "must" },
    ],
  });
  const emailed = [];
  const deps = {
    call: model,
    locate: fakeLocate(),
    today: "2026-12-10",
    sendEmail: async (payload) => { emailed.push(payload); return { status: "sent" }; },
  };

  const customerChat = {
    message_id: 50,
    from: { id: 99, is_bot: false, first_name: "Staff" },
    text: "Customer: Alice Wonderland\nEmail: Alice@Example.com\nWhatsApp: +66 89-111-2222",
  };
  await tb.handleTripBuilder(msg("/add_trip THB 3,500", { reply_to_message: customerChat }), anna, deps);
  const summaryCall = sent.find((s) => s.method === "sendMessage" && s.body.reply_markup?.inline_keyboard);
  const okBtn = summaryCall.body.reply_markup.inline_keyboard.flat().find((b) => b.callback_data.startsWith("tpd_ok:"));
  assert.ok(okBtn);
  const [, draftId] = okBtn.callback_data.split(":");

  // Confirm build -> NEVER auto-emails; scrubs draft PII; posts internal card (with tpe_ask) + Thai customer forward msg (no PII)
  sent = [];
  await tb.handleTripDraftCallbackRaw(okBtn.callback_data, anna, { id: "cb-build", from: { id: 77 }, message: { message_id: summaryCall.id, chat: { id: Number(ADMIN) } } }, deps);
  assert.equal(emailed.length, 0, "confirm build must NEVER auto-email customer");

  // Draft scrubbed on built
  const scrubbed = await d1.prepare("SELECT status, replied_chat, lines_json, state_json FROM telegram_trip_drafts WHERE id=?").bind(draftId).first();
  assert.deepEqual(scrubbed, { status: "built", replied_chat: null, lines_json: "[]", state_json: null });

  const builtMsgs = sent.filter((s) => s.method === "sendMessage");
  assert.equal(builtMsgs.length, 2, "posts internal admin card + ready-to-forward customer message");
  const internalCard = builtMsgs[0];
  const forwardCard = builtMsgs[1];
  assert.match(internalCard.body.text, /✅ สร้างและส่งทริป/);
  const askBtn = internalCard.body.reply_markup?.inline_keyboard?.flat().find((b) => b.callback_data.startsWith("tpe_ask:"));
  assert.ok(askBtn, "tpe_ask button shown when customerEmail is valid");
  const [, tripId] = askBtn.callback_data.split(":");

  // Forward message in Thai has link + first name, ZERO PII, ZERO /admin links
  assert.match(forwardCard.body.text, /สวัสดีคุณ Alice/);
  assert.match(forwardCard.body.text, /https:\/\/waydidi\.example\/itinerary\//);
  assert.doesNotMatch(forwardCard.body.text, /alice@example\.com|\+66891112222|\/admin/i);

  // Public TripSnapshot remains PII-free while smart_trips stores contact fields
  const tripRow = await smartTrips.getTrip(tripId);
  assert.equal(tripRow.customerName, "Alice Wonderland");
  assert.equal(tripRow.customerEmail, "alice@example.com");
  assert.equal(tripRow.customerPhone, "+66891112222");
  const snapJson = JSON.stringify(smartTrips.tripSnapshot(tripRow));
  assert.equal(snapJson.includes("alice@example.com"), false);
  assert.equal(snapJson.includes("+66891112222"), false);

  // Step 1: tpe_ask shows exact email and tpe_go / tpe_no without sending
  sent = [];
  await tb.handleTripEmailCallback(`tpe_ask:${tripId}`, anna, { id: "cb-ask", from: { id: 77 }, message: { message_id: internalCard.id, chat: { id: Number(ADMIN) } } }, deps);
  assert.equal(emailed.length, 0);
  assert.match(sent.find((s) => s.method === "answerCallbackQuery")?.body.text ?? "", /alice@example\.com/);
  const goBtn = sent.find((s) => s.method === "editMessageReplyMarkup")?.body.reply_markup.inline_keyboard.flat().find((b) => b.callback_data.startsWith("tpe_go:"));
  assert.ok(goBtn);

  // Cancel tpe_no restores tpe_ask without sending
  sent = [];
  await tb.handleTripEmailCallback(`tpe_no:${tripId}`, anna, { id: "cb-no", from: { id: 77 }, message: { message_id: internalCard.id, chat: { id: Number(ADMIN) } } }, deps);
  assert.equal(emailed.length, 0);
  assert.ok(sent.find((s) => s.method === "editMessageReplyMarkup")?.body.reply_markup.inline_keyboard.flat().some((b) => b.callback_data === `tpe_ask:${tripId}`));

  // Step 2: tpe_go sends once with deterministic tag and SHA-256 recipient_hash in telegram_trip_emails
  sent = [];
  await tb.handleTripEmailCallback(goBtn.callback_data, anna, { id: "cb-go-1", from: { id: 77 }, message: { message_id: internalCard.id, chat: { id: Number(ADMIN) } } }, deps);
  assert.equal(emailed.length, 1);
  assert.equal(emailed[0].to, "alice@example.com");
  assert.equal(emailed[0].tag, `tg-trip-email-${tripId}-v${tripRow.version}`);
  const emailLog = await d1.prepare("SELECT recipient_hash, status FROM telegram_trip_emails WHERE trip_id=? AND version=?").bind(tripId, tripRow.version).first();
  assert.equal(emailLog.status, "sent");
  assert.match(emailLog.recipient_hash, /^[0-9a-f]{64}$/);
  assert.equal(emailLog.recipient_hash.includes("alice"), false);

  // Duplicate tpe_go for same (trip_id, version) blocked without calling Resend
  sent = [];
  await tb.handleTripEmailCallback(goBtn.callback_data, anna, { id: "cb-go-dup", from: { id: 77 }, message: { message_id: internalCard.id, chat: { id: Number(ADMIN) } } }, deps);
  assert.equal(emailed.length, 1);
  assert.match(sent.find((s) => s.method === "answerCallbackQuery")?.body.text ?? "", /ส่งอีเมลเวอร์ชันนี้ไปแล้ว/);

  // 3/trip/24h abuse cap blocks 4th send even on a newer version
  await d1.batch([
    d1.prepare("INSERT INTO telegram_trip_emails(trip_id,version,recipient_hash,status,sent_by,created_at) VALUES(?,98,'h1','sent','Anna',?)").bind(tripId, new Date().toISOString()),
    d1.prepare("INSERT INTO telegram_trip_emails(trip_id,version,recipient_hash,status,sent_by,created_at) VALUES(?,99,'h2','sent','Anna',?)").bind(tripId, new Date().toISOString()),
    d1.prepare("UPDATE smart_trips SET version=100 WHERE id=?").bind(tripId),
  ]);
  sent = [];
  await tb.handleTripEmailCallback(`tpe_go:${tripId}:100`, anna, { id: "cb-cap", from: { id: 77 }, message: { message_id: internalCard.id, chat: { id: Number(ADMIN) } } }, deps);
  assert.equal(emailed.length, 1);
  assert.match(sent.find((s) => s.method === "answerCallbackQuery")?.body.text ?? "", /ครบ 3 ครั้ง/);
});

test("missing_rate prompt reply: prices draft trip with expectedUpdatedAt, sends itinerary, and rejects concurrent Admin edits", async () => {
  // Create a draft trip directly (simulating finishTrip hitting missing rate)
  const saved = await smartTrips.saveTrip(
    smartTrips.tripSchema.parse({
      title: "Unrated Area Trip",
      area: "Chiang Rai",
      tripDate: "2026-12-25",
      startTime: "08:30",
      pickupText: "Chiang Rai Hotel",
      durationHours: 8,
      adults: 2,
      children: 0,
      bags: 0,
      vehicle: "comfort_suv",
      language: "en",
      stops: [{ id: "s1", kind: "attraction", name: "Grand Palace", attractionId: "grand-palace", lat: 13.75, lng: 100.49, durationMin: 90, priority: "must" }],
      transportPrice: 0,
      holdDays: 7,
    }),
    { name: "Telegram · Anna" },
  );
  const lead = await smartTrips.getTrip(saved.id);
  // Seed a missing_rate prompt row
  await d1
    .prepare("INSERT INTO telegram_trip_prompts(telegram_message_id,kind,target_id,expected_version,telegram_user_id,used_at,created_at) VALUES(7771,'missing_rate',?,?, '77', NULL, ?)")
    .bind(lead.id, lead.updatedAt, new Date().toISOString())
    .run();

  // Reply with valid number -> prices & sends trip inside Telegram
  await tb.handleTripBuilder(msg("3,800", { reply_to_message: { message_id: 7771, from: { id: 1, is_bot: true } } }), anna, { today: "2026-12-10" });
  const afterSend = await smartTrips.getTrip(lead.id);
  assert.equal(afterSend.status, "sent");
  assert.equal(afterSend.transportPrice, 3800);
  assert.ok(sent.some((s) => s.method === "sendMessage" && s.body.text.includes("✅ สร้างและส่งทริป")));

  // Concurrent Admin edit conflict test: expectedUpdatedAt mismatch rejected cleanly
  const saved2 = await smartTrips.saveTrip(
    smartTrips.tripSchema.parse({
      title: "Conflict Test Trip",
      area: "Chiang Rai",
      tripDate: "2026-12-26",
      startTime: "08:30",
      pickupText: "Hotel",
      durationHours: 8,
      adults: 2,
      children: 0,
      bags: 0,
      vehicle: "comfort_suv",
      language: "en",
      stops: [{ id: "s1", kind: "attraction", name: "Grand Palace", attractionId: "grand-palace", lat: 13.75, lng: 100.49, durationMin: 90, priority: "must" }],
      transportPrice: 0,
      holdDays: 7,
    }),
    { name: "Telegram · Anna" },
  );
  const lead2 = await smartTrips.getTrip(saved2.id);
  await d1
    .prepare("INSERT INTO telegram_trip_prompts(telegram_message_id,kind,target_id,expected_version,telegram_user_id,used_at,created_at) VALUES(7772,'missing_rate',?,?, '77', NULL, ?)")
    .bind(lead2.id, lead2.updatedAt, new Date().toISOString())
    .run();
  // Simulate concurrent Admin edit bumping updated_at
  await d1.prepare("UPDATE smart_trips SET updated_at='2099-01-01T00:00:00.000Z' WHERE id=?").bind(lead2.id).run();
  sent = [];
  await tb.handleTripBuilder(msg("4200", { reply_to_message: { message_id: 7772, from: { id: 1, is_bot: true } } }), anna, { today: "2026-12-10" });
  assert.match(sent.find((s) => s.method === "sendMessage")?.body.text ?? "", /ถูกแก้ไขใน Admin ไปแล้ว/);
});

test("/add_trip template presets, strict agency/PII exclusion, 12-lookup cap, and 20-drafts/10min rate guard", async () => {
  // Seed 1 internal template (with PII that MUST NOT copy), 1 agency template (MUST NOT resolve), 1 non-template trip (MUST NOT resolve)
  const internalStops = JSON.stringify([
    { id: "ts1", kind: "attraction", name: "Grand Palace", attractionId: "grand-palace", lat: 13.75, lng: 100.49, durationMin: 90, priority: "must" },
    { id: "ts2", kind: "attraction", name: "Hidden Secret Spot", attractionId: "hidden-place", lat: 13.7, lng: 100.5, durationMin: 60, priority: "must" },
  ]);
  await d1.batch([
    d1.prepare("INSERT INTO smart_trips(id,ref,token,status,title,area,trip_date,start_time,pickup_text,duration_hours,adults,children,bags,vehicle,language,customer_name,customer_email,customer_phone,notes,stops_json,transport_price,fees_total,discount,hold_days,total,is_template,template_name,agency_id,version,created_by,created_at,updated_at) VALUES('tpl-int','T-1','tok-t1','draft','Bangkok Classic','Bangkok','2026-01-01','08:30','Secret Hotel',9,2,0,0,'comfort_suv','en','Leaked Name','leak@example.com','+66800000000','Private Note',?,0,0,0,7,0,1,'bkk-classic',NULL,1,'owner',?,?)").bind(internalStops, nowIso, nowIso),
    d1.prepare("INSERT INTO smart_trips(id,ref,token,status,title,area,trip_date,start_time,pickup_text,duration_hours,adults,children,bags,vehicle,language,stops_json,transport_price,fees_total,discount,hold_days,total,is_template,template_name,agency_id,version,created_by,created_at,updated_at) VALUES('tpl-ag','T-2','tok-t2','draft','Agency Secret','Bangkok',NULL,'08:30','',9,2,0,0,'comfort_suv','en',?,0,0,0,7,0,1,'agency-secret','agency-1',1,'agency',?,?)").bind(internalStops, nowIso, nowIso),
  ]);

  // 1. /add_trip template lists static presets + internal DB template, NEVER agency template
  await tb.handleTripBuilder(msg("/add_trip template"), anna, { today: "2026-12-10" });
  const listText = sent.find((s) => s.method === "sendMessage")?.body.text ?? "";
  assert.match(listText, /ayutthaya/);
  assert.match(listText, /bkk-classic/);
  assert.equal(listText.includes("agency-secret"), false, "agency template must never be listed");

  // 2. /add_trip template bkk-classic copies ONLY active stops & allowed non-PII fields into normal draft flow
  sent = [];
  await tb.handleTripBuilder(msg("/add_trip template bkk-classic"), anna, { rate: async () => 3500, today: "2026-12-10" });
  const tplDraftRow = await d1.prepare("SELECT state_json FROM telegram_trip_drafts ORDER BY rowid DESC LIMIT 1").first();
  const tplState = JSON.parse(tplDraftRow.state_json);
  assert.equal(tplState.title, "Bangkok Classic");
  assert.equal(tplState.tripDate, null);
  assert.equal(tplState.peopleGiven, false);
  assert.equal(tplState.pickup, null);
  assert.equal(tplState.notes, null);
  assert.equal(tplState.customerEmail ?? null, null);
  assert.equal(tplState.customerPhone ?? null, null);
  assert.equal(tplState.customerName ?? null, null);
  assert.deepEqual(tplState.places.map((p) => p.name), ["Grand Palace"], "hidden attraction filtered out");

  // 3. Static slug ayutthaya works too
  assert.ok(templates.matchStaticTemplate("ayutthaya"));
  assert.ok(templates.matchStaticTemplate("floating-market"));

  // 4. Hard cap of 12 parallel Google Places lookups per draft
  let lookupCount = 0;
  const fifteenStops = Array.from({ length: 15 }, (_, i) => ({
    name: `Unknown Stop ${i + 1}`,
    durationMin: 30,
    priority: "must",
  }));
  sent = [];
  await tb.handleTripBuilder(msg("/add_trip 20/12 2 pax 08:00 Hilton Sukhumvit 15 stops THB 5,000"), anna, {
    call: fakeModel({
      title: "Many Stops", area: "Bangkok", date: "2026-12-20", startTime: "08:00", pickup: "Hilton Sukhumvit",
      hours: 10, adults: 2, children: 0, bags: 0, language: "en", stops: fifteenStops,
      }),
    locate: fakeLocate(),
    place: async () => { lookupCount++; return { lat: 13.75, lng: 100.5, hours: null }; },
    today: "2026-12-10",
  });
  assert.equal(lookupCount, 12, "hard cap of 12 Google Places lookups per draft enforced");

  // 5. 20 drafts / 10 min rate guard rejects 21st draft before calling AI
  await d1.prepare("DELETE FROM telegram_trip_drafts").run();
  const recentNow = new Date().toISOString();
  const seed20 = Array.from({ length: 20 }, (_, i) =>
    d1.prepare("INSERT INTO telegram_trip_drafts(id,chat_id,request_message_id,created_by,created_by_name,lines_json,version,status,created_at,updated_at) VALUES(?,?,?, '77','Anna','[]',1,'draft',?,?)")
      .bind("rate-draft-" + i, ADMIN, 5000 + i, recentNow, recentNow),
  );
  await d1.batch(seed20);

  let aiCalled = false;
  sent = [];
  await tb.handleTripBuilder(msg("/add_trip 20/12 2 pax Hilton Sukhumvit Grand Palace THB 3,500"), anna, {
    call: async () => { aiCalled = true; return "{}"; },
    today: "2026-12-10",
  });
  assert.equal(aiCalled, false, "rate limit must short-circuit before calling Anthropic");
  assert.match(sent.find((s) => s.method === "sendMessage")?.body.text ?? "", /ครบ 20 ครั้งใน 10 นาที/);
});