import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import test, { after } from "node:test";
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
const d1 = await mf.getD1Database("DB");
for (const name of (await readdir(`${root}/drizzle`)).filter((n) => n.endsWith(".sql")).sort()) {
  const statements = migrationStatements(await readFile(`${root}/drizzle/${name}`, "utf8")).filter((s) => s.trim());
  if (statements.length) await d1.batch(statements.map((s) => d1.prepare(s)));
}
await d1.prepare("UPDATE price_seasons SET active = 0").run();

globalThis.__priority3Env = {
  DB: d1,
  GOOGLE_MAPS_SERVER_KEY: "mock",
  RATE_LIMIT_SALT: "test-private-salt",
};
const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "priority3-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0priority3-env";
      },
      load(id) {
        if (id === "\0priority3-env") return "export const env=globalThis.__priority3Env";
      },
    },
  ],
  server: { middlewareMode: true },
});

const originalFetch = globalThis.fetch;
after(async () => {
  globalThis.fetch = originalFetch;
  await vite.close();
  await mf.dispose();
  delete globalThis.__priority3Env;
});

const { VEHICLES } = await vite.ssrLoadModule("/lib/vehicles.ts");
const { CLIENT_VEHICLE_CAPACITY } = await vite.ssrLoadModule("/lib/vehicle-catalog.ts");
const { HOURLY_AREAS } = await vite.ssrLoadModule("/lib/hourly-areas-data.ts");
const { BANGKOK_RATTANAKOSIN_POLYGONS, BANGKOK_THONBURI_POLYGONS } = await vite.ssrLoadModule("/lib/bangkok-zones-data.ts");
const hourlyPolicy = await vite.ssrLoadModule("/lib/hourly-policy.ts");
const hourlyAreaPricing = await vite.ssrLoadModule("/lib/hourly-area-pricing.ts");
const validation = await vite.ssrLoadModule("/lib/booking-validation.ts");
const { matchPublishedArea } = await vite.ssrLoadModule("/lib/pricing.ts");
const fareRoute = await vite.ssrLoadModule("/app/api/fare-quote/route.ts");
const hourlyQuoteRoute = await vite.ssrLoadModule("/app/api/hourly-quote/route.ts");
const hourlyAreasRoute = await vite.ssrLoadModule("/app/api/hourly-areas/route.ts");
const livePricingRoute = await vite.ssrLoadModule("/app/api/pricing/live/route.ts");

const SHARED_SQL_PATHS = {
  publish: "C:/Users/aunareeya/OpenBot/Shared/waydidi-pricing-publish.sql",
  kyBpHkt: "C:/Users/aunareeya/OpenBot/Shared/waydidi-pricing-update-ky-bp-hkt.sql",
  priority1: "C:/Users/aunareeya/OpenBot/Shared/waydidi-pricing-priority1-publish.sql",
  priority3Hourly: "C:/Users/aunareeya/OpenBot/Shared/waydidi-pricing-priority3-hourly-publish.sql",
};

const allRings = (slug) =>
  HOURLY_AREAS.find((a) => a.slug === slug).polygons.map((ring) =>
    ring.map(([lat, lng]) => ({ lat, lng })),
  );

const PATTAYA_POLYGONS = allRings("pattaya");
const AYUTTHAYA_POLYGONS = allRings("ayutthaya");
const PHUKET_POLYGONS = allRings("phuket");

const BAN_PHE_POLYGONS = [
  [
    { lat: 12.658, lng: 101.352 },
    { lat: 12.685, lng: 101.405 },
    { lat: 12.685, lng: 101.478 },
    { lat: 12.668, lng: 101.525 },
    { lat: 12.628, lng: 101.528 },
    { lat: 12.616, lng: 101.485 },
    { lat: 12.614, lng: 101.44 },
    { lat: 12.586, lng: 101.418 },
    { lat: 12.586, lng: 101.398 },
    { lat: 12.618, lng: 101.358 },
    { lat: 12.658, lng: 101.352 },
  ],
  [
    { lat: 12.578, lng: 101.452 },
    { lat: 12.577, lng: 101.472 },
    { lat: 12.558, lng: 101.473 },
    { lat: 12.536, lng: 101.462 },
    { lat: 12.512, lng: 101.454 },
    { lat: 12.51, lng: 101.44 },
    { lat: 12.534, lng: 101.438 },
    { lat: 12.564, lng: 101.439 },
    { lat: 12.578, lng: 101.452 },
  ],
];

const KHAO_YAI_POLYGONS = [
  [
    { lat: 14.8, lng: 101.15 },
    { lat: 14.8, lng: 101.65 },
    { lat: 14.4, lng: 101.65 },
    { lat: 14.4, lng: 101.15 },
    { lat: 14.8, lng: 101.15 },
  ],
];

