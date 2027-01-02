import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { createServer } from "vite";
import { migrationStatements } from "./helpers/migrations.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default { fetch() { return new Response("test"); } }',
  compatibilityDate: "2026-05-22",
  d1Databases: ["DB"],
});
const db = await mf.getD1Database("DB");

for (const name of (await readdir(`${root}/drizzle`)).filter((n) => n.endsWith(".sql")).sort()) {
  const statements = migrationStatements(await readFile(`${root}/drizzle/${name}`, "utf8"))
    .map((s) => s.trim())
    .filter(Boolean);
  if (statements.length) await db.batch(statements.map((sql) => db.prepare(sql)));
}

globalThis.__noCashEnv = {
  DB: db,
  RATE_LIMIT_SALT: "test-no-cash-salt",
  WAYDIDI_ADMIN_SESSION_SECRET: "test-no-cash-admin-secret",
};
globalThis.__noCashCustomer = null;

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "remove-website-cash-test-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0nc-env";
        if (id.endsWith("/lib/booking-fulfillment")) return "\0nc-fulfillment";
        if (id.endsWith("/lib/customer-auth")) return "\0nc-customer-auth";
      },
      load(id) {
        if (id === "\0nc-env") return "export const env = globalThis.__noCashEnv;";
        if (id === "\0nc-fulfillment") {
          return 'export async function fulfillBooking() { return { emailStatus: "pending", pdfKey: null }; }';
        }
        if (id === "\0nc-customer-auth") {
          return "export async function customerFromRequest() { return globalThis.__noCashCustomer; }";
        }
      },
    },
  ],
  server: { middlewareMode: true, hmr: false },
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__noCashEnv;
  delete globalThis.__noCashCustomer;
});

const checkoutRoute = await vite.ssrLoadModule("/app/api/checkout/route.ts");
const quoteSummaryRoute = await vite.ssrLoadModule("/app/api/booking/quote-summary/route.ts");
const quotesTokenRoute = await vite.ssrLoadModule("/app/api/quotes/[token]/route.ts");
const crmMod = await vite.ssrLoadModule("/lib/crm.ts");
const paymentMethods = await vite.ssrLoadModule("/lib/payment-methods.ts");
const liveFacts = await vite.ssrLoadModule("/lib/cee/live-facts.ts");

const nowIso = new Date().toISOString();
const pickupDate = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
await db.prepare("UPDATE price_seasons SET active = 0").run();

// Seed one active storefront and one paused storefront
await db
  .prepare(
    "INSERT INTO storefronts (id, slug, name, discount_percent, commission_percent, active, created_at, updated_at) VALUES (?, ?, ?, 10, 8, ?, ?, ?)",
  )
  .bind("sf-active-1", "lobby-kiosk", "Lobby Kiosk", 1, nowIso, nowIso)
  .run();
await db
  .prepare(
    "INSERT INTO storefronts (id, slug, name, discount_percent, commission_percent, active, created_at, updated_at) VALUES (?, ?, ?, 10, 8, ?, ?, ?)",
  )
  .bind("sf-paused-1", "paused-kiosk", "Paused Kiosk", 0, nowIso, nowIso)
  .run();

async function seedFareQuote(fare = 1400) {
  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO fare_quotes (
        id, pickup_place_id, dropoff_place_id, pickup_text, dropoff_text,
        area_id, area_name, distance_meters, duration_seconds,
        vehicle_prices_json, pricing_version, departure_date, departure_time,
        timezone, expires_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      "place-bkk",
      "place-pattaya",
      "Suvarnabhumi Airport",
      "Pattaya Beach",
      "sample-pattaya",
      "Pattaya",
      125000,
      6000,
      JSON.stringify({ economy_sedan: { total: fare, basePrice: fare, distanceSurcharge: 0 } }),
      1,
      pickupDate,
      "10:00",
      "Asia/Bangkok",
      new Date(Date.now() + 1_800_000).toISOString(),
      nowIso,
    )
    .run();
  return id;
}

