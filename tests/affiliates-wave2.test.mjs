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

// Apply ALL Drizzle migrations sequentially (verifies 0150_affiliate_wave2_growth.sql applies cleanly).
for (const name of (await readdir(root + "/drizzle")).filter((n) => n.endsWith(".sql")).sort()) {
  const statements = migrationStatements(await readFile(root + "/drizzle/" + name, "utf8"));
  if (statements.length) await db.batch(statements.map((sql) => db.prepare(sql)));
}

globalThis.__aff2Env = {
  DB: db,
  RATE_LIMIT_SALT: "aff2-test-salt",
  PII_ENCRYPTION_KEY: "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210",
  TRIP_LINK_SECRET: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  WAYDIDI_ADMIN_SESSION_SECRET: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  PAYSO_TEST_MODE: "1",
};
globalThis.__aff2Admin = {
  id: "owner-1",
  displayName: "Owner",
  email: "owner@waydidi.test",
  fullName: "Owner",
  role: "owner",
};
globalThis.__aff2PartnerSession = null;
globalThis.__aff2SentEmails = [];

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "affiliates-wave2-test-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0aff2-env";
        if (id === "@/lib/admin" || id.endsWith("/lib/admin")) return "\0aff2-admin";
        if (id === "@/lib/email" || id.endsWith("/lib/email")) return "\0aff2-email";
        if (id === "@/lib/telegram/client" || id.endsWith("/lib/telegram/client")) return "\0aff2-telegram";
        if (id === "@/lib/partner-hub-auth" || id.endsWith("/lib/partner-hub-auth")) return "\0aff2-hub-auth";
      },
      load(id) {
        if (id === "\0aff2-env") return "export const env = globalThis.__aff2Env;";
        if (id === "\0aff2-admin") {
          return `
            export async function getWaydidiAdmin() { return globalThis.__aff2Admin; }
            export async function requireWaydidiAdmin() { return { user: globalThis.__aff2Admin, authorized: !!globalThis.__aff2Admin, configured: true }; }
          `;
        }
        if (id === "\0aff2-email") {
          return `
            export async function sendTripEmail(payload) {
              globalThis.__aff2SentEmails.push(payload);
              return { status: "sent" };
            }
            export async function prepareConfirmationEmail() { return null; }
            export async function sendPreparedEmail() { return { status: "sent" }; }
          `;
        }
        if (id === "\0aff2-telegram") {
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
        if (id === "\0aff2-hub-auth") {
          return `
            export async function partnerSessionFromRequest() { return globalThis.__aff2PartnerSession; }
            export async function currentPartnerSession() { return globalThis.__aff2PartnerSession; }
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
const partnerKitMod = await vite.ssrLoadModule("/lib/partner-kit.ts");
const payoutProfilesMod = await vite.ssrLoadModule("/lib/payout-profiles.ts");
const journeyLegsMod = await vite.ssrLoadModule("/lib/journey-legs.ts");
const websiteChatMod = await vite.ssrLoadModule("/lib/website-chat.ts");
const chatPayMod = await vite.ssrLoadModule("/lib/chat-pay.ts");
const crmMod = await vite.ssrLoadModule("/lib/crm.ts");

const adminAffiliatesRoute = await vite.ssrLoadModule("/app/api/admin/affiliates/route.ts");
const affPayoutRoute = await vite.ssrLoadModule("/app/api/partner/[id]/[key]/payout-profile/route.ts");
const hubPayoutRoute = await vite.ssrLoadModule("/app/api/partner-hub/payout-profile/route.ts");
const hubToolsRoute = await vite.ssrLoadModule("/app/api/partner-hub/tools/route.ts");
const quotesTokenRoute = await vite.ssrLoadModule("/app/api/quotes/[token]/route.ts");

async function seedBooking(
  ref,
  { status = "completed", total = 2000, pickupDate = rules.bangkokDaysAgo(20), customerEmail = "guest@example.com" } = {},
) {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO bookings (
        reference, customer_name, customer_email, customer_phone, pickup, dropoff,
        pickup_date, pickup_time, passengers, luggage, vehicle, payment_method, total,
        status, payment_status, access_token_hash, created_at, updated_at
      ) VALUES (?, 'Secret Customer Name', ?, '+66899990000', 'Suvarnabhumi Airport (BKK)', 'Pattaya Beach', ?, '10:00', 2, 2, 'economy_sedan', 'stripe', ?, ?, 'paid', 'tok-hash', ?, ?)`,
    )
    .bind(ref, customerEmail, pickupDate, total, status, now, now)
    .run();
}

test("SubID normalization, URL/cookie helpers, click tracking, and partnerDashboard SubID breakdown", async () => {
  assert.equal(rules.normalizeSubId("IG-Bio_2026"), "ig-bio_2026");
  assert.equal(rules.normalizeSubId("a".repeat(40)), "a".repeat(40));
  assert.equal(rules.normalizeSubId("a".repeat(41)), null);
  assert.equal(rules.normalizeSubId("<script>"), null);
  assert.equal(rules.normalizeSubId("-leading-dash"), null);

  assert.equal(rules.resolveSubIdFromUrl(new URL("https://waydidi.com/?ref=mint&subid=YT-Short&utm_campaign=fallback")), "yt-short");
  assert.equal(rules.resolveSubIdFromUrl(new URL("https://waydidi.com/?ref=mint&sub_id=blog_top")), "blog_top");
  assert.equal(rules.resolveSubIdFromUrl(new URL("https://waydidi.com/?ref=mint&utm_campaign=summer_26")), "summer_26");
  assert.equal(rules.subIdFromRequest(new Request("https://waydidi.com/", { headers: { cookie: "wd_ref=mint; wd_ref_sub=YT_1" } })), "yt_1");

  const affId = "10000000-0000-4000-8000-000000000001";
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO affiliates(id, slug, code, name, email, status, commission_percent, discount_percent, created_at, updated_at)
       VALUES(?, 'sub-creator', 'SUBCR5', 'SubID Creator', 'sub@creator.test', 'active', 10, 5, ?, ?)`,
    )
    .bind(affId, now, now)
    .run();

  await affiliatesMod.countClick("sub-creator", "yt-short", db);
  await affiliatesMod.countClick("sub-creator", "yt-short", db);
  await affiliatesMod.countClick("sub-creator", "ig-bio", db);

  await seedBooking("WD-SUB-1", { status: "completed", total: 2000, pickupDate: rules.bangkokDaysAgo(20) });
  await seedBooking("WD-SUB-2", { status: "confirmed", total: 1000, pickupDate: rules.bangkokDaysAgo(2) });
  const aff = await affiliatesMod.affiliateBySlug("sub-creator", db);
  await affiliatesMod.linkBooking({ reference: "WD-SUB-1", affiliate: aff, via: "link", fare: 2000, discount: 0, subId: "yt-short" }, db);
  await affiliatesMod.linkBooking({ reference: "WD-SUB-2", affiliate: aff, via: "link", fare: 1000, discount: 0, subId: "ig-bio" }, db);

  const dash = await affiliatesMod.partnerDashboard(aff, db);
  assert.deepEqual(dash.subIds, [
    { subId: "yt-short", clicks: 2, bookings: 1, commission: 200 },
    { subId: "ig-bio", clicks: 1, bookings: 1, commission: 100 },
  ]);
  assert.equal(dash.recent[0].subId !== undefined, true);
});

test("Encrypted payout profile CRUD for affiliates and Partner Hub masks secrets and validates Thai 13-digit Tax ID", async () => {
  const affId = "10000000-0000-4000-8000-000000000001";
  const path = await affiliatesMod.dashboardPath({ id: affId, link_version: 0 });
  const key = path.split("/").pop();

  // Unconfigured GET returns defaults with configured: false
  const initialRes = await affPayoutRoute.GET(new Request(`https://waydidi.com/api/partner/${affId}/${key}/payout-profile`), {
    params: Promise.resolve({ id: affId, key }),
  });
  assert.equal(initialRes.status, 200);
  const initialBody = await initialRes.json();
  assert.equal(initialBody.ok, true);
  assert.equal(initialBody.profile.configured, false);
  assert.equal(initialBody.profile.minPayoutThb, 1000);

  // Rejects invalid Thai Tax ID (not 13 digits)
  const badTaxRes = await affPayoutRoute.PUT(
    new Request(`https://waydidi.com/api/partner/${affId}/${key}/payout-profile`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
      body: JSON.stringify({
        method: "thai_bank",
        accountName: "Somchai Creator",
        bankName: "Kasikornbank",
        accountNumber: "012-3-45678-9",
        whtEntityType: "thai_individual",
        taxId: "12345",
      }),
    }),
    { params: Promise.resolve({ id: affId, key }) },
  );
  assert.equal(badTaxRes.status, 400);

  // Rejects thai_bank without bankName
  const noBankRes = await affPayoutRoute.PUT(
    new Request(`https://waydidi.com/api/partner/${affId}/${key}/payout-profile`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
      body: JSON.stringify({
        method: "thai_bank",
        accountName: "Somchai Creator",
        accountNumber: "0123456789",
        whtEntityType: "thai_individual",
      }),
    }),
    { params: Promise.resolve({ id: affId, key }) },
  );
  assert.equal(noBankRes.status, 400);

  // Valid PUT encrypts accountNumber + 13-digit Thai Tax ID and returns strictly masked fields
  const saveRes = await affPayoutRoute.PUT(
    new Request(`https://waydidi.com/api/partner/${affId}/${key}/payout-profile`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
      body: JSON.stringify({
        method: "thai_bank",
        accountName: "Somchai Creator",
        bankName: "Kasikornbank",
        accountNumber: "0123457890",
        whtEntityType: "thai_company",
        taxId: "0-1055-64012-34-1",
        minPayoutThb: 1500,
      }),
    }),
    { params: Promise.resolve({ id: affId, key }) },
  );
  assert.equal(saveRes.status, 200);
  const saveBody = await saveRes.json();
  assert.equal(saveBody.ok, true);
  assert.equal(saveBody.profile.configured, true);
  assert.equal(saveBody.profile.defaultWhtBps, 300);
  assert.equal(saveBody.profile.accountNumberMasked, "••••••7890");
  assert.equal(saveBody.profile.taxIdMasked, "•••••••••2341");
  assert.equal(saveBody.profile.minPayoutThb, 1500);
  assert.equal(JSON.stringify(saveBody).includes("0123457890"), false, "plaintext account must never leak");
  assert.equal(JSON.stringify(saveBody).includes("0105564012341"), false, "plaintext tax ID must never leak");

  // Verify database stored encrypted ciphertext (enc:v1:...)
  const rawDbRow = await db
    .prepare("SELECT account_number_enc, tax_id_enc FROM partner_payout_profiles WHERE owner_type='affiliate' AND owner_id=?")
    .bind(affId)
    .first();
  assert.ok(rawDbRow.account_number_enc.startsWith("enc:v1:"), "account number must be encrypted at rest");
  assert.ok(rawDbRow.tax_id_enc.startsWith("enc:v1:"), "tax ID must be encrypted at rest");
  assert.equal(rawDbRow.account_number_enc.includes("7890"), false);

  // Partial update omitting accountNumber preserves encrypted accountNumber while switching entity to foreign_no_wht (0% WHT)
  const updateRes = await affPayoutRoute.PUT(
    new Request(`https://waydidi.com/api/partner/${affId}/${key}/payout-profile`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
      body: JSON.stringify({
        method: "wise",
        accountName: "Somchai Global",
        whtEntityType: "foreign_no_wht",
        minPayoutThb: 500,
      }),
    }),
    { params: Promise.resolve({ id: affId, key }) },
  );
  assert.equal(updateRes.status, 200);
  const updateBody = await updateRes.json();
  assert.equal(updateBody.profile.accountNumberMasked, "••••••7890", "omitted accountNumber keeps existing secret");
  assert.equal(updateBody.profile.defaultWhtBps, 0);
  assert.equal(updateBody.profile.minPayoutThb, 500);

  // Partner Hub payout-profile route: 401 unauthenticated, 200 authenticated
  globalThis.__aff2PartnerSession = null;
  const unauthHubRes = await hubPayoutRoute.GET(new Request("https://waydidi.com/api/partner-hub/payout-profile"));
  assert.equal(unauthHubRes.status, 401);

  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO partner_profiles(id, customer_id, email, business_name, contact_name, category, address, phone, status, commission_percent, discount_percent, referral_code, created_at, updated_at)
       VALUES('hub-wave2', 'cust-hub-w2', 'desk@andaman.test', 'Andaman Boutique Hotel', 'Ploy', 'hotel', '88 Patong Rd', '+66812223333', 'approved', 8, 5, 'WD-ANDAMAN8', ?, ?)`,
    )
    .bind(now, now)
    .run();

  globalThis.__aff2PartnerSession = {
    sessionId: "sess-1",
    username: "andaman",
    partner: {
      id: "hub-wave2",
      businessName: "Andaman Boutique Hotel",
      category: "hotel",
      referralCode: "WD-ANDAMAN8",
      commissionPercent: 8,
      discountPercent: 5,
      status: "approved",
      email: "desk@andaman.test",
      phone: "+66812223333",
    },
  };
  const hubPutRes = await hubPayoutRoute.PUT(
    new Request("https://waydidi.com/api/partner-hub/payout-profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
      body: JSON.stringify({
        method: "promptpay",
        accountName: "Andaman Boutique Co., Ltd.",
        accountNumber: "0812223333",
        whtEntityType: "thai_company",
        taxId: "0105561234567",
      }),
    }),
  );
  assert.equal(hubPutRes.status, 200);
  const hubPutBody = await hubPutRes.json();
  assert.equal(hubPutBody.profile.accountNumberMasked, "••••••3333");
  assert.equal(hubPutBody.profile.taxIdMasked, "•••••••••4567");
  assert.equal(hubPutBody.profile.defaultWhtBps, 300);
  globalThis.__aff2PartnerSession = null;
});

test("14-day refund hold blocks immature payouts by default, allows includeHeld override, and computes threshold accurately", async () => {
  const affId = "20000000-0000-4000-8000-000000000002";
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO affiliates(id, slug, code, name, email, status, commission_percent, discount_percent, created_at, updated_at)
       VALUES(?, 'hold-partner', 'HOLD5', 'Hold Partner', 'hold@partner.test', 'active', 10, 5, ?, ?)`,
    )
    .bind(affId, now, now)
    .run();

  // Configure Thai individual payout profile (default 3% WHT = 300 bps, min 1000 THB)
  await payoutProfilesMod.upsertPayoutProfile(
    "affiliate",
    affId,
    {
      method: "promptpay",
      accountName: "Hold Partner",
      accountNumber: "0891112222",
      whtEntityType: "thai_individual",
      minPayoutThb: 1000,
    },
    db,
  );

  // Only one held completed ride (3 days ago -> inside 14-day refund hold)
  const heldDate = rules.bangkokDaysAgo(3);
  await seedBooking("WD-HOLD-1", { status: "completed", total: 5000, pickupDate: heldDate });
  const aff = await affiliatesMod.affiliateBySlug("hold-partner", db);
  await affiliatesMod.linkBooking({ reference: "WD-HOLD-1", affiliate: aff, via: "link", fare: 5000, discount: 0 }, db);

  const dashHeldOnly = await affiliatesMod.partnerDashboard(aff, db);
  assert.equal(dashHeldOnly.owed, 500);
  assert.equal(dashHeldOnly.readyToPay, 0);
  assert.equal(dashHeldOnly.inHold, 500);
  assert.equal(dashHeldOnly.minPayoutThb, 1000);
  assert.equal(dashHeldOnly.meetsThreshold, false);
  assert.equal(dashHeldOnly.payoutSummary?.defaultWhtBps, 300);

  // Attempting default pay returns 409 because only held rides exist
  const blockedRes = await adminAffiliatesRoute.POST(
    new Request("https://waydidi.com/api/admin/affiliates", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
      body: JSON.stringify({ action: "pay", id: affId }),
    }),
  );
  assert.equal(blockedRes.status, 409);
  const blockedBody = await blockedRes.json();
  assert.match(blockedBody.error, /14-day refund hold/i);

  // Add a mature completed ride (20 days ago -> ฿1,200 commission, past 14-day hold & above ฿1,000 threshold)
  const matureDate = rules.bangkokDaysAgo(20);
  await seedBooking("WD-MATURE-1", { status: "completed", total: 12000, pickupDate: matureDate });
  await affiliatesMod.linkBooking({ reference: "WD-MATURE-1", affiliate: aff, via: "link", fare: 12000, discount: 0 }, db);

  const dashMixed = await affiliatesMod.partnerDashboard(aff, db);
  assert.equal(dashMixed.readyToPay, 1200);
  assert.equal(dashMixed.inHold, 500);
  assert.equal(dashMixed.meetsThreshold, true);

  // Default pay pays ONLY the mature ride (auto-applying 3% WHT = 300 bps from payout profile!) and sends remittance email
  globalThis.__aff2SentEmails = [];
  const maturePayRes = await adminAffiliatesRoute.POST(
    new Request("https://waydidi.com/api/admin/affiliates", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
      body: JSON.stringify({ action: "pay", id: affId, transferReference: "PP-2026-888" }),
    }),
  );
  assert.equal(maturePayRes.status, 200);
  const maturePayBody = await maturePayRes.json();
  assert.equal(maturePayBody.paid, 1);
  assert.equal(maturePayBody.grossMinor, 120000);
  assert.equal(maturePayBody.whtMinor, 3600);
  assert.equal(maturePayBody.netMinor, 116400);

  // Verify payout settled remittance email fired
  const payoutMail = globalThis.__aff2SentEmails.find((m) => m.tag === `partner-payout-${maturePayBody.payoutId}`);
  assert.ok(payoutMail, "payout settled remittance email must be sent");
  assert.ok(JSON.stringify(payoutMail).includes("PP-2026-888"));

  // Now override with includeHeld: true to pay the remaining held ride
  const overrideRes = await adminAffiliatesRoute.POST(
    new Request("https://waydidi.com/api/admin/affiliates", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
      body: JSON.stringify({ action: "pay", id: affId, includeHeld: true }),
    }),
  );
  assert.equal(overrideRes.status, 200);
  const overrideBody = await overrideRes.json();
  assert.equal(overrideBody.paid, 1);
  assert.equal(overrideBody.grossMinor, 50000);
});