const HUA_HIN_POLYGONS = [
  [
    { lat: 12.885, lng: 99.84 },
    { lat: 12.89, lng: 100.015 },
    { lat: 12.815, lng: 100.015 },
    { lat: 12.73, lng: 99.99 },
    { lat: 12.64, lng: 99.985 },
    { lat: 12.565, lng: 99.995 },
    { lat: 12.505, lng: 100.01 },
    { lat: 12.44, lng: 100.015 },
    { lat: 12.375, lng: 100.025 },
    { lat: 12.33, lng: 100.01 },
    { lat: 12.33, lng: 99.835 },
    { lat: 12.45, lng: 99.81 },
    { lat: 12.6, lng: 99.79 },
    { lat: 12.75, lng: 99.815 },
    { lat: 12.885, lng: 99.84 },
  ],
];

const EXPECTED_HOURLY_CITIES = [
  {
    slug: "bangkok",
    placeId: "sukhumvit",
    sortOrder: 0,
    rates: { economy_sedan: 300, comfort_sedan: 350, comfort_suv: 400, premium_minivan: 450, luxury_minivan: 900 },
  },
  {
    slug: "pattaya",
    placeId: "pattaya",
    sortOrder: 1,
    rates: { economy_sedan: 300, comfort_sedan: 350, comfort_suv: 400, premium_minivan: 450, luxury_minivan: 900 },
  },
  {
    slug: "phuket",
    placeId: "patong",
    sortOrder: 2,
    rates: { economy_sedan: 350, comfort_sedan: 400, comfort_suv: 450, premium_minivan: 500, luxury_minivan: 900 },
  },
  {
    slug: "hua-hin",
    placeId: "huaHin",
    sortOrder: 3,
    rates: { economy_sedan: 300, comfort_sedan: 350, comfort_suv: 400, premium_minivan: 450, luxury_minivan: 900 },
  },
  {
    slug: "ayutthaya",
    placeId: "ayutthaya",
    sortOrder: 4,
    rates: { economy_sedan: 350, comfort_sedan: 400, comfort_suv: 450, premium_minivan: 500, luxury_minivan: 950 },
  },
  {
    slug: "chiang-mai",
    placeId: "chiangMai",
    sortOrder: 5,
    rates: { economy_sedan: 350, comfort_sedan: 400, comfort_suv: 450, premium_minivan: 500, luxury_minivan: 900 },
  },
];

const UNLAUNCHED_HOURLY_SLUGS = ["koh-chang", "kanchanaburi", "krabi", "rayong", "phang-nga"];

const places = {
  bkk: { latitude: 13.69, longitude: 100.7501 },
  dmk: { latitude: 13.9126, longitude: 100.6067 },
  sukhumvit: { latitude: 13.7262, longitude: 100.5698 },
  iconsiam: { latitude: 13.7267, longitude: 100.5105 },
  pattaya: { latitude: 12.9346, longitude: 100.8836 },
  jomtien: { latitude: 12.885, longitude: 100.884 },
  banPhePier: { latitude: 12.6331, longitude: 101.4411 },
  saiKaewKohSamet: { latitude: 12.5633, longitude: 101.4628 },
  hkt: { latitude: 8.1132, longitude: 98.3169 },
  patong: { latitude: 7.8961, longitude: 98.2966 },
  kata: { latitude: 7.8204, longitude: 98.2995 },
  huaHin: { latitude: 12.5684, longitude: 99.9577 },
  ayutthaya: { latitude: 14.3532, longitude: 100.5689 },
  chiangMai: { latitude: 18.7883, longitude: 98.9853 },
  khaoYai: { latitude: 14.7083, longitude: 101.4167 },
};

globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.startsWith("https://places.googleapis.com/v1/places/")) {
    const id = u.split("/").at(-1).split("?")[0];
    return Response.json({ id, formattedAddress: id, location: places[id] });
  }
  if (u.startsWith("https://routes.googleapis.com/")) {
    return Response.json({ routes: [{ distanceMeters: 120000, duration: "7200s", polyline: { encodedPolyline: "xyz" } }] });
  }
  throw Error(`Unexpected network: ${u}`);
};

const date = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
let seq = 0;

async function quoteTransfer(pickupPlaceId, dropoffPlaceId) {
  const response = await fareRoute.POST(
    new Request("https://waydidi.com/api/fare-quote", {
      method: "POST",
      headers: {
        origin: "https://waydidi.com",
        "content-type": "application/json",
        "cf-connecting-ip": `p3-transfer-${seq++}`,
      },
      body: JSON.stringify({
        pickupPlaceId,
        dropoffPlaceId,
        pickupDate: date,
        pickupTime: "10:00",
        timezone: "Asia/Bangkok",
      }),
    }),
  );
  return { status: response.status, body: await response.json() };
}

