import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { createServer } from "vite";
import { migrationStatements } from "./helpers/migrations.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default { fetch() { return new Response("ok"); } }',
  compatibilityDate: "2026-05-22",
  d1Databases: ["DB"],
});
const d1 = await mf.getD1Database("DB");

// Apply every real D1 migration in order, including 0160_trip_package_variants_and_addons.sql.
const migrationFiles = (await readdir(`${root}/drizzle`))
  .filter((n) => n.endsWith(".sql"))
  .sort();
assert.ok(
  migrationFiles.includes("0160_trip_package_variants_and_addons.sql"),
  "Migration 0160 must exist in drizzle/",
);
for (const name of migrationFiles) {
  const statements = migrationStatements(await readFile(`${root}/drizzle/${name}`, "utf8"))
    .map((s) => s.trim())
    .filter(Boolean);
  if (statements.length) await d1.batch(statements.map((s) => d1.prepare(s)));
}

globalThis.__tripArchEnv = {
  DB: d1,
  RATE_LIMIT_SALT: "test-trip-arch-salt",
  WAYDIDI_PUBLIC_URL: "https://waydidi.com",
};

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true, hmr: false },
  plugins: [
    {
      name: "trip-arch-cf-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0trip-arch-env";
      },
      load(id) {
        if (id === "\0trip-arch-env") return "export const env = globalThis.__tripArchEnv;";
      },
    },
  ],
});

// Second Vite SSR server with a stubbed enabled Pay Solutions provider to prove the online rail end-to-end.
const paysoEnabledVite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true, hmr: false },
  plugins: [
    {
      name: "trip-arch-payso-enabled",
      enforce: "pre",
      resolveId(id) {
        const norm = id.replaceAll("\\", "/");
        if (norm === "cloudflare:workers") return "\0trip-arch-env2";
        if (norm === "@/lib/payments/payso-provider" || norm.endsWith("/lib/payments/payso-provider") || norm.endsWith("/lib/payments/payso-provider.ts")) {
          return "\0trip-arch-payso-stub";
        }
      },
      load(id) {
        if (id === "\0trip-arch-env2") return "export const env = globalThis.__tripArchEnv;";
        if (id === "\0trip-arch-payso-stub") {
          return `
            export const paysoPaymentProvider = {
              name: "payso",
              enabled: true,
              async createPayment(input) {
                const mode = globalThis.__tripArchPaysoMode ?? "ok";
                if (mode === "throw") {
                  throw new Error("PAYSO_UPSTREAM_TIMEOUT");
                }
                if (mode === "invalid") {
                  return {
                    provider: "payso",
                    sessionId: "",
                    status: "pending",
                    providerStatus: "pending",
                    checkoutUrl: "",
                    amountMinor: input.total * 100,
                    currency: "thb",
                    bookingReference: input.reference,
                  };
                }
                return {
                  provider: "payso",
                  sessionId: "payso_sess_" + input.reference,
                  status: "pending",
                  providerStatus: "pending",
                  checkoutUrl: "https://payso.example/pay/" + input.reference,
                  amountMinor: input.total * 100,
                  currency: "thb",
                  bookingReference: input.reference,
                };
              },
              async retrievePayment() { throw new Error("unused"); },
              async refundPayment() { throw new Error("unused"); },
              async retrieveRefund() { throw new Error("unused"); },
              async verifyWebhook() { throw new Error("unused"); },
            };
          `;
        }
      },
    },
  ],
});

after(async () => {
  await Promise.all([vite.close(), paysoEnabledVite.close(), mf.dispose()]);
  delete globalThis.__tripArchEnv;
  delete globalThis.__tripArchPaysoMode;
});

const {
  bookingSchema,
  fromPrice,
  packageBySlug,
  packageMonthAvailability,
  packageSchema,
  PackageSelectionError,
  quotePackage,
  savePackage,
} = await vite.ssrLoadModule("/lib/packages.ts");
const { markTripPaid } = await vite.ssrLoadModule("/lib/trip-booking.ts");
const { GET: availabilityGet } = await vite.ssrLoadModule("/app/api/packages/[slug]/availability/route.ts");
const { POST: packagePost } = await vite.ssrLoadModule("/app/api/packages/[slug]/route.ts");
const { POST: paysoEnabledPackagePost } = await paysoEnabledVite.ssrLoadModule("/app/api/packages/[slug]/route.ts");
const { WHATSAPP_URL } = await vite.ssrLoadModule("/lib/contact.ts");

// Seed realistic attractions (Monday closed + holiday blackout) and two templates in D1.
const NOW = "2026-12-26T00:00:00.000Z";
const closedMondayAttractionId = "grand-palace-test";
const openEveryDayAttractionId = "wat-arun-test";
const templateHalfDayId = "tpl-bkk-half-day";
const templateFullDayId = "tpl-bkk-full-day";

