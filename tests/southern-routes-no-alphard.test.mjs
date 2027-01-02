import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { createServer } from "vite";
import { migrationStatements } from "./helpers/migrations.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const SHARED_CLEANUP_SQL_PATH =
  "C:/Users/aunareeya/OpenBot/Shared/waydidi-remove-southern-alphard.sql";

const INLINE_CLEANUP_SQL = `
DELETE FROM pricing_rules
WHERE vehicle_id = 'luxury_minivan'
  AND (
    area_id IN (
      'hkt-airport-phuket',
      'hkt-airport-khao-lak',
      'hkt-airport-krabi-ao-nang',
      'kbv-airport-krabi-town',
      'kbv-airport-ao-nang',
      'patong-ao-nang',
      'phuket',
      'krabi',
      'phang-nga'
    )
    OR area_id LIKE 'hkt-airport-%'
    OR area_id LIKE 'kbv-airport-%'
    OR area_id LIKE 'patong-%'
    OR area_id LIKE '%-phuket%'
    OR area_id LIKE '%-krabi%'
    OR area_id LIKE '%-khao-lak%'
    OR area_id LIKE '%-ao-nang%'
    OR area_id LIKE '%-phang-nga%'
    OR area_id LIKE '%-surat-thani%'
    OR area_id LIKE '%-samui%'
  );

DELETE FROM hourly_area_rates
WHERE vehicle_id = 'luxury_minivan'
  AND area_slug IN ('phuket', 'krabi', 'phang-nga');

DELETE FROM hourly_city_pair_rates
WHERE vehicle_id = 'luxury_minivan'
  AND (
    pair_id LIKE '%phuket%'
    OR pair_id LIKE '%krabi%'
    OR pair_id LIKE '%phang-nga%'
    OR pair_id LIKE '%khao-lak%'
    OR pair_id LIKE '%ao-nang%'
    OR pair_id LIKE '%samui%'
    OR pair_id LIKE '%surat-thani%'
  );
`;

const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("test")}}',
  compatibilityDate: "2026-05-22",
  d1Databases: ["DB"],
});
const d1 = await mf.getD1Database("DB");

for (const name of (await readdir(`${root}/drizzle`))
  .filter((n) => n.endsWith(".sql"))
  .sort()) {
  const statements = migrationStatements(
    await readFile(`${root}/drizzle/${name}`, "utf8"),
  ).filter((s) => s.trim());
  if (statements.length) await d1.batch(statements.map((s) => d1.prepare(s)));
}
await d1.prepare("UPDATE price_seasons SET active = 0").run();

globalThis.__southNoAlphardEnv = {
  DB: d1,
  GOOGLE_MAPS_SERVER_KEY: "mock",
  RATE_LIMIT_SALT: "test-private-salt",
  TRANSFER_ROUTE_PAGES: "1",
};

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "south-no-alphard-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0south-no-alphard-env";
      },
      load(id) {
        if (id === "\0south-no-alphard-env") {
          return "export const env = globalThis.__southNoAlphardEnv;";
        }
      },
    },
  ],
  server: { middlewareMode: true, hmr: false },
});

const originalFetch = globalThis.fetch;
after(async () => {
  globalThis.fetch = originalFetch;
  await vite.close();
  await mf.dispose();
  delete globalThis.__southNoAlphardEnv;
});

const { HOURLY_AREAS } = await vite.ssrLoadModule("/lib/hourly-areas-data.ts");
const { BANGKOK_RATTANAKOSIN_POLYGONS } = await vite.ssrLoadModule("/lib/bangkok-zones-data.ts");
const {
  AO_NANG_POLYGONS,
  CHIANG_MAI_CITY_POLYGONS,
  PATTAYA_POLYGONS,
} = await vite.ssrLoadModule("/lib/regional-zones-data.ts");
const { invalidatePublishedPricingCache, pricesForArea } = await vite.ssrLoadModule("/lib/pricing.ts");
const { routeHasAllPrices } = await vite.ssrLoadModule("/lib/vehicle-routes.ts");
const { validTransferPrice } = await vite.ssrLoadModule("/lib/booking-quote-check.ts");
const { areaHourlyPrices, hourlyAreaSettings } = await vite.ssrLoadModule("/lib/hourly-area-pricing.ts");
const { hourlyQuoteVehicleAvailable } = await vite.ssrLoadModule("/lib/hourly-city-pricing.ts");
const { fetchLivePricingCatalog } = await vite.ssrLoadModule("/lib/live-pricing-catalog.ts");
const { quoteTransferRoute, TRANSFER_ROUTES } = await vite.ssrLoadModule("/lib/transfer-routes.ts");
const { resolveTransferRoutePage } = await vite.ssrLoadModule("/lib/transfer-routes-server.ts");
const { evaluateContractRate } = await vite.ssrLoadModule("/lib/modules/pricing/agency-contracts.ts");
const { executeCustomerTool } = await vite.ssrLoadModule("/lib/ai/core/tools.ts");
const { AIRPORT_GUIDES } = await vite.ssrLoadModule("/lib/seo-landing-data.ts");
const fareQuoteRoute = await vite.ssrLoadModule("/app/api/fare-quote/route.ts");
const hourlyQuoteRoute = await vite.ssrLoadModule("/app/api/hourly-quote/route.ts");
const checkoutRoute = await vite.ssrLoadModule("/app/api/checkout/route.ts");

