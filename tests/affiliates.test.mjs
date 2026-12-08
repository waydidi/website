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

// Apply every Drizzle migration sequentially (verifies 0149_affiliate_wave1_hardening.sql applies cleanly).
for (const name of (await readdir(root + "/drizzle")).filter((n) => n.endsWith(".sql")).sort()) {
  const statements = migrationStatements(await readFile(root + "/drizzle/" + name, "utf8"));
  if (statements.length) await db.batch(statements.map((sql) => db.prepare(sql)));
}

globalThis.__affTestEnv = {
  DB: db,
  RATE_LIMIT_SALT: "aff-test-salt",
  TRIP_LINK_SECRET: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  WAYDIDI_ADMIN_SESSION_SECRET: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
};
globalThis.__affTestAdmin = {
  id: "owner-1",
  displayName: "Owner",
  email: "owner@waydidi.test",
  fullName: "Owner",
  role: "owner",
};
globalThis.__affTestCustomer = null;
globalThis.__affSentEmails = [];

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "affiliates-test-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0aff-env";
        if (id === "@/lib/admin" || id.endsWith("/lib/admin")) return "\0aff-admin";
        if (id === "@/lib/email" || id.endsWith("/lib/email")) return "\0aff-email";
        if (id === "@/lib/telegram/client" || id.endsWith("/lib/telegram/client")) return "\0aff-telegram";
        if (id === "@/lib/customer-auth" || id.endsWith("/lib/customer-auth")) return "\0aff-customer-auth";
      },
      load(id) {
        if (id === "\0aff-env") return "export const env = globalThis.__affTestEnv;";
        if (id === "\0aff-admin") {
          return `
            export async function getWaydidiAdmin() { return globalThis.__affTestAdmin; }
            export async function requireWaydidiAdmin() { return { user: globalThis.__affTestAdmin, authorized: !!globalThis.__affTestAdmin, configured: true }; }
          `;
        }
        if (id === "\0aff-email") {
          return `
            export async function sendTripEmail(payload) {
              globalThis.__affSentEmails.push(payload);
              return { status: "sent" };
            }
          `;
        }
        if (id === "\0aff-telegram") {
          return `
            export function telegramConfigured() { return false; }
            export async function sendCard() { return true; }
          `;
        }
        if (id === "\0aff-customer-auth") {
          return `
            export async function currentCustomer() { return globalThis.__affTestCustomer; }
            export async function customerFromRequest() { return globalThis.__affTestCustomer ? { customer: globalThis.__affTestCustomer } : null; }
            export async function overRateLimit() { return false; }
          `;
        }
      },
    },
  ],
  server: { middlewareMode: true, ws: false },
});

after(async () => {
  await vite.close();
  await mf.dispose();
});

const rules = await vite.ssrLoadModule("/lib/affiliate-rules.ts");
const affiliatesMod = await vite.ssrLoadModule("/lib/affiliates.ts");
const partnerHubMod = await vite.ssrLoadModule("/lib/partner-hub.ts");
const edgeCacheMod = await vite.ssrLoadModule("/lib/edge-cache.ts");
const widgetConfigMod = await vite.ssrLoadModule("/components/ecosystem/widget-config.ts");
const vehiclesMod = await vite.ssrLoadModule("/lib/vehicles.ts");
const adminAffiliatesRoute = await vite.ssrLoadModule("/app/api/admin/affiliates/route.ts");
const devApplyRoute = await vite.ssrLoadModule("/app/api/developers/apply/route.ts");
const partnersApplyRoute = await vite.ssrLoadModule("/app/api/partners/apply/route.ts");
const promoCheckRoute = await vite.ssrLoadModule("/app/api/promo/check/route.ts");