await d1
  .prepare(
    `INSERT INTO suppliers (id, name, kind, created_at, updated_at)
     VALUES ('secret-supplier-001', 'Secret Supplier Co', 'attraction', ?, ?)`,
  )
  .bind(NOW, NOW)
  .run();

await d1
  .prepare(
    `INSERT INTO attractions (
      id, name, customer_name, area, latitude, longitude, category,
      open_time, close_time, closed_days_json, duration_min, arrival_buffer_min,
      internal_notes, supplier_id, programs_json, exceptions_json, status, published, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 1, ?, ?)`,
  )
  .bind(
    closedMondayAttractionId,
    "Grand Palace Internal Name",
    "Grand Palace",
    "Bangkok",
    13.75,
    100.4913,
    "temple",
    "08:30",
    "15:30",
    JSON.stringify([1]), // Closed Mondays (UTC weekday 1)
    120,
    0,
    "SECRET_SUPPLIER_COST_500_THB",
    "secret-supplier-001",
    "[]",
    JSON.stringify([{ from: "2027-06-15", to: "2027-06-15", closed: true, note: "Royal ceremony" }]),
    NOW,
    NOW,
  )
  .run();

await d1
  .prepare(
    `INSERT INTO attractions (
      id, name, customer_name, area, latitude, longitude, category,
      open_time, close_time, closed_days_json, duration_min, arrival_buffer_min,
      programs_json, exceptions_json, status, published, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 1, ?, ?)`,
  )
  .bind(
    openEveryDayAttractionId,
    "Wat Arun",
    "Wat Arun",
    "Bangkok",
    13.7437,
    100.4888,
    "temple",
    "08:00",
    "18:00",
    "[]",
    90,
    0,
    "[]",
    "[]",
    NOW,
    NOW,
  )
  .run();

const halfDayStops = JSON.stringify([
  {
    id: "stop-1",
    kind: "attraction",
    name: "Grand Palace",
    attractionId: closedMondayAttractionId,
    lat: 13.75,
    lng: 100.4913,
    durationMin: 120,
    priority: "must",
  },
]);
const fullDayStops = JSON.stringify([
  {
    id: "stop-a",
    kind: "attraction",
    name: "Wat Arun",
    attractionId: openEveryDayAttractionId,
    lat: 13.7437,
    lng: 100.4888,
    durationMin: 90,
    priority: "must",
  },
]);

for (const [id, ref, token, title, hours, stops] of [
  [templateHalfDayId, "TP-TPL1A", "AAAAAAAAAAAAAAAAAAAA", "Bangkok Royal Half Day", 5, halfDayStops],
  [templateFullDayId, "TP-TPL2B", "BBBBBBBBBBBBBBBBBBBB", "Bangkok Riverside Full Day", 8, fullDayStops],
]) {
  await d1
    .prepare(
      `INSERT INTO smart_trips (
        id, ref, token, status, title, area, start_time, pickup_text, pickup_lat, pickup_lng,
        duration_hours, adults, children, bags, vehicle, language, stops_json,
        transport_price, fees_total, discount, total, is_template, template_name,
        created_by, created_at, updated_at
      ) VALUES (?, ?, ?, 'draft', ?, 'Bangkok', '09:00', 'Bangkok Hotel', 13.7466, 100.5347, ?, 2, 0, 2, 'economy_sedan', 'en', ?, 2500, 0, 0, 2500, 1, ?, 'seed', ?, ?)`,
    )
    .bind(id, ref, token, title, hours, stops, title, NOW, NOW)
    .run();
}

// Legacy package inserted without variants_json / addons_json columns (proving migration 0160 defaults).
await d1
  .prepare(
    `INSERT INTO trip_packages (
      id, slug, city, template_id, name, kind, summary, start_times_json, prices_json,
      min_notice_hours, published, sort_order, created_at, updated_at
    ) VALUES ('pkg-legacy', 'legacy-bangkok-tour', 'bangkok', ?, 'Legacy Bangkok Tour', 'half_day', 'Classic tour', '["09:00"]', '{"economy_sedan":2600,"comfort_suv":3200}', 24, 1, 1, ?, ?)`,
  )
  .bind(templateHalfDayId, NOW, NOW)
  .run();

// Unpublished package for 404 checks.
await d1
  .prepare(
    `INSERT INTO trip_packages (
      id, slug, city, template_id, name, kind, start_times_json, prices_json,
      min_notice_hours, published, sort_order, created_at, updated_at
    ) VALUES ('pkg-draft', 'draft-secret-tour', 'bangkok', ?, 'Draft Secret Tour', 'half_day', '["09:00"]', '{"economy_sedan":2000}', 24, 0, 2, ?, ?)`,
  )
  .bind(templateHalfDayId, NOW, NOW)
  .run();

