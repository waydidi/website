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
for (const file of ["0061_website_chat.sql", "0072_cee_bot.sql", "0073_cee_knowledge_channels.sql", "0091_site_settings.sql"]) {
  for (const sql of (await readFile(root + "/drizzle/" + file, "utf8")).split("--> statement-breakpoint")) {
    if (sql.trim()) await db.prepare(sql).run();
  }
}

globalThis.__liveKnowledgeTest = { env: { DB: db, ANTHROPIC_API_KEY: "test-key" }, user: null };
const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "live-knowledge-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0lk-env";
        if (id === "@/lib/admin" || id === root + "/lib/admin") return "\0lk-admin";
      },
      load(id) {
        if (id === "\0lk-env") return "export const env=globalThis.__liveKnowledgeTest.env;";
        if (id === "\0lk-admin") return "export async function getWaydidiAdmin(){return globalThis.__liveKnowledgeTest.user;}";
      },
    },
  ],
  server: { middlewareMode: true },
});
after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__liveKnowledgeTest;
});

const liveFacts = await vite.ssrLoadModule("/lib/cee/live-facts.ts");
const knowledge = await vite.ssrLoadModule("/lib/cee/knowledge.ts");
const addons = await vite.ssrLoadModule("/lib/addons.ts");
const refund = await vite.ssrLoadModule("/lib/refund-policy.ts");
const waiting = await vite.ssrLoadModule("/lib/waiting-policy.ts");
const hourly = await vite.ssrLoadModule("/lib/hourly-policy.ts");
const vehicles = await vite.ssrLoadModule("/lib/vehicles.ts");
const tiers = await vite.ssrLoadModule("/lib/member-tier-rules.ts");
const loyalty = await vite.ssrLoadModule("/lib/loyalty-rules.ts");
const referrals = await vite.ssrLoadModule("/lib/referrals.ts");
const contact = await vite.ssrLoadModule("/lib/contact.ts");
const adminKnowledgeRoute = await vite.ssrLoadModule("/app/api/admin/cee/knowledge/route.ts");

const fmt = (n) => `THB ${n.toLocaleString("en-US")}`;