test("All remaining lifecycle emails trigger cleanly (decline, manual create, link rotated, tier upgrade) with zero PII", async () => {
  globalThis.__aff2SentEmails = [];
  const now = new Date().toISOString();

  // 1) Decline email
  const decId = "30000000-0000-4000-8000-000000000003";
  await db
    .prepare(
      `INSERT INTO affiliates(id, slug, code, name, email, status, commission_percent, discount_percent, created_at, updated_at)
       VALUES(?, 'declined-blog', 'DEC5', 'Declined Blog', 'decline@blog.test', 'applied', 8, 5, ?, ?)`,
    )
    .bind(decId, now, now)
    .run();
  const decRes = await adminAffiliatesRoute.POST(
    new Request("https://waydidi.com/api/admin/affiliates", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
      body: JSON.stringify({ action: "decline", id: decId }),
    }),
  );
  assert.equal((await decRes.json()).emailed, true);
  assert.ok(globalThis.__aff2SentEmails.some((m) => m.tag === `partner-decline-${decId}`));

  // 2) Manual active partner created -> welcome email
  const createRes = await adminAffiliatesRoute.POST(
    new Request("https://waydidi.com/api/admin/affiliates", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
      body: JSON.stringify({
        name: "Manual Partner",
        slug: "manual-partner",
        code: "MANUAL5",
        email: "manual@partner.test",
        commissionPercent: 8,
        discountPercent: 5,
        status: "active",
        kind: "creator",
      }),
    }),
  );
  const created = await createRes.json();
  assert.equal(created.ok, true);
  assert.equal(created.emailed, true);
  assert.ok(globalThis.__aff2SentEmails.some((m) => m.tag === `partner-welcome-${created.id}`));

  // 3) Link rotated -> new dashboard link email
  const rotRes = await adminAffiliatesRoute.POST(
    new Request("https://waydidi.com/api/admin/affiliates", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: "https://waydidi.com" },
      body: JSON.stringify({ action: "new-link", id: created.id }),
    }),
  );
  const rotated = await rotRes.json();
  assert.equal(rotated.ok, true);
  assert.equal(rotated.emailed, true);
  assert.equal(rotated.linkVersion, 1);
  assert.ok(globalThis.__aff2SentEmails.some((m) => m.tag === `partner-newlink-${created.id}-v1`));

  // 4) Tier upgrade email when 10th ride completes via completeJourney (deduped on 11th ride)
  const manualAff = await affiliatesMod.affiliateBySlug("manual-partner", db);
  for (let i = 1; i <= 9; i++) {
    const ref = `WD-TIER-${i}`;
    await seedBooking(ref, { status: "completed", total: 1000 });
    await affiliatesMod.linkBooking({ reference: ref, affiliate: manualAff, via: "link", fare: 1000, discount: 0 }, db);
  }
  // 10th ride starts as confirmed and finishes through completeJourney()
  await seedBooking("WD-TIER-10", { status: "confirmed", total: 1000 });
  await affiliatesMod.linkBooking({ reference: "WD-TIER-10", affiliate: manualAff, via: "link", fare: 1000, discount: 0 }, db);
  await journeyLegsMod.completeJourney("WD-TIER-10", "outbound", "completed");

  const tierMails = globalThis.__aff2SentEmails.filter((m) => m.tag === `partner-tier-${created.id}-silver`);
  assert.equal(tierMails.length, 1, "Silver tier upgrade email must fire at 10 completed rides");

  // 11th ride must NOT re-send Silver tier upgrade email
  await seedBooking("WD-TIER-11", { status: "confirmed", total: 1000 });
  await affiliatesMod.linkBooking({ reference: "WD-TIER-11", affiliate: manualAff, via: "link", fare: 1000, discount: 0 }, db);
  await journeyLegsMod.completeJourney("WD-TIER-11", "outbound", "completed");
  assert.equal(
    globalThis.__aff2SentEmails.filter((m) => m.tag === `partner-tier-${created.id}-silver`).length,
    1,
    "Silver tier upgrade email must be deduped",
  );
});

