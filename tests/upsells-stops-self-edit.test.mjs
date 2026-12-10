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
  compatibilityFlags: ["nodejs_compat"],
  d1Databases: ["DB"],
});
const db = await mf.getD1Database("DB");

const migrationFiles = (await readdir(`${root}/drizzle`)).filter((n) => n.endsWith(".sql")).sort();
for (const name of migrationFiles) {
  const statements = migrationStatements(await readFile(`${root}/drizzle/${name}`, "utf8"))
    .map((sql) => sql.trim())
    .filter(Boolean);
  if (statements.length) {
    await db.batch(statements.map((sql) => db.prepare(sql)));
  }
}

globalThis.__t5Env = { DB: db, RATE_LIMIT_SALT: "test-salt-t5" };
const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
  plugins: [
    {
      name: "t5-test-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0t5-env";
      },
      load(id) {
        if (id === "\0t5-env") return "export const env = globalThis.__t5Env;";
      },
    },
  ],
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__t5Env;
});

const addons = await vite.ssrLoadModule("/lib/addons.ts");
const stopsLib = await vite.ssrLoadModule("/lib/sightseeing-stops-public.ts");
const selfEditLib = await vite.ssrLoadModule("/lib/modules/self-edit/index.ts");
const safeEditRoute = await vite.ssrLoadModule("/app/api/bookings/manage/safe-edit/route.ts");
const upsellsRoute = await vite.ssrLoadModule("/app/api/bookings/[reference]/upsells/route.ts");
const { sha256 } = await vite.ssrLoadModule("/lib/security.ts");