test("LIVE_WAYDIDI_FACTS builds all 6 packs dynamically from Single Source of Truth constants", () => {
  const facts = liveFacts.getLiveWaydidiFacts();
  assert.equal(facts.length, 6);
  const byId = new Map(facts.map((f) => [f.id, f]));

  const addonPack = byId.get("live-addons");
  assert.ok(addonPack);
  assert.ok(addonPack.body.includes(fmt(addons.CHILD_SEAT_THB)));
  assert.ok(addonPack.body.includes(fmt(addons.EXCHANGE_STOP_THB)));
  assert.ok(addonPack.body.includes(fmt(addons.FERRY_HOTEL_THB)));
  assert.ok(addonPack.body.includes(fmt(addons.VIP_FAST_TRACK_THB)));
  assert.ok(addonPack.body.includes(fmt(addons.VIP_BUGGY_ADDON_THB)));
  assert.ok(addonPack.body.includes(fmt(addons.THAI_ESIM_THB)));
  assert.ok(addonPack.body.includes(`${addons.RETURN_BUNDLE_DISCOUNT_PCT}%`));

  const refundPack = byId.get("live-refund-waiting");
  assert.ok(refundPack);
  assert.ok(refundPack.body.includes(`${refund.FULL_REFUND_HOURS} hours`));
  assert.ok(refundPack.body.includes(`${refund.PARTIAL_REFUND_HOURS} to ${refund.FULL_REFUND_HOURS} hours`));
  assert.ok(refundPack.body.includes(`${refund.PARTIAL_REFUND_PERCENT}%`));
  assert.ok(refundPack.body.includes(`${waiting.AIRPORT_FREE_WAIT_MINUTES} minutes`));
  assert.ok(refundPack.body.includes(`${waiting.STANDARD_FREE_WAIT_MINUTES} minutes`));

  const fleetPack = byId.get("live-fleet-luggage");
  assert.ok(fleetPack);
  for (const v of Object.values(vehicles.VEHICLES)) {
    assert.ok(fleetPack.body.includes(v.name), `fleet pack missing ${v.name}`);
    assert.ok(fleetPack.body.includes(`${v.passengers} passengers`), `fleet pack missing pax for ${v.name}`);
  }

  const hourlyPack = byId.get("live-hourly-daytrip");
  assert.ok(hourlyPack);
  assert.ok(hourlyPack.body.includes(`${hourly.HOURLY_MIN_HOURS} to ${hourly.HOURLY_MAX_HOURS} hours`));
  assert.ok(hourlyPack.body.includes(`minimum ${hourly.CITY_TO_CITY_MIN_HOURS} hours`));
  assert.ok(hourlyPack.body.includes(`${hourly.CITY_TO_CITY_MAX_KM} km`));
  assert.ok(hourlyPack.body.includes(fmt(hourly.HOURLY_RATES.luxury_minivan)));

  const airportPack = byId.get("live-airport-meet-greet");
  assert.ok(airportPack);
  assert.ok(airportPack.body.includes(contact.WHATSAPP));
  assert.ok(airportPack.body.includes(contact.SUPPORT_EMAIL));

  const whyPack = byId.get("live-why-waydidi-perks-b2b");
  assert.ok(whyPack);
  assert.ok(whyPack.body.includes(tiers.TIERS[3].name));
  assert.ok(whyPack.body.includes(`${loyalty.LOYALTY_EVERY}th completed ride`));
  assert.ok(whyPack.body.includes(fmt(referrals.FRIEND_DISCOUNT)));
  assert.ok(whyPack.body.includes(fmt(referrals.REFERRER_REWARD)));
  assert.ok(whyPack.body.includes("/partners"));
  assert.ok(whyPack.body.includes(contact.SUPPORT_EMAIL));
  assert.ok(whyPack.body.includes(contact.WHATSAPP));

  // Every pack must fit inside searchKnowledge's 1200-char body cap without silent truncation
  for (const fact of facts) {
    assert.ok(fact.body.length <= 1200, `${fact.id} body length ${fact.body.length} exceeds 1200`);
  }
});

test("searchLiveFacts supports English, unspaced Thai, and unspaced Chinese queries", () => {
  // English
  assert.equal(liveFacts.searchLiveFacts("currency exchange stop price")[0]?.id, "live-addons");
  assert.equal(liveFacts.searchLiveFacts("refund policy if flight delayed")[0]?.id, "live-refund-waiting");
  assert.equal(liveFacts.searchLiveFacts("alphard luggage capacity golf bags")[0]?.id, "live-fleet-luggage");
  assert.equal(liveFacts.searchLiveFacts("hourly overtime grace period")[0]?.id, "live-hourly-daytrip");
  assert.equal(liveFacts.searchLiveFacts("BKK airport meet and greet name sign")[0]?.id, "live-airport-meet-greet");
  assert.equal(liveFacts.searchLiveFacts("why waydidi instead of grab vat invoice")[0]?.id, "live-why-waydidi-perks-b2b");

  // Unspaced Thai
  assert.equal(liveFacts.searchLiveFacts("มีคาร์ซีทไหมราคาเท่าไหร่")[0]?.id, "live-addons");
  assert.equal(liveFacts.searchLiveFacts("ขอแวะแลกเงินได้ไหม")[0]?.id, "live-addons");
  assert.equal(liveFacts.searchLiveFacts("ยกเลิกจองได้ไหมคืนเงินยังไง")[0]?.id, "live-refund-waiting");
  assert.equal(liveFacts.searchLiveFacts("รับสนามบินสุวรรณภูมิเจอกันตรงไหน")[0]?.id, "live-airport-meet-greet");
  assert.equal(liveFacts.searchLiveFacts("เหมาชั่วโมงพร้อมคนขับ")[0]?.id, "live-hourly-daytrip");

  // Unspaced Chinese
  assert.equal(liveFacts.searchLiveFacts("儿童安全座椅多少钱")[0]?.id, "live-addons");
  assert.equal(liveFacts.searchLiveFacts("航班延误怎么办")[0]?.id, "live-refund-waiting");
  assert.equal(liveFacts.searchLiveFacts("机场举牌接机")[0]?.id, "live-airport-meet-greet");
  assert.equal(liveFacts.searchLiveFacts("保姆车行李")[0]?.id, "live-fleet-luggage");

  // Natural conversational English queries containing the letter "s" (regression for whitespace split regex)
  assert.equal(liveFacts.searchLiveFacts("how much is an esim")[0]?.id, "live-addons");
  assert.equal(liveFacts.searchLiveFacts("can i bring a stroller")[0]?.id, "live-fleet-luggage");
  assert.equal(liveFacts.searchLiveFacts("do you have a sedan")[0]?.id, "live-fleet-luggage");

  // Gibberish / empty -> zero false positives
  assert.deepEqual(liveFacts.searchLiveFacts("zzzz"), []);
  assert.deepEqual(liveFacts.searchLiveFacts("   "), []);
});