async function seedBooking(ref, { status = "completed", total = 2000, pickupDate = "2026-06-15", customerEmail = "guest@example.com" } = {}) {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO bookings (
        reference, customer_name, customer_email, customer_phone, pickup, dropoff,
        pickup_date, pickup_time, passengers, luggage, vehicle, payment_method, total,
        status, payment_status, access_token_hash, created_at, updated_at
      ) VALUES (?, 'Guest Test', ?, '+66899990000', 'BKK Airport', 'Pattaya', ?, '10:00', 2, 2, 'Economy Sedan', 'stripe', ?, ?, 'paid', 'test-token-hash', ?, ?)`,
    )
    .bind(ref, customerEmail, pickupDate, total, status, now, now)
    .run();
}

test("buildCandidateSlugAndCode and freeSlugAndCode avoid double-digit suffixes and cross-table collisions", async () => {
  // P0.4: ALEXTHAI5 must stay ALEXTHAI5 (not ALEXTHAI55)
  assert.deepEqual(rules.buildCandidateSlugAndCode("ALEXTHAI5", "Alex", 0), { slug: "alexthai5", code: "ALEXTHAI5" });
  assert.deepEqual(rules.buildCandidateSlugAndCode("mint", "Mint Travel", 0), { slug: "mint", code: "MINT5" });

  // Seed collisions across promo_codes, referral_codes, and partner_profiles
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO promo_codes(id, code, title, discount_type, discount_value, status, created_at, updated_at)
       VALUES('p1', 'CLASH5', 'Test Promo', 'percent', 5, 'active', ?, ?)`,
    )
    .bind(now, now)
    .run();
  await db
    .prepare("CREATE TABLE IF NOT EXISTS referral_codes (customer_id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL)")
    .run();
  await db
    .prepare("INSERT INTO referral_codes(customer_id, code, created_at) VALUES('c1', 'REFCLASH5', ?)")
    .bind(now)
    .run();
  await db
    .prepare(
      `INSERT INTO partner_profiles(id, customer_id, email, business_name, contact_name, category, address, phone, status, commission_percent, discount_percent, referral_code, created_at, updated_at)
       VALUES('hub-1', 'cust-hub-1', 'hub@hotel.test', 'Samui Pearl Hotel', 'Nida', 'hotel', '123 Beach Rd', '+66811112222', 'approved', 8, 5, 'WD-SAMUI9', ?, ?)`,
    )
    .bind(now, now)
    .run();

  const res1 = await affiliatesMod.freeSlugAndCode("clash", "Clash", db);
  assert.notEqual(res1.code, "CLASH5", "must skip promo_codes collision");

  const res2 = await affiliatesMod.freeSlugAndCode("refclash", "Ref Clash", db);
  assert.notEqual(res2.code, "REFCLASH5", "must skip referral_codes collision");

  const res3 = await affiliatesMod.freeSlugAndCode("wd-samui9", "Samui", db);
  assert.notEqual(res3.code, "WDSAMUI9", "must skip partner_profiles.referral_code collision");

  const resAlex = await affiliatesMod.freeSlugAndCode("ALEXTHAI5", "Alex Thai", db);
  assert.equal(resAlex.code, "ALEXTHAI5");
  assert.equal(resAlex.slug, "alexthai5");
});

test("isSelfReferral detects Gmail dots, +aliases, googlemail, phone normalization, and signed-in account email", () => {
  const partner = { email: "alex.thai@gmail.com", phone: "+66 81-234-5678" };
  assert.equal(affiliatesMod.isSelfReferral(partner, "alexthai@gmail.com", null), true);
  assert.equal(affiliatesMod.isSelfReferral(partner, "a.l.e.x.t.h.a.i+ride1@googlemail.com", null), true);
  assert.equal(affiliatesMod.isSelfReferral(partner, "different@example.com", "0812345678"), true);
  assert.equal(
    affiliatesMod.isSelfReferral(partner, "friend@example.com", "+66899998888", "alexthai+member@gmail.com"),
    true,
    "signed-in account email must trigger self-referral check",
  );
  assert.equal(affiliatesMod.isSelfReferral(partner, "friend@example.com", "+66899998888", "friend@example.com"), false);

  // Non-Gmail +alias normalization
  const corp = { email: "desk@siamhotel.co.th", phone: null };
  assert.equal(affiliatesMod.isSelfReferral(corp, "desk+test@siamhotel.co.th", null), true);
  assert.equal(affiliatesMod.isSelfReferral(corp, "guest@siamhotel.co.th", null), false);
});

test("affiliateForDashboard blocks applied and declined statuses and allows active and paused", async () => {
  const now = new Date().toISOString();
  const ids = {
    applied: "11111111-1111-4111-8111-111111111111",
    declined: "22222222-2222-4222-8222-222222222222",
    active: "33333333-3333-4333-8333-333333333333",
    paused: "44444444-4444-4444-8444-444444444444",
  };
  for (const [status, id] of Object.entries(ids)) {
    await db
      .prepare(
        `INSERT INTO affiliates(id, slug, code, name, email, status, commission_percent, discount_percent, created_at, updated_at)
         VALUES(?, ?, ?, ?, ?, ?, 8, 5, ?, ?)`,
      )
      .bind(id, `dash-${status}`, `DASH${status.toUpperCase()}`, `Partner ${status}`, `${status}@partner.test`, status, now, now)
      .run();
  }

  for (const [status, id] of Object.entries(ids)) {
    const path = await affiliatesMod.dashboardPath({ id, link_version: 0 });
    const key = path.split("/").pop();
    const loaded = await affiliatesMod.affiliateForDashboard(id, key, db);
    if (status === "active" || status === "paused") {
      assert.equal(loaded?.id, id, `${status} partner must access dashboard`);
    } else {
      assert.equal(loaded, null, `${status} partner must NOT access dashboard`);
    }
  }
});