const hourlyPolygons = (slug) =>
  HOURLY_AREAS.find((a) => a.slug === slug).polygons.map((ring) =>
    ring.map(([lat, lng]) => ({ lat, lng })),
  );

const PHUKET_POLYGONS = hourlyPolygons("phuket");
const PHANG_NGA_POLYGONS = hourlyPolygons("phang-nga");
const KRABI_POLYGONS = hourlyPolygons("krabi");

const KRABI_TOWN_POLYGONS = [
  [
    { lat: 8.14, lng: 98.885 },
    { lat: 8.14, lng: 98.955 },
    { lat: 8.035, lng: 98.955 },
    { lat: 8.035, lng: 98.885 },
    { lat: 8.14, lng: 98.885 },
  ],
];

const HUA_HIN_POLYGONS = [
  [
    { lat: 12.885, lng: 99.84 },
    { lat: 12.89, lng: 100.015 },
    { lat: 12.33, lng: 100.01 },
    { lat: 12.33, lng: 99.835 },
    { lat: 12.885, lng: 99.84 },
  ],
];

const places = {
  // Southern Thailand
  hkt: { latitude: 8.1132, longitude: 98.3169 },
  patong: { latitude: 7.8961, longitude: 98.2966 },
  kata: { latitude: 7.8204, longitude: 98.2995 },
  khaoLak: { latitude: 8.6441, longitude: 98.252 },
  kbv: { latitude: 8.0993, longitude: 98.9862 },
  krabiTown: { latitude: 8.0863, longitude: 98.9063 },
  aoNang: { latitude: 8.0343, longitude: 98.8236 },
  klongMuang: { latitude: 8.055, longitude: 98.758 },
  // Control regions (Bangkok, Pattaya, Hua Hin, Chiang Mai)
  bkk: { latitude: 13.69, longitude: 100.7501 },
  sukhumvit: { latitude: 13.7367, longitude: 100.5604 },
  pattaya: { latitude: 12.9346, longitude: 100.8836 },
  huaHin: { latitude: 12.5684, longitude: 99.9577 },
  cnx: { latitude: 18.7668, longitude: 98.9626 },
  chiangMaiOldCity: { latitude: 18.7883, longitude: 98.9853 },
};

globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.startsWith("https://places.googleapis.com/v1/places/")) {
    const id = u.split("/").at(-1).split("?")[0];
    return Response.json({ id, formattedAddress: id, location: places[id] });
  }
  if (u.startsWith("https://routes.googleapis.com/")) {
    return Response.json({
      routes: [{ distanceMeters: 85000, duration: "5400s", polyline: { encodedPolyline: "south-poly" } }],
    });
  }
  throw new Error(`Unexpected network: ${u}`);
};

async function seedArea({ id, name, code, priority, originCode, polygons, prices }) {
  const geom = JSON.stringify(polygons);
  const now = new Date().toISOString();
  await d1
    .prepare(
      `INSERT INTO pricing_areas(id,name,code,color,pricing_type,priority,status,draft_geometry_json,published_geometry_json,version,created_at,updated_at,published_at)
       VALUES(?,?,?,'#0D9488','fixed',?,'published',?,?,1,?,?,?)
       ON CONFLICT(id) DO UPDATE SET published_geometry_json=excluded.published_geometry_json, updated_at=excluded.updated_at`,
    )
    .bind(id, name, code, priority, geom, geom, now, now, now)
    .run();
  await d1.prepare("DELETE FROM pricing_rules WHERE area_id = ?").bind(id).run();
  for (const [vehicleId, price] of Object.entries(prices)) {
    await d1
      .prepare(
        `INSERT INTO pricing_rules(id,area_id,origin_code,vehicle_id,base_price,included_distance_km,extra_price_per_km,fixed_price,active,version,updated_at)
         VALUES(?,?,?,?,?,0,0,?,1,1,?)`,
      )
      .bind(`${id}-${vehicleId}`, id, originCode, vehicleId, price, price, now)
      .run();
  }
}

async function execSqlScript(sqlText) {
  const cleaned = sqlText
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");
  const statements = cleaned
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const stmt of statements) {
    await d1.prepare(stmt).run();
  }
}

