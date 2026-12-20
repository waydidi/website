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

globalThis.__patongAoNangEnv = {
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
      name: "patong-ao-nang-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0patong-ao-nang-env";
      },
      load(id) {
        if (id === "\0patong-ao-nang-env") return "export const env=globalThis.__patongAoNangEnv";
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
  delete globalThis.__patongAoNangEnv;
});

const { HOURLY_AREAS } = await vite.ssrLoadModule("/lib/hourly-areas-data.ts");
const { PATONG_POLYGONS, AO_NANG_POLYGONS } = await vite.ssrLoadModule("/lib/regional-zones-data.ts");
const {
  ORIGIN_SCOPES,
  ORIGIN_SCOPE_LABELS,
  ORIGIN_SCOPE_SHORT_LABELS,
  isOriginScope,
  isPatongArea,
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
  priority2: "C:/Users/aunareeya/OpenBot/Shared/waydidi-pricing-priority2-publish.sql",
  priority4: "C:/Users/aunareeya/OpenBot/Shared/waydidi-pricing-priority4-publish.sql",
  patongAoNang: "C:/Users/aunareeya/OpenBot/Shared/waydidi-pricing-patong-ao-nang-publish.sql",
};

const hourlyPolygons = (slug) =>
  HOURLY_AREAS.find((a) => a.slug === slug).polygons.map((ring) =>
    ring.map(([lat, lng]) => ({ lat, lng })),
  );

const PHUKET_POLYGONS = hourlyPolygons("phuket");
const KRABI_POLYGONS = hourlyPolygons("krabi");

const places = {
  // Patong, Kalim & Tri Trang (inside PATONG_POLYGONS)
  patongBeach: { latitude: 7.8961, longitude: 98.2966 },
  patongBangla: { latitude: 7.8935, longitude: 98.2994 },
  patongHolidayInn: { latitude: 7.8878, longitude: 98.2932 },
  kalimBeach: { latitude: 7.908, longitude: 98.2945 },
  kalimaResort: { latitude: 7.9165, longitude: 98.2885 },
  triTrangBeach: { latitude: 7.886, longitude: 98.276 },
  merlinBeach: { latitude: 7.8885, longitude: 98.2735 },
  amariPhuket: { latitude: 7.8825, longitude: 98.2855 },
  nanaiRoad: { latitude: 7.889, longitude: 98.3045 },
  // Ao Nang, Nopparat Thara, Klong Muang & Tub Kaek (inside AO_NANG_POLYGONS)
  aoNangBeach: { latitude: 8.0322, longitude: 98.8235 },
  nopparatThara: { latitude: 8.043, longitude: 98.8075 },
  klongMuang: { latitude: 8.055, longitude: 98.758 },
  tubKaek: { latitude: 8.089, longitude: 98.748 },
  // Airports & Krabi Town (must stay unaffected / excluded from Patong & Ao Nang)
  hkt: { latitude: 8.1132, longitude: 98.3169 },
  kbv: { latitude: 8.0993, longitude: 98.9862 },
  krabiTown: { latitude: 8.0863, longitude: 98.9063 },
  klongJiladPier: { latitude: 8.0492, longitude: 98.9087 },
  // Non-Patong Phuket spots (must NOT match PATONG_BIDIR)
  kamalaBeach: { latitude: 7.954, longitude: 98.2825 },
  nakalaySouthKamala: { latitude: 7.9325, longitude: 98.2775 },
  karonNoi: { latitude: 7.8655, longitude: 98.2845 },
  karonBeach: { latitude: 7.8442, longitude: 98.2946 },
  kataBeach: { latitude: 7.8204, longitude: 98.2995 },
  kathu: { latitude: 7.906, longitude: 98.332 },
  phuketTown: { latitude: 7.8845, longitude: 98.3892 },
  rawai: { latitude: 7.7796, longitude: 98.3254 },
};

globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.startsWith("https://places.googleapis.com/v1/places/")) {
    const id = u.split("/").at(-1).split("?")[0];
    return Response.json({ id, formattedAddress: id, location: places[id] });
  }
  if (u.startsWith("https://routes.googleapis.com/")) {
    return Response.json({
      routes: [{ distanceMeters: 165000, duration: "9600s", polyline: { encodedPolyline: "patong-aonang" } }],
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
        "cf-connecting-ip": `patong-aonang-${seq++}`,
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
  const v = (k) => prices[k] ?? 0;
  const active = (k) => (prices[k] ? 1 : 0);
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

async function seedExistingAndPatongAoNangTwice() {
  const forceInlineFallback = process.env.PATONG_AO_NANG_TEST_INLINE_FALLBACK === "1";
  const hasExistingSharedSql =
    !forceInlineFallback &&
    existsSync(SHARED_SQL_PATHS.publish) &&
    existsSync(SHARED_SQL_PATHS.kyBpHkt) &&
    existsSync(SHARED_SQL_PATHS.priority1) &&
    existsSync(SHARED_SQL_PATHS.priority2) &&
    existsSync(SHARED_SQL_PATHS.priority4);

  if (hasExistingSharedSql) {
    await execSqlFile(SHARED_SQL_PATHS.publish);
    await execSqlFile(SHARED_SQL_PATHS.kyBpHkt);
    await execSqlFile(SHARED_SQL_PATHS.priority1);
    await execSqlFile(SHARED_SQL_PATHS.priority2);
    await execSqlFile(SHARED_SQL_PATHS.priority4);
  } else {
    const baseline = [
      {
        id: "hkt-airport-phuket",
        name: "Phuket (Phuket Airport HKT)",
        code: "HKT_PHUKET",
        color: "#14B8A6",
        priority: 80,
        originCode: "HKT_BIDIR",
        polygons: PHUKET_POLYGONS,
        prices: { economy_sedan: 800, comfort_sedan: 900, comfort_suv: 1000, premium_minivan: 1300, luxury_minivan: 2800 },
      },
      {
        id: "hkt-airport-krabi-ao-nang",
        name: "Krabi & Ao Nang (Phuket Airport HKT)",
        code: "HKT_KRABI_AO_NANG",
        color: "#0F766E",
        priority: 80,
        originCode: "HKT_BIDIR",
        polygons: KRABI_POLYGONS,
        prices: { economy_sedan: 2600, comfort_sedan: 2900, comfort_suv: 3100, premium_minivan: 3600, luxury_minivan: 6800 },
      },
      {
        id: "kbv-airport-ao-nang",
        name: "Ao Nang, Klong Muang & Tub Kaek (Krabi Airport KBV)",
        code: "KBV_AO_NANG",
        color: "#0891B2",
        priority: 82,
        originCode: "KBV_BIDIR",
        polygons: AO_NANG_POLYGONS,
        prices: { economy_sedan: 700, comfort_sedan: 850, comfort_suv: 950, premium_minivan: 1100, luxury_minivan: 2800 },
      },
    ];
    for (const area of baseline) await upsertAreaInline(area);
  }

  const baselineCount = (await d1.prepare("SELECT COUNT(*) AS n FROM pricing_areas WHERE status = 'published'").first()).n;

  const hasPatongAoNangSql = !forceInlineFallback && existsSync(SHARED_SQL_PATHS.patongAoNang);
  if (hasPatongAoNangSql) {
    await execSqlFile(SHARED_SQL_PATHS.patongAoNang);
    await execSqlFile(SHARED_SQL_PATHS.patongAoNang);
  } else {
    const patongAoNang = {
      id: "patong-ao-nang",
      name: "Ao Nang (Patong, Phuket)",
      code: "PATONG_AO_NANG",
      color: "#0EA5E9",
      priority: 82,
      originCode: "PATONG_BIDIR",
      polygons: AO_NANG_POLYGONS,
      prices: { economy_sedan: 3000, comfort_suv: 3300, premium_minivan: 3700 },
    };
    await upsertAreaInline(patongAoNang);
    await upsertAreaInline(patongAoNang);
  }

  return { baselineCount, usedRealPatongSql: hasPatongAoNangSql };
}

function totalsOf(body) {
  return Object.fromEntries(Object.entries(body.prices).map(([k, v]) => [k, v.total]));
}

test("PATONG_BIDIR origin scope, PATONG_POLYGONS, and AO_NANG_POLYGONS are valid, disjoint, and fail-closed", () => {
  assert.ok(ORIGIN_SCOPES.includes("PATONG_BIDIR"));
  assert.equal(isOriginScope("PATONG_BIDIR"), true);
  assert.equal(ORIGIN_SCOPE_LABELS.PATONG_BIDIR, "Patong (Phuket) ↔ Area (both ways)");
  assert.equal(ORIGIN_SCOPE_SHORT_LABELS.PATONG_BIDIR, "Patong ↔ Area");

  assert.equal(PATONG_POLYGONS.length, 1);
  for (const ring of PATONG_POLYGONS) assert.equal(validPolygon(ring), true);
  assert.equal(AO_NANG_POLYGONS.length, 1);
  for (const ring of AO_NANG_POLYGONS) assert.equal(validPolygon(ring), true);

  const pt = (p) => ({ lat: p.latitude, lng: p.longitude });

  // Patong Beach, Patong town, Kalim, and Tri Trang all match isPatongArea
  for (const key of [
    "patongBeach",
    "patongBangla",
    "patongHolidayInn",
    "kalimBeach",
    "kalimaResort",
    "triTrangBeach",
    "merlinBeach",
    "amariPhuket",
    "nanaiRoad",
  ]) {
    assert.equal(isPatongArea(pt(places[key])), true, `${key} must be inside PATONG_POLYGONS`);
  }

  // HKT, Kamala, Karon, Kata, Kathu, Phuket Town, Rawai, and Krabi spots stay strictly outside PATONG_POLYGONS
  for (const key of [
    "hkt",
    "kamalaBeach",
    "nakalaySouthKamala",
    "karonNoi",
    "karonBeach",
    "kataBeach",
    "kathu",
    "phuketTown",
    "rawai",
    "aoNangBeach",
    "krabiTown",
    "kbv",
  ]) {
    assert.equal(isPatongArea(pt(places[key])), false, `${key} must NOT match PATONG_POLYGONS`);
  }

  // AO_NANG_POLYGONS covers Ao Nang, Nopparat Thara, Klong Muang, Tub Kaek and excludes KBV & Krabi Town
  for (const key of ["aoNangBeach", "nopparatThara", "klongMuang", "tubKaek"]) {
    assert.equal(pointInPolygon(pt(places[key]), AO_NANG_POLYGONS[0]), true, `${key} must be inside AO_NANG_POLYGONS`);
  }
  for (const key of ["krabiTown", "klongJiladPier", "kbv", "patongBeach", "hkt"]) {
    assert.equal(pointInPolygon(pt(places[key]), AO_NANG_POLYGONS[0]), false, `${key} must NOT be inside AO_NANG_POLYGONS`);
  }

  // Bidirectional matching & fail-closed guards
  assert.equal(matchesOriginScope("PATONG_BIDIR", pt(places.aoNangBeach), AO_NANG_POLYGONS, pt(places.patongBeach)), true);
  assert.equal(matchesOriginScope("PATONG_BIDIR", pt(places.kalimBeach), AO_NANG_POLYGONS, pt(places.tubKaek)), true);
  assert.equal(matchesOriginScope("PATONG_BIDIR", pt(places.aoNangBeach), AO_NANG_POLYGONS, null), false);
  assert.equal(matchesOriginScope("PATONG_BIDIR", pt(places.kalimBeach), AO_NANG_POLYGONS, pt(places.patongBeach)), false);
  assert.equal(matchesOriginScope("PATONG_BIDIR", pt(places.aoNangBeach), AO_NANG_POLYGONS, pt(places.kataBeach)), false);
  assert.equal(matchesOriginScope("PATONG_BIDIR", pt(places.aoNangBeach), AO_NANG_POLYGONS, pt(places.hkt)), false);
});

test("Patong <-> Ao Nang D1 publish SQL is idempotent, quotes strictly 3 vehicles both ways, excludes non-Patong Phuket, and preserves existing HKT/KBV areas", async () => {
  const { baselineCount, usedRealPatongSql } = await seedExistingAndPatongAoNangTwice();
  if (process.env.PATONG_AO_NANG_TEST_INLINE_FALLBACK === "1") {
    assert.equal(usedRealPatongSql, false, "Inline fallback env must bypass shared SQL file");
  }

  const { results: allPublished } = await d1
    .prepare("SELECT id, name, code, priority, status, version FROM pricing_areas WHERE status = 'published' ORDER BY id")
    .all();
  assert.equal(allPublished.length, baselineCount + 1, "Expected baseline + 1 published area");

  const row = allPublished.find((r) => r.id === "patong-ao-nang");
  assert.ok(row, "patong-ao-nang must exist as published");
  assert.equal(row.name, "Ao Nang (Patong, Phuket)");
  assert.equal(row.code, "PATONG_AO_NANG");
  assert.equal(row.priority, 82);
  assert.equal(row.version, 2, "patong-ao-nang must be version 2 after double idempotent run");

  const { results: rules } = await d1
    .prepare("SELECT vehicle_id, origin_code, fixed_price, active FROM pricing_rules WHERE area_id = 'patong-ao-nang' ORDER BY vehicle_id")
    .all();
  assert.equal(rules.length, 6, "patong-ao-nang must store all 6 vehicle rows (3 active + 3 inactive)");
  for (const r of rules) assert.equal(r.origin_code, "PATONG_BIDIR");
  for (const disabled of ["comfort_sedan", "comfort_bmw", "luxury_minivan"]) {
    const r = rules.find((x) => x.vehicle_id === disabled);
    assert.equal(r?.active, 0, `${disabled} must be active=0`);
    assert.equal(r?.fixed_price, 0, `${disabled} must be fixed_price=0`);
  }

  const expectedPatongAoNang = {
    economy_sedan: 3000,
    comfort_suv: 3300,
    premium_minivan: 3700,
  };
  const directPrices = await pricesForArea("patong-ao-nang", 165000);
  assert.deepEqual(
    Object.fromEntries(Object.entries(directPrices).map(([k, v]) => [k, v.total])),
    expectedPatongAoNang,
    "pricesForArea('patong-ao-nang') must return strictly 3 active vehicles",
  );

  const pt = (key) => ({ lat: places[key].latitude, lng: places[key].longitude });

  // Forward (Patong -> Ao Nang) & Reverse (Ao Nang -> Patong) across hotels/beaches
  const patongSpots = ["patongBeach", "patongBangla", "kalimBeach", "triTrangBeach"];
  const aoNangSpots = ["aoNangBeach", "nopparatThara", "klongMuang", "tubKaek"];

  for (const patong of patongSpots) {
    for (const aoNang of aoNangSpots) {
      for (const [a, b] of [[patong, aoNang], [aoNang, patong]]) {
        const matched = await matchPublishedArea(pt(b), pt(a));
        assert.equal(matched?.id, "patong-ao-nang", `matchPublishedArea ${a} -> ${b}`);
        assert.equal(routeHasAllPrices(directPrices, pt(a), pt(b)), true, `routeHasAllPrices ${a} -> ${b}`);
        const res = await quote(a, b);
        assert.equal(res.status, 200, `${a} -> ${b}: ${JSON.stringify(res.body)}`);
        assert.deepEqual(totalsOf(res.body), expectedPatongAoNang, `${a} -> ${b}`);
        assert.equal(Object.keys(res.body.prices).length, 3, `${a} -> ${b} must return strictly 3 vehicles`);
        for (const omitted of ["comfort_sedan", "comfort_bmw", "luxury_minivan"]) {
          assert.equal(omitted in res.body.prices, false, `${a} -> ${b} must omit ${omitted}`);
        }
      }
    }
  }

  // Existing HKT <-> Ao Nang, KBV <-> Ao Nang, and HKT <-> Patong remain completely unaffected
  const unaffectedChecks = [
    ["hkt", "aoNangBeach", "hkt-airport-krabi-ao-nang", { economy_sedan: 2600, comfort_sedan: 2900, comfort_suv: 3100, premium_minivan: 3600, luxury_minivan: 6800 }],
    ["aoNangBeach", "hkt", "hkt-airport-krabi-ao-nang", { economy_sedan: 2600, comfort_sedan: 2900, comfort_suv: 3100, premium_minivan: 3600, luxury_minivan: 6800 }],
    ["kbv", "aoNangBeach", "kbv-airport-ao-nang", { economy_sedan: 700, comfort_sedan: 850, comfort_suv: 950, premium_minivan: 1100, luxury_minivan: 2800 }],
    ["klongMuang", "kbv", "kbv-airport-ao-nang", { economy_sedan: 700, comfort_sedan: 850, comfort_suv: 950, premium_minivan: 1100, luxury_minivan: 2800 }],
    ["hkt", "patongBeach", "hkt-airport-phuket", null],
    ["patongBeach", "hkt", "hkt-airport-phuket", null],
  ];
  for (const [a, b, expectedAreaId, expectedTotals] of unaffectedChecks) {
    const matched = await matchPublishedArea(pt(b), pt(a));
    assert.equal(matched?.id, expectedAreaId, `Existing area intact ${a} -> ${b}`);
    const res = await quote(a, b);
    assert.equal(res.status, 200, `Existing area quote ${a} -> ${b}`);
    if (expectedTotals) {
      assert.deepEqual(totalsOf(res.body), expectedTotals, `Existing area fares ${a} -> ${b}`);
    } else {
      assert.equal(res.body.prices.economy_sedan.total, 800, `Existing HKT <-> Patong eco fare ${a} -> ${b}`);
    }
  }

  // Non-Patong Phuket spots -> Ao Nang (both ways) and out-of-polygon Krabi/intra-zone pairs fail closed
  const negativePairs = [
    ["kataBeach", "aoNangBeach"],
    ["aoNangBeach", "kataBeach"],
    ["karonBeach", "aoNangBeach"],
    ["aoNangBeach", "karonBeach"],
    ["karonNoi", "aoNangBeach"],
    ["phuketTown", "aoNangBeach"],
    ["aoNangBeach", "phuketTown"],
    ["kamalaBeach", "aoNangBeach"],
    ["aoNangBeach", "kamalaBeach"],
    ["nakalaySouthKamala", "aoNangBeach"],
    ["rawai", "aoNangBeach"],
    ["aoNangBeach", "rawai"],
    ["kathu", "aoNangBeach"],
    ["patongBeach", "krabiTown"],
    ["krabiTown", "patongBeach"],
    ["patongBeach", "kbv"],
    ["kbv", "patongBeach"],
    ["patongBeach", "kalimBeach"],
    ["aoNangBeach", "klongMuang"],
  ];
  for (const [a, b] of negativePairs) {
    const matched = await matchPublishedArea(pt(b), pt(a));
    assert.notEqual(matched?.id, "patong-ao-nang", `${a} -> ${b} must NEVER match patong-ao-nang`);
    const res = await quote(a, b);
    assert.equal(res.status, 422, `${a} -> ${b} must fail closed, got ${JSON.stringify(res.body)}`);
    assert.equal(res.body.manualReview, true);
  }
});