// Multi-variant + add-ons package saved through savePackage + packageSchema.
const multiPkgInput = packageSchema.parse({
  slug: "bangkok-royal-experience",
  city: "bangkok",
  templateId: templateHalfDayId,
  name: "Bangkok Royal & Riverside Tour",
  kind: "full_day",
  summary: "Private driver tour with flexible options.",
  highlights: ["Private A/C car", "Flexible pace"],
  included: ["Private driver", "Fuel and tolls"],
  excluded: ["Lunch"],
  startTimes: ["08:30", "09:30"],
  prices: { economy_sedan: 3200, comfort_suv: 3900, premium_minivan: 4800 },
  variants: [
    {
      id: "half-day-palace",
      label: "Half Day Royal Palace",
      summary: "5-hour morning tour",
      durationLabel: "5 hours",
      templateId: templateHalfDayId,
      startTimes: ["08:30", "10:00"],
      prices: { economy_sedan: 2400, comfort_suv: 3100, premium_minivan: 4100 },
      maxPassengers: 6,
    },
    {
      id: "full-day-riverside",
      label: "Full Day Riverside",
      summary: "8-hour all-day tour",
      durationLabel: "8 hours",
      templateId: templateFullDayId,
      startTimes: ["09:00"],
      prices: { economy_sedan: 3600, comfort_suv: 4300, premium_minivan: 5200 },
    },
  ],
  addons: [
    {
      id: "english-guide",
      label: "Licensed English-speaking guide",
      description: "Full tour commentary",
      priceThb: 1800,
      pricingMode: "per_car",
      maxQty: 1,
    },
    {
      id: "river-lunch",
      label: "Riverside Thai lunch set",
      priceThb: 450,
      pricingMode: "per_person",
      maxQty: 2,
    },
  ],
  minNoticeHours: 24,
  published: true,
  sortOrder: 0,
});
await savePackage(multiPkgInput);

