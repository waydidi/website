import assert from "node:assert/strict";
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

globalThis.__kyBpHktEnv = {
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
      name: "ky-bp-hkt-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0ky-bp-hkt-env";
      },
      load(id) {
        if (id === "\0ky-bp-hkt-env") return "export const env=globalThis.__kyBpHktEnv";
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
  delete globalThis.__kyBpHktEnv;
});

const { HOURLY_AREAS } = await vite.ssrLoadModule("/lib/hourly-areas-data.ts");
const {
  ORIGIN_SCOPES,
  ORIGIN_SCOPE_LABELS,
  isOriginScope,
  isBangkokAllOrAirport,
  matchesOriginScope,
} = await vite.ssrLoadModule("/lib/pricing-origin.ts");
const { pricesForArea } = await vite.ssrLoadModule("/lib/pricing.ts");
const { pointInPolygon, validPolygon } = await vite.ssrLoadModule("/lib/geo.ts");
const { transferVehicleListed } = await vite.ssrLoadModule("/lib/vehicle-routes.ts");
const fareRoute = await vite.ssrLoadModule("/app/api/fare-quote/route.ts");
const { resolveTransferRoutePage } = await vite.ssrLoadModule("/lib/transfer-routes-server.ts");

const KHAO_YAI_POLYGONS = [
  [
    { lat: 14.76, lng: 101.28 },
    { lat: 14.765, lng: 101.43 },
    { lat: 14.745, lng: 101.56 },
    { lat: 14.685, lng: 101.625 },
    { lat: 14.59, lng: 101.625 },
    { lat: 14.485, lng: 101.595 },
    { lat: 14.375, lng: 101.555 },
    { lat: 14.285, lng: 101.495 },
    { lat: 14.21, lng: 101.435 },
    { lat: 14.2, lng: 101.34 },
    { lat: 14.225, lng: 101.275 },
    { lat: 14.335, lng: 101.24 },
    { lat: 14.475, lng: 101.23 },
    { lat: 14.605, lng: 101.24 },
    { lat: 14.7, lng: 101.255 },
    { lat: 14.76, lng: 101.28 },
  ],
];

