import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
  plugins: [
    {
      name: "t2-cf-workers-stub",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0t2-cf-env";
      },
      load(id) {
        if (id === "\0t2-cf-env") return "export const env = {};";
      },
    },
  ],
});
after(async () => vite.close());

const aero = await vite.ssrLoadModule("/lib/modules/flight-tracking/aerodatabox.ts");
const tripChat = await vite.ssrLoadModule("/lib/modules/trip-chat/index.ts");
const calendarPass = await vite.ssrLoadModule("/lib/trip-calendar-pass.ts");
const express = await vite.ssrLoadModule("/lib/express-dispatch.ts");

/** Minimal in-memory D1 test double covering bookings, flight_status_cache, and trip_chat_messages. */
function createFakeD1(initialBookings = []) {
  const bookings = initialBookings.map((b) => ({ ...b }));
  const chatMessages = [];
  const flightCache = new Map();
  const executedSql = [];

  const makeStmt = (sql, params = []) => ({
    bind(...values) {
      return makeStmt(sql, values);
    },
    async first() {
      executedSql.push(sql);
      if (/SELECT COUNT\(\*\) AS total\s+FROM trip_chat_messages/i.test(sql)) {
        const [ref, since] = params;
        const total = chatMessages.filter((m) => m.booking_reference === ref && m.created_at >= since).length;
        return { total };
      }
      return null;
    },
    async all() {
      executedSql.push(sql);
      if (/FROM bookings/i.test(sql) && /flight_last_checked_at/i.test(sql)) {
        const [d1, d2, d3, cutoff] = params;
        const dates = new Set([d1, d2, d3]);
        const results = bookings.filter(
          (b) =>
            b.status === "confirmed" &&
            b.flight_number &&
            b.flight_number.trim() !== "" &&
            dates.has(b.pickup_date) &&
            (b.flight_last_checked_at == null || b.flight_last_checked_at <= cutoff),
        );
        return { results };
      }
      if (/FROM trip_chat_messages/i.test(sql)) {
        const [ref] = params;
        const results = chatMessages
          .filter((m) => m.booking_reference === ref)
          .sort((a, b) => a.created_at.localeCompare(b.created_at));
        return { results };
      }
      return { results: [] };
    },
    async run() {
      executedSql.push(sql);
      if (/UPDATE bookings\s+SET flight_status/i.test(sql)) {
        const [status, airline, dep, arr, sched, est, checkedAt, updatedAt, ref] = params;
        const target = bookings.find((b) => b.reference === ref);
        if (target) {
          target.flight_status = status;
          target.flight_airline = airline ?? target.flight_airline;
          target.flight_departure_airport = dep ?? target.flight_departure_airport;
          target.flight_arrival_airport = arr ?? target.flight_arrival_airport;
          target.flight_scheduled_arrival = sched ?? target.flight_scheduled_arrival;
          target.flight_estimated_arrival = est ?? target.flight_estimated_arrival;
          target.flight_last_checked_at = checkedAt;
          target.updated_at = updatedAt;
          return { meta: { changes: 1 } };
        }
        return { meta: { changes: 0 } };
      }
      if (/UPDATE bookings SET flight_last_checked_at/i.test(sql)) {
        const [checkedAt, updatedAt, ref] = params;
        const target = bookings.find((b) => b.reference === ref);
        if (target) {
          target.flight_last_checked_at = checkedAt;
          target.updated_at = updatedAt;
          return { meta: { changes: 1 } };
        }
        return { meta: { changes: 0 } };
      }
      if (/INSERT INTO flight_status_cache/i.test(sql)) {
        flightCache.set(params[0], params);
        return { meta: { changes: 1 } };
      }
      if (/INSERT INTO trip_chat_messages/i.test(sql)) {
        const [id, booking_reference, sender_role, original_lang, original_text, translated_lang, translated_text, created_at] = params;
        chatMessages.push({
          id,
          booking_reference,
          sender_role,
          original_lang,
          original_text,
          translated_lang,
          translated_text,
          created_at,
        });
        return { meta: { changes: 1 } };
      }
      return { meta: { changes: 0 } };
    },
  });

  return {
    bookings,
    chatMessages,
    flightCache,
    executedSql,
    prepare: (sql) => makeStmt(sql),
    batch: async (stmts) => Promise.all(stmts.map((s) => s.run())),
  };
}