test("edgeTtl and mayFillEdgeCache bypass ?ref= and wd_ref cookies", () => {
  assert.equal(edgeCacheMod.edgeTtl(new URL("https://waydidi.com/")), 300);
  assert.equal(edgeCacheMod.edgeTtl(new URL("https://waydidi.com/?ref=mint")), 0);
  assert.equal(edgeCacheMod.edgeTtl(new URL("https://waydidi.com/destinations/phuket?ref=Mint")), 0);
  assert.equal(edgeCacheMod.edgeTtl(new URL("https://waydidi.com/s/hotel-a")), 0);

  const req = (cookie) => new Request("https://waydidi.com/", { headers: cookie ? { cookie } : {} });
  assert.equal(edgeCacheMod.mayFillEdgeCache(req("waydidi-lang=th")), true);
  assert.equal(edgeCacheMod.mayFillEdgeCache(req("waydidi-lang=th; wd_ref=mint")), false);
  assert.equal(edgeCacheMod.mayFillEdgeCache(req("wd_store=hotel-a")), false);
});

test("bot UA filter, prefetch detection, and case-insensitive ?ref= normalization", () => {
  // Bots / link previewers / headless monitors
  for (const ua of [
    "",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "facebookexternalhit/1.1",
    "TelegramBot (like TwitterBot)",
    "WhatsApp/2.23.20.0 A",
    "line-poker/1.0",
    "curl/8.4.0",
    "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/125.0",
  ]) {
    assert.equal(rules.isBotUserAgent(ua), true, `expected bot: ${ua}`);
  }
  // Real human mobile/desktop and LINE/IG/FB in-app browsers
  for (const ua of [
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1 Line/14.6.0",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Mobile/15E148 [FBAN/FBIOS;FBAV/460.0]",
  ]) {
    assert.equal(rules.isBotUserAgent(ua), false, `expected human browser: ${ua}`);
  }

  assert.equal(rules.isPrefetchRequest(new Headers({ Purpose: "prefetch" })), true);
  assert.equal(rules.isPrefetchRequest(new Headers({ "Sec-Purpose": "prefetch;prerender" })), true);
  assert.equal(rules.isPrefetchRequest(new Headers({ "Next-Router-Prefetch": "1" })), true);
  assert.equal(rules.isPrefetchRequest(new Headers({ Accept: "text/html" })), false);

  assert.equal(rules.normalizeRefParam("Mint"), "mint");
  assert.equal(rules.normalizeRefParam("  WD-SAMUI9 "), "wd-samui9");
  assert.equal(rules.normalizeRefParam("<script>"), null);
  assert.equal(rules.normalizeRefParam("a"), null);
});

test("widget handoff URL emits rebook=chat and uses valid VEHICLES keys", () => {
  for (const v of widgetConfigMod.WIDGET_VEHICLES) {
    assert.ok(v.id in vehiclesMod.VEHICLES, `widget vehicle ${v.id} must exist in VEHICLES`);
  }
  const url = new URL(
    widgetConfigMod.buildBookingHandoffUrl({
      partner: "Samui-Villas",
      origin: "Samui International Airport (USM)",
      destination: "Chaweng Villa",
      pickupDate: "2026-12-20",
      passengers: 3,
      vehicleId: "comfort_suv",
    }),
  );
  assert.equal(url.searchParams.get("rebook"), "chat");
  assert.equal(url.searchParams.get("ref"), "samui-villas");
  assert.equal(url.searchParams.get("vehicle"), "comfort_suv");
  assert.equal(url.searchParams.get("pickup"), "Samui International Airport (USM)");
  assert.equal(url.searchParams.get("dropoff"), "Chaweng Villa");
});

