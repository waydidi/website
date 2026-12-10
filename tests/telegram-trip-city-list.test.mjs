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
globalThis.__tbCityEnv = {
  DB: d1,
  TELEGRAM_BOT_TOKEN: "test-token",
  TELEGRAM_CHAT_ID: ADMIN,
  TELEGRAM_TRIP_BUILDER: "1",
  GOOGLE_MAPS_SERVER_KEY: "test-maps-key",
  WAYDIDI_PUBLIC_URL: "https://waydidi.example",
};

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
  plugins: [
    {
      name: "tb-city-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0tb-city-env";
      },
      load(id) {
        if (id === "\0tb-city-env") return "export const env = globalThis.__tbCityEnv;";
      },
    },
  ],
});
after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__tbCityEnv;
});

const taxonomy = await vite.ssrLoadModule("/lib/place-taxonomy.ts");
const rules = await vite.ssrLoadModule("/lib/telegram/trip-builder-rules.ts");
const templates = await vite.ssrLoadModule("/lib/telegram/trip-templates.ts");
const tb = await vite.ssrLoadModule("/lib/telegram/trip-builder.ts");

const nowIso = new Date().toISOString();
for (const [id, name, area, lat, lng, dur, status] of [
  ["grand-palace", "Grand Palace", "Bangkok", 13.75, 100.49, 120, "active"],
  ["wat-pho", "Wat Pho", "Bangkok", 13.746, 100.493, 75, "active"],
  ["wat-arun", "Wat Arun", "Bangkok", 13.743, 100.488, 75, "active"],
  ["wat-saket", "Wat Saket (Golden Mount)", "Bangkok", 13.754, 100.506, 60, "active"],
  ["chinatown", "Chinatown (Yaowarat)", "Bangkok", 13.741, 100.509, 90, "active"],
  ["iconsiam", "ICONSIAM", "Bangkok", 13.726, 100.51, 90, "active"],
  ["jim-thompson", "Jim Thompson House", "Bangkok", 13.749, 100.528, 75, "active"],
  ["hidden-bkk", "Hidden Private Spot", "Bangkok", 13.71, 100.52, 60, "hidden"],
  ["big-buddha", "Big Buddha Phuket", "Phuket", 7.827, 98.312, 60, "active"],
]) {
  await d1
    .prepare("INSERT INTO attractions(id,name,area,latitude,longitude,duration_min,open_time,close_time,status,created_at,updated_at) VALUES(?,?,?,?,?,?, '08:00','18:00',?,?,?)")
    .bind(id, name, area, lat, lng, dur, status, nowIso, nowIso)
    .run();
}

let sent = [];
let nextMsgId = 2000;
globalThis.fetch = async (url, init = {}) => {
  const method = String(url).split("/").pop();
  const body = init.body instanceof FormData
    ? Object.fromEntries([...init.body.entries()])
    : JSON.parse(String(init.body ?? "{}"));
  const id = nextMsgId++;
  sent.push({ method, body, id });
  return Response.json({ ok: true, result: { message_id: id } });
};

let seq = 500;
const anna = { display_name: "Anna" };
const msg = (text, extra = {}) => ({
  message_id: ++seq,
  chat: { id: Number(ADMIN), type: "supergroup" },
  from: { id: 77, first_name: "Anna" },
  text,
  ...extra,
});
const fakePlace = async () => ({ lat: 13.75, lng: 100.5, hours: null, address: "Bangkok, Thailand" });
const fakeLocate = async () => ({ lat: 13.73, lng: 100.56, name: "Hilton Sukhumvit", address: "Bangkok, Thailand" });

beforeEach(async () => {
  sent = [];
  globalThis.__tbCityEnv.TELEGRAM_TRIP_BUILDER = "1";
  await d1.prepare("DELETE FROM telegram_trip_drafts").run().catch(() => {});
  await d1.prepare("DELETE FROM telegram_trip_draft_messages").run().catch(() => {});
  await d1.prepare("DELETE FROM trip_packages").run().catch(() => {});
  await d1.prepare("DELETE FROM smart_trips").run().catch(() => {});
});

