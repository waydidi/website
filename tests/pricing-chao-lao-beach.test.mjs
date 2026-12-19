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

globalThis.__chaoLaoEnv = {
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
      name: "chao-lao-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0chao-lao-env";
      },
      load(id) {
        if (id === "\0chao-lao-env") return "export const env=globalThis.__chaoLaoEnv";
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
  delete globalThis.__chaoLaoEnv;
});

const { HOURLY_AREAS } = await vite.ssrLoadModule("/lib/hourly-areas-data.ts");
const { BANGKOK_RATTANAKOSIN_POLYGONS } = await vite.ssrLoadModule("/lib/bangkok-zones-data.ts");
const {
  BAN_PHE_KOH_SAMET_POLYGONS,
  LAEM_SOK_LAEM_NGOP_POLYGONS,
  CHAO_LAO_BEACH_POLYGONS,
} = await vite.ssrLoadModule("/lib/regional-zones-data.ts");
const {
  ORIGIN_SCOPES,
  ORIGIN_SCOPE_LABELS,
  ORIGIN_SCOPE_SHORT_LABELS,
  isOriginScope,
  isLaemSokLaemNgopArea,
  matchesOriginScope,
} = await vite.ssrLoadModule("/lib/pricing-origin.ts");
const { matchPublishedArea, pricesForArea } = await vite.ssrLoadModule("/lib/pricing.ts");
const { routeHasAllPrices } = await vite.ssrLoadModule("/lib/vehicle-routes.ts");
const { pointInPolygon, validPolygon } = await vite.ssrLoadModule("/lib/geo.ts");
const fareRoute = await vite.ssrLoadModule("/app/api/fare-quote/route.ts");

const SHARED_SQL_PATHS = {
  publish: "C:/Users/aunareeya/OpenBot/Shared/waydidi-pricing-publish.sql",
  kyBpHkt: "C:/Users/aunareeya/OpenBot/Shared/waydidi-pricing-update-ky-bp-hkt.sql",
  priority1: "C:/Users/aunareeya/OpenBot/Shared/waydidi-pricing-priority1-publish.sql",
  chaoLao: "C:/Users/aunareeya/OpenBot/Shared/waydidi-pricing-chao-lao-publish.sql",
};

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
];

const places = {
  // Airports & Bangkok
  bkk: { latitude: 13.69, longitude: 100.7501 },
  dmk: { latitude: 13.9126, longitude: 100.6067 },
  sukhumvit: { latitude: 13.7262, longitude: 100.5698 },
  // 4 Trat mainland piers (Laem Sok & Laem Ngop pier areas)
  laemSokPier: { latitude: 12.031, longitude: 102.585 },
  laemNgopPier: { latitude: 12.1717, longitude: 102.3949 },
  aoThammachatPier: { latitude: 12.1758, longitude: 102.3023 },
  centerPointPier: { latitude: 12.2259, longitude: 102.3696 },
  // Chao Lao Beach area landmarks (Chanthaburi)
  chaoLaoBeach: { latitude: 12.5337, longitude: 101.9405 },
  laemSadet: { latitude: 12.565, longitude: 101.903 },
  khungWiman: { latitude: 12.6056, longitude: 101.8741 },
  // Negative boundaries & existing live zones
  kohChangCenter: { latitude: 12.04, longitude: 102.3 },
  kohChangNorthTip: { latitude: 12.144, longitude: 102.27 },
  kohChangD1NorthTip: { latitude: 12.1568, longitude: 102.2504 },
  chanthaburiCity: { latitude: 12.611, longitude: 102.104 },
  banPhe: { latitude: 12.633, longitude: 101.441 },
};

globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.startsWith("https://places.googleapis.com/v1/places/")) {
    const id = u.split("/").at(-1).split("?")[0];
    return Response.json({ id, formattedAddress: id, location: places[id] });
  }
  if (u.startsWith("https://routes.googleapis.com/")) {
    return Response.json({
      routes: [{ distanceMeters: 220000, duration: "10800s", polyline: { encodedPolyline: "clb" } }],
    });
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
        "cf-connecting-ip": `chao-lao-${seq++}`,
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
  const v = (key) => prices[key] ?? 0;
  const active = (key) => (v(key) > 0 ? 1 : 0);
  const stmts = [
    `INSERT INTO pricing_areas(id,name,code,color,pricing_type,priority,status,draft_geometry_json,published_geometry_json,version,created_at,updated_at,published_at) VALUES('${id}','${name}','${code}','${color}','fixed',${priority},'published','${geom}','${geom}',1,datetime('now'),datetime('now'),datetime('now')) ON CONFLICT(id) DO UPDATE SET name=excluded.name,code=excluded.code,color=excluded.color,pricing_type=excluded.pricing_type,priority=excluded.priority,status='published',draft_geometry_json=excluded.draft_geometry_json,published_geometry_json=excluded.published_geometry_json,version=pricing_areas.version+1,published_at=datetime('now'),updated_at=datetime('now')`,
    `DELETE FROM pricing_rules WHERE area_id='${id}'`,
    `INSERT INTO pricing_rules(id,area_id,origin_code,vehicle_id,base_price,included_distance_km,extra_price_per_km,fixed_price,active,version,updated_at) VALUES
      ('${id}-economy_sedan','${id}','${originCode}','economy_sedan',${v("economy_sedan")},0,0,${v("economy_sedan")},${active("economy_sedan")},1,datetime('now')),
      ('${id}-comfort_sedan','${id}','${originCode}','comfort_sedan',${v("comfort_sedan")},0,0,${v("comfort_sedan")},${active("comfort_sedan")},1,datetime('now')),
      ('${id}-comfort_bmw','${id}','${originCode}','comfort_bmw',${v("comfort_bmw")},0,0,${v("comfort_bmw")},${active("comfort_bmw")},1,datetime('now')),
      ('${id}-comfort_suv','${id}','${originCode}','comfort_suv',${v("comfort_suv")},0,0,${v("comfort_suv")},${active("comfort_suv")},1,datetime('now')),
      ('${id}-premium_minivan','${id}','${originCode}','premium_minivan',${v("premium_minivan")},0,0,${v("premium_minivan")},${active("premium_minivan")},1,datetime('now')),
      ('${id}-luxury_minivan','${id}','${originCode}','luxury_minivan',${v("luxury_minivan")},0,0,${v("luxury_minivan")},${active("luxury_minivan")},1,datetime('now'))`,
  ];
  await d1.batch(stmts.map((s) => d1.prepare(s)));
}