test("checkout precedence rules, commission base exclusion of add-ons, and /api/promo/check Partner Hub bridge", async () => {
  // Precedence pure rules
  assert.equal(rules.shouldSkipPassiveStorefront(null, "MINT5"), true, "explicit code overrides passive wd_store");
  assert.equal(rules.shouldSkipPassiveStorefront("hotel-x", "MINT5"), false, "explicit store: source keeps storefront");
  assert.equal(rules.shouldSkipPassiveStorefront(null, ""), false);

  assert.equal(rules.shouldDropPassiveLinkForReferral("referral:cust-1", "link"), true, "blocks wd_ref + FRIEND double-dip");
  assert.equal(rules.shouldDropPassiveLinkForReferral("referral:cust-1", "code"), false);
  assert.equal(rules.shouldDropPassiveLinkForReferral("promo-1", "link"), false);

  // Verify checkout route computes netVehicleFare BEFORE addonsTotal + stopTotalMinor
  const checkoutSrc = await readFile(root + "/app/api/checkout/route.ts", "utf8");
  const netIdx = checkoutSrc.indexOf("const netVehicleFare = Math.max(0, total);");
  const addonsIdx = checkoutSrc.indexOf("addonsTotal(input.childSeats");
  assert.ok(netIdx > 0 && addonsIdx > netIdx, "netVehicleFare must be captured strictly before add-ons/ferry/stops");
  assert.ok(
    checkoutSrc.includes("fare: netVehicleFare + affiliateDiscountThb"),
    "affiliate commission must be computed on netVehicleFare, not post-addon total",
  );
  assert.ok(
    checkoutSrc.includes("netVehicleFareThb: netVehicleFare"),
    "Partner Hub commission must be computed on netVehicleFare",
  );

  // /api/promo/check: rejects when source starts with store:
  const storePromoRes = await promoCheckRoute.POST(
    new Request("https://waydidi.com/api/promo/check", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
      body: JSON.stringify({ code: "WD-SAMUI9", total: 2000, serviceType: "transfer", vehicle: "economy_sedan", source: "store:hotel-a" }),
    }),
  );
  const storePromoBody = await storePromoRes.json();
  assert.equal(storePromoBody.ok, false);
  assert.match(storePromoBody.reason, /storefront/i);

  // /api/promo/check: approves Partner Hub referral code WD-SAMUI9
  globalThis.__affTestCustomer = { id: "cust-guest", email: "guest@example.com" };
  const hubPromoRes = await promoCheckRoute.POST(
    new Request("https://waydidi.com/api/promo/check", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
      body: JSON.stringify({ code: "WD-SAMUI9", total: 2000, serviceType: "transfer", vehicle: "economy_sedan", email: "guest@example.com" }),
    }),
  );
  const hubPromoBody = await hubPromoRes.json();
  assert.equal(hubPromoBody.ok, true);
  assert.equal(hubPromoBody.discount, 100);
  assert.equal(hubPromoBody.finalTotal, 1900);

  // /api/promo/check: blocks Partner Hub self-referral via signed-in customer account email
  globalThis.__affTestCustomer = { id: "cust-hub-1", email: "hub+test@hotel.test" };
  const selfHubRes = await promoCheckRoute.POST(
    new Request("https://waydidi.com/api/promo/check", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
      body: JSON.stringify({ code: "WD-SAMUI9", total: 2000, serviceType: "transfer", vehicle: "economy_sedan", email: "someone-else@example.com" }),
    }),
  );
  const selfHubBody = await selfHubRes.json();
  assert.equal(selfHubBody.ok, false);
  assert.match(selfHubBody.reason, /own bookings/i);
  globalThis.__affTestCustomer = null;
});

test("Partner Hub bridge attributes approved partner_profiles into partner_bookings", async () => {
  const byCode = await partnerHubMod.approvedPartnerByReferralCode("wdsamui9");
  assert.equal(byCode?.id, "hub-1");
  const byRef = await partnerHubMod.approvedPartnerByRef("WD-SAMUI9");
  assert.equal(byRef?.id, "hub-1");

  await seedBooking("WD-HUB-1001", { status: "confirmed", total: 2500 });
  // Net vehicle fare = 2000 THB (excluding 500 THB add-ons); 8% commission = 160 THB = 16000 minor
  const stmt = await partnerHubMod.partnerBookingStatement({
    reference: "WD-HUB-1001",
    partner: byRef,
    via: "portal",
    netVehicleFareThb: 2000,
  });
  await stmt.run();

  const row = await db
    .prepare("SELECT partner_id, attribution_via, commission_minor, original_commission_minor FROM partner_bookings WHERE booking_reference = ?")
    .bind("WD-HUB-1001")
    .first();
  assert.deepEqual(row, {
    partner_id: "hub-1",
    attribution_via: "portal",
    commission_minor: 16000,
    original_commission_minor: 16000,
  });

  // Idempotent 50% partial refund: calling twice must keep commission_minor at 8000 (NOT shrink 16000 -> 8000 -> 4000)
  await partnerHubMod.syncPartnerBookingOnRefund("WD-HUB-1001", 125000, 250000);
  await partnerHubMod.syncPartnerBookingOnRefund("WD-HUB-1001", 125000, 250000);
  const afterPartial = await db
    .prepare("SELECT commission_minor, original_commission_minor FROM partner_bookings WHERE booking_reference = ?")
    .bind("WD-HUB-1001")
    .first();
  assert.deepEqual(afterPartial, { commission_minor: 8000, original_commission_minor: 16000 });

  // Legacy row (original_commission_minor IS NULL): first refund backfills original_commission_minor so repeat call stays idempotent
  await seedBooking("WD-HUB-LEGACY", { status: "confirmed", total: 2000 });
  const now = new Date().toISOString();
  await db
    .prepare(
      "INSERT INTO partner_bookings(booking_reference, partner_id, attribution_via, commission_minor, created_at) VALUES('WD-HUB-LEGACY', 'hub-1', 'code', 20000, ?)",
    )
    .bind(now)
    .run();
  await partnerHubMod.syncPartnerBookingOnRefund("WD-HUB-LEGACY", 100000, 200000);
  await partnerHubMod.syncPartnerBookingOnRefund("WD-HUB-LEGACY", 100000, 200000);
  const legacyAfter = await db
    .prepare("SELECT commission_minor, original_commission_minor FROM partner_bookings WHERE booking_reference = 'WD-HUB-LEGACY'")
    .first();
  assert.deepEqual(legacyAfter, { commission_minor: 10000, original_commission_minor: 20000 });
});

