import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import test, { after, beforeEach } from "node:test";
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

globalThis.__priority1Env = {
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
      name: "priority1-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0priority1-env";
      },
      load(id) {
        if (id === "\0priority1-env") return "export const env=globalThis.__priority1Env";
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
  delete globalThis.__priority1Env;
});

const { HOURLY_AREAS } = await vite.ssrLoadModule("/lib/hourly-areas-data.ts");
const { BANGKOK_RATTANAKOSIN_POLYGONS, BANGKOK_THONBURI_POLYGONS } = await vite.ssrLoadModule("/lib/bangkok-zones-data.ts");
const {
  ORIGIN_SCOPES,
  ORIGIN_SCOPE_LABELS,
  ORIGIN_SCOPE_SHORT_LABELS,
  isAirportPoint,
  isOriginScope,
  matchesOriginScope,
} = await vite.ssrLoadModule("/lib/pricing-origin.ts");
const { matchPublishedArea, pricesForArea } = await vite.ssrLoadModule("/lib/pricing.ts");
const { validPolygon } = await vite.ssrLoadModule("/lib/geo.ts");
const { transferVehicleListed } = await vite.ssrLoadModule("/lib/vehicle-routes.ts");
const fareRoute = await vite.ssrLoadModule("/app/api/fare-quote/route.ts");
const { resolveTransferRoutePage } = await vite.ssrLoadModule("/lib/transfer-routes-server.ts");
const { executeCustomerTool } = await vite.ssrLoadModule("/lib/ai/core/tools.ts");

const SHARED_SQL_PATHS = {
  publish: "C:/Users/aunareeya/OpenBot/Shared/waydidi-pricing-publish.sql",
  kyBpHkt: "C:/Users/aunareeya/OpenBot/Shared/waydidi-pricing-update-ky-bp-hkt.sql",
  priority1: "C:/Users/aunareeya/OpenBot/Shared/waydidi-pricing-priority1-publish.sql",
};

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

const RAYONG_BANCHANG_UTP_POLYGONS = [
  [
    { lat: 12.742, lng: 100.975 },
    { lat: 12.752, lng: 101.045 },
    { lat: 12.762, lng: 101.13 },
    { lat: 12.762, lng: 101.24 },
    { lat: 12.755, lng: 101.348 },
    { lat: 12.635, lng: 101.348 },
    { lat: 12.63, lng: 101.24 },
    { lat: 12.64, lng: 101.12 },
    { lat: 12.648, lng: 101.02 },
    { lat: 12.652, lng: 100.975 },
    { lat: 12.742, lng: 100.975 },
  ],
];

const UTP_RAYONG_POLYGONS = [
  [
    { lat: 12.762, lng: 101.12 },
    { lat: 12.762, lng: 101.24 },
    { lat: 12.755, lng: 101.348 },
    { lat: 12.635, lng: 101.348 },
    { lat: 12.63, lng: 101.24 },
    { lat: 12.64, lng: 101.12 },
    { lat: 12.762, lng: 101.12 },
  ],
];

const PATTAYA_POLYGONS = [
  HOURLY_AREAS.find((a) => a.slug === "pattaya").polygons[0].map(([lat, lng]) => ({ lat, lng })),
];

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