async function seedExistingAndChaoLaoTwice() {
  const forceInlineFallback = process.env.CHAO_LAO_TEST_INLINE_FALLBACK === "1";
  const hasExistingSharedSql =
    !forceInlineFallback &&
    existsSync(SHARED_SQL_PATHS.publish) &&
    existsSync(SHARED_SQL_PATHS.kyBpHkt) &&
    existsSync(SHARED_SQL_PATHS.priority1);

  if (hasExistingSharedSql) {
    await execSqlFile(SHARED_SQL_PATHS.publish);
    await execSqlFile(SHARED_SQL_PATHS.kyBpHkt);
    await execSqlFile(SHARED_SQL_PATHS.priority1);
  } else {
    const baseline = [
      { id: "bkk-dmk-bangkok-rattanakosin", name: "Bangkok East", code: "BKK_DMK_BKK_EAST", color: "#FF8A05", priority: 80, originCode: "BKK_DMK_BIDIR", polygons: BANGKOK_RATTANAKOSIN_POLYGONS, prices: { economy_sedan: 700, comfort_sedan: 800, comfort_bmw: 1300, comfort_suv: 900, premium_minivan: 1300, luxury_minivan: 2600 } },
      { id: "bangkok-ban-phe-koh-samet", name: "Ban Phe & Koh Samet", code: "BKK_ALL_BAN_PHE", color: "#0891B2", priority: 75, originCode: "BKK_ALL_BIDIR", polygons: BAN_PHE_KOH_SAMET_POLYGONS, prices: { economy_sedan: 2000, comfort_sedan: 2400, comfort_suv: 2400, premium_minivan: 3400, luxury_minivan: 5500 } },
      { id: "bangkok-trat-koh-chang-kood", name: "Trat & Islands", code: "BKK_ALL_TRAT_ISLANDS", color: "#0D9488", priority: 75, originCode: "BKK_ALL_BIDIR", polygons: TRAT_ISLANDS_POLYGONS, prices: { economy_sedan: 3800, comfort_sedan: 4000, comfort_suv: 4000, premium_minivan: 4500, luxury_minivan: 8500 } },
    ];
    for (const area of baseline) await upsertAreaInline(area);
  }

  const baselineCount = (await d1.prepare("SELECT COUNT(*) AS n FROM pricing_areas WHERE status = 'published'").first()).n;

  const hasChaoLaoSql = !forceInlineFallback && existsSync(SHARED_SQL_PATHS.chaoLao);
  if (hasChaoLaoSql) {
    await execSqlFile(SHARED_SQL_PATHS.chaoLao);
    await execSqlFile(SHARED_SQL_PATHS.chaoLao);
  } else {
    const chaoLaoAreas = [
      {
        id: "laem-sok-ngop-chao-lao-beach",
        name: "Chao Lao Beach (Laem Sok & Laem Ngop Piers)",
        code: "LAEM_SOK_NGOP_CHAO_LAO",
        color: "#0EA5E9",
        priority: 80,
        originCode: "LAEM_SOK_LAEM_NGOP_BIDIR",
        polygons: CHAO_LAO_BEACH_POLYGONS,
        prices: { economy_sedan: 1600, comfort_suv: 1900, premium_minivan: 2600 },
      },
      {
        id: "bkk-airport-chao-lao-beach",
        name: "Chao Lao Beach (Suvarnabhumi Airport BKK)",
        code: "BKK_AIRPORT_CHAO_LAO",
        color: "#F97316",
        priority: 82,
        originCode: "BKK_BIDIR",
        polygons: CHAO_LAO_BEACH_POLYGONS,
        prices: { economy_sedan: 2500, comfort_suv: 2800, premium_minivan: 3500 },
      },
    ];
    for (const area of chaoLaoAreas) await upsertAreaInline(area);
    for (const area of chaoLaoAreas) await upsertAreaInline(area);
  }

  return { baselineCount, usedRealChaoLaoSql: hasChaoLaoSql };
}

function totalsOf(body) {
  return Object.fromEntries(Object.entries(body.prices).map(([k, v]) => [k, v.total]));
}