// ─── 1. AeroDataBox Flight Tracking ──────────────────────────────────────────

test("normalizeFlightCode normalizes valid IATA/ICAO flight codes and rejects malformed inputs", () => {
  assert.equal(aero.normalizeFlightCode("TG 911"), "TG911");
  assert.equal(aero.normalizeFlightCode("  sq-706 "), "SQ706");
  assert.equal(aero.normalizeFlightCode("FD3001"), "FD3001");
  assert.equal(aero.normalizeFlightCode("EK 384A"), "EK384A");
  assert.equal(aero.normalizeFlightCode("123456"), null);
  assert.equal(aero.normalizeFlightCode("TG911; DROP TABLE bookings"), null);
  assert.equal(aero.normalizeFlightCode(""), null);
  assert.equal(aero.normalizeFlightCode(null), null);
});

test("fetchAeroDataBoxFlight fails closed cleanly when AERODATABOX_KEY is unset", async () => {
  let called = false;
  const result = await aero.fetchAeroDataBoxFlight("TG 911", "2026-12-15", {
    envVars: {},
    fetchImpl: async () => {
      called = true;
      return new Response("[]", { status: 200 });
    },
  });
  assert.equal(called, false);
  assert.deepEqual(result, { ok: false, reason: "not_configured" });
});

test("fetchAeroDataBoxFlight queries RapidAPI with redirect manual, picks Thailand leg, and shifts 120-min free wait", async () => {
  const sampleLegs = [
    {
      status: "Scheduled",
      airline: { name: "Thai Airways International" },
      departure: { airport: { iata: "LHR" } },
      arrival: {
        airport: { iata: "FRA" },
        scheduledTime: { utc: "2026-12-15 01:00Z" },
      },
    },
    {
      status: "EnRoute",
      airline: { name: "Thai Airways International" },
      departure: { airport: { iata: "LHR" } },
      arrival: {
        airport: { iata: "BKK" },
        terminal: "Main",
        scheduledTime: { utc: "2026-12-15 07:20Z" },
        revisedTime: { utc: "2026-12-15 07:42Z" },
      },
    },
  ];

  let capturedUrl = "";
  let capturedInit = null;
  const result = await aero.fetchAeroDataBoxFlight("TG 911", "2026-12-15", {
    envVars: { AERODATABOX_KEY: "test-rapidapi-key-value" },
    scheduledAt: new Date("2026-12-15T06:50:00.000Z"),
    fetchImpl: async (url, init) => {
      capturedUrl = String(url);
      capturedInit = init;
      return new Response(JSON.stringify(sampleLegs), { status: 200 });
    },
  });

  assert.equal(capturedUrl, "https://aerodatabox.p.rapidapi.com/flights/number/TG911/2026-12-15");
  assert.equal(capturedInit.redirect, "manual");
  assert.equal(capturedInit.headers["X-RapidAPI-Key"], "test-rapidapi-key-value");
  assert.equal(result.ok, true);
  assert.equal(result.flight.flightNumber, "TG911");
  assert.equal(result.flight.arrivalAirport, "BKK");
  assert.equal(result.flight.delayMinutes, 22);
  assert.equal(result.flight.status, "delayed");
  assert.equal(result.flight.freeWaitingMinutes, 120);
  assert.equal(result.flight.freeWaitingUntil, "2026-12-15T09:42:00.000Z");
});