const places = {
  // Bangkok (all sides + airports)
  sukhumvit: { latitude: 13.7262, longitude: 100.5698 },
  iconsiam: { latitude: 13.7267, longitude: 100.5105 },
  bkk: { latitude: 13.69, longitude: 100.7501 },
  dmk: { latitude: 13.9126, longitude: 100.6067 },
  // Hua Hin / Cha-Am / Khao Takiab / Pranburi
  chaAm: { latitude: 12.799, longitude: 99.967 },
  huaHin: { latitude: 12.5684, longitude: 99.9577 },
  khaoTakiab: { latitude: 12.517, longitude: 99.98 },
  pranburi: { latitude: 12.39, longitude: 99.91 },
  // Trat / Koh Chang / Koh Kood / Koh Mak
  aoThammachat: { latitude: 12.1758, longitude: 102.3023 },
  centrepointPier: { latitude: 12.155, longitude: 102.323 },
  laemNgopPier: { latitude: 12.172, longitude: 102.398 },
  tratAirport: { latitude: 12.2746, longitude: 102.319 },
  tratTown: { latitude: 12.2428, longitude: 102.5175 },
  laemSokPier: { latitude: 12.031, longitude: 102.585 },
  kohChangWhiteSand: { latitude: 12.106, longitude: 102.274 },
  kohKood: { latitude: 11.655, longitude: 102.548 },
  kohMak: { latitude: 11.819, longitude: 102.48 },
  // Rayong / Map Ta Phut / Ban Chang / U-Tapao Airport (UTP)
  rayongCity: { latitude: 12.6814, longitude: 101.2816 },
  mapTaPhut: { latitude: 12.725, longitude: 101.16 },
  banChang: { latitude: 12.725, longitude: 101.055 },
  utp: { latitude: 12.6799, longitude: 101.005 },
  utpTerminal2: { latitude: 12.6815, longitude: 101.0055 },
  // Existing live areas for regression guards
  pattaya: { latitude: 12.9346, longitude: 100.8836 },
  jomtien: { latitude: 12.885, longitude: 100.884 },
  banPhePier: { latitude: 12.6331, longitude: 101.4411 },
  nuanthipPier: { latitude: 12.6266, longitude: 101.4393 },
  saiKaewKohSamet: { latitude: 12.5633, longitude: 101.4628 },
  patong: { latitude: 7.8961, longitude: 98.2966 },
};

globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.startsWith("https://places.googleapis.com/v1/places/")) {
    const id = u.split("/").at(-1).split("?")[0];
    return Response.json({ id, formattedAddress: id, location: places[id] });
  }
  if (u.startsWith("https://routes.googleapis.com/")) {
    return Response.json({ routes: [{ distanceMeters: 180000, duration: "9600s", polyline: { encodedPolyline: "xyz" } }] });
  }
  throw Error(`Unexpected network: ${u}`);
};

const date = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
let seq = 0;