let seq = 0;
async function seedBooking(overrides = {}) {
  const reference = overrides.reference ?? `T5B${String(++seq).padStart(3, "0")}`;
  const rawToken = overrides.token ?? `tok-${reference}-${crypto.randomUUID()}`;
  const tokenHash = await sha256(rawToken);
  const nowIso = new Date().toISOString();
  const futureDate = overrides.pickupDate ?? new Date(Date.now() + 72 * 3_600_000).toISOString().slice(0, 10);
  const pickupTime = overrides.pickupTime ?? "10:00";
  const email = overrides.email ?? "traveller@example.invalid";
  const status = overrides.status ?? "confirmed";
  const total = overrides.total ?? 2400;

  await db
    .prepare(
      `INSERT INTO bookings (
         reference, customer_name, customer_surname, customer_email, customer_phone,
         pickup, dropoff, pickup_date, pickup_time, passengers, luggage,
         flight_number, pickup_instructions, special_requests,
         vehicle, payment_method, total, outbound_total, status,
         payment_status, amount_paid, access_token_hash, created_at, updated_at, booking_version
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    )
    .bind(
      reference,
      "Anya",
      "Chai",
      email,
      "+66812345678",
      overrides.pickup ?? "Suvarnabhumi Airport (BKK)",
      overrides.dropoff ?? "Hua Hin Marriott Resort",
      futureDate,
      pickupTime,
      overrides.passengers ?? 2,
      overrides.luggage ?? 2,
      overrides.flightNumber ?? null,
      overrides.pickupInstructions ?? null,
      overrides.specialRequests ?? null,
      overrides.vehicle ?? "comfort_suv",
      "stripe",
      total,
      total,
      status,
      "paid",
      total,
      tokenHash,
      nowIso,
      nowIso,
    )
    .run();

  return { reference, rawToken, email, futureDate, pickupTime, total };
}

test("migration 0144_upsells_self_service.sql is idempotent and enforces CHECK constraints", async () => {
  const sqlText = await readFile(`${root}/drizzle/0144_upsells_self_service.sql`, "utf8");
  const stmts = migrationStatements(sqlText).map((s) => s.trim()).filter(Boolean);
  // Applying again must succeed cleanly (IF NOT EXISTS).
  await db.batch(stmts.map((s) => db.prepare(s)));

  const seeded = await seedBooking();
  await assert.rejects(
    () =>
      db
        .prepare(
          "INSERT INTO booking_upsell_orders(id,booking_reference,upsell_type,quantity,amount_minor,currency,status,created_at) VALUES(?,?,?,?,?,?,?,?)",
        )
        .bind("bad-type", seeded.reference, "invalid_upsell", 1, 1000, "THB", "requested", new Date().toISOString())
        .run(),
    /CHECK constraint failed/i,
  );
  await assert.rejects(
    () =>
      db
        .prepare(
          "INSERT INTO booking_self_edits(id,booking_reference,field_changed,old_value,new_value,auto_applied,created_at) VALUES(?,?,?,?,?,?,?)",
        )
        .bind("bad-field", seeded.reference, "vehicle", "sedan", "suv", 1, new Date().toISOString())
        .run(),
    /CHECK constraint failed/i,
  );
});

test("lib/addons.ts preserves legacy exports and calculates server-authoritative upsell pricing", () => {
  assert.equal(addons.CHILD_SEAT_THB, 300);
  assert.equal(addons.EXCHANGE_STOP_THB, 300);
  assert.equal(addons.FERRY_HOTEL_THB, 600);
  assert.equal(addons.addonsTotal(2, true, undefined, 1), 1500);

  assert.equal(addons.VIP_FAST_TRACK_THB, 1600);
  assert.equal(addons.VIP_BUGGY_ADDON_THB, 1200);
  assert.equal(addons.THAI_ESIM_THB, 350);
  assert.equal(addons.RETURN_BUNDLE_DISCOUNT_PCT, 10);

  const bkk2WithBuggy = addons.calculateVipFastTrackPricing({ passengers: 2, airport: "BKK", includeBuggy: true });
  assert.equal(bkk2WithBuggy.buggyCount, 1);
  assert.equal(bkk2WithBuggy.totalThb, 4400);
  assert.equal(bkk2WithBuggy.totalMinor, 440000);

  const bkk4WithBuggy = addons.calculateVipFastTrackPricing({ passengers: 4, airport: "BKK", includeBuggy: true });
  assert.equal(bkk4WithBuggy.buggyCount, 2);
  assert.equal(bkk4WithBuggy.totalThb, 8800);

  const hktNoBuggy = addons.calculateVipFastTrackPricing({ passengers: 2, airport: "HKT", includeBuggy: true });
  assert.equal(hktNoBuggy.buggyCount, 0);
  assert.equal(hktNoBuggy.totalThb, 3200);

  const esim3 = addons.calculateThaiEsimPricing(3);
  assert.equal(esim3.totalThb, 1050);
  assert.equal(esim3.totalMinor, 105000);

  const ret = addons.calculateReturnBundlePricing(2400);
  assert.deepEqual(ret, {
    baseFareThb: 2400,
    discountPct: 10,
    discountThb: 240,
    finalFareThb: 2160,
    finalAmountMinor: 216000,
  });

  const href = addons.buildReturnTransferHref({
    pickup: "Suvarnabhumi Airport (BKK)",
    dropoff: "Hua Hin Marriott Resort",
    passengers: 3,
    luggage: 3,
    vehicle: "comfort_suv",
    reference: "A7K9Q2",
  });
  const parsedUrl = new URL(`https://waydidi.com${href}`);
  assert.equal(parsedUrl.searchParams.get("rebook"), "return");
  assert.equal(parsedUrl.searchParams.get("pickup"), "Hua Hin Marriott Resort");
  assert.equal(parsedUrl.searchParams.get("dropoff"), "Suvarnabhumi Airport (BKK)");
  assert.equal(parsedUrl.searchParams.get("returnBundle"), "10");
  assert.equal(parsedUrl.searchParams.get("fromRef"), "A7K9Q2");
});