test("LAEM_SOK_LAEM_NGOP_BIDIR origin scope and Chao Lao Beach polygons are valid, disjoint, and fail-closed", () => {
  assert.ok(ORIGIN_SCOPES.includes("LAEM_SOK_LAEM_NGOP_BIDIR"));
  assert.equal(isOriginScope("LAEM_SOK_LAEM_NGOP_BIDIR"), true);
  assert.equal(
    ORIGIN_SCOPE_LABELS.LAEM_SOK_LAEM_NGOP_BIDIR,
    "Laem Sok & Laem Ngop Piers ↔ Area (both ways)",
  );
  assert.equal(
    ORIGIN_SCOPE_SHORT_LABELS.LAEM_SOK_LAEM_NGOP_BIDIR,
    "Laem Sok/Ngop ↔ Area",
  );

  // Every polygon ring passes validPolygon()
  assert.equal(LAEM_SOK_LAEM_NGOP_POLYGONS.length, 2);
  for (const ring of LAEM_SOK_LAEM_NGOP_POLYGONS) assert.equal(validPolygon(ring), true);
  assert.equal(CHAO_LAO_BEACH_POLYGONS.length, 1);
  for (const ring of CHAO_LAO_BEACH_POLYGONS) assert.equal(validPolygon(ring), true);

  // Ring 1 southern edge stays >= 12.160 so Koh Chang north tip (12.1568) never matches
  for (const v of LAEM_SOK_LAEM_NGOP_POLYGONS[0]) {
    assert.ok(v.lat >= 12.16, `Ring 1 vertex lat ${v.lat} must be >= 12.160`);
  }

  const pt = (p) => ({ lat: p.latitude, lng: p.longitude });

  // All 4 pier points match isLaemSokLaemNgopArea
  for (const key of ["laemSokPier", "laemNgopPier", "aoThammachatPier", "centerPointPier"]) {
    assert.equal(isLaemSokLaemNgopArea(pt(places[key])), true, `${key} must be inside pier origin scope`);
  }
  assert.equal(isLaemSokLaemNgopArea({ lat: 12.1871, lng: 102.3014 }), true, "Ao Thammachat upper bound");
  assert.equal(isLaemSokLaemNgopArea({ lat: 12.0363, lng: 102.5881 }), true, "Laem Sok upper bound");

  // Koh Chang island, Chanthaburi city, Chao Lao, Ban Phe, and airports are strictly outside pier origin scope
  for (const key of [
    "kohChangCenter",
    "kohChangNorthTip",
    "kohChangD1NorthTip",
    "chanthaburiCity",
    "chaoLaoBeach",
    "banPhe",
    "bkk",
    "dmk",
  ]) {
    assert.equal(isLaemSokLaemNgopArea(pt(places[key])), false, `${key} must NOT match pier origin scope`);
  }

  // Chao Lao Beach polygon covers all 3 coastal landmarks and excludes Chanthaburi city & Ban Phe
  for (const key of ["chaoLaoBeach", "laemSadet", "khungWiman"]) {
    assert.equal(pointInPolygon(pt(places[key]), CHAO_LAO_BEACH_POLYGONS[0]), true, `${key} must be in Chao Lao Beach polygon`);
  }
  for (const key of ["chanthaburiCity", "banPhe", "laemSokPier", "laemNgopPier", "kohChangCenter"]) {
    assert.equal(pointInPolygon(pt(places[key]), CHAO_LAO_BEACH_POLYGONS[0]), false, `${key} must NOT be in Chao Lao Beach polygon`);
  }

  // Bidirectional scope matching & fail-closed checks
  assert.equal(matchesOriginScope("LAEM_SOK_LAEM_NGOP_BIDIR", pt(places.chaoLaoBeach), CHAO_LAO_BEACH_POLYGONS, pt(places.laemSokPier)), true);
  assert.equal(matchesOriginScope("LAEM_SOK_LAEM_NGOP_BIDIR", pt(places.laemNgopPier), CHAO_LAO_BEACH_POLYGONS, pt(places.khungWiman)), true);
  assert.equal(matchesOriginScope("LAEM_SOK_LAEM_NGOP_BIDIR", pt(places.chaoLaoBeach), CHAO_LAO_BEACH_POLYGONS, null), false);
  assert.equal(matchesOriginScope("LAEM_SOK_LAEM_NGOP_BIDIR", pt(places.laemNgopPier), CHAO_LAO_BEACH_POLYGONS, pt(places.laemSokPier)), false);
  assert.equal(matchesOriginScope("BKK_BIDIR", pt(places.chaoLaoBeach), CHAO_LAO_BEACH_POLYGONS, pt(places.bkk)), true);
  assert.equal(matchesOriginScope("BKK_BIDIR", pt(places.bkk), CHAO_LAO_BEACH_POLYGONS, pt(places.laemSadet)), true);
  assert.equal(matchesOriginScope("BKK_BIDIR", pt(places.chaoLaoBeach), CHAO_LAO_BEACH_POLYGONS, pt(places.dmk)), false);
});