test("/api/developers/apply writes to developer_inquiries and never inserts into affiliates", async () => {
  const beforeAff = await db.prepare("SELECT COUNT(*) n FROM affiliates").first();
  const res = await devApplyRoute.POST(
    new Request("https://waydidi.com/api/developers/apply", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
      body: JSON.stringify({
        name: "SiamStay PMS",
        email: "eng@siamstay.test",
        website: "https://siamstay.test",
        audience: "API Integration · Hotel PMS",
        pitch: "300 monthly airport pickups",
        agree: true,
        company: "",
      }),
    }),
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.ok(body.id);

  const afterAff = await db.prepare("SELECT COUNT(*) n FROM affiliates").first();
  assert.equal(afterAff.n, beforeAff.n, "developer inquiry must NEVER create an affiliates row");

  const inquiry = await db.prepare("SELECT name, email, status FROM developer_inquiries WHERE id = ?").bind(body.id).first();
  assert.deepEqual(inquiry, { name: "SiamStay PMS", email: "eng@siamstay.test", status: "new" });
});

test("partnerDashboard SQL aggregates accurately beyond 300 bookings without truncation", async () => {
  const affId = "55555555-5555-4555-8555-555555555555";
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO affiliates(id, slug, code, name, email, status, commission_percent, discount_percent, created_at, updated_at)
       VALUES(?, 'high-vol', 'HIGHVOL5', 'High Volume Partner', 'highvol@partner.test', 'active', 8, 5, ?, ?)`,
    )
    .bind(affId, now, now)
    .run();

  // Seed 315 completed unpaid bookings (100 THB commission each -> total owed must be 31500, NOT capped at 30000!)
  const totalCount = 315;
  const chunk = 50;
  for (let start = 0; start < totalCount; start += chunk) {
    const stmts = [];
    for (let i = start; i < Math.min(totalCount, start + chunk); i++) {
      const ref = `WD-HV-${String(i).padStart(4, "0")}`;
      stmts.push(
        db
          .prepare(
            `INSERT INTO bookings (
              reference, customer_name, customer_email, customer_phone, pickup, dropoff,
              pickup_date, pickup_time, passengers, luggage, vehicle, payment_method, total,
              status, payment_status, access_token_hash, created_at, updated_at
            ) VALUES (?, 'HV Guest', 'hv@example.com', '+66800000000', 'BKK', 'Pattaya', '2026-06-10', '09:00', 2, 2, 'Economy Sedan', 'stripe', 1250, 'completed', 'paid', 'hv-token-hash', ?, ?)`,
          )
          .bind(ref, now, now),
      );
      stmts.push(
        db
          .prepare(
            `INSERT INTO booking_affiliates(booking_reference, affiliate_id, via, fare_before_discount, discount, commission_percent, commission, created_at)
             VALUES(?, ?, 'link', 1250, 0, 8, 100, ?)`,
          )
          .bind(ref, affId, now),
      );
    }
    await db.batch(stmts);
  }

  const aff = await db.prepare("SELECT * FROM affiliates WHERE id = ?").bind(affId).first();
  const dash = await affiliatesMod.partnerDashboard(aff, db);
  assert.equal(dash.completedRides, 315);
  assert.equal(dash.owed, 31500, "SQL SUM must not truncate at 300 rows");
  assert.equal(dash.tier, "Gold");
  assert.equal(dash.rate, 12);
  assert.equal(dash.recent.length, 30, "recent list remains capped at 30 rows for UI");
});

test("refund clawbacks, fare-change sync, and V2 Finance Ledger affiliate payouts with WHT and adjustments", async () => {
  const affId = "66666666-6666-4666-8666-666666666666";
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO affiliates(id, slug, code, name, email, status, commission_percent, discount_percent, created_at, updated_at)
       VALUES(?, 'ledger-aff', 'LEDGER5', 'Ledger Partner', 'ledger@partner.test', 'active', 10, 5, ?, ?)`,
    )
    .bind(affId, now, now)
    .run();

  // 1) Paid booking refunded 100% -> historical paid_at stays intact, negative clawback adjustment created idempotently
  await seedBooking("WD-LED-PAID-REF", { status: "completed", total: 2000, pickupDate: "2026-05-10" });
  await db
    .prepare(
      `INSERT INTO booking_affiliates(booking_reference, affiliate_id, via, fare_before_discount, discount, commission_percent, commission, paid_at, created_at)
       VALUES('WD-LED-PAID-REF', ?, 'link', 2000, 0, 10, 200, ?, ?)`,
    )
    .bind(affId, now, now)
    .run();

  const cb1 = await affiliatesMod.clawbackAffiliateOnRefund("WD-LED-PAID-REF", 200000, 200000, "Full refund", db);
  assert.equal(cb1.action, "clawback_recorded");
  assert.equal(cb1.clawbackThb, 200);
  // Idempotent repeat call must NOT double-clawback
  const cb2 = await affiliatesMod.clawbackAffiliateOnRefund("WD-LED-PAID-REF", 200000, 200000, "Full refund", db);
  assert.equal(cb2.action, "already_clawed_back");
  const paidRow = await db.prepare("SELECT paid_at, commission FROM booking_affiliates WHERE booking_reference = 'WD-LED-PAID-REF'").first();
  assert.ok(paidRow.paid_at, "historical paid_at must remain intact");
  assert.equal(paidRow.commission, 200);

  // 2) Unpaid booking partially refunded 50% -> unpaid commission halved idempotently
  await seedBooking("WD-LED-UNPAID-PART", { status: "completed", total: 2000, pickupDate: "2026-06-05" });
  await db
    .prepare(
      `INSERT INTO booking_affiliates(booking_reference, affiliate_id, via, fare_before_discount, discount, commission_percent, commission, created_at)
       VALUES('WD-LED-UNPAID-PART', ?, 'link', 2000, 0, 10, 200, ?)`,
    )
    .bind(affId, now)
    .run();
  await affiliatesMod.clawbackAffiliateOnRefund("WD-LED-UNPAID-PART", 100000, 200000, "50% refund", db);
  await affiliatesMod.clawbackAffiliateOnRefund("WD-LED-UNPAID-PART", 100000, 200000, "50% refund", db);
  const partRow = await db.prepare("SELECT commission FROM booking_affiliates WHERE booking_reference = 'WD-LED-UNPAID-PART'").first();
  assert.equal(partRow.commission, 100);

  // 3) Unpaid booking fare edited from 3000 -> 5000 THB -> commission recalculated from 300 -> 500 THB
  await seedBooking("WD-LED-JUNE-1", { status: "completed", total: 3000, pickupDate: "2026-06-12" });
  await db
    .prepare(
      `INSERT INTO booking_affiliates(booking_reference, affiliate_id, via, fare_before_discount, discount, commission_percent, commission, created_at)
       VALUES('WD-LED-JUNE-1', ?, 'link', 3000, 0, 10, 300, ?)`,
    )
    .bind(affId, now)
    .run();
  await affiliatesMod.syncAffiliateCommissionOnBookingChange("WD-LED-JUNE-1", { newNetFareThb: 5000 }, db);
  const editedRow = await db.prepare("SELECT commission FROM booking_affiliates WHERE booking_reference = 'WD-LED-JUNE-1'").first();
  assert.equal(editedRow.commission, 500);

  // Now June 2026 unpaid = 100 + 500 = 600 THB; open clawback = -200 THB -> Net payable gross = 400 THB (40000 satang)
  // Execute V2 Finance Ledger payout via /api/admin/affiliates with 3% WHT (300 bps) -> WHT = 1200 satang, Net = 38800 satang
  globalThis.__affTestAdmin = { id: "owner-1", displayName: "Owner", email: "owner@waydidi.test", fullName: "Owner", role: "owner" };
  const payRes = await adminAffiliatesRoute.POST(
    new Request("https://waydidi.com/api/admin/affiliates", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
      body: JSON.stringify({
        action: "pay",
        id: affId,
        month: "2026-06",
        whtBps: 300,
        transferReference: "KBANK-20260630-001",
        includeHeld: true,
      }),
    }),
  );
  assert.equal(payRes.status, 200);
  const payBody = await payRes.json();
  assert.equal(payBody.ok, true);
  assert.equal(payBody.paid, 2);
  assert.equal(payBody.grossMinor, 40000);
  assert.equal(payBody.whtMinor, 1200);
  assert.equal(payBody.netMinor, 38800);
  assert.equal(payBody.adjustmentsSettled, 1);
  assert.ok(payBody.payoutId);

  // Verify V2 Finance Ledger rows
  const payoutRow = await db.prepare("SELECT payee_type, payee_id, gross_minor, wht_minor, net_minor, transfer_reference, status FROM payouts WHERE id = ?").bind(payBody.payoutId).first();
  assert.deepEqual(payoutRow, {
    payee_type: "affiliate",
    payee_id: affId,
    gross_minor: 40000,
    wht_minor: 1200,
    net_minor: 38800,
    transfer_reference: "KBANK-20260630-001",
    status: "paid",
  });
  const ledgerRow = await db.prepare("SELECT entry_type, direction, amount_minor, counterparty_type, counterparty_id FROM financial_ledger_entries WHERE source_id = ?").bind(payBody.payoutId).first();
  assert.deepEqual(ledgerRow, {
    entry_type: "payout",
    direction: "debit",
    amount_minor: 38800,
    counterparty_type: "affiliate",
    counterparty_id: affId,
  });

  // Verify booking_affiliates.payout_id and affiliate_adjustments.settled_payout_id stamped
  const stampedBookings = await db
    .prepare("SELECT COUNT(*) n FROM booking_affiliates WHERE affiliate_id = ? AND payout_id = ? AND paid_at IS NOT NULL")
    .bind(affId, payBody.payoutId)
    .first();
  assert.equal(stampedBookings.n, 2);
  const settledAdj = await db
    .prepare("SELECT settled_payout_id FROM affiliate_adjustments WHERE affiliate_id = ? AND booking_reference = 'WD-LED-PAID-REF'")
    .bind(affId)
    .first();
  assert.equal(settledAdj.settled_payout_id, payBody.payoutId);

  // Re-running payout for same month must pay 0 (no double-payout)
  const repeatRes = await adminAffiliatesRoute.POST(
    new Request("https://waydidi.com/api/admin/affiliates", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
      body: JSON.stringify({ action: "pay", id: affId, month: "2026-06", includeHeld: true }),
    }),
  );
  const repeatBody = await repeatRes.json();
  assert.equal(repeatBody.ok, true);
  assert.equal(repeatBody.paid, 0);

  // If a clawback exceeds unpaid commission, payout returns 409 without creating a bogus payout row
  await seedBooking("WD-LED-JULY-1", { status: "completed", total: 1000, pickupDate: "2026-07-05" });
  await db
    .prepare(
      `INSERT INTO booking_affiliates(booking_reference, affiliate_id, via, fare_before_discount, discount, commission_percent, commission, created_at)
       VALUES('WD-LED-JULY-1', ?, 'link', 1000, 0, 10, 100, ?)`,
    )
    .bind(affId, now)
    .run();
  await db
    .prepare(
      "INSERT INTO affiliate_adjustments(id, affiliate_id, booking_reference, amount_thb, reason, dedupe_key, created_at) VALUES('adj-big', ?, 'WD-LED-BIG', -300, 'Large clawback', 'big-cb', ?)",
    )
    .bind(affId, now)
    .run();
  const blockedPayRes = await adminAffiliatesRoute.POST(
    new Request("https://waydidi.com/api/admin/affiliates", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
      body: JSON.stringify({ action: "pay", id: affId, month: "2026-07", includeHeld: true }),
    }),
  );
  assert.equal(blockedPayRes.status, 409);

  // Bin -> restore recovers unpaid affiliate commission cleanly
  await seedBooking("WD-BIN-RESTORE", { status: "confirmed", total: 2500, pickupDate: "2026-08-10" });
  await db
    .prepare(
      `INSERT INTO booking_affiliates(booking_reference, affiliate_id, via, fare_before_discount, discount, commission_percent, commission, created_at)
       VALUES('WD-BIN-RESTORE', ?, 'code', 2500, 125, 10, 238, ?)`,
    )
    .bind(affId, now)
    .run();
  const binned = await affiliatesMod.syncAffiliateCommissionOnBookingChange("WD-BIN-RESTORE", { status: "binned" }, db);
  assert.equal(binned.action, "zeroed_unpaid");
  assert.equal((await db.prepare("SELECT commission FROM booking_affiliates WHERE booking_reference = 'WD-BIN-RESTORE'").first()).commission, 0);

  const restored = await affiliatesMod.syncAffiliateCommissionOnBookingChange(
    "WD-BIN-RESTORE",
    { status: "confirmed", restoreUnpaid: true },
    db,
  );
  assert.equal(restored.action, "restored_unpaid");
  assert.equal(restored.commission, 238);
  assert.equal((await db.prepare("SELECT commission FROM booking_affiliates WHERE booking_reference = 'WD-BIN-RESTORE'").first()).commission, 238);
});