async function quoteHourly(areaSlug, pickupPlaceId, bookedHours) {
  const response = await hourlyQuoteRoute.POST(
    new Request("https://waydidi.com/api/hourly-quote", {
      method: "POST",
      headers: {
        origin: "https://waydidi.com",
        "content-type": "application/json",
        "cf-connecting-ip": `p3-hourly-${seq++}`,
      },
      body: JSON.stringify({
        areaSlug,
        pickupPlaceId,
        bookedHours,
        pickupDate: date,
        pickupTime: "10:00",
        timezone: "Asia/Bangkok",
      }),
    }),
  );
  return { status: response.status, body: await response.json() };
}

async function execSqlFile(filePath) {
  const sql = await readFile(filePath, "utf8");
  const stmts = migrationStatements(sql).filter((s) => s.trim());
  assert.ok(stmts.length > 0, `No SQL statements parsed from ${filePath}`);
  await d1.batch(stmts.map((s) => d1.prepare(s)));
}

async function upsertAreaInline({ id, name, code, color, priority, originCode, polygons, prices }) {
  const geom = JSON.stringify(polygons);
  const stmts = [
    `INSERT INTO pricing_areas(id,name,code,color,pricing_type,priority,status,draft_geometry_json,published_geometry_json,version,created_at,updated_at,published_at) VALUES('${id}','${name}','${code}','${color}','fixed',${priority},'published','${geom}','${geom}',1,datetime('now'),datetime('now'),datetime('now')) ON CONFLICT(id) DO UPDATE SET name=excluded.name,code=excluded.code,color=excluded.color,pricing_type=excluded.pricing_type,priority=excluded.priority,status='published',draft_geometry_json=excluded.draft_geometry_json,published_geometry_json=excluded.published_geometry_json,version=pricing_areas.version+1,published_at=datetime('now'),updated_at=datetime('now')`,
    `DELETE FROM pricing_rules WHERE area_id='${id}'`,
    `INSERT INTO pricing_rules(id,area_id,origin_code,vehicle_id,base_price,included_distance_km,extra_price_per_km,fixed_price,active,version,updated_at) VALUES
      ('${id}-economy_sedan','${id}','${originCode}','economy_sedan',${prices.economy_sedan},0,0,${prices.economy_sedan},1,1,datetime('now')),
      ('${id}-comfort_sedan','${id}','${originCode}','comfort_sedan',${prices.comfort_sedan ?? 0},0,0,${prices.comfort_sedan ?? 0},${prices.comfort_sedan ? 1 : 0},1,datetime('now')),
      ('${id}-comfort_bmw','${id}','${originCode}','comfort_bmw',${prices.comfort_bmw ?? 0},0,0,${prices.comfort_bmw ?? 0},${prices.comfort_bmw ? 1 : 0},1,datetime('now')),
      ('${id}-comfort_suv','${id}','${originCode}','comfort_suv',${prices.comfort_suv},0,0,${prices.comfort_suv},1,1,datetime('now')),
      ('${id}-premium_minivan','${id}','${originCode}','premium_minivan',${prices.premium_minivan},0,0,${prices.premium_minivan},1,1,datetime('now')),
      ('${id}-luxury_minivan','${id}','${originCode}','luxury_minivan',${prices.luxury_minivan ?? 0},0,0,${prices.luxury_minivan ?? 0},${prices.luxury_minivan ? 1 : 0},1,datetime('now'))`,
  ];
  await d1.batch(stmts.map((s) => d1.prepare(s)));
}