async function quote(pickupPlaceId, dropoffPlaceId) {
  const response = await fareRoute.POST(
    new Request("https://waydidi.com/api/fare-quote", {
      method: "POST",
      headers: {
        origin: "https://waydidi.com",
        "content-type": "application/json",
        "cf-connecting-ip": `p1-corridor-${seq++}`,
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
      ('${id}-comfort_sedan','${id}','${originCode}','comfort_sedan',${prices.comfort_sedan},0,0,${prices.comfort_sedan},1,1,datetime('now')),
      ('${id}-comfort_bmw','${id}','${originCode}','comfort_bmw',${prices.comfort_bmw ?? 0},0,0,${prices.comfort_bmw ?? 0},${prices.comfort_bmw ? 1 : 0},1,datetime('now')),
      ('${id}-comfort_suv','${id}','${originCode}','comfort_suv',${prices.comfort_suv},0,0,${prices.comfort_suv},1,1,datetime('now')),
      ('${id}-premium_minivan','${id}','${originCode}','premium_minivan',${prices.premium_minivan},0,0,${prices.premium_minivan},1,1,datetime('now')),
      ('${id}-luxury_minivan','${id}','${originCode}','luxury_minivan',${prices.luxury_minivan},0,0,${prices.luxury_minivan},1,1,datetime('now'))`,
  ];
  await d1.batch(stmts.map((s) => d1.prepare(s)));
}

async function seedAllLiveAndPriority1Twice() {
  const hasRealSharedSql =
    existsSync(SHARED_SQL_PATHS.publish) &&
    existsSync(SHARED_SQL_PATHS.kyBpHkt) &&
    existsSync(SHARED_SQL_PATHS.priority1);

  if (hasRealSharedSql) {
    // Load all 9 existing live areas verbatim
    await execSqlFile(SHARED_SQL_PATHS.publish);
    await execSqlFile(SHARED_SQL_PATHS.kyBpHkt);
    // Execute Priority 1 SQL TWICE to prove full idempotency
    await execSqlFile(SHARED_SQL_PATHS.priority1);
    await execSqlFile(SHARED_SQL_PATHS.priority1);
    return { usedRealSharedSql: true };
  }

  // CI fallback (when local C:/Users/.../Shared SQL files are absent on Linux runners)
  await upsertAreaInline({ id: "bkk-dmk-bangkok-rattanakosin", name: "Bangkok East", code: "BKK_DMK_BKK_EAST", color: "#FF8A05", priority: 80, originCode: "BKK_DMK_BIDIR", polygons: BANGKOK_RATTANAKOSIN_POLYGONS, prices: { economy_sedan: 700, comfort_sedan: 800, comfort_bmw: 1300, comfort_suv: 900, premium_minivan: 1300, luxury_minivan: 2600 } });
  await upsertAreaInline({ id: "bkk-dmk-bangkok-thonburi", name: "Bangkok West", code: "BKK_DMK_BKK_WEST", color: "#E97D00", priority: 85, originCode: "BKK_DMK_BIDIR", polygons: BANGKOK_THONBURI_POLYGONS, prices: { economy_sedan: 800, comfort_sedan: 900, comfort_bmw: 1400, comfort_suv: 1000, premium_minivan: 1400, luxury_minivan: 2700 } });
  await upsertAreaInline({ id: "bangkok-east-pattaya", name: "Pattaya East", code: "BKK_EAST_PATTAYA", color: "#0EA5E9", priority: 75, originCode: "BKK_RATTANAKOSIN_BIDIR", polygons: PATTAYA_POLYGONS, prices: { economy_sedan: 1400, comfort_sedan: 1600, comfort_suv: 1700, premium_minivan: 2400, luxury_minivan: 4500 } });
  await upsertAreaInline({ id: "bangkok-west-pattaya", name: "Pattaya West", code: "BKK_WEST_PATTAYA", color: "#0284C7", priority: 76, originCode: "BKK_THONBURI_BIDIR", polygons: PATTAYA_POLYGONS, prices: { economy_sedan: 1500, comfort_sedan: 1700, comfort_suv: 1800, premium_minivan: 2500, luxury_minivan: 4600 } });
  await upsertAreaInline({ id: "bangkok-ban-phe-koh-samet", name: "Ban Phe & Koh Samet", code: "BKK_ALL_BAN_PHE", color: "#0891B2", priority: 75, originCode: "BKK_ALL_BIDIR", polygons: BAN_PHE_POLYGONS, prices: { economy_sedan: 2000, comfort_sedan: 2400, comfort_suv: 2400, premium_minivan: 3400, luxury_minivan: 5500 } });

  const p1 = [
    { id: "bangkok-hua-hin", name: "Hua Hin", code: "BKK_ALL_HUA_HIN", color: "#2563EB", priority: 75, originCode: "BKK_ALL_BIDIR", polygons: HUA_HIN_POLYGONS, prices: { economy_sedan: 2000, comfort_sedan: 2300, comfort_suv: 2400, premium_minivan: 3000, luxury_minivan: 5500 } },
    { id: "bangkok-trat-koh-chang-kood", name: "Trat & Islands", code: "BKK_ALL_TRAT_ISLANDS", color: "#0D9488", priority: 75, originCode: "BKK_ALL_BIDIR", polygons: TRAT_ISLANDS_POLYGONS, prices: { economy_sedan: 3800, comfort_sedan: 4000, comfort_suv: 4000, premium_minivan: 4500, luxury_minivan: 8500 } },
    { id: "bangkok-rayong-banchang-utp", name: "Rayong & UTP", code: "BKK_ALL_RAYONG_UTP", color: "#EA580C", priority: 74, originCode: "BKK_ALL_BIDIR", polygons: RAYONG_BANCHANG_UTP_POLYGONS, prices: { economy_sedan: 1900, comfort_sedan: 2200, comfort_suv: 2200, premium_minivan: 2800, luxury_minivan: 5200 } },
    { id: "utp-airport-pattaya", name: "UTP Pattaya", code: "UTP_PATTAYA", color: "#0284C7", priority: 80, originCode: "UTP_BIDIR", polygons: PATTAYA_POLYGONS, prices: { economy_sedan: 800, comfort_sedan: 1000, comfort_suv: 1000, premium_minivan: 1400, luxury_minivan: 3000 } },
    { id: "utp-airport-rayong", name: "UTP Rayong", code: "UTP_RAYONG", color: "#D97706", priority: 80, originCode: "UTP_BIDIR", polygons: UTP_RAYONG_POLYGONS, prices: { economy_sedan: 800, comfort_sedan: 1000, comfort_suv: 1000, premium_minivan: 1400, luxury_minivan: 3000 } },
    { id: "utp-airport-ban-phe-koh-samet", name: "UTP Ban Phe", code: "UTP_BAN_PHE", color: "#0E7490", priority: 80, originCode: "UTP_BIDIR", polygons: BAN_PHE_POLYGONS, prices: { economy_sedan: 1200, comfort_sedan: 1400, comfort_suv: 1500, premium_minivan: 2000, luxury_minivan: 3500 } },
  ];
  for (const pass of [1, 2]) {
    void pass;
    for (const area of p1) await upsertAreaInline(area);
  }
  return { usedRealSharedSql: false };
}

beforeEach(async () => {
  await d1.prepare("DELETE FROM pricing_rules").run();
  await d1.prepare("DELETE FROM fare_quotes").run();
  await d1.prepare("DELETE FROM pricing_areas").run();
});

test("UTP_BIDIR and UTP origin scopes match U-Tapao Airport strictly and fail closed without origin or for Ban Chang", () => {
  assert.ok(ORIGIN_SCOPES.includes("UTP_BIDIR"));
  assert.ok(ORIGIN_SCOPES.includes("UTP"));
  assert.equal(isOriginScope("UTP_BIDIR"), true);
  assert.equal(isOriginScope("UTP"), true);
  assert.equal(isOriginScope("UTP_UNKNOWN"), false);
  assert.ok(ORIGIN_SCOPE_LABELS.UTP_BIDIR.includes("UTP"));
  assert.ok(ORIGIN_SCOPE_SHORT_LABELS.UTP_BIDIR.includes("UTP"));

  const utp = { lat: places.utp.latitude, lng: places.utp.longitude };
  const utpT2 = { lat: places.utpTerminal2.latitude, lng: places.utpTerminal2.longitude };
  const banChang = { lat: places.banChang.latitude, lng: places.banChang.longitude };
  const pattaya = { lat: places.pattaya.latitude, lng: places.pattaya.longitude };

  assert.equal(isAirportPoint(utp, "UTP"), true);
  assert.equal(isAirportPoint(utpT2, "UTP"), true);
  assert.equal(isAirportPoint(banChang, "UTP"), false, "Ban Chang must stay outside 2.5km UTP zone");
  assert.equal(isAirportPoint(pattaya, "UTP"), false);

  assert.equal(matchesOriginScope("UTP_BIDIR", pattaya, PATTAYA_POLYGONS, utp), true);
  assert.equal(matchesOriginScope("UTP_BIDIR", utp, PATTAYA_POLYGONS, pattaya), true);
  assert.equal(matchesOriginScope("UTP", pattaya, PATTAYA_POLYGONS, utp), true);
  assert.equal(matchesOriginScope("UTP", utp, PATTAYA_POLYGONS, pattaya), false);
  assert.equal(matchesOriginScope("UTP_BIDIR", pattaya, PATTAYA_POLYGONS, null), false);
  assert.equal(matchesOriginScope("UTP_BIDIR", pattaya, PATTAYA_POLYGONS, banChang), false);
  assert.equal(matchesOriginScope("BOGUS_SCOPE", pattaya, PATTAYA_POLYGONS, utp), false);
});

test("Priority 1 D1 SQL is idempotent, validates all polygons, quotes all 6 corridors + live regressions + SEO pages + Sales AI", async () => {
  const { usedRealSharedSql } = await seedAllLiveAndPriority1Twice();

  // Verify all 6 Priority 1 areas are published with version = 2 (ran twice idempotently)
  const { results: p1Rows } = await d1
    .prepare(
      `SELECT id, code, priority, status, version, published_geometry_json
       FROM pricing_areas
       WHERE id IN (
         'bangkok-hua-hin',
         'bangkok-trat-koh-chang-kood',
         'bangkok-rayong-banchang-utp',
         'utp-airport-pattaya',
         'utp-airport-rayong',
         'utp-airport-ban-phe-koh-samet'
       )
       ORDER BY id`,
    )
    .all();

  assert.deepEqual(
    p1Rows.map((r) => ({ id: r.id, code: r.code, priority: r.priority, status: r.status, version: r.version })),
    [
      { id: "bangkok-hua-hin", code: "BKK_ALL_HUA_HIN", priority: 75, status: "published", version: 2 },
      { id: "bangkok-rayong-banchang-utp", code: "BKK_ALL_RAYONG_UTP", priority: 74, status: "published", version: 2 },
      { id: "bangkok-trat-koh-chang-kood", code: "BKK_ALL_TRAT_ISLANDS", priority: 75, status: "published", version: 2 },
      { id: "utp-airport-ban-phe-koh-samet", code: "UTP_BAN_PHE", priority: 80, status: "published", version: 2 },
      { id: "utp-airport-pattaya", code: "UTP_PATTAYA", priority: 80, status: "published", version: 2 },
      { id: "utp-airport-rayong", code: "UTP_RAYONG", priority: 80, status: "published", version: 2 },
    ],
  );

  // Every persisted polygon in all published areas must pass validPolygon()
  for (const row of p1Rows) {
    const polys = JSON.parse(row.published_geometry_json);
    assert.ok(Array.isArray(polys) && polys.length >= 1, `${row.id}: missing polygons`);
    for (const ring of polys) {
      assert.equal(validPolygon(ring), true, `${row.id}: invalid polygon ring`);
    }
  }

  // If real Shared SQL was loaded, confirm all 9 existing live areas + 6 new = 15 published areas
  if (usedRealSharedSql) {
    const { results: allPublished } = await d1
      .prepare("SELECT id FROM pricing_areas WHERE status='published'")
      .all();
    assert.equal(allPublished.length, 15, `Expected 9 live + 6 Priority 1 = 15 published areas, got ${allPublished.length}`);
  }

  const totalsOf = (body) => Object.fromEntries(Object.entries(body.prices).map(([k, v]) => [k, v.total]));
  const bkkOrigins = ["bkk", "dmk", "sukhumvit", "iconsiam"];

  // 1) Hua Hin / Cha-Am / Khao Takiab / Pranburi <-> All Bangkok & BKK/DMK
  const expectedHuaHin = { economy_sedan: 2000, comfort_sedan: 2300, comfort_suv: 2400, premium_minivan: 3000, luxury_minivan: 5500 };
  for (const origin of bkkOrigins) {
    for (const dest of ["chaAm", "huaHin", "khaoTakiab", "pranburi"]) {
      for (const [a, b] of [[origin, dest], [dest, origin]]) {
        const res = await quote(a, b);
        assert.equal(res.status, 200, `${a} -> ${b}: ${JSON.stringify(res.body)}`);
        assert.deepEqual(totalsOf(res.body), expectedHuaHin, `${a} -> ${b}`);
        assert.equal("comfort_bmw" in res.body.prices, false, `${a} -> ${b} must omit comfort_bmw`);
        assert.equal(transferVehicleListed("comfort_bmw", res.body.prices), false);
      }
    }
  }

  // 2) Trat piers/airport/town + Koh Chang + Koh Kood + Koh Mak <-> All Bangkok & BKK/DMK (Alphard permanently excluded)
  const expectedTrat = { economy_sedan: 3800, comfort_sedan: 4000, comfort_suv: 4000, premium_minivan: 4500 };
  for (const origin of bkkOrigins) {
    for (const dest of ["aoThammachat", "centrepointPier", "laemNgopPier", "tratAirport", "tratTown", "laemSokPier", "kohChangWhiteSand", "kohKood", "kohMak"]) {
      for (const [a, b] of [[origin, dest], [dest, origin]]) {
        const res = await quote(a, b);
        assert.equal(res.status, 200, `${a} -> ${b}: ${JSON.stringify(res.body)}`);
        assert.deepEqual(totalsOf(res.body), expectedTrat, `${a} -> ${b}`);
        assert.equal("comfort_bmw" in res.body.prices, false, `${a} -> ${b} must omit comfort_bmw`);
        assert.equal("luxury_minivan" in res.body.prices, false, `${a} -> ${b} must omit luxury_minivan`);
      }
    }
  }

  // 3) Rayong City / Map Ta Phut / Ban Chang / U-Tapao Airport <-> All Bangkok & BKK/DMK
  const expectedRayongBkk = { economy_sedan: 1900, comfort_sedan: 2200, comfort_suv: 2200, premium_minivan: 2800, luxury_minivan: 5200 };
  for (const origin of bkkOrigins) {
    for (const dest of ["rayongCity", "mapTaPhut", "banChang", "utp"]) {
      for (const [a, b] of [[origin, dest], [dest, origin]]) {
        const res = await quote(a, b);
        assert.equal(res.status, 200, `${a} -> ${b}: ${JSON.stringify(res.body)}`);
        assert.deepEqual(totalsOf(res.body), expectedRayongBkk, `${a} -> ${b}`);
        assert.equal("comfort_bmw" in res.body.prices, false, `${a} -> ${b} must omit comfort_bmw`);
      }
    }
  }
  // Confirm matchPublishedArea selects bangkok-rayong-banchang-utp for UTP <-> Bangkok
  const utpBkkMatch = await matchPublishedArea(
    { lat: places.utp.latitude, lng: places.utp.longitude },
    { lat: places.sukhumvit.latitude, lng: places.sukhumvit.longitude },
  );
  assert.equal(utpBkkMatch?.id, "bangkok-rayong-banchang-utp");

  // 4) UTP <-> Pattaya / Jomtien (800 / 1000 / 1000 / 1400 / 3000)
  const expectedUtpLocal = { economy_sedan: 800, comfort_sedan: 1000, comfort_suv: 1000, premium_minivan: 1400, luxury_minivan: 3000 };
  for (const dest of ["pattaya", "jomtien"]) {
    for (const [a, b] of [["utp", dest], [dest, "utp"], ["utpTerminal2", dest]]) {
      const res = await quote(a, b);
      assert.equal(res.status, 200, `${a} -> ${b}: ${JSON.stringify(res.body)}`);
      assert.deepEqual(totalsOf(res.body), expectedUtpLocal, `${a} -> ${b}`);
      assert.equal("comfort_bmw" in res.body.prices, false);
    }
  }

  // 5) UTP <-> Rayong City & Map Ta Phut (800 / 1000 / 1000 / 1400 / 3000)
  for (const dest of ["rayongCity", "mapTaPhut"]) {
    for (const [a, b] of [["utp", dest], [dest, "utp"]]) {
      const res = await quote(a, b);
      assert.equal(res.status, 200, `${a} -> ${b}: ${JSON.stringify(res.body)}`);
      assert.deepEqual(totalsOf(res.body), expectedUtpLocal, `${a} -> ${b}`);
      assert.equal("comfort_bmw" in res.body.prices, false);
    }
  }

  // 6) UTP <-> Ban Phe Pier & Koh Samet (1200 / 1400 / 1500 / 2000 / 3500)
  const expectedUtpBanPhe = { economy_sedan: 1200, comfort_sedan: 1400, comfort_suv: 1500, premium_minivan: 2000, luxury_minivan: 3500 };
  for (const dest of ["banPhePier", "nuanthipPier", "saiKaewKohSamet"]) {
    for (const [a, b] of [["utp", dest], [dest, "utp"]]) {
      const res = await quote(a, b);
      assert.equal(res.status, 200, `${a} -> ${b}: ${JSON.stringify(res.body)}`);
      assert.deepEqual(totalsOf(res.body), expectedUtpBanPhe, `${a} -> ${b}`);
      assert.equal("comfort_bmw" in res.body.prices, false);
    }
  }

  // Regression Guards on Existing Live Areas:
  // (a) BKK/DMK/Bangkok <-> Ban Phe Pier still returns 2000/2400/2400/3400/5500 (not stolen by Rayong!)
  const expectedLiveBanPhe = { economy_sedan: 2000, comfort_sedan: 2400, comfort_suv: 2400, premium_minivan: 3400, luxury_minivan: 5500 };
  for (const origin of bkkOrigins) {
    for (const [a, b] of [[origin, "banPhePier"], ["banPhePier", origin]]) {
      const res = await quote(a, b);
      assert.equal(res.status, 200, `Live Ban Phe regression ${a} -> ${b}`);
      assert.deepEqual(totalsOf(res.body), expectedLiveBanPhe, `Live Ban Phe regression ${a} -> ${b}`);
    }
  }

  // (b) BKK/DMK/Bangkok <-> Pattaya/Jomtien still returns 1400 (East/Airports) / 1500 (Thonburi) (not stolen by Rayong/UTP!)
  for (const dest of ["pattaya", "jomtien"]) {
    for (const origin of ["bkk", "dmk", "sukhumvit"]) {
      const res = await quote(origin, dest);
      assert.equal(res.status, 200, `Live Pattaya East regression ${origin} -> ${dest}`);
      assert.equal(res.body.prices.economy_sedan.total, 1400, `${origin} -> ${dest}`);
    }
    const westRes = await quote("iconsiam", dest);
    assert.equal(westRes.status, 200, `Live Pattaya West regression iconsiam -> ${dest}`);
    assert.equal(westRes.body.prices.economy_sedan.total, 1500, `iconsiam -> ${dest}`);
  }

  // Direct pricesForArea check confirms BMW strictly omitted on every Priority 1 area (and Alphard omitted on Trat/Koh Chang/Koh Kood)
  for (const row of p1Rows) {
    const p = await pricesForArea(row.id, 100000);
    assert.equal("comfort_bmw" in p, false, `${row.id} pricesForArea must omit comfort_bmw`);
    const expectedCount = row.id === "bangkok-trat-koh-chang-kood" ? 4 : 5;
    assert.equal(Object.keys(p).length, expectedCount, `${row.id} must have exactly ${expectedCount} active vehicles`);
    if (row.id === "bangkok-trat-koh-chang-kood") {
      assert.equal("luxury_minivan" in p, false, `${row.id} pricesForArea must omit luxury_minivan`);
    }
  }

  // Fail-closed negative cases
  for (const [a, b] of [
    ["utp", "utp"],
    ["utp", "utpTerminal2"],
    ["pattaya", "pattaya"],
    ["pattaya", "jomtien"],
    ["rayongCity", "huaHin"],
    ["huaHin", "patong"],
    ["utp", "huaHin"],
    ["utp", "aoThammachat"],
  ]) {
    const res = await quote(a, b);
    assert.equal(res.status, 422, `${a} -> ${b} must fail closed, got ${JSON.stringify(res.body)}`);
    assert.equal(res.body.manualReview, true);
  }

  // Curated SEO transfer route pages pick up live Priority 1 fares
  globalThis.__priority1Env.TRANSFER_ROUTE_PAGES = "1";
  try {
    const routeChecks = [
      ["dmk-airport-to-hua-hin", 200000, 550000],
      ["bangkok-to-koh-chang-ferry-pier", 380000, undefined],
      ["bkk-airport-to-laem-sok-pier", 380000, undefined],
      ["bangkok-to-laem-sok-pier", 380000, undefined],
      ["bkk-airport-to-rayong", 190000, 520000],
      ["bkk-airport-to-u-tapao-airport", 190000, 520000],
      ["bangkok-to-u-tapao-airport", 190000, 520000],
      ["u-tapao-airport-to-pattaya", 80000, 300000],
      ["u-tapao-airport-to-rayong", 80000, 300000],
      ["u-tapao-airport-to-ban-phe-pier", 120000, 350000],
    ];
    for (const [slug, ecoMinor, luxMinor] of routeChecks) {
      const page = await resolveTransferRoutePage(slug);
      assert.equal(page?.pricesMinor?.economy_sedan, ecoMinor, slug);
      assert.equal(page?.pricesMinor?.luxury_minivan, luxMinor, slug);
      assert.equal("comfort_bmw" in (page?.pricesMinor ?? {}), false, `${slug} must omit BMW`);
      assert.equal(page?.indexable, true, slug);
    }
  } finally {
    delete globalThis.__priority1Env.TRANSFER_ROUTE_PAGES;
  }

  // Sales AI live D1 quote_fare helper checks (EN & Thai aliases)
  const aiChecks = [
    ["BKK", "Cha-Am", 2000],
    ["Bangkok", "ปราณบุรี", 2000],
    ["Suvarnabhumi", "Koh Kood", 3800],
    ["Bangkok", "เกาะหมาก", 3800],
    ["BKK", "Ban Chang", 1900],
    ["UTP", "Pattaya", 800],
    ["อู่ตะเภา", "Rayong", 800],
    ["U-Tapao", "Koh Samet", 1200],
    ["Bangkok", "บ้านเพ", 2000],
  ];
  for (const [pickup, dropoff, expectedEco] of aiChecks) {
    const out = await executeCustomerTool("quote_fare", { pickup, dropoff }, { sessionId: "p1-test", db: d1 });
    assert.equal(out.ok, true, `Sales AI ${pickup} -> ${dropoff}`);
    assert.equal(out.result.quoted, true, `Sales AI ${pickup} -> ${dropoff}: ${JSON.stringify(out.result)}`);
    assert.equal(out.result.pricesThb?.economy_sedan, expectedEco, `Sales AI ${pickup} -> ${dropoff}`);
    assert.equal("comfort_bmw" in (out.result.pricesThb ?? {}), false, `Sales AI ${pickup} -> ${dropoff} must omit BMW`);
  }

  // Sales AI negative check fails closed
  const aiNeg = await executeCustomerTool("quote_fare", { pickup: "Rayong", dropoff: "Hua Hin" }, { sessionId: "p1-test", db: d1 });
  assert.equal(aiNeg.ok, true);
  assert.equal(aiNeg.result.quoted, false);
  assert.equal(aiNeg.result.requiresManualQuote, true);
});
