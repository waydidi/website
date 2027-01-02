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

globalThis.__priority4Env = {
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
      name: "priority4-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0priority4-env";
      },
      load(id) {
        if (id === "\0priority4-env") return "export const env=globalThis.__priority4Env";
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
  delete globalThis.__priority4Env;
});

const { HOURLY_AREAS } = await vite.ssrLoadModule("/lib/hourly-areas-data.ts");
const { BANGKOK_RATTANAKOSIN_POLYGONS, BANGKOK_THONBURI_POLYGONS } = await vite.ssrLoadModule("/lib/bangkok-zones-data.ts");
const {
  PATTAYA_POLYGONS,
  RAYONG_CITY_POLYGONS,
  BAN_PHE_KOH_SAMET_POLYGONS,
  CHIANG_MAI_CITY_POLYGONS,
} = await vite.ssrLoadModule("/lib/regional-zones-data.ts");
const {
  ORIGIN_SCOPES,
  ORIGIN_SCOPE_LABELS,
  ORIGIN_SCOPE_SHORT_LABELS,
  isOriginScope,
  isAirportPoint,
  isChiangMaiArea,
  matchesOriginScope,
} = await vite.ssrLoadModule("/lib/pricing-origin.ts");
const { matchPublishedArea, pricesForArea } = await vite.ssrLoadModule("/lib/pricing.ts");
const { pointInPolygon, validPolygon } = await vite.ssrLoadModule("/lib/geo.ts");
const fareRoute = await vite.ssrLoadModule("/app/api/fare-quote/route.ts");
const { resolveTransferRoutePage } = await vite.ssrLoadModule("/lib/transfer-routes-server.ts");
const { executeCustomerTool } = await vite.ssrLoadModule("/lib/ai/core/tools.ts");

const SHARED_SQL_PATHS = {
  publish: "C:/Users/aunareeya/OpenBot/Shared/waydidi-pricing-publish.sql",
  kyBpHkt: "C:/Users/aunareeya/OpenBot/Shared/waydidi-pricing-update-ky-bp-hkt.sql",
  priority1: "C:/Users/aunareeya/OpenBot/Shared/waydidi-pricing-priority1-publish.sql",
  priority2: "C:/Users/aunareeya/OpenBot/Shared/waydidi-pricing-priority2-publish.sql",
  priority4: "C:/Users/aunareeya/OpenBot/Shared/waydidi-pricing-priority4-publish.sql",
};

const hourlyPolygons = (slug) =>
  HOURLY_AREAS.find((a) => a.slug === slug).polygons.map((ring) =>
    ring.map(([lat, lng]) => ({ lat, lng })),
  );

// Existing live polygons (all rings mapped for Linux CI fallback)
const AYUTTHAYA_POLYGONS = hourlyPolygons("ayutthaya");
const PHUKET_POLYGONS = hourlyPolygons("phuket");
const KANCHANABURI_POLYGONS = hourlyPolygons("kanchanaburi");
const PHANG_NGA_POLYGONS = hourlyPolygons("phang-nga");
const KRABI_POLYGONS = hourlyPolygons("krabi");
const CHIANG_MAI_POLYGONS = hourlyPolygons("chiang-mai");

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

const BAN_CHANG_POLYGONS = [
  [
    { lat: 12.752, lng: 101.035 },
    { lat: 12.752, lng: 101.115 },
    { lat: 12.655, lng: 101.115 },
    { lat: 12.655, lng: 101.035 },
    { lat: 12.752, lng: 101.035 },
  ],
];

const CHONBURI_BANGSAEN_POLYGONS = [
  [
    { lat: 13.455, lng: 100.895 },
    { lat: 13.455, lng: 101.085 },
    { lat: 13.34, lng: 101.09 },
    { lat: 13.215, lng: 101.05 },
    { lat: 13.215, lng: 100.89 },
    { lat: 13.33, lng: 100.89 },
    { lat: 13.455, lng: 100.895 },
  ],
];

// Priority 4 polygons (mirror waydidi-pricing-priority4-publish.sql)
const SAI_YOK_POLYGONS = [
  [
    { lat: 14.62, lng: 98.55 },
    { lat: 14.62, lng: 99.12 },
    { lat: 14.35, lng: 99.2 },
    { lat: 14.06, lng: 99.2 },
    { lat: 14.06, lng: 98.8 },
    { lat: 14.3, lng: 98.55 },
    { lat: 14.62, lng: 98.55 },
  ],
];

const LAEM_CHABANG_POLYGONS = [
  [
    { lat: 13.125, lng: 100.855 },
    { lat: 13.125, lng: 100.922 },
    { lat: 13.058, lng: 100.922 },
    { lat: 13.058, lng: 100.855 },
    { lat: 13.125, lng: 100.855 },
  ],
];

const AO_NANG_POLYGONS = [
  [
    { lat: 8.135, lng: 98.73 },
    { lat: 8.135, lng: 98.875 },
    { lat: 8.0, lng: 98.875 },
    { lat: 8.0, lng: 98.73 },
    { lat: 8.135, lng: 98.73 },
  ],
];

const KRABI_TOWN_POLYGONS = [
  [
    { lat: 8.14, lng: 98.885 },
    { lat: 8.14, lng: 98.955 },
    { lat: 8.035, lng: 98.955 },
    { lat: 8.035, lng: 98.885 },
    { lat: 8.14, lng: 98.885 },
  ],
];

const CHIANG_RAI_POLYGONS = [
  [
    { lat: 20.03, lng: 99.71 },
    { lat: 20.03, lng: 99.96 },
    { lat: 19.79, lng: 99.96 },
    { lat: 19.79, lng: 99.71 },
    { lat: 20.03, lng: 99.71 },
  ],
];

const PAI_POLYGONS = [
  [
    { lat: 19.44, lng: 98.37 },
    { lat: 19.44, lng: 98.52 },
    { lat: 19.27, lng: 98.52 },
    { lat: 19.27, lng: 98.37 },
    { lat: 19.44, lng: 98.37 },
  ],
];