async function applyPriority3InlineOnce() {
  // Part A: Ban Phe rule adjustments, Phuket 5-vehicle activation, new bkk-airport-pattaya (priority 86)
  await d1.batch([
    d1.prepare("DELETE FROM pricing_rules WHERE area_id='bangkok-ban-phe-koh-samet'"),
    d1.prepare(`INSERT INTO pricing_rules(id,area_id,origin_code,vehicle_id,base_price,included_distance_km,extra_price_per_km,fixed_price,active,version,updated_at) VALUES
      ('bangkok-ban-phe-koh-samet-economy_sedan','bangkok-ban-phe-koh-samet','BKK_ALL_BIDIR','economy_sedan',2000,0,0,2000,1,1,datetime('now')),
      ('bangkok-ban-phe-koh-samet-comfort_sedan','bangkok-ban-phe-koh-samet','BKK_ALL_BIDIR','comfort_sedan',2300,0,0,2300,1,1,datetime('now')),
      ('bangkok-ban-phe-koh-samet-comfort_bmw','bangkok-ban-phe-koh-samet','BKK_ALL_BIDIR','comfort_bmw',0,0,0,0,0,1,datetime('now')),
      ('bangkok-ban-phe-koh-samet-comfort_suv','bangkok-ban-phe-koh-samet','BKK_ALL_BIDIR','comfort_suv',2400,0,0,2400,1,1,datetime('now')),
      ('bangkok-ban-phe-koh-samet-premium_minivan','bangkok-ban-phe-koh-samet','BKK_ALL_BIDIR','premium_minivan',3000,0,0,3000,1,1,datetime('now')),
      ('bangkok-ban-phe-koh-samet-luxury_minivan','bangkok-ban-phe-koh-samet','BKK_ALL_BIDIR','luxury_minivan',5500,0,0,5500,1,1,datetime('now'))`),
    d1.prepare("DELETE FROM pricing_rules WHERE area_id='hkt-airport-phuket'"),
    d1.prepare(`INSERT INTO pricing_rules(id,area_id,origin_code,vehicle_id,base_price,included_distance_km,extra_price_per_km,fixed_price,active,version,updated_at) VALUES
      ('hkt-airport-phuket-economy_sedan','hkt-airport-phuket','HKT_BIDIR','economy_sedan',800,0,0,800,1,1,datetime('now')),
      ('hkt-airport-phuket-comfort_sedan','hkt-airport-phuket','HKT_BIDIR','comfort_sedan',1000,0,0,1000,1,1,datetime('now')),
      ('hkt-airport-phuket-comfort_bmw','hkt-airport-phuket','HKT_BIDIR','comfort_bmw',0,0,0,0,0,1,datetime('now')),
      ('hkt-airport-phuket-comfort_suv','hkt-airport-phuket','HKT_BIDIR','comfort_suv',1000,0,0,1000,1,1,datetime('now')),
      ('hkt-airport-phuket-premium_minivan','hkt-airport-phuket','HKT_BIDIR','premium_minivan',1300,0,0,1300,1,1,datetime('now')),
      ('hkt-airport-phuket-luxury_minivan','hkt-airport-phuket','HKT_BIDIR','luxury_minivan',2800,0,0,2800,1,1,datetime('now'))`),
  ]);

  await upsertAreaInline({
    id: "bkk-airport-pattaya",
    name: "Pattaya (Suvarnabhumi Airport BKK)",
    code: "BKK_AIRPORT_PATTAYA",
    color: "#0369A1",
    priority: 86,
    originCode: "BKK_BIDIR",
    polygons: PATTAYA_POLYGONS,
    prices: { economy_sedan: 1200, comfort_sedan: 1400, comfort_suv: 1500, premium_minivan: 2200, luxury_minivan: 4300 },
  });

  // Part B: Hourly 6 launched cities + 5 unlaunched disabled
  const hourlyStmts = [];
  for (const city of EXPECTED_HOURLY_CITIES) {
    hourlyStmts.push(
      d1.prepare(`INSERT INTO hourly_area_rates(id,area_slug,vehicle_id,hourly_rate,active,sort_order,updated_at) VALUES
        ('${city.slug}:_area','${city.slug}','_area',0,1,${city.sortOrder},datetime('now')),
        ('${city.slug}:economy_sedan','${city.slug}','economy_sedan',${city.rates.economy_sedan},1,0,datetime('now')),
        ('${city.slug}:comfort_sedan','${city.slug}','comfort_sedan',${city.rates.comfort_sedan},1,0,datetime('now')),
        ('${city.slug}:comfort_bmw','${city.slug}','comfort_bmw',0,0,0,datetime('now')),
        ('${city.slug}:comfort_suv','${city.slug}','comfort_suv',${city.rates.comfort_suv},1,0,datetime('now')),
        ('${city.slug}:premium_minivan','${city.slug}','premium_minivan',${city.rates.premium_minivan},1,0,datetime('now')),
        ('${city.slug}:luxury_minivan','${city.slug}','luxury_minivan',${city.rates.luxury_minivan},1,0,datetime('now'))
        ON CONFLICT(id) DO UPDATE SET area_slug=excluded.area_slug,vehicle_id=excluded.vehicle_id,hourly_rate=excluded.hourly_rate,active=excluded.active,sort_order=excluded.sort_order,updated_at=excluded.updated_at`),
    );
  }
  hourlyStmts.push(
    d1.prepare(`INSERT INTO hourly_area_rates(id,area_slug,vehicle_id,hourly_rate,active,sort_order,updated_at) VALUES
      ${UNLAUNCHED_HOURLY_SLUGS.map((slug, i) => `('${slug}:_area','${slug}','_area',0,0,${6 + i},datetime('now'))`).join(",")}
      ON CONFLICT(id) DO UPDATE SET active=0,sort_order=excluded.sort_order,updated_at=excluded.updated_at`),
    d1.prepare("UPDATE hourly_area_rates SET active=0,updated_at=datetime('now') WHERE area_slug IN ('koh-chang','kanchanaburi','krabi','rayong','phang-nga') AND vehicle_id!='_area'"),
  );
  await d1.batch(hourlyStmts);
}