async function seedSmartTrip({
  id,
  ref,
  title,
  area = "Bangkok",
  isTemplate = 1,
  templateName = null,
  agencyId = null,
  durationHours = 8,
  startTime = "08:30",
  stops = [{ attractionId: "grand-palace", durationMin: 120 }, { attractionId: "wat-pho", durationMin: 75 }],
  customerName = null,
  customerEmail = null,
  customerPhone = null,
}) {
  await d1
    .prepare(`INSERT INTO smart_trips(id,ref,status,title,area,start_time,duration_hours,vehicle,language,customer_name,customer_email,customer_phone,stops_json,token,is_template,template_name,agency_id,created_at,updated_at)
      VALUES(?,?,'draft',?,?,?,?,'comfort_suv','en',?,?,?,?,?,?,?,?,?,?)`)
    .bind(
      id,
      ref,
      title,
      area,
      startTime,
      durationHours,
      customerName,
      customerEmail,
      customerPhone,
      JSON.stringify(stops),
      "tok-" + id,
      isTemplate,
      templateName,
      agencyId,
      nowIso,
      nowIso,
    )
    .run();
}

async function seedPackage({
  id,
  slug,
  city = "Bangkok",
  templateId,
  name,
  kind = "full_day",
  prices = { standard_sedan: 3200, comfort_suv: 3800 },
  startTimes = ["08:00", "09:00"],
  sortOrder = 0,
}) {
  await d1
    .prepare(`INSERT INTO trip_packages(id,slug,city,template_id,name,kind,start_times_json,prices_json,published,sort_order,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,1,?,?,?)`)
    .bind(id, slug, city, templateId, name, kind, JSON.stringify(startTimes), JSON.stringify(prices), sortOrder, nowIso, nowIso)
    .run();
}

test("parseCityBrowseCommand accepts all 14 PLACE_AREAS + EN/TH aliases and strictly rejects trip prompts", () => {
  for (const area of taxonomy.PLACE_AREAS) {
    assert.equal(templates.parseCityBrowseCommand(area), area, "canonical area: " + area);
    assert.equal(templates.parseCityBrowseCommand("  " + area.toLowerCase() + "  "), area, "lowercase area: " + area);
  }

  const aliasCases = [
    ["BKK", "Bangkok"],
    ["กรุงเทพ", "Bangkok"],
    ["กรุงเทพฯ", "Bangkok"],
    ["กทม", "Bangkok"],
    ["ภูเก็ต", "Phuket"],
    ["พัทยา", "Pattaya"],
    ["Chiang  Mai", "Chiang Mai"],
    ["chiang-mai", "Chiang Mai"],
    ["เชียงใหม่", "Chiang Mai"],
    ["กระบี่", "Krabi"],
    ["อยุธยา", "Ayutthaya"],
    ["หัวหิน", "Hua Hin"],
    ["hua-hin", "Hua Hin"],
    ["กาญจนบุรี", "Kanchanaburi"],
    ["เขาใหญ่", "Khao Yai"],
    ["khao-yai", "Khao Yai"],
    ["Samui", "Koh Samui"],
    ["เกาะสมุย", "Koh Samui"],
    ["สมุย", "Koh Samui"],
    ["พังงา", "Phang Nga"],
    ["phang-nga", "Phang Nga"],
    ["เกาะช้าง", "Koh Chang"],
    ["ระยอง", "Rayong"],
    ["ราชบุรี", "Ratchaburi"],
  ];
  for (const [input, expected] of aliasCases) {
    assert.equal(templates.parseCityBrowseCommand(input), expected, "alias: " + input);
  }

  const rejectCases = [
    "",
    "   ",
    "Bangkok Grand Palace Wat Pho",
    "Bangkok 2 pax 10h",
    "template ayutthaya",
    "template",
    "Bangkok, Phuket",
    "Bangkok | Pattaya",
    "Bangkok: 8h",
    "Bangkok\nGrand Palace",
    "Bangkok 20/12/2026",
    "help",
    "Patong",
    "Bangkok" + " ".repeat(35) + "x",
    "a".repeat(41),
  ];
  for (const bad of rejectCases) {
    assert.equal(templates.parseCityBrowseCommand(bad), null, "must reject: " + JSON.stringify(bad));
  }
});

