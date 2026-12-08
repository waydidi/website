import assert from "node:assert/strict";
import test, { after } from "node:test";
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

// Apply ALL Drizzle migrations sequentially (verifies 0151_affiliate_wave3_multipliers.sql applies cleanly).
for (const name of (await readdir(root + "/drizzle")).filter((n) => n.endsWith(".sql")).sort()) {
  const statements = migrationStatements(await readFile(root + "/drizzle/" + name, "utf8"));
  if (statements.length) await db.batch(statements.map((sql) => db.prepare(sql)));
}

globalThis.__aff3Env = {
  DB: db,
  RATE_LIMIT_SALT: "aff3-test-salt",
  PII_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  TRIP_LINK_SECRET: "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210",
  WAYDIDI_ADMIN_SESSION_SECRET: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  PAYSO_TEST_MODE: "1",
};
globalThis.__aff3Admin = {
  id: "owner-1",
  displayName: "Owner",
  email: "owner@waydidi.test",
  fullName: "Owner",
  role: "owner",
};
globalThis.__aff3SentEmails = [];

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  ssr: { noExternal: [/^vinext/] },
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "affiliates-wave3-test-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0aff3-env";
        if (id === "@/lib/admin" || id.endsWith("/lib/admin")) return "\0aff3-admin";
        if (id === "@/lib/email" || id.endsWith("/lib/email")) return "\0aff3-email";
        if (id === "@/lib/telegram/client" || id.endsWith("/lib/telegram/client")) return "\0aff3-telegram";
        if (id === "vinext/server/app-router-entry") return "\0aff3-app-entry";
        if (id === "vinext/server/image-optimization") return "\0aff3-img-opt";
        if (id === "@/lib/operations-automation" || id.endsWith("/lib/operations-automation")) return "\0aff3-ops";
        if (id === "@/lib/cee/bot" || id.endsWith("/lib/cee/bot")) return "\0aff3-cee-bot";
        if (id === "@/lib/cee/schedule" || id.endsWith("/lib/cee/schedule")) return "\0aff3-cee-sched";
      },
      load(id) {
        if (id === "\0aff3-env") {
          return `
            export const env = globalThis.__aff3Env;
            export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }
          `;
        }
        if (id === "\0aff3-admin") {
          return `
            export async function getWaydidiAdmin() { return globalThis.__aff3Admin; }
            export async function requireWaydidiAdmin() { return { user: globalThis.__aff3Admin, authorized: !!globalThis.__aff3Admin, configured: true }; }
          `;
        }
        if (id === "\0aff3-email") {
          return `
            export async function sendTripEmail(payload) {
              globalThis.__aff3SentEmails.push(payload);
              return { status: "sent" };
            }
            export async function prepareConfirmationEmail() { return null; }
            export async function sendPreparedEmail() { return { status: "sent" }; }
          `;
        }
        if (id === "\0aff3-telegram") {
          return `
            export function telegramConfigured() { return false; }
            export async function sendCard() { return { message_id: 1 }; }
            export async function editCard() { return true; }
            export async function sendPrivate() { return { message_id: 2 }; }
            export async function sendPreparedTelegram() { return { message_id: 3 }; }
            export function telegramChatId() { return "0"; }
            export class TelegramDeliveryError extends Error {}
          `;
        }
        if (id === "\0aff3-app-entry") {
          return `export default { async fetch() { return new Response("<!doctype html><html><body>ok</body></html>", { headers: { "content-type": "text/html; charset=utf-8" } }); } };`;
        }
        if (id === "\0aff3-img-opt") {
          return `export const DEFAULT_DEVICE_SIZES = []; export const DEFAULT_IMAGE_SIZES = []; export async function handleImageOptimization() { return new Response("img"); }`;
        }
        if (id === "\0aff3-ops") return `export async function runOperationsAutomation() {}`;
        if (id === "\0aff3-cee-bot") return `export async function runCee() {}`;
        if (id === "\0aff3-cee-sched") return `export const WAIT_MS = 5000;`;
      },
    },
  ],
  server: { middlewareMode: true, ws: false },
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__aff3Env;
  delete globalThis.__aff3Admin;
  delete globalThis.__aff3SentEmails;
});

const rules = await vite.ssrLoadModule("/lib/affiliate-rules.ts");
const affiliatesMod = await vite.ssrLoadModule("/lib/affiliates.ts");
const analyticsMod = await vite.ssrLoadModule("/lib/affiliate-analytics.ts");
const postbacksMod = await vite.ssrLoadModule("/lib/affiliate-postbacks.ts");
const embedPricesMod = await vite.ssrLoadModule("/lib/embed-quote-prices.ts");
const edgeCacheMod = await vite.ssrLoadModule("/lib/edge-cache.ts");
const partnerHubMod = await vite.ssrLoadModule("/lib/partner-hub.ts");
const partnerHubAuthMod = await vite.ssrLoadModule("/lib/partner-hub-auth.ts");
const journeyLegsMod = await vite.ssrLoadModule("/lib/journey-legs.ts");
const workerMod = await vite.ssrLoadModule("/worker/index.ts");