async function seedLiveAndPriority3Twice() {
  const forceInlineFallback = process.env.PRIORITY3_TEST_INLINE_FALLBACK === "1";
  const hasRealSharedSql =
    !forceInlineFallback &&
    existsSync(SHARED_SQL_PATHS.publish) &&
    existsSync(SHARED_SQL_PATHS.kyBpHkt) &&
    existsSync(SHARED_SQL_PATHS.priority1) &&
    existsSync(SHARED_SQL_PATHS.priority3Hourly);

  if (hasRealSharedSql) {
    await execSqlFile(SHARED_SQL_PATHS.publish);
    await execSqlFile(SHARED_SQL_PATHS.kyBpHkt);
    await execSqlFile(SHARED_SQL_PATHS.priority1);
    // Execute Priority 3 + Hourly SQL TWICE to prove full idempotency
    await execSqlFile(SHARED_SQL_PATHS.priority3Hourly);
    await execSqlFile(SHARED_SQL_PATHS.priority3Hourly);
    return { usedRealSharedSql: true };
  }

  // Linux CI inline fallback (all polygon rings mapped)
  const baseAreas = [
    { id: "bkk-dmk-bangkok-rattanakosin", name: "Bangkok East", code: "BKK_DMK_BKK_EAST", color: "#FF8A05", priority: 80, originCode: "BKK_DMK_BIDIR", polygons: BANGKOK_RATTANAKOSIN_POLYGONS, prices: { economy_sedan: 700, comfort_sedan: 800, comfort_bmw: 1300, comfort_suv: 900, premium_minivan: 1300, luxury_minivan: 2600 } },
    { id: "bkk-dmk-bangkok-thonburi", name: "Bangkok West", code: "BKK_DMK_BKK_WEST", color: "#E97D00", priority: 85, originCode: "BKK_DMK_BIDIR", polygons: BANGKOK_THONBURI_POLYGONS, prices: { economy_sedan: 800, comfort_sedan: 900, comfort_bmw: 1400, comfort_suv: 1000, premium_minivan: 1400, luxury_minivan: 2700 } },
    { id: "bangkok-east-pattaya", name: "Pattaya East", code: "BKK_EAST_PATTAYA", color: "#0EA5E9", priority: 75, originCode: "BKK_RATTANAKOSIN_BIDIR", polygons: PATTAYA_POLYGONS, prices: { economy_sedan: 1400, comfort_sedan: 1600, comfort_suv: 1700, premium_minivan: 2400, luxury_minivan: 4500 } },
    { id: "bangkok-west-pattaya", name: "Pattaya West", code: "BKK_WEST_PATTAYA", color: "#0284C7", priority: 76, originCode: "BKK_THONBURI_BIDIR", polygons: PATTAYA_POLYGONS, prices: { economy_sedan: 1500, comfort_sedan: 1700, comfort_suv: 1800, premium_minivan: 2500, luxury_minivan: 4600 } },
    { id: "bangkok-east-ayutthaya", name: "Ayutthaya East", code: "BKK_EAST_AYUTTHAYA", color: "#8B5CF6", priority: 75, originCode: "BKK_RATTANAKOSIN_BIDIR", polygons: AYUTTHAYA_POLYGONS, prices: { economy_sedan: 1400, comfort_sedan: 1600, comfort_suv: 1700, premium_minivan: 2400, luxury_minivan: 4500 } },
    { id: "bangkok-west-ayutthaya", name: "Ayutthaya West", code: "BKK_WEST_AYUTTHAYA", color: "#7C3AED", priority: 76, originCode: "BKK_THONBURI_BIDIR", polygons: AYUTTHAYA_POLYGONS, prices: { economy_sedan: 1500, comfort_sedan: 1700, comfort_suv: 1800, premium_minivan: 2500, luxury_minivan: 4600 } },
    { id: "hkt-airport-phuket", name: "Phuket", code: "HKT_PHUKET", color: "#8B5CF6", priority: 80, originCode: "HKT_BIDIR", polygons: PHUKET_POLYGONS, prices: { economy_sedan: 800, comfort_suv: 1000, premium_minivan: 1300 } },
    { id: "bangkok-khao-yai", name: "Khao Yai", code: "BKK_ALL_KHAO_YAI", color: "#16A34A", priority: 75, originCode: "BKK_ALL_BIDIR", polygons: KHAO_YAI_POLYGONS, prices: { economy_sedan: 2200, comfort_sedan: 2500, comfort_suv: 2500, premium_minivan: 3500, luxury_minivan: 6500 } },
    { id: "bangkok-ban-phe-koh-samet", name: "Ban Phe & Koh Samet", code: "BKK_ALL_BAN_PHE", color: "#0891B2", priority: 75, originCode: "BKK_ALL_BIDIR", polygons: BAN_PHE_POLYGONS, prices: { economy_sedan: 2000, comfort_sedan: 2400, comfort_suv: 2400, premium_minivan: 3400, luxury_minivan: 5500 } },
    { id: "bangkok-hua-hin", name: "Hua Hin", code: "BKK_ALL_HUA_HIN", color: "#2563EB", priority: 75, originCode: "BKK_ALL_BIDIR", polygons: HUA_HIN_POLYGONS, prices: { economy_sedan: 2000, comfort_sedan: 2300, comfort_suv: 2400, premium_minivan: 3000, luxury_minivan: 5500 } },
  ];
  for (const area of baseAreas) await upsertAreaInline(area);
  await applyPriority3InlineOnce();
  await applyPriority3InlineOnce();
  return { usedRealSharedSql: false };
}