test("searchKnowledge merges live facts with D1 notes, keeps staff precedence, blocks drafts, and returns empty for gibberish", async () => {
  await knowledge.saveNote({ title: "Child seats", kind: "rule", body: "Staff custom note on child seats." });
  await knowledge.saveNote({ title: "Secret draft", kind: "rule", body: "Hidden baby seat draft.", active: false });

  const res = await knowledge.searchKnowledge("baby seat");
  assert.equal(res.notes[0].title, "Child seats");
  assert.ok(!res.notes.some((n) => n.title === "Secret draft"));
  const live = res.notes.find((n) => n.source === "live_policy");
  assert.ok(live);
  assert.equal(live.title, "Waydidi Add-ons & Travel Extras");

  // Thai query with no D1 match still returns live facts
  const thRes = await knowledge.searchKnowledge("ขอแวะแลกเงินได้ไหม");
  assert.equal(thRes.notes[0]?.title, "Waydidi Add-ons & Travel Extras");
  assert.equal(thRes.notes[0]?.source, "live_policy");

  // Staff note with identical title overrides/deduplicates the live fact
  await knowledge.saveNote({ title: "Waydidi Add-ons & Travel Extras", kind: "rule", body: "Staff override body." });
  const overrideRes = await knowledge.searchKnowledge("Waydidi Add-ons & Travel Extras");
  const matches = overrideRes.notes.filter((n) => n.title === "Waydidi Add-ons & Travel Extras");
  assert.equal(matches.length, 1);
  assert.equal(matches[0].body, "Staff override body.");

  // Gibberish returns empty
  assert.deepEqual(await knowledge.searchKnowledge("zzzz"), { notes: [], places: [] });
});

test("GET /api/admin/cee/knowledge returns liveFacts for authorized staff and rejects unauthorized requests", async () => {
  globalThis.__liveKnowledgeTest.user = null;
  const unauth = await adminKnowledgeRoute.GET(new Request("https://waydidi.com/api/admin/cee/knowledge"));
  assert.equal(unauth.status, 403);

  globalThis.__liveKnowledgeTest.user = { id: "anna", displayName: "Anna", role: "support" };
  const ok = await adminKnowledgeRoute.GET(new Request("https://waydidi.com/api/admin/cee/knowledge"));
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.ok(Array.isArray(body.liveFacts));
  assert.equal(body.liveFacts.length, 6);
  assert.deepEqual(Object.keys(body.liveFacts[0]).sort(), ["body", "city", "id", "kind", "title"]);
  assert.equal(body.liveFacts[0].id, "live-addons");
});

test("lib/cee/live-facts.ts contains zero 0x00 or 0x7F control bytes", async () => {
  const raw = await readFile(root + "/lib/cee/live-facts.ts");
  assert.equal(raw.includes(0x00), false, "live-facts.ts must not contain NULL byte 0x00");
  assert.equal(raw.includes(0x7f), false, "live-facts.ts must not contain DEL byte 0x7F");
});
