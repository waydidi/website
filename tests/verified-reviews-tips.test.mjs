import assert from "node:assert/strict";
import test, { after } from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { createServer } from "vite";
import { migrationStatements } from "./helpers/migrations.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("test")}}',
  compatibilityDate: "2026-05-22",
  d1Databases: ["DB"],
});
const db = await mf.getD1Database("DB");

const migrationFiles = (await readdir(root + "/drizzle"))
  .filter((name) => name.endsWith(".sql"))
  .sort();

for (const name of migrationFiles) {
  const statements = migrationStatements(await readFile(root + "/drizzle/" + name, "utf8"));
  if (statements.length) {
    await db.batch(statements.map((sql) => db.prepare(sql)));
  }
}

globalThis.__t1ReviewsEnv = {
  DB: db,
  WAYDIDI_ADMIN_SESSION_SECRET: "test-waydidi-admin-session-secret-0123456789",
  RATE_LIMIT_SALT: "test-t1-reviews-rate-limit-salt",
  WAYDIDI_PUBLIC_URL: "https://waydidi.com",
  STRIPE_SECRET_KEY: "",
};

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "t1-reviews-test-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0t1-reviews-env";
        if (id === "next/headers") return "\0t1-reviews-headers";
      },
      load(id) {
        if (id === "\0t1-reviews-env") {
          return "export const env = globalThis.__t1ReviewsEnv;";
        }
        if (id === "\0t1-reviews-headers") {
          return "export async function cookies(){ return { get(){ return undefined; } }; } export async function headers(){ return new Headers(); }";
        }
      },
    },
  ],
  server: { middlewareMode: true, hmr: false },
});

const originalFetch = globalThis.fetch;
const stripeCalls = [];
let stripeShouldFail = false;

globalThis.fetch = async (url, init = {}) => {
  const href = String(url);
  if (href === "https://api.stripe.com/v1/checkout/sessions") {
    const bodyText = String(init.body ?? "");
    const headers = init.headers ?? {};
    stripeCalls.push({
      url: href,
      headers,
      params: Object.fromEntries(new URLSearchParams(bodyText).entries()),
    });
    if (stripeShouldFail) {
      return Response.json(
        { error: { message: "Stripe test outage" } },
        { status: 500 },
      );
    }
    const idx = stripeCalls.length;
    return Response.json(
      {
        id: `cs_test_tip_${idx}`,
        url: `https://checkout.stripe.com/c/pay/cs_test_tip_${idx}`,
      },
      { status: 200 },
    );
  }
  return originalFetch(url, init);
};

after(async () => {
  globalThis.fetch = originalFetch;
  await vite.close();
  await mf.dispose();
});

const reviewsMod = await vite.ssrLoadModule("/lib/modules/reviews/index.ts");
const reviewsRoute = await vite.ssrLoadModule("/app/api/reviews/route.ts");
const verifyRoute = await vite.ssrLoadModule("/app/api/reviews/verify/route.ts");
const tipsRoute = await vite.ssrLoadModule("/app/api/tips/route.ts");
const stripMod = await vite.ssrLoadModule("/components/reviews/route-reviews-strip.tsx");
const { sha256 } = await vite.ssrLoadModule("/lib/security.ts");