test("sweepUpcomingFlights fails closed when key unset, throttles 12h/15m/max10, and deduplicates flights", async () => {
  const now = new Date("2026-12-15T05:00:00.000Z"); // 12:00 BKK

  // 1. Key unset -> skipped cleanly
  const unconfigured = await aero.sweepUpcomingFlights({ DB: createFakeD1() }, { scheduledAt: now });
  assert.equal(unconfigured.ok, true);
  assert.equal(unconfigured.skipped, "not_configured");
  assert.equal(unconfigured.updated, 0);

  // 2. Active sweep with 12 candidate bookings (2 share same flight, 1 too fresh, 1 >12h out, 1 non-airport)
  const db = createFakeD1([
    { reference: "REF001", status: "confirmed", pickup: "Suvarnabhumi Airport (BKK)", pickup_date: "2026-12-15", pickup_time: "14:20", flight_number: "TG 911", flight_last_checked_at: null },
    { reference: "REF002", status: "confirmed", pickup: "Suvarnabhumi Airport (BKK)", pickup_date: "2026-12-15", pickup_time: "14:20", flight_number: "TG911", flight_last_checked_at: "2026-12-15T04:30:00.000Z" },
    { reference: "REF003", status: "confirmed", pickup: "Phuket Airport (HKT)", pickup_date: "2026-12-15", pickup_time: "15:00", flight_number: "SQ 736", flight_last_checked_at: "2026-12-15T04:55:00.000Z" }, // checked 5 min ago -> skipped!
    { reference: "REF004", status: "confirmed", pickup: "Suvarnabhumi Airport (BKK)", pickup_date: "2026-12-16", pickup_time: "10:00", flight_number: "JL 31", flight_last_checked_at: null }, // 22h away -> skipped!
    ...Array.from({ length: 10 }, (_, idx) => ({
      reference: `REF10${idx}`,
      status: "confirmed",
      pickup: "Suvarnabhumi Airport (BKK)",
      pickup_date: "2026-12-15",
      pickup_time: `16:${String(10 + idx).padStart(2, "0")}`,
      flight_number: `EK ${370 + idx}`,
      flight_last_checked_at: null,
    })),
  ]);

  const fetchedUrls = [];
  const summary = await aero.sweepUpcomingFlights(
    { DB: db, AERODATABOX_KEY: "valid-secret-key" },
    {
      db,
      scheduledAt: now,
      fetchImpl: async (url) => {
        fetchedUrls.push(String(url));
        return new Response(
          JSON.stringify([
            {
              status: "Expected",
              airline: { name: "Test Air" },
              departure: { airport: { iata: "SIN" } },
              arrival: {
                airport: { iata: "BKK" },
                scheduledTime: { utc: "2026-12-15 07:20Z" },
                revisedTime: { utc: "2026-12-15 07:35Z" },
              },
            },
          ]),
          { status: 200 },
        );
      },
    },
  );

  assert.equal(summary.ok, true);
  assert.equal(summary.scanned, 10, "capped at max 10 bookings per cron tick");
  assert.equal(summary.updated, 10);
  assert.equal(summary.cachedHits, 1, "REF002 reused TG911 in-tick response");
  assert.equal(fetchedUrls.length, 9, "9 distinct flights fetched for 10 bookings");
  const updatedRef1 = db.bookings.find((b) => b.reference === "REF001");
  assert.equal(updatedRef1.flight_status, "delayed");
  assert.equal(updatedRef1.flight_scheduled_arrival, "2026-12-15T07:20:00.000Z");
  assert.equal(updatedRef1.flight_estimated_arrival, "2026-12-15T07:35:00.000Z");
  assert.equal(updatedRef1.flight_last_checked_at, now.toISOString());
  const untouchedFresh = db.bookings.find((b) => b.reference === "REF003");
  assert.equal(untouchedFresh.flight_status, undefined);
});

// ─── 2. Auto-Translated In-Trip Chat ─────────────────────────────────────────

