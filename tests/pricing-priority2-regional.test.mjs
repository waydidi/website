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

globalThis.__priority2Env = {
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
      name: "priority2-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0priority2-env";
      },
      load(id) {
        if (id === "\0priority2-env") return "export const env=globalThis.__priority2Env";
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
  delete globalThis.__priority2Env;
});

const { HOURLY_AREAS } = await vite.ssrLoadModule("/lib/hourly-areas-data.ts");
const { BANGKOK_RATTANAKOSIN_POLYGONS, BANGKOK_THONBURI_POLYGONS } = await vite.ssrLoadModule("/lib/bangkok-zones-data.ts");
const {
  PATTAYA_POLYGONS,
  RAYONG_CITY_POLYGONS,
  BAN_PHE_KOH_SAMET_POLYGONS,
} = await vite.ssrLoadModule("/lib/regional-zones-data.ts");
const {
  ORIGIN_SCOPES,
  ORIGIN_SCOPE_LABELS,
  ORIGIN_SCOPE_SHORT_LABELS,
  isOriginScope,
  isPattayaArea,
  isRayongCityArea,
  isBanPheKohSametArea,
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
};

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

const AYUTTHAYA_POLYGONS = HOURLY_AREAS.find((a) => a.slug === "ayutthaya").polygons.map(
  (ring) => ring.map(([lat, lng]) => ({ lat, lng })),
);

const PHUKET_POLYGONS = HOURLY_AREAS.find((a) => a.slug === "phuket").polygons.map(
  (ring) => ring.map(([lat, lng]) => ({ lat, lng })),
);

const KHAO_YAI_POLYGONS = [
  [
    { lat: 14.8, lng: 101.15 },
    { lat: 14.8, lng: 101.65 },
    { lat: 14.4, lng: 101.65 },
    { lat: 14.4, lng: 101.15 },
    { lat: 14.8, lng: 101.15 },
  ],
];