// Seed all 6 Southern Thailand corridors WITH stale luxury_minivan rows + 4 control corridors WITH luxury_minivan.
const SEED_AREAS = [
  {
    id: "hkt-airport-phuket",
    name: "Phuket (Phuket Airport HKT)",
    code: "HKT_PHUKET",
    priority: 80,
    originCode: "HKT_BIDIR",
    polygons: PHUKET_POLYGONS,
    prices: { economy_sedan: 800, comfort_sedan: 1000, comfort_suv: 1000, premium_minivan: 1300, luxury_minivan: 2800 },
  },
  {
    id: "hkt-airport-khao-lak",
    name: "Khao Lak & Phang-Nga (Phuket Airport HKT)",
    code: "HKT_KHAO_LAK",
    priority: 84,
    originCode: "HKT_BIDIR",
    polygons: PHANG_NGA_POLYGONS,
    prices: { economy_sedan: 2000, comfort_sedan: 2200, comfort_suv: 2300, premium_minivan: 2700, luxury_minivan: 5500 },
  },
  {
    id: "hkt-airport-krabi-ao-nang",
    name: "Krabi & Ao Nang (Phuket Airport HKT)",
    code: "HKT_KRABI_AO_NANG",
    priority: 80,
    originCode: "HKT_BIDIR",
    polygons: KRABI_POLYGONS,
    prices: { economy_sedan: 2600, comfort_sedan: 2900, comfort_suv: 3100, premium_minivan: 3600, luxury_minivan: 6800 },
  },
  {
    id: "kbv-airport-krabi-town",
    name: "Krabi Town & Klong Jilad Pier (Krabi Airport KBV)",
    code: "KBV_KRABI_TOWN",
    priority: 88,
    originCode: "KBV_BIDIR",
    polygons: KRABI_TOWN_POLYGONS,
    prices: { economy_sedan: 600, comfort_sedan: 750, comfort_suv: 850, premium_minivan: 1000, luxury_minivan: 2600 },
  },
  {
    id: "kbv-airport-ao-nang",
    name: "Ao Nang, Klong Muang & Tub Kaek (Krabi Airport KBV)",
    code: "KBV_AO_NANG",
    priority: 82,
    originCode: "KBV_BIDIR",
    polygons: AO_NANG_POLYGONS,
    prices: { economy_sedan: 700, comfort_sedan: 850, comfort_suv: 950, premium_minivan: 1100, luxury_minivan: 2800 },
  },
  {
    id: "patong-ao-nang",
    name: "Ao Nang (Patong, Phuket)",
    code: "PATONG_AO_NANG",
    priority: 82,
    originCode: "PATONG_BIDIR",
    polygons: AO_NANG_POLYGONS,
    prices: { economy_sedan: 3000, comfort_suv: 3300, premium_minivan: 3700, luxury_minivan: 7200 },
  },
  // Control areas (must KEEP luxury_minivan)
  {
    id: "bkk-dmk-bangkok-rattanakosin",
    name: "Bangkok East (BKK/DMK)",
    code: "BKK_DMK_BKK_EAST",
    priority: 80,
    originCode: "BKK_DMK_BIDIR",
    polygons: BANGKOK_RATTANAKOSIN_POLYGONS,
    prices: { economy_sedan: 700, comfort_sedan: 800, comfort_suv: 900, premium_minivan: 1300, luxury_minivan: 2600 },
  },
  {
    id: "bkk-airport-pattaya",
    name: "Pattaya (BKK)",
    code: "BKK_AIRPORT_PATTAYA",
    priority: 86,
    originCode: "BKK_BIDIR",
    polygons: PATTAYA_POLYGONS,
    prices: { economy_sedan: 1200, comfort_sedan: 1400, comfort_suv: 1500, premium_minivan: 2200, luxury_minivan: 4300 },
  },
  {
    id: "bangkok-hua-hin",
    name: "Hua Hin (Bangkok)",
    code: "BKK_ALL_HUA_HIN",
    priority: 75,
    originCode: "BKK_ALL_BIDIR",
    polygons: HUA_HIN_POLYGONS,
    prices: { economy_sedan: 2000, comfort_sedan: 2300, comfort_suv: 2400, premium_minivan: 3000, luxury_minivan: 5500 },
  },
  {
    id: "cnx-airport-chiang-mai",
    name: "Chiang Mai (CNX)",
    code: "CNX_CHIANG_MAI",
    priority: 85,
    originCode: "CNX_BIDIR",
    polygons: CHIANG_MAI_CITY_POLYGONS,
    prices: { economy_sedan: 550, comfort_sedan: 700, comfort_suv: 800, premium_minivan: 1000, luxury_minivan: 2400 },
  },
];

for (const area of SEED_AREAS) {
  await seedArea(area);
}