let seq = 0;
async function postCheckout(extraBody = {}, extraHeaders = {}) {
  seq += 1;
  const body = {
    checkoutAttemptId: crypto.randomUUID(),
    customerName: "Niran",
    customerSurname: `Guest${seq}`,
    customerEmail: `niran${seq}@example.invalid`,
    customerPhone: `+6681222${String(seq).padStart(4, "0")}`,
    pickup: "Suvarnabhumi Airport",
    dropoff: "Pattaya Beach",
    pickupDate,
    pickupTime: "10:00",
    timezone: "Asia/Bangkok",
    passengers: 2,
    luggage: 2,
    vehicle: "economy_sedan",
    childSeats: 0,
    exchangeStop: false,
    oversizedLuggage: false,
    termsAccepted: true,
    paymentMethod: "transfer",
    fareQuoteId: await seedFareQuote(1400),
    ...extraBody,
  };
  const res = await checkoutRoute.POST(
    new Request("https://waydidi.com/api/checkout", {
      method: "POST",
      headers: {
        origin: "https://waydidi.com",
        "content-type": "application/json",
        "cf-connecting-ip": `198.51.100.${(seq % 240) + 1}`,
        ...extraHeaders,
      },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: await res.json() };
}

test("POST /api/checkout rejects public website cash payment (including passive wd_store cookie and inactive storefronts) with 400 CASH_PAYMENT_UNAVAILABLE", async () => {
  // 1) Standard website checkout with cash -> 400 CASH_PAYMENT_UNAVAILABLE
  const webCash = await postCheckout({ paymentMethod: "cash" });
  assert.equal(webCash.status, 400);
  assert.equal(webCash.json.code, "CASH_PAYMENT_UNAVAILABLE");
  assert.match(webCash.json.error, /Wise, Revolut, or Thai bank transfer \/ PromptPay/);

  // 2) Passive wd_store cookie (public website browsing) with cash -> 400 CASH_PAYMENT_UNAVAILABLE
  const cookieCash = await postCheckout(
    { paymentMethod: "cash" },
    { cookie: "wd_store=lobby-kiosk" },
  );
  assert.equal(cookieCash.status, 400);
  assert.equal(cookieCash.json.code, "CASH_PAYMENT_UNAVAILABLE");

  // 3) Unknown or paused explicit store:<slug> with cash -> 400 CASH_PAYMENT_UNAVAILABLE
  const unknownStoreCash = await postCheckout({ source: "store:nonexistent", paymentMethod: "cash" });
  assert.equal(unknownStoreCash.status, 400);
  assert.equal(unknownStoreCash.json.code, "CASH_PAYMENT_UNAVAILABLE");

  const pausedStoreCash = await postCheckout({ source: "store:paused-kiosk", paymentMethod: "cash" });
  assert.equal(pausedStoreCash.status, 400);
  assert.equal(pausedStoreCash.json.code, "CASH_PAYMENT_UNAVAILABLE");

  // 4) Active explicit storefront counter wizard (`source: "store:lobby-kiosk"`) with cash -> 200
  const activeStoreCash = await postCheckout({ source: "store:lobby-kiosk", paymentMethod: "cash" });
  assert.equal(activeStoreCash.status, 200, JSON.stringify(activeStoreCash.json));
  assert.ok(activeStoreCash.json.reference);

  // 5) Card error copy no longer mentions cash to driver
  const cardRes = await postCheckout({ paymentMethod: "card" });
  assert.equal(cardRes.status, 503);
  assert.equal(cardRes.json.code, "ONLINE_PAYMENT_UNAVAILABLE");
  assert.doesNotMatch(cardRes.json.error, /cash to driver/i);
  assert.match(cardRes.json.error, /Wise, Revolut, or Thai bank transfer \/ PromptPay/);
});

test("POST /api/checkout keeps zero-baht free-gift bookings working when customer submits transfer", async () => {
  const customerId = "gift-member-1";
  const expiresAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
  await db
    .prepare(
      "INSERT INTO customers (id, email, created_at, updated_at, last_seen_at) VALUES (?, 'giftmember@example.invalid', ?, ?, ?)",
    )
    .bind(customerId, nowIso, nowIso, nowIso)
    .run();
  await db
    .prepare(
      "INSERT INTO member_gifts (id, customer_id, gift_id, tier, issued_at, expires_at) VALUES ('gift-free-transfer-1', ?, 'airport_transfer', 'platinum', ?, ?)",
    )
    .bind(customerId, nowIso, expiresAt)
    .run();

  globalThis.__noCashCustomer = { customer: { id: customerId, email: "giftmember@example.invalid" } };
  try {
    const freeBooking = await postCheckout({
      paymentMethod: "transfer",
      promoCode: "FREERIDE",
      customerEmail: "giftmember@example.invalid",
    });
    assert.equal(freeBooking.status, 200, JSON.stringify(freeBooking.json));
    const row = await db
      .prepare("SELECT total, payment_method FROM bookings WHERE reference = ?")
      .bind(freeBooking.json.reference)
      .first();
    assert.equal(row?.total, 0);
  } finally {
    globalThis.__noCashCustomer = null;
  }
});

test("POST /api/booking/quote-summary rejects paymentMethod cash with 400 CASH_PAYMENT_UNAVAILABLE", async () => {
  const quoteId = await seedFareQuote(1400);
  const res = await quoteSummaryRoute.POST(
    new Request("https://waydidi.com/api/booking/quote-summary", {
      method: "POST",
      headers: { origin: "https://waydidi.com", "content-type": "application/json" },
      body: JSON.stringify({ outboundQuoteId: quoteId, paymentMethod: "cash" }),
    }),
  );
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.code, "CASH_PAYMENT_UNAVAILABLE");
});

test("POST /api/quotes/[token] rejects cash checkout with 400 CASH_PAYMENT_UNAVAILABLE and accepts transfer", async () => {
  const contactId = "crm-nocash-contact";
  await db
    .prepare(
      "INSERT INTO crm_contacts(id, name, email, phone, notes, language, created_at, updated_at) VALUES(?, 'No Cash Guest', 'nocash@example.invalid', '+66810009999', '', 'en', ?, ?)",
    )
    .bind(contactId, nowIso, nowIso)
    .run();
  await db
    .prepare(
      "INSERT INTO staff_accounts(id, username, email, display_name, password_hash, role, active, created_at) VALUES('owner-nc', 'owner-nc', 'owner-nc@example.invalid', 'Owner', 'hash', 'owner', 1, ?)",
    )
    .bind(nowIso)
    .run();

  const created = await crmMod.crmAction(
    "quote",
    {
      contactId,
      title: "BKK to Pattaya",
      pickup: "Suvarnabhumi Airport",
      dropoff: "Pattaya Hotel",
      tripDate: pickupDate,
      tripTime: "10:00",
      vehicle: "economy_sedan",
      amountMinor: 150000,
      expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    },
    "owner-nc",
    "owner",
  );
  const shared = await crmMod.crmAction("quote_share", { id: created.id }, "owner-nc", "owner");
  const token = shared.url.split("/").pop();

  const cashRes = await quotesTokenRoute.POST(
    new Request(`https://waydidi.com/api/quotes/${token}`, {
      method: "POST",
      headers: { origin: "https://waydidi.com", "content-type": "application/json" },
      body: JSON.stringify({
        action: "checkout",
        paymentMethod: "cash",
        leadName: "No Cash Guest",
        leadEmail: "nocash@example.invalid",
        leadPhone: "+66810009999",
      }),
    }),
    { params: Promise.resolve({ token }) },
  );
  assert.equal(cashRes.status, 400);
  const cashJson = await cashRes.json();
  assert.equal(cashJson.code, "CASH_PAYMENT_UNAVAILABLE");

  // Direct checkoutQuote call also blocks cash defensively
  await assert.rejects(
    () =>
      crmMod.checkoutQuote(
        token,
        {
          paymentMethod: "cash",
          leadName: "No Cash Guest",
          leadEmail: "nocash@example.invalid",
          leadPhone: "+66810009999",
        },
        "https://waydidi.com",
      ),
    (err) => err?.status === 400 && /Cash payment is not available/i.test(err?.message ?? ""),
  );

  // Transfer checkout still succeeds
  const transferRes = await quotesTokenRoute.POST(
    new Request(`https://waydidi.com/api/quotes/${token}`, {
      method: "POST",
      headers: { origin: "https://waydidi.com", "content-type": "application/json" },
      body: JSON.stringify({
        action: "checkout",
        paymentMethod: "transfer",
        leadName: "No Cash Guest",
        leadEmail: "nocash@example.invalid",
        leadPhone: "+66810009999",
      }),
    }),
    { params: Promise.resolve({ token }) },
  );
  assert.equal(transferRes.status, 200);
  const transferJson = await transferRes.json();
  assert.equal(transferJson.ok, true);
  assert.equal(transferJson.mode, "confirmed");
});

test("Historical cash booking helpers remain intact and Cee live-facts no longer advertises cash to driver", () => {
  assert.equal(paymentMethods.isOfflinePayment("cash"), true);
  assert.equal(paymentMethods.collectsCashAtPickup("cash"), true);
  assert.equal(paymentMethods.paymentLabel("cash", "cash_due", 2500), "Pay in cash");
  assert.equal(paymentMethods.paymentLabel("cash", "paid", 2500), "Cash collected");
  assert.equal(paymentMethods.paymentLabel("cash", "cash_due", 0), "Nothing to pay");
  assert.equal(paymentMethods.paymentLabelThai("cash", "cash_due"), "เงินสดวันเดินทาง");

  const paymentFact = liveFacts.LIVE_WAYDIDI_FACTS.find((f) => f.id === "live-why-waydidi-perks-b2b");
  assert.ok(paymentFact);
  assert.doesNotMatch(paymentFact.body, /cash to driver/i);
  assert.match(
    paymentFact.body,
    /Payment & receipts: Wise, Revolut, or Thai bank transfer \/ PromptPay \(online card checkout coming soon\)\. PDF receipts & VAT tax invoices at \/account\/receipts\./,
  );
});