const affAnalyticsRoute = await vite.ssrLoadModule("/app/api/partner/[id]/[key]/analytics/route.ts");
const affStatementRoute = await vite.ssrLoadModule("/app/api/partner/[id]/[key]/statement/route.ts");
const hubAnalyticsRoute = await vite.ssrLoadModule("/app/api/partner-hub/analytics/route.ts");
const hubStatementRoute = await vite.ssrLoadModule("/app/api/partner-hub/statement/route.ts");
const activeAffiliateRoute = await vite.ssrLoadModule("/app/api/affiliates/active/route.ts");
const embedQuotePricesRoute = await vite.ssrLoadModule("/app/api/embed/quote-prices/route.ts");
const adminAffiliatesRoute = await vite.ssrLoadModule("/app/api/admin/affiliates/route.ts");
const adminHubCredsRoute = await vite.ssrLoadModule("/app/api/admin/partner-hub/credentials/route.ts");

async function seedBooking(
  ref,
  {
    status = "completed",
    total = 2000,
    pickupDate = rules.bangkokToday(),
    pickup = "Suvarnabhumi Airport (BKK), Bang Phli, Samut Prakan 10540, Thailand",
    dropoff = "Hilton Pattaya, Moo 9 Beach Road, Chon Buri, Thailand",
    customerName = "Secret Victim Name",
    customerEmail = "victim.secret@example.com",
    customerPhone = "+66899991111",
    createdAt = new Date().toISOString(),
  } = {},
) {
  await db
    .prepare(
      `INSERT INTO bookings (
        reference, customer_name, customer_email, customer_phone, pickup, dropoff,
        pickup_date, pickup_time, passengers, luggage, vehicle, payment_method, total,
        status, payment_status, access_token_hash, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, '10:00', 2, 2, 'economy_sedan', 'stripe', ?, ?, 'paid', 'tok-hash', ?, ?)`,
    )
    .bind(ref, customerName, customerEmail, customerPhone, pickup, dropoff, pickupDate, total, status, createdAt, createdAt)
    .run();
}