test("trip-chat detects languages, translates arrival chips deterministically, and persists to D1", async () => {
  assert.equal(tripChat.detectMessageLanguage("Just landed"), "en");
  assert.equal(tripChat.detectMessageLanguage("刚降落"), "zh");
  assert.equal(tripChat.detectMessageLanguage("방금 도착했어요"), "ko");
  assert.equal(tripChat.detectMessageLanguage("только что приземлились"), "ru");
  assert.equal(tripChat.detectMessageLanguage("รออยู่ที่ประตู 3 ครับ"), "th");

  const sanitized = tripChat.sanitizeChatText("  Just\u0000  landed\r\n\r\n\r\nat gate 3!  ");
  assert.equal(sanitized, "Just landed\n\nat gate 3!");

  const db = createFakeD1();
  const msg1 = await tripChat.createTripChatMessage(
    { bookingReference: "abc123", senderRole: "customer", text: "Just landed" },
    { db, envVars: {}, now: () => new Date("2026-12-15T07:43:00.000Z") },
  );
  assert.equal(msg1.bookingReference, "ABC123");
  assert.equal(msg1.originalLang, "en");
  assert.equal(msg1.translatedLang, "th");
  assert.match(msg1.translatedText, /เครื่องเพิ่งลงจอด/);

  const msg2 = await tripChat.createTripChatMessage(
    { bookingReference: "ABC123", senderRole: "customer", text: "在取行李" },
    { db, envVars: {}, now: () => new Date("2026-12-15T07:48:00.000Z") },
  );
  assert.equal(msg2.originalLang, "zh");
  assert.equal(msg2.translatedLang, "th");
  assert.match(msg2.translatedText, /กระเป๋า/);

  const msg3 = await tripChat.createTripChatMessage(
    { bookingReference: "ABC123", senderRole: "customer", text: "Wearing red hat at Gate 4" },
    {
      db,
      translateWithAi: async ({ text, targetLang }) =>
        targetLang === "th" && text.includes("Gate 4") ? "ใส่หมวกสีแดงอยู่ที่ประตู 4 ครับ/ค่ะ" : null,
      now: () => new Date("2026-12-15T07:52:00.000Z"),
    },
  );
  assert.equal(msg3.translatedText, "ใส่หมวกสีแดงอยู่ที่ประตู 4 ครับ/ค่ะ");

  const listed = await tripChat.listTripChatMessages("abc123", { db });
  assert.equal(listed.length, 3);
  assert.deepEqual(
    listed.map((m) => m.originalText),
    ["Just landed", "在取行李", "Wearing red hat at Gate 4"],
  );
});

// ─── 3. One-Tap .ics Calendar, Airport Guides & Web Push Validation ──────────

test("buildTripIcs emits valid RFC 5545 calendar with CRLF, shifted start, meeting point, Trip PIN, and WhatsApp", () => {
  const demo = calendarPass.getDemoTripPassData();
  const ics = calendarPass.buildTripIcs(demo, Date.parse("2026-12-15T07:00:00.000Z"));

  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  assert.match(ics, /VERSION:2\.0\r\n/);
  assert.match(ics, /BEGIN:VEVENT\r\n/);
  assert.match(ics, /UID:waydidi-demo26-outbound@waydidi\.com\r\n/);
  // Estimated arrival 07:42Z > scheduled 07:20Z -> DTSTART shifts to 07:42Z
  assert.match(ics, /DTSTART:20261215T074200Z\r\n/);
  assert.match(ics, /BEGIN:VALARM\r\n/);
  assert.match(ics, /TRIGGER:-PT2H\r\n/);

  // Unfold folded lines to verify description contents cleanly
  const unfolded = ics.replace(/\r\n /g, "");
  assert.match(unfolded, /Level 2 Arrivals/);
  assert.match(unfolded, /Trip PIN \(show to chauffeur\): 4829/);
  assert.match(unfolded, /\+66 63 206 4884/);
  assert.match(unfolded, /TG911/);

  // Every individual RFC 5545 line must respect 75-octet max length
  const encoder = new TextEncoder();
  for (const line of ics.split("\r\n")) {
    assert.ok(encoder.encode(line).length <= 75, `Line exceeded 75 octets: ${line}`);
  }
});