test("POST/GET /api/bookings/[reference]/upsells enforces CSRF, constant-time token auth, and server pricing", async () => {
  const seeded = await seedBooking({ total: 3000, passengers: 2 });
  const ctx = { params: Promise.resolve({ reference: seeded.reference }) };

  // Cross-origin blocked
  const csrfBlocked = await upsellsRoute.POST(
    new Request(`https://waydidi.com/api/bookings/${seeded.reference}/upsells`, {
      method: "POST",
      headers: { origin: "https://evil.invalid", "content-type": "application/json" },
      body: JSON.stringify({ token: seeded.rawToken, upsellType: "thai_esim", quantity: 1 }),
    }),
    ctx,
  );
  assert.equal(csrfBlocked.status, 403);

  // Client-supplied price fields rejected by strict Zod schema
  const tamperedPrice = await upsellsRoute.POST(
    new Request(`https://waydidi.com/api/bookings/${seeded.reference}/upsells`, {
      method: "POST",
      headers: { origin: "https://waydidi.com", "content-type": "application/json" },
      body: JSON.stringify({ token: seeded.rawToken, upsellType: "thai_esim", quantity: 2, amountMinor: 100 }),
    }),
    ctx,
  );
  assert.equal(tamperedPrice.status, 400);

  // Wrong token fails closed with 403
  const wrongToken = await upsellsRoute.POST(
    new Request(`https://waydidi.com/api/bookings/${seeded.reference}/upsells`, {
      method: "POST",
      headers: { origin: "https://waydidi.com", "content-type": "application/json" },
      body: JSON.stringify({ token: "wrong-token", upsellType: "thai_esim", quantity: 2 }),
    }),
    ctx,
  );
  assert.equal(wrongToken.status, 403);

  // Valid eSIM order computes 2 × 350 = 700 THB (70000 satang) server-side
  const esimRes = await upsellsRoute.POST(
    new Request(`https://waydidi.com/api/bookings/${seeded.reference}/upsells`, {
      method: "POST",
      headers: { origin: "https://waydidi.com", "content-type": "application/json" },
      body: JSON.stringify({ token: seeded.rawToken, upsellType: "thai_esim", quantity: 2 }),
    }),
    ctx,
  );
  assert.equal(esimRes.status, 201);
  const esimBody = await esimRes.json();
  assert.equal(esimBody.order.amountThb, 700);
  assert.equal(esimBody.order.amountMinor, 70000);

  // Valid BKK VIP + buggy order computes 2 × 1600 + 1200 = 4400 THB server-side
  const vipRes = await upsellsRoute.POST(
    new Request(`https://waydidi.com/api/bookings/${seeded.reference}/upsells`, {
      method: "POST",
      headers: { origin: "https://waydidi.com", "content-type": "application/json" },
      body: JSON.stringify({
        token: seeded.rawToken,
        upsellType: "vip_fast_track",
        quantity: 2,
        airport: "BKK",
        includeBuggy: true,
      }),
    }),
    ctx,
  );
  assert.equal(vipRes.status, 201);
  const vipBody = await vipRes.json();
  assert.equal(vipBody.order.amountThb, 4400);
  assert.equal(vipBody.order.amountMinor, 440000);

  // GET returns both persisted orders for valid token and 404 for wrong token
  const listDenied = await upsellsRoute.GET(
    new Request(`https://waydidi.com/api/bookings/${seeded.reference}/upsells?token=nope`),
    ctx,
  );
  assert.equal(listDenied.status, 404);

  const listOk = await upsellsRoute.GET(
    new Request(`https://waydidi.com/api/bookings/${seeded.reference}/upsells?token=${encodeURIComponent(seeded.rawToken)}`),
    ctx,
  );
  assert.equal(listOk.status, 200);
  const listBody = await listOk.json();
  assert.equal(listBody.orders.length, 2);
});