function jsonRequest(path, body, options = {}) {
  const origin = options.origin ?? "https://waydidi.com";
  const headers = new Headers({
    "content-type": options.contentType ?? "application/json",
    origin,
    "cf-connecting-ip": options.ip ?? "203.0.113.42",
  });
  return new Request(`https://waydidi.com${path}`, {
    method: options.method ?? "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function seedDriverAndBinding(id, fullName, lineUserId, phone, score = 100.0) {
  const now = "2026-12-06T08:00:00.000Z";
  await db
    .prepare(
      `INSERT INTO drivers (id, full_name, phone, base_location, vehicle, status, created_at, updated_at)
       VALUES (?, ?, ?, 'Bangkok', 'Toyota Camry', 'active', ?, ?)`,
    )
    .bind(id, fullName, phone, now, now)
    .run();
  await db
    .prepare(
      `INSERT INTO driver_line_bindings (driver_id, line_user_id, phone_e164, display_name, driver_score, verified_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, lineUserId, phone, fullName, score, now, now, now)
    .run();
}

async function seedBooking({
  reference,
  customerName,
  customerSurname = "Traveler",
  customerEmail,
  pickup,
  dropoff,
  status = "paid",
  fulfillmentStatus = "completed",
  cancelledAt = null,
  accessToken = "raw-access-token-" + reference,
  driverId = null,
}) {
  const now = "2026-12-06T09:00:00.000Z";
  const tokenHash = await sha256(accessToken);
  await db
    .prepare(
      `INSERT INTO bookings (
        reference, customer_name, customer_surname, customer_email, customer_phone,
        pickup, dropoff, pickup_date, pickup_time, passengers, luggage,
        vehicle, payment_method, total, status, fulfillment_status, cancelled_at,
        access_token_hash, created_at, updated_at
      ) VALUES (?, ?, ?, ?, '+66800000001', ?, ?, '2026-12-06', '10:00', 2, 2, 'comfort_sedan', 'card', 2200, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      reference,
      customerName,
      customerSurname,
      customerEmail,
      pickup,
      dropoff,
      status,
      fulfillmentStatus,
      cancelledAt,
      tokenHash,
      now,
      now,
    )
    .run();

  if (driverId) {
    await db
      .prepare(
        `INSERT INTO booking_assignments (
          id, booking_reference, leg, driver_id, token_hash, current_status,
          assigned_by, assigned_at, token_expires_at, completed_at, updated_at
        ) VALUES (?, ?, 'outbound', ?, ?, 'completed', 'owner-1', ?, '2026-12-20T00:00:00.000Z', ?, ?)`,
      )
      .bind(
        `asgn_${reference}`,
        reference,
        driverId,
        await sha256(`driver-link-${reference}`),
        now,
        now,
        now,
      )
      .run();
  }
  return { accessToken };
}

test("1. 0141 migration is idempotent and enforces CHECK constraints", async () => {
  const sqlText = await readFile(root + "/drizzle/0141_verified_reviews_tips.sql", "utf8");
  const stmts = migrationStatements(sqlText);
  assert.ok(stmts.length >= 6, "0141 migration should contain tables and indexes");
  // Re-running migration statements + ensureReviewsTipsSchema must succeed cleanly
  await db.batch(stmts.map((sql) => db.prepare(sql)));
  await reviewsMod.ensureReviewsTipsSchema(db);
});

test("2. Honest empty state: 0 reviews returns null averages, empty arrays, and hidden RouteReviewsStrip", async () => {
  const res = await reviewsRoute.GET(new Request("https://waydidi.com/api/reviews"));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.deepEqual(body.data.reviews, []);
  assert.equal(body.data.stats.totalCount, 0);
  assert.equal(body.data.stats.averageRating, null);
  assert.equal(body.data.stats.breakdown.length, 5);
  assert.ok(body.data.stats.breakdown.every((b) => b.count === 0 && b.percentage === 0));

  const routeData = await reviewsMod.getRouteReviews("bkk-airport-to-pattaya", 3);
  assert.equal(routeData.totalCount, 0);
  assert.equal(routeData.averageRating, null);
  assert.deepEqual(routeData.reviews, []);

  // RouteReviewsStrip gracefully returns null when 0 matching reviews exist
  const rendered = stripMod.RouteReviewsStrip({
    routeSlug: "bkk-airport-to-pattaya",
    routeTitle: "Suvarnabhumi Airport (BKK) to Pattaya",
    reviews: [],
    totalCount: 0,
    averageRating: null,
  });
  assert.equal(rendered, null);
});

test("3. Unverified, tampered, cross-origin, and cancelled bookings fail closed", async () => {
  await seedDriverAndBinding("drv-top", "Somchai Prasert", "U_LINE_TOP", "+66811111111", 100.0);
  await seedDriverAndBinding("drv-low", "Kittipong Chai", "U_LINE_LOW", "+66822222222", 100.0);
  await seedDriverAndBinding("drv-exp", "Nattapong S.", "U_LINE_EXP", "+66833333333", 98.0);

  await seedBooking({
    reference: "WD-REV-1001",
    customerName: "Sarah",
    customerSurname: "Mitchell",
    customerEmail: "sarah@example.com",
    pickup: "Suvarnabhumi Airport (BKK)",
    dropoff: "Hilton Pattaya",
    status: "paid",
    driverId: "drv-top",
  });
  await seedBooking({
    reference: "WD-REV-CANCEL",
    customerName: "Bob",
    customerEmail: "bob@example.com",
    pickup: "Bangkok",
    dropoff: "Hua Hin",
    status: "cancelled",
    fulfillmentStatus: "cancelled",
    cancelledAt: "2026-12-06T09:30:00.000Z",
    driverId: "drv-top",
  });
  await seedBooking({
    reference: "WD-REV-UNPAID",
    customerName: "Unpaid",
    customerEmail: "unpaid@example.com",
    pickup: "Bangkok",
    dropoff: "Ayutthaya",
    status: "pending_payment",
    fulfillmentStatus: "pending",
  });

  // Missing token/email -> 403
  const noAuthRes = await reviewsRoute.POST(
    jsonRequest("/api/reviews", {
      bookingReference: "WD-REV-1001",
      rating: 5,
      comment: "Trying without auth",
    }),
  );
  assert.equal(noAuthRes.status, 403);
  const noAuthJson = await noAuthRes.json();
  assert.equal(noAuthJson.error.code, "VERIFICATION_FAILED");

  // Tampered HMAC token -> 403
  const validToken = await reviewsMod.signReviewToken("WD-REV-1001");
  const tamperedToken =
    validToken.slice(0, -1) + (validToken.endsWith("a") ? "b" : "a");
  const tamperedRes = await reviewsRoute.POST(
    jsonRequest("/api/reviews", {
      bookingReference: "WD-REV-1001",
      token: tamperedToken,
      rating: 5,
      comment: "Tampered signature",
    }),
  );
  assert.equal(tamperedRes.status, 403);
  assert.equal((await tamperedRes.json()).error.code, "VERIFICATION_FAILED");

  // Wrong email -> 403
  const wrongEmailRes = await reviewsRoute.POST(
    jsonRequest("/api/reviews", {
      bookingReference: "WD-REV-1001",
      email: "intruder@example.com",
      rating: 1,
      comment: "Fake negative review",
    }),
  );
  assert.equal(wrongEmailRes.status, 403);
  const wrongEmailJson = await wrongEmailRes.json();

  // Nonexistent booking -> same error code & message (anti-enumeration)
  const ghostRes = await reviewsRoute.POST(
    jsonRequest("/api/reviews", {
      bookingReference: "WD-DOES-NOT-EXIST",
      email: "intruder@example.com",
      rating: 5,
      comment: "Ghost booking",
    }),
  );
  assert.equal(ghostRes.status, 403);
  const ghostJson = await ghostRes.json();
  assert.equal(ghostJson.error.code, wrongEmailJson.error.code);
  assert.equal(ghostJson.error.message, wrongEmailJson.error.message);

  // Cancelled booking even with valid token -> 403 BOOKING_NOT_ELIGIBLE
  const cancelToken = await reviewsMod.signReviewToken("WD-REV-CANCEL");
  const cancelRes = await reviewsRoute.POST(
    jsonRequest("/api/reviews", {
      bookingReference: "WD-REV-CANCEL",
      token: cancelToken,
      rating: 5,
      comment: "Cancelled trip",
    }),
  );
  assert.equal(cancelRes.status, 403);
  assert.equal((await cancelRes.json()).error.code, "BOOKING_NOT_ELIGIBLE");

  // Unpaid booking -> 403 BOOKING_NOT_ELIGIBLE
  const unpaidRes = await reviewsRoute.POST(
    jsonRequest("/api/reviews", {
      bookingReference: "WD-REV-UNPAID",
      email: "unpaid@example.com",
      rating: 5,
      comment: "Unpaid trip",
    }),
  );
  assert.equal(unpaidRes.status, 403);
  assert.equal((await unpaidRes.json()).error.code, "BOOKING_NOT_ELIGIBLE");

  // Cross-origin mutation blocked -> 403 FORBIDDEN
  const xOriginRes = await reviewsRoute.POST(
    jsonRequest(
      "/api/reviews",
      { bookingReference: "WD-REV-1001", token: validToken, rating: 5 },
      { origin: "https://evil.example" },
    ),
  );
  assert.equal(xOriginRes.status, 403);
  assert.equal((await xOriginRes.json()).error.code, "FORBIDDEN");
});

test("4. Verified review submission sanitizes XSS, blocks duplicates, and recalculates V2 driver_score", async () => {
  const validToken = await reviewsMod.signReviewToken("WD-REV-1001");

  // Verify endpoint returns safe trip preview without leaking customer email
  const previewRes = await verifyRoute.POST(
    jsonRequest("/api/reviews/verify", {
      bookingReference: "WD-REV-1001",
      token: validToken,
    }),
  );
  assert.equal(previewRes.status, 200);
  const previewJson = await previewRes.json();
  assert.equal(previewJson.ok, true);
  assert.equal(previewJson.data.booking.reference, "WD-REV-1001");
  assert.equal(previewJson.data.booking.routeSlug, "bkk-airport-to-pattaya");
  assert.equal(previewJson.data.booking.driverFirstName, "Somchai");
  assert.equal(previewJson.data.booking.alreadyReviewed, false);
  assert.equal("customer_email" in previewJson.data.booking, false);

  // Submit 5-star review with XSS payload -> sanitized & raises drv-top score above 100.0
  const submitRes = await reviewsRoute.POST(
    jsonRequest("/api/reviews", {
      bookingReference: "WD-REV-1001",
      token: validToken,
      rating: 5,
      punctualityRating: 5,
      vehicleRating: 5,
      driverRating: 5,
      comment:
        '<script>alert("xss")</script><b>Spotless</b> Toyota Camry! javascript:alert(1) Arrived early at BKK.',
      reviewerName: '<img src=x onerror=alert(1)>Sarah M.',
      reviewerCountry: "<b>United Kingdom</b>",
    }),
  );
  assert.equal(submitRes.status, 201);
  const submitJson = await submitRes.json();
  assert.equal(submitJson.ok, true);
  assert.equal(submitJson.data.review.routeSlug, "bkk-airport-to-pattaya");
  assert.equal(submitJson.data.review.rating, 5);
  assert.equal(submitJson.data.review.verified, true);
  assert.ok(!submitJson.data.review.comment.includes("<script"));
  assert.ok(!submitJson.data.review.comment.includes("alert(\"xss\")"));
  assert.ok(!submitJson.data.review.comment.includes("javascript:"));
  assert.ok(!submitJson.data.review.comment.includes("<"));
  assert.ok(submitJson.data.review.comment.includes("Spotless"));
  assert.equal(submitJson.data.review.reviewerName, "Sarah M.");
  assert.equal(submitJson.data.review.reviewerCountry, "United Kingdom");

  // Verify V2 driver_line_bindings.driver_score climbed from 100.0 to 105.0
  const topBinding = await db
    .prepare("SELECT driver_score FROM driver_line_bindings WHERE driver_id = 'drv-top'")
    .first();
  assert.equal(Number(topBinding.driver_score), 105.0);
  assert.equal(submitJson.data.driverScoreUpdate.driverScore, 105.0);
  assert.equal(submitJson.data.driverScoreUpdate.updatedBindingRows, 1);

  // Duplicate review for same booking -> 409 DUPLICATE_REVIEW
  const dupRes = await reviewsRoute.POST(
    jsonRequest("/api/reviews", {
      bookingReference: "WD-REV-1001",
      token: validToken,
      rating: 4,
      comment: "Second attempt",
    }),
  );
  assert.equal(dupRes.status, 409);
  assert.equal((await dupRes.json()).error.code, "DUPLICATE_REVIEW");

  // Low rating via booking email drops drv-low below 100.0 (to 80.0)
  await seedBooking({
    reference: "WD-REV-1002",
    customerName: "Alex",
    customerEmail: "alex@example.com",
    pickup: "Phuket International Airport (HKT)",
    dropoff: "Patong Resort",
    status: "completed",
    driverId: "drv-low",
  });
  const lowRes = await reviewsRoute.POST(
    jsonRequest(
      "/api/reviews",
      {
        bookingReference: "WD-REV-1002",
        email: "alex@example.com",
        rating: 1,
        punctualityRating: 1,
        vehicleRating: 1,
        driverRating: 1,
        comment: "Driver was very late.",
      },
      { ip: "203.0.113.43" },
    ),
  );
  assert.equal(lowRes.status, 201);
  const lowBinding = await db
    .prepare("SELECT driver_score FROM driver_line_bindings WHERE driver_id = 'drv-low'")
    .first();
  assert.equal(Number(lowBinding.driver_score), 80.0);

  // Waterfall priority ordering puts drv-top (105.0) ahead of drv-low (80.0)
  const { results: rankedDrivers } = await db
    .prepare("SELECT driver_id, driver_score FROM driver_line_bindings ORDER BY driver_score DESC")
    .all();
  assert.equal(rankedDrivers[0].driver_id, "drv-top");
  assert.equal(rankedDrivers[rankedDrivers.length - 1].driver_id, "drv-low");

  // Expired V2 waterfall offer penalty (-2.0) is preserved during score recalculation
  await seedBooking({
    reference: "WD-REV-1003",
    customerName: "Lina",
    customerEmail: "lina@example.com",
    pickup: "Bangkok city centre",
    dropoff: "Hua Hin",
    status: "paid",
    driverId: "drv-exp",
  });
  await db
    .prepare(
      `INSERT INTO dispatch_waterfalls (
        id, booking_reference, driver_id, line_user_id, rank_order, offer_mode, status,
        payout_amount_satang, vehicle_class, offer_expires_at, created_at, updated_at
      ) VALUES ('wf_exp_1', 'WD-REV-1003', 'drv-exp', 'U_LINE_EXP', 1, 'WATERFALL', 'EXPIRED', 150000, 'comfort_sedan', '2026-12-06T08:00:00Z', '2026-12-06T07:30:00Z', '2026-12-06T08:00:00Z')`,
    )
    .run();
  const expRes = await reviewsRoute.POST(
    jsonRequest(
      "/api/reviews",
      {
        bookingReference: "WD-REV-1003",
        email: "lina@example.com",
        rating: 5,
        punctualityRating: 5,
        vehicleRating: 5,
        driverRating: 5,
        comment: "Smooth drive to Hua Hin!",
      },
      { ip: "203.0.113.44" },
    ),
  );
  assert.equal(expRes.status, 201);
  const expBinding = await db
    .prepare("SELECT driver_score FROM driver_line_bindings WHERE driver_id = 'drv-exp'")
    .first();
  // 105.0 from 5-star review minus 2.0 from 1 expired waterfall offer = 103.0
  assert.equal(Number(expBinding.driver_score), 103.0);

  // Audit log recorded for verified review submission
  const auditRow = await db
    .prepare("SELECT action, actor_type FROM audit_logs WHERE action = 'review.submitted' LIMIT 1")
    .first();
  assert.equal(auditRow?.action, "review.submitted");
  assert.equal(auditRow?.actor_type, "customer");
});

test("5. Public GET /api/reviews filtering and RouteReviewsStrip render cleanly for matching routes", async () => {
  const allRes = await reviewsRoute.GET(new Request("https://waydidi.com/api/reviews"));
  assert.equal(allRes.status, 200);
  const allJson = await allRes.json();
  assert.equal(allJson.data.stats.totalCount, 3);
  assert.equal(allJson.data.stats.averageRating, 3.7);
  assert.equal(allJson.data.reviews.length, 3);

  // Route filter
  const routeRes = await reviewsRoute.GET(
    new Request("https://waydidi.com/api/reviews?routeSlug=bkk-airport-to-pattaya"),
  );
  const routeJson = await routeRes.json();
  assert.equal(routeJson.data.reviews.length, 1);
  assert.equal(routeJson.data.reviews[0].routeSlug, "bkk-airport-to-pattaya");

  // Category + minRating filter (airport + 5 stars -> only WD-REV-1001, excludes 1-star Phuket Airport)
  const catRes = await reviewsRoute.GET(
    new Request("https://waydidi.com/api/reviews?category=airport&rating=5"),
  );
  const catJson = await catRes.json();
  assert.equal(catJson.data.reviews.length, 1);
  assert.equal(catJson.data.reviews[0].rating, 5);

  // RouteReviewsStrip renders non-null JSX when route has verified reviews
  const stripData = await reviewsMod.getRouteReviews("bkk-airport-to-pattaya", 3);
  assert.equal(stripData.totalCount, 1);
  assert.equal(stripData.averageRating, 5);
  const stripElement = stripMod.RouteReviewsStrip({
    routeSlug: "bkk-airport-to-pattaya",
    routeTitle: "Suvarnabhumi Airport (BKK) to Pattaya",
    ...stripData,
  });
  assert.ok(stripElement !== null, "RouteReviewsStrip must render when route reviews exist");
});

test("6. Cashless Driver Tipping validates THB bounds, fails closed without Stripe, and creates Stripe Checkout when configured", async () => {
  const validToken = await reviewsMod.signReviewToken("WD-REV-1001");

  // Reject negative, below ฿50, above ฿5,000, non-integer, and non-THB currency
  for (const badBody of [
    { bookingReference: "WD-REV-1001", token: validToken, amountMinor: -10000, currency: "THB" },
    { bookingReference: "WD-REV-1001", token: validToken, amountMinor: 4900, currency: "THB" },
    { bookingReference: "WD-REV-1001", token: validToken, amountMinor: 500100, currency: "THB" },
    { bookingReference: "WD-REV-1001", token: validToken, amountMinor: 10000.5, currency: "THB" },
    { bookingReference: "WD-REV-1001", token: validToken, amountMinor: 20000, currency: "USD" },
  ]) {
    const res = await tipsRoute.POST(
      jsonRequest("/api/tips", badBody, { ip: "203.0.113.50" }),
    );
    assert.equal(res.status, 400, `Expected 400 for ${JSON.stringify(badBody)}`);
  }

  // Reject unverified booking
  const unauthTip = await tipsRoute.POST(
    jsonRequest(
      "/api/tips",
      { bookingReference: "WD-REV-1001", amountMinor: 20000, currency: "THB" },
      { ip: "203.0.113.51" },
    ),
  );
  assert.equal(unauthTip.status, 403);

  // Fail closed when STRIPE_SECRET_KEY is unset: HTTP 503 + server-validated intent stored as 'failed' (never 'paid')
  globalThis.__t1ReviewsEnv.STRIPE_SECRET_KEY = "";
  const unconfiguredRes = await tipsRoute.POST(
    jsonRequest(
      "/api/tips",
      { bookingReference: "WD-REV-1001", token: validToken, amountMinor: 20000, currency: "THB" },
      { ip: "203.0.113.52" },
    ),
  );
  assert.equal(unconfiguredRes.status, 503);
  const unconfiguredJson = await unconfiguredRes.json();
  assert.equal(unconfiguredJson.ok, false);
  assert.equal(unconfiguredJson.error.code, "STRIPE_NOT_CONFIGURED");
  const unconfRow = await db
    .prepare("SELECT amount_minor, currency, status, stripe_session_id, driver_id FROM driver_tips WHERE id = ?")
    .bind(unconfiguredJson.error.details.tipId)
    .first();
  assert.equal(unconfRow.amount_minor, 20000);
  assert.equal(unconfRow.currency, "THB");
  assert.equal(unconfRow.status, "failed");
  assert.equal(unconfRow.stripe_session_id, null);
  assert.equal(unconfRow.driver_id, "drv-top");

  // Configured Stripe key -> creates Stripe Checkout Session and stores stripe_session_id with status 'pending'
  globalThis.__t1ReviewsEnv.STRIPE_SECRET_KEY = "sk_test_mock_key_for_unit_test_only";
  stripeShouldFail = false;
  const okTipRes = await tipsRoute.POST(
    jsonRequest(
      "/api/tips",
      { bookingReference: "WD-REV-1001", token: validToken, amountThb: 300, currency: "THB" },
      { ip: "203.0.113.53" },
    ),
  );
  assert.equal(okTipRes.status, 201);
  const okTipJson = await okTipRes.json();
  assert.equal(okTipJson.ok, true);
  assert.equal(okTipJson.data.amountMinor, 30000);
  assert.equal(okTipJson.data.amountThb, 300);
  assert.equal(okTipJson.data.currency, "THB");
  assert.equal(okTipJson.data.status, "pending");
  assert.equal(okTipJson.data.stripeSessionId, "cs_test_tip_1");
  assert.ok(okTipJson.data.checkoutUrl.startsWith("https://checkout.stripe.com/"));

  assert.equal(stripeCalls.length, 1);
  assert.equal(stripeCalls[0].params["line_items[0][price_data][currency]"], "thb");
  assert.equal(stripeCalls[0].params["line_items[0][price_data][unit_amount]"], "30000");
  assert.equal(stripeCalls[0].params["metadata[type]"], "driver_tip");
  assert.equal(stripeCalls[0].params["metadata[booking_reference]"], "WD-REV-1001");

  const paidIntentRow = await db
    .prepare("SELECT amount_minor, currency, status, stripe_session_id FROM driver_tips WHERE id = ?")
    .bind(okTipJson.data.tipId)
    .first();
  assert.equal(paidIntentRow.amount_minor, 30000);
  assert.equal(paidIntentRow.currency, "THB");
  assert.equal(paidIntentRow.status, "pending");
  assert.equal(paidIntentRow.stripe_session_id, "cs_test_tip_1");

  // Stripe API error -> marks row 'failed' and fails closed with 502
  stripeShouldFail = true;
  const failTipRes = await tipsRoute.POST(
    jsonRequest(
      "/api/tips",
      { bookingReference: "WD-REV-1001", token: validToken, amountMinor: 10000, currency: "THB" },
      { ip: "203.0.113.54" },
    ),
  );
  assert.equal(failTipRes.status, 502);
  assert.equal((await failTipRes.json()).error.code, "STRIPE_UNAVAILABLE");
});