test("WhatsApp/chat text extraction, chat-pay link attribution, and /api/quotes/[token] attribution bridge", async () => {
  // Pure extractRefFromText tests
  assert.deepEqual(rules.extractRefFromText("Hi Waydidi! Ref: #sub-creator subid=wa-vip"), {
    ref: "sub-creator",
    subId: "wa-vip",
  });
  assert.deepEqual(rules.extractRefFromText("Book via [ref:Manual-Partner] [subid:line_menu]"), {
    ref: "manual-partner",
    subId: "line_menu",
  });
  assert.deepEqual(rules.extractRefFromText("Found you on https://waydidi.com/?ref=sub-creator&subid=ig-story"), {
    ref: "sub-creator",
    subId: "ig-story",
  });
  assert.equal(rules.extractRefFromText("My preference is a quiet driver and child seat"), null, "must not false-positive on ordinary words");

  // 1) WhatsApp/web chat message with Ref tag -> stamps website_conversations -> carries into chat_payment_links -> attributes booking + sends zero-PII email
  globalThis.__aff2SentEmails = [];
  const conv = await websiteChatMod.createConversation("a".repeat(64), {
    name: "Alice Guest",
    email: "alice.guest@example.com",
    phone: "+66891110000",
    channel: "whatsapp",
    channelUserId: "66891110000",
  });
  await websiteChatMod.addVisitorMessage(conv, "Hi I need BKK to Pattaya Ref: #sub-creator subid=wa-promo", "msg-wa-1", {
    deferTelegram: true,
  });
  const updatedConv = await websiteChatMod.conversationById(conv.id);
  assert.equal(updatedConv.ref_slug, "sub-creator");
  assert.equal(updatedConv.ref_sub_id, "wa-promo");

  const linkRes = await chatPayMod.createChatPaymentLink(
    conv.id,
    {
      kind: "transfer",
      pickup: "Suvarnabhumi Airport (BKK)",
      dropoff: "Pattaya Hotel",
      city: "Bangkok",
      hours: 0,
      date: "2026-12-28",
      time: "14:00",
      passengers: 2,
      bags: 2,
      vehicle: "economy_sedan",
      leadName: "Alice Guest",
      leadPhone: "+66891110000",
      leadEmail: "alice.guest@example.com",
    },
    {
      quoteTransfer: async () => ({
        ok: true,
        summary: "BKK -> Pattaya",
        cars: [{ vehicle: "economy_sedan", name: "Economy Sedan", price: 1850 }],
      }),
      quoteHourly: async () => ({ ok: false, reason: "unused" }),
    },
  );
  assert.equal(linkRes.ok, true);
  const linkId = linkRes.url.split("/").pop();
  const paidRes = await chatPayMod.markChatPaymentPaid(linkId, "test");
  assert.equal(paidRes.ok, true);

  const chatBa = await db
    .prepare("SELECT affiliate_id, via, sub_id, commission FROM booking_affiliates WHERE booking_reference = ?")
    .bind(paidRes.reference)
    .first();
  assert.deepEqual(chatBa, {
    affiliate_id: "10000000-0000-4000-8000-000000000001",
    via: "chat",
    sub_id: "wa-promo",
    commission: 185,
  });

  const attrMail = globalThis.__aff2SentEmails.find((m) => m.tag === `partner-booking-${paidRes.reference}`);
  assert.ok(attrMail, "booking attributed email must be sent");
  const mailJson = JSON.stringify(attrMail);
  assert.equal(mailJson.includes("Alice Guest"), false, "must NOT leak customer name");
  assert.equal(mailJson.includes("alice.guest@example.com"), false, "must NOT leak customer email");
  assert.equal(mailJson.includes("891110000"), false, "must NOT leak customer phone");
  assert.ok(mailJson.includes("wa-promo"), "should include SubID");

  // 2) /api/quotes/[token] 1-tap transfer checkout attributes via request wd_ref + wd_ref_sub cookies
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
  const tripDate = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
  const contactId = "crm-contact-w2";
  await db
    .prepare("INSERT INTO crm_contacts(id, name, email, phone, notes, language, created_at, updated_at) VALUES(?, 'Bob Quote', 'bob.quote@example.com', '+66892223333', '', 'en', ?, ?)")
    .bind(contactId, now, now)
    .run();
  await db
    .prepare("INSERT INTO staff_accounts(id, username, email, display_name, password_hash, role, active, created_at) VALUES('owner-1', 'owner', 'owner@waydidi.test', 'Owner', 'hash', 'owner', 1, ?)")
    .bind(now)
    .run();
  const createdQuote = await crmMod.crmAction(
    "quote",
    {
      contactId,
      title: "BKK to Hua Hin",
      pickup: "Suvarnabhumi Airport (BKK)",
      dropoff: "Hua Hin Resort",
      tripDate,
      tripTime: "11:00",
      vehicle: "comfort_suv",
      amountMinor: 300000,
      expiresAt,
    },
    "owner-1",
    "owner",
  );
  const shared = await crmMod.crmAction("quote_share", { id: createdQuote.id }, "owner-1", "owner");
  const quoteToken = shared.url.split("/").pop();

  const quoteRes = await quotesTokenRoute.POST(
    new Request(`https://waydidi.com/api/quotes/${quoteToken}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://waydidi.com",
        cookie: "wd_ref=sub-creator; wd_ref_sub=quote-wa",
      },
      body: JSON.stringify({
        action: "checkout",
        paymentMethod: "transfer",
        leadName: "Bob Quote",
        leadEmail: "bob.quote@example.com",
        leadPhone: "+66892223333",
        passengers: 2,
        luggage: 2,
      }),
    }),
    { params: Promise.resolve({ token: quoteToken }) },
  );
  assert.equal(quoteRes.status, 200);
  const quoteBody = await quoteRes.json();
  assert.equal(quoteBody.ok, true);

  const quoteBa = await db
    .prepare("SELECT affiliate_id, via, sub_id, commission FROM booking_affiliates WHERE booking_reference = ?")
    .bind(quoteBody.reference)
    .first();
  assert.deepEqual(quoteBa, {
    affiliate_id: "10000000-0000-4000-8000-000000000001",
    via: "chat",
    sub_id: "quote-wa",
    commission: 300,
  });
});

test("Partner Hub /api/partner-hub/tools and auto-synced Content Kit prices", async () => {
  // Auto-synced kit prices include all 8 KIT_DEFAULT_PRICES before any admin override
  const baseKit = await affiliatesMod.kitPrices(db);
  for (const r of partnerKitMod.KIT_ROUTES) {
    assert.ok(baseKit[r.id] > 0, `default price must exist for ${r.id}`);
  }
  await affiliatesMod.saveKitPrices({ "hkt-patong": 1190 }, "Owner", db);
  const adminKitRes = await adminAffiliatesRoute.GET(new Request("https://waydidi.com/api/admin/affiliates?kit=1"));
  assert.equal(adminKitRes.status, 200);
  const adminKitBody = await adminKitRes.json();
  assert.equal(adminKitBody.prices["hkt-patong"], 1190);
  assert.equal(adminKitBody.prices["bkk-city"], partnerKitMod.KIT_DEFAULT_PRICES["bkk-city"]);
  assert.deepEqual(adminKitBody.overrides, { "hkt-patong": 1190 });

  // Partner Hub /api/partner-hub/tools requires auth
  globalThis.__aff2PartnerSession = null;
  const unauthTools = await hubToolsRoute.GET(new Request("https://waydidi.com/api/partner-hub/tools"));
  assert.equal(unauthTools.status, 401);

  // Seed Partner Hub booking with SubID
  await seedBooking("WD-HUB-SUB-1", { status: "completed", total: 2500 });
  const hubPartner = await partnerHubMod.approvedPartnerByRef("wd-andaman8");
  await (
    await partnerHubMod.partnerBookingStatement({
      reference: "WD-HUB-SUB-1",
      partner: hubPartner,
      via: "portal",
      netVehicleFareThb: 2500,
      subId: "lobby-qr",
    })
  ).run();

  globalThis.__aff2PartnerSession = {
    sessionId: "sess-2",
    username: "andaman",
    partner: {
      id: "hub-wave2",
      businessName: "Andaman Boutique Hotel",
      category: "hotel",
      referralCode: "WD-ANDAMAN8",
      commissionPercent: 8,
      discountPercent: 5,
      status: "approved",
      email: "desk@andaman.test",
      phone: "+66812223333",
    },
  };
  const toolsRes = await hubToolsRoute.GET(new Request("https://waydidi.com/api/partner-hub/tools"));
  assert.equal(toolsRes.status, 200);
  const toolsBody = await toolsRes.json();
  assert.equal(toolsBody.ok, true);
  assert.equal(toolsBody.partner.refSlug, "wd-andaman8");
  assert.equal(toolsBody.kitPrices["hkt-patong"], 1190);
  assert.deepEqual(toolsBody.subIds, [{ subId: "lobby-qr", bookings: 1, commissionMinor: 20000 }]);
  globalThis.__aff2PartnerSession = null;
});