function totalsOf(body) {
  return Object.fromEntries(Object.entries(body.prices).map(([k, v]) => [k, v.total]));
}

test("Economy Sedan carries 1-2 passengers, Comfort Sedan 3 (bags 2), and Hourly policy v4 enforces 4h minimum and fixed HOURLY_RATES", () => {
  assert.equal(VEHICLES.economy_sedan.passengers, 2);
  assert.equal(VEHICLES.economy_sedan.bags, 2);
  assert.equal(VEHICLES.comfort_sedan.passengers, 3);
  assert.equal(VEHICLES.comfort_sedan.bags, 2);
  assert.equal("comfort_bmw" in VEHICLES, false);
  assert.equal(CLIENT_VEHICLE_CAPACITY.economy_sedan.passengers, 2);
  assert.equal(CLIENT_VEHICLE_CAPACITY.comfort_sedan.passengers, 3);
  assert.equal("comfort_bmw" in CLIENT_VEHICLE_CAPACITY, false);

  assert.equal(hourlyPolicy.HOURLY_MIN_HOURS, 4);
  assert.equal(hourlyAreaPricing.HOURLY_MIN_HOURS, 4);
  assert.equal(hourlyPolicy.HOURLY_MAX_HOURS, 10);
  assert.equal(hourlyAreaPricing.HOURLY_MAX_HOURS, 10);
  assert.equal(hourlyPolicy.HOURLY_POLICY_VERSION, 4);
  assert.deepEqual(hourlyPolicy.HOURLY_RATES, {
    economy_sedan: 300,
    comfort_sedan: 350,
    comfort_suv: 400,
    premium_minivan: 450,
    luxury_minivan: 900,
  });
  assert.ok(hourlyPolicy.HOURLY_RATES.comfort_sedan < hourlyPolicy.HOURLY_RATES.comfort_suv);

  const now = Date.now();
  const baseQuoteWindow = {
    createdAt: new Date(now - 60_000).toISOString(),
    expiresAt: new Date(now + 20 * 60_000).toISOString(),
  };
  assert.equal(hourlyPolicy.validHourlyQuoteWindow({ ...baseQuoteWindow, pricingVersion: 3 }, now), false);
  assert.equal(hourlyPolicy.validHourlyQuoteWindow({ ...baseQuoteWindow, pricingVersion: 4 }, now), true);

  assert.equal(
    validation.hourlyQuoteInputSchema.safeParse({
      areaSlug: "bangkok",
      pickupPlaceId: "sukhumvit",
      bookedHours: 3,
      pickupDate: date,
      pickupTime: "10:00",
      timezone: "Asia/Bangkok",
    }).success,
    false,
    "hourlyQuoteInputSchema must reject 3h",
  );
  assert.equal(
    validation.hourlyQuoteInputSchema.safeParse({
      areaSlug: "bangkok",
      pickupPlaceId: "sukhumvit",
      bookedHours: 4,
      pickupDate: date,
      pickupTime: "10:00",
      timezone: "Asia/Bangkok",
    }).success,
    true,
    "hourlyQuoteInputSchema must accept 4h",
  );
});