let ipCounter = 1;
const nextIp = () => `203.0.113.${(ipCounter++ % 250) + 1}`;
function jsonPost(slug, body) {
  return new Request(`https://waydidi.com/api/packages/${slug}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://waydidi.com",
      "cf-connecting-ip": nextIp(),
      "user-agent": "trip-arch-test",
    },
    body: JSON.stringify(body),
  });
}

test("migration 0160 keeps legacy packages backwards-compatible and fromPrice reads base + variant prices", async () => {
  const legacy = await packageBySlug("legacy-bangkok-tour");
  assert.ok(legacy);
  assert.deepEqual(legacy.variants, []);
  assert.deepEqual(legacy.addons, []);
  assert.equal(fromPrice(legacy), 2600);

  const multi = await packageBySlug("bangkok-royal-experience");
  assert.ok(multi);
  assert.equal(multi.variants.length, 2);
  assert.equal(multi.addons.length, 2);
  assert.equal(fromPrice(multi), 2400, "fromPrice must pick lowest positive price across base & variants");

  // Legacy quote works without variantId or addons
  const res = await packagePost(
    jsonPost("legacy-bangkok-tour", {
      date: "2027-06-16", // Wednesday (open)
      startTime: "09:00",
      pickupText: "Mandarin Oriental Bangkok",
      adults: 2,
      children: 0,
      vehicle: "economy_sedan",
    }),
    { params: Promise.resolve({ slug: "legacy-bangkok-tour" }) },
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.vehicleTotal, 2600);
  assert.equal(data.addonsTotal, 0);
  assert.equal(data.total, 2600);
  assert.equal(data.variantId, null);
  assert.deepEqual(data.selectedAddons, []);
});

test("GET /api/packages/[slug]/availability enforces closures, minNotice, variant times, 400/404, no-store, and zero internal leaks", async () => {
  // 404 for unknown & unpublished packages
  const notFound = await availabilityGet(
    new Request("https://waydidi.com/api/packages/does-not-exist/availability?month=2027-06", {
      headers: { "cf-connecting-ip": nextIp() },
    }),
    { params: Promise.resolve({ slug: "does-not-exist" }) },
  );
  assert.equal(notFound.status, 404);
  assert.equal(notFound.headers.get("cache-control"), "no-store");

  const draftRes = await availabilityGet(
    new Request("https://waydidi.com/api/packages/draft-secret-tour/availability?month=2027-06", {
      headers: { "cf-connecting-ip": nextIp() },
    }),
    { params: Promise.resolve({ slug: "draft-secret-tour" }) },
  );
  assert.equal(draftRes.status, 404);

  // 400 for invalid month or unknown variantId
  const badMonth = await availabilityGet(
    new Request("https://waydidi.com/api/packages/bangkok-royal-experience/availability?month=2027-13", {
      headers: { "cf-connecting-ip": nextIp() },
    }),
    { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
  );
  assert.equal(badMonth.status, 400);

  const badVariant = await availabilityGet(
    new Request("https://waydidi.com/api/packages/bangkok-royal-experience/availability?month=2027-06&variantId=nope", {
      headers: { "cf-connecting-ip": nextIp() },
    }),
    { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
  );
  assert.equal(badVariant.status, 400);

  // Valid month for half-day-palace (Grand Palace closed Mondays + 2027-06-15 blackout)
  const resHalf = await availabilityGet(
    new Request("https://waydidi.com/api/packages/bangkok-royal-experience/availability?month=2027-06&variantId=half-day-palace", {
      headers: { "cf-connecting-ip": nextIp() },
    }),
    { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
  );
  assert.equal(resHalf.status, 200);
  assert.equal(resHalf.headers.get("cache-control"), "no-store");
  const rawHalfText = await resHalf.text();
  assert.doesNotMatch(rawHalfText, /SECRET_SUPPLIER_COST|secret-supplier-001|supplierId|internalNotes/i);
  const half = JSON.parse(rawHalfText);
  assert.equal(half.month, "2027-06");
  assert.equal(half.days.length, 30);

  // 2027-06-07 is a Monday (closedDays: [1])
  const monday = half.days.find((d) => d.date === "2027-06-07");
  assert.equal(monday.available, false);
  assert.match(monday.reason, /Grand Palace is closed/i);
  assert.deepEqual(monday.startTimes, []);

  // 2027-06-15 is a Tuesday blackout exception
  const blackout = half.days.find((d) => d.date === "2027-06-15");
  assert.equal(blackout.available, false);
  assert.match(blackout.reason, /Grand Palace is closed/i);

  // 2027-06-16 is an open Wednesday -> variant startTimes ["08:30", "10:00"]
  const openWed = half.days.find((d) => d.date === "2027-06-16");
  assert.equal(openWed.available, true);
  assert.deepEqual(openWed.startTimes, ["08:30", "10:00"]);

  // Full-day variant uses templateFullDayId (Wat Arun open every day) with startTimes ["09:00"]
  const resFull = await availabilityGet(
    new Request("https://waydidi.com/api/packages/bangkok-royal-experience/availability?month=2027-06&variantId=full-day-riverside", {
      headers: { "cf-connecting-ip": nextIp() },
    }),
    { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
  );
  assert.equal(resFull.status, 200);
  const full = await resFull.json();
  const mondayFull = full.days.find((d) => d.date === "2027-06-07");
  assert.equal(mondayFull.available, true);
  assert.deepEqual(mondayFull.startTimes, ["09:00"]);

  // Deterministic minNoticeHours check using fixed nowMs (2027-06-10T09:00:00+07:00 + 24h = 2027-06-11T09:00:00+07:00)
  const multiPkg = await packageBySlug("bangkok-royal-experience");
  const noticeCheck = await packageMonthAvailability(
    multiPkg,
    "2027-06",
    "half-day-palace",
    Date.parse("2027-06-10T09:00:00+07:00"),
  );
  assert.equal(noticeCheck.minDate, "2027-06-11");
  const day10 = noticeCheck.days.find((d) => d.date === "2027-06-10");
  assert.equal(day10.available, false);
  // On 2027-06-11: 08:30 is < 09:00 cutoff, so only 10:00 survives!
  const day11 = noticeCheck.days.find((d) => d.date === "2027-06-11");
  assert.equal(day11.available, true);
  assert.deepEqual(day11.startTimes, ["10:00"]);
});

test("POST /api/packages/[slug] quote prices variants & add-ons server-side and rejects forged totals, bad IDs, and over-capacity", async () => {
  // Valid quote with forged client totals (must be completely ignored)
  const res = await packagePost(
    jsonPost("bangkok-royal-experience", {
      date: "2027-06-16",
      startTime: "10:00",
      pickupText: "Siam Kempinski Hotel",
      adults: 2,
      children: 1,
      vehicle: "comfort_suv",
      variantId: "half-day-palace",
      addons: [
        { id: "english-guide", qty: 1 }, // per_car: 1800 * 1 = 1800
        { id: "river-lunch", qty: 1 },   // per_person: 450 * 3 * 1 = 1350
      ],
      total: 1,
      vehicleTotal: 1,
      addonsTotal: 0,
    }),
    { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
  );
  assert.equal(res.status, 200);
  const q = await res.json();
  assert.equal(q.ok, true);
  assert.equal(q.variantId, "half-day-palace");
  assert.equal(q.variantLabel, "Half Day Royal Palace");
  assert.equal(q.vehicleTotal, 3100);
  assert.equal(q.addonsTotal, 3150);
  assert.equal(q.total, 6250);
  assert.deepEqual(q.selectedAddons, [
    {
      id: "english-guide",
      label: "Licensed English-speaking guide",
      qty: 1,
      unitPriceThb: 1800,
      pricingMode: "per_car",
      subtotalThb: 1800,
    },
    {
      id: "river-lunch",
      label: "Riverside Thai lunch set",
      qty: 1,
      unitPriceThb: 450,
      pricingMode: "per_person",
      subtotalThb: 1350,
    },
  ]);

  // Unknown variantId -> 400
  const badVar = await packagePost(
    jsonPost("bangkok-royal-experience", {
      date: "2027-06-16",
      startTime: "10:00",
      pickupText: "Siam Hotel",
      adults: 2,
      children: 0,
      vehicle: "economy_sedan",
      variantId: "forged-variant",
    }),
    { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
  );
  assert.equal(badVar.status, 400);

  // Unknown addon id -> 400
  const badAddon = await packagePost(
    jsonPost("bangkok-royal-experience", {
      date: "2027-06-16",
      startTime: "10:00",
      pickupText: "Siam Hotel",
      adults: 2,
      children: 0,
      vehicle: "economy_sedan",
      variantId: "half-day-palace",
      addons: [{ id: "free-helicopter", qty: 1 }],
    }),
    { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
  );
  assert.equal(badAddon.status, 400);

  // Addon qty > maxQty -> 400
  const overQty = await packagePost(
    jsonPost("bangkok-royal-experience", {
      date: "2027-06-16",
      startTime: "10:00",
      pickupText: "Siam Hotel",
      adults: 2,
      children: 0,
      vehicle: "economy_sedan",
      variantId: "half-day-palace",
      addons: [{ id: "english-guide", qty: 2 }], // maxQty is 1
    }),
    { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
  );
  assert.equal(overQty.status, 400);

  // Duplicate addon id -> 400
  const dupAddon = await packagePost(
    jsonPost("bangkok-royal-experience", {
      date: "2027-06-16",
      startTime: "10:00",
      pickupText: "Siam Hotel",
      adults: 2,
      children: 0,
      vehicle: "economy_sedan",
      variantId: "half-day-palace",
      addons: [
        { id: "english-guide", qty: 1 },
        { id: "english-guide", qty: 1 },
      ],
    }),
    { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
  );
  assert.equal(dupAddon.status, 400);

  // Exceeding variant.maxPassengers (6) even in premium_minivan (seats 10) -> ok: false
  const overVariantCap = await packagePost(
    jsonPost("bangkok-royal-experience", {
      date: "2027-06-16",
      startTime: "10:00",
      pickupText: "Siam Hotel",
      adults: 7,
      children: 0,
      vehicle: "premium_minivan",
      variantId: "half-day-palace",
    }),
    { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
  );
  assert.equal(overVariantCap.status, 200);
  const overCapBody = await overVariantCap.json();
  assert.equal(overCapBody.ok, false);
  assert.ok(overCapBody.errors.some((e) => /up to 6 passengers/i.test(e)));
});

test("Turnstile blocks action=book with 403 when configured and invalid, and allows when siteverify succeeds", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.__tripArchEnv.TURNSTILE_SECRET_KEY = "test-turnstile-secret";

  const countBookings = async () => (await d1.prepare("SELECT COUNT(*) AS n FROM bookings").first()).n;
  const beforeCount = await countBookings();

  try {
    // Missing token -> 403, zero DB writes
    const missingTokenRes = await packagePost(
      jsonPost("bangkok-royal-experience", {
        action: "book",
        date: "2027-06-16",
        startTime: "10:00",
        pickupText: "Siam Hotel",
        adults: 2,
        children: 0,
        vehicle: "economy_sedan",
        variantId: "half-day-palace",
        name: "Bot Test",
        email: "bot@example.com",
        phone: "+66812345678",
        paymentMethod: "transfer",
        agree: true,
      }),
      { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
    );
    assert.equal(missingTokenRes.status, 403);
    assert.equal(await countBookings(), beforeCount, "Turnstile block must not create any booking");

    // Failed siteverify -> 403
    globalThis.fetch = async (url, init) => {
      if (String(url).includes("challenges.cloudflare.com/turnstile")) {
        return new Response(JSON.stringify({ success: false }), { status: 200 });
      }
      return originalFetch(url, init);
    };
    const failedVerifyRes = await packagePost(
      jsonPost("bangkok-royal-experience", {
        action: "book",
        turnstileToken: "bad-token",
        date: "2027-06-16",
        startTime: "10:00",
        pickupText: "Siam Hotel",
        adults: 2,
        children: 0,
        vehicle: "economy_sedan",
        variantId: "half-day-palace",
        name: "Bot Test",
        email: "bot@example.com",
        phone: "+66812345678",
        paymentMethod: "transfer",
        agree: true,
      }),
      { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
    );
    assert.equal(failedVerifyRes.status, 403);
    assert.equal(await countBookings(), beforeCount);

    // Passing siteverify -> 200
    globalThis.fetch = async (url, init) => {
      if (String(url).includes("challenges.cloudflare.com/turnstile")) {
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      return originalFetch(url, init);
    };
    const passRes = await packagePost(
      jsonPost("bangkok-royal-experience", {
        action: "book",
        turnstileToken: "valid-token",
        date: "2027-06-16",
        startTime: "10:00",
        pickupText: "Siam Hotel",
        adults: 2,
        children: 0,
        vehicle: "economy_sedan",
        variantId: "half-day-palace",
        name: "Alice Guest",
        email: "alice@example.com",
        phone: "+66812345678",
        paymentMethod: "transfer",
        agree: true,
      }),
      { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
    );
    assert.equal(passRes.status, 200);
    assert.equal(await countBookings(), beforeCount + 1);
  } finally {
    globalThis.fetch = originalFetch;
    delete globalThis.__tripArchEnv.TURNSTILE_SECRET_KEY;
  }
});

test("book payment rails (payso disabled & enabled, transfer, wise, revolut, cash) set exact DB statuses and never prematurely markTripPaid", async () => {
  const baseBookPayload = (paymentMethod, extra = {}) => ({
    action: "book",
    date: "2027-06-16",
    startTime: "10:00",
    pickupText: "Mandarin Oriental Bangkok",
    adults: 2,
    children: 0,
    vehicle: "economy_sedan",
    variantId: "half-day-palace", // 2400 THB
    addons: [{ id: "english-guide", qty: 1 }], // +1800 THB => 4200 THB total
    name: "Nara Traveler",
    email: "nara@example.com",
    phone: "+66899990000",
    paymentMethod,
    agree: true,
    ...extra,
  });

  // 1. payso disabled -> 503, zero booking rows inserted
  const beforePaysoDisabled = (await d1.prepare("SELECT COUNT(*) AS n FROM bookings").first()).n;
  const paysoOffRes = await packagePost(
    jsonPost("bangkok-royal-experience", baseBookPayload("payso")),
    { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
  );
  assert.equal(paysoOffRes.status, 503);
  assert.equal((await d1.prepare("SELECT COUNT(*) AS n FROM bookings").first()).n, beforePaysoDisabled);

  // 2. payso enabled -> pending_payment, provider=payso, checkoutSessionId saved, smart_trips stays 'sent'
  const paysoOnRes = await paysoEnabledPackagePost(
    jsonPost("bangkok-royal-experience", baseBookPayload("payso")),
    { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
  );
  assert.equal(paysoOnRes.status, 200);
  const paysoOn = await paysoOnRes.json();
  assert.equal(paysoOn.paymentMethod, "payso");
  assert.equal(paysoOn.paymentStatus, "pending");
  assert.equal(paysoOn.bookingStatus, "pending_payment");
  assert.equal(paysoOn.whatsappUrl, null);
  assert.equal(paysoOn.checkoutUrl, `https://payso.example/pay/${paysoOn.reference}`);
  assert.match(paysoOn.itinerary, /^https:\/\/waydidi\.com\/itinerary\//);

  const paysoBooking = await d1.prepare("SELECT * FROM bookings WHERE reference=?").bind(paysoOn.reference).first();
  assert.equal(paysoBooking.status, "pending_payment");
  assert.equal(paysoBooking.payment_method, "payso");
  assert.equal(paysoBooking.payment_status, "pending");
  assert.equal(paysoBooking.reconciliation_status, "pending");
  assert.equal(paysoBooking.checkout_session_id, `payso_sess_${paysoOn.reference}`);
  assert.equal(paysoBooking.total, 4200, "Booking total must equal server-priced vehicle + add-ons");

  const paysoPayment = await d1.prepare("SELECT * FROM booking_payments WHERE booking_reference=?").bind(paysoOn.reference).first();
  assert.equal(paysoPayment.provider, "payso");
  assert.equal(paysoPayment.status, "pending");
  assert.equal(paysoPayment.provider_session_id, `payso_sess_${paysoOn.reference}`);
  assert.equal(paysoPayment.amount_expected_minor, 420000);

  const paysoTrip = await d1.prepare("SELECT status FROM smart_trips WHERE booking_reference=?").bind(paysoOn.reference).first();
  assert.equal(paysoTrip.status, "sent", "Unpaid payso booking must NOT prematurely mark smart_trips accepted");

  // Calling markTripPaid while still unpaid is a no-op; after webhook marks paid it transitions to accepted.
  await markTripPaid(paysoOn.reference);
  assert.equal((await d1.prepare("SELECT status FROM smart_trips WHERE booking_reference=?").bind(paysoOn.reference).first()).status, "sent");
  await d1.prepare("UPDATE bookings SET payment_status='paid', status='confirmed' WHERE reference=?").bind(paysoOn.reference).run();
  await markTripPaid(paysoOn.reference);
  assert.equal((await d1.prepare("SELECT status FROM smart_trips WHERE booking_reference=?").bind(paysoOn.reference).first()).status, "accepted");

  // 3. transfer -> pending_payment, payment_method=transfer, payment_status=pending, whatsappUrl=null, smart_trips=sent
  const transferRes = await packagePost(
    jsonPost("bangkok-royal-experience", baseBookPayload("transfer")),
    { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
  );
  assert.equal(transferRes.status, 200);
  const transfer = await transferRes.json();
  assert.equal(transfer.paymentMethod, "transfer");
  assert.equal(transfer.paymentStatus, "pending");
  assert.equal(transfer.bookingStatus, "pending_payment");
  assert.equal(transfer.whatsappUrl, null);
  assert.match(transfer.checkoutUrl, new RegExp(`^https://waydidi\\.com/booking/confirmation/${transfer.reference}\\?token=`));
  const transferBooking = await d1.prepare("SELECT * FROM bookings WHERE reference=?").bind(transfer.reference).first();
  assert.equal(transferBooking.status, "pending_payment");
  assert.equal(transferBooking.payment_method, "transfer");
  assert.equal(transferBooking.payment_status, "pending");
  assert.equal(transferBooking.reconciliation_status, "pending");
  assert.match(transferBooking.special_requests, /Preferred bank transfer: Thai bank \/ PromptPay\./);
  const transferPayment = await d1.prepare("SELECT * FROM booking_payments WHERE booking_reference=?").bind(transfer.reference).first();
  assert.equal(transferPayment.provider, "cash");
  assert.equal(transferPayment.status, "pending");
  const transferTrip = await d1.prepare("SELECT status FROM smart_trips WHERE booking_reference=?").bind(transfer.reference).first();
  assert.equal(transferTrip.status, "sent");

  // 4. wise & revolut -> pending_payment, payment_method=transfer, rail note + WhatsApp checkout URL, smart_trips=sent
  for (const [rail, expectedLabel] of [
    ["wise", "Wise"],
    ["revolut", "Revolut"],
  ]) {
    const res = await packagePost(
      jsonPost("bangkok-royal-experience", baseBookPayload(rail)),
      { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.paymentMethod, rail);
    assert.equal(body.paymentStatus, "pending");
    assert.equal(body.bookingStatus, "pending_payment");
    assert.ok(body.whatsappUrl?.startsWith(`${WHATSAPP_URL}?text=`), `${rail} must return WhatsApp checkout URL`);
    const decodedMsg = decodeURIComponent(body.whatsappUrl.split("?text=")[1]);
    assert.ok(decodedMsg.includes(body.reference), `${rail} WhatsApp message must include booking reference`);
    assert.ok(decodedMsg.includes(expectedLabel), `${rail} WhatsApp message must name ${expectedLabel}`);
    assert.ok(decodedMsg.includes("4,200"), `${rail} WhatsApp message must include server-priced total`);

    const row = await d1.prepare("SELECT * FROM bookings WHERE reference=?").bind(body.reference).first();
    assert.equal(row.status, "pending_payment");
    assert.equal(row.payment_method, "transfer");
    assert.equal(row.payment_status, "pending");
    assert.equal(row.reconciliation_status, "pending");
    assert.match(row.special_requests, new RegExp(`Preferred bank transfer: ${expectedLabel}\\.`));
    const trip = await d1.prepare("SELECT status FROM smart_trips WHERE booking_reference=?").bind(body.reference).first();
    assert.equal(trip.status, "sent", `Unpaid ${rail} booking must stay sent`);
  }

  // 5. cash -> confirmed, payment_method=cash, payment_status=cash_due, smart_trips stays 'sent' (NOT accepted before paid)
  const cashRes = await packagePost(
    jsonPost("bangkok-royal-experience", baseBookPayload("cash")),
    { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
  );
  assert.equal(cashRes.status, 200);
  const cash = await cashRes.json();
  assert.equal(cash.paymentMethod, "cash");
  assert.equal(cash.paymentStatus, "cash_due");
  assert.equal(cash.bookingStatus, "confirmed");
  assert.equal(cash.whatsappUrl, null);
  const cashBooking = await d1.prepare("SELECT * FROM bookings WHERE reference=?").bind(cash.reference).first();
  assert.equal(cashBooking.status, "confirmed");
  assert.equal(cashBooking.payment_method, "cash");
  assert.equal(cashBooking.payment_status, "cash_due");
  const cashPayment = await d1.prepare("SELECT * FROM booking_payments WHERE booking_reference=?").bind(cash.reference).first();
  assert.equal(cashPayment.provider, "cash");
  assert.equal(cashPayment.status, "pending");
  const cashTrip = await d1.prepare("SELECT status FROM smart_trips WHERE booking_reference=?").bind(cash.reference).first();
  assert.equal(cashTrip.status, "sent", "Cash booking must NOT prematurely mark smart_trips accepted before cash is paid");
});

test("invalid calendar dates and invalid start times fail with 400 and never bypass minNotice or 503", async () => {
  const invalidPayloads = [
    { label: "month/day 99", date: "2027-99-99", startTime: "10:00" },
    { label: "Feb 31 rollover", date: "2027-02-31", startTime: "10:00" },
    { label: "non-leap Feb 29", date: "2027-02-29", startTime: "10:00" },
    { label: "invalid hour 25:00", date: "2027-06-16", startTime: "25:00" },
    { label: "invalid minute 10:60", date: "2027-06-16", startTime: "10:60" },
  ];

  for (const { label, date, startTime } of invalidPayloads) {
    const quoteRes = await packagePost(
      jsonPost("bangkok-royal-experience", {
        date,
        startTime,
        pickupText: "Siam Hotel",
        adults: 2,
        children: 0,
        vehicle: "economy_sedan",
        variantId: "half-day-palace",
      }),
      { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
    );
    assert.equal(quoteRes.status, 400, `Quote with ${label} must return 400`);

    const bookRes = await packagePost(
      jsonPost("bangkok-royal-experience", {
        action: "book",
        date,
        startTime,
        pickupText: "Siam Hotel",
        adults: 2,
        children: 0,
        vehicle: "economy_sedan",
        variantId: "half-day-palace",
        name: "Date Test",
        email: "date@example.com",
        phone: "+66812345678",
        paymentMethod: "transfer",
        agree: true,
      }),
      { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
    );
    assert.equal(bookRes.status, 400, `Book with ${label} must return 400`);
  }

  // Valid leap-year date passes schema validation.
  const leapCheck = bookingSchema.safeParse({
    date: "2028-02-29",
    startTime: "10:00",
    pickupText: "Siam Hotel",
    adults: 2,
    children: 0,
    vehicle: "economy_sedan",
  });
  assert.equal(leapCheck.success, true);

  // Direct quotePackage call with an unvalidated malformed date throws PackageSelectionError (400), not RangeError.
  const multiPkg = await packageBySlug("bangkok-royal-experience");
  await assert.rejects(
    () =>
      quotePackage(multiPkg, {
        date: "2027-99-99",
        startTime: "10:00",
        pickupText: "Siam Hotel",
        pickupLat: null,
        pickupLng: null,
        adults: 2,
        children: 0,
        vehicle: "economy_sedan",
        variantId: "half-day-palace",
        addons: [],
      }),
    (err) => err instanceof PackageSelectionError && err.status === 400 && err.code === "INVALID_DATE",
  );
});

test("Payso createPayment failure or invalid session marks newly inserted booking expired and booking_payments failed", async () => {
  for (const [mode, expectedCode, email] of [
    ["throw", "CHECKOUT_CREATE_FAILED", "payso-throw@example.com"],
    ["invalid", "PROVIDER_SESSION_INVALID", "payso-invalid@example.com"],
  ]) {
    globalThis.__tripArchPaysoMode = mode;
    try {
      const res = await paysoEnabledPackagePost(
        jsonPost("bangkok-royal-experience", {
          action: "book",
          date: "2027-06-16",
          startTime: "10:00",
          pickupText: "Mandarin Oriental Bangkok",
          adults: 2,
          children: 0,
          vehicle: "economy_sedan",
          variantId: "half-day-palace",
          name: "Payso Failure Guest",
          email,
          phone: "+66812345678",
          paymentMethod: "payso",
          agree: true,
        }),
        { params: Promise.resolve({ slug: "bangkok-royal-experience" }) },
      );
      assert.equal(res.status, 503, `Payso mode=${mode} must return 503`);

      const booking = await d1
        .prepare("SELECT * FROM bookings WHERE customer_email=? ORDER BY id DESC LIMIT 1")
        .bind(email)
        .first();
      assert.ok(booking, `Booking row should exist for audit on mode=${mode}`);
      assert.equal(booking.status, "expired", `Orphaned booking on mode=${mode} must be marked expired`);
      assert.equal(booking.payment_status, "failed");
      assert.equal(booking.reconciliation_status, "resolved");
      assert.equal(booking.payment_failure_code, expectedCode);
      assert.equal(booking.checkout_session_id, null);

      const payment = await d1
        .prepare("SELECT * FROM booking_payments WHERE booking_reference=?")
        .bind(booking.reference)
        .first();
      assert.ok(payment);
      assert.equal(payment.status, "failed");
      assert.equal(payment.provider_status, "failed");
      assert.equal(payment.failure_code, expectedCode);
      assert.equal(payment.reconciliation_status, "resolved");

      const trip = await d1
        .prepare("SELECT status FROM smart_trips WHERE booking_reference=?")
        .bind(booking.reference)
        .first();
      assert.equal(trip.status, "sent");
    } finally {
      globalThis.__tripArchPaysoMode = "ok";
    }
  }
});