const BAN_PHE_KOH_SAMET_POLYGONS = [
  // Mainland Ban Phe Pier & Rayong coast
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
  // Koh Samet island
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

const phuketRaw = HOURLY_AREAS.find((a) => a.slug === "phuket");
const PHUKET_POLYGONS = [phuketRaw.polygons[2], phuketRaw.polygons[1]].map((ring) =>
  ring.map(([lat, lng]) => ({ lat, lng })),
);

const places = {
  // Bangkok (all sides + airports)
  sukhumvit: { latitude: 13.7262, longitude: 100.5698 },
  iconsiam: { latitude: 13.7267, longitude: 100.5105 },
  bkk: { latitude: 13.69, longitude: 100.7501 },
  dmk: { latitude: 13.9126, longitude: 100.6067 },
  // Khao Yai landmarks
  interconKhaoYai: { latitude: 14.5256, longitude: 101.5318 },
  kirimaya: { latitude: 14.5248, longitude: 101.4342 },
  toscanaValley: { latitude: 14.5356, longitude: 101.5194 },
  midwinter: { latitude: 14.6148, longitude: 101.3917 },
  pakChong: { latitude: 14.7083, longitude: 101.4167 },
  khaoYaiNorthGate: { latitude: 14.5139, longitude: 101.3728 },
  khaoYaiSouthGate: { latitude: 14.2305, longitude: 101.3612 },
  // Ban Phe Pier & Koh Samet landmarks
  nuanthipPier: { latitude: 12.6266, longitude: 101.4393 },
  sriBanPhePier: { latitude: 12.6263, longitude: 101.4437 },
  taruaPhe: { latitude: 12.6264, longitude: 101.4488 },
  suanSonBeach: { latitude: 12.6295, longitude: 101.477 },
  maeRamphueng: { latitude: 12.62, longitude: 101.385 },
  saiKaewKohSamet: { latitude: 12.5633, longitude: 101.4628 },
  naDanPier: { latitude: 12.5678, longitude: 101.4648 },
  aoPraoKohSamet: { latitude: 12.5608, longitude: 101.447 },
  paradeeKohSamet: { latitude: 12.5236, longitude: 101.4462 },
  // Phuket landmarks
  hkt: { latitude: 8.1132, longitude: 98.3169 },
  patong: { latitude: 7.8961, longitude: 98.2966 },
  kata: { latitude: 7.8204, longitude: 98.2995 },
  rawai: { latitude: 7.7795, longitude: 98.3256 },
  phuketTown: { latitude: 7.8804, longitude: 98.3923 },
  // Out-of-scope negative checks
  pattaya: { latitude: 12.9346, longitude: 100.8836 },
  koratCity: { latitude: 14.9799, longitude: 102.0978 },
  rayongCity: { latitude: 12.6814, longitude: 101.2816 },
  impactNonthaburi: { latitude: 13.9118, longitude: 100.548 },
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
        "cf-connecting-ip": `ky-bp-hkt-${seq++}`,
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

async function applyUpsertSql() {
  const kyJson = JSON.stringify(KHAO_YAI_POLYGONS);
  const bpJson = JSON.stringify(BAN_PHE_KOH_SAMET_POLYGONS);
  const hktJson = JSON.stringify(PHUKET_POLYGONS);

  const stmts = [
    `INSERT INTO pricing_areas(id,name,code,color,pricing_type,priority,status,draft_geometry_json,published_geometry_json,version,created_at,updated_at,published_at) VALUES('bangkok-khao-yai','Khao Yai (Bangkok & BKK/DMK Airports)','BKK_ALL_KHAO_YAI','#16A34A','fixed',75,'published','${kyJson}','${kyJson}',1,datetime('now'),datetime('now'),datetime('now')) ON CONFLICT(id) DO UPDATE SET name=excluded.name,code=excluded.code,color=excluded.color,pricing_type=excluded.pricing_type,priority=excluded.priority,status='published',draft_geometry_json=excluded.draft_geometry_json,published_geometry_json=excluded.published_geometry_json,version=pricing_areas.version+1,published_at=datetime('now'),updated_at=datetime('now')`,
    `DELETE FROM pricing_rules WHERE area_id='bangkok-khao-yai'`,
    `INSERT INTO pricing_rules(id,area_id,origin_code,vehicle_id,base_price,included_distance_km,extra_price_per_km,fixed_price,active,version,updated_at) VALUES
      ('bangkok-khao-yai-economy_sedan','bangkok-khao-yai','BKK_ALL_BIDIR','economy_sedan',2200,0,0,2200,1,1,datetime('now')),
      ('bangkok-khao-yai-comfort_sedan','bangkok-khao-yai','BKK_ALL_BIDIR','comfort_sedan',2500,0,0,2500,1,1,datetime('now')),
      ('bangkok-khao-yai-comfort_bmw','bangkok-khao-yai','BKK_ALL_BIDIR','comfort_bmw',0,0,0,0,0,1,datetime('now')),
      ('bangkok-khao-yai-comfort_suv','bangkok-khao-yai','BKK_ALL_BIDIR','comfort_suv',2500,0,0,2500,1,1,datetime('now')),
      ('bangkok-khao-yai-premium_minivan','bangkok-khao-yai','BKK_ALL_BIDIR','premium_minivan',3500,0,0,3500,1,1,datetime('now')),
      ('bangkok-khao-yai-luxury_minivan','bangkok-khao-yai','BKK_ALL_BIDIR','luxury_minivan',6500,0,0,6500,1,1,datetime('now'))`,
    `INSERT INTO pricing_areas(id,name,code,color,pricing_type,priority,status,draft_geometry_json,published_geometry_json,version,created_at,updated_at,published_at) VALUES('bangkok-ban-phe-koh-samet','Ban Phe Pier & Koh Samet (Bangkok & BKK/DMK Airports)','BKK_ALL_BAN_PHE','#0891B2','fixed',75,'published','${bpJson}','${bpJson}',1,datetime('now'),datetime('now'),datetime('now')) ON CONFLICT(id) DO UPDATE SET name=excluded.name,code=excluded.code,color=excluded.color,pricing_type=excluded.pricing_type,priority=excluded.priority,status='published',draft_geometry_json=excluded.draft_geometry_json,published_geometry_json=excluded.published_geometry_json,version=pricing_areas.version+1,published_at=datetime('now'),updated_at=datetime('now')`,
    `DELETE FROM pricing_rules WHERE area_id='bangkok-ban-phe-koh-samet'`,
    `INSERT INTO pricing_rules(id,area_id,origin_code,vehicle_id,base_price,included_distance_km,extra_price_per_km,fixed_price,active,version,updated_at) VALUES
      ('bangkok-ban-phe-koh-samet-economy_sedan','bangkok-ban-phe-koh-samet','BKK_ALL_BIDIR','economy_sedan',2000,0,0,2000,1,1,datetime('now')),
      ('bangkok-ban-phe-koh-samet-comfort_sedan','bangkok-ban-phe-koh-samet','BKK_ALL_BIDIR','comfort_sedan',2400,0,0,2400,1,1,datetime('now')),
      ('bangkok-ban-phe-koh-samet-comfort_bmw','bangkok-ban-phe-koh-samet','BKK_ALL_BIDIR','comfort_bmw',0,0,0,0,0,1,datetime('now')),
      ('bangkok-ban-phe-koh-samet-comfort_suv','bangkok-ban-phe-koh-samet','BKK_ALL_BIDIR','comfort_suv',2400,0,0,2400,1,1,datetime('now')),
      ('bangkok-ban-phe-koh-samet-premium_minivan','bangkok-ban-phe-koh-samet','BKK_ALL_BIDIR','premium_minivan',3400,0,0,3400,1,1,datetime('now')),
      ('bangkok-ban-phe-koh-samet-luxury_minivan','bangkok-ban-phe-koh-samet','BKK_ALL_BIDIR','luxury_minivan',5500,0,0,5500,1,1,datetime('now'))`,
    `INSERT INTO pricing_areas(id,name,code,color,pricing_type,priority,status,draft_geometry_json,published_geometry_json,version,created_at,updated_at,published_at) VALUES('hkt-airport-phuket','Phuket (Phuket Airport HKT)','HKT_PHUKET','#8B5CF6','fixed',80,'published','${hktJson}','${hktJson}',1,datetime('now'),datetime('now'),datetime('now')) ON CONFLICT(id) DO UPDATE SET name=excluded.name,code=excluded.code,color=excluded.color,pricing_type=excluded.pricing_type,priority=excluded.priority,status='published',draft_geometry_json=excluded.draft_geometry_json,published_geometry_json=excluded.published_geometry_json,version=pricing_areas.version+1,published_at=datetime('now'),updated_at=datetime('now')`,
    `DELETE FROM pricing_rules WHERE area_id='hkt-airport-phuket'`,
    `INSERT INTO pricing_rules(id,area_id,origin_code,vehicle_id,base_price,included_distance_km,extra_price_per_km,fixed_price,active,version,updated_at) VALUES
      ('hkt-airport-phuket-economy_sedan','hkt-airport-phuket','HKT_BIDIR','economy_sedan',800,0,0,800,1,1,datetime('now')),
      ('hkt-airport-phuket-comfort_sedan','hkt-airport-phuket','HKT_BIDIR','comfort_sedan',0,0,0,0,0,1,datetime('now')),
      ('hkt-airport-phuket-comfort_bmw','hkt-airport-phuket','HKT_BIDIR','comfort_bmw',0,0,0,0,0,1,datetime('now')),
      ('hkt-airport-phuket-comfort_suv','hkt-airport-phuket','HKT_BIDIR','comfort_suv',1000,0,0,1000,1,1,datetime('now')),
      ('hkt-airport-phuket-premium_minivan','hkt-airport-phuket','HKT_BIDIR','premium_minivan',1300,0,0,1300,1,1,datetime('now')),
      ('hkt-airport-phuket-luxury_minivan','hkt-airport-phuket','HKT_BIDIR','luxury_minivan',0,0,0,0,0,1,datetime('now'))`,
  ];
  await d1.batch(stmts.map((s) => d1.prepare(s)));
}

beforeEach(async () => {
  await d1.prepare("DELETE FROM pricing_rules").run();
  await d1.prepare("DELETE FROM fare_quotes").run();
  await d1.prepare("DELETE FROM pricing_areas").run();
});

test("BKK_ALL_BIDIR origin scope matches Rattanakosin, Thonburi, BKK, and DMK bidirectionally and validates Khao Yai & Ban Phe polygons", () => {
  assert.ok(ORIGIN_SCOPES.includes("BKK_ALL_BIDIR"));
  assert.equal(isOriginScope("BKK_ALL_BIDIR"), true);
  assert.equal(
    ORIGIN_SCOPE_LABELS.BKK_ALL_BIDIR,
    "Bangkok (all Bangkok & BKK/DMK Airports) ↔ Area (both ways)",
  );

  for (const poly of [...KHAO_YAI_POLYGONS, ...BAN_PHE_KOH_SAMET_POLYGONS]) {
    assert.equal(validPolygon(poly), true);
  }

  for (const bkkPoint of [places.sukhumvit, places.iconsiam, places.bkk, places.dmk]) {
    assert.equal(isBangkokAllOrAirport({ lat: bkkPoint.latitude, lng: bkkPoint.longitude }), true);
  }
  assert.equal(isBangkokAllOrAirport({ lat: places.pattaya.latitude, lng: places.pattaya.longitude }), false);
  assert.equal(isBangkokAllOrAirport({ lat: places.impactNonthaburi.latitude, lng: places.impactNonthaburi.longitude }), false);

  // Verify every required Khao Yai landmark falls cleanly inside the polygon
  for (const [name, p] of Object.entries({
    interconKhaoYai: places.interconKhaoYai,
    kirimaya: places.kirimaya,
    toscanaValley: places.toscanaValley,
    midwinter: places.midwinter,
    pakChong: places.pakChong,
    khaoYaiNorthGate: places.khaoYaiNorthGate,
    khaoYaiSouthGate: places.khaoYaiSouthGate,
  })) {
    assert.equal(
      pointInPolygon({ lat: p.latitude, lng: p.longitude }, KHAO_YAI_POLYGONS[0]),
      true,
      `Khao Yai landmark ${name} must be inside polygon`,
    );
  }

  // Verify every Ban Phe Pier & Koh Samet landmark falls cleanly inside MultiPolygon
  const inBanPheOrSamet = (p) =>
    BAN_PHE_KOH_SAMET_POLYGONS.some((ring) => pointInPolygon({ lat: p.latitude, lng: p.longitude }, ring));
  for (const [name, p] of Object.entries({
    nuanthipPier: places.nuanthipPier,
    sriBanPhePier: places.sriBanPhePier,
    taruaPhe: places.taruaPhe,
    suanSonBeach: places.suanSonBeach,
    maeRamphueng: places.maeRamphueng,
    saiKaewKohSamet: places.saiKaewKohSamet,
    naDanPier: places.naDanPier,
    aoPraoKohSamet: places.aoPraoKohSamet,
    paradeeKohSamet: places.paradeeKohSamet,
  })) {
    assert.equal(inBanPheOrSamet(p), true, `Ban Phe / Koh Samet landmark ${name} must be inside MultiPolygon`);
  }

  // Out-of-scope check on BKK_ALL_BIDIR
  assert.equal(
    matchesOriginScope(
      "BKK_ALL_BIDIR",
      { lat: places.interconKhaoYai.latitude, lng: places.interconKhaoYai.longitude },
      KHAO_YAI_POLYGONS,
      { lat: places.pattaya.latitude, lng: places.pattaya.longitude },
    ),
    false,
  );
});

test("Khao Yai, Ban Phe/Koh Samet, and Phuket HKT (strictly 3 vehicles) quote exact prices both ways and SQL upserts are idempotent", async () => {
  // Run upsert SQL twice to prove full idempotency
  await applyUpsertSql();
  await applyUpsertSql();

  const { results: publishedAreas } = await d1
    .prepare("SELECT id, status, version FROM pricing_areas WHERE status='published' ORDER BY id")
    .all();
  assert.deepEqual(
    publishedAreas.map((a) => ({ id: a.id, status: a.status, version: a.version })),
    [
      { id: "bangkok-ban-phe-koh-samet", status: "published", version: 2 },
      { id: "bangkok-khao-yai", status: "published", version: 2 },
      { id: "hkt-airport-phuket", status: "published", version: 2 },
    ],
  );

  const totalsOf = (body) => Object.fromEntries(Object.entries(body.prices).map(([k, v]) => [k, v.total]));

  // 1) Khao Yai: Sukhumvit, ICONSIAM, BKK, DMK <-> InterContinental & Kirimaya (both ways)
  const expectedKhaoYai = {
    economy_sedan: 2200,
    comfort_sedan: 2500,
    comfort_suv: 2500,
    premium_minivan: 3500,
    luxury_minivan: 6500,
  };
  for (const origin of ["sukhumvit", "iconsiam", "bkk", "dmk"]) {
    for (const dest of ["interconKhaoYai", "kirimaya", "toscanaValley", "midwinter", "pakChong"]) {
      for (const [a, b] of [
        [origin, dest],
        [dest, origin],
      ]) {
        const res = await quote(a, b);
        assert.equal(res.status, 200, `${a} -> ${b}: ${JSON.stringify(res.body)}`);
        assert.deepEqual(totalsOf(res.body), expectedKhaoYai, `${a} -> ${b}`);
        assert.equal("comfort_bmw" in res.body.prices, false, `${a} -> ${b} must omit comfort_bmw`);
      }
    }
  }

  // Curated SEO route page picks up Bangkok <-> Khao Yai live pricing
  globalThis.__kyBpHktEnv.TRANSFER_ROUTE_PAGES = "1";
  try {
    const kyPage = await resolveTransferRoutePage("bangkok-to-khao-yai-pak-chong").catch(() => null);
    const kySlug = kyPage ?? (await resolveTransferRoutePage("bangkok-to-khao-yai"));
    if (kySlug) {
      assert.equal(kySlug.pricesMinor?.economy_sedan, 220000);
      assert.equal(kySlug.pricesMinor?.luxury_minivan, 650000);
      assert.equal("comfort_bmw" in (kySlug.pricesMinor ?? {}), false);
    }
  } finally {
    delete globalThis.__kyBpHktEnv.TRANSFER_ROUTE_PAGES;
  }

  // 2) Ban Phe Pier & Koh Samet: Sukhumvit, ICONSIAM, BKK, DMK <-> Nuanthip Pier & Sai Kaew Koh Samet (both ways)
  const expectedBanPhe = {
    economy_sedan: 2000,
    comfort_sedan: 2400,
    comfort_suv: 2400,
    premium_minivan: 3400,
    luxury_minivan: 5500,
  };
  for (const origin of ["sukhumvit", "iconsiam", "bkk", "dmk"]) {
    for (const dest of ["nuanthipPier", "saiKaewKohSamet", "paradeeKohSamet", "suanSonBeach"]) {
      for (const [a, b] of [
        [origin, dest],
        [dest, origin],
      ]) {
        const res = await quote(a, b);
        assert.equal(res.status, 200, `${a} -> ${b}: ${JSON.stringify(res.body)}`);
        assert.deepEqual(totalsOf(res.body), expectedBanPhe, `${a} -> ${b}`);
        assert.equal("comfort_bmw" in res.body.prices, false, `${a} -> ${b} must omit comfort_bmw`);
      }
    }
  }

  // 3) Phuket Airport HKT <-> Patong / Kata / Rawai / Phuket Town (both ways) -> STRICTLY 3 vehicles
  const expectedPhuket = {
    economy_sedan: 800,
    comfort_suv: 1000,
    premium_minivan: 1300,
  };
  for (const dest of ["patong", "kata", "rawai", "phuketTown"]) {
    for (const [a, b] of [
      ["hkt", dest],
      [dest, "hkt"],
    ]) {
      const res = await quote(a, b);
      assert.equal(res.status, 200, `${a} -> ${b}: ${JSON.stringify(res.body)}`);
      assert.deepEqual(totalsOf(res.body), expectedPhuket, `${a} -> ${b}`);
      assert.deepEqual(Object.keys(res.body.prices).sort(), [
        "comfort_suv",
        "economy_sedan",
        "premium_minivan",
      ]);
      for (const disabled of ["comfort_sedan", "comfort_bmw", "luxury_minivan"]) {
        assert.equal(disabled in res.body.prices, false, `${disabled} must be omitted on HKT`);
        assert.equal(transferVehicleListed(disabled, res.body.prices), false);
      }
    }
  }

  // 4) Even if an admin re-saves Phuket with active=1 and fixed_price=0 on disabled classes,
  // pricesForArea() MUST still omit all 0-priced vehicles (zero ฿0 leaks!).
  await d1.prepare("UPDATE pricing_rules SET active = 1 WHERE area_id = 'hkt-airport-phuket'").run();
  const directPrices = await pricesForArea("hkt-airport-phuket", 40000);
  assert.deepEqual(Object.keys(directPrices).sort(), [
    "comfort_suv",
    "economy_sedan",
    "premium_minivan",
  ]);
  assert.equal(directPrices.comfort_suv.total, 1000);

  // 5) Negative leak checks fail closed to 422 manual review
  for (const [a, b] of [
    ["pattaya", "interconKhaoYai"],
    ["impactNonthaburi", "interconKhaoYai"],
    ["sukhumvit", "koratCity"],
    ["sukhumvit", "rayongCity"],
    ["pattaya", "nuanthipPier"],
    ["patong", "kata"],
  ]) {
    const res = await quote(a, b);
    assert.equal(res.status, 422, `${a} -> ${b} should require manual quote, got ${JSON.stringify(res.body)}`);
    assert.equal(res.body.manualReview, true);
  }
});