const places = {
  // Bangkok (all sides + airports)
  sukhumvit: { latitude: 13.7262, longitude: 100.5698 },
  iconsiam: { latitude: 13.7267, longitude: 100.5105 },
  bkk: { latitude: 13.69, longitude: 100.7501 },
  dmk: { latitude: 13.9126, longitude: 100.6067 },
  // Kanchanaburi & Sai Yok
  kanchanaburi: { latitude: 14.0228, longitude: 99.5328 },
  riverKwaiBridge: { latitude: 14.0419, longitude: 99.5037 },
  saiYok: { latitude: 14.4408, longitude: 98.852 },
  phutakienPier: { latitude: 14.2736, longitude: 99.0076 },
  hellfirePass: { latitude: 14.355, longitude: 98.953 },
  // Laem Chabang vs Pattaya & Chonburi
  laemChabangPort: { latitude: 13.0833, longitude: 100.8833 },
  laemChabangA1: { latitude: 13.0775, longitude: 100.8878 },
  laemChabangC0: { latitude: 13.0858, longitude: 100.8756 },
  centralPattaya: { latitude: 12.9345, longitude: 100.8891 },
  naklua: { latitude: 12.97, longitude: 100.89 },
  bangSaen: { latitude: 13.2836, longitude: 100.9165 },
  // Phuket, Khao Lak, Krabi & Ao Nang
  hkt: { latitude: 8.1132, longitude: 98.3169 },
  patong: { latitude: 7.8961, longitude: 98.2966 },
  khaoLak: { latitude: 8.6441, longitude: 98.252 },
  bangNiang: { latitude: 8.665, longitude: 98.248 },
  kbv: { latitude: 8.0993, longitude: 98.9862 },
  kbvTerminal: { latitude: 8.1005, longitude: 98.9875 },
  aoNangBeach: { latitude: 8.0322, longitude: 98.8235 },
  aoNang: { latitude: 8.0343, longitude: 98.8236 },
  klongMuang: { latitude: 8.055, longitude: 98.758 },
  tubKaek: { latitude: 8.089, longitude: 98.748 },
  krabiTown: { latitude: 8.0863, longitude: 98.9063 },
  klongJiladPier: { latitude: 8.0492, longitude: 98.9087 },
  // Chiang Mai, Chiang Rai & Pai
  cnx: { latitude: 18.7668, longitude: 98.9626 },
  cnxTerminal: { latitude: 18.768, longitude: 98.9635 },
  chiangMaiOldCity: { latitude: 18.7883, longitude: 98.9853 },
  nimman: { latitude: 18.7985, longitude: 98.9675 },
  pingRiver: { latitude: 18.785, longitude: 99.0 },
  chiangRaiCity: { latitude: 19.9105, longitude: 99.8406 },
  whiteTemple: { latitude: 19.8241, longitude: 99.7632 },
  ceiAirport: { latitude: 19.9523, longitude: 99.8829 },
  paiTown: { latitude: 19.3582, longitude: 98.4404 },
  paiCanyon: { latitude: 19.3059, longitude: 98.4529 },
  // Regression & negative check points
  huaHin: { latitude: 12.5684, longitude: 99.9577 },
  rayongCity: { latitude: 12.6814, longitude: 101.2816 },
  utp: { latitude: 12.6799, longitude: 101.005 },
};

globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.startsWith("https://places.googleapis.com/v1/places/")) {
    const id = u.split("/").at(-1).split("?")[0];
    return Response.json({ id, formattedAddress: id, location: places[id] });
  }
  if (u.startsWith("https://routes.googleapis.com/")) {
    return Response.json({
      routes: [{ distanceMeters: 120000, duration: "7200s", polyline: { encodedPolyline: "p4" } }],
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
        "cf-connecting-ip": `p4-corridor-${seq++}`,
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

async function seedLive24AndPriority4Twice() {
  const forceInlineFallback = process.env.PRIORITY4_TEST_INLINE_FALLBACK === "1";
  const hasRealSharedSql =
    !forceInlineFallback &&
    existsSync(SHARED_SQL_PATHS.publish) &&
    existsSync(SHARED_SQL_PATHS.kyBpHkt) &&
    existsSync(SHARED_SQL_PATHS.priority1) &&
    existsSync(SHARED_SQL_PATHS.priority2) &&
    existsSync(SHARED_SQL_PATHS.priority4);

  if (hasRealSharedSql) {
    await execSqlFile(SHARED_SQL_PATHS.publish);
    await execSqlFile(SHARED_SQL_PATHS.kyBpHkt);
    await execSqlFile(SHARED_SQL_PATHS.priority1);
    await execSqlFile(SHARED_SQL_PATHS.priority2);
    // Execute Priority 4 SQL TWICE to prove full idempotency
    await execSqlFile(SHARED_SQL_PATHS.priority4);
    await execSqlFile(SHARED_SQL_PATHS.priority4);
    return { usedRealSharedSql: true };
  }

  // Linux CI inline fallback (all 24 existing live areas + 10 Priority 4 areas twice)
  const live24 = [
    { id: "bkk-dmk-bangkok-rattanakosin", name: "Bangkok East", code: "BKK_DMK_BKK_EAST", color: "#FF8A05", priority: 80, originCode: "BKK_DMK_BIDIR", polygons: BANGKOK_RATTANAKOSIN_POLYGONS, prices: { economy_sedan: 700, comfort_sedan: 800, comfort_bmw: 1300, comfort_suv: 900, premium_minivan: 1300, luxury_minivan: 2600 } },
    { id: "bkk-dmk-bangkok-thonburi", name: "Bangkok West", code: "BKK_DMK_BKK_WEST", color: "#E97D00", priority: 85, originCode: "BKK_DMK_BIDIR", polygons: BANGKOK_THONBURI_POLYGONS, prices: { economy_sedan: 800, comfort_sedan: 900, comfort_bmw: 1400, comfort_suv: 1000, premium_minivan: 1400, luxury_minivan: 2700 } },
    { id: "bangkok-east-pattaya", name: "Pattaya East", code: "BKK_EAST_PATTAYA", color: "#0EA5E9", priority: 75, originCode: "BKK_RATTANAKOSIN_BIDIR", polygons: PATTAYA_POLYGONS, prices: { economy_sedan: 1400, comfort_sedan: 1600, comfort_suv: 1700, premium_minivan: 2400, luxury_minivan: 4500 } },
    { id: "bangkok-west-pattaya", name: "Pattaya West", code: "BKK_WEST_PATTAYA", color: "#0284C7", priority: 76, originCode: "BKK_THONBURI_BIDIR", polygons: PATTAYA_POLYGONS, prices: { economy_sedan: 1500, comfort_sedan: 1700, comfort_suv: 1800, premium_minivan: 2500, luxury_minivan: 4600 } },
    { id: "bangkok-east-ayutthaya", name: "Ayutthaya East", code: "BKK_EAST_AYUTTHAYA", color: "#8B5CF6", priority: 75, originCode: "BKK_RATTANAKOSIN_BIDIR", polygons: AYUTTHAYA_POLYGONS, prices: { economy_sedan: 1400, comfort_sedan: 1600, comfort_suv: 1700, premium_minivan: 2400, luxury_minivan: 4500 } },
    { id: "bangkok-west-ayutthaya", name: "Ayutthaya West", code: "BKK_WEST_AYUTTHAYA", color: "#7C3AED", priority: 76, originCode: "BKK_THONBURI_BIDIR", polygons: AYUTTHAYA_POLYGONS, prices: { economy_sedan: 1500, comfort_sedan: 1700, comfort_suv: 1800, premium_minivan: 2500, luxury_minivan: 4600 } },
    { id: "hkt-airport-phuket", name: "Phuket", code: "HKT_PHUKET", color: "#14B8A6", priority: 80, originCode: "HKT_BIDIR", polygons: PHUKET_POLYGONS, prices: { economy_sedan: 800, comfort_sedan: 900, comfort_suv: 1000, premium_minivan: 1300, luxury_minivan: 2800 } },
    { id: "bangkok-khao-yai", name: "Khao Yai", code: "BKK_ALL_KHAO_YAI", color: "#16A34A", priority: 75, originCode: "BKK_ALL_BIDIR", polygons: KHAO_YAI_POLYGONS, prices: { economy_sedan: 2200, comfort_sedan: 2500, comfort_suv: 2500, premium_minivan: 3500, luxury_minivan: 6500 } },
    { id: "bangkok-ban-phe-koh-samet", name: "Ban Phe & Koh Samet", code: "BKK_ALL_BAN_PHE", color: "#0E7490", priority: 75, originCode: "BKK_ALL_BIDIR", polygons: BAN_PHE_KOH_SAMET_POLYGONS, prices: { economy_sedan: 2000, comfort_sedan: 2400, comfort_suv: 2400, premium_minivan: 3400, luxury_minivan: 5500 } },
    { id: "bangkok-hua-hin", name: "Hua Hin", code: "BKK_ALL_HUA_HIN", color: "#2563EB", priority: 75, originCode: "BKK_ALL_BIDIR", polygons: HUA_HIN_POLYGONS, prices: { economy_sedan: 2000, comfort_sedan: 2300, comfort_suv: 2400, premium_minivan: 3000, luxury_minivan: 5500 } },
    { id: "bangkok-trat-koh-chang-kood", name: "Trat & Islands", code: "BKK_ALL_TRAT_ISLANDS", color: "#0D9488", priority: 75, originCode: "BKK_ALL_BIDIR", polygons: TRAT_ISLANDS_POLYGONS, prices: { economy_sedan: 3800, comfort_sedan: 4000, comfort_suv: 4000, premium_minivan: 4500, luxury_minivan: 8500 } },
    { id: "bangkok-rayong-banchang-utp", name: "Rayong, Ban Chang & UTP", code: "BKK_ALL_RAYONG_UTP", color: "#EA580C", priority: 74, originCode: "BKK_ALL_BIDIR", polygons: RAYONG_BANCHANG_UTP_POLYGONS, prices: { economy_sedan: 1900, comfort_sedan: 2200, comfort_suv: 2200, premium_minivan: 2800, luxury_minivan: 5200 } },
    { id: "utp-airport-pattaya", name: "Pattaya (UTP)", code: "UTP_PATTAYA", color: "#0284C7", priority: 80, originCode: "UTP_BIDIR", polygons: PATTAYA_POLYGONS, prices: { economy_sedan: 800, comfort_sedan: 1000, comfort_suv: 1000, premium_minivan: 1400, luxury_minivan: 3000 } },
    { id: "utp-airport-rayong", name: "Rayong (UTP)", code: "UTP_RAYONG", color: "#D97706", priority: 80, originCode: "UTP_BIDIR", polygons: RAYONG_CITY_POLYGONS, prices: { economy_sedan: 800, comfort_sedan: 1000, comfort_suv: 1000, premium_minivan: 1400, luxury_minivan: 3000 } },
    { id: "utp-airport-ban-phe-koh-samet", name: "Ban Phe (UTP)", code: "UTP_BAN_PHE", color: "#0E7490", priority: 80, originCode: "UTP_BIDIR", polygons: BAN_PHE_KOH_SAMET_POLYGONS, prices: { economy_sedan: 1200, comfort_sedan: 1400, comfort_suv: 1500, premium_minivan: 2000, luxury_minivan: 3500 } },
    { id: "pattaya-ban-chang", name: "Ban Chang (Pattaya)", code: "PATTAYA_BAN_CHANG", color: "#F97316", priority: 78, originCode: "PATTAYA_BIDIR", polygons: BAN_CHANG_POLYGONS, prices: { economy_sedan: 900, comfort_sedan: 1100, comfort_suv: 1100, premium_minivan: 1500, luxury_minivan: 3200 } },
    { id: "pattaya-rayong", name: "Rayong (Pattaya)", code: "PATTAYA_RAYONG", color: "#EA580C", priority: 78, originCode: "PATTAYA_BIDIR", polygons: RAYONG_CITY_POLYGONS, prices: { economy_sedan: 1100, comfort_sedan: 1300, comfort_suv: 1400, premium_minivan: 1800, luxury_minivan: 3600 } },
    { id: "pattaya-ban-phe-koh-samet", name: "Ban Phe (Pattaya)", code: "PATTAYA_BAN_PHE", color: "#0E7490", priority: 78, originCode: "PATTAYA_BIDIR", polygons: BAN_PHE_KOH_SAMET_POLYGONS, prices: { economy_sedan: 1100, comfort_sedan: 1300, comfort_suv: 1400, premium_minivan: 1800, luxury_minivan: 3600 } },
    { id: "pattaya-hua-hin", name: "Hua Hin (Pattaya)", code: "PATTAYA_HUA_HIN", color: "#2563EB", priority: 78, originCode: "PATTAYA_BIDIR", polygons: HUA_HIN_POLYGONS, prices: { economy_sedan: 3300, comfort_sedan: 3600, comfort_suv: 3800, premium_minivan: 4500, luxury_minivan: 7800 } },
    { id: "pattaya-trat-koh-chang-kood", name: "Trat (Pattaya)", code: "PATTAYA_TRAT_ISLANDS", color: "#0D9488", priority: 78, originCode: "PATTAYA_BIDIR", polygons: TRAT_ISLANDS_POLYGONS, prices: { economy_sedan: 3400, comfort_sedan: 3700, comfort_suv: 3800, premium_minivan: 4500, luxury_minivan: 7800 } },
    { id: "rayong-chonburi-bangsaen", name: "Chonburi (Rayong)", code: "RAYONG_CHONBURI", color: "#7C3AED", priority: 77, originCode: "RAYONG_BIDIR", polygons: CHONBURI_BANGSAEN_POLYGONS, prices: { economy_sedan: 1200, comfort_sedan: 1400, comfort_suv: 1500, premium_minivan: 1900, luxury_minivan: 3800 } },
    { id: "rayong-hua-hin", name: "Hua Hin (Rayong)", code: "RAYONG_HUA_HIN", color: "#1D4ED8", priority: 77, originCode: "RAYONG_BIDIR", polygons: HUA_HIN_POLYGONS, prices: { economy_sedan: 3500, comfort_sedan: 3800, comfort_suv: 4000, premium_minivan: 4800, luxury_minivan: 8500 } },
    { id: "rayong-trat-koh-chang-kood", name: "Trat (Rayong)", code: "RAYONG_TRAT_ISLANDS", color: "#0F766E", priority: 77, originCode: "RAYONG_BIDIR", polygons: TRAT_ISLANDS_POLYGONS, prices: { economy_sedan: 3000, comfort_sedan: 3300, comfort_suv: 3400, premium_minivan: 3900, luxury_minivan: 7000 } },
    { id: "ban-phe-trat-koh-chang-kood", name: "Trat (Ban Phe)", code: "BAN_PHE_TRAT_ISLANDS", color: "#0891B2", priority: 77, originCode: "BAN_PHE_BIDIR", polygons: TRAT_ISLANDS_POLYGONS, prices: { economy_sedan: 3000, comfort_sedan: 3300, comfort_suv: 3400, premium_minivan: 3900, luxury_minivan: 7000 } },
  ];
  for (const area of live24) await upsertAreaInline(area);

  const p4Areas = [
    { id: "bangkok-kanchanaburi", name: "Kanchanaburi & River Kwai (Bangkok & Airports)", code: "BKK_ALL_KANCHANABURI", color: "#15803D", priority: 72, originCode: "BKK_ALL_BIDIR", polygons: KANCHANABURI_POLYGONS, prices: { economy_sedan: 2100, comfort_sedan: 2400, comfort_suv: 2500, premium_minivan: 3100, luxury_minivan: 5800 } },
    { id: "bangkok-sai-yok", name: "Sai Yok & Western Kanchanaburi (Bangkok & Airports)", code: "BKK_ALL_SAI_YOK", color: "#166534", priority: 82, originCode: "BKK_ALL_BIDIR", polygons: SAI_YOK_POLYGONS, prices: { economy_sedan: 2800, comfort_sedan: 3100, comfort_suv: 3300, premium_minivan: 3900, luxury_minivan: 6800 } },
    { id: "bangkok-laem-chabang", name: "Laem Chabang Cruise Port (Bangkok & Airports)", code: "BKK_ALL_LAEM_CHABANG", color: "#0369A1", priority: 88, originCode: "BKK_ALL_BIDIR", polygons: LAEM_CHABANG_POLYGONS, prices: { economy_sedan: 2000, comfort_sedan: 2300, comfort_suv: 2400, premium_minivan: 2900, luxury_minivan: 5200 } },
    { id: "hkt-airport-khao-lak", name: "Khao Lak & Phang-Nga (Phuket Airport HKT)", code: "HKT_KHAO_LAK", color: "#0D9488", priority: 84, originCode: "HKT_BIDIR", polygons: PHANG_NGA_POLYGONS, prices: { economy_sedan: 2000, comfort_sedan: 2200, comfort_suv: 2300, premium_minivan: 2700, luxury_minivan: 5500 } },
    { id: "hkt-airport-krabi-ao-nang", name: "Krabi & Ao Nang (Phuket Airport HKT)", code: "HKT_KRABI_AO_NANG", color: "#0F766E", priority: 80, originCode: "HKT_BIDIR", polygons: KRABI_POLYGONS, prices: { economy_sedan: 2600, comfort_sedan: 2900, comfort_suv: 3100, premium_minivan: 3600, luxury_minivan: 6800 } },
    { id: "kbv-airport-ao-nang", name: "Ao Nang, Klong Muang & Tub Kaek (Krabi Airport KBV)", code: "KBV_AO_NANG", color: "#0891B2", priority: 82, originCode: "KBV_BIDIR", polygons: AO_NANG_POLYGONS, prices: { economy_sedan: 700, comfort_sedan: 850, comfort_suv: 950, premium_minivan: 1100, luxury_minivan: 2800 } },
    { id: "kbv-airport-krabi-town", name: "Krabi Town & Klong Jilad Pier (Krabi Airport KBV)", code: "KBV_KRABI_TOWN", color: "#0284C7", priority: 88, originCode: "KBV_BIDIR", polygons: KRABI_TOWN_POLYGONS, prices: { economy_sedan: 600, comfort_sedan: 750, comfort_suv: 850, premium_minivan: 1000, luxury_minivan: 2600 } },
    { id: "cnx-airport-chiang-mai", name: "Chiang Mai City (Chiang Mai Airport CNX)", code: "CNX_CHIANG_MAI", color: "#7C3AED", priority: 85, originCode: "CNX_BIDIR", polygons: CHIANG_MAI_POLYGONS, prices: { economy_sedan: 550, comfort_sedan: 700, comfort_suv: 800, premium_minivan: 1000, luxury_minivan: 2400 } },
    { id: "chiang-mai-chiang-rai", name: "Chiang Rai & White Temple (Chiang Mai City & CNX)", code: "CHIANG_MAI_CHIANG_RAI", color: "#6D28D9", priority: 78, originCode: "CHIANG_MAI_BIDIR", polygons: CHIANG_RAI_POLYGONS, prices: { economy_sedan: 2800, comfort_sedan: 3200, comfort_suv: 3400, premium_minivan: 4000, luxury_minivan: 7500 } },
    { id: "chiang-mai-pai", name: "Pai Town & Valley (Chiang Mai City & CNX)", code: "CHIANG_MAI_PAI", color: "#9333EA", priority: 78, originCode: "CHIANG_MAI_BIDIR", polygons: PAI_POLYGONS, prices: { economy_sedan: 2900, comfort_sedan: 3300, comfort_suv: 3500, premium_minivan: 4100, luxury_minivan: 7500 } },
  ];
  for (const area of p4Areas) await upsertAreaInline(area);
  for (const area of p4Areas) await upsertAreaInline(area);
  return { usedRealSharedSql: false };
}

function totalsOf(body) {
  return Object.fromEntries(Object.entries(body.prices).map(([k, v]) => [k, v.total]));
}

test("KBV, CNX, and CHIANG_MAI_BIDIR origin scopes and Priority 4 polygons enforce strict fail-closed and disjoint boundaries", () => {
  for (const scope of ["KBV_BIDIR", "KBV", "CNX_BIDIR", "CNX", "CHIANG_MAI_BIDIR"]) {
    assert.ok(ORIGIN_SCOPES.includes(scope), `${scope} missing from ORIGIN_SCOPES`);
    assert.equal(isOriginScope(scope), true);
    assert.ok(ORIGIN_SCOPE_LABELS[scope].length > 5);
    assert.ok(ORIGIN_SCOPE_SHORT_LABELS[scope].length > 3);
  }

  for (const group of [
    CHIANG_MAI_CITY_POLYGONS,
    SAI_YOK_POLYGONS,
    LAEM_CHABANG_POLYGONS,
    AO_NANG_POLYGONS,
    KRABI_TOWN_POLYGONS,
    CHIANG_RAI_POLYGONS,
    PAI_POLYGONS,
  ]) {
    assert.ok(group.length > 0);
    for (const poly of group) assert.equal(validPolygon(poly), true);
  }

  const pt = (p) => ({ lat: p.latitude, lng: p.longitude });

  // Airport zone membership (2.5 km)
  assert.equal(isAirportPoint(pt(places.kbv), "KBV"), true);
  assert.equal(isAirportPoint(pt(places.kbvTerminal), "KBV"), true);
  assert.equal(isAirportPoint(pt(places.krabiTown), "KBV"), false);
  assert.equal(isAirportPoint(pt(places.aoNangBeach), "KBV"), false);

  assert.equal(isAirportPoint(pt(places.cnx), "CNX"), true);
  assert.equal(isAirportPoint(pt(places.cnxTerminal), "CNX"), true);
  assert.equal(isAirportPoint(pt(places.chiangMaiOldCity), "CNX"), false);
  assert.equal(isAirportPoint(pt(places.nimman), "CNX"), false);

  // Chiang Mai City + CNX matcher
  assert.equal(isChiangMaiArea(pt(places.cnx)), true);
  assert.equal(isChiangMaiArea(pt(places.chiangMaiOldCity)), true);
  assert.equal(isChiangMaiArea(pt(places.nimman)), true);
  assert.equal(isChiangMaiArea(pt(places.pingRiver)), true);
  assert.equal(isChiangMaiArea(pt(places.chiangRaiCity)), false);
  assert.equal(isChiangMaiArea(pt(places.paiTown)), false);

  // CRITICAL FAIL-CLOSED INVARIANTS: same-airport & intra-city must ALWAYS return false
  assert.equal(
    matchesOriginScope("CNX_BIDIR", pt(places.cnx), CHIANG_MAI_CITY_POLYGONS, pt(places.cnx)),
    false,
    "CNX -> CNX must fail closed even though CNX lies inside Mueang Chiang Mai",
  );
  assert.equal(
    matchesOriginScope("CNX_BIDIR", pt(places.cnxTerminal), CHIANG_MAI_CITY_POLYGONS, pt(places.cnx)),
    false,
    "CNX -> CNX terminal must fail closed",
  );
  assert.equal(
    matchesOriginScope("CNX", pt(places.cnx), CHIANG_MAI_CITY_POLYGONS, pt(places.cnx)),
    false,
  );
  assert.equal(
    matchesOriginScope("KBV_BIDIR", pt(places.kbv), [[{ lat: 8.15, lng: 98.9 }, { lat: 8.15, lng: 99.05 }, { lat: 8.05, lng: 99.05 }, { lat: 8.05, lng: 98.9 }, { lat: 8.15, lng: 98.9 }]], pt(places.kbv)),
    false,
    "KBV -> KBV must fail closed even if polygon covers KBV",
  );
  assert.equal(
    matchesOriginScope("CHIANG_MAI_BIDIR", pt(places.nimman), CHIANG_MAI_CITY_POLYGONS, pt(places.chiangMaiOldCity)),
    false,
    "Chiang Mai City -> Chiang Mai City must fail closed",
  );

  // Valid bidirectional and one-way airport/regional matching
  assert.equal(matchesOriginScope("CNX_BIDIR", pt(places.chiangMaiOldCity), CHIANG_MAI_CITY_POLYGONS, pt(places.cnx)), true);
  assert.equal(matchesOriginScope("CNX_BIDIR", pt(places.cnx), CHIANG_MAI_CITY_POLYGONS, pt(places.nimman)), true);
  assert.equal(matchesOriginScope("CNX", pt(places.chiangMaiOldCity), CHIANG_MAI_CITY_POLYGONS, pt(places.cnx)), true);
  assert.equal(matchesOriginScope("CNX", pt(places.cnx), CHIANG_MAI_CITY_POLYGONS, pt(places.chiangMaiOldCity)), false);

  assert.equal(matchesOriginScope("KBV_BIDIR", pt(places.aoNangBeach), AO_NANG_POLYGONS, pt(places.kbv)), true);
  assert.equal(matchesOriginScope("KBV_BIDIR", pt(places.kbv), KRABI_TOWN_POLYGONS, pt(places.krabiTown)), true);
  assert.equal(matchesOriginScope("KBV", pt(places.aoNangBeach), AO_NANG_POLYGONS, pt(places.kbv)), true);
  assert.equal(matchesOriginScope("KBV", pt(places.kbv), AO_NANG_POLYGONS, pt(places.aoNangBeach)), false);

  assert.equal(matchesOriginScope("CHIANG_MAI_BIDIR", pt(places.chiangRaiCity), CHIANG_RAI_POLYGONS, pt(places.chiangMaiOldCity)), true);
  assert.equal(matchesOriginScope("CHIANG_MAI_BIDIR", pt(places.cnx), CHIANG_RAI_POLYGONS, pt(places.whiteTemple)), true);
  assert.equal(matchesOriginScope("CHIANG_MAI_BIDIR", pt(places.paiTown), PAI_POLYGONS, pt(places.nimman)), true);
  assert.equal(matchesOriginScope("CHIANG_MAI_BIDIR", pt(places.cnx), PAI_POLYGONS, pt(places.paiCanyon)), true);

  // Missing origin / unknown scope fails closed
  for (const scope of ["KBV_BIDIR", "KBV", "CNX_BIDIR", "CNX", "CHIANG_MAI_BIDIR", "UNKNOWN_SCOPE"]) {
    assert.equal(matchesOriginScope(scope, pt(places.aoNangBeach), AO_NANG_POLYGONS, null), false);
    assert.equal(matchesOriginScope(scope, pt(places.aoNangBeach), AO_NANG_POLYGONS, undefined), false);
  }

  // Polygon boundary isolation checks
  // 1) Laem Chabang does NOT steal Central Pattaya or Naklua
  assert.equal(pointInPolygon(pt(places.laemChabangPort), LAEM_CHABANG_POLYGONS[0]), true);
  assert.equal(pointInPolygon(pt(places.laemChabangA1), LAEM_CHABANG_POLYGONS[0]), true);
  assert.equal(pointInPolygon(pt(places.laemChabangC0), LAEM_CHABANG_POLYGONS[0]), true);
  assert.equal(pointInPolygon(pt(places.centralPattaya), LAEM_CHABANG_POLYGONS[0]), false, "Laem Chabang must not contain Central Pattaya");
  assert.equal(pointInPolygon(pt(places.naklua), LAEM_CHABANG_POLYGONS[0]), false, "Laem Chabang must not contain Naklua");
  assert.equal(pointInPolygon(pt(places.bangSaen), LAEM_CHABANG_POLYGONS[0]), false, "Laem Chabang must not contain Bang Saen");

  // 2) Sai Yok does NOT steal Kanchanaburi River Kwai Bridge or town
  assert.equal(pointInPolygon(pt(places.saiYok), SAI_YOK_POLYGONS[0]), true);
  assert.equal(pointInPolygon(pt(places.phutakienPier), SAI_YOK_POLYGONS[0]), true);
  assert.equal(pointInPolygon(pt(places.hellfirePass), SAI_YOK_POLYGONS[0]), true);
  assert.equal(pointInPolygon(pt(places.riverKwaiBridge), SAI_YOK_POLYGONS[0]), false, "Sai Yok must not contain River Kwai Bridge");
  assert.equal(pointInPolygon(pt(places.kanchanaburi), SAI_YOK_POLYGONS[0]), false, "Sai Yok must not contain Kanchanaburi town");

  // 3) Krabi Town and Ao Nang are strictly disjoint and exclude KBV
  assert.equal(pointInPolygon(pt(places.aoNangBeach), AO_NANG_POLYGONS[0]), true);
  assert.equal(pointInPolygon(pt(places.klongMuang), AO_NANG_POLYGONS[0]), true);
  assert.equal(pointInPolygon(pt(places.tubKaek), AO_NANG_POLYGONS[0]), true);
  assert.equal(pointInPolygon(pt(places.krabiTown), AO_NANG_POLYGONS[0]), false, "Ao Nang must not contain Krabi Town");
  assert.equal(pointInPolygon(pt(places.klongJiladPier), AO_NANG_POLYGONS[0]), false);
  assert.equal(pointInPolygon(pt(places.kbv), AO_NANG_POLYGONS[0]), false);

  assert.equal(pointInPolygon(pt(places.krabiTown), KRABI_TOWN_POLYGONS[0]), true);
  assert.equal(pointInPolygon(pt(places.klongJiladPier), KRABI_TOWN_POLYGONS[0]), true);
  assert.equal(pointInPolygon(pt(places.aoNangBeach), KRABI_TOWN_POLYGONS[0]), false, "Krabi Town must not contain Ao Nang Beach");
  assert.equal(pointInPolygon(pt(places.klongMuang), KRABI_TOWN_POLYGONS[0]), false);
  assert.equal(pointInPolygon(pt(places.kbv), KRABI_TOWN_POLYGONS[0]), false);
});

test("Priority 4 idempotent D1 SQL publishes 10 corridor areas alongside 24 live areas, quotes exact bidirectional fares, prevents regressions, and fails closed", async () => {
  const { usedRealSharedSql } = await seedLive24AndPriority4Twice();
  if (process.env.PRIORITY4_TEST_INLINE_FALLBACK === "1") {
    assert.equal(usedRealSharedSql, false, "PRIORITY4_TEST_INLINE_FALLBACK=1 must exercise inline fallback path");
  }

  // Verify 34 published areas total (24 existing + 10 Priority 4) and version = 2 on all 10 new areas
  const { results: publishedAreas } = await d1
    .prepare("SELECT id, version, priority, status FROM pricing_areas WHERE status = 'published' ORDER BY id")
    .all();
  assert.equal(publishedAreas.length, 34, `Expected 34 published areas, got ${publishedAreas.length}`);

  const p4Ids = [
    "bangkok-kanchanaburi",
    "bangkok-sai-yok",
    "bangkok-laem-chabang",
    "hkt-airport-khao-lak",
    "hkt-airport-krabi-ao-nang",
    "kbv-airport-ao-nang",
    "kbv-airport-krabi-town",
    "cnx-airport-chiang-mai",
    "chiang-mai-chiang-rai",
    "chiang-mai-pai",
  ];
  const p4Rows = publishedAreas.filter((r) => p4Ids.includes(r.id));
  assert.equal(p4Rows.length, 10);
  for (const row of p4Rows) {
    assert.equal(row.version, 2, `${row.id} should be version 2 after double idempotent run`);
    const { results: rules } = await d1
      .prepare("SELECT vehicle_id, fixed_price, active FROM pricing_rules WHERE area_id = ? ORDER BY vehicle_id")
      .bind(row.id)
      .all();
    assert.equal(rules.length, 6, `${row.id} should have 6 rules (5 active + bmw inactive)`);
    const bmw = rules.find((r) => r.vehicle_id === "comfort_bmw");
    assert.equal(bmw?.active, 0, `${row.id} comfort_bmw must be inactive`);
    assert.equal(bmw?.fixed_price, 0, `${row.id} comfort_bmw price must be 0`);
  }

  // Verify ALL 10 Priority 4 areas bidirectionally with exact owner-approved THB fares and no BMW
  const corridorMatrix = [
    {
      areaId: "bangkok-kanchanaburi",
      origins: ["bkk", "dmk", "sukhumvit", "iconsiam"],
      dests: ["kanchanaburi", "riverKwaiBridge"],
      expected: { economy_sedan: 2100, comfort_sedan: 2400, comfort_suv: 2500, premium_minivan: 3100, luxury_minivan: 5800 },
    },
    {
      areaId: "bangkok-sai-yok",
      origins: ["bkk", "dmk", "sukhumvit", "iconsiam"],
      dests: ["saiYok", "phutakienPier", "hellfirePass"],
      expected: { economy_sedan: 2800, comfort_sedan: 3100, comfort_suv: 3300, premium_minivan: 3900, luxury_minivan: 6800 },
    },
    {
      areaId: "bangkok-laem-chabang",
      origins: ["bkk", "dmk", "sukhumvit", "iconsiam"],
      dests: ["laemChabangPort", "laemChabangA1", "laemChabangC0"],
      expected: { economy_sedan: 2000, comfort_sedan: 2300, comfort_suv: 2400, premium_minivan: 2900, luxury_minivan: 5200 },
    },
    {
      areaId: "hkt-airport-khao-lak",
      origins: ["hkt"],
      dests: ["khaoLak", "bangNiang"],
      expected: { economy_sedan: 2000, comfort_sedan: 2200, comfort_suv: 2300, premium_minivan: 2700 },
    },
    {
      areaId: "hkt-airport-krabi-ao-nang",
      origins: ["hkt"],
      dests: ["aoNangBeach", "krabiTown", "klongMuang"],
      expected: { economy_sedan: 2600, comfort_sedan: 2900, comfort_suv: 3100, premium_minivan: 3600 },
    },
    {
      areaId: "kbv-airport-ao-nang",
      origins: ["kbv"],
      dests: ["aoNangBeach", "aoNang", "klongMuang", "tubKaek"],
      expected: { economy_sedan: 700, comfort_sedan: 850, comfort_suv: 950, premium_minivan: 1100 },
    },
    {
      areaId: "kbv-airport-krabi-town",
      origins: ["kbv"],
      dests: ["krabiTown", "klongJiladPier"],
      expected: { economy_sedan: 600, comfort_sedan: 750, comfort_suv: 850, premium_minivan: 1000 },
    },
    {
      areaId: "cnx-airport-chiang-mai",
      origins: ["cnx"],
      dests: ["chiangMaiOldCity", "nimman", "pingRiver"],
      expected: { economy_sedan: 550, comfort_sedan: 700, comfort_suv: 800, premium_minivan: 1000, luxury_minivan: 2400 },
    },
    {
      areaId: "chiang-mai-chiang-rai",
      origins: ["cnx", "chiangMaiOldCity", "nimman"],
      dests: ["chiangRaiCity", "whiteTemple", "ceiAirport"],
      expected: { economy_sedan: 2800, comfort_sedan: 3200, comfort_suv: 3400, premium_minivan: 4000, luxury_minivan: 7500 },
    },
    {
      areaId: "chiang-mai-pai",
      origins: ["cnx", "chiangMaiOldCity", "nimman"],
      dests: ["paiTown", "paiCanyon"],
      expected: { economy_sedan: 2900, comfort_sedan: 3300, comfort_suv: 3500, premium_minivan: 4100, luxury_minivan: 7500 },
    },
  ];

  for (const corridor of corridorMatrix) {
    const o0 = places[corridor.origins[0]];
    const d0 = places[corridor.dests[0]];
    const mFwd = await matchPublishedArea({ lat: d0.latitude, lng: d0.longitude }, { lat: o0.latitude, lng: o0.longitude });
    const mRev = await matchPublishedArea({ lat: o0.latitude, lng: o0.longitude }, { lat: d0.latitude, lng: d0.longitude });
    assert.equal(mFwd?.id, corridor.areaId, `matchPublishedArea forward ${corridor.areaId}`);
    assert.equal(mRev?.id, corridor.areaId, `matchPublishedArea reverse ${corridor.areaId}`);

    const direct = await pricesForArea(corridor.areaId, 120000);
    assert.equal("comfort_bmw" in direct, false, `${corridor.areaId} pricesForArea must omit BMW`);
    const expectedCount = Object.keys(corridor.expected).length;
    assert.equal(Object.keys(direct).length, expectedCount, `${corridor.areaId} must have ${expectedCount} active vehicles`);

    for (const origin of corridor.origins) {
      for (const dest of corridor.dests) {
        for (const [a, b] of [[origin, dest], [dest, origin]]) {
          const res = await quote(a, b);
          assert.equal(res.status, 200, `${a} -> ${b}: ${JSON.stringify(res.body)}`);
          assert.deepEqual(totalsOf(res.body), corridor.expected, `${a} -> ${b}`);
          assert.equal("comfort_bmw" in res.body.prices, false, `${a} -> ${b} must omit comfort_bmw`);
        }
      }
    }
  }

  // Zero-regression guards: Laem Chabang must NOT steal Central Pattaya or Naklua; existing live areas unchanged
  const regressionChecks = [
    ["bkk", "centralPattaya", 1400, "bangkok-east-pattaya"],
    ["sukhumvit", "centralPattaya", 1400, "bangkok-east-pattaya"],
    ["bkk", "naklua", 1400, "bangkok-east-pattaya"],
    ["iconsiam", "centralPattaya", 1500, "bangkok-west-pattaya"],
    ["hkt", "patong", 800, "hkt-airport-phuket"],
    ["bkk", "sukhumvit", 700, "bkk-dmk-bangkok-rattanakosin"],
    ["utp", "centralPattaya", 800, "utp-airport-pattaya"],
    ["centralPattaya", "rayongCity", 1100, "pattaya-rayong"],
  ];
  for (const [a, b, expectedEco, expectedAreaId] of regressionChecks) {
    const m = await matchPublishedArea(
      { lat: places[b].latitude, lng: places[b].longitude },
      { lat: places[a].latitude, lng: places[a].longitude },
    );
    assert.equal(m?.id, expectedAreaId, `Regression areaId ${a} -> ${b}`);
    const res = await quote(a, b);
    assert.equal(res.status, 200, `Regression quote ${a} -> ${b}`);
    assert.equal(res.body.prices.economy_sedan.total, expectedEco, `Regression eco ${a} -> ${b}`);
  }

  // Fail-closed negative cases (must return 422 manualReview)
  for (const [a, b] of [
    ["kbv", "kbv"],
    ["kbv", "kbvTerminal"],
    ["cnx", "cnx"],
    ["cnx", "cnxTerminal"],
    ["chiangMaiOldCity", "nimman"],
    ["nimman", "pingRiver"],
    ["khaoLak", "paiTown"],
    ["laemChabangPort", "huaHin"],
    ["patong", "chiangMaiOldCity"],
    ["aoNangBeach", "krabiTown"],
    ["chiangRaiCity", "paiTown"],
    ["riverKwaiBridge", "saiYok"],
  ]) {
    const res = await quote(a, b);
    assert.equal(res.status, 422, `${a} -> ${b} must fail closed, got ${JSON.stringify(res.body)}`);
    assert.equal(res.body.manualReview, true);
  }

  // Curated SEO transfer route pages pick up live Priority 4 fares in both directions
  globalThis.__priority4Env.TRANSFER_ROUTE_PAGES = "1";
  try {
    const routeChecks = [
      ["bangkok-to-kanchanaburi", 210000, 580000],
      ["kanchanaburi-to-bangkok", 210000, 580000],
      ["bkk-airport-to-kanchanaburi", 210000, 580000],
      ["kanchanaburi-to-bkk-airport", 210000, 580000],
      ["bangkok-to-sai-yok", 280000, 680000],
      ["sai-yok-to-bangkok", 280000, 680000],
      ["bkk-airport-to-sai-yok", 280000, 680000],
      ["sai-yok-to-bkk-airport", 280000, 680000],
      ["bangkok-to-laem-chabang", 200000, 520000],
      ["laem-chabang-to-bangkok", 200000, 520000],
      ["bkk-airport-to-laem-chabang", 200000, 520000],
      ["laem-chabang-to-bkk-airport", 200000, 520000],
      ["phuket-airport-to-khao-lak", 200000, undefined],
      ["khao-lak-to-phuket-airport", 200000, undefined],
      ["phuket-airport-to-krabi", 260000, undefined],
      ["krabi-to-phuket-airport", 260000, undefined],
      ["phuket-airport-to-ao-nang", 260000, undefined],
      ["ao-nang-to-phuket-airport", 260000, undefined],
      ["krabi-airport-to-ao-nang", 70000, undefined],
      ["ao-nang-to-krabi-airport", 70000, undefined],
      ["krabi-airport-to-krabi", 60000, undefined],
      ["krabi-to-krabi-airport", 60000, undefined],
      ["chiang-mai-airport-to-chiang-mai", 55000, 240000],
      ["chiang-mai-to-chiang-mai-airport", 55000, 240000],
      ["chiang-mai-to-chiang-rai", 280000, 750000],
      ["chiang-rai-to-chiang-mai", 280000, 750000],
      ["chiang-mai-airport-to-chiang-rai", 280000, 750000],
      ["chiang-rai-to-chiang-mai-airport", 280000, 750000],
      ["chiang-mai-to-pai", 290000, 750000],
      ["pai-to-chiang-mai", 290000, 750000],
      ["chiang-mai-airport-to-pai", 290000, 750000],
      ["pai-to-chiang-mai-airport", 290000, 750000],
    ];
    for (const [slug, ecoMinor, luxMinor] of routeChecks) {
      const page = await resolveTransferRoutePage(slug);
      assert.equal(page?.pricesMinor?.economy_sedan, ecoMinor, slug);
      assert.equal(page?.pricesMinor?.luxury_minivan, luxMinor, slug);
      assert.equal("comfort_bmw" in (page?.pricesMinor ?? {}), false, `${slug} must omit BMW`);
      assert.equal(page?.indexable, true, slug);
    }
  } finally {
    delete globalThis.__priority4Env.TRANSFER_ROUTE_PAGES;
  }

  // Sales AI live D1 quote_fare checks (EN & Thai aliases)
  const aiChecks = [
    ["BKK", "Kanchanaburi", 2100],
    ["กรุงเทพ", "กาญจนบุรี", 2100],
    ["Bangkok", "Sai Yok, Kanchanaburi", 2800],
    ["สุวรรณภูมิ", "ไทรโยค", 2800],
    ["BKK", "Laem Chabang Port", 2000],
    ["กรุงเทพ", "แหลมฉบัง", 2000],
    ["HKT", "Khao Lak", 2000],
    ["สนามบินภูเก็ต", "เขาหลัก", 2000],
    ["Phuket Airport", "Ao Nang, Krabi", 2600],
    ["KBV", "Ao Nang, Krabi", 700],
    ["สนามบินกระบี่", "อ่าวนาง", 700],
    ["KBV", "Krabi Town", 600],
    ["สนามบินกระบี่", "กระบี่", 600],
    ["CNX", "Chiang Mai", 550],
    ["สนามบินเชียงใหม่", "เชียงใหม่", 550],
    ["Chiang Mai", "Chiang Rai", 2800],
    ["CNX", "White Temple", 2800],
    ["เชียงใหม่", "เชียงราย", 2800],
    ["Chiang Mai", "Pai", 2900],
    ["CNX", "ปาย", 2900],
  ];
  for (const [pickup, dropoff, expectedEco] of aiChecks) {
    const out = await executeCustomerTool("quote_fare", { pickup, dropoff }, { sessionId: "p4-test", db: d1 });
    assert.equal(out.ok, true, `Sales AI ${pickup} -> ${dropoff}`);
    assert.equal(out.result.quoted, true, `Sales AI ${pickup} -> ${dropoff}: ${JSON.stringify(out.result)}`);
    assert.equal(out.result.pricesThb?.economy_sedan, expectedEco, `Sales AI ${pickup} -> ${dropoff}`);
    assert.equal("comfort_bmw" in (out.result.pricesThb ?? {}), false, `Sales AI ${pickup} -> ${dropoff} must omit BMW`);
  }

  // Sales AI fail-closed negative checks
  for (const [pickup, dropoff] of [
    ["KBV", "Krabi Airport"],
    ["CNX", "Chiang Mai Airport"],
    ["Khao Lak", "Pai"],
    ["Laem Chabang", "Hua Hin"],
    ["Patong", "Chiang Mai"],
  ]) {
    const neg = await executeCustomerTool("quote_fare", { pickup, dropoff }, { sessionId: "p4-test", db: d1 });
    assert.equal(neg.ok, true);
    assert.equal(neg.result.quoted, false, `Sales AI ${pickup} -> ${dropoff} must fail closed`);
    assert.equal(neg.result.requiresManualQuote, true);
  }
});