// Seed hourly_area_rates including stale active luxury_minivan on phuket, krabi, phang-nga + control bangkok, hua-hin, chiang-mai.
await d1.batch([
  d1.prepare(`INSERT INTO hourly_area_rates(id,area_slug,vehicle_id,hourly_rate,active,sort_order,updated_at) VALUES
    ('phuket:_area','phuket','_area',0,1,0,datetime('now')),
    ('phuket:economy_sedan','phuket','economy_sedan',350,1,0,datetime('now')),
    ('phuket:comfort_sedan','phuket','comfort_sedan',400,1,0,datetime('now')),
    ('phuket:comfort_suv','phuket','comfort_suv',450,1,0,datetime('now')),
    ('phuket:premium_minivan','phuket','premium_minivan',500,1,0,datetime('now')),
    ('phuket:luxury_minivan','phuket','luxury_minivan',900,1,0,datetime('now')),
    ('krabi:_area','krabi','_area',0,1,1,datetime('now')),
    ('krabi:economy_sedan','krabi','economy_sedan',350,1,0,datetime('now')),
    ('krabi:comfort_suv','krabi','comfort_suv',450,1,0,datetime('now')),
    ('krabi:premium_minivan','krabi','premium_minivan',500,1,0,datetime('now')),
    ('krabi:luxury_minivan','krabi','luxury_minivan',900,1,0,datetime('now')),
    ('phang-nga:_area','phang-nga','_area',0,1,2,datetime('now')),
    ('phang-nga:economy_sedan','phang-nga','economy_sedan',350,1,0,datetime('now')),
    ('phang-nga:comfort_suv','phang-nga','comfort_suv',450,1,0,datetime('now')),
    ('phang-nga:premium_minivan','phang-nga','premium_minivan',500,1,0,datetime('now')),
    ('phang-nga:luxury_minivan','phang-nga','luxury_minivan',900,1,0,datetime('now')),
    ('bangkok:_area','bangkok','_area',0,1,3,datetime('now')),
    ('bangkok:economy_sedan','bangkok','economy_sedan',300,1,0,datetime('now')),
    ('bangkok:luxury_minivan','bangkok','luxury_minivan',900,1,0,datetime('now')),
    ('hua-hin:_area','hua-hin','_area',0,1,4,datetime('now')),
    ('hua-hin:economy_sedan','hua-hin','economy_sedan',300,1,0,datetime('now')),
    ('hua-hin:luxury_minivan','hua-hin','luxury_minivan',900,1,0,datetime('now')),
    ('chiang-mai:_area','chiang-mai','_area',0,1,5,datetime('now')),
    ('chiang-mai:economy_sedan','chiang-mai','economy_sedan',350,1,0,datetime('now')),
    ('chiang-mai:luxury_minivan','chiang-mai','luxury_minivan',900,1,0,datetime('now'))
    ON CONFLICT(id) DO UPDATE SET active=excluded.active, hourly_rate=excluded.hourly_rate`),
  d1.prepare(`INSERT INTO hourly_city_pair_rates(id,pair_id,vehicle_id,active,extra_hour_rate,max_driving_minutes,updated_at) VALUES
    ('phuket-krabi:luxury_minivan','phuket-krabi','luxury_minivan',1,900,360,datetime('now')),
    ('bangkok-pattaya:luxury_minivan','bangkok-pattaya','luxury_minivan',1,900,360,datetime('now'))
    ON CONFLICT(id) DO UPDATE SET active=excluded.active`),
]);

const travelDate = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
let seq = 0;

async function callFareQuote(pickupPlaceId, dropoffPlaceId) {
  const res = await fareQuoteRoute.POST(
    new Request("https://waydidi.com/api/fare-quote", {
      method: "POST",
      headers: {
        origin: "https://waydidi.com",
        "content-type": "application/json",
        "cf-connecting-ip": `south-test-${seq++}`,
      },
      body: JSON.stringify({
        pickupPlaceId,
        dropoffPlaceId,
        pickupDate: travelDate,
        pickupTime: "10:00",
        timezone: "Asia/Bangkok",
      }),
    }),
  );
  return { status: res.status, body: await res.json() };
}

test("1. Defense-in-depth: fare-quote excludes luxury_minivan on ALL 6 Southern Thailand corridors in BOTH directions even with stale D1 rows", async () => {
  const pairs = [
    ["hkt", "patong", 800, 4],
    ["patong", "hkt", 800, 4],
    ["hkt", "khaoLak", 2000, 4],
    ["khaoLak", "hkt", 2000, 4],
    ["hkt", "aoNang", 2600, 4],
    ["aoNang", "hkt", 2600, 4],
    ["kbv", "krabiTown", 600, 4],
    ["krabiTown", "kbv", 600, 4],
    ["kbv", "aoNang", 700, 4],
    ["klongMuang", "kbv", 700, 4],
    ["patong", "aoNang", 3000, 3],
    ["aoNang", "patong", 3000, 3],
  ];

  for (const [from, to, expectedEco, expectedCount] of pairs) {
    const { status, body } = await callFareQuote(from, to);
    assert.equal(status, 200, `${from} -> ${to}: ${JSON.stringify(body)}`);
    assert.equal("luxury_minivan" in body.prices, false, `${from} -> ${to} must strip luxury_minivan`);
    assert.equal(Object.keys(body.prices).length, expectedCount, `${from} -> ${to} must keep ${expectedCount} regular vehicles`);
    assert.equal(body.prices.economy_sedan.total, expectedEco);
    assert.equal(routeHasAllPrices(body.prices, places[from], places[to]), true);
  }

  // Control routes (Bangkok, Pattaya, Hua Hin, Chiang Mai) keep luxury_minivan (Alphard) normally.
  for (const [from, to, expectedAlphard] of [
    ["bkk", "sukhumvit", 2600],
    ["bkk", "pattaya", 4300],
    ["pattaya", "bkk", 4300],
    ["bkk", "huaHin", 5500],
    ["huaHin", "bkk", 5500],
    ["cnx", "chiangMaiOldCity", 2400],
    ["chiangMaiOldCity", "cnx", 2400],
  ]) {
    const { status, body } = await callFareQuote(from, to);
    assert.equal(status, 200, `${from} -> ${to}: ${JSON.stringify(body)}`);
    assert.equal(body.prices.luxury_minivan?.total, expectedAlphard, `${from} -> ${to} must keep Alphard`);
  }
});