test("sightseeing stops catalog includes all 8 curated Thailand stops and merges published D1 rows safely", async () => {
  const expectedSlugs = [
    "maeklong-railway-market",
    "damnoen-saduak-floating-market",
    "sanctuary-of-truth-pattaya",
    "wat-mahathat-ayutthaya",
    "ancient-city-muang-boran",
    "nong-nooch-tropical-garden",
    "big-buddha-phuket",
    "khao-kheow-open-zoo",
  ];
  assert.equal(stopsLib.CURATED_SIGHTSEEING_STOPS.length, 8);
  for (const slug of expectedSlugs) {
    const stop = stopsLib.CURATED_SIGHTSEEING_STOPS.find((s) => s.slug === slug);
    assert.ok(stop, `missing stop ${slug}`);
    assert.ok(stop.durationMinutes >= 60 && stop.durationMinutes <= 180, `${slug} duration in 1h-3h`);
    assert.ok(stop.extraStopFeeThb >= 600, `${slug} has fixed extra fee`);
    assert.ok(stop.corridors.length >= 2, `${slug} lists corridors`);
    assert.ok(stop.insiderTips.length >= 3, `${slug} has insider timing tips`);
    assert.match(stop.heroImage, /^\/destinations\/[a-z-]+\.webp$/);
    const href = stopsLib.buildStopBookingHref(stop);
    assert.match(href, /^\/\?rebook=again&pickup=/);
    assert.match(href, new RegExp(`stop=${slug}`));
  }

  // Merge D1 published stop rows: overrides matched stop price, appends new stop, blocks javascript: image URL
  const merged = stopsLib.mergePublishedD1Stops(stopsLib.CURATED_SIGHTSEEING_STOPS, [
    {
      id: "offer-maeklong",
      seedKey: "bkk-maeklong-railway",
      name: "Maeklong Railway Market",
      priceMinor: 75000,
      durationMinutes: 90,
      photo: "javascript:alert(1)",
    },
    {
      id: "offer-amphawa",
      name: "Amphawa Evening Floating Market",
      area: "Samut Songkhram / Hua Hin",
      priceMinor: 85000,
      durationMinutes: 120,
      photo: "/destinations/hua-hin.webp",
    },
  ]);

  assert.equal(merged.length, 9);
  const maeklong = merged.find((s) => s.slug === "maeklong-railway-market");
  assert.equal(maeklong.extraStopFeeThb, 750);
  assert.equal(maeklong.durationMinutes, 90);
  assert.equal(maeklong.heroImage, "/destinations/hua-hin.webp", "unsafe javascript: photo rejected");
  assert.equal(maeklong.source, "d1_merged");

  const amphawa = merged.find((s) => s.slug === "amphawa-evening-floating-market");
  assert.ok(amphawa);
  assert.equal(amphawa.extraStopFeeThb, 850);
  assert.equal(amphawa.source, "d1_live");

  // Also test live D1 loadPublicSightseeingStops with active vs inactive rows in route_stop_offers
  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS route_stop_offers (
        id TEXT PRIMARY KEY, attraction_id TEXT NOT NULL, origin_zone_json TEXT NOT NULL,
        destination_zone_json TEXT NOT NULL, bidirectional INTEGER NOT NULL DEFAULT 1,
        price_minor INTEGER NOT NULL, duration_minutes INTEGER NOT NULL,
        active INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0
      )`,
    )
    .run();
  await db
    .prepare(
      `INSERT OR IGNORE INTO attractions(id, name, area, duration_min, status, seed_key, created_at, updated_at)
       VALUES('attr-t5-active', 'Wat Arun Riverside', 'Bangkok', 90, 'active', 'bkk-wat-arun', ?, ?),
             ('attr-t5-draft', 'Hidden Draft Stop', 'Bangkok', 60, 'active', 'bkk-draft', ?, ?)`,
    )
    .bind(nowIso, nowIso, nowIso, nowIso)
    .run();
  await db
    .prepare(
      `INSERT OR REPLACE INTO route_stop_offers(id, attraction_id, origin_zone_json, destination_zone_json, bidirectional, price_minor, duration_minutes, active, sort)
       VALUES('offer-t5-active', 'attr-t5-active', '[]', '[]', 1, 65000, 90, 1, 1),
             ('offer-t5-draft', 'attr-t5-draft', '[]', '[]', 1, 50000, 60, 0, 2)`,
    )
    .run();

  const liveStops = await stopsLib.loadPublicSightseeingStops(db);
  assert.ok(liveStops.some((s) => s.slug === "wat-arun-riverside"));
  assert.equal(liveStops.some((s) => s.slug === "hidden-draft-stop"), false, "inactive D1 drafts are excluded");
});

test("evaluateSafeEdit enforces strict zero-fare whitelist, ±120m shift, >=24h window, and 422 rejections", () => {
  const baseBooking = {
    reference: "SE1001",
    status: "confirmed",
    pickup: "Suvarnabhumi Airport (BKK)",
    dropoff: "Pattaya Hilton",
    pickupDate: "2026-12-20",
    pickupTime: "14:00",
    vehicle: "comfort_suv",
    passengers: 2,
    luggage: 2,
    flightNumber: "TG916",
    pickupInstructions: null,
    specialRequests: null,
    returnDate: null,
    bookingVersion: 1,
  };

  // 30 hours before pickup (2026-12-19T08:00:00+07:00)
  const thirtyHoursBefore = new Date("2026-12-19T08:00:00+07:00");
  // 20 hours before pickup (2026-12-19T18:00:00+07:00)
  const twentyHoursBefore = new Date("2026-12-19T18:00:00+07:00");

  // (a) Flight number + notes + +120m time shift >=24h ahead -> OK
  const okShift = selfEditLib.evaluateSafeEdit(
    baseBooking,
    {
      flightNumber: " tg 917 ",
      pickupNotes: "Meet at Gate 3 with stroller",
      specialRequests: "Cold water please",
      pickupTime: "16:00",
    },
    thirtyHoursBefore,
  );
  assert.equal(okShift.ok, true);
  assert.equal(okShift.nextValues.flightNumber, "TG917");
  assert.equal(okShift.nextValues.pickupTime, "16:00");
  assert.equal(okShift.timeShiftMinutes, 120);
  assert.equal(okShift.changes.length, 4);

  // -120m shift >=24h ahead -> OK
  const okEarlier = selfEditLib.evaluateSafeEdit(baseBooking, { pickupTime: "12:00" }, thirtyHoursBefore);
  assert.equal(okEarlier.ok, true);
  assert.equal(okEarlier.timeShiftMinutes, -120);

  // >120m shift (121m) -> 422 directing to staff review
  const tooFarShift = selfEditLib.evaluateSafeEdit(baseBooking, { pickupTime: "16:01" }, thirtyHoursBefore);
  assert.equal(tooFarShift.ok, false);
  assert.equal(tooFarShift.status, 422);
  assert.equal(tooFarShift.code, "TIME_SHIFT_EXCEEDS_LIMIT");
  assert.equal(tooFarShift.redirectToStaffChangeRequest, true);

  // <24h before pickup -> 422 for time shift
  const tooSoonShift = selfEditLib.evaluateSafeEdit(baseBooking, { pickupTime: "14:30" }, twentyHoursBefore);
  assert.equal(tooSoonShift.ok, false);
  assert.equal(tooSoonShift.status, 422);
  assert.equal(tooSoonShift.code, "PICKUP_TOO_SOON");
  assert.equal(tooSoonShift.redirectToStaffChangeRequest, true);

  // Flight number update STILL permitted even <24h before pickup!
  const flightUpdateLate = selfEditLib.evaluateSafeEdit(baseBooking, { flightNumber: "SQ708" }, twentyHoursBefore);
  assert.equal(flightUpdateLate.ok, true);
  assert.equal(flightUpdateLate.nextValues.flightNumber, "SQ708");

  // Route, vehicle, date, passenger changes -> 422 directing to staff review
  for (const forbidden of [
    { pickup: "Don Mueang Airport (DMK)" },
    { dropoff: "Hua Hin" },
    { vehicle: "luxury_minivan" },
    { pickupDate: "2026-12-21" },
    { passengers: 4 },
  ]) {
    const rejected = selfEditLib.evaluateSafeEdit(baseBooking, forbidden, thirtyHoursBefore);
    assert.equal(rejected.ok, false);
    assert.equal(rejected.status, 422);
    assert.equal(rejected.code, "REQUIRES_STAFF_REVIEW");
    assert.equal(rejected.redirectToStaffChangeRequest, true);
  }

  // Cancelled booking -> 409
  const cancelled = selfEditLib.evaluateSafeEdit(
    { ...baseBooking, status: "cancelled" },
    { flightNumber: "TG999" },
    thirtyHoursBefore,
  );
  assert.equal(cancelled.ok, false);
  assert.equal(cancelled.status, 409);
});

test("POST /api/bookings/manage/safe-edit authenticates fail-closed, updates bookings atomically, and audits booking_self_edits", async () => {
  const future = await seedBooking({
    email: "Guest.Owner@Example.Invalid",
    pickupTime: "14:00",
    total: 2800,
  });

  const post = (body, headers = {}) =>
    safeEditRoute.POST(
      new Request("https://waydidi.com/api/bookings/manage/safe-edit", {
        method: "POST",
        headers: {
          origin: "https://waydidi.com",
          "content-type": "application/json",
          "cf-connecting-ip": "203.0.113.55",
          ...headers,
        },
        body: JSON.stringify(body),
      }),
    );

  // 1. CSRF blocked
  assert.equal((await post({ reference: future.reference, email: future.email, flightNumber: "TG101" }, { origin: "https://attacker.invalid" })).status, 403);

  // 2. Missing auth credentials fails closed with 401
  assert.equal((await post({ flightNumber: "TG101" })).status, 401);
  assert.equal((await post({ reference: future.reference, flightNumber: "TG101" })).status, 401);

  // 3. Mismatched email fails closed with 403 and makes zero DB writes
  const mismatch = await post({ reference: future.reference, email: "other@example.invalid", flightNumber: "TG101" });
  assert.equal(mismatch.status, 403);

  // 4. Valid reference + case-insensitive email auto-applies flight, notes, special requests & +90m time shift with 0 fare change
  const ok = await post({
    reference: future.reference.toLowerCase(),
    email: "guest.owner@example.invalid",
    flightNumber: "tg 917",
    pickupTime: "15:30",
    pickupNotes: "Lobby B near coffee shop",
    specialRequests: "Extra child booster if possible",
  });
  assert.equal(ok.status, 200);
  const okBody = await ok.json();
  assert.equal(okBody.applied, true);
  assert.equal(okBody.fareChangeThb, 0);
  assert.equal(okBody.booking.flightNumber, "TG917");
  assert.equal(okBody.booking.pickupTime, "15:30");
  assert.equal(okBody.booking.bookingVersion, 2);
  assert.equal(okBody.edits.length, 4);

  // Verify DB state & zero fare change
  const row = await db
    .prepare("SELECT flight_number, pickup_instructions, special_requests, pickup_time, total, booking_version FROM bookings WHERE reference = ?")
    .bind(future.reference)
    .first();
  assert.deepEqual(row, {
    flight_number: "TG917",
    pickup_instructions: "Lobby B near coffee shop",
    special_requests: "Extra child booster if possible",
    pickup_time: "15:30",
    total: 2800,
    booking_version: 2,
  });

  const auditRows = await db
    .prepare("SELECT field_changed, old_value, new_value, auto_applied FROM booking_self_edits WHERE booking_reference = ? ORDER BY field_changed")
    .bind(future.reference)
    .all();
  assert.equal(auditRows.results.length, 4);
  assert.ok(auditRows.results.every((r) => r.auto_applied === 1));

  // 5. Route/vehicle/date change rejected cleanly with 422 directing to staff review
  const routeChange = await post({
    reference: future.reference,
    email: "guest.owner@example.invalid",
    dropoff: "Different City Resort",
  });
  assert.equal(routeChange.status, 422);
  const routeBody = await routeChange.json();
  assert.equal(routeBody.redirectToStaffChangeRequest, true);

  // 6. <24h pickup time shift rejected cleanly with 422
  const soonDate = new Date(Date.now() + 6 * 3_600_000 + 7 * 3_600_000).toISOString().slice(0, 10);
  const soonTime = new Date(Date.now() + 6 * 3_600_000 + 7 * 3_600_000).toISOString().slice(11, 16);
  const soon = await seedBooking({ pickupDate: soonDate, pickupTime: soonTime, email: "soon@example.invalid" });
  const soonShift = await post({
    reference: soon.reference,
    email: "soon@example.invalid",
    pickupTime: soonTime === "10:00" ? "10:30" : "10:00",
  });
  assert.equal(soonShift.status, 422);
  assert.equal((await soonShift.json()).redirectToStaffChangeRequest, true);

  // 7. Verified management session cookie authenticates GET & POST and blocks cross-reference tampering
  const sessionToken = `sess-${crypto.randomUUID()}`;
  const nowIso = new Date().toISOString();
  await db
    .prepare(
      "INSERT INTO booking_management_sessions(id, booking_reference, token_hash, expires_at, created_at, last_used_at) VALUES(?, ?, ?, ?, ?, ?)",
    )
    .bind(crypto.randomUUID(), future.reference, await sha256(sessionToken), new Date(Date.now() + 900_000).toISOString(), nowIso, nowIso)
    .run();

  const crossRefDenied = await post(
    { reference: soon.reference, flightNumber: "EK384" },
    { cookie: `waydidi_manage=${sessionToken}` },
  );
  assert.equal(crossRefDenied.status, 403);

  const sessionEdit = await post(
    { flightNumber: "EK384" },
    { cookie: `waydidi_manage=${sessionToken}` },
  );
  assert.equal(sessionEdit.status, 200);
  assert.equal((await sessionEdit.json()).booking.flightNumber, "EK384");

  const getRes = await safeEditRoute.GET(
    new Request("https://waydidi.com/api/bookings/manage/safe-edit", {
      headers: { cookie: `waydidi_manage=${sessionToken}` },
    }),
  );
  assert.equal(getRes.status, 200);
  const getBody = await getRes.json();
  assert.equal(getBody.booking.flightNumber, "EK384");
  assert.ok(getBody.edits.length >= 5);
});

test("UI pages wire upsells, sightseeing stops directory, and manage safe-edit panel cleanly", async () => {
  const [vipPage, stopsPage, stopSlugPage, confClient, managePage] = await Promise.all([
    readFile(`${root}/app/airport-vip-fast-track/page.tsx`, "utf8"),
    readFile(`${root}/app/stops/page.tsx`, "utf8"),
    readFile(`${root}/app/stops/[slug]/page.tsx`, "utf8"),
    readFile(`${root}/app/booking/confirmation/[reference]/confirmation-client.tsx`, "utf8"),
    readFile(`${root}/app/booking/manage/page.tsx`, "utf8"),
  ]);

  assert.match(vipPage, /VIP_FAST_TRACK_THB/);
  assert.match(vipPage, /VIP_BUGGY_ADDON_THB/);
  assert.match(vipPage, /THAI_ESIM_THB/);
  assert.match(vipPage, /RETURN_BUNDLE_DISCOUNT_PCT/);
  assert.match(stopsPage, /loadPublicSightseeingStops/);
  assert.match(stopSlugPage, /Book Transfer with This Stop/);
  assert.match(confClient, /PostBookingUpsellsCard/);
  assert.match(managePage, /ManageBookingHub/);
});