test("/add_trip Bangkok combines & deduplicates packages + internal templates + presets, excludes PII/customer/agency rows, and caps callbacks <= 49 bytes", async () => {
  // 1) Internal template covered by a package (must NOT duplicate as separate DB template)
  await seedSmartTrip({
    id: "tpl-bkk-pkg",
    ref: "ST-BKK-1",
    title: "Royal Bangkok Package Base",
    area: "Bangkok",
    isTemplate: 1,
    templateName: "Royal Bangkok Package Base",
    durationHours: 9,
    stops: [
      { attractionId: "grand-palace", durationMin: 120 },
      { attractionId: "wat-pho", durationMin: 75 },
      { attractionId: "wat-arun", durationMin: 75 },
      { attractionId: "wat-saket", durationMin: 60 },
    ],
  });
  await seedPackage({
    id: "pkg-bkk-royal",
    slug: "bkk-royal-classic",
    city: "Bangkok",
    templateId: "tpl-bkk-pkg",
    name: "Royal Bangkok Full-Day Package",
    kind: "full_day",
    prices: { standard_sedan: 3200, comfort_suv: 3800 },
    startTimes: ["08:15"],
  });

  // 2) Standalone internal admin template (must appear)
  await seedSmartTrip({
    id: "tpl-bkk-food",
    ref: "ST-BKK-2",
    title: "Bangkok Street Food & River",
    area: "Bangkok",
    isTemplate: 1,
    templateName: "Bangkok Food & River",
    durationHours: 7,
    stops: [
      { attractionId: "chinatown", durationMin: 90 },
      { attractionId: "iconsiam", durationMin: 90 },
      { attractionId: "hidden-bkk", durationMin: 60 }, // hidden attraction must be stripped
    ],
  });

  // 3) Customer trip (is_template=0) with PII — MUST NEVER appear!
  await seedSmartTrip({
    id: "cust-trip-secret",
    ref: "ST-CUST-99",
    title: "VIP Customer Private Trip",
    area: "Bangkok",
    isTemplate: 0,
    customerName: "Secret Guest Name",
    customerEmail: "secret.guest@example.com",
    customerPhone: "+66891112222",
    stops: [{ attractionId: "grand-palace", durationMin: 120 }],
  });

  // 4) Agency template (agency_id IS NOT NULL) + package linked to it — MUST NEVER appear!
  await seedSmartTrip({
    id: "tpl-agency-secret",
    ref: "ST-AGN-1",
    title: "Agency Exclusive Bangkok Tour",
    area: "Bangkok",
    isTemplate: 1,
    templateName: "Agency Exclusive",
    agencyId: "agency-partner-1",
    stops: [{ attractionId: "grand-palace", durationMin: 120 }],
  });
  await seedPackage({
    id: "pkg-agency-secret",
    slug: "agency-bkk-pkg",
    city: "Bangkok",
    templateId: "tpl-agency-secret",
    name: "Agency Secret Package",
    kind: "half_day",
    prices: { comfort_suv: 2900 },
  });

  // 5) Phuket template (other city) — MUST NOT appear under Bangkok
  await seedSmartTrip({
    id: "tpl-phuket-1",
    ref: "ST-HKT-1",
    title: "Phuket Custom Template",
    area: "Phuket",
    isTemplate: 1,
    templateName: "Phuket Custom",
    stops: [{ attractionId: "big-buddha", durationMin: 60 }],
  });

  await tb.handleTripBuilder(msg("/add_trip กรุงเทพ"), anna);

  const reply = sent.find((x) => x.method === "sendMessage");
  assert.ok(reply, "expected sendMessage reply");
  const text = reply.body.text;

  // Header + included items (1 package + 1 standalone DB template + 3 Bangkok static presets = 5)
  assert.match(text, /🗺 <b>รายการทริปใน Bangkok \(5 ทริป\)<\/b>/);
  assert.match(text, /Royal Bangkok Full-Day Package/);
  assert.match(text, /เริ่ม ฿3,200/);
  assert.match(text, /4 จุด: Grand Palace, Wat Pho, Wat Arun \(\+1\)/);
  assert.match(text, /Bangkok Food &amp; River/);
  assert.match(text, /Bangkok Grand Palace &amp; Classic Temples/);
  assert.match(text, /Bangkok City &amp; Riverside Highlights/);
  assert.match(text, /Damnoen Saduak Floating Market/);

  // Deduplication + strict exclusions
  assert.doesNotMatch(text, /Royal Bangkok Package Base/, "template covered by package must not duplicate");
  assert.doesNotMatch(text, /VIP Customer Private Trip/, "customer trips must never appear");
  assert.doesNotMatch(text, /Secret Guest Name|secret\.guest@example\.com|\+66891112222/, "PII must never leak");
  assert.doesNotMatch(text, /Agency Exclusive|Agency Secret Package/, "agency templates/packages must never appear");
  assert.doesNotMatch(text, /Hidden Private Spot/, "hidden attractions must be filtered");
  assert.doesNotMatch(text, /Phuket Custom/, "other cities must not appear");

  const keyboard = reply.body.reply_markup?.inline_keyboard ?? [];
  assert.equal(keyboard.length, 5);
  const cbs = keyboard.flat().map((b) => b.callback_data);
  assert.deepEqual(cbs, [
    "tpt_p:pkg-bkk-royal",
    "tpt_d:tpl-bkk-food",
    "tpt_s:bangkok-temples",
    "tpt_s:bangkok-highlights",
    "tpt_s:floating-market",
  ]);
  for (const cb of cbs) {
    assert.ok(Buffer.byteLength(cb, "utf8") <= 49, "callback_data <= 49 bytes: " + cb);
  }
});