test("2. Checkout API & quote-check guard reject vehicle=luxury_minivan on Southern Thailand transfer & hourly quotes with Southern Thailand message", async () => {
  const { status, body: hktQuote } = await callFareQuote("hkt", "patong");
  assert.equal(status, 200);
  const { status: revStatus, body: kbvRevQuote } = await callFareQuote("aoNang", "kbv");
  assert.equal(revStatus, 200);

  // Tamper the persisted quote JSON to simulate an older or forged quote containing luxury_minivan.
  const forgedPrices = JSON.stringify({
    ...hktQuote.prices,
    luxury_minivan: { total: 2800, basePrice: 2800, distanceSurcharge: 0 },
  });
  await d1
    .prepare("UPDATE fare_quotes SET vehicle_prices_json = ? WHERE id = ?")
    .bind(forgedPrices, hktQuote.quoteId)
    .run();

  const storedQuote = await d1
    .prepare("SELECT * FROM fare_quotes WHERE id = ?")
    .bind(hktQuote.quoteId)
    .first();
  const normalizedStored = {
    id: storedQuote.id,
    pickupPlaceId: storedQuote.pickup_place_id,
    dropoffPlaceId: storedQuote.dropoff_place_id,
    pickupText: storedQuote.pickup_text,
    dropoffText: storedQuote.dropoff_text,
    areaId: storedQuote.area_id,
    areaName: storedQuote.area_name,
    distanceMeters: storedQuote.distance_meters,
    durationSeconds: storedQuote.duration_seconds,
    routePolyline: storedQuote.route_polyline,
    pickupLatitude: storedQuote.pickup_latitude,
    pickupLongitude: storedQuote.pickup_longitude,
    dropoffLatitude: storedQuote.dropoff_latitude,
    dropoffLongitude: storedQuote.dropoff_longitude,
    vehiclePricesJson: storedQuote.vehicle_prices_json,
    pricingVersion: storedQuote.pricing_version,
    departureDate: storedQuote.departure_date,
    departureTime: storedQuote.departure_time,
    timezone: storedQuote.timezone,
    expiresAt: storedQuote.expires_at,
    createdAt: storedQuote.created_at,
  };
  assert.equal(await validTransferPrice(normalizedStored, "luxury_minivan"), false);
  assert.equal(await validTransferPrice(normalizedStored, "economy_sedan"), true);

  // Attempt checkout POST with vehicle: "luxury_minivan" on Southern outbound & reverse transfer quotes.
  for (const quoteId of [hktQuote.quoteId, kbvRevQuote.quoteId]) {
    const res = await checkoutRoute.POST(
      new Request("https://waydidi.com/api/checkout", {
        method: "POST",
        headers: {
          origin: "https://waydidi.com",
          "content-type": "application/json",
          "cf-connecting-ip": `south-checkout-${seq++}`,
        },
        body: JSON.stringify({
          checkoutAttemptId: crypto.randomUUID(),
          serviceType: "transfer",
          fareQuoteId: quoteId,
          pickup: "Phuket Airport (HKT)",
          dropoff: "Patong Beach",
          pickupDate: travelDate,
          pickupTime: "10:00",
          timezone: "Asia/Bangkok",
          passengers: 2,
          luggage: 2,
          childSeats: 0,
          oversizedLuggage: false,
          vehicle: "luxury_minivan",
          paymentMethod: "transfer",
          customerName: "Test",
          customerSurname: "Traveler",
          customerEmail: "test@example.com",
          customerPhone: "+66812345678",
          termsAccepted: true,
        }),
      }),
    );
    const payload = await res.json();
    assert.equal(res.status, 409, JSON.stringify(payload));
    assert.equal(payload.code, "VEHICLE_UNAVAILABLE_ON_ROUTE");
    assert.equal(payload.field, "vehicle");
    assert.match(payload.error, /Southern Thailand routes/i);
  }

  // Hourly Phuket quote also strips luxury_minivan and checkout rejects forged luxury_minivan on it.
  const hourlyRes = await hourlyQuoteRoute.POST(
    new Request("https://waydidi.com/api/hourly-quote", {
      method: "POST",
      headers: {
        origin: "https://waydidi.com",
        "content-type": "application/json",
        "cf-connecting-ip": `south-hourly-${seq++}`,
      },
      body: JSON.stringify({
        areaSlug: "phuket",
        pickupPlaceId: "patong",
        bookedHours: 4,
        pickupDate: travelDate,
        pickupTime: "10:00",
        timezone: "Asia/Bangkok",
      }),
    }),
  );
  const hourlyBody = await hourlyRes.json();
  assert.equal(hourlyRes.status, 200, JSON.stringify(hourlyBody));
  assert.equal("luxury_minivan" in hourlyBody.prices, false);

  const hourlyCheckoutRes = await checkoutRoute.POST(
    new Request("https://waydidi.com/api/checkout", {
      method: "POST",
      headers: {
        origin: "https://waydidi.com",
        "content-type": "application/json",
        "cf-connecting-ip": `south-hourly-checkout-${seq++}`,
      },
      body: JSON.stringify({
        checkoutAttemptId: crypto.randomUUID(),
        serviceType: "hourly",
        hourlyQuoteId: hourlyBody.quoteId,
        bookedHours: 4,
        pickup: "Patong Beach",
        dropoff: "Flexible itinerary — hourly service",
        pickupDate: travelDate,
        pickupTime: "10:00",
        timezone: "Asia/Bangkok",
        passengers: 2,
        luggage: 2,
        childSeats: 0,
        oversizedLuggage: false,
        vehicle: "luxury_minivan",
        paymentMethod: "transfer",
        customerName: "Test",
        customerSurname: "Traveler",
        customerEmail: "test@example.com",
        customerPhone: "+66812345678",
        termsAccepted: true,
      }),
    }),
  );
  const hourlyCheckoutPayload = await hourlyCheckoutRes.json();
  assert.equal(hourlyCheckoutRes.status, 409, JSON.stringify(hourlyCheckoutPayload));
  assert.equal(hourlyCheckoutPayload.code, "VEHICLE_UNAVAILABLE_ON_ROUTE");
  assert.match(hourlyCheckoutPayload.error, /Southern Thailand routes/i);
});