function sameOriginJson(url, body) {
  return new Request(url, {
    method: "POST",
    headers: {
      origin: "https://waydidi.com",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

test("Migration 0151 adds Wave 3 columns and tables cleanly", async () => {
  const affCols = (await db.prepare("PRAGMA table_info(affiliates)").all()).results.map((r) => r.name);
  assert.ok(affCols.includes("auto_apply_discount"));
  assert.ok(affCols.includes("postback_url"));
  assert.ok(affCols.includes("postback_secret_enc"));
  assert.ok(affCols.includes("postback_secret_last4"));

  const hubCols = (await db.prepare("PRAGMA table_info(partner_profiles)").all()).results.map((r) => r.name);
  assert.ok(hubCols.includes("auto_apply_discount"));

  const tables = (
    await db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()
  ).results.map((r) => r.name);
  assert.ok(tables.includes("affiliate_postback_deliveries"));
  assert.ok(tables.includes("partner_hub_clicks"));
  assert.ok(tables.includes("partner_hub_subid_clicks"));
});

test("P2.1: Pure analytics KPIs, CSV escaping (formula injection), and Partner Analytics APIs (affiliate + Partner Hub)", async () => {
  // Pure KPI math
  const zeroKpis = rules.computeAnalyticsKpis({
    clicks: 0,
    bookings: 0,
    completedBookings: 0,
    grossSalesThb: 0,
    commissionThb: 0,
  });
  assert.equal(zeroKpis.conversionRatePct, 0);
  assert.equal(zeroKpis.epcThb, 0);
  assert.equal(zeroKpis.aovThb, 0);

  const liveKpis = rules.computeAnalyticsKpis({
    clicks: 40,
    bookings: 4,
    completedBookings: 3,
    grossSalesThb: 10_000,
    commissionThb: 1_000,
  });
  assert.equal(liveKpis.conversionRatePct, 10);
  assert.equal(liveKpis.epcThb, 25);
  assert.equal(liveKpis.aovThb, 2500);

  assert.equal(rules.parseAnalyticsRange("7d"), "7d");
  assert.equal(rules.parseAnalyticsRange("90d"), "90d");
  assert.equal(rules.parseAnalyticsRange("all"), "all");
  assert.equal(rules.parseAnalyticsRange("invalid"), "30d");

  // Seed active affiliate
  const affId = "30000000-0000-4000-8000-000000000001";
  const now = new Date().toISOString();
  const today = rules.bangkokToday();
  const twoDaysAgo = rules.bangkokDaysAgo(2);
  await db
    .prepare(
      `INSERT INTO affiliates(id, slug, code, name, email, status, commission_percent, discount_percent, auto_apply_discount, created_at, updated_at)
       VALUES(?, 'wave3-creator', 'WAVE3C', 'Wave 3 Creator', 'creator3@example.com', 'active', 10, 5, 1, ?, ?)`,
    )
    .bind(affId, now, now)
    .run();

  // Clicks across days + SubIDs
  await db
    .prepare("INSERT INTO affiliate_clicks(affiliate_id, day, clicks) VALUES(?, ?, 12), (?, ?, 8)")
    .bind(affId, today, affId, twoDaysAgo)
    .run();
  await db
    .prepare("INSERT INTO affiliate_subid_clicks(affiliate_id, sub_id, day, clicks) VALUES(?, 'ig-bio', ?, 10), (?, 'yt-short', ?, 5)")
    .bind(affId, today, affId, twoDaysAgo)
    .run();

  await seedBooking("WD-W3-A1", { status: "completed", total: 2000, pickupDate: today });
  await seedBooking("WD-W3-A2", { status: "confirmed", total: 3000, pickupDate: twoDaysAgo });
  await seedBooking("WD-W3-A3", { status: "cancelled", total: 1500, pickupDate: today });

  const aff = await affiliatesMod.affiliateBySlug("wave3-creator", db);
  assert.ok(aff);
  await db.batch([
    await affiliatesMod.affiliateLinkStatement({ reference: "WD-W3-A1", affiliate: aff, via: "link", fare: 2000, discount: 0, subId: "ig-bio" }, db),
    await affiliatesMod.affiliateLinkStatement({ reference: "WD-W3-A2", affiliate: aff, via: "code", fare: 3000, discount: 150, subId: "ig-bio" }, db),
    await affiliatesMod.affiliateLinkStatement({ reference: "WD-W3-A3", affiliate: aff, via: "link", fare: 1500, discount: 0, subId: "yt-short" }, db),
  ]);

  const key = (await affiliatesMod.dashboardPath(aff)).split("/").pop();

  // Wrong key rejected
  const badKeyRes = await affAnalyticsRoute.GET(
    new Request(`https://waydidi.com/api/partner/${aff.id}/badkey/analytics?range=7d`),
    { params: Promise.resolve({ id: aff.id, key: "badkey" }) },
  );
  assert.equal(badKeyRes.status, 404);

  // Valid affiliate analytics (7d continuous series)
  const affRes = await affAnalyticsRoute.GET(
    new Request(`https://waydidi.com/api/partner/${aff.id}/${key}/analytics?range=7d`),
    { params: Promise.resolve({ id: aff.id, key }) },
  );
  assert.equal(affRes.status, 200);
  assert.match(affRes.headers.get("cache-control") ?? "", /no-store/);
  const affBody = await affRes.json();
  assert.equal(affBody.ok, true);
  assert.equal(affBody.range, "7d");
  assert.equal(affBody.series.length, 7, "7d range returns continuous 7-day series");
  assert.equal(affBody.kpis.clicks, 20);
  assert.equal(affBody.kpis.bookings, 2, "cancelled bookings excluded from active KPI bookings");
  assert.equal(affBody.kpis.completedBookings, 1);
  assert.equal(affBody.kpis.conversionRatePct, 10);
  assert.ok(affBody.kpis.commissionThb > 0);
  assert.ok(affBody.kpis.epcThb > 0);
  assert.ok(affBody.subIds.some((s) => s.subId === "ig-bio" && s.clicks === 10 && s.bookings === 2));
  assert.doesNotMatch(JSON.stringify(affBody), /Secret Victim Name|victim\.secret@example\.com|\+66899991111/);

  // Partner Hub analytics + click tracking
  const hubId = "30000000-0000-4000-8000-000000000002";
  await db
    .prepare(
      `INSERT INTO partner_profiles (
        id, customer_id, email, business_name, contact_name, category, address, phone,
        status, commission_percent, discount_percent, auto_apply_discount, referral_code, created_at, updated_at
      ) VALUES (?, NULL, 'hub3@hotel.test', 'Andaman Wave3 Hotel', 'Nok', 'hotel', 'Phuket', '+66810002222', 'approved', 12, 5, 0, 'WD-HUBW3', ?, ?)`,
    )
    .bind(hubId, now, now)
    .run();

  await analyticsMod.countPartnerHubClick(hubId, "lobby-qr", db);
  await analyticsMod.countPartnerHubClick(hubId, "lobby-qr", db);
  await analyticsMod.countPartnerHubClick(hubId, null, db);

  await seedBooking("WD-W3-H1", { status: "completed", total: 2500, pickupDate: today });
  const hubAttr = await partnerHubMod.approvedPartnerByRef("wd-hubw3");
  assert.ok(hubAttr);
  await db.batch([
    await partnerHubMod.partnerBookingStatement({
      reference: "WD-W3-H1",
      partner: hubAttr,
      via: "portal",
      netVehicleFareThb: 2500,
      subId: "lobby-qr",
    }),
  ]);

  // Unauthenticated Partner Hub analytics returns 401
  const unauthHub = await hubAnalyticsRoute.GET(new Request("https://waydidi.com/api/partner-hub/analytics?range=30d"));
  assert.equal(unauthHub.status, 401);

  // Authenticated Partner Hub analytics
  const session = await partnerHubAuthMod.createPartnerSession(hubId, "wave3-test");
  const hubRes = await hubAnalyticsRoute.GET(
    new Request("https://waydidi.com/api/partner-hub/analytics?range=30d", {
      headers: { cookie: `waydidi_partner_session=${session.token}` },
    }),
  );
  assert.equal(hubRes.status, 200);
  const hubBody = await hubRes.json();
  assert.equal(hubBody.ok, true);
  assert.equal(hubBody.range, "30d");
  assert.equal(hubBody.series.length, 30);
  assert.equal(hubBody.kpis.clicks, 3);
  assert.equal(hubBody.kpis.bookings, 1);
  assert.equal(hubBody.kpis.commissionThb, 300);
  assert.ok(hubBody.subIds.some((s) => s.subId === "lobby-qr" && s.clicks === 2 && s.bookings === 1));
  assert.doesNotMatch(JSON.stringify(hubBody), /Secret Victim Name|victim\.secret@example\.com|\+66899991111/);
});

test("P2.1: Zero-PII CSV Statements with UTF-8 BOM and formula-injection neutralization", async () => {
  // Pure CSV formula-injection neutralization
  assert.equal(rules.csvEscapeCell("=SUM(A1:A5)"), "'=SUM(A1:A5)");
  assert.equal(rules.csvEscapeCell("+cmd|' /C calc'!A0"), "'+cmd|' /C calc'!A0");
  assert.equal(rules.csvEscapeCell('=HYPERLINK("http://evil","x")'), `"'=HYPERLINK(""http://evil"",""x"")"`);
  assert.equal(rules.csvEscapeCell("+1234"), "'+1234");
  assert.equal(rules.csvEscapeCell("-1+1"), "'-1+1");
  assert.equal(rules.csvEscapeCell("@evil"), "'@evil");
  assert.equal(rules.csvEscapeCell("  =HYPERLINK()"), "'  =HYPERLINK()");
  assert.equal(rules.csvEscapeCell("\t+2"), "'\t+2");
  assert.equal(rules.parseStatementMonth("2026-06"), "2026-06");
  assert.equal(rules.parseStatementMonth("2026-13"), null);
  assert.equal(rules.parseStatementMonth("not-a-month"), null);

  // Seed a booking with formula-like pickup text & sensitive customer PII
  const month = rules.bangkokToday().slice(0, 7);
  const pickupDate = rules.bangkokToday();
  const affId = "30000000-0000-4000-8000-000000000001";
  const aff = await affiliatesMod.affiliateBySlug("wave3-creator", db);
  await seedBooking("WD-W3-CSV1", {
    status: "completed",
    total: 2200,
    pickupDate,
    pickup: '=HYPERLINK("http://evil.test","Click")',
    dropoff: "+Pattaya, Beach Road",
    customerName: "Confidential VIP Guest",
    customerEmail: "vip.private@example.com",
    customerPhone: "+66887776666",
  });
  await db.batch([
    await affiliatesMod.affiliateLinkStatement(
      { reference: "WD-W3-CSV1", affiliate: aff, via: "link", fare: 2200, discount: 0, subId: "csv-sub" },
      db,
    ),
  ]);

  const key = (await affiliatesMod.dashboardPath(aff)).split("/").pop();

  // Invalid month -> 400
  const badMonth = await affStatementRoute.GET(
    new Request(`https://waydidi.com/api/partner/${affId}/${key}/statement?month=2026-13`),
    { params: Promise.resolve({ id: affId, key }) },
  );
  assert.equal(badMonth.status, 400);

  // Valid Affiliate CSV Statement
  const csvRes = await affStatementRoute.GET(
    new Request(`https://waydidi.com/api/partner/${affId}/${key}/statement?month=${month}`),
    { params: Promise.resolve({ id: affId, key }) },
  );
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.headers.get("content-type") ?? "", /text\/csv/i);
  assert.match(csvRes.headers.get("content-disposition") ?? "", new RegExp(`waydidi-statement-${month}\\.csv`));
  assert.match(csvRes.headers.get("cache-control") ?? "", /no-store/);
  const csvBytes = new Uint8Array(await csvRes.arrayBuffer());
  assert.deepEqual(Array.from(csvBytes.slice(0, 3)), [0xef, 0xbb, 0xbf], "CSV wire bytes start with UTF-8 BOM for Excel");
  const csvText = new TextDecoder("utf-8", { ignoreBOM: true }).decode(csvBytes);
  assert.equal(csvText.charCodeAt(0), 0xfeff, "CSV starts with UTF-8 BOM for Excel");
  const lines = csvText.slice(1).trim().split("\r\n");
  assert.equal(
    lines[0],
    "Pickup Date,Route,Channel,SubID,Status,Net Fare (THB),Commission Rate (%),Commission (THB),Payout Status",
  );
  assert.ok(lines.some((l) => l.includes("'=HYPERLINK")), "Formula payload is neutralized with leading quote");
  assert.doesNotMatch(csvText, /Confidential VIP Guest|vip\.private@example\.com|\+66887776666|Secret Victim Name/);

  // Partner Hub CSV Statement
  const hubId = "30000000-0000-4000-8000-000000000002";
  const session = await partnerHubAuthMod.createPartnerSession(hubId, "wave3-csv");
  const hubCsvBad = await hubStatementRoute.GET(
    new Request("https://waydidi.com/api/partner-hub/statement?month=bad", {
      headers: { cookie: `waydidi_partner_session=${session.token}` },
    }),
  );
  assert.equal(hubCsvBad.status, 400);

  const hubCsvRes = await hubStatementRoute.GET(
    new Request(`https://waydidi.com/api/partner-hub/statement?month=${month}`, {
      headers: { cookie: `waydidi_partner_session=${session.token}` },
    }),
  );
  assert.equal(hubCsvRes.status, 200);
  const hubCsvBytes = new Uint8Array(await hubCsvRes.arrayBuffer());
  assert.deepEqual(Array.from(hubCsvBytes.slice(0, 3)), [0xef, 0xbb, 0xbf]);
  const hubCsv = new TextDecoder("utf-8", { ignoreBOM: true }).decode(hubCsvBytes);
  assert.equal(hubCsv.charCodeAt(0), 0xfeff);
  assert.match(hubCsv, /Pickup Date,Route,Channel,SubID,Status,Net Fare \(THB\),Commission Rate \(%\),Commission \(THB\),Payout Status/);
  assert.doesNotMatch(hubCsv, /Secret Victim Name|victim\.secret@example\.com|\+66899991111/);
});

test("P2.2: Active Partner Banner API (/api/affiliates/active) returns zero-PII public branding only", async () => {
  // Active creator affiliate with autoApplyDiscount = true
  const affRes = await activeAffiliateRoute.GET(
    new Request("https://waydidi.com/api/affiliates/active", {
      headers: { cookie: "wd_ref=wave3-creator" },
    }),
  );
  assert.equal(affRes.status, 200);
  assert.match(affRes.headers.get("cache-control") ?? "", /no-store/);
  const affJson = await affRes.json();
  assert.equal(affJson.active, true);
  assert.deepEqual(affJson.partner, {
    kind: "affiliate",
    slug: "wave3-creator",
    name: "Wave 3 Creator",
    code: "WAVE3C",
    discountPercent: 5,
    autoApplyDiscount: true,
  });
  assert.equal("email" in affJson.partner, false);
  assert.equal("phone" in affJson.partner, false);
  assert.equal("id" in affJson.partner, false);
  assert.equal("commissionPercent" in affJson.partner, false);
  assert.equal("postbackUrl" in affJson.partner, false);

  // Approved Partner Hub via ?ref= query fallback
  const hubRes = await activeAffiliateRoute.GET(
    new Request("https://waydidi.com/api/affiliates/active?ref=wd-hubw3"),
  );
  assert.equal(hubRes.status, 200);
  const hubJson = await hubRes.json();
  assert.equal(hubJson.active, true);
  assert.equal(hubJson.partner.kind, "partner_hub");
  assert.equal(hubJson.partner.name, "Andaman Wave3 Hotel");
  assert.equal(hubJson.partner.code, "WD-HUBW3");
  assert.equal(hubJson.partner.autoApplyDiscount, false);
  assert.equal("email" in hubJson.partner, false);

  // Paused or unknown partner returns inactive
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO affiliates(id, slug, code, name, email, status, commission_percent, discount_percent, created_at, updated_at)
       VALUES('30000000-0000-4000-8000-000000000099', 'paused-aff', 'PAUSED1', 'Paused', 'p@x.test', 'paused', 10, 5, ?, ?)`,
    )
    .bind(now, now)
    .run();
  const pausedRes = await activeAffiliateRoute.GET(
    new Request("https://waydidi.com/api/affiliates/active", { headers: { cookie: "wd_ref=paused-aff" } }),
  );
  assert.deepEqual(await pausedRes.json(), { active: false, partner: null });

  const emptyRes = await activeAffiliateRoute.GET(new Request("https://waydidi.com/api/affiliates/active"));
  assert.deepEqual(await emptyRes.json(), { active: false, partner: null });
});

test("P2.2: Live Embed Quote Pricing (/api/embed/quote-prices) returns live D1 fares with clean static fallback", async () => {
  // Before any pricing areas exist in D1 -> falls back cleanly to static estimates
  const estRes = await embedQuotePricesRoute.GET(new Request("https://waydidi.com/api/embed/quote-prices?origin=bkk"));
  assert.equal(estRes.status, 200);
  assert.match(estRes.headers.get("cache-control") ?? "", /s-maxage=300/);
  const estBody = await estRes.json();
  assert.equal(estBody.ok, true);
  assert.equal(estBody.originId, "bkk");
  assert.equal(estBody.liveCount, 0);
  assert.ok(estBody.routes.length >= 2);
  assert.ok(estBody.routes.every((r) => r.source === "estimate" && r.sedanThb > 0));

  // With injected live D1 pricing resolver -> upgrades matched routes to source: "live"
  const livePayload = await embedPricesMod.resolveEmbedQuotePrices("bkk", {
    matchArea: async (dest) => (dest.lat > 13.5 ? { id: "area-bkk-city" } : null),
    pricesFor: async () => ({
      economy_sedan: { total: 1150 },
      comfort_suv: { total: 1450 },
      premium_minivan: { total: 1950 },
    }),
  });
  assert.equal(livePayload.liveCount, 1);
  const liveRoute = livePayload.routes.find((r) => r.source === "live");
  assert.ok(liveRoute);
  assert.equal(liveRoute.sedanThb, 1150);
  assert.equal(liveRoute.suvThb, 1450);
  assert.equal(liveRoute.vanThb, 1950);
  assert.ok(livePayload.routes.some((r) => r.source === "estimate"), "unmatched routes fall back cleanly to estimate");
});

test("P2.2: Edge cache bypass and Worker /go/<slug> & /p/<slug> short links + Partner Hub click tracking", async () => {
  assert.equal(edgeCacheMod.edgeTtl(new URL("https://waydidi.com/go/wave3-creator")), 0);
  assert.equal(edgeCacheMod.edgeTtl(new URL("https://waydidi.com/p/WD-HUBW3")), 0);
  assert.equal(edgeCacheMod.edgeTtl(new URL("https://waydidi.com/api/affiliates/active")), 0);
  assert.equal(edgeCacheMod.edgeTtl(new URL("https://waydidi.com/api/embed/quote-prices?origin=bkk")), 300);

  const waitPromises = [];
  const ctx = { waitUntil: (p) => waitPromises.push(Promise.resolve(p)) };

  // /go/<slug> 302 redirect preserving allowlisted attribution/handoff params & dropping unknown params
  const goRes = await workerMod.default.fetch(
    new Request(
      "https://waydidi.com/go/wave3-creator?subid=IG_Bio&utm_source=instagram&pickup=BKK&evil=dropme",
    ),
    globalThis.__aff3Env,
    ctx,
  );
  assert.equal(goRes.status, 302);
  assert.match(goRes.headers.get("cache-control") ?? "", /no-store/);
  const loc = new URL(goRes.headers.get("location"));
  assert.equal(loc.pathname, "/");
  assert.equal(loc.searchParams.get("ref"), "wave3-creator");
  assert.equal(loc.searchParams.get("subid"), "IG_Bio");
  assert.equal(loc.searchParams.get("utm_source"), "instagram");
  assert.equal(loc.searchParams.get("pickup"), "BKK");
  assert.equal(loc.searchParams.get("evil"), null);

  // /p/<slug> 302 redirect
  const pRes = await workerMod.default.fetch(
    new Request("https://waydidi.com/p/WD-HUBW3?sub_id=desk_card&rebook=1"),
    globalThis.__aff3Env,
    ctx,
  );
  assert.equal(pRes.status, 302);
  const pLoc = new URL(pRes.headers.get("location"));
  assert.equal(pLoc.searchParams.get("ref"), "wd-hubw3");
  assert.equal(pLoc.searchParams.get("sub_id"), "desk_card");
  assert.equal(pLoc.searchParams.get("rebook"), "1");

  // Landing on /?ref=WD-HUBW3&subid=worker_qr sets wd_ref + wd_ref_sub cookies and counts Partner Hub click asynchronously
  const beforeRow = await db
    .prepare("SELECT SUM(clicks) AS total FROM partner_hub_clicks WHERE partner_id = '30000000-0000-4000-8000-000000000002'")
    .first();
  const landRes = await workerMod.default.fetch(
    new Request("https://waydidi.com/?ref=WD-HUBW3&subid=worker_qr", {
      headers: { "user-agent": "Mozilla/5.0 Chrome/125.0" },
    }),
    globalThis.__aff3Env,
    ctx,
  );
  assert.equal(landRes.status, 200);
  const setCookies = landRes.headers.getSetCookie?.() ?? [landRes.headers.get("set-cookie") ?? ""];
  assert.ok(setCookies.some((c) => c.includes("wd_ref=wd-hubw3")));
  assert.ok(setCookies.some((c) => c.includes("wd_ref_sub=worker_qr")));
  await Promise.all(waitPromises);

  const afterRow = await db
    .prepare("SELECT SUM(clicks) AS total FROM partner_hub_clicks WHERE partner_id = '30000000-0000-4000-8000-000000000002'")
    .first();
  assert.equal(Number(afterRow.total), Number(beforeRow.total ?? 0) + 1);
});

test("P2.4: S2S Postbacks — SSRF guard, HMAC-SHA256 signing, 3xx rejection, admin API, and booking lifecycle hooks", async () => {
  // SSRF validator blocks insecure/private/local/metadata/credentialed/non-443 URLs
  for (const bad of [
    "http://hooks.partner.com/waydidi",
    "https://localhost/cb",
    "https://127.0.0.1/cb",
    "https://169.254.169.254/latest/meta-data",
    "https://10.0.0.1/cb",
    "https://172.16.0.1/cb",
    "https://192.168.1.10/cb",
    "https://100.64.0.1/cb",
    "https://[::1]/cb",
    "https://internal.local/cb",
    "https://metadata.google.internal/cb",
    "https://user:pass@hooks.partner.com/cb",
    "https://hooks.partner.com:8443/cb",
    "javascript:alert(1)",
  ]) {
    assert.equal(rules.validatePostbackUrl(bad).ok, false, `must reject SSRF URL: ${bad}`);
  }
  assert.equal(rules.validatePostbackUrl("https://hooks.partner.com/waydidi").ok, true);
  assert.equal(rules.validatePostbackUrl("https://hooks.partner.com:443/waydidi").ok, true);

  // Admin POST rejects SSRF URL
  const ssrfRes = await adminAffiliatesRoute.POST(
    sameOriginJson("https://waydidi.com/api/admin/affiliates", {
      name: "Bad Hook",
      slug: "bad-hook",
      code: "BADHK",
      commissionPercent: 10,
      discountPercent: 5,
      postbackUrl: "https://169.254.169.254/latest",
    }),
  );
  assert.equal(ssrfRes.status, 400);

  // Admin POST creates partner with encrypted postback secret + autoApplyDiscount
  const secretValue = "whsec_partner_wave3_secret_9876";
  const createRes = await adminAffiliatesRoute.POST(
    sameOriginJson("https://waydidi.com/api/admin/affiliates", {
      name: "Postback Partner",
      slug: "pb-partner",
      code: "PBPART",
      email: "pb@partner.test",
      commissionPercent: 10,
      discountPercent: 5,
      autoApplyDiscount: true,
      postbackUrl: "https://hooks.partner.com/waydidi",
      postbackSecret: secretValue,
    }),
  );
  assert.equal(createRes.status, 200);
  const created = await createRes.json();
  const pbId = created.id;

  // Secret is encrypted at rest in D1 (never plaintext)
  const rawDbRow = await db
    .prepare("SELECT postback_secret_enc, postback_secret_last4, auto_apply_discount FROM affiliates WHERE id = ?")
    .bind(pbId)
    .first();
  assert.ok(rawDbRow.postback_secret_enc);
  assert.notEqual(rawDbRow.postback_secret_enc, secretValue);
  assert.equal(rawDbRow.postback_secret_last4, "9876");
  assert.equal(rawDbRow.auto_apply_discount, 1);

  // Admin GET exposes safe metadata only and NEVER leaks ciphertext or plaintext secret
  const listRes = await adminAffiliatesRoute.GET(new Request("https://waydidi.com/api/admin/affiliates"));
  assert.equal(listRes.status, 200);
  const listJson = await listRes.json();
  const listed = listJson.affiliates.find((a) => a.id === pbId);
  assert.ok(listed);
  assert.equal(listed.autoApplyDiscount, true);
  assert.equal(listed.postbackUrl, "https://hooks.partner.com/waydidi");
  assert.equal(listed.hasPostbackSecret, true);
  assert.equal(listed.postbackSecretLast4, "9876");
  assert.equal("postback_secret_enc" in listed, false);
  assert.doesNotMatch(JSON.stringify(listJson), new RegExp(secretValue));

  // Intercept globalThis.fetch to test admin action: "test-postback", HMAC-SHA256 signature, redirect: "manual", and 3xx rejection
  const calls = [];
  const origFetch = globalThis.fetch;
  let mockStatus = 200;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response("ok", { status: mockStatus });
  };
  try {
    // 1) Successful signed test-postback via Admin API
    const testRes = await adminAffiliatesRoute.POST(
      sameOriginJson("https://waydidi.com/api/admin/affiliates", {
        action: "test-postback",
        id: pbId,
      }),
    );
    assert.equal(testRes.status, 200);
    const testJson = await testRes.json();
    assert.equal(testJson.ok, true);
    assert.equal(testJson.statusCode, 200);

    assert.equal(calls.length, 1);
    const firstCall = calls[0];
    assert.equal(firstCall.url, "https://hooks.partner.com/waydidi");
    assert.equal(firstCall.init.method, "POST");
    assert.equal(firstCall.init.redirect, "manual", "Cloudflare workerd-safe redirect: manual");
    assert.equal(firstCall.init.headers["X-Waydidi-Event"], "postback_test");
    const sigHeader = firstCall.init.headers["X-Waydidi-Signature"];
    const m = /^t=(\d+),v1=([a-f0-9]{64})$/.exec(sigHeader);
    assert.ok(m, `Expected t=<ts>,v1=<hex> signature header, got: ${sigHeader}`);
    const expectedSig = await postbacksMod.signPostbackBody(secretValue, Number(m[1]), firstCall.init.body);
    assert.equal(sigHeader, expectedSig, "HMAC-SHA256 signature verifies with partner secret");
    assert.doesNotMatch(firstCall.init.body, /customer_name|customer_email|customer_phone/);

    // 2) 302 redirect response is explicitly rejected (SSRF redirect protection)
    mockStatus = 302;
    const redirRes = await adminAffiliatesRoute.POST(
      sameOriginJson("https://waydidi.com/api/admin/affiliates", {
        action: "test-postback",
        id: pbId,
      }),
    );
    assert.equal(redirRes.status, 200);
    const redirJson = await redirRes.json();
    assert.equal(redirJson.ok, false);
    assert.equal(redirJson.statusCode, 302);
    assert.match(redirJson.error ?? "", /Redirect rejected/i);

    // 3) Booking lifecycle hooks: booking_created -> booking_completed -> booking_cancelled
    mockStatus = 200;
    await seedBooking("WD-W3-PB1", { status: "confirmed", total: 3000 });
    await affiliatesMod.attributeExternalBooking({
      reference: "WD-W3-PB1",
      refSlug: "pb-partner",
      fareThb: 3000,
      pickup: "Suvarnabhumi Airport (BKK)",
      dropoff: "Pattaya Beach",
      pickupDate: rules.bangkokToday(),
      customerEmail: "buyer@example.com",
      customerPhone: "+66855554444",
      via: "link",
      subId: "pb-sub",
    }, db);
    assert.ok(calls.some((c) => c.init.headers["X-Waydidi-Event"] === "booking_created"));

    await db.prepare("UPDATE bookings SET status = 'completed' WHERE reference = 'WD-W3-PB1'").run();
    await postbacksMod.notifyAffiliatePostbackForBooking("WD-W3-PB1", "booking_completed", { database: db });
    assert.ok(calls.some((c) => c.init.headers["X-Waydidi-Event"] === "booking_completed"));

    await db.prepare("UPDATE bookings SET status = 'cancelled' WHERE reference = 'WD-W3-PB1'").run();
    await affiliatesMod.syncAffiliateCommissionOnBookingChange("WD-W3-PB1", db);
    assert.ok(calls.some((c) => c.init.headers["X-Waydidi-Event"] === "booking_cancelled"));

    // Verify zero PII across ALL fired postback bodies
    for (const c of calls) {
      assert.doesNotMatch(c.init.body, /Secret Victim Name|victim\.secret@example\.com|\+66899991111|buyer@example\.com/);
    }
  } finally {
    globalThis.fetch = origFetch;
  }

  // Admin GET ?deliveries=<id> returns persisted delivery audit log in exact camelCase Admin UI DTO shape
  const delivRes = await adminAffiliatesRoute.GET(
    new Request(`https://waydidi.com/api/admin/affiliates?deliveries=${pbId}`),
  );
  assert.equal(delivRes.status, 200);
  const delivJson = await delivRes.json();
  assert.ok(delivJson.deliveries.length >= 5);
  assert.ok(
    delivJson.deliveries.some(
      (d) =>
        d.event === "booking_created" &&
        d.bookingReference === "WD-W3-PB1" &&
        d.statusCode === 200 &&
        d.ok === true &&
        typeof d.durationMs === "number" &&
        typeof d.createdAt === "string",
    ),
  );
  assert.ok(delivJson.deliveries.some((d) => d.event === "booking_completed" && d.ok === true));
  assert.ok(delivJson.deliveries.some((d) => d.event === "booking_cancelled" && d.ok === true));
  assert.ok(delivJson.deliveries.some((d) => d.statusCode === 302 && d.ok === false));
  const sampleDelivery = delivJson.deliveries[0];
  assert.deepEqual(
    Object.keys(sampleDelivery).sort(),
    ["bookingReference", "createdAt", "durationMs", "error", "event", "id", "ok", "statusCode", "url"],
    "delivery DTO exposes exact camelCase keys with no raw snake_case columns",
  );

  // Clear postback secret via Admin Edit
  const clearRes = await adminAffiliatesRoute.POST(
    sameOriginJson("https://waydidi.com/api/admin/affiliates", {
      id: pbId,
      name: "Postback Partner",
      slug: "pb-partner",
      code: "PBPART",
      email: "pb@partner.test",
      commissionPercent: 10,
      discountPercent: 5,
      clearPostbackSecret: true,
    }),
  );
  assert.equal(clearRes.status, 200);
  const clearedRow = await db.prepare("SELECT postback_secret_enc FROM affiliates WHERE id = ?").bind(pbId).first();
  assert.equal(clearedRow.postback_secret_enc, null);

  // Ensure journey-legs module loads cleanly with the postback hook wired
  assert.equal(typeof journeyLegsMod.completeJourney, "function");
});

test("P2.5: Auto-Apply Link Discount rules, anti-stacking, and Partner Hub admin toggle", async () => {
  // Pure auto-apply rule: strict anti-stacking
  assert.equal(
    rules.shouldAutoApplyLinkDiscount({ hasExplicitPromoCode: false, autoApplyDiscount: 1, discountPercent: 5 }),
    true,
  );
  assert.equal(
    rules.shouldAutoApplyLinkDiscount({ hasExplicitPromoCode: true, autoApplyDiscount: 1, discountPercent: 5 }),
    false,
    "explicit promo code must prevent passive auto-apply stacking",
  );
  assert.equal(
    rules.shouldAutoApplyLinkDiscount({ hasExplicitPromoCode: false, autoApplyDiscount: 0, discountPercent: 5 }),
    false,
  );
  assert.equal(
    rules.shouldAutoApplyLinkDiscount({ hasExplicitPromoCode: false, autoApplyDiscount: true, discountPercent: 0 }),
    false,
  );

  // Admin toggles autoApplyDiscount on Partner Hub profile via /api/admin/partner-hub/credentials
  const hubId = "30000000-0000-4000-8000-000000000002";
  const toggleRes = await adminHubCredsRoute.POST(
    sameOriginJson("https://waydidi.com/api/admin/partner-hub/credentials", {
      partnerId: hubId,
      autoApplyDiscount: true,
    }),
  );
  assert.equal(toggleRes.status, 200);
  const toggleJson = await toggleRes.json();
  assert.equal(toggleJson.ok, true);
  assert.equal(toggleJson.autoApplyDiscount, true);

  // Admin GET reflects autoApplyDiscount = true
  const credsGetRes = await adminHubCredsRoute.GET();
  assert.equal(credsGetRes.status, 200);
  const credsJson = await credsGetRes.json();
  const hubSummary = credsJson.partners.find((p) => p.id === hubId);
  assert.ok(hubSummary);
  assert.equal(hubSummary.autoApplyDiscount, true);

  // approvedPartnerByRef and /api/affiliates/active immediately reflect autoApplyDiscount = true
  const hubAttr = await partnerHubMod.approvedPartnerByRef("wd-hubw3");
  assert.equal(hubAttr?.autoApplyDiscount, true);
  const activeHubRes = await activeAffiliateRoute.GET(
    new Request("https://waydidi.com/api/affiliates/active", { headers: { cookie: "wd_ref=wd-hubw3" } }),
  );
  assert.equal((await activeHubRes.json()).partner.autoApplyDiscount, true);

  // Audit log captured the autoApplyDiscount change
  const auditRow = await db
    .prepare("SELECT changes_json FROM partner_profile_audit WHERE partner_id = ? ORDER BY created_at DESC LIMIT 1")
    .bind(hubId)
    .first();
  assert.ok(auditRow);
  const changes = JSON.parse(auditRow.changes_json);
  assert.deepEqual(changes.autoApplyDiscount, { before: false, after: true });

  // Verify checkout route wires shouldAutoApplyLinkDiscount after self-referral checks & fires booking_created postback
  const checkoutSrc = await readFile(root + "/app/api/checkout/route.ts", "utf8");
  const selfRefIdx = checkoutSrc.indexOf("isSelfReferral(");
  const partnerSelfRefIdx = checkoutSrc.indexOf("isPartnerSelfReferral(");
  const autoApplyIdx = checkoutSrc.indexOf("shouldAutoApplyLinkDiscount(");
  assert.ok(selfRefIdx > 0 && partnerSelfRefIdx > 0 && autoApplyIdx > partnerSelfRefIdx, "auto-apply must run after self-referral checks");
  assert.match(checkoutSrc, /const hasExplicitPromoCode = Boolean\(input\.promoCode\?\.trim\(\)\)/);
  assert.match(checkoutSrc, /notifyAffiliatePostbackForBooking\(reference, "booking_created"\)/);
});