test("resolveAirportMeetingGuide maps Thailand airports and hotel lobbies accurately", () => {
  assert.equal(calendarPass.resolveAirportMeetingGuide({ pickup: "Suvarnabhumi Airport (BKK)" }).airportCode, "BKK");
  assert.equal(calendarPass.resolveAirportMeetingGuide({ pickup: "Don Mueang Airport" }).airportCode, "DMK");
  assert.equal(calendarPass.resolveAirportMeetingGuide({ pickup: "Phuket International Airport (HKT)" }).airportCode, "HKT");
  assert.equal(calendarPass.resolveAirportMeetingGuide({ pickup: "Mandarin Oriental Bangkok" }).airportCode, null);
});

test("PushSubscriptionSchema accepts valid HTTPS subscriptions and blocks HTTP & SSRF targets", () => {
  const validEndpoints = [
    "https://fcm.googleapis.com/fcm/send/example-token-123",
    "https://web.push.apple.com/QG5example",
    "https://updates.push.services.mozilla.com/wpush/v2/example",
  ];
  for (const endpoint of validEndpoints) {
    const valid = calendarPass.PushSubscriptionSchema.safeParse({
      endpoint,
      keys: {
        p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM",
        auth: "tBHItJI5svbpez7KI4CCXg",
      },
    });
    assert.equal(valid.success, true, `Expected valid push endpoint: ${endpoint}`);
  }

  const rejectedEndpoints = [
    "http://fcm.googleapis.com/fcm/send/insecure",
    "https://localhost/push",
    "https://127.0.0.1/push",
    "https://169.254.169.254/latest/meta-data",
    "https://10.0.0.5/internal",
    "https://192.168.1.10/router",
    "https://[fd00::1]/push",
    "https://[::1]/push",
    "javascript:alert(1)",
  ];
  for (const endpoint of rejectedEndpoints) {
    const res = calendarPass.PushSubscriptionSchema.safeParse({
      endpoint,
      keys: {
        p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM",
        auth: "tBHItJI5svbpez7KI4CCXg",
      },
    });
    assert.equal(res.success, false, `Expected endpoint to be rejected: ${endpoint}`);
  }
});

// ─── 4. Express On-Demand 2-Hour SLA (Bangkok / Phuket) ──────────────────────

test("evaluateExpressSla qualifies Bangkok and Phuket 2-hour express windows accurately", () => {
  const bkkExpress = express.evaluateExpressSla({
    pickup: "Suvarnabhumi Airport (BKK)",
    pickupDate: "2026-12-15",
    pickupTime: "15:00",
    now: Date.parse("2026-12-15T13:30:00+07:00"), // 90 min lead
  });
  assert.equal(bkkExpress.eligible, true);
  assert.equal(bkkExpress.zone, "bangkok");
  assert.equal(bkkExpress.tier, "express_2h");
  assert.equal(bkkExpress.slaMinutes, 120);
  assert.equal(bkkExpress.dispatchPriority, "urgent_express");

  const phuketExpress = express.evaluateExpressSla({
    pickup: "Patong Beach Resort, Phuket",
    pickupDate: "2026-12-15",
    pickupTime: "11:00",
    now: Date.parse("2026-12-15T10:15:00+07:00"), // 45 min lead
  });
  assert.equal(phuketExpress.eligible, true);
  assert.equal(phuketExpress.zone, "phuket");
  assert.equal(phuketExpress.tier, "express_2h");

  const overnight = express.evaluateExpressSla({
    pickup: "Bangkok Sukhumvit Soi 11",
    pickupDate: "2026-12-16",
    pickupTime: "02:30",
    now: Date.parse("2026-12-16T01:30:00+07:00"), // 60 min lead during overnight window
  });
  assert.equal(overnight.eligible, false);
  assert.equal(overnight.tier, "overnight_subject_to_fleet");

  const outside = express.evaluateExpressSla({
    pickup: "Chiang Mai Old City",
    pickupDate: "2026-12-15",
    pickupTime: "15:00",
    now: Date.parse("2026-12-15T13:30:00+07:00"),
  });
  assert.equal(outside.eligible, false);
  assert.equal(outside.tier, "outside_zone");

  const tooSoon = express.evaluateExpressSla({
    pickup: "Don Mueang Airport (DMK)",
    pickupDate: "2026-12-15",
    pickupTime: "14:00",
    now: Date.parse("2026-12-15T13:45:00+07:00"), // 15 min lead
  });
  assert.equal(tooSoon.eligible, false);
  assert.equal(tooSoon.tier, "too_soon");
});