test("/add_trip <city> with 0 trips shows friendly Thai empty state with available cities", async () => {
  await tb.handleTripBuilder(msg("/add_trip Krabi"), anna);
  const reply = sent.find((x) => x.method === "sendMessage");
  assert.ok(reply);
  assert.match(reply.body.text, /ยังไม่มีรายการทริปใน Krabi/);
  assert.match(reply.body.text, /\/add_trip Bangkok/);
  assert.match(reply.body.text, /\/add_trip Phuket/);
  assert.equal(reply.body.reply_markup, undefined, "empty state should not attach empty keyboard");
});

test("/add_trip Bangkok as a reply to a customer chat does NOT hijack into city browse", async () => {
  let aiCalled = false;
  await tb.handleTripBuilder(
    msg("/add_trip Bangkok", {
      reply_to_message: {
        message_id: 400,
        from: { id: 88, is_bot: false, first_name: "Staff" },
        text: "Hi, we are 2 adults on 20 Dec, pickup Hilton Sukhumvit 9am, want to visit Grand Palace and Wat Pho",
      },
    }),
    anna,
    {
      call: async () => {
        aiCalled = true;
        return JSON.stringify({
          title: "Bangkok Day Trip",
          area: "Bangkok",
          tripDate: "2026-12-20",
          startTime: "09:00",
          hours: 8,
          hoursGiven: false,
          adults: 2,
          children: 0,
          peopleGiven: true,
          pickup: "Hilton Sukhumvit",
          dropoff: null,
          stops: [{ name: "Grand Palace", durationMin: 120 }, { name: "Wat Pho", durationMin: 75 }],
          language: "en",
        });
      },
      locate: fakeLocate,
      place: fakePlace,
      rate: async () => 3500,
    },
  );

  assert.equal(aiCalled, true, "replied /add_trip Bangkok must run AI trip builder");
  const listMsg = sent.find((x) => x.method === "sendMessage" && /รายการทริปใน Bangkok/.test(x.body.text));
  assert.equal(listMsg, undefined, "must NOT post city trip list when replying to customer chat");
  const draftSummary = sent.find((x) => x.method === "sendMessage" && /New trip requested/.test(x.body.text));
  assert.ok(draftSummary, "expected normal AI draft summary");
});