test("Priority 3 + Hourly 6-city idempotent D1 publish SQL quotes exact transfer fixes and two-tier 4h..10h city rates", async () => {
  const { usedRealSharedSql } = await seedLiveAndPriority3Twice();
  if (process.env.PRIORITY3_TEST_INLINE_FALLBACK === "1") {
    assert.equal(usedRealSharedSql, false, "PRIORITY3_TEST_INLINE_FALLBACK=1 must exercise inline fallback path");
  }

  // Verify double-run idempotency on new bkk-airport-pattaya area
  const bkkPattayaRow = await d1
    .prepare("SELECT id, code, priority, status, version FROM pricing_areas WHERE id = 'bkk-airport-pattaya'")
    .first();
  assert.equal(bkkPattayaRow?.status, "published");
  assert.equal(bkkPattayaRow?.priority, 86);
  assert.equal(bkkPattayaRow?.code, "BKK_AIRPORT_PATTAYA");
  assert.equal(bkkPattayaRow?.version, 2, "bkk-airport-pattaya must be version 2 after double idempotent run");

  // 1) BKK <-> Pattaya / Jomtien hits bkk-airport-pattaya (1200 / 1400 / 1500 / 2200 / 4300, no BMW)
  const expectedBkkPattaya = {
    economy_sedan: 1200,
    comfort_sedan: 1400,
    comfort_suv: 1500,
    premium_minivan: 2200,
    luxury_minivan: 4300,
  };
  for (const dest of ["pattaya", "jomtien"]) {
    const mFwd = await matchPublishedArea(
      { lat: places[dest].latitude, lng: places[dest].longitude },
      { lat: places.bkk.latitude, lng: places.bkk.longitude },
    );
    const mRev = await matchPublishedArea(
      { lat: places.bkk.latitude, lng: places.bkk.longitude },
      { lat: places[dest].latitude, lng: places[dest].longitude },
    );
    assert.equal(mFwd?.id, "bkk-airport-pattaya", `BKK -> ${dest} must hit bkk-airport-pattaya`);
    assert.equal(mRev?.id, "bkk-airport-pattaya", `${dest} -> BKK must hit bkk-airport-pattaya`);

    for (const [a, b] of [["bkk", dest], [dest, "bkk"]]) {
      const res = await quoteTransfer(a, b);
      assert.equal(res.status, 200, `${a} -> ${b}: ${JSON.stringify(res.body)}`);
      assert.deepEqual(totalsOf(res.body), expectedBkkPattaya, `${a} -> ${b}`);
      assert.equal("comfort_bmw" in res.body.prices, false, `${a} -> ${b} must omit BMW`);
    }
  }

  // 2) Bangkok East hotel & DMK <-> Pattaya stay 1400; Thonburi <-> Pattaya stays 1500
  const expectedEastPattaya = {
    economy_sedan: 1400,
    comfort_sedan: 1600,
    comfort_suv: 1700,
    premium_minivan: 2400,
    luxury_minivan: 4500,
  };
  const expectedWestPattaya = {
    economy_sedan: 1500,
    comfort_sedan: 1700,
    comfort_suv: 1800,
    premium_minivan: 2500,
    luxury_minivan: 4600,
  };
  for (const origin of ["sukhumvit", "dmk"]) {
    const m = await matchPublishedArea(
      { lat: places.pattaya.latitude, lng: places.pattaya.longitude },
      { lat: places[origin].latitude, lng: places[origin].longitude },
    );
    assert.equal(m?.id, "bangkok-east-pattaya", `${origin} -> pattaya must stay bangkok-east-pattaya`);
    for (const [a, b] of [[origin, "pattaya"], ["pattaya", origin]]) {
      const res = await quoteTransfer(a, b);
      assert.equal(res.status, 200);
      assert.deepEqual(totalsOf(res.body), expectedEastPattaya, `${a} -> ${b}`);
    }
  }
  for (const [a, b] of [["iconsiam", "pattaya"], ["pattaya", "iconsiam"]]) {
    const res = await quoteTransfer(a, b);
    assert.equal(res.status, 200);
    assert.deepEqual(totalsOf(res.body), expectedWestPattaya, `${a} -> ${b}`);
  }

  // 3) Ban Phe Pier & Koh Samet updated: comfort_sedan = 2300, premium_minivan = 3000
  const expectedBanPhe = {
    economy_sedan: 2000,
    comfort_sedan: 2300,
    comfort_suv: 2400,
    premium_minivan: 3000,
    luxury_minivan: 5500,
  };
  for (const origin of ["bkk", "dmk", "sukhumvit", "iconsiam"]) {
    for (const [a, b] of [[origin, "banPhePier"], ["banPhePier", origin]]) {
      const res = await quoteTransfer(a, b);
      assert.equal(res.status, 200, `${a} -> ${b}`);
      assert.deepEqual(totalsOf(res.body), expectedBanPhe, `${a} -> ${b}`);
      assert.equal("comfort_bmw" in res.body.prices, false);
    }
  }

  // 4) Phuket HKT <-> Patong / Kata updated: comfort_sedan = 1000 (4 regular classes active; BMW & Southern Alphard stripped)
  const expectedPhuket = {
    economy_sedan: 800,
    comfort_sedan: 1000,
    comfort_suv: 1000,
    premium_minivan: 1300,
  };
  for (const dest of ["patong", "kata"]) {
    for (const [a, b] of [["hkt", dest], [dest, "hkt"]]) {
      const res = await quoteTransfer(a, b);
      assert.equal(res.status, 200, `${a} -> ${b}`);
      assert.deepEqual(totalsOf(res.body), expectedPhuket, `${a} -> ${b}`);
      assert.equal("comfort_bmw" in res.body.prices, false);
      assert.equal("luxury_minivan" in res.body.prices, false);
    }
  }

  // 5) Unrelated live areas remain untouched
  const bkkCity = await quoteTransfer("bkk", "sukhumvit");
  assert.equal(bkkCity.status, 200);
  assert.equal(bkkCity.body.prices.economy_sedan.total, 700);
  assert.equal("comfort_bmw" in bkkCity.body.prices, false);

  const bkkHuaHin = await quoteTransfer("bkk", "huaHin");
  assert.equal(bkkHuaHin.status, 200);
  assert.equal(bkkHuaHin.body.prices.economy_sedan.total, 2000);

  // 6) Hourly Driver 6-city two-tier launch verification
  const settings = await hourlyAreaPricing.hourlyAreaSettings();
  const activeSlugs = settings.filter((a) => a.active).map((a) => a.slug);
  assert.deepEqual(activeSlugs, EXPECTED_HOURLY_CITIES.map((c) => c.slug));
  for (const slug of UNLAUNCHED_HOURLY_SLUGS) {
    assert.equal(settings.find((a) => a.slug === slug)?.active, false, `${slug} must be inactive`);
    assert.equal(await hourlyAreaPricing.areaHourlyPrices(slug, 4), null, `${slug} must not quote`);
  }

  const areasRes = await hourlyAreasRoute.GET();
  assert.equal(areasRes.status, 200);
  assert.deepEqual((await areasRes.json()).areas, EXPECTED_HOURLY_CITIES.map((c) => c.slug));

  const liveRes = await livePricingRoute.GET();
  assert.equal(liveRes.status, 200);
  const liveBody = await liveRes.json();
  assert.deepEqual(
    liveBody.hourlyAreas.map((a) => a.slug),
    EXPECTED_HOURLY_CITIES.map((c) => c.slug),
  );
  const activeRatesForCity = (city) =>
    city.slug === "phuket"
      ? Object.fromEntries(Object.entries(city.rates).filter(([veh]) => veh !== "luxury_minivan"))
      : city.rates;

  for (const city of EXPECTED_HOURLY_CITIES) {
    const expectedRates = activeRatesForCity(city);
    const liveCity = liveBody.hourlyAreas.find((a) => a.slug === city.slug);
    assert.deepEqual(liveCity?.hourlyRateThb, expectedRates, `live /api/pricing/live hourly rates for ${city.slug}`);
    assert.equal(liveCity?.minHourlyRateThb, city.rates.economy_sedan);
  }

  // Verify all 6 hourly cities at 4h, 8h, 10h via areaHourlyPrices + live /api/hourly-quote
  for (const city of EXPECTED_HOURLY_CITIES) {
    const expectedRates = activeRatesForCity(city);
    assert.ok(
      city.rates.comfort_sedan < city.rates.comfort_suv,
      `${city.slug} must satisfy Comfort < SUV`,
    );
    // 3h rejected by both areaHourlyPrices and /api/hourly-quote
    assert.equal(await hourlyAreaPricing.areaHourlyPrices(city.slug, 3), null, `${city.slug} rejects 3h`);
    const q3 = await quoteHourly(city.slug, city.placeId, 3);
    assert.equal(q3.status, 400, `/api/hourly-quote ${city.slug} 3h must return 400`);

    for (const hours of [4, 8, 10]) {
      const prices = await hourlyAreaPricing.areaHourlyPrices(city.slug, hours);
      assert.ok(prices, `${city.slug} ${hours}h must return prices`);
      assert.equal("comfort_bmw" in prices, false, `${city.slug} must omit BMW`);
      if (city.slug === "phuket") {
        assert.equal("luxury_minivan" in prices, false, "phuket hourly must omit Southern Alphard");
      }
      for (const [veh, rate] of Object.entries(expectedRates)) {
        assert.equal(prices[veh].total, rate * hours, `${city.slug} ${veh} ${hours}h total`);
        assert.equal(prices[veh].extraHourRate, rate, `${city.slug} ${veh} extraHourRate must match city rate`);
      }
    }

    // Live /api/hourly-quote POST check at 4h & 8h
    for (const hours of [4, 8]) {
      const res = await quoteHourly(city.slug, city.placeId, hours);
      assert.equal(res.status, 200, `/api/hourly-quote ${city.slug} ${hours}h: ${JSON.stringify(res.body)}`);
      assert.equal(res.body.bookedHours, hours);
      assert.equal("comfort_bmw" in res.body.prices, false);
      if (city.slug === "phuket") {
        assert.equal("luxury_minivan" in res.body.prices, false, "route phuket hourly must omit Southern Alphard");
      }
      for (const [veh, rate] of Object.entries(expectedRates)) {
        assert.equal(res.body.prices[veh].total, rate * hours, `route ${city.slug} ${veh} ${hours}h`);
        assert.equal(res.body.prices[veh].extraHourRate, rate, `route ${city.slug} ${veh} extraHourRate`);
      }
      const stored = await d1
        .prepare("SELECT pricing_version FROM hourly_quotes WHERE id = ?")
        .bind(res.body.quoteId)
        .first();
      assert.equal(stored?.pricing_version, 4, `${city.slug} quote must store pricing_version = 4`);
    }
  }

  // Unlaunched hourly cities fail closed with 409 HOURLY_UNAVAILABLE on /api/hourly-quote
  for (const slug of UNLAUNCHED_HOURLY_SLUGS) {
    const res = await quoteHourly(slug, "sukhumvit", 4);
    assert.equal(res.status, 409, `${slug} must return 409 HOURLY_UNAVAILABLE`);
    assert.equal(res.body.code, "HOURLY_UNAVAILABLE");
  }
});