// ─── 5. Security, Migration & Worker Integration Contracts ───────────────────

test("D1 migration, worker cron wiring, and API security guards meet all contracts", async () => {
  const migration = await readFile(new URL("../drizzle/0142_flight_tracking_trip_chat.sql", import.meta.url), "utf8");
  assert.match(migration, /CREATE TABLE IF NOT EXISTS trip_chat_messages/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS trip_push_subscriptions/);
  assert.match(migration, /endpoint TEXT NOT NULL UNIQUE/);

  const worker = await readFile(new URL("../worker/index.ts", import.meta.url), "utf8");
  assert.match(worker, /sweepUpcomingFlights/);
  assert.match(worker, /AERODATABOX_KEY\?: string/);

  const messagesRoute = await readFile(new URL("../app/api/trip/[reference]/messages/route.ts", import.meta.url), "utf8");
  assert.match(messagesRoute, /!sameOrigin\(request\) \|\| !isJsonRequest\(request\)/);
  assert.match(messagesRoute, /resolveTripAccess\(request, reference\)/);
  assert.match(messagesRoute, /senderRole:\s*"customer"/);

  const pushRoute = await readFile(new URL("../app/api/trip/[reference]/push-subscribe/route.ts", import.meta.url), "utf8");
  assert.match(pushRoute, /!sameOrigin\(request\) \|\| !isJsonRequest\(request\)/);
  assert.match(pushRoute, /resolveTripAccess\(request, reference\)/);
  assert.match(pushRoute, /PushSubscriptionSchema\.safeParse/);

  const calendarRoute = await readFile(new URL("../app/api/trip/[reference]/calendar/route.ts", import.meta.url), "utf8");
  assert.match(calendarRoute, /resolveTripAccess\(request, reference\)/);
  assert.match(calendarRoute, /text\/calendar; charset=utf-8/);

  // Ensure browser-imported shared modules never pull cloudflare:workers into client bundles
  const calendarPassSource = await readFile(new URL("../lib/trip-calendar-pass.ts", import.meta.url), "utf8");
  assert.equal(/from\s+["']cloudflare:workers["']/.test(calendarPassSource), false);
  assert.equal(
    /import\s+\{[^}]*\}\s+from\s+["']@\/lib\/modules\/flight-tracking\/aerodatabox["']/.test(calendarPassSource),
    false,
    "lib/trip-calendar-pass.ts must only use `import type` from server-only modules",
  );

  // Ensure zero dangerouslySetInnerHTML or redirect:"error" in all owned Track 2 UI & server files
  const ownedFiles = [
    "../lib/modules/flight-tracking/aerodatabox.ts",
    "../lib/modules/trip-chat/index.ts",
    "../lib/trip-calendar-pass.ts",
    "../lib/express-dispatch.ts",
    "../app/api/trip/[reference]/calendar/route.ts",
    "../app/api/trip/[reference]/messages/route.ts",
    "../app/api/trip/[reference]/push-subscribe/route.ts",
    "../app/trip/[reference]/pass/page.tsx",
    "../components/trip/trip-view.tsx",
    "../components/trip/driver-profile-card.tsx",
    "../components/trip/translated-trip-chat.tsx",
  ];
  for (const rel of ownedFiles) {
    const content = await readFile(new URL(rel, import.meta.url), "utf8");
    assert.equal(/dangerouslySetInnerHTML/.test(content), false, `Forbidden dangerouslySetInnerHTML in ${rel}`);
    assert.equal(/redirect\s*:\s*["'`]error["'`]/.test(content), false, `Forbidden redirect:error in ${rel}`);
  }
});