test("3. Hourly pricing, Live Pricing Catalog, SEO transfer pages, Agency contracts, Sales AI, and static SEO copy all exclude Alphard in Southern Thailand", async () => {
  // Hourly pricing (phuket, krabi, phang-nga disable luxury_minivan; control cities keep it)
  const hourlySettings = await hourlyAreaSettings();
  for (const slug of ["phuket", "krabi", "phang-nga"]) {
    const area = hourlySettings.find((a) => a.slug === slug);
    assert.equal(area?.rates.luxury_minivan.active, false, `${slug} hourly must disable luxury_minivan`);
    const prices = await areaHourlyPrices(slug, 4);
    assert.equal("luxury_minivan" in (prices ?? {}), false, `${slug} areaHourlyPrices must omit luxury_minivan`);
    assert.equal(
      await hourlyQuoteVehicleAvailable(
        {
          areaId: slug,
          pricingAreaSlug: slug,
          cityPairId: null,
          pickupLatitude: places.patong.latitude,
          pickupLongitude: places.patong.longitude,
          dropoffLatitude: null,
          dropoffLongitude: null,
          pickupText: slug,
          dropoffText: null,
        },
        "luxury_minivan",
      ),
      false,
    );
  }
  for (const controlSlug of ["bangkok", "hua-hin", "chiang-mai"]) {
    const area = hourlySettings.find((a) => a.slug === controlSlug);
    assert.equal(area?.rates.luxury_minivan.active, true, `${controlSlug} hourly keeps luxury_minivan`);
  }

  // Live Pricing Catalog (/api/pricing/live, /llms.txt, /llms-full.txt)
  const catalog = await fetchLivePricingCatalog();
  for (const areaId of [
    "hkt-airport-phuket",
    "hkt-airport-khao-lak",
    "hkt-airport-krabi-ao-nang",
    "kbv-airport-krabi-town",
    "kbv-airport-ao-nang",
    "patong-ao-nang",
  ]) {
    const entry = catalog.transferAreas.find((a) => a.id === areaId);
    assert.ok(entry, `catalog must include ${areaId}`);
    assert.equal("luxury_minivan" in entry.vehicleBaseThb, false, `catalog ${areaId} must exclude luxury_minivan`);
  }
  for (const [controlId, expectedAlphard] of [
    ["bkk-dmk-bangkok-rattanakosin", 2600],
    ["bkk-airport-pattaya", 4300],
    ["bangkok-hua-hin", 5500],
    ["cnx-airport-chiang-mai", 2400],
  ]) {
    const entry = catalog.transferAreas.find((a) => a.id === controlId);
    assert.equal(entry?.vehicleBaseThb.luxury_minivan, expectedAlphard, `catalog ${controlId} must keep Alphard`);
  }
  for (const slug of ["phuket", "krabi", "phang-nga"]) {
    const hourlyEntry = catalog.hourlyAreas.find((a) => a.slug === slug);
    assert.ok(hourlyEntry, `catalog hourly must include ${slug}`);
    assert.equal("luxury_minivan" in hourlyEntry.hourlyRateThb, false, `catalog hourly ${slug} must exclude luxury_minivan`);
  }

  // Curated SEO transfer pages (all southern routes backed by published areas + krabi-to-ao-nang geo guard)
  for (const slug of [
    "phuket-airport-to-patong",
    "patong-to-phuket-airport",
    "phuket-airport-to-khao-lak",
    "khao-lak-to-phuket-airport",
    "phuket-airport-to-krabi",
    "krabi-to-phuket-airport",
    "phuket-airport-to-ao-nang",
    "ao-nang-to-phuket-airport",
    "krabi-airport-to-ao-nang",
    "ao-nang-to-krabi-airport",
    "krabi-airport-to-krabi",
    "krabi-to-krabi-airport",
  ]) {
    const page = await resolveTransferRoutePage(slug);
    assert.equal(page?.indexable, true, `${slug} must stay indexable`);
    assert.equal("luxury_minivan" in (page?.pricesMinor ?? {}), false, `${slug} must exclude luxury_minivan`);
    assert.equal(Object.keys(page?.pricesMinor ?? {}).length, 4, `${slug} must keep 4 classes`);
  }
  // Verify krabi-to-ao-nang strips luxury_minivan even if a future D1 area prices it.
  const krabiToAoNangRoute = TRANSFER_ROUTES.find((r) => r.slug === "krabi-to-ao-nang");
  assert.ok(krabiToAoNangRoute);
  const quotedKrabiAoNang = await quoteTransferRoute(krabiToAoNangRoute, {
    matchArea: async () => ({ id: "custom-krabi-local", pricingType: "fixed" }),
    prices: async () => ({
      economy_sedan: { total: 600 },
      comfort_sedan: { total: 750 },
      comfort_suv: { total: 850 },
      premium_minivan: { total: 1000 },
      luxury_minivan: { total: 2500 },
    }),
  });
  assert.ok(quotedKrabiAoNang);
  assert.equal("luxury_minivan" in quotedKrabiAoNang.pricesMinor, false, "krabi-to-ao-nang must strip luxury_minivan");

  // Agency contract evaluator blocks luxury_minivan on Southern Thailand routes with region-specific message
  const sampleContract = {
    id: "c-south",
    agency_id: "ag1",
    name: "Test Agency",
    effective_from: "2026-01-01",
    effective_to: null,
    currency: "THB",
    rate_card_json: JSON.stringify([
      { routeKey: "HKT-to-Patong", vehicleClass: "luxury_minivan", priceMinor: 280000 },
      { routeKey: "HKT-to-Patong", vehicleClass: "premium_minivan", priceMinor: 130000 },
      { routeKey: "KBV-to-Ao-Nang", vehicleClass: "luxury_minivan", priceMinor: 280000 },
      { routeKey: "Patong-to-Ao-Nang", vehicleClass: "luxury_minivan", priceMinor: 720000 },
      { routeKey: "BKK-Pattaya", vehicleClass: "luxury_minivan", priceMinor: 430000 },
      { routeKey: "BKK-Hua-Hin", vehicleClass: "luxury_minivan", priceMinor: 550000 },
      { routeKey: "CNX-Chiang-Rai", vehicleClass: "luxury_minivan", priceMinor: 750000 },
    ]),
    terms_json: "{}",
    status: "active",
  };
  for (const routeKey of ["HKT-to-Patong", "KBV-to-Ao-Nang", "Patong-to-Ao-Nang"]) {
    const res = evaluateContractRate(sampleContract, {
      serviceDate: "2026-12-30",
      routeKey,
      vehicleClass: "luxury_minivan",
    });
    assert.equal(res.ok, false, `${routeKey} must block luxury_minivan`);
    assert.match(res.message, /Southern Thailand routes/i);
  }
  assert.equal(
    evaluateContractRate(sampleContract, { serviceDate: "2026-12-30", routeKey: "HKT-to-Patong", vehicleClass: "premium_minivan" }).ok,
    true,
  );
  for (const controlKey of ["BKK-Pattaya", "BKK-Hua-Hin", "CNX-Chiang-Rai"]) {
    assert.equal(
      evaluateContractRate(sampleContract, { serviceDate: "2026-12-30", routeKey: controlKey, vehicleClass: "luxury_minivan" }).ok,
      true,
      `${controlKey} must keep luxury_minivan`,
    );
  }

  // Sales AI quote_fare tool strips luxury_minivan on Southern Thailand routes (EN & Thai) while keeping control routes
  for (const [pickup, dropoff] of [
    ["HKT", "Patong"],
    ["สนามบินภูเก็ต", "เขาหลัก"],
    ["Phuket Airport", "Ao Nang"],
    ["KBV", "Ao Nang"],
    ["สนามบินกระบี่", "Krabi Town"],
  ]) {
    const aiRes = await executeCustomerTool("quote_fare", { pickup, dropoff }, { sessionId: `south-ai-${seq++}`, db: d1 });
    assert.equal(aiRes.ok, true);
    assert.equal(aiRes.result.quoted, true, `${pickup} -> ${dropoff}: ${JSON.stringify(aiRes.result)}`);
    assert.equal("luxury_minivan" in (aiRes.result.pricesThb ?? {}), false, `Sales AI ${pickup} -> ${dropoff} must omit luxury_minivan`);
  }
  const aiHuaHin = await executeCustomerTool("quote_fare", { pickup: "BKK", dropoff: "Hua Hin" }, { sessionId: "south-ai-hh", db: d1 });
  assert.equal(aiHuaHin.ok, true);
  assert.equal(aiHuaHin.result.pricesThb?.luxury_minivan, 5500);
  const aiCnx = await executeCustomerTool("quote_fare", { pickup: "CNX", dropoff: "Chiang Mai" }, { sessionId: "south-ai-cnx", db: d1 });
  assert.equal(aiCnx.ok, true);
  assert.equal(aiCnx.result.pricesThb?.luxury_minivan, 2400);

  // Static SEO southern airport guides (HKT, KBV, USM) must not advertise Alphard
  for (const slug of ["hkt", "kbv", "usm"]) {
    const guide = AIRPORT_GUIDES.find((g) => g.slug === slug);
    assert.ok(guide, `AIRPORT_GUIDES must include ${slug}`);
    assert.equal(/alphard/i.test(JSON.stringify(guide)), false, `Southern airport guide ${slug} must not mention Alphard`);
  }
  // Control airport guides (BKK, CNX) keep their Alphard mentions intact
  for (const slug of ["bkk", "cnx"]) {
    const guide = AIRPORT_GUIDES.find((g) => g.slug === slug);
    assert.ok(guide);
    assert.equal(/alphard/i.test(JSON.stringify(guide)), true, `Control airport guide ${slug} should retain Alphard mention`);
  }
});