test("Turnstile failures return 403 consistently across /api/partners/apply and /api/developers/apply", async () => {
  globalThis.__affTestEnv.TURNSTILE_SECRET_KEY = "test-turnstile-secret";
  try {
    const partnerRes = await partnersApplyRoute.POST(
      new Request("https://waydidi.com/api/partners/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
        body: JSON.stringify({
          name: "Bot Partner",
          email: "bot@partner.test",
          kind: "creator",
          agree: true,
        }),
      }),
    );
    assert.equal(partnerRes.status, 403, "/api/partners/apply must return 403 on Turnstile failure");

    const devRes = await devApplyRoute.POST(
      new Request("https://waydidi.com/api/developers/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
        body: JSON.stringify({
          name: "Bot Dev",
          email: "bot@dev.test",
          agree: true,
        }),
      }),
    );
    assert.equal(devRes.status, 403, "/api/developers/apply must return 403 on Turnstile failure");
  } finally {
    delete globalThis.__affTestEnv.TURNSTILE_SECRET_KEY;
  }
});

test("/api/admin/affiliates enforces owner-only RBAC, blocks applied->active edit, and uses canonical SITE_URL", async () => {
  // Non-owner roles must receive 403 on both GET and POST
  for (const role of ["operations", "finance", "support", "editor"]) {
    globalThis.__affTestAdmin = { id: `staff-${role}`, displayName: role, email: `${role}@waydidi.test`, fullName: role, role };
    const getRes = await adminAffiliatesRoute.GET(new Request("https://waydidi.com/api/admin/affiliates"));
    assert.equal(getRes.status, 403, `${role} must be blocked on GET`);
    const postRes = await adminAffiliatesRoute.POST(
      new Request("https://waydidi.com/api/admin/affiliates", {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
        body: JSON.stringify({ action: "pay", id: "66666666-6666-4666-8666-666666666666" }),
      }),
    );
    assert.equal(postRes.status, 403, `${role} must be blocked on POST`);
  }

  // Owner session
  globalThis.__affTestAdmin = { id: "owner-1", displayName: "Owner Boss", email: "owner@waydidi.test", fullName: "Owner Boss", role: "owner" };

  // Applied affiliate cannot be activated via plain Edit
  const pendingId = "77777777-7777-4777-8777-777777777777";
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO affiliates(id, slug, code, name, email, status, commission_percent, discount_percent, created_at, updated_at)
       VALUES(?, 'pending-creator', 'PENDING5', 'Pending Creator', 'pending@creator.test', 'applied', 8, 5, ?, ?)`,
    )
    .bind(pendingId, now, now)
    .run();

  const badEdit = await adminAffiliatesRoute.POST(
    new Request("https://waydidi.com/api/admin/affiliates", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
      body: JSON.stringify({
        id: pendingId,
        name: "Pending Creator",
        slug: "pending-creator",
        code: "PENDING5",
        commissionPercent: 8,
        discountPercent: 5,
        status: "active",
        kind: "creator",
      }),
    }),
  );
  assert.equal(badEdit.status, 400, "plain edit must block applied -> active transition");

  // Approve action sends welcome email using canonical SITE_URL even when request came via a workers.dev preview host
  globalThis.__affSentEmails = [];
  const approveRes = await adminAffiliatesRoute.POST(
    new Request("https://preview-abc.waydidi.workers.dev/api/admin/affiliates", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: "https://preview-abc.waydidi.workers.dev" },
      body: JSON.stringify({ action: "approve", id: pendingId }),
    }),
  );
  assert.equal(approveRes.status, 200);
  const approveBody = await approveRes.json();
  assert.equal(approveBody.ok, true);
  assert.equal(approveBody.emailed, true);
  assert.equal(globalThis.__affSentEmails.length, 1);
  assert.ok(
    globalThis.__affSentEmails[0].link.startsWith("https://waydidi.com/partner/"),
    `welcome email must use canonical SITE_URL, got: ${globalThis.__affSentEmails[0].link}`,
  );

  // GET also returns canonical https://waydidi.com dashboardUrl regardless of preview host
  const listRes = await adminAffiliatesRoute.GET(new Request("https://preview-abc.waydidi.workers.dev/api/admin/affiliates"));
  assert.equal(listRes.status, 200);
  const listBody = await listRes.json();
  const approvedItem = listBody.affiliates.find((a) => a.id === pendingId);
  assert.ok(approvedItem.dashboardUrl.startsWith("https://waydidi.com/partner/"));
});
