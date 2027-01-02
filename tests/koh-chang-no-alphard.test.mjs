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
  "C:/Users/aunareeya/OpenBot/Shared/waydidi-remove-koh-chang-alphard.sql";

const INLINE_CLEANUP_SQL = `
DELETE FROM pricing_rules
WHERE vehicle_id = 'luxury_minivan'
  AND (
    area_id IN (
      'bangkok-trat-koh-chang-kood',
      'pattaya-trat-koh-chang-kood',
      'rayong-trat-koh-chang-kood',
      'ban-phe-trat-koh-chang-kood'
    )
    OR area_id LIKE '%-trat-koh-chang-kood'
    OR area_id IN ('koh-chang', 'koh-kood')
  );

DELETE FROM hourly_area_rates
WHERE vehicle_id = 'luxury_minivan'
  AND area_slug IN ('koh-chang', 'koh-kood');

DELETE FROM hourly_city_pair_rates
WHERE vehicle_id = 'luxury_minivan'
  AND (pair_id LIKE '%koh-chang%' OR pair_id LIKE '%koh-kood%');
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

globalThis.__kcNoAlphardEnv = {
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
      name: "kc-no-alphard-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0kc-no-alphard-env";
      },
      load(id) {
        if (id === "\0kc-no-alphard-env") {
          return "export const env = globalThis.__kcNoAlphardEnv;";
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
  delete globalThis.__kcNoAlphardEnv;
});

const { HOURLY_AREAS } = await vite.ssrLoadModule("/lib/hourly-areas-data.ts");
const { BANGKOK_RATTANAKOSIN_POLYGONS } = await vite.ssrLoadModule("/lib/bangkok-zones-data.ts");
const { PATTAYA_POLYGONS } = await vite.ssrLoadModule("/lib/regional-zones-data.ts");
const { invalidatePublishedPricingCache, pricesForArea } = await vite.ssrLoadModule("/lib/pricing.ts");
const { routeHasAllPrices } = await vite.ssrLoadModule("/lib/vehicle-routes.ts");
const { validTransferPrice } = await vite.ssrLoadModule("/lib/booking-quote-check.ts");
const { areaHourlyPrices, hourlyAreaSettings } = await vite.ssrLoadModule("/lib/hourly-area-pricing.ts");
const { hourlyQuoteVehicleAvailable } = await vite.ssrLoadModule("/lib/hourly-city-pricing.ts");
const { fetchLivePricingCatalog } = await vite.ssrLoadModule("/lib/live-pricing-catalog.ts");
const { resolveTransferRoutePage } = await vite.ssrLoadModule("/lib/transfer-routes-server.ts");
const { evaluateContractRate } = await vite.ssrLoadModule("/lib/modules/pricing/agency-contracts.ts");
const { executeCustomerTool } = await vite.ssrLoadModule("/lib/ai/core/tools.ts");
const fareQuoteRoute = await vite.ssrLoadModule("/app/api/fare-quote/route.ts");
const checkoutRoute = await vite.ssrLoadModule("/app/api/checkout/route.ts");

const kohChangMainRing = [...HOURLY_AREAS.find((a) => a.slug === "koh-chang").polygons]
  .sort((a, b) => b.length - a.length)[0]
  .map(([lat, lng]) => ({ lat, lng }));

const TRAT_ISLANDS_POLYGONS = [
  [
    { lat: 12.315, lng: 102.27 },
    { lat: 12.32, lng: 102.42 },
    { lat: 12.3, lng: 102.58 },
    { lat: 12.22, lng: 102.62 },
    { lat: 12.01, lng: 102.63 },
    { lat: 11.99, lng: 102.54 },
    { lat: 12.11, lng: 102.46 },
    { lat: 12.135, lng: 102.38 },
    { lat: 12.135, lng: 102.28 },
    { lat: 12.21, lng: 102.255 },
    { lat: 12.315, lng: 102.27 },
  ],
  kohChangMainRing,
  [
    { lat: 11.735, lng: 102.515 },
    { lat: 11.735, lng: 102.605 },
    { lat: 11.65, lng: 102.615 },
    { lat: 11.555, lng: 102.58 },
    { lat: 11.555, lng: 102.505 },
    { lat: 11.645, lng: 102.495 },
    { lat: 11.735, lng: 102.515 },
  ],
  [
    { lat: 11.848, lng: 102.45 },
    { lat: 11.848, lng: 102.525 },
    { lat: 11.79, lng: 102.525 },
    { lat: 11.79, lng: 102.448 },
    { lat: 11.848, lng: 102.45 },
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
  bkk: { latitude: 13.69, longitude: 100.7501 },
  sukhumvit: { latitude: 13.7367, longitude: 100.5604 },
  pattaya: { latitude: 12.9346, longitude: 100.8836 },
  huaHin: { latitude: 12.5684, longitude: 99.9577 },
  rayong: { latitude: 12.6814, longitude: 101.2816 },
  banPhe: { latitude: 12.6331, longitude: 101.4411 },
  aoThammachat: { latitude: 12.1758, longitude: 102.3023 },
  laemSok: { latitude: 12.031, longitude: 102.585 },
  kohChang: { latitude: 12.106, longitude: 102.274 },
  kohKood: { latitude: 11.655, longitude: 102.548 },
};

globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.startsWith("https://places.googleapis.com/v1/places/")) {
    const id = u.split("/").at(-1).split("?")[0];
    return Response.json({ id, formattedAddress: id, location: places[id] });
  }
  if (u.startsWith("https://routes.googleapis.com/")) {
    return Response.json({ routes: [{ distanceMeters: 250000, duration: "12000s", polyline: { encodedPolyline: "abc" } }] });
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

// Seed all 4 Trat/Koh Chang/Koh Kood areas WITH stale luxury_minivan rules + 3 control areas WITH luxury_minivan.
const SEED_AREAS = [
  {
    id: "bangkok-trat-koh-chang-kood",
    name: "Trat, Koh Chang, Koh Kood & Koh Mak (Bangkok)",
    code: "BKK_ALL_TRAT_ISLANDS",
    priority: 75,
    originCode: "BKK_ALL_BIDIR",
    polygons: TRAT_ISLANDS_POLYGONS,
    prices: { economy_sedan: 3800, comfort_sedan: 4000, comfort_suv: 4000, premium_minivan: 4500, luxury_minivan: 8500 },
  },
  {
    id: "pattaya-trat-koh-chang-kood",
    name: "Trat, Koh Chang, Koh Kood & Koh Mak (Pattaya)",
    code: "PATTAYA_TRAT_ISLANDS",
    priority: 78,
    originCode: "PATTAYA_BIDIR",
    polygons: TRAT_ISLANDS_POLYGONS,
    prices: { economy_sedan: 3400, comfort_sedan: 3700, comfort_suv: 3800, premium_minivan: 4500, luxury_minivan: 7800 },
  },
  {
    id: "rayong-trat-koh-chang-kood",
    name: "Trat, Koh Chang, Koh Kood & Koh Mak (Rayong)",
    code: "RAYONG_TRAT_ISLANDS",
    priority: 77,
    originCode: "RAYONG_BIDIR",
    polygons: TRAT_ISLANDS_POLYGONS,
    prices: { economy_sedan: 3000, comfort_sedan: 3300, comfort_suv: 3400, premium_minivan: 3900, luxury_minivan: 7000 },
  },
  {
    id: "ban-phe-trat-koh-chang-kood",
    name: "Trat, Koh Chang, Koh Kood & Koh Mak (Ban Phe)",
    code: "BAN_PHE_TRAT_ISLANDS",
    priority: 77,
    originCode: "BAN_PHE_BIDIR",
    polygons: TRAT_ISLANDS_POLYGONS,
    prices: { economy_sedan: 3000, comfort_sedan: 3300, comfort_suv: 3400, premium_minivan: 3900, luxury_minivan: 7000 },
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
    id: "bkk-dmk-bangkok-rattanakosin",
    name: "Bangkok East (BKK/DMK)",
    code: "BKK_DMK_BKK_EAST",
    priority: 80,
    originCode: "BKK_DMK_BIDIR",
    polygons: BANGKOK_RATTANAKOSIN_POLYGONS,
    prices: { economy_sedan: 700, comfort_sedan: 800, comfort_suv: 900, premium_minivan: 1300, luxury_minivan: 2600 },
  },
];

for (const area of SEED_AREAS) {
  await seedArea(area);
}

// Seed hourly_area_rates including stale active luxury_minivan on koh-chang + normal bangkok.
await d1.batch([
  d1.prepare(`INSERT INTO hourly_area_rates(id,area_slug,vehicle_id,hourly_rate,active,sort_order,updated_at) VALUES
    ('koh-chang:_area','koh-chang','_area',0,1,1,datetime('now')),
    ('koh-chang:economy_sedan','koh-chang','economy_sedan',300,1,0,datetime('now')),
    ('koh-chang:comfort_sedan','koh-chang','comfort_sedan',350,1,0,datetime('now')),
    ('koh-chang:comfort_suv','koh-chang','comfort_suv',400,1,0,datetime('now')),
    ('koh-chang:premium_minivan','koh-chang','premium_minivan',450,1,0,datetime('now')),
    ('koh-chang:luxury_minivan','koh-chang','luxury_minivan',900,1,0,datetime('now')),
    ('bangkok:_area','bangkok','_area',0,1,0,datetime('now')),
    ('bangkok:economy_sedan','bangkok','economy_sedan',300,1,0,datetime('now')),
    ('bangkok:luxury_minivan','bangkok','luxury_minivan',900,1,0,datetime('now'))
    ON CONFLICT(id) DO UPDATE SET active=excluded.active, hourly_rate=excluded.hourly_rate`),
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
        "cf-connecting-ip": `kc-test-${seq++}`,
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

test("1. Defense-in-depth: fare-quote excludes luxury_minivan on ALL 4 Koh Chang/Koh Kood corridors in BOTH directions even with stale D1 rows", async () => {
  const pairs = [
    ["bkk", "kohChang", 3800],
    ["kohChang", "bkk", 3800],
    ["bkk", "kohKood", 3800],
    ["kohKood", "bkk", 3800],
    ["pattaya", "kohChang", 3400],
    ["kohChang", "pattaya", 3400],
    ["rayong", "kohKood", 3000],
    ["kohKood", "rayong", 3000],
    ["banPhe", "aoThammachat", 3000],
    ["laemSok", "banPhe", 3000],
  ];

  for (const [from, to, expectedEco] of pairs) {
    const { status, body } = await callFareQuote(from, to);
    assert.equal(status, 200, `${from} -> ${to}: ${JSON.stringify(body)}`);
    assert.equal("luxury_minivan" in body.prices, false, `${from} -> ${to} must strip luxury_minivan`);
    assert.deepEqual(
      Object.keys(body.prices).sort(),
      ["comfort_sedan", "comfort_suv", "economy_sedan", "premium_minivan"],
      `${from} -> ${to} must keep the 4 regular vehicles`,
    );
    assert.equal(body.prices.economy_sedan.total, expectedEco);
    assert.equal(routeHasAllPrices(body.prices, places[from], places[to]), true);
  }

  // Control routes still expose luxury_minivan (Alphard) normally.
  for (const [from, to, expectedAlphard] of [
    ["bkk", "pattaya", 4300],
    ["pattaya", "bkk", 4300],
    ["bkk", "huaHin", 5500],
    ["huaHin", "bkk", 5500],
    ["bkk", "sukhumvit", 2600],
  ]) {
    const { status, body } = await callFareQuote(from, to);
    assert.equal(status, 200, `${from} -> ${to}: ${JSON.stringify(body)}`);
    assert.equal(body.prices.luxury_minivan?.total, expectedAlphard, `${from} -> ${to} must keep Alphard`);
  }
});

test("2. Checkout API & quote-check guard reject vehicle=luxury_minivan on Koh Chang / Koh Kood quotes (even if quote JSON is forged)", async () => {
  const { status, body: kcQuote } = await callFareQuote("bkk", "kohChang");
  assert.equal(status, 200);
  const { status: revStatus, body: kcRevQuote } = await callFareQuote("kohChang", "bkk");
  assert.equal(revStatus, 200);

  // Tamper the persisted quote JSON to simulate an older quote or forged price containing luxury_minivan.
  const forgedPrices = JSON.stringify({
    ...kcQuote.prices,
    luxury_minivan: { total: 8500, basePrice: 8500, distanceSurcharge: 0 },
  });
  await d1
    .prepare("UPDATE fare_quotes SET vehicle_prices_json = ? WHERE id = ?")
    .bind(forgedPrices, kcQuote.quoteId)
    .run();

  const storedQuote = await d1
    .prepare("SELECT * FROM fare_quotes WHERE id = ?")
    .bind(kcQuote.quoteId)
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

  // Attempt checkout POST with vehicle: "luxury_minivan" on Koh Chang outbound & reverse quotes.
  for (const quoteId of [kcQuote.quoteId, kcRevQuote.quoteId]) {
    const res = await checkoutRoute.POST(
      new Request("https://waydidi.com/api/checkout", {
        method: "POST",
        headers: {
          origin: "https://waydidi.com",
          "content-type": "application/json",
          "cf-connecting-ip": `kc-checkout-${seq++}`,
        },
        body: JSON.stringify({
          checkoutAttemptId: crypto.randomUUID(),
          serviceType: "transfer",
          fareQuoteId: quoteId,
          pickup: "Suvarnabhumi Airport (BKK)",
          dropoff: "Koh Chang White Sand Beach",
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
  }
});

test("3. Hourly pricing, Live Pricing Catalog, SEO transfer pages, Agency contracts, and Sales AI all strip Alphard for Koh Chang/Koh Kood", async () => {
  // Hourly pricing
  const hourlySettings = await hourlyAreaSettings();
  const kcHourly = hourlySettings.find((a) => a.slug === "koh-chang");
  const bkkHourly = hourlySettings.find((a) => a.slug === "bangkok");
  assert.equal(kcHourly?.rates.luxury_minivan.active, false, "koh-chang hourly must disable luxury_minivan");
  assert.equal(bkkHourly?.rates.luxury_minivan.active, true, "bangkok hourly keeps luxury_minivan");
  const kcPrices = await areaHourlyPrices("koh-chang", 4);
  assert.equal("luxury_minivan" in (kcPrices ?? {}), false);
  assert.equal(
    await hourlyQuoteVehicleAvailable(
      {
        areaId: "koh-chang",
        pricingAreaSlug: "koh-chang",
        cityPairId: null,
        pickupLatitude: places.kohChang.latitude,
        pickupLongitude: places.kohChang.longitude,
        dropoffLatitude: null,
        dropoffLongitude: null,
        pickupText: "Koh Chang",
        dropoffText: null,
      },
      "luxury_minivan",
    ),
    false,
  );

  // Live Pricing Catalog (/api/pricing/live, /llms.txt, /llms-full.txt)
  const catalog = await fetchLivePricingCatalog();
  for (const areaId of [
    "bangkok-trat-koh-chang-kood",
    "pattaya-trat-koh-chang-kood",
    "rayong-trat-koh-chang-kood",
    "ban-phe-trat-koh-chang-kood",
  ]) {
    const entry = catalog.transferAreas.find((a) => a.id === areaId);
    assert.ok(entry, `catalog must include ${areaId}`);
    assert.equal("luxury_minivan" in entry.vehicleBaseThb, false, `catalog ${areaId} must exclude luxury_minivan`);
    assert.equal(Object.keys(entry.vehicleBaseThb).length, 4, `catalog ${areaId} keeps 4 classes`);
  }
  const pattayaCatalog = catalog.transferAreas.find((a) => a.id === "bkk-airport-pattaya");
  assert.equal(pattayaCatalog?.vehicleBaseThb.luxury_minivan, 4300);
  const kcHourlyCatalog = catalog.hourlyAreas.find((a) => a.slug === "koh-chang");
  assert.equal("luxury_minivan" in (kcHourlyCatalog?.hourlyRateThb ?? {}), false);

  // Curated SEO transfer pages (both directions)
  for (const slug of [
    "bangkok-to-koh-chang-ferry-pier",
    "koh-chang-ferry-pier-to-bangkok",
    "bkk-airport-to-laem-sok-pier",
    "laem-sok-pier-to-bkk-airport",
    "pattaya-to-koh-chang-ferry-pier",
    "koh-chang-ferry-pier-to-pattaya",
  ]) {
    const page = await resolveTransferRoutePage(slug);
    assert.equal(page?.indexable, true, `${slug} must stay indexable`);
    assert.equal("luxury_minivan" in (page?.pricesMinor ?? {}), false, `${slug} must exclude luxury_minivan`);
    assert.equal(Object.keys(page?.pricesMinor ?? {}).length, 4, `${slug} must keep 4 classes`);
  }

  // Agency contract evaluator blocks luxury_minivan on Koh Chang / Koh Kood routes
  const sampleContract = {
    id: "c1",
    agency_id: "ag1",
    name: "Test Agency",
    effective_from: "2026-01-01",
    effective_to: null,
    currency: "THB",
    rate_card_json: JSON.stringify([
      { routeKey: "BKK-to-Koh-Chang", vehicleClass: "luxury_minivan", priceMinor: 850000 },
      { routeKey: "BKK-to-Koh-Chang", vehicleClass: "premium_minivan", priceMinor: 450000 },
      { routeKey: "Koh-Kood-to-BKK", vehicleClass: "luxury_minivan", priceMinor: 850000 },
      { routeKey: "BKK-Pattaya", vehicleClass: "luxury_minivan", priceMinor: 430000 },
    ]),
    terms_json: "{}",
    status: "active",
  };
  assert.equal(
    evaluateContractRate(sampleContract, { serviceDate: "2026-12-29", routeKey: "BKK-to-Koh-Chang", vehicleClass: "luxury_minivan" }).ok,
    false,
  );
  assert.equal(
    evaluateContractRate(sampleContract, { serviceDate: "2026-12-29", routeKey: "Koh-Kood-to-BKK", vehicleClass: "luxury_minivan" }).ok,
    false,
  );
  assert.equal(
    evaluateContractRate(sampleContract, { serviceDate: "2026-12-29", routeKey: "BKK-to-Koh-Chang", vehicleClass: "premium_minivan" }).ok,
    true,
  );
  assert.equal(
    evaluateContractRate(sampleContract, { serviceDate: "2026-12-29", routeKey: "BKK-Pattaya", vehicleClass: "luxury_minivan" }).ok,
    true,
  );

  // Sales AI quote_fare tool strips luxury_minivan on Koh Chang / Koh Kood
  const aiKc = await executeCustomerTool("quote_fare", { pickup: "BKK", dropoff: "Koh Chang" }, { sessionId: "kc-ai", db: d1 });
  assert.equal(aiKc.ok, true);
  assert.equal(aiKc.result.quoted, true);
  assert.equal("luxury_minivan" in (aiKc.result.pricesThb ?? {}), false);
  const aiRev = await executeCustomerTool("quote_fare", { pickup: "Koh Kood", dropoff: "Bangkok" }, { sessionId: "kc-ai-2", db: d1 });
  assert.equal(aiRev.ok, true);
  assert.equal(aiRev.result.quoted, true);
  assert.equal("luxury_minivan" in (aiRev.result.pricesThb ?? {}), false);
  const aiHuaHin = await executeCustomerTool("quote_fare", { pickup: "BKK", dropoff: "Hua Hin" }, { sessionId: "kc-ai-3", db: d1 });
  assert.equal(aiHuaHin.ok, true);
  assert.equal(aiHuaHin.result.pricesThb?.luxury_minivan, 5500);
});

test("4. Double-run idempotency of waydidi-remove-koh-chang-alphard.sql cleans D1 rules while preserving other vehicles and routes", async () => {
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

  const remainingTratLux = await d1
    .prepare(
      `SELECT area_id, vehicle_id FROM pricing_rules
       WHERE vehicle_id = 'luxury_minivan' AND area_id LIKE '%-trat-koh-chang-kood'`,
    )
    .all();
  assert.equal(remainingTratLux.results.length, 0, "0 luxury_minivan rows must remain on *-trat-koh-chang-kood");

  const remainingTratOther = await d1
    .prepare(
      `SELECT area_id, vehicle_id FROM pricing_rules
       WHERE area_id IN (
         'bangkok-trat-koh-chang-kood',
         'pattaya-trat-koh-chang-kood',
         'rayong-trat-koh-chang-kood',
         'ban-phe-trat-koh-chang-kood'
       )`,
    )
    .all();
  assert.equal(remainingTratOther.results.length, 16, "All 4 remaining vehicle classes across all 4 corridors must remain intact");

  const controlLux = await d1
    .prepare(
      `SELECT area_id FROM pricing_rules
       WHERE vehicle_id = 'luxury_minivan'
         AND area_id IN ('bkk-airport-pattaya', 'bangkok-hua-hin', 'bkk-dmk-bangkok-rattanakosin')
       ORDER BY area_id`,
    )
    .all();
  assert.deepEqual(
    controlLux.results.map((r) => r.area_id),
    ["bangkok-hua-hin", "bkk-airport-pattaya", "bkk-dmk-bangkok-rattanakosin"],
  );

  const kcHourlyLux = await d1
    .prepare("SELECT id FROM hourly_area_rates WHERE area_slug = 'koh-chang' AND vehicle_id = 'luxury_minivan'")
    .all();
  assert.equal(kcHourlyLux.results.length, 0);

  const bkkHourlyLux = await d1
    .prepare("SELECT id FROM hourly_area_rates WHERE area_slug = 'bangkok' AND vehicle_id = 'luxury_minivan'")
    .all();
  assert.equal(bkkHourlyLux.results.length, 1);

  // Confirm live pricing and fare-quote stay green after cleanup.
  const direct = await pricesForArea("bangkok-trat-koh-chang-kood", 300000);
  assert.deepEqual(Object.keys(direct).sort(), ["comfort_sedan", "comfort_suv", "economy_sedan", "premium_minivan"]);
  const { status, body } = await callFareQuote("kohKood", "bkk");
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(body.prices).sort(), ["comfort_sedan", "comfort_suv", "economy_sedan", "premium_minivan"]);
});