test("4. Double-run idempotency of waydidi-remove-southern-alphard.sql cleans D1 rules while preserving other vehicles and control routes", async () => {
  const sqlText = existsSync(SHARED_CLEANUP_SQL_PATH)
    ? await readFile(SHARED_CLEANUP_SQL_PATH, "utf8")
    : INLINE_CLEANUP_SQL;

  if (existsSync(SHARED_CLEANUP_SQL_PATH)) {
    const normalize = (s) =>
      s
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("--"))
        .join("\n");
    assert.equal(
      normalize(sqlText),
      normalize(INLINE_CLEANUP_SQL),
      "INLINE_CLEANUP_SQL mirror must match shared cleanup SQL statements exactly",
    );
  }

  // Run twice to prove 100% idempotency.
  await execSqlScript(sqlText);
  await execSqlScript(sqlText);
  invalidatePublishedPricingCache();

  const southernAreaIds = [
    "hkt-airport-phuket",
    "hkt-airport-khao-lak",
    "hkt-airport-krabi-ao-nang",
    "kbv-airport-krabi-town",
    "kbv-airport-ao-nang",
    "patong-ao-nang",
  ];

  const remainingSouthLux = await d1
    .prepare(
      `SELECT area_id, vehicle_id FROM pricing_rules
       WHERE vehicle_id = 'luxury_minivan'
         AND area_id IN ('hkt-airport-phuket','hkt-airport-khao-lak','hkt-airport-krabi-ao-nang','kbv-airport-krabi-town','kbv-airport-ao-nang','patong-ao-nang')`,
    )
    .all();
  assert.equal(remainingSouthLux.results.length, 0, "0 luxury_minivan rows must remain on Southern Thailand corridors");

  const remainingSouthOther = await d1
    .prepare(
      `SELECT area_id, vehicle_id FROM pricing_rules
       WHERE area_id IN ('hkt-airport-phuket','hkt-airport-khao-lak','hkt-airport-krabi-ao-nang','kbv-airport-krabi-town','kbv-airport-ao-nang','patong-ao-nang')`,
    )
    .all();
  // 5 corridors × 4 vehicles + patong-ao-nang × 3 vehicles = 23 remaining rules
  assert.equal(remainingSouthOther.results.length, 23, "All remaining vehicle classes across all 6 Southern corridors must remain intact");

  const controlLux = await d1
    .prepare(
      `SELECT area_id FROM pricing_rules
       WHERE vehicle_id = 'luxury_minivan'
         AND area_id IN ('bkk-dmk-bangkok-rattanakosin', 'bkk-airport-pattaya', 'bangkok-hua-hin', 'cnx-airport-chiang-mai')
       ORDER BY area_id`,
    )
    .all();
  assert.deepEqual(
    controlLux.results.map((r) => r.area_id),
    ["bangkok-hua-hin", "bkk-airport-pattaya", "bkk-dmk-bangkok-rattanakosin", "cnx-airport-chiang-mai"],
  );

  const southHourlyLux = await d1
    .prepare("SELECT id FROM hourly_area_rates WHERE area_slug IN ('phuket','krabi','phang-nga') AND vehicle_id = 'luxury_minivan'")
    .all();
  assert.equal(southHourlyLux.results.length, 0);

  const controlHourlyLux = await d1
    .prepare("SELECT area_slug FROM hourly_area_rates WHERE area_slug IN ('bangkok','hua-hin','chiang-mai') AND vehicle_id = 'luxury_minivan' ORDER BY area_slug")
    .all();
  assert.deepEqual(controlHourlyLux.results.map((r) => r.area_slug), ["bangkok", "chiang-mai", "hua-hin"]);

  const southPairLux = await d1
    .prepare("SELECT id FROM hourly_city_pair_rates WHERE pair_id = 'phuket-krabi' AND vehicle_id = 'luxury_minivan'")
    .all();
  assert.equal(southPairLux.results.length, 0);

  const controlPairLux = await d1
    .prepare("SELECT id FROM hourly_city_pair_rates WHERE pair_id = 'bangkok-pattaya' AND vehicle_id = 'luxury_minivan'")
    .all();
  assert.equal(controlPairLux.results.length, 1);

  // Confirm live pricing and fare-quote stay green after cleanup.
  for (const areaId of southernAreaIds) {
    const direct = await pricesForArea(areaId, 50000);
    assert.equal("luxury_minivan" in direct, false, `${areaId} pricesForArea must omit luxury_minivan after cleanup`);
  }
  const { status, body } = await callFareQuote("aoNang", "patong");
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(body.prices).sort(), ["comfort_suv", "economy_sedan", "premium_minivan"]);
});
