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
  d1Databases: ["DB", "FRESH_DB"],
});
const db = await mf.getD1Database("DB");
const freshDb = await mf.getD1Database("FRESH_DB");

const migrationFiles = (await readdir(root + "/drizzle"))
  .filter((name) => name.endsWith(".sql"))
  .sort();

for (const name of migrationFiles) {
  const statements = migrationStatements(await readFile(root + "/drizzle/" + name, "utf8"));
  if (statements.length) {
    await db.batch(statements.map((sql) => db.prepare(sql)));
  }
}

// Minimal fresh DB WITHOUT migrations 0160 or 0091 to verify runtime bootstrap idempotency.
await freshDb
  .prepare(
    `CREATE TABLE bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference TEXT NOT NULL UNIQUE,
      customer_name TEXT NOT NULL,
      customer_surname TEXT,
      customer_email TEXT NOT NULL,
      customer_phone TEXT NOT NULL DEFAULT '',
      pickup TEXT NOT NULL,
      dropoff TEXT NOT NULL,
      pickup_date TEXT NOT NULL,
      pickup_time TEXT NOT NULL,
      return_date TEXT,
      return_time TEXT,
      passengers INTEGER NOT NULL DEFAULT 2,
      luggage INTEGER NOT NULL DEFAULT 2,
      vehicle TEXT NOT NULL DEFAULT 'economy_sedan',
      payment_method TEXT NOT NULL DEFAULT 'card',
      payment_status TEXT NOT NULL DEFAULT 'paid',
      refund_status TEXT,
      total INTEGER NOT NULL DEFAULT 1200,
      status TEXT NOT NULL DEFAULT 'completed',
      fulfillment_status TEXT NOT NULL DEFAULT 'completed',
      access_token_hash TEXT NOT NULL DEFAULT 'tok',
      cancelled_at TEXT,
      binned_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
  )
  .run();

const TEST_SECRET = "test-post-trip-review-secret-0123456789abcdef";

globalThis.__ptEnv = {
  DB: db,
  REVIEW_TOKEN_SECRET: TEST_SECRET,
  WAYDIDI_PUBLIC_URL: "https://waydidi.com",
  RESEND_API_KEY: "re_test_key",
  BOOKING_FROM_EMAIL: "Waydidi <bookings@waydidi.com>",
  GOOGLE_BUSINESS_REVIEW_URL: "https://g.page/r/waydidi-test/review",
  TELEGRAM_BOT_TOKEN: "tg-test-token",
  TELEGRAM_CHAT_ID: "-1001234567890",
};
globalThis.__ptAdmin = {
  email: "owner@waydidi.com",
  displayName: "Founder",
  role: "owner",
};

const resendRequests = [];
const telegramRequests = [];
let resendMode = "ok";
let telegramShouldFail = false;

const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const target = String(url);
  if (target === "https://api.resend.com/emails") {
    const headers = new Headers(init.headers);
    const body = JSON.parse(String(init.body ?? "{}"));
    resendRequests.push({
      idempotencyKey: headers.get("Idempotency-Key"),
      body,
    });
    if (resendMode === "network_error") {
      throw new Error("Simulated network timeout");
    }
    if (resendMode === "retryable_429") {
      return new Response(JSON.stringify({ message: "Rate limited" }), {
        status: 429,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ id: `em_${resendRequests.length}` }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }
  if (target.startsWith("https://api.telegram.org/bot")) {
    const body = JSON.parse(String(init.body ?? "{}"));
    telegramRequests.push({ url: target, body });
    if (telegramShouldFail) {
      return new Response(JSON.stringify({ ok: false, description: "Telegram down" }), {
        status: 500,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({ ok: true, result: { message_id: 9000 + telegramRequests.length, chat: { id: -1001234567890 } } }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }
  return originalFetch(url, init);
};

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "post-trip-test-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0pt-env";
        if (id === "@/lib/admin" || id.endsWith("/lib/admin")) return "\0pt-admin";
        if (id === "next/headers") return "\0pt-headers";
      },
      load(id) {
        if (id === "\0pt-env") return "export const env = globalThis.__ptEnv;";
        if (id === "\0pt-admin") return "export async function getWaydidiAdmin(){ return globalThis.__ptAdmin; }";
        if (id === "\0pt-headers") return "export async function cookies(){ return { get(){ return undefined; } }; } export async function headers(){ return new Headers(); }";
      },
    },
  ],
  server: { middlewareMode: true, hmr: false },
});

after(async () => {
  globalThis.fetch = originalFetch;
  await vite.close();
  await mf.dispose();
});

const followupMod = await vite.ssrLoadModule("/lib/post-trip-followup.ts");
const journeyLegsMod = await vite.ssrLoadModule("/lib/journey-legs.ts");
const reviewsSharedMod = await vite.ssrLoadModule("/lib/modules/reviews/shared.ts");
const reviewsMod = await vite.ssrLoadModule("/lib/modules/reviews/index.ts");
const reviewsRoute = await vite.ssrLoadModule("/app/api/reviews/route.ts");
const adminRoute = await vite.ssrLoadModule("/app/api/admin/settings/post-trip-followup/route.ts");
const promoDbMod = await vite.ssrLoadModule("/lib/promo-db.ts");
const affiliateRulesMod = await vite.ssrLoadModule("/lib/affiliate-rules.ts");
const salesToolsMod = await vite.ssrLoadModule("/lib/cee/sales-tools.ts");
const { sha256 } = await vite.ssrLoadModule("/lib/security.ts");

const NOW_ISO = "2026-12-20T12:00:00.000Z";
const NOW = new Date(NOW_ISO);
const hoursAgo = (h) => new Date(NOW.getTime() - h * 3600_000).toISOString();
const daysAgoDate = (d) => new Date(NOW.getTime() + 7 * 3600_000 - d * 86_400_000).toISOString().slice(0, 10);

async function resetDb() {
  resendRequests.length = 0;
  telegramRequests.length = 0;
  resendMode = "ok";
  telegramShouldFail = false;
  globalThis.__ptEnv.REVIEW_TOKEN_SECRET = TEST_SECRET;
  globalThis.__ptEnv.RESEND_API_KEY = "re_test_key";
  globalThis.__ptEnv.BOOKING_FROM_EMAIL = "Waydidi <bookings@waydidi.com>";
  globalThis.__ptEnv.GOOGLE_BUSINESS_REVIEW_URL = "https://g.page/r/waydidi-test/review";
  delete globalThis.__ptEnv.TRIPADVISOR_REVIEW_URL;
  globalThis.__ptEnv.TELEGRAM_BOT_TOKEN = "tg-test-token";
  globalThis.__ptEnv.TELEGRAM_CHAT_ID = "-1001234567890";
  globalThis.__ptAdmin = { email: "owner@waydidi.com", displayName: "Founder", role: "owner" };

  for (const table of [
    "post_trip_followups",
    "trip_reviews",
    "booking_events",
    "promo_redemptions",
    "promo_codes",
    "referral_uses",
    "referral_codes",
    "customer_booking_links",
    "customers",
    "journey_legs",
    "booking_payments",
    "smart_trips",
    "site_settings",
    "bookings",
  ]) {
    await db.prepare(`DELETE FROM ${table}`).run().catch(() => undefined);
  }
}

async function seedBooking(overrides = {}) {
  const ref = overrides.reference ?? `WD${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const updatedAt = overrides.updatedAt ?? hoursAgo(3);
  const pickupDate = overrides.pickupDate ?? daysAgoDate(1);
  const tokenHash = await sha256(overrides.accessToken ?? `raw-secret-${ref}`);
  await db
    .prepare(
      `INSERT INTO bookings (
        reference, customer_name, customer_surname, customer_email, customer_phone,
        pickup, dropoff, pickup_date, pickup_time, return_date, return_time,
        passengers, luggage, vehicle, payment_method, payment_status, refund_status,
        total, status, fulfillment_status, access_token_hash, cancelled_at, binned_at,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      ref,
      overrides.customerName ?? "Sarah",
      overrides.customerSurname ?? "Tan",
      overrides.customerEmail ?? `${ref.toLowerCase()}@gmail.com`,
      overrides.customerPhone ?? "+66812345678",
      overrides.pickup ?? "Suvarnabhumi Airport (BKK)",
      overrides.dropoff ?? "Hilton Pattaya",
      pickupDate,
      overrides.pickupTime ?? "09:00",
      overrides.returnDate ?? null,
      overrides.returnTime ?? null,
      overrides.passengers ?? 2,
      overrides.luggage ?? 2,
      overrides.vehicle ?? "comfort_sedan",
      overrides.paymentMethod ?? "card",
      overrides.paymentStatus ?? "paid",
      overrides.refundStatus ?? null,
      overrides.total ?? 1500,
      overrides.status ?? "completed",
      overrides.fulfillmentStatus ?? "completed",
      tokenHash,
      overrides.cancelledAt ?? null,
      overrides.binnedAt ?? null,
      overrides.createdAt ?? hoursAgo(24),
      updatedAt,
    )
    .run();
  return ref;
}

test("1. Fresh DB bootstrap works without pre-running migrations 0160 or 0091", async () => {
  await followupMod.ensurePostTripFollowupSchema(freshDb);
  await followupMod.ensurePostTripFollowupSchema(freshDb);
  const initial = await followupMod.getPostTripFollowupSetting(freshDb);
  assert.equal(initial.enabled, false);

  await freshDb
    .prepare(
      `INSERT INTO bookings (reference, customer_name, customer_email, pickup, dropoff, pickup_date, pickup_time, status, created_at, updated_at)
       VALUES ('FRESH1', 'Maya', 'maya@gmail.com', 'BKK', 'Pattaya', ?, '09:00', 'completed', ?, ?)`,
    )
    .bind(daysAgoDate(0), hoursAgo(10), hoursAgo(3))
    .run();

  await followupMod.setPostTripFollowupEnabled(true, "Founder", freshDb, NOW_ISO);
  const sentEmails = [];
  const res = await followupMod.sendPostTripFollowups(NOW, {
    db: freshDb,
    envVars: { WAYDIDI_PUBLIC_URL: "https://waydidi.com" },
    sendEmailImpl: async (input) => {
      sentEmails.push(input);
      return { status: "sent", retryable: false, outcomeUnknown: false };
    },
  });
  assert.equal(res.sent, 1);
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].tag, "post-trip-followup-FRESH1");
  assert.equal(sentEmails[0].cta, "Review us on TripAdvisor");
  assert.equal(sentEmails[0].link, reviewsSharedMod.WAYDIDI_TRIPADVISOR_URL);
  assert.doesNotMatch(sentEmails[0].intro, /rate your driver|rate your ride/i);
});

test("2. Default-OFF kill switch sends 0 emails when unset or off", async () => {
  await resetDb();
  await seedBooking({ reference: "OFF001", updatedAt: hoursAgo(4) });

  const resUnset = await followupMod.sendPostTripFollowups(NOW);
  assert.equal(resUnset.sent, 0);
  assert.equal(resUnset.reason, "disabled");
  assert.equal(resendRequests.length, 0);

  await followupMod.setPostTripFollowupEnabled(false, "Founder", db, NOW_ISO);
  const resOff = await followupMod.sendPostTripFollowups(NOW);
  assert.equal(resOff.sent, 0);
  assert.equal(resOff.reason, "disabled");
  assert.equal(resendRequests.length, 0);
});

test("3. Timing windows: 2h wait, 72h backfill cap, and 7-day pickup guard", async () => {
  await resetDb();
  await followupMod.setPostTripFollowupEnabled(true, "Founder", db, NOW_ISO);

  // Completed 90 minutes ago -> too early.
  await seedBooking({ reference: "WIN90M", updatedAt: hoursAgo(1.5), pickupDate: daysAgoDate(0) });
  // Completed 3 hours ago -> eligible and sent.
  await seedBooking({ reference: "WIN3HR", updatedAt: hoursAgo(3), pickupDate: daysAgoDate(0) });
  // Completed 80 hours ago -> exceeds 72h cap.
  await seedBooking({ reference: "WIN80H", updatedAt: hoursAgo(80), pickupDate: daysAgoDate(3) });
  await followupMod.enqueuePostTripFollowup("WIN80H", hoursAgo(80), db);
  // Historic booking from 30 days ago edited 3 hours ago -> blocked by 7d pickup guard.
  await seedBooking({ reference: "OLD30D", updatedAt: hoursAgo(3), pickupDate: daysAgoDate(30) });

  const res = await followupMod.sendPostTripFollowups(NOW);
  assert.equal(res.sent, 1);
  assert.equal(resendRequests.length, 1);
  assert.equal(resendRequests[0].idempotencyKey, "post-trip-followup-WIN3HR");

  const earlyRow = await db.prepare("SELECT status FROM post_trip_followups WHERE booking_reference = 'WIN90M'").first();
  assert.equal(earlyRow.status, "pending");
  const oldRow = await db.prepare("SELECT status FROM post_trip_followups WHERE booking_reference = 'OLD30D'").first();
  assert.equal(oldRow, null, "30-day-old booking should not even be discovered by fallback query");

  // Once 2h have elapsed since WIN90M's admin completion timestamp (+35m -> 2h05m), it sends straight to TripAdvisor.
  const resAfter2h = await followupMod.sendPostTripFollowups(new Date(NOW.getTime() + 35 * 60_000));
  assert.equal(resAfter2h.sent, 1);
  assert.equal(resendRequests.length, 2);
  assert.equal(resendRequests[1].idempotencyKey, "post-trip-followup-WIN90M");
  assert.ok(resendRequests[1].body.html.includes(reviewsSharedMod.WAYDIDI_TRIPADVISOR_URL));
  assert.doesNotMatch(resendRequests[1].body.html, /\/reviews\/submit/i);
});

test("4. Round-trip final-leg guarantee via completeJourney()", async () => {
  await resetDb();
  await followupMod.setPostTripFollowupEnabled(true, "Founder", db, NOW_ISO);

  // Round trip A: outbound completed, return still confirmed -> 0 follow-ups.
  await seedBooking({
    reference: "RTSTAY",
    status: "confirmed",
    pickupDate: daysAgoDate(2),
    returnDate: daysAgoDate(0),
    returnTime: "14:00",
  });
  await journeyLegsMod.completeJourney("RTSTAY", "outbound", "completed");
  const parentA = await db.prepare("SELECT status FROM bookings WHERE reference = 'RTSTAY'").first();
  assert.equal(parentA.status, "confirmed");
  const fA = await db.prepare("SELECT * FROM post_trip_followups WHERE booking_reference = 'RTSTAY'").first();
  assert.equal(fA, null);

  // Round trip B: outbound completed, return no_show -> parent no_show, 0 follow-ups.
  await seedBooking({
    reference: "RTNOSH",
    status: "confirmed",
    pickupDate: daysAgoDate(2),
    returnDate: daysAgoDate(0),
    returnTime: "14:00",
  });
  await journeyLegsMod.completeJourney("RTNOSH", "outbound", "completed");
  await journeyLegsMod.completeJourney("RTNOSH", "return", "no_show");
  const parentB = await db.prepare("SELECT status FROM bookings WHERE reference = 'RTNOSH'").first();
  assert.equal(parentB.status, "no_show");
  const fB = await db.prepare("SELECT * FROM post_trip_followups WHERE booking_reference = 'RTNOSH'").first();
  assert.equal(fB, null);

  // Round trip C: both legs completed -> exactly 1 follow-up enqueued and sent after 2h.
  // completeJourney stamps real wall-clock time, so align pickupDate/returnDate with today's Bangkok date.
  const realToday = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  await seedBooking({
    reference: "RTDONE",
    status: "confirmed",
    pickupDate: realToday,
    returnDate: realToday,
    returnTime: "10:00",
  });
  await journeyLegsMod.completeJourney("RTDONE", "outbound", "completed");
  await journeyLegsMod.completeJourney("RTDONE", "return", "completed");
  const parentC = await db.prepare("SELECT status FROM bookings WHERE reference = 'RTDONE'").first();
  assert.equal(parentC.status, "completed");
  const fC = await db.prepare("SELECT status, completed_at, eligible_at FROM post_trip_followups WHERE booking_reference = 'RTDONE'").first();
  assert.equal(fC.status, "pending");

  // Before 2h elapse past return-leg completion (+90m), cron must NOT send.
  const tooEarly = new Date(Date.parse(fC.completed_at) + 90 * 60_000);
  const resEarly = await followupMod.sendPostTripFollowups(tooEarly);
  assert.equal(resEarly.sent, 0);
  assert.equal(resendRequests.length, 0);

  // Advance clock 2h+5m past fC.completed_at and run cron.
  const later = new Date(Date.parse(fC.completed_at) + 125 * 60_000);
  const res = await followupMod.sendPostTripFollowups(later);
  assert.equal(res.sent, 1);
  assert.equal(resendRequests.length, 1);
  assert.equal(resendRequests[0].idempotencyKey, "post-trip-followup-RTDONE");
  assert.ok(resendRequests[0].body.html.includes(reviewsSharedMod.WAYDIDI_TRIPADVISOR_URL));
  assert.doesNotMatch(resendRequests[0].body.html, /\/reviews\/submit/i);
});

test("5. Exclusions skip cancelled, no_show, binned, test, refunded, invalid email, reviewed, and accepted smart_trips", async () => {
  await resetDb();
  await followupMod.setPostTripFollowupEnabled(true, "Founder", db, NOW_ISO);

  await seedBooking({ reference: "EXC01", status: "cancelled", cancelledAt: hoursAgo(4), updatedAt: hoursAgo(3) });
  await seedBooking({ reference: "EXC02", status: "no_show", updatedAt: hoursAgo(3) });
  await seedBooking({ reference: "EXC03", status: "completed", binnedAt: hoursAgo(3), updatedAt: hoursAgo(3) });
  await seedBooking({ reference: "EXC04", paymentMethod: "test", updatedAt: hoursAgo(3) });
  await seedBooking({ reference: "EXC05", paymentStatus: "refunded", updatedAt: hoursAgo(3) });
  await seedBooking({ reference: "EXC06", refundStatus: "partially_refunded", updatedAt: hoursAgo(3) });
  await seedBooking({ reference: "EXC07", customerEmail: "guest@example.invalid", updatedAt: hoursAgo(3) });
  await seedBooking({ reference: "EXC08", customerEmail: "no-at-sign", updatedAt: hoursAgo(3) });
  await seedBooking({ reference: "EXC09", updatedAt: hoursAgo(3) });
  await seedBooking({ reference: "EXC10", updatedAt: hoursAgo(3) });
  await seedBooking({ reference: "EXC11", updatedAt: hoursAgo(3) });

  // EXC09 already reviewed.
  const b9 = await db.prepare("SELECT id FROM bookings WHERE reference = 'EXC09'").first();
  await db
    .prepare(
      `INSERT INTO trip_reviews (id, booking_id, booking_reference, rating, comment, reviewer_name, verified, published, created_at)
       VALUES ('rev_exc9', ?, 'EXC09', 5, 'Great', 'Sarah', 1, 1, ?)`,
    )
    .bind(b9.id, hoursAgo(2))
    .run();

  // EXC10 linked to accepted smart_trip.
  await db
    .prepare(
      `INSERT INTO smart_trips (id, ref, token, title, trip_date, status, booking_reference, customer_email, created_at, updated_at)
       VALUES ('st10', 'ST-REF-10', 'tok10', 'Day Trip', ?, 'accepted', 'EXC10', 'exc10@gmail.com', ?, ?)`,
    )
    .bind(daysAgoDate(1), hoursAgo(20), hoursAgo(3))
    .run();

  // EXC11 has disputed booking_payment.
  await db
    .prepare(
      `INSERT INTO booking_payments (id, booking_reference, provider, status, dispute_status, amount_expected, amount_paid, created_at, updated_at)
       VALUES ('bp11', 'EXC11', 'stripe', 'paid', 'needs_response', 1500, 1500, ?, ?)`,
    )
    .bind(hoursAgo(10), hoursAgo(3))
    .run();

  // One clean eligible control booking.
  await seedBooking({ reference: "GOOD01", updatedAt: hoursAgo(3) });

  const res = await followupMod.sendPostTripFollowups(NOW);
  assert.equal(res.sent, 1);
  assert.equal(resendRequests.length, 1);
  assert.equal(resendRequests[0].idempotencyKey, "post-trip-followup-GOOD01");
});

test("6. Concurrent atomic claim sends exactly 1 email with deterministic Resend Idempotency-Key and direct TripAdvisor CTA", async () => {
  await resetDb();
  await followupMod.setPostTripFollowupEnabled(true, "Founder", db, NOW_ISO);
  await seedBooking({ reference: "RACE01", accessToken: "SUPER_SECRET_RAW_ACCESS_TOKEN", updatedAt: hoursAgo(3) });

  const [a, b] = await Promise.all([
    followupMod.sendPostTripFollowups(NOW),
    followupMod.sendPostTripFollowups(NOW),
  ]);
  assert.equal(a.sent + b.sent, 1);
  assert.equal(resendRequests.length, 1);
  assert.equal(resendRequests[0].idempotencyKey, "post-trip-followup-RACE01");
  const html = resendRequests[0].body.html;
  assert.ok(html.includes(reviewsSharedMod.WAYDIDI_TRIPADVISOR_URL));
  assert.match(html, /Review us on TripAdvisor/);
  assert.match(html, /Share your experience on TripAdvisor/);
  assert.match(html, /Thanks for traveling with Waydidi, Sarah/);
  assert.doesNotMatch(html, /\/reviews\/submit/i);
  assert.doesNotMatch(html, /rate your driver|rate your ride/i);
  assert.doesNotMatch(html, /SUPER_SECRET_RAW_ACCESS_TOKEN/);
});

test("7. EmailDelivery state machine: pending_configuration, outcomeUnknown (never auto-retried), and retryable max 3 attempts", async () => {
  await resetDb();
  await followupMod.setPostTripFollowupEnabled(true, "Founder", db, NOW_ISO);

  // A. pending_configuration keeps status='pending' with 0 attempts burned.
  await seedBooking({ reference: "CFG001", updatedAt: hoursAgo(3) });
  globalThis.__ptEnv.RESEND_API_KEY = "";
  const cfgRes = await followupMod.sendPostTripFollowups(NOW);
  assert.equal(cfgRes.sent, 0);
  assert.equal(cfgRes.failed, 1);
  const cfgRow = await db.prepare("SELECT status, attempts, last_error FROM post_trip_followups WHERE booking_reference = 'CFG001'").first();
  assert.equal(cfgRow.status, "pending");
  assert.equal(cfgRow.attempts, 0);
  assert.equal(cfgRow.last_error, "email_unconfigured");

  // Restore Resend key and remove CFG001 to isolate B.
  globalThis.__ptEnv.RESEND_API_KEY = "re_test_key";
  await db.prepare("DELETE FROM post_trip_followups WHERE booking_reference = 'CFG001'").run();
  await db.prepare("DELETE FROM bookings WHERE reference = 'CFG001'").run();

  // B. outcomeUnknown marks 'outcome_unknown' and never auto-retries.
  await seedBooking({ reference: "UNK001", updatedAt: hoursAgo(3) });
  resendMode = "network_error";
  await followupMod.sendPostTripFollowups(NOW);
  const unkRow = await db.prepare("SELECT status, attempts FROM post_trip_followups WHERE booking_reference = 'UNK001'").first();
  assert.equal(unkRow.status, "outcome_unknown");
  assert.equal(unkRow.attempts, 1);

  resendMode = "ok";
  const countBefore = resendRequests.length;
  await followupMod.sendPostTripFollowups(new Date(NOW.getTime() + 60 * 60_000));
  assert.equal(resendRequests.length, countBefore, "outcome_unknown must never auto-retry");

  // C. retryable 429 retries up to 3 attempts then stops in 'failed'.
  await seedBooking({ reference: "RTY001", updatedAt: hoursAgo(3) });
  resendMode = "retryable_429";
  await followupMod.sendPostTripFollowups(NOW);
  let rty = await db.prepare("SELECT status, attempts FROM post_trip_followups WHERE booking_reference = 'RTY001'").first();
  assert.equal(rty.status, "failed_retryable");
  assert.equal(rty.attempts, 1);

  await followupMod.sendPostTripFollowups(new Date(NOW.getTime() + 35 * 60_000));
  rty = await db.prepare("SELECT status, attempts FROM post_trip_followups WHERE booking_reference = 'RTY001'").first();
  assert.equal(rty.status, "failed_retryable");
  assert.equal(rty.attempts, 2);

  await followupMod.sendPostTripFollowups(new Date(NOW.getTime() + 70 * 60_000));
  rty = await db.prepare("SELECT status, attempts FROM post_trip_followups WHERE booking_reference = 'RTY001'").first();
  assert.equal(rty.status, "failed");
  assert.equal(rty.attempts, 3);

  const countAt3 = resendRequests.length;
  await followupMod.sendPostTripFollowups(new Date(NOW.getTime() + 120 * 60_000));
  assert.equal(resendRequests.length, countAt3, "failed after 3 attempts must not retry");
});

test("8. Unset REVIEW_TOKEN_SECRET does not block TripAdvisor sends, and TRIPADVISOR_REVIEW_URL override validates https://", async () => {
  await resetDb();
  await followupMod.setPostTripFollowupEnabled(true, "Founder", db, NOW_ISO);
  await seedBooking({ reference: "SEC001", updatedAt: hoursAgo(3) });
  await seedBooking({ reference: "SEC002", updatedAt: hoursAgo(0.5), pickupDate: daysAgoDate(0) });
  globalThis.__ptEnv.REVIEW_TOKEN_SECRET = "";
  globalThis.__ptEnv.WAYDIDI_ADMIN_SESSION_SECRET = "";
  globalThis.__ptEnv.RATE_LIMIT_SALT = "";

  assert.equal(reviewsMod.hasConfiguredReviewSecret(globalThis.__ptEnv), false);

  // Invalid non-https override falls back to verified WAYDIDI_TRIPADVISOR_URL.
  globalThis.__ptEnv.TRIPADVISOR_REVIEW_URL = "http://insecure.example/review";
  assert.equal(
    followupMod.resolveTripadvisorReviewUrl(globalThis.__ptEnv),
    reviewsSharedMod.WAYDIDI_TRIPADVISOR_URL,
  );

  // Valid https:// override is honored for both automated cron sends and previews.
  const customTaUrl = "https://www.tripadvisor.com/UserReviewEdit-g293916-d34547135-Waydidi.html";
  globalThis.__ptEnv.TRIPADVISOR_REVIEW_URL = `  ${customTaUrl}  `;
  assert.equal(followupMod.resolveTripadvisorReviewUrl(globalThis.__ptEnv), customTaUrl);

  const preview = await followupMod.previewFollowupEmail("SEC001");
  assert.equal(preview.ok, true);
  assert.equal(preview.reviewPath, customTaUrl);
  assert.ok(preview.htmlPreview.includes(customTaUrl));
  assert.doesNotMatch(preview.htmlPreview, /\/reviews\/submit/i);

  const res = await followupMod.sendPostTripFollowups(NOW);
  assert.equal(res.sent, 1);
  assert.equal(resendRequests.length, 1);
  assert.ok(resendRequests[0].body.html.includes(customTaUrl));
  assert.doesNotMatch(resendRequests[0].body.html, /\/reviews\/submit/i);

  // Manual send_now also succeeds without REVIEW_TOKEN_SECRET.
  delete globalThis.__ptEnv.TRIPADVISOR_REVIEW_URL;
  const manual = await followupMod.sendManualFollowupNow("SEC002", "owner@waydidi.com");
  assert.equal(manual.ok, true);
  assert.equal(resendRequests.length, 2);
  assert.ok(resendRequests[1].body.html.includes(reviewsSharedMod.WAYDIDI_TRIPADVISOR_URL));
  assert.doesNotMatch(resendRequests[1].body.html, /\/reviews\/submit/i);
});

test("9. Member vs Guest code isolation, caps, atomic redemption guard, AI chat validation, and passive affiliate drop", async () => {
  await resetDb();
  await followupMod.setPostTripFollowupEnabled(true, "Founder", db, NOW_ISO);

  // Seed member customer + linked booking.
  await db
    .prepare(
      `INSERT INTO customers (id, email, name, phone, created_at, updated_at)
       VALUES ('cust_mem1', 'anna@gmail.com', 'Anna', '+66899991111', ?, ?)`,
    )
    .bind(hoursAgo(100), hoursAgo(100))
    .run();
  await seedBooking({ reference: "MEM001", customerName: "Anna", customerEmail: "anna@gmail.com", updatedAt: hoursAgo(3) });
  await db
    .prepare("INSERT INTO customer_booking_links (booking_reference, customer_id, created_at) VALUES ('MEM001', 'cust_mem1', ?)")
    .bind(hoursAgo(24))
    .run();

  // Seed guest booking (NOT in customer_booking_links, even if same email shouldn't link; use distinct guest email).
  await seedBooking({ reference: "GST001", customerName: "Tom", customerEmail: "tom@gmail.com", customerPhone: "+66888882222", updatedAt: hoursAgo(3) });

  const sent = await followupMod.sendPostTripFollowups(NOW);
  assert.equal(sent.sent, 2);

  // Verify promo_codes remains strictly EMPTY (0 guest rows leaked!).
  const promoCount = await db.prepare("SELECT COUNT(*) AS cnt FROM promo_codes").first();
  assert.equal(promoCount.cnt, 0);

  const memRow = await db.prepare("SELECT referral_code, referral_kind FROM post_trip_followups WHERE booking_reference = 'MEM001'").first();
  assert.equal(memRow.referral_kind, "member_friend");
  assert.match(memRow.referral_code, /^FRIEND/);

  // Member self-referral stays blocked.
  const selfCheck = await promoDbMod.checkPromo({
    code: memRow.referral_code,
    total: 1200,
    serviceType: "transfer",
    vehicle: "economy_sedan",
    email: "anna@gmail.com",
    customerId: "cust_mem1",
  });
  assert.equal(selfCheck.ok, false);

  const gstRow = await db.prepare("SELECT id, referral_code, referral_kind, referral_expires_at FROM post_trip_followups WHERE booking_reference = 'GST001'").first();
  assert.equal(gstRow.referral_kind, "guest_share");
  assert.match(gstRow.referral_code, /^RIDE[A-HJ-NP-Z2-9]{8}$/);

  // bestCoupon() for an unrelated shopper MUST NOT see the guest code.
  const best = await promoDbMod.bestCoupon({
    total: 1200,
    serviceType: "transfer",
    vehicle: "economy_sedan",
    email: "stranger@gmail.com",
    phone: "+66877773333",
    customerId: null,
  });
  assert.equal(best, null);

  // AI chat sales-tools validates RIDE... code accurately.
  const aiCheck = await salesToolsMod.listActivePromos({ code: gstRow.referral_code });
  assert.equal(aiCheck.checkedCode?.valid, true);
  assert.equal(aiCheck.checkedCode?.code, gstRow.referral_code);

  // Min fare (< 500) rejected.
  const tooLow = await promoDbMod.checkPromo({
    code: gstRow.referral_code,
    total: 450,
    serviceType: "transfer",
    vehicle: "economy_sedan",
    email: "tom@gmail.com",
  });
  assert.equal(tooLow.ok, false);

  // Guest can use on their own repeat ride (>= 500) -> ฿100 off.
  const validUse = await promoDbMod.checkPromo({
    code: gstRow.referral_code,
    total: 1200,
    serviceType: "transfer",
    vehicle: "economy_sedan",
    email: "tom@gmail.com",
    phone: "+66888882222",
  });
  assert.equal(validUse.ok, true);
  assert.equal(validUse.discount, 100);
  assert.equal(validUse.finalTotal, 1100);
  assert.equal(validUse.promo.id, `posttrip:${gstRow.id}`);

  // Passive ?ref= link attribution dropped when posttrip: code is applied.
  assert.equal(affiliateRulesMod.shouldDropPassiveLinkForReferral(validUse.promo.id, "link"), true);
  assert.equal(affiliateRulesMod.shouldDropPassiveLinkForReferral(validUse.promo.id, "code"), false);

  // Save 1st redemption atomically via promoRedemptionStatement, then verify 2nd use by same email/phone fails!
  const b1 = await seedBooking({ reference: "USE001", customerEmail: "tom@gmail.com", customerPhone: "+66888882222", status: "confirmed" });
  await promoDbMod
    .promoRedemptionStatement({
      promoId: validUse.promo.id,
      code: gstRow.referral_code,
      bookingReference: b1,
      customerEmail: "tom@gmail.com",
      customerPhone: "+66888882222",
      customerId: null,
      originalTotal: 1200,
      discount: 100,
      finalTotal: 1100,
      createdAt: NOW_ISO,
    })
    .run();

  const repeatCheck = await promoDbMod.checkPromo({
    code: gstRow.referral_code,
    total: 1200,
    serviceType: "transfer",
    vehicle: "economy_sedan",
    email: "tom@gmail.com",
    phone: "+66888882222",
  });
  assert.equal(repeatCheck.ok, false);

  // Atomic SQL guard rejects a concurrent 2nd write by the same customer with PROMO_LIMIT_ERROR.
  const bDup = await seedBooking({ reference: "USEDUP", customerEmail: "tom@gmail.com", customerPhone: "+66888882222", status: "confirmed" });
  await assert.rejects(
    promoDbMod
      .promoRedemptionStatement({
        promoId: validUse.promo.id,
        code: gstRow.referral_code,
        bookingReference: bDup,
        customerEmail: "tom@gmail.com",
        customerPhone: "+66888882222",
        customerId: null,
        originalTotal: 1200,
        discount: 100,
        finalTotal: 1100,
        createdAt: NOW_ISO,
      })
      .run(),
    promoDbMod.PROMO_LIMIT_ERROR,
  );

  // 4 more distinct friends redeem (reaching max_uses = 5 total).
  for (let i = 2; i <= 5; i++) {
    const ref = await seedBooking({ reference: `USE00${i}`, customerEmail: `friend${i}@gmail.com`, customerPhone: `+6681000000${i}`, status: "confirmed" });
    await promoDbMod
      .promoRedemptionStatement({
        promoId: validUse.promo.id,
        code: gstRow.referral_code,
        bookingReference: ref,
        customerEmail: `friend${i}@gmail.com`,
        customerPhone: `+6681000000${i}`,
        customerId: null,
        originalTotal: 1200,
        discount: 100,
        finalTotal: 1100,
        createdAt: NOW_ISO,
      })
      .run();
  }

  // 6th unique customer rejected both in checkPromo and in atomic SQL guard.
  const sixthCheck = await promoDbMod.checkPromo({
    code: gstRow.referral_code,
    total: 1200,
    serviceType: "transfer",
    vehicle: "economy_sedan",
    email: "friend6@gmail.com",
    phone: "+66810000006",
  });
  assert.equal(sixthCheck.ok, false);

  const b6 = await seedBooking({ reference: "USE006", customerEmail: "friend6@gmail.com", customerPhone: "+66810000006", status: "confirmed" });
  await assert.rejects(
    promoDbMod
      .promoRedemptionStatement({
        promoId: validUse.promo.id,
        code: gstRow.referral_code,
        bookingReference: b6,
        customerEmail: "friend6@gmail.com",
        customerPhone: "+66810000006",
        customerId: null,
        originalTotal: 1200,
        discount: 100,
        finalTotal: 1100,
        createdAt: NOW_ISO,
      })
      .run(),
    promoDbMod.PROMO_LIMIT_ERROR,
  );

  // Expired code rejected.
  await db
    .prepare("UPDATE post_trip_followups SET referral_expires_at = '2020-01-01T00:00:00.000Z' WHERE booking_reference = 'GST001'")
    .run();
  const expiredCheck = await promoDbMod.checkPromo({
    code: gstRow.referral_code,
    total: 1200,
    serviceType: "transfer",
    vehicle: "economy_sedan",
    email: "fresh@gmail.com",
  });
  assert.equal(expiredCheck.ok, false);
  assert.match(expiredCheck.reason, /expired/i);
});

test("10. Low-rating (1-3★) sends HTML-escaped zero-PII Telegram alert & dedupes; 4-5★ mints on-demand code & skips cron", async () => {
  await resetDb();
  await followupMod.setPostTripFollowupEnabled(true, "Founder", db, NOW_ISO);

  // Low rating (2★) via POST /api/reviews.
  await seedBooking({
    reference: "LOW001",
    customerName: "Alex & <Bob>",
    customerEmail: "private.email@gmail.com",
    customerPhone: "+66891234567",
    updatedAt: hoursAgo(3),
  });
  const lowToken = await reviewsMod.signReviewToken("LOW001", { envVars: globalThis.__ptEnv });
  const lowRes = await reviewsRoute.POST(
    new Request("https://waydidi.com/api/reviews", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://waydidi.com",
        "cf-connecting-ip": "203.0.113.10",
      },
      body: JSON.stringify({
        bookingReference: "LOW001",
        token: lowToken,
        rating: 2,
        punctualityRating: 2,
        vehicleRating: 3,
        driverRating: 2,
        comment: "Driver was late & <a href='evil'>link</a>",
        reviewerName: "Alex & Co",
      }),
    }),
  );
  assert.equal(lowRes.status, 201);
  const lowJson = await lowRes.json();
  assert.equal(lowJson.data.postReview.referralCode, null, "1-3★ must not expose referral code");
  assert.equal(telegramRequests.length, 1);
  const tgText = telegramRequests[0].body.text;
  assert.match(tgText, /LOW TRIP REVIEW/);
  assert.match(tgText, /LOW001/);
  assert.match(tgText, /Alex &amp; Co/);
  assert.doesNotMatch(tgText, /private\.email@gmail\.com/);
  assert.doesNotMatch(tgText, /\+66891234567/);
  assert.doesNotMatch(tgText, new RegExp(lowToken));

  // Dedupe: calling notifyLowRatingReviewTelegram again for same reviewId sends 0 extra messages.
  const sentAgain = await followupMod.notifyLowRatingReviewTelegram({
    reviewId: lowJson.data.review.id,
    bookingReference: "LOW001",
    rating: 2,
    punctualityRating: 2,
    vehicleRating: 3,
    driverRating: 2,
    routeLabel: "BKK to Pattaya",
    driverFirstName: "Somchai",
    reviewerName: "Alex",
    comment: "Late",
    nowIso: NOW_ISO,
  });
  assert.equal(sentAgain, false);
  assert.equal(telegramRequests.length, 1);

  // Telegram failure must NEVER fail the customer's 201 review submission.
  telegramShouldFail = true;
  await seedBooking({ reference: "LOW002", updatedAt: hoursAgo(3) });
  const low2Token = await reviewsMod.signReviewToken("LOW002", { envVars: globalThis.__ptEnv });
  const low2Res = await reviewsRoute.POST(
    new Request("https://waydidi.com/api/reviews", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://waydidi.com",
        "cf-connecting-ip": "203.0.113.11",
      },
      body: JSON.stringify({
        bookingReference: "LOW002",
        token: low2Token,
        rating: 1,
        comment: "Issue",
      }),
    }),
  );
  assert.equal(low2Res.status, 201);
  telegramShouldFail = false;

  // High rating (5★) early reviewer gets on-demand code immediately, sends 0 Telegram alerts, and cron skips email!
  const tgCountBeforeHigh = telegramRequests.length;
  await seedBooking({ reference: "HIGH01", updatedAt: hoursAgo(3) });
  const highToken = await reviewsMod.signReviewToken("HIGH01", { envVars: globalThis.__ptEnv });
  const highRes = await reviewsRoute.POST(
    new Request("https://waydidi.com/api/reviews", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://waydidi.com",
        "cf-connecting-ip": "203.0.113.12",
      },
      body: JSON.stringify({
        bookingReference: "HIGH01",
        token: highToken,
        rating: 5,
        comment: "Smooth ride!",
      }),
    }),
  );
  assert.equal(highRes.status, 201);
  const highJson = await highRes.json();
  assert.match(highJson.data.postReview.referralCode, /^RIDE[A-HJ-NP-Z2-9]{8}$/);
  assert.equal(highJson.data.postReview.referralKind, "guest_share");
  assert.equal(highJson.data.postReview.googleReviewUrl, "https://g.page/r/waydidi-test/review");
  assert.equal(telegramRequests.length, tgCountBeforeHigh, "4-5★ must not trigger low-rating alert");

  // Cron must skip HIGH01, LOW001, LOW002 because they are already reviewed.
  const cronRes = await followupMod.sendPostTripFollowups(NOW);
  assert.equal(cronRes.sent, 0);
  assert.equal(resendRequests.length, 0);
});

test("11. Owner-only Admin API RBAC, origin/JSON guards, toggle, preview (no-op), and send_now idempotency", async () => {
  await resetDb();
  await seedBooking({ reference: "ADM001", updatedAt: hoursAgo(0.5), pickupDate: daysAgoDate(0) });

  // Unauthenticated & non-owner roles get 403.
  for (const staff of [
    null,
    { email: "ops@waydidi.com", displayName: "Ops", role: "operations" },
    { email: "fin@waydidi.com", displayName: "Fin", role: "finance" },
    { email: "sup@waydidi.com", displayName: "Sup", role: "support" },
    { email: "ed@waydidi.com", displayName: "Ed", role: "editor" },
  ]) {
    globalThis.__ptAdmin = staff;
    const getRes = await adminRoute.GET();
    assert.equal(getRes.status, 403);
    assert.equal(getRes.headers.get("cache-control"), "no-store");
    const postRes = await adminRoute.POST(
      new Request("https://waydidi.com/api/admin/settings/post-trip-followup", {
        method: "POST",
        headers: { origin: "https://waydidi.com", "content-type": "application/json" },
        body: JSON.stringify({ action: "toggle", on: true }),
      }),
    );
    assert.equal(postRes.status, 403);
  }

  // Owner restored: cross-origin and non-JSON POST blocked with 403.
  globalThis.__ptAdmin = { email: "owner@waydidi.com", displayName: "Founder", role: "owner" };
  const xOrigin = await adminRoute.POST(
    new Request("https://waydidi.com/api/admin/settings/post-trip-followup", {
      method: "POST",
      headers: { origin: "https://evil.example", "content-type": "application/json" },
      body: JSON.stringify({ action: "toggle", on: true }),
    }),
  );
  assert.equal(xOrigin.status, 403);

  const nonJson = await adminRoute.POST(
    new Request("https://waydidi.com/api/admin/settings/post-trip-followup", {
      method: "POST",
      headers: { origin: "https://waydidi.com", "content-type": "text/plain" },
      body: "action=toggle",
    }),
  );
  assert.equal(nonJson.status, 403);

  // GET returns toggle=false, readiness booleans, stats, and recent.
  const initialGet = await adminRoute.GET();
  assert.equal(initialGet.status, 200);
  const initialData = await initialGet.json();
  assert.equal(initialData.enabled, false);
  assert.deepEqual(initialData.readiness, {
    emailConfigured: true,
    tripadvisorConfigured: true,
    reviewSecretConfigured: true,
    googleReviewConfigured: true,
    telegramConfigured: true,
  });
  assert.equal(initialData.stats.last30d.sent, 0);
  assert.equal(initialData.stats.allTime.sent, 0);

  // Preview is strictly read-only (0 emails sent, 0 rows written) and shows live TripAdvisor destination.
  const prevRes = await adminRoute.POST(
    new Request("https://waydidi.com/api/admin/settings/post-trip-followup", {
      method: "POST",
      headers: { origin: "https://waydidi.com", "content-type": "application/json" },
      body: JSON.stringify({ action: "preview", bookingReference: "ADM001" }),
    }),
  );
  assert.equal(prevRes.status, 200);
  const prevData = await prevRes.json();
  assert.equal(prevData.bookingReference, "ADM001");
  assert.equal(prevData.reviewPath, reviewsSharedMod.WAYDIDI_TRIPADVISOR_URL);
  assert.match(prevData.htmlPreview, /Review us on TripAdvisor/);
  assert.ok(prevData.htmlPreview.includes(reviewsSharedMod.WAYDIDI_TRIPADVISOR_URL));
  assert.doesNotMatch(prevData.htmlPreview, /Rate your ride|rate your driver|\/reviews\/submit/i);
  assert.equal(resendRequests.length, 0);
  const countAfterPreview = await db.prepare("SELECT COUNT(*) AS cnt FROM post_trip_followups").first();
  assert.equal(countAfterPreview.cnt, 0);

  // send_now works even while cron toggle is OFF (overrides 2h wait), links to TripAdvisor, then returns 409 on 2nd call.
  const send1 = await adminRoute.POST(
    new Request("https://waydidi.com/api/admin/settings/post-trip-followup", {
      method: "POST",
      headers: { origin: "https://waydidi.com", "content-type": "application/json" },
      body: JSON.stringify({ action: "send_now", bookingReference: "ADM001" }),
    }),
  );
  assert.equal(send1.status, 200);
  const send1Data = await send1.json();
  assert.equal(send1Data.ok, true);
  assert.match(send1Data.referralCode, /^RIDE[A-HJ-NP-Z2-9]{8}$/);
  assert.equal(resendRequests.length, 1);
  assert.ok(resendRequests[0].body.html.includes(reviewsSharedMod.WAYDIDI_TRIPADVISOR_URL));
  assert.match(resendRequests[0].body.html, /Review us on TripAdvisor/);
  assert.doesNotMatch(resendRequests[0].body.html, /\/reviews\/submit|rate your driver|rate your ride/i);

  const send2 = await adminRoute.POST(
    new Request("https://waydidi.com/api/admin/settings/post-trip-followup", {
      method: "POST",
      headers: { origin: "https://waydidi.com", "content-type": "application/json" },
      body: JSON.stringify({ action: "send_now", bookingReference: "ADM001" }),
    }),
  );
  assert.equal(send2.status, 409);
  assert.equal(resendRequests.length, 1);

  // Toggle ON persists and reflects in GET.
  const toggleOn = await adminRoute.POST(
    new Request("https://waydidi.com/api/admin/settings/post-trip-followup", {
      method: "POST",
      headers: { origin: "https://waydidi.com", "content-type": "application/json" },
      body: JSON.stringify({ action: "toggle", on: true }),
    }),
  );
  assert.equal(toggleOn.status, 200);

  const afterGet = await adminRoute.GET();
  const afterData = await afterGet.json();
  assert.equal(afterData.enabled, true);
  assert.equal(afterData.updatedBy, "Founder");
  assert.equal(afterData.stats.allTime.sent, 1);
  assert.equal(afterData.recent.length, 1);
  assert.equal(afterData.recent[0].bookingReference, "ADM001");

  // Unconfigured Resend returns 503 on send_now.
  await seedBooking({ reference: "ADM002", updatedAt: hoursAgo(1), pickupDate: daysAgoDate(0) });
  globalThis.__ptEnv.RESEND_API_KEY = "";
  const noEmail = await adminRoute.POST(
    new Request("https://waydidi.com/api/admin/settings/post-trip-followup", {
      method: "POST",
      headers: { origin: "https://waydidi.com", "content-type": "application/json" },
      body: JSON.stringify({ action: "send_now", bookingReference: "ADM002" }),
    }),
  );
  assert.equal(noEmail.status, 503);
});