test("1-tap tpt_s:, tpt_d:, and tpt_p: callbacks enforce auth/non-PII checks and launch check-first drafts", async () => {
  await seedSmartTrip({
    id: "tpl-bkk-db",
    ref: "ST-DB-1",
    title: "Internal Bangkok Template",
    area: "Bangkok",
    isTemplate: 1,
    templateName: "Internal Bangkok Template",
    durationHours: 9,
    startTime: "08:00",
    customerName: "Should Never Copy",
    customerEmail: "never@example.com",
    customerPhone: "+66000000000",
    stops: [{ attractionId: "grand-palace", durationMin: 120 }, { attractionId: "wat-pho", durationMin: 75 }],
  });
  await seedPackage({
    id: "pkg-bkk-1",
    slug: "bkk-pkg-1",
    city: "Bangkok",
    templateId: "tpl-bkk-db",
    name: "Bangkok Signature Package",
    kind: "full_day",
    prices: { comfort_suv: 4200 },
    startTimes: ["09:15"],
  });
  await seedSmartTrip({
    id: "tpl-agency-blocked",
    ref: "ST-AGN-9",
    title: "Partner Agency Template",
    area: "Bangkok",
    isTemplate: 1,
    agencyId: "partner-agency-x",
    stops: [{ attractionId: "grand-palace", durationMin: 120 }],
  });
  await seedPackage({
    id: "pkg-agency-blocked",
    slug: "pkg-agn-9",
    city: "Bangkok",
    templateId: "tpl-agency-blocked",
    name: "Partner Agency Package",
  });
  await seedSmartTrip({
    id: "cust-trip-blocked",
    ref: "ST-CUST-8",
    title: "Customer Live Trip",
    area: "Bangkok",
    isTemplate: 0,
    customerEmail: "cust@example.com",
    stops: [{ attractionId: "grand-palace", durationMin: 120 }],
  });

  const listMsg = { message_id: 777, chat: { id: Number(ADMIN), type: "supergroup" } };
  const deps = { place: fakePlace, rate: async () => 3500 };

  // 1) Static preset tap
  await tb.handleTripTemplatePickCallback("tpt_s:bangkok-temples", anna, { id: "cb-static-1", from: { id: 77 }, message: listMsg }, deps);
  let draftMsg = sent.find((x) => x.method === "sendMessage");
  assert.ok(draftMsg, "static tap must post draft summary");
  assert.match(draftMsg.body.text, /New trip requested/);
  assert.match(draftMsg.body.text, /Grand Palace/);
  assert.match(draftMsg.body.text, /Wat Saket/);
  assert.ok(draftMsg.body.reply_markup.inline_keyboard.flat().some((b) => b.callback_data.startsWith("tpd_")));
  assert.ok(sent.some((x) => x.method === "answerCallbackQuery" && /Bangkok Grand Palace & Classic Temples/.test(x.body.text)));

  // 2) Internal DB template tap on the SAME list message (must not collide on request_message_id!)
  sent = [];
  await tb.handleTripTemplatePickCallback("tpt_d:tpl-bkk-db", anna, { id: "cb-db-2", from: { id: 77 }, message: listMsg }, deps);
  draftMsg = sent.find((x) => x.method === "sendMessage");
  assert.ok(draftMsg, "db template tap must post draft summary");
  assert.match(draftMsg.body.text, /New trip requested/);
  assert.match(draftMsg.body.text, /Grand Palace/);
  assert.doesNotMatch(draftMsg.body.text, /Should Never Copy|never@example\.com|\+66000000000/, "must never copy PII from template");
  assert.ok(sent.some((x) => x.method === "answerCallbackQuery" && /Internal Bangkok Template/.test(x.body.text)));

  // 3) Package tap on the SAME list message (uses package name & start time 09:15)
  sent = [];
  await tb.handleTripTemplatePickCallback("tpt_p:pkg-bkk-1", anna, { id: "cb-pkg-3", from: { id: 77 }, message: listMsg }, deps);
  draftMsg = sent.find((x) => x.method === "sendMessage");
  assert.ok(draftMsg, "package tap must post draft summary");
  assert.match(draftMsg.body.text, /New trip requested/);
  assert.match(draftMsg.body.text, /09:15/);
  assert.doesNotMatch(draftMsg.body.text, /Should Never Copy|never@example\.com/);
  assert.ok(sent.some((x) => x.method === "answerCallbackQuery" && /Bangkok Signature Package/.test(x.body.text)));

  // Confirm 3 separate drafts were created from the same list message with zero PII in state_json
  const draftRows = (await d1.prepare("SELECT state_json FROM telegram_trip_drafts ORDER BY created_at ASC").all()).results;
  assert.equal(draftRows.length, 3);
  const draftStates = draftRows.map((r) => JSON.parse(r.state_json));
  assert.deepEqual(
    draftStates.map((s) => s.title).sort(),
    ["Bangkok Grand Palace & Classic Temples", "Bangkok Signature Package", "Internal Bangkok Template"],
  );
  for (const s of draftStates) {
    assert.equal(s.customerName ?? null, null, "no customerName PII in template draft");
    assert.equal(s.customerEmail ?? null, null, "no customerEmail PII in template draft");
    assert.equal(s.customerPhone ?? null, null, "no customerPhone PII in template draft");
    assert.equal(s.notes ?? null, null, "no notes copied into template draft");
  }

  // 4) Reject agency template, agency-linked package, customer trip, bad chat, oversized callback, and disabled flag
  for (const [label, data, chatOverride, flagOverride] of [
    ["agency template", "tpt_d:tpl-agency-blocked", Number(ADMIN), "1"],
    ["agency package", "tpt_p:pkg-agency-blocked", Number(ADMIN), "1"],
    ["customer trip", "tpt_d:cust-trip-blocked", Number(ADMIN), "1"],
    ["unknown static slug", "tpt_s:not-a-preset", Number(ADMIN), "1"],
    ["oversized callback", "tpt_d:" + "a".repeat(45), Number(ADMIN), "1"],
    ["wrong chat", "tpt_s:bangkok-temples", -999999, "1"],
    ["feature disabled", "tpt_s:bangkok-temples", Number(ADMIN), "0"],
  ]) {
    sent = [];
    globalThis.__tbCityEnv.TELEGRAM_TRIP_BUILDER = flagOverride;
    await tb.handleTripTemplatePickCallback(
      data,
      anna,
      { id: "cb-reject-" + label, from: { id: 77 }, message: { message_id: 777, chat: { id: chatOverride, type: "supergroup" } } },
      deps,
    );
    assert.equal(sent.filter((x) => x.method === "sendMessage").length, 0, "must not post draft for " + label);
    assert.ok(sent.some((x) => x.method === "answerCallbackQuery" && x.body.show_alert === true), "must alert for " + label);
  }
  globalThis.__tbCityEnv.TELEGRAM_TRIP_BUILDER = "1";

  // 5) Rate limit: 20 drafts in 10 min blocks 21st tap
  for (let i = 3; i < 20; i++) {
    await d1
      .prepare("INSERT INTO telegram_trip_drafts(id,chat_id,request_message_id,created_by,created_by_name,lines_json,version,status,created_at,updated_at) VALUES(?,?,?,?,?,'[]',1,'draft',?,?)")
      .bind("rl-" + i, ADMIN, 9000 + i, "77", "Anna", nowIso, nowIso)
      .run();
  }
  sent = [];
  await tb.handleTripTemplatePickCallback("tpt_s:bangkok-temples", anna, { id: "cb-rate-limit", from: { id: 77 }, message: listMsg }, deps);
  assert.equal(sent.filter((x) => x.method === "sendMessage").length, 0, "21st draft must be rate limited");
  assert.ok(sent.some((x) => x.method === "answerCallbackQuery" && /20/.test(x.body.text) && x.body.show_alert === true));
});

test("webhook routes tpt_ raw after admin gates and TRIP_HELP documents /add_trip Bangkok", async () => {
  const webhookSrc = await readFile(root + "/app/api/integrations/telegram/webhook/route.ts", "utf8");
  const adminGateIdx = webhookSrc.indexOf("if (!admin) return answerCallback");
  const tptIdx = webhookSrc.indexOf('if ((q.data ?? "").startsWith("tpt_")) return handleTripTemplatePickCallback');
  const splitIdx = webhookSrc.indexOf('const [action, target, extra] = (q.data ?? "").split(":")');
  assert.ok(adminGateIdx > 0 && tptIdx > adminGateIdx && splitIdx > tptIdx, "tpt_ must route raw after admin gate and before 3-segment split");
  assert.match(rules.TRIP_HELP, /\/add_trip Bangkok/);
});