test("Chao Lao Beach D1 publish SQL is idempotent, quotes both corridors bidirectionally with strictly 3 vehicles, fails closed on boundaries, and preserves existing areas", async () => {
  const { baselineCount } = await seedExistingAndChaoLaoTwice();

  // Verify total published areas = baseline + 2 and both new areas are version 2 after double idempotent run
  const { results: allPublished } = await d1
    .prepare("SELECT id, version, priority, status FROM pricing_areas WHERE status = 'published' ORDER BY id")
    .all();
  assert.equal(allPublished.length, baselineCount + 2);

  for (const [areaId, expectedPriority, expectedActivePrices] of [
    ["laem-sok-ngop-chao-lao-beach", 80, { economy_sedan: 1600, comfort_suv: 1900, premium_minivan: 2600 }],
    ["bkk-airport-chao-lao-beach", 82, { economy_sedan: 2500, comfort_suv: 2800, premium_minivan: 3500 }],
  ]) {
    const row = allPublished.find((r) => r.id === areaId);
    assert.ok(row, `${areaId} must exist as published`);
    assert.equal(row.version, 2, `${areaId} must be version 2 after double idempotent run`);
    assert.equal(row.priority, expectedPriority);

    const { results: rules } = await d1
      .prepare("SELECT vehicle_id, fixed_price, active FROM pricing_rules WHERE area_id = ? ORDER BY vehicle_id")
      .bind(areaId)
      .all();
    assert.equal(rules.length, 6, `${areaId} must store all 6 vehicle rows (3 active + 3 inactive)`);
    for (const disabled of ["comfort_sedan", "comfort_bmw", "luxury_minivan"]) {
      const r = rules.find((x) => x.vehicle_id === disabled);
      assert.equal(r?.active, 0, `${areaId} ${disabled} must be active=0`);
      assert.equal(r?.fixed_price, 0, `${areaId} ${disabled} must be fixed_price=0`);
    }

    const directPrices = await pricesForArea(areaId, 220000);
    assert.deepEqual(
      Object.fromEntries(Object.entries(directPrices).map(([k, v]) => [k, v.total])),
      expectedActivePrices,
      `pricesForArea(${areaId}) must return strictly 3 active vehicles`,
    );
  }

  const pt = (key) => ({ lat: places[key].latitude, lng: places[key].longitude });

  // Corridor 1: All 4 piers <-> all 3 Chao Lao Beach landmarks (both ways) = 1600 / 1900 / 2600
  const expectedPierPrices = { economy_sedan: 1600, comfort_suv: 1900, premium_minivan: 2600 };
  const piers = ["laemSokPier", "laemNgopPier", "aoThammachatPier", "centerPointPier"];
  const beaches = ["chaoLaoBeach", "laemSadet", "khungWiman"];

  const pierDirect = await pricesForArea("laem-sok-ngop-chao-lao-beach", 110000);
  for (const pier of piers) {
    for (const beach of beaches) {
      for (const [a, b] of [[pier, beach], [beach, pier]]) {
        const matched = await matchPublishedArea(pt(b), pt(a));
        assert.equal(matched?.id, "laem-sok-ngop-chao-lao-beach", `matchPublishedArea ${a} -> ${b}`);
        assert.equal(routeHasAllPrices(pierDirect, pt(a), pt(b)), true, `routeHasAllPrices ${a} -> ${b}`);
        const res = await quote(a, b);
        assert.equal(res.status, 200, `${a} -> ${b}: ${JSON.stringify(res.body)}`);
        assert.deepEqual(totalsOf(res.body), expectedPierPrices, `${a} -> ${b}`);
        assert.equal(Object.keys(res.body.prices).length, 3, `${a} -> ${b} must return strictly 3 vehicles`);
      }
    }
  }

  // Corridor 2: BKK <-> all 3 Chao Lao Beach landmarks (both ways) = 2500 / 2800 / 3500
  const expectedBkkPrices = { economy_sedan: 2500, comfort_suv: 2800, premium_minivan: 3500 };
  const bkkDirect = await pricesForArea("bkk-airport-chao-lao-beach", 230000);
  for (const beach of beaches) {
    for (const [a, b] of [["bkk", beach], [beach, "bkk"]]) {
      const matched = await matchPublishedArea(pt(b), pt(a));
      assert.equal(matched?.id, "bkk-airport-chao-lao-beach", `matchPublishedArea ${a} -> ${b}`);
      assert.equal(routeHasAllPrices(bkkDirect, pt(a), pt(b)), true, `routeHasAllPrices ${a} -> ${b}`);
      const res = await quote(a, b);
      assert.equal(res.status, 200, `${a} -> ${b}: ${JSON.stringify(res.body)}`);
      assert.deepEqual(totalsOf(res.body), expectedBkkPrices, `${a} -> ${b}`);
      assert.equal(Object.keys(res.body.prices).length, 3, `${a} -> ${b} must return strictly 3 vehicles`);
    }
  }

  // Negative boundaries must fail closed (422 manualReview, never match either Chao Lao area)
  const negativePairs = [
    ["kohChangCenter", "chaoLaoBeach"],
    ["chaoLaoBeach", "kohChangCenter"],
    ["kohChangNorthTip", "chaoLaoBeach"],
    ["chaoLaoBeach", "kohChangNorthTip"],
    ["kohChangD1NorthTip", "chaoLaoBeach"],
    ["chanthaburiCity", "laemSokPier"],
    ["chanthaburiCity", "laemNgopPier"],
    ["chanthaburiCity", "bkk"],
    ["bkk", "chanthaburiCity"],
    ["banPhe", "chaoLaoBeach"],
    ["chaoLaoBeach", "banPhe"],
    ["dmk", "chaoLaoBeach"],
    ["chaoLaoBeach", "dmk"],
    ["sukhumvit", "chaoLaoBeach"],
    ["chaoLaoBeach", "sukhumvit"],
    ["laemSokPier", "laemNgopPier"],
    ["laemNgopPier", "laemSokPier"],
    ["chaoLaoBeach", "laemSadet"],
  ];
  for (const [a, b] of negativePairs) {
    const matched = await matchPublishedArea(pt(b), pt(a));
    assert.notEqual(matched?.id, "laem-sok-ngop-chao-lao-beach", `${a} -> ${b} must not match pier area`);
    assert.notEqual(matched?.id, "bkk-airport-chao-lao-beach", `${a} -> ${b} must not match BKK area`);
    const res = await quote(a, b);
    assert.equal(res.status, 422, `${a} -> ${b} must fail closed, got ${JSON.stringify(res.body)}`);
    assert.equal(res.body.manualReview, true);
  }

  // Existing Bangkok / Trat / Ban Phe areas stay completely intact
  const existingRegressions = [
    ["bkk", "sukhumvit", 700, "bkk-dmk-bangkok-rattanakosin"],
    ["bkk", "laemSokPier", 3800, "bangkok-trat-koh-chang-kood"],
    ["bkk", "kohChangCenter", 3800, "bangkok-trat-koh-chang-kood"],
    ["bkk", "banPhe", 2000, "bangkok-ban-phe-koh-samet"],
  ];
  for (const [a, b, expectedEco, expectedAreaId] of existingRegressions) {
    const matched = await matchPublishedArea(pt(b), pt(a));
    assert.equal(matched?.id, expectedAreaId, `Existing area intact ${a} -> ${b}`);
    const res = await quote(a, b);
    assert.equal(res.status, 200, `Existing area quote ${a} -> ${b}`);
    assert.equal(res.body.prices.economy_sedan.total, expectedEco, `Existing eco fare ${a} -> ${b}`);
  }
});