const places = {
  // Bangkok (all sides + airports)
  sukhumvit: { latitude: 13.7262, longitude: 100.5698 },
  iconsiam: { latitude: 13.7267, longitude: 100.5105 },
  bkk: { latitude: 13.69, longitude: 100.7501 },
  dmk: { latitude: 13.9126, longitude: 100.6067 },
  // Pattaya & Jomtien
  pattaya: { latitude: 12.9346, longitude: 100.8836 },
  naklua: { latitude: 12.97, longitude: 100.89 },
  jomtien: { latitude: 12.885, longitude: 100.884 },
  // Ban Chang & UTP
  banChang: { latitude: 12.725, longitude: 101.055 },
  phalaBeach: { latitude: 12.665, longitude: 101.048 },
  utp: { latitude: 12.6799, longitude: 101.005 },
  utpTerminal2: { latitude: 12.6815, longitude: 101.0055 },
  // Rayong City & Map Ta Phut
  rayongCity: { latitude: 12.6814, longitude: 101.2816 },
  mapTaPhut: { latitude: 12.725, longitude: 101.16 },
  // Ban Phe & Koh Samet
  banPhePier: { latitude: 12.6331, longitude: 101.4411 },
  nuanthipPier: { latitude: 12.6266, longitude: 101.4393 },
  saiKaewKohSamet: { latitude: 12.5633, longitude: 101.4628 },
  // Chonburi & Bang Saen
  chonburi: { latitude: 13.3611, longitude: 100.9847 },
  bangSaen: { latitude: 13.2836, longitude: 100.9165 },
  amataChonburi: { latitude: 13.42, longitude: 101.015 },
  // Hua Hin / Cha-Am / Pranburi
  chaAm: { latitude: 12.799, longitude: 99.967 },
  huaHin: { latitude: 12.5684, longitude: 99.9577 },
  pranburi: { latitude: 12.39, longitude: 99.91 },
  // Trat / Koh Chang / Koh Kood / Koh Mak
  aoThammachat: { latitude: 12.1758, longitude: 102.3023 },
  laemSokPier: { latitude: 12.031, longitude: 102.585 },
  kohChangWhiteSand: { latitude: 12.106, longitude: 102.274 },
  kohKood: { latitude: 11.655, longitude: 102.548 },
  kohMak: { latitude: 11.819, longitude: 102.48 },
  // Other existing live areas
  ayutthaya: { latitude: 14.3532, longitude: 100.5689 },
  khaoYai: { latitude: 14.7083, longitude: 101.4167 },
  hkt: { latitude: 8.1132, longitude: 98.3169 },
  patong: { latitude: 7.8961, longitude: 98.2966 },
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

async function quote(pickupPlaceId, dropoffPlaceId) {
  const response = await fareRoute.POST(
    new Request("https://waydidi.com/api/fare-quote", {
      method: "POST",
      headers: {
        origin: "https://waydidi.com",
        "content-type": "application/json",
        "cf-connecting-ip": `p2-regional-${seq++}`,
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

async function seedAll15LiveAndPriority2Twice() {
  const forceInlineFallback = process.env.PRIORITY2_TEST_INLINE_FALLBACK === "1";
  const hasRealSharedSql =
    !forceInlineFallback &&
    existsSync(SHARED_SQL_PATHS.publish) &&
    existsSync(SHARED_SQL_PATHS.kyBpHkt) &&
    existsSync(SHARED_SQL_PATHS.priority1) &&
    existsSync(SHARED_SQL_PATHS.priority2);

  if (hasRealSharedSql) {
    // Load all 15 existing live areas verbatim
    await execSqlFile(SHARED_SQL_PATHS.publish);
    await execSqlFile(SHARED_SQL_PATHS.kyBpHkt);
    await execSqlFile(SHARED_SQL_PATHS.priority1);
    // Execute Priority 2 SQL TWICE to prove full idempotency
    await execSqlFile(SHARED_SQL_PATHS.priority2);
    await execSqlFile(SHARED_SQL_PATHS.priority2);
    return { usedRealSharedSql: true };
  }

  // CI fallback when local Shared SQL files are absent on remote runners
  const live15 = [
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
  ];
  for (const area of live15) await upsertAreaInline(area);

  const p2Areas = [
    { id: "pattaya-ban-chang", name: "Ban Chang (Pattaya & Jomtien)", code: "PATTAYA_BAN_CHANG", color: "#F97316", priority: 78, originCode: "PATTAYA_BIDIR", polygons: BAN_CHANG_POLYGONS, prices: { economy_sedan: 900, comfort_sedan: 1100, comfort_suv: 1100, premium_minivan: 1500, luxury_minivan: 3200 } },
    { id: "pattaya-rayong", name: "Rayong City & Map Ta Phut (Pattaya & Jomtien)", code: "PATTAYA_RAYONG", color: "#EA580C", priority: 78, originCode: "PATTAYA_BIDIR", polygons: RAYONG_CITY_POLYGONS, prices: { economy_sedan: 1100, comfort_sedan: 1300, comfort_suv: 1400, premium_minivan: 1800, luxury_minivan: 3600 } },
    { id: "pattaya-ban-phe-koh-samet", name: "Ban Phe Pier & Koh Samet (Pattaya & Jomtien)", code: "PATTAYA_BAN_PHE", color: "#0E7490", priority: 78, originCode: "PATTAYA_BIDIR", polygons: BAN_PHE_KOH_SAMET_POLYGONS, prices: { economy_sedan: 1100, comfort_sedan: 1300, comfort_suv: 1400, premium_minivan: 1800, luxury_minivan: 3600 } },
    { id: "pattaya-hua-hin", name: "Hua Hin, Cha-Am & Pranburi (Pattaya & Jomtien)", code: "PATTAYA_HUA_HIN", color: "#2563EB", priority: 78, originCode: "PATTAYA_BIDIR", polygons: HUA_HIN_POLYGONS, prices: { economy_sedan: 3300, comfort_sedan: 3600, comfort_suv: 3800, premium_minivan: 4500, luxury_minivan: 7800 } },
    { id: "pattaya-trat-koh-chang-kood", name: "Trat, Koh Chang, Koh Kood & Koh Mak (Pattaya & Jomtien)", code: "PATTAYA_TRAT_ISLANDS", color: "#0D9488", priority: 78, originCode: "PATTAYA_BIDIR", polygons: TRAT_ISLANDS_POLYGONS, prices: { economy_sedan: 3400, comfort_sedan: 3700, comfort_suv: 3800, premium_minivan: 4500, luxury_minivan: 7800 } },
    { id: "rayong-chonburi-bangsaen", name: "Chonburi & Bang Saen (Rayong City & Map Ta Phut)", code: "RAYONG_CHONBURI", color: "#7C3AED", priority: 77, originCode: "RAYONG_BIDIR", polygons: CHONBURI_BANGSAEN_POLYGONS, prices: { economy_sedan: 1200, comfort_sedan: 1400, comfort_suv: 1500, premium_minivan: 1900, luxury_minivan: 3800 } },
    { id: "rayong-hua-hin", name: "Hua Hin, Cha-Am & Pranburi (Rayong City & Map Ta Phut)", code: "RAYONG_HUA_HIN", color: "#1D4ED8", priority: 77, originCode: "RAYONG_BIDIR", polygons: HUA_HIN_POLYGONS, prices: { economy_sedan: 3500, comfort_sedan: 3800, comfort_suv: 4000, premium_minivan: 4800, luxury_minivan: 8500 } },
    { id: "rayong-trat-koh-chang-kood", name: "Trat, Koh Chang, Koh Kood & Koh Mak (Rayong City & Map Ta Phut)", code: "RAYONG_TRAT_ISLANDS", color: "#0F766E", priority: 77, originCode: "RAYONG_BIDIR", polygons: TRAT_ISLANDS_POLYGONS, prices: { economy_sedan: 3000, comfort_sedan: 3300, comfort_suv: 3400, premium_minivan: 3900, luxury_minivan: 7000 } },
    { id: "ban-phe-trat-koh-chang-kood", name: "Trat, Koh Chang, Koh Kood & Koh Mak (Ban Phe Pier & Koh Samet)", code: "BAN_PHE_TRAT_ISLANDS", color: "#0891B2", priority: 77, originCode: "BAN_PHE_BIDIR", polygons: TRAT_ISLANDS_POLYGONS, prices: { economy_sedan: 3000, comfort_sedan: 3300, comfort_suv: 3400, premium_minivan: 3900, luxury_minivan: 7000 } },
  ];
  for (const area of p2Areas) await upsertAreaInline(area);
  for (const area of p2Areas) await upsertAreaInline(area);
  return { usedRealSharedSql: false };
}

function totalsOf(body) {
  return Object.fromEntries(Object.entries(body.prices).map(([k, v]) => [k, v.total]));
}

test("Regional origin scopes (PATTAYA_BIDIR, RAYONG_BIDIR, BAN_PHE_BIDIR) and Priority 2 polygons are valid, disjoint, and fail-closed", () => {
  for (const scope of ["PATTAYA_BIDIR", "RAYONG_BIDIR", "BAN_PHE_BIDIR"]) {
    assert.ok(ORIGIN_SCOPES.includes(scope), `${scope} missing from ORIGIN_SCOPES`);
    assert.equal(isOriginScope(scope), true);
    assert.ok(ORIGIN_SCOPE_LABELS[scope].length > 5);
    assert.ok(ORIGIN_SCOPE_SHORT_LABELS[scope].length > 3);
  }
  assert.equal(ORIGIN_SCOPE_LABELS.PATTAYA_BIDIR, "Pattaya & Jomtien ↔ Area (both ways)");
  assert.equal(ORIGIN_SCOPE_SHORT_LABELS.PATTAYA_BIDIR, "Pattaya ↔ Area");
  assert.equal(ORIGIN_SCOPE_LABELS.RAYONG_BIDIR, "Rayong City & Map Ta Phut ↔ Area (both ways)");
  assert.equal(ORIGIN_SCOPE_SHORT_LABELS.RAYONG_BIDIR, "Rayong ↔ Area");
  assert.equal(ORIGIN_SCOPE_LABELS.BAN_PHE_BIDIR, "Ban Phe Pier & Koh Samet ↔ Area (both ways)");
  assert.equal(ORIGIN_SCOPE_SHORT_LABELS.BAN_PHE_BIDIR, "Ban Phe ↔ Area");

  // All polygons pass validPolygon()
  for (const group of [
    PATTAYA_POLYGONS,
    RAYONG_CITY_POLYGONS,
    BAN_PHE_KOH_SAMET_POLYGONS,
    BAN_CHANG_POLYGONS,
    CHONBURI_BANGSAEN_POLYGONS,
  ]) {
    for (const poly of group) assert.equal(validPolygon(poly), true);
  }

  const pt = (p) => ({ lat: p.latitude, lng: p.longitude });

  // Pattaya origin polygon checks
  assert.equal(isPattayaArea(pt(places.pattaya)), true);
  assert.equal(isPattayaArea(pt(places.naklua)), true);
  assert.equal(isPattayaArea(pt(places.jomtien)), true);
  assert.equal(isPattayaArea(pt(places.utp)), false, "Pattaya must not contain UTP");
  assert.equal(isPattayaArea(pt(places.banChang)), false, "Pattaya must not contain Ban Chang");
  assert.equal(isPattayaArea(pt(places.chonburi)), false, "Pattaya must not contain Chonburi");
  assert.equal(isPattayaArea(pt(places.bangSaen)), false, "Pattaya must not contain Bang Saen");

  // Rayong origin polygon checks
  assert.equal(isRayongCityArea(pt(places.rayongCity)), true);
  assert.equal(isRayongCityArea(pt(places.mapTaPhut)), true);
  assert.equal(isRayongCityArea(pt(places.utp)), false, "Rayong must not contain UTP");
  assert.equal(isRayongCityArea(pt(places.banChang)), false, "Rayong must not contain Ban Chang");
  assert.equal(isRayongCityArea(pt(places.banPhePier)), false, "Rayong must not contain Ban Phe");

  // Ban Phe & Koh Samet origin polygon checks
  assert.equal(isBanPheKohSametArea(pt(places.banPhePier)), true);
  assert.equal(isBanPheKohSametArea(pt(places.nuanthipPier)), true);
  assert.equal(isBanPheKohSametArea(pt(places.saiKaewKohSamet)), true);
  assert.equal(isBanPheKohSametArea(pt(places.rayongCity)), false, "Ban Phe must not contain Rayong City");
  assert.equal(isBanPheKohSametArea(pt(places.utp)), false, "Ban Phe must not contain UTP");

  // Ban Chang polygon checks (strictly NE/east of UTP 2.5km zone, disjoint from Pattaya & Rayong City)
  assert.equal(pointInPolygon(pt(places.banChang), BAN_CHANG_POLYGONS[0]), true);
  assert.equal(pointInPolygon(pt(places.phalaBeach), BAN_CHANG_POLYGONS[0]), true);
  assert.equal(pointInPolygon(pt(places.utp), BAN_CHANG_POLYGONS[0]), false, "Ban Chang must not contain UTP");
  assert.equal(pointInPolygon(pt(places.utpTerminal2), BAN_CHANG_POLYGONS[0]), false, "Ban Chang must not contain UTP Terminal 2");
  assert.equal(pointInPolygon(pt(places.pattaya), BAN_CHANG_POLYGONS[0]), false);
  assert.equal(pointInPolygon(pt(places.rayongCity), BAN_CHANG_POLYGONS[0]), false);
  assert.equal(pointInPolygon(pt(places.mapTaPhut), BAN_CHANG_POLYGONS[0]), false);
  for (const v of BAN_CHANG_POLYGONS[0]) {
    assert.ok(v.lat < 12.757, `Ban Chang vertex lat ${v.lat} must stay south of Pattaya (< 12.757)`);
    assert.ok(v.lng < 101.12, `Ban Chang vertex lng ${v.lng} must stay west of Rayong City (< 101.12)`);
    assert.ok(v.lng > 101.03, `Ban Chang vertex lng ${v.lng} must stay east of UTP 2.5km zone (> 101.03)`);
  }

  // Chonburi & Bang Saen polygon checks (strictly north of Pattaya > 13.15, south of Bangkok < 13.47)
  assert.equal(pointInPolygon(pt(places.chonburi), CHONBURI_BANGSAEN_POLYGONS[0]), true);
  assert.equal(pointInPolygon(pt(places.bangSaen), CHONBURI_BANGSAEN_POLYGONS[0]), true);
  assert.equal(pointInPolygon(pt(places.amataChonburi), CHONBURI_BANGSAEN_POLYGONS[0]), true);
  assert.equal(pointInPolygon(pt(places.pattaya), CHONBURI_BANGSAEN_POLYGONS[0]), false);
  assert.equal(pointInPolygon(pt(places.sukhumvit), CHONBURI_BANGSAEN_POLYGONS[0]), false);
  for (const v of CHONBURI_BANGSAEN_POLYGONS[0]) {
    assert.ok(v.lat > 13.15 && v.lat < 13.47, `Chonburi vertex lat ${v.lat} must be strictly between 13.15 and 13.47`);
  }

  // Bidirectional matching + strict fail-closed semantics
  assert.equal(matchesOriginScope("PATTAYA_BIDIR", pt(places.rayongCity), RAYONG_CITY_POLYGONS, pt(places.jomtien)), true);
  assert.equal(matchesOriginScope("PATTAYA_BIDIR", pt(places.jomtien), RAYONG_CITY_POLYGONS, pt(places.rayongCity)), true);
  assert.equal(matchesOriginScope("RAYONG_BIDIR", pt(places.bangSaen), CHONBURI_BANGSAEN_POLYGONS, pt(places.rayongCity)), true);
  assert.equal(matchesOriginScope("RAYONG_BIDIR", pt(places.rayongCity), CHONBURI_BANGSAEN_POLYGONS, pt(places.bangSaen)), true);
  assert.equal(matchesOriginScope("BAN_PHE_BIDIR", pt(places.laemSokPier), TRAT_ISLANDS_POLYGONS, pt(places.banPhePier)), true);
  assert.equal(matchesOriginScope("BAN_PHE_BIDIR", pt(places.banPhePier), TRAT_ISLANDS_POLYGONS, pt(places.laemSokPier)), true);

  // Missing origin or unknown scope fails closed
  for (const scope of ["PATTAYA_BIDIR", "RAYONG_BIDIR", "BAN_PHE_BIDIR", "UNKNOWN_SCOPE"]) {
    assert.equal(matchesOriginScope(scope, pt(places.rayongCity), RAYONG_CITY_POLYGONS, null), false);
    assert.equal(matchesOriginScope(scope, pt(places.rayongCity), RAYONG_CITY_POLYGONS, undefined), false);
  }
  assert.equal(matchesOriginScope("UNKNOWN_SCOPE", pt(places.rayongCity), RAYONG_CITY_POLYGONS, pt(places.pattaya)), false);
});

test("Priority 2 idempotent D1 SQL publishes 9 regional areas alongside 15 live areas, quotes exact bidirectional fares, prevents regressions, and fails closed", async () => {
  const { usedRealSharedSql } = await seedAll15LiveAndPriority2Twice();
  if (process.env.PRIORITY2_TEST_INLINE_FALLBACK === "1") {
    assert.equal(usedRealSharedSql, false, "PRIORITY2_TEST_INLINE_FALLBACK=1 must exercise inline fallback path");
  }

  // Verify 24 published areas total (15 existing live + 9 new Priority 2) and idempotency (version = 2 on all 9 new areas)
  const { results: publishedAreas } = await d1
    .prepare("SELECT id, version, priority, status FROM pricing_areas WHERE status = 'published' ORDER BY id")
    .all();
  assert.equal(publishedAreas.length, 24, `Expected 24 published areas, got ${publishedAreas.length}`);

  const p2Ids = [
    "pattaya-ban-chang",
    "pattaya-rayong",
    "pattaya-ban-phe-koh-samet",
    "pattaya-hua-hin",
    "pattaya-trat-koh-chang-kood",
    "rayong-chonburi-bangsaen",
    "rayong-hua-hin",
    "rayong-trat-koh-chang-kood",
    "ban-phe-trat-koh-chang-kood",
  ];
  const p2Rows = publishedAreas.filter((r) => p2Ids.includes(r.id));
  assert.equal(p2Rows.length, 9);
  for (const row of p2Rows) {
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

  // Verify all 9 Priority 2 corridors bidirectionally with exact THB fares and no BMW
  const corridorMatrix = [
    {
      areaId: "pattaya-ban-chang",
      origins: ["pattaya", "jomtien"],
      dests: ["banChang", "phalaBeach"],
      expected: { economy_sedan: 900, comfort_sedan: 1100, comfort_suv: 1100, premium_minivan: 1500, luxury_minivan: 3200 },
    },
    {
      areaId: "pattaya-rayong",
      origins: ["pattaya", "jomtien"],
      dests: ["rayongCity", "mapTaPhut"],
      expected: { economy_sedan: 1100, comfort_sedan: 1300, comfort_suv: 1400, premium_minivan: 1800, luxury_minivan: 3600 },
    },
    {
      areaId: "pattaya-ban-phe-koh-samet",
      origins: ["pattaya", "jomtien"],
      dests: ["banPhePier", "saiKaewKohSamet"],
      expected: { economy_sedan: 1100, comfort_sedan: 1300, comfort_suv: 1400, premium_minivan: 1800, luxury_minivan: 3600 },
    },
    {
      areaId: "pattaya-hua-hin",
      origins: ["pattaya", "jomtien"],
      dests: ["huaHin", "chaAm", "pranburi"],
      expected: { economy_sedan: 3300, comfort_sedan: 3600, comfort_suv: 3800, premium_minivan: 4500, luxury_minivan: 7800 },
    },
    {
      areaId: "pattaya-trat-koh-chang-kood",
      origins: ["pattaya", "jomtien"],
      dests: ["aoThammachat", "laemSokPier", "kohChangWhiteSand", "kohKood", "kohMak"],
      expected: { economy_sedan: 3400, comfort_sedan: 3700, comfort_suv: 3800, premium_minivan: 4500 },
    },
    {
      areaId: "rayong-chonburi-bangsaen",
      origins: ["rayongCity", "mapTaPhut"],
      dests: ["chonburi", "bangSaen"],
      expected: { economy_sedan: 1200, comfort_sedan: 1400, comfort_suv: 1500, premium_minivan: 1900, luxury_minivan: 3800 },
    },
    {
      areaId: "rayong-hua-hin",
      origins: ["rayongCity", "mapTaPhut"],
      dests: ["huaHin", "chaAm", "pranburi"],
      expected: { economy_sedan: 3500, comfort_sedan: 3800, comfort_suv: 4000, premium_minivan: 4800, luxury_minivan: 8500 },
    },
    {
      areaId: "rayong-trat-koh-chang-kood",
      origins: ["rayongCity", "mapTaPhut"],
      dests: ["aoThammachat", "laemSokPier", "kohChangWhiteSand", "kohKood"],
      expected: { economy_sedan: 3000, comfort_sedan: 3300, comfort_suv: 3400, premium_minivan: 3900 },
    },
    {
      areaId: "ban-phe-trat-koh-chang-kood",
      origins: ["banPhePier", "saiKaewKohSamet"],
      dests: ["aoThammachat", "laemSokPier", "kohChangWhiteSand", "kohKood"],
      expected: { economy_sedan: 3000, comfort_sedan: 3300, comfort_suv: 3400, premium_minivan: 3900 },
    },
  ];

  for (const corridor of corridorMatrix) {
    // Check matchPublishedArea selects the exact expected areaId in both directions
    const o0 = places[corridor.origins[0]];
    const d0 = places[corridor.dests[0]];
    const mFwd = await matchPublishedArea({ lat: d0.latitude, lng: d0.longitude }, { lat: o0.latitude, lng: o0.longitude });
    const mRev = await matchPublishedArea({ lat: o0.latitude, lng: o0.longitude }, { lat: d0.latitude, lng: d0.longitude });
    assert.equal(mFwd?.id, corridor.areaId, `matchPublishedArea forward ${corridor.areaId}`);
    assert.equal(mRev?.id, corridor.areaId, `matchPublishedArea reverse ${corridor.areaId}`);

    // Check pricesForArea directly
    const direct = await pricesForArea(corridor.areaId, 120000);
    assert.equal("comfort_bmw" in direct, false, `${corridor.areaId} pricesForArea must omit BMW`);
    const expectedCount = Object.keys(corridor.expected).length;
    assert.equal(Object.keys(direct).length, expectedCount, `${corridor.areaId} must have ${expectedCount} active vehicles`);

    // Check fare-quote POST bidirectionally across all landmarks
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

  // Zero-regression guards across ALL 15 existing live areas:
  // 1) UTP <-> Pattaya/Jomtien MUST still hit utp-airport-pattaya at 800 (NOT pattaya-ban-chang at 900!)
  const utpPattayaMatch = await matchPublishedArea(
    { lat: places.pattaya.latitude, lng: places.pattaya.longitude },
    { lat: places.utp.latitude, lng: places.utp.longitude },
  );
  assert.equal(utpPattayaMatch?.id, "utp-airport-pattaya");
  for (const dest of ["pattaya", "jomtien"]) {
    for (const [a, b] of [["utp", dest], [dest, "utp"], ["utpTerminal2", dest]]) {
      const res = await quote(a, b);
      assert.equal(res.status, 200, `UTP regression ${a} -> ${b}`);
      assert.equal(res.body.prices.economy_sedan.total, 800, `${a} -> ${b} must stay 800 THB`);
    }
  }

  // 2) All other 14 live areas keep exact base fares
  const liveRegressions = [
    ["utp", "rayongCity", 800, "utp-airport-rayong"],
    ["utp", "banPhePier", 1200, "utp-airport-ban-phe-koh-samet"],
    ["bkk", "sukhumvit", 700, "bkk-dmk-bangkok-rattanakosin"],
    ["bkk", "iconsiam", 800, "bkk-dmk-bangkok-thonburi"],
    ["bkk", "pattaya", 1400, "bangkok-east-pattaya"],
    ["iconsiam", "pattaya", 1500, "bangkok-west-pattaya"],
    ["sukhumvit", "ayutthaya", 1400, "bangkok-east-ayutthaya"],
    ["iconsiam", "ayutthaya", 1500, "bangkok-west-ayutthaya"],
    ["hkt", "patong", 800, "hkt-airport-phuket"],
    ["sukhumvit", "khaoYai", 2200, "bangkok-khao-yai"],
    ["bkk", "banPhePier", 2000, "bangkok-ban-phe-koh-samet"],
    ["dmk", "huaHin", 2000, "bangkok-hua-hin"],
    ["bkk", "laemSokPier", 3800, "bangkok-trat-koh-chang-kood"],
    ["sukhumvit", "rayongCity", 1900, "bangkok-rayong-banchang-utp"],
    ["bkk", "banChang", 1900, "bangkok-rayong-banchang-utp"],
    ["bkk", "utp", 1900, "bangkok-rayong-banchang-utp"],
  ];
  for (const [a, b, expectedEco, expectedAreaId] of liveRegressions) {
    const m = await matchPublishedArea(
      { lat: places[b].latitude, lng: places[b].longitude },
      { lat: places[a].latitude, lng: places[a].longitude },
    );
    assert.equal(m?.id, expectedAreaId, `Live regression areaId ${a} -> ${b}`);
    const res = await quote(a, b);
    assert.equal(res.status, 200, `Live regression quote ${a} -> ${b}`);
    assert.equal(res.body.prices.economy_sedan.total, expectedEco, `Live regression eco ${a} -> ${b}`);
  }

  // Fail-closed negative cases
  for (const [a, b] of [
    ["pattaya", "pattaya"],
    ["pattaya", "jomtien"],
    ["rayongCity", "rayongCity"],
    ["rayongCity", "mapTaPhut"],
    ["banPhePier", "banPhePier"],
    ["banPhePier", "saiKaewKohSamet"],
    ["rayongCity", "banPhePier"],
    ["banPhePier", "rayongCity"],
    ["pattaya", "chonburi"],
    ["pattaya", "bangSaen"],
    ["chonburi", "huaHin"],
    ["huaHin", "patong"],
    ["banChang", "rayongCity"],
    ["banChang", "banPhePier"],
    ["utp", "chonburi"],
  ]) {
    const res = await quote(a, b);
    assert.equal(res.status, 422, `${a} -> ${b} must fail closed, got ${JSON.stringify(res.body)}`);
    assert.equal(res.body.manualReview, true);
  }

  // Curated SEO transfer route pages pick up live Priority 2 fares in both directions
  globalThis.__priority2Env.TRANSFER_ROUTE_PAGES = "1";
  try {
    const routeChecks = [
      ["pattaya-to-rayong", 110000, 360000],
      ["rayong-to-pattaya", 110000, 360000],
      ["pattaya-to-ban-phe-pier", 110000, 360000],
      ["ban-phe-pier-to-pattaya", 110000, 360000],
      ["pattaya-to-hua-hin", 330000, 780000],
      ["hua-hin-to-pattaya", 330000, 780000],
      ["pattaya-to-koh-chang-ferry-pier", 340000, undefined],
      ["koh-chang-ferry-pier-to-pattaya", 340000, undefined],
      ["pattaya-to-laem-sok-pier", 340000, undefined],
      ["laem-sok-pier-to-pattaya", 340000, undefined],
      ["rayong-to-chonburi", 120000, 380000],
      ["chonburi-to-rayong", 120000, 380000],
      ["rayong-to-hua-hin", 350000, 850000],
      ["hua-hin-to-rayong", 350000, 850000],
      ["rayong-to-koh-chang-ferry-pier", 300000, undefined],
      ["koh-chang-ferry-pier-to-rayong", 300000, undefined],
      ["rayong-to-laem-sok-pier", 300000, undefined],
      ["laem-sok-pier-to-rayong", 300000, undefined],
      ["ban-phe-pier-to-koh-chang-ferry-pier", 300000, undefined],
      ["koh-chang-ferry-pier-to-ban-phe-pier", 300000, undefined],
      ["ban-phe-pier-to-laem-sok-pier", 300000, undefined],
      ["laem-sok-pier-to-ban-phe-pier", 300000, undefined],
    ];
    for (const [slug, ecoMinor, luxMinor] of routeChecks) {
      const page = await resolveTransferRoutePage(slug);
      assert.equal(page?.pricesMinor?.economy_sedan, ecoMinor, slug);
      assert.equal(page?.pricesMinor?.luxury_minivan, luxMinor, slug);
      assert.equal("comfort_bmw" in (page?.pricesMinor ?? {}), false, `${slug} must omit BMW`);
      assert.equal(page?.indexable, true, slug);
    }
  } finally {
    delete globalThis.__priority2Env.TRANSFER_ROUTE_PAGES;
  }

  // Sales AI live D1 quote_fare checks (EN & Thai aliases)
  const aiChecks = [
    ["Pattaya", "Ban Chang", 900],
    ["Jomtien", "Rayong", 1100],
    ["พัทยา", "เกาะเสม็ด", 1100],
    ["Pattaya", "Hua Hin", 3300],
    ["Pattaya", "Koh Kood", 3400],
    ["Rayong", "Bang Saen", 1200],
    ["บางแสน", "ระยอง", 1200],
    ["ชลบุรี", "Rayong", 1200],
    ["Rayong", "Hua Hin", 3500],
    ["Rayong", "Koh Kood", 3000],
    ["Ban Phe", "Laem Sok", 3000],
    ["Koh Samet", "Koh Chang", 3000],
  ];
  for (const [pickup, dropoff, expectedEco] of aiChecks) {
    const out = await executeCustomerTool("quote_fare", { pickup, dropoff }, { sessionId: "p2-test", db: d1 });
    assert.equal(out.ok, true, `Sales AI ${pickup} -> ${dropoff}`);
    assert.equal(out.result.quoted, true, `Sales AI ${pickup} -> ${dropoff}: ${JSON.stringify(out.result)}`);
    assert.equal(out.result.pricesThb?.economy_sedan, expectedEco, `Sales AI ${pickup} -> ${dropoff}`);
    assert.equal("comfort_bmw" in (out.result.pricesThb ?? {}), false, `Sales AI ${pickup} -> ${dropoff} must omit BMW`);
  }

  // Sales AI fail-closed negative checks
  for (const [pickup, dropoff] of [
    ["Rayong", "Ban Phe"],
    ["Pattaya", "Chonburi"],
    ["Bang Saen", "Hua Hin"],
  ]) {
    const neg = await executeCustomerTool("quote_fare", { pickup, dropoff }, { sessionId: "p2-test", db: d1 });
    assert.equal(neg.ok, true);
    assert.equal(neg.result.quoted, false, `Sales AI ${pickup} -> ${dropoff} must fail closed`);
    assert.equal(neg.result.requiresManualQuote, true);
  }
});
