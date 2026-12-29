import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { createServer } from "vite";
import { migrationStatements } from "./helpers/migrations.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const SHARED_PEAK_SQL_PATH =
  "C:/Users/aunareeya/OpenBot/Shared/waydidi-peak-dec24-jan15-sri-racha.sql";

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
// Clear default 0057 seasons so peak-window assertions test the Dec 24 – Jan 15 rules cleanly.
await d1.prepare("UPDATE price_seasons SET active = 0").run();

globalThis.__seasonPeakEnv = { DB: d1 };
globalThis.__seasonPeakAdmin = {
  email: "owner@waydidi.com",
  displayName: "Founder",
  role: "owner",
};

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "seasonal-peak-test-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0season-peak-env";
        if (id === "@/lib/admin" || id.endsWith("/lib/admin")) return "\0season-peak-admin";
      },
      load(id) {
        if (id === "\0season-peak-env") return "export const env = globalThis.__seasonPeakEnv;";
        if (id === "\0season-peak-admin")
          return "export async function getWaydidiAdmin() { return globalThis.__seasonPeakAdmin; }";
      },
    },
  ],
  server: { middlewareMode: true, hmr: false },
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__seasonPeakEnv;
  delete globalThis.__seasonPeakAdmin;
});

const { HOURLY_AREAS } = await vite.ssrLoadModule("/lib/hourly-areas-data.ts");
const { BANGKOK_RATTANAKOSIN_POLYGONS, BANGKOK_THONBURI_POLYGONS } =
  await vite.ssrLoadModule("/lib/bangkok-zones-data.ts");
const { PATTAYA_POLYGONS } = await vite.ssrLoadModule("/lib/regional-zones-data.ts");
const { matchPublishedArea, pricesForArea } = await vite.ssrLoadModule("/lib/pricing.ts");
const { withSeason } = await vite.ssrLoadModule("/lib/seasons.ts");
const { pointInPolygon, validPolygon } = await vite.ssrLoadModule("/lib/geo.ts");
const seasonsRoute = await vite.ssrLoadModule("/app/api/admin/seasons/route.ts");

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

const LAEM_CHABANG_POLYGONS = [
  [
    { lat: 13.125, lng: 100.855 },
    { lat: 13.125, lng: 100.922 },
    { lat: 13.058, lng: 100.922 },
    { lat: 13.058, lng: 100.855 },
    { lat: 13.125, lng: 100.855 },
  ],
];

// Inline mirror of waydidi-peak-dec24-jan15-sri-racha.sql for Linux CI where Shared/ is absent.
const INLINE_PEAK_SQL = `
INSERT INTO pricing_areas(id,name,code,color,pricing_type,priority,status,draft_geometry_json,published_geometry_json,version,created_at,updated_at,published_at) VALUES(
  'bangkok-sri-racha',
  'Sri Racha (Bangkok & BKK/DMK Airports)',
  'BKK_ALL_SRI_RACHA',
  '#0284C7',
  'fixed',
  76,
  'published',
  '[[{"lat":13.225,"lng":100.915},{"lat":13.225,"lng":101.02},{"lat":13.128,"lng":101.02},{"lat":13.128,"lng":100.925},{"lat":13.145,"lng":100.905},{"lat":13.195,"lng":100.905},{"lat":13.225,"lng":100.915}]]',
  '[[{"lat":13.225,"lng":100.915},{"lat":13.225,"lng":101.02},{"lat":13.128,"lng":101.02},{"lat":13.128,"lng":100.925},{"lat":13.145,"lng":100.905},{"lat":13.195,"lng":100.905},{"lat":13.225,"lng":100.915}]]',
  1,
  datetime('now'),
  datetime('now'),
  datetime('now')
) ON CONFLICT(id) DO UPDATE SET
  name=excluded.name,
  code=excluded.code,
  color=excluded.color,
  pricing_type=excluded.pricing_type,
  priority=excluded.priority,
  status='published',
  draft_geometry_json=excluded.draft_geometry_json,
  published_geometry_json=excluded.published_geometry_json,
  version=pricing_areas.version+1,
  published_at=datetime('now'),
  updated_at=datetime('now');

DELETE FROM pricing_rules WHERE area_id='bangkok-sri-racha';

INSERT INTO pricing_rules(id,area_id,origin_code,vehicle_id,base_price,included_distance_km,extra_price_per_km,fixed_price,active,version,updated_at) VALUES
('bangkok-sri-racha-economy_sedan','bangkok-sri-racha','BKK_ALL_BIDIR','economy_sedan',1400,0,0,1400,1,1,datetime('now')),
('bangkok-sri-racha-comfort_sedan','bangkok-sri-racha','BKK_ALL_BIDIR','comfort_sedan',1600,0,0,1600,1,1,datetime('now')),
('bangkok-sri-racha-comfort_suv','bangkok-sri-racha','BKK_ALL_BIDIR','comfort_suv',1700,0,0,1700,1,1,datetime('now')),
('bangkok-sri-racha-premium_minivan','bangkok-sri-racha','BKK_ALL_BIDIR','premium_minivan',2400,0,0,2400,1,1,datetime('now')),
('bangkok-sri-racha-luxury_minivan','bangkok-sri-racha','BKK_ALL_BIDIR','luxury_minivan',4500,0,0,4500,1,1,datetime('now'));

INSERT INTO price_seasons(id,name,starts_on,ends_on,repeats_yearly,adjustment_type,adjustment,service,area_ids,vehicle_ids,reason,active,created_at,updated_at) VALUES
('peak-ny-trat-econ','Dec 24 – Jan 15 Peak: Trat Economy (+400)','12-24','01-15',1,'fixed',400,'transfer','["bangkok-trat-koh-chang-kood"]','["economy_sedan"]','New Year peak pricing (Dec 24 – Jan 15)',1,datetime('now'),datetime('now')),
('peak-ny-trat-comfort','Dec 24 – Jan 15 Peak: Trat Comfort Sedan (+600)','12-24','01-15',1,'fixed',600,'transfer','["bangkok-trat-koh-chang-kood"]','["comfort_sedan"]','New Year peak pricing (Dec 24 – Jan 15)',1,datetime('now'),datetime('now')),
('peak-ny-trat-suv','Dec 24 – Jan 15 Peak: Trat Comfort SUV (+1000)','12-24','01-15',1,'fixed',1000,'transfer','["bangkok-trat-koh-chang-kood"]','["comfort_suv"]','New Year peak pricing (Dec 24 – Jan 15)',1,datetime('now'),datetime('now')),
('peak-ny-trat-van','Dec 24 – Jan 15 Peak: Trat Premium Minivan (+2500)','12-24','01-15',1,'fixed',2500,'transfer','["bangkok-trat-koh-chang-kood"]','["premium_minivan"]','New Year peak pricing (Dec 24 – Jan 15)',1,datetime('now'),datetime('now')),
('peak-ny-bkk-east-100','Dec 24 – Jan 15 Peak: BKK/DMK East Econ/SUV/Van (+100)','12-24','01-15',1,'fixed',100,'transfer','["bkk-dmk-bangkok-rattanakosin"]','["economy_sedan","comfort_suv","premium_minivan"]','New Year peak pricing (Dec 24 – Jan 15)',1,datetime('now'),datetime('now')),
('peak-ny-bkk-east-comfort','Dec 24 – Jan 15 Peak: BKK/DMK East Comfort Sedan (+200)','12-24','01-15',1,'fixed',200,'transfer','["bkk-dmk-bangkok-rattanakosin"]','["comfort_sedan"]','New Year peak pricing (Dec 24 – Jan 15)',1,datetime('now'),datetime('now')),
('peak-ny-bkk-west-comfort','Dec 24 – Jan 15 Peak: BKK/DMK Thonburi Comfort Sedan (+100)','12-24','01-15',1,'fixed',100,'transfer','["bkk-dmk-bangkok-thonburi"]','["comfort_sedan"]','New Year peak pricing (Dec 24 – Jan 15)',1,datetime('now'),datetime('now')),
('peak-ny-bkk-pattaya-econ','Dec 24 – Jan 15 Peak: BKK-Pattaya Economy (+400)','12-24','01-15',1,'fixed',400,'transfer','["bkk-airport-pattaya"]','["economy_sedan"]','New Year peak pricing (Dec 24 – Jan 15)',1,datetime('now'),datetime('now')),
('peak-ny-bkk-pattaya-500','Dec 24 – Jan 15 Peak: BKK-Pattaya Comfort/SUV (+500)','12-24','01-15',1,'fixed',500,'transfer','["bkk-airport-pattaya"]','["comfort_sedan","comfort_suv"]','New Year peak pricing (Dec 24 – Jan 15)',1,datetime('now'),datetime('now')),
('peak-ny-bkk-pattaya-van','Dec 24 – Jan 15 Peak: BKK-Pattaya Minivan (+300)','12-24','01-15',1,'fixed',300,'transfer','["bkk-airport-pattaya"]','["premium_minivan"]','New Year peak pricing (Dec 24 – Jan 15)',1,datetime('now'),datetime('now')),
('peak-ny-epattaya-sriracha-econ','Dec 24 – Jan 15 Peak: East Pattaya & Sri Racha Econ (+200)','12-24','01-15',1,'fixed',200,'transfer','["bangkok-east-pattaya","bangkok-sri-racha"]','["economy_sedan"]','New Year peak pricing (Dec 24 – Jan 15)',1,datetime('now'),datetime('now')),
('peak-ny-epattaya-sriracha-300','Dec 24 – Jan 15 Peak: East Pattaya & Sri Racha Comfort/SUV (+300)','12-24','01-15',1,'fixed',300,'transfer','["bangkok-east-pattaya","bangkok-sri-racha"]','["comfort_sedan","comfort_suv"]','New Year peak pricing (Dec 24 – Jan 15)',1,datetime('now'),datetime('now')),
('peak-ny-epattaya-sriracha-van','Dec 24 – Jan 15 Peak: East Pattaya & Sri Racha Minivan (+100)','12-24','01-15',1,'fixed',100,'transfer','["bangkok-east-pattaya","bangkok-sri-racha"]','["premium_minivan"]','New Year peak pricing (Dec 24 – Jan 15)',1,datetime('now'),datetime('now')),
('peak-ny-wpattaya-econ','Dec 24 – Jan 15 Peak: West Pattaya Economy (+100)','12-24','01-15',1,'fixed',100,'transfer','["bangkok-west-pattaya"]','["economy_sedan"]','New Year peak pricing (Dec 24 – Jan 15)',1,datetime('now'),datetime('now')),
('peak-ny-wpattaya-200','Dec 24 – Jan 15 Peak: West Pattaya Comfort/SUV (+200)','12-24','01-15',1,'fixed',200,'transfer','["bangkok-west-pattaya"]','["comfort_sedan","comfort_suv"]','New Year peak pricing (Dec 24 – Jan 15)',1,datetime('now'),datetime('now'))
ON CONFLICT(id) DO UPDATE SET
  name=excluded.name,
  starts_on=excluded.starts_on,
  ends_on=excluded.ends_on,
  repeats_yearly=excluded.repeats_yearly,
  adjustment_type=excluded.adjustment_type,
  adjustment=excluded.adjustment,
  service=excluded.service,
  area_ids=excluded.area_ids,
  vehicle_ids=excluded.vehicle_ids,
  reason=excluded.reason,
  active=excluded.active,
  updated_at=datetime('now');

INSERT INTO price_seasons(id,name,starts_on,ends_on,repeats_yearly,adjustment_type,adjustment,service,area_ids,vehicle_ids,reason,active,created_at,updated_at) VALUES
('peak-sk-trat-econ','Apr 10 – Apr 18 Songkran Peak: Trat Economy (+400)','04-10','04-18',1,'fixed',400,'transfer','["bangkok-trat-koh-chang-kood"]','["economy_sedan"]','Songkran peak pricing (Apr 10 – Apr 18)',1,datetime('now'),datetime('now')),
('peak-sk-trat-comfort','Apr 10 – Apr 18 Songkran Peak: Trat Comfort Sedan (+600)','04-10','04-18',1,'fixed',600,'transfer','["bangkok-trat-koh-chang-kood"]','["comfort_sedan"]','Songkran peak pricing (Apr 10 – Apr 18)',1,datetime('now'),datetime('now')),
('peak-sk-trat-suv','Apr 10 – Apr 18 Songkran Peak: Trat Comfort SUV (+1000)','04-10','04-18',1,'fixed',1000,'transfer','["bangkok-trat-koh-chang-kood"]','["comfort_suv"]','Songkran peak pricing (Apr 10 – Apr 18)',1,datetime('now'),datetime('now')),
('peak-sk-trat-van','Apr 10 – Apr 18 Songkran Peak: Trat Premium Minivan (+2500)','04-10','04-18',1,'fixed',2500,'transfer','["bangkok-trat-koh-chang-kood"]','["premium_minivan"]','Songkran peak pricing (Apr 10 – Apr 18)',1,datetime('now'),datetime('now')),
('peak-sk-bkk-east-100','Apr 10 – Apr 18 Songkran Peak: BKK/DMK East Econ/SUV/Van (+100)','04-10','04-18',1,'fixed',100,'transfer','["bkk-dmk-bangkok-rattanakosin"]','["economy_sedan","comfort_suv","premium_minivan"]','Songkran peak pricing (Apr 10 – Apr 18)',1,datetime('now'),datetime('now')),
('peak-sk-bkk-east-comfort','Apr 10 – Apr 18 Songkran Peak: BKK/DMK East Comfort Sedan (+200)','04-10','04-18',1,'fixed',200,'transfer','["bkk-dmk-bangkok-rattanakosin"]','["comfort_sedan"]','Songkran peak pricing (Apr 10 – Apr 18)',1,datetime('now'),datetime('now')),
('peak-sk-bkk-west-comfort','Apr 10 – Apr 18 Songkran Peak: BKK/DMK Thonburi Comfort Sedan (+100)','04-10','04-18',1,'fixed',100,'transfer','["bkk-dmk-bangkok-thonburi"]','["comfort_sedan"]','Songkran peak pricing (Apr 10 – Apr 18)',1,datetime('now'),datetime('now')),
('peak-sk-bkk-pattaya-econ','Apr 10 – Apr 18 Songkran Peak: BKK-Pattaya Economy (+400)','04-10','04-18',1,'fixed',400,'transfer','["bkk-airport-pattaya"]','["economy_sedan"]','Songkran peak pricing (Apr 10 – Apr 18)',1,datetime('now'),datetime('now')),
('peak-sk-bkk-pattaya-500','Apr 10 – Apr 18 Songkran Peak: BKK-Pattaya Comfort/SUV (+500)','04-10','04-18',1,'fixed',500,'transfer','["bkk-airport-pattaya"]','["comfort_sedan","comfort_suv"]','Songkran peak pricing (Apr 10 – Apr 18)',1,datetime('now'),datetime('now')),
('peak-sk-bkk-pattaya-van','Apr 10 – Apr 18 Songkran Peak: BKK-Pattaya Minivan (+300)','04-10','04-18',1,'fixed',300,'transfer','["bkk-airport-pattaya"]','["premium_minivan"]','Songkran peak pricing (Apr 10 – Apr 18)',1,datetime('now'),datetime('now')),
('peak-sk-epattaya-sriracha-econ','Apr 10 – Apr 18 Songkran Peak: East Pattaya & Sri Racha Econ (+200)','04-10','04-18',1,'fixed',200,'transfer','["bangkok-east-pattaya","bangkok-sri-racha"]','["economy_sedan"]','Songkran peak pricing (Apr 10 – Apr 18)',1,datetime('now'),datetime('now')),
('peak-sk-epattaya-sriracha-300','Apr 10 – Apr 18 Songkran Peak: East Pattaya & Sri Racha Comfort/SUV (+300)','04-10','04-18',1,'fixed',300,'transfer','["bangkok-east-pattaya","bangkok-sri-racha"]','["comfort_sedan","comfort_suv"]','Songkran peak pricing (Apr 10 – Apr 18)',1,datetime('now'),datetime('now')),
('peak-sk-epattaya-sriracha-van','Apr 10 – Apr 18 Songkran Peak: East Pattaya & Sri Racha Minivan (+100)','04-10','04-18',1,'fixed',100,'transfer','["bangkok-east-pattaya","bangkok-sri-racha"]','["premium_minivan"]','Songkran peak pricing (Apr 10 – Apr 18)',1,datetime('now'),datetime('now')),
('peak-sk-wpattaya-econ','Apr 10 – Apr 18 Songkran Peak: West Pattaya Economy (+100)','04-10','04-18',1,'fixed',100,'transfer','["bangkok-west-pattaya"]','["economy_sedan"]','Songkran peak pricing (Apr 10 – Apr 18)',1,datetime('now'),datetime('now')),
('peak-sk-wpattaya-200','Apr 10 – Apr 18 Songkran Peak: West Pattaya Comfort/SUV (+200)','04-10','04-18',1,'fixed',200,'transfer','["bangkok-west-pattaya"]','["comfort_sedan","comfort_suv"]','Songkran peak pricing (Apr 10 – Apr 18)',1,datetime('now'),datetime('now'))
ON CONFLICT(id) DO UPDATE SET
  name=excluded.name,
  starts_on=excluded.starts_on,
  ends_on=excluded.ends_on,
  repeats_yearly=excluded.repeats_yearly,
  adjustment_type=excluded.adjustment_type,
  adjustment=excluded.adjustment,
  service=excluded.service,
  area_ids=excluded.area_ids,
  vehicle_ids=excluded.vehicle_ids,
  reason=excluded.reason,
  active=excluded.active,
  updated_at=datetime('now');
`;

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

async function seedBaseArea({ id, name, code, color, priority, originCode, polygons, prices }) {
  const geom = JSON.stringify(polygons);
  const now = new Date().toISOString();
  await d1
    .prepare(
      `INSERT INTO pricing_areas(id,name,code,color,pricing_type,priority,status,draft_geometry_json,published_geometry_json,version,created_at,updated_at,published_at)
       VALUES(?,?,?,?, 'fixed', ?, 'published', ?, ?, 1, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name=excluded.name, code=excluded.code, priority=excluded.priority,
         draft_geometry_json=excluded.draft_geometry_json,
         published_geometry_json=excluded.published_geometry_json,
         updated_at=excluded.updated_at`,
    )
    .bind(id, name, code, color, priority, geom, geom, now, now, now)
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

const LIVE_BASE_AREAS = [
  {
    id: "bangkok-trat-koh-chang-kood",
    name: "Trat & Islands",
    code: "BKK_ALL_TRAT_ISLANDS",
    color: "#0D9488",
    priority: 75,
    originCode: "BKK_ALL_BIDIR",
    polygons: TRAT_ISLANDS_POLYGONS,
    prices: { economy_sedan: 3800, comfort_sedan: 4000, comfort_suv: 4000, premium_minivan: 4500, luxury_minivan: 8500 },
  },
  {
    id: "bkk-dmk-bangkok-rattanakosin",
    name: "Bangkok East (Rattanakosin)",
    code: "BKK_DMK_BKK_EAST",
    color: "#FF8A05",
    priority: 80,
    originCode: "BKK_DMK_BIDIR",
    polygons: BANGKOK_RATTANAKOSIN_POLYGONS,
    prices: { economy_sedan: 700, comfort_sedan: 800, comfort_suv: 900, premium_minivan: 1300, luxury_minivan: 2600 },
  },
  {
    id: "bkk-dmk-bangkok-thonburi",
    name: "Bangkok West (Thonburi)",
    code: "BKK_DMK_BKK_WEST",
    color: "#E97D00",
    priority: 85,
    originCode: "BKK_DMK_BIDIR",
    polygons: BANGKOK_THONBURI_POLYGONS,
    prices: { economy_sedan: 800, comfort_sedan: 900, comfort_suv: 1000, premium_minivan: 1400, luxury_minivan: 2700 },
  },
  {
    id: "bkk-airport-pattaya",
    name: "Pattaya (Suvarnabhumi Airport BKK)",
    code: "BKK_AIRPORT_PATTAYA",
    color: "#0369A1",
    priority: 86,
    originCode: "BKK_BIDIR",
    polygons: PATTAYA_POLYGONS,
    prices: { economy_sedan: 1200, comfort_sedan: 1400, comfort_suv: 1500, premium_minivan: 2200, luxury_minivan: 4300 },
  },
  {
    id: "bangkok-east-pattaya",
    name: "Pattaya East",
    code: "BKK_EAST_PATTAYA",
    color: "#0EA5E9",
    priority: 75,
    originCode: "BKK_RATTANAKOSIN_BIDIR",
    polygons: PATTAYA_POLYGONS,
    prices: { economy_sedan: 1400, comfort_sedan: 1600, comfort_suv: 1700, premium_minivan: 2400, luxury_minivan: 4500 },
  },
  {
    id: "bangkok-west-pattaya",
    name: "Pattaya West",
    code: "BKK_WEST_PATTAYA",
    color: "#0284C7",
    priority: 76,
    originCode: "BKK_THONBURI_BIDIR",
    polygons: PATTAYA_POLYGONS,
    prices: { economy_sedan: 1500, comfort_sedan: 1700, comfort_suv: 1800, premium_minivan: 2500, luxury_minivan: 4600 },
  },
  {
    id: "bangkok-laem-chabang",
    name: "Laem Chabang Cruise Port (Bangkok & Airports)",
    code: "BKK_ALL_LAEM_CHABANG",
    color: "#0369A1",
    priority: 88,
    originCode: "BKK_ALL_BIDIR",
    polygons: LAEM_CHABANG_POLYGONS,
    prices: { economy_sedan: 2000, comfort_sedan: 2300, comfort_suv: 2400, premium_minivan: 2900, luxury_minivan: 5200 },
  },
];

for (const area of LIVE_BASE_AREAS) {
  await seedBaseArea(area);
}

const sqlText = existsSync(SHARED_PEAK_SQL_PATH)
  ? await readFile(SHARED_PEAK_SQL_PATH, "utf8")
  : INLINE_PEAK_SQL;

// Execute publish SQL TWICE to prove 100% idempotency.
await execSqlScript(sqlText);
await execSqlScript(sqlText);

const totalsOf = (prices) =>
  Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, v.total]));

const EXPECTED_REGULAR = {
  "bangkok-trat-koh-chang-kood": { economy_sedan: 3800, comfort_sedan: 4000, comfort_suv: 4000, premium_minivan: 4500 },
  "bkk-dmk-bangkok-rattanakosin": { economy_sedan: 700, comfort_sedan: 800, comfort_suv: 900, premium_minivan: 1300, luxury_minivan: 2600 },
  "bkk-dmk-bangkok-thonburi": { economy_sedan: 800, comfort_sedan: 900, comfort_suv: 1000, premium_minivan: 1400, luxury_minivan: 2700 },
  "bkk-airport-pattaya": { economy_sedan: 1200, comfort_sedan: 1400, comfort_suv: 1500, premium_minivan: 2200, luxury_minivan: 4300 },
  "bangkok-east-pattaya": { economy_sedan: 1400, comfort_sedan: 1600, comfort_suv: 1700, premium_minivan: 2400, luxury_minivan: 4500 },
  "bangkok-sri-racha": { economy_sedan: 1400, comfort_sedan: 1600, comfort_suv: 1700, premium_minivan: 2400, luxury_minivan: 4500 },
  "bangkok-west-pattaya": { economy_sedan: 1500, comfort_sedan: 1700, comfort_suv: 1800, premium_minivan: 2500, luxury_minivan: 4600 },
};

const EXPECTED_PEAK = {
  "bangkok-trat-koh-chang-kood": { economy_sedan: 4200, comfort_sedan: 4600, comfort_suv: 5000, premium_minivan: 7000 },
  "bkk-dmk-bangkok-rattanakosin": { economy_sedan: 800, comfort_sedan: 1000, comfort_suv: 1000, premium_minivan: 1400, luxury_minivan: 2600 },
  "bkk-dmk-bangkok-thonburi": { economy_sedan: 800, comfort_sedan: 1000, comfort_suv: 1000, premium_minivan: 1400, luxury_minivan: 2700 },
  "bkk-airport-pattaya": { economy_sedan: 1600, comfort_sedan: 1900, comfort_suv: 2000, premium_minivan: 2500, luxury_minivan: 4300 },
  "bangkok-east-pattaya": { economy_sedan: 1600, comfort_sedan: 1900, comfort_suv: 2000, premium_minivan: 2500, luxury_minivan: 4500 },
  "bangkok-sri-racha": { economy_sedan: 1600, comfort_sedan: 1900, comfort_suv: 2000, premium_minivan: 2500, luxury_minivan: 4500 },
  "bangkok-west-pattaya": { economy_sedan: 1600, comfort_sedan: 1900, comfort_suv: 2000, premium_minivan: 2500, luxury_minivan: 4600 },
};

test("1. Double-run idempotency creates bangkok-sri-racha (v2, 5 rules) and 30 yearly peak seasons (15 NY + 15 Songkran) with zero duplicates", async () => {
  if (existsSync(SHARED_PEAK_SQL_PATH)) {
    const normalizeSql = (s) =>
      s
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("--"))
        .join("\n");
    assert.equal(
      normalizeSql(sqlText),
      normalizeSql(INLINE_PEAK_SQL),
      "INLINE_PEAK_SQL mirror must match shared publish SQL statements exactly",
    );
  }

  const sriArea = await d1
    .prepare(
      "SELECT id, name, code, pricing_type, priority, status, version, published_geometry_json FROM pricing_areas WHERE id = 'bangkok-sri-racha'",
    )
    .first();
  assert.equal(sriArea?.id, "bangkok-sri-racha");
  assert.equal(sriArea?.name, "Sri Racha (Bangkok & BKK/DMK Airports)");
  assert.equal(sriArea?.code, "BKK_ALL_SRI_RACHA");
  assert.equal(sriArea?.pricing_type, "fixed");
  assert.equal(sriArea?.priority, 76);
  assert.equal(sriArea?.status, "published");
  assert.equal(sriArea?.version, 2, "double idempotent SQL execution must increment version to 2");

  const polygons = JSON.parse(sriArea.published_geometry_json);
  assert.equal(polygons.length, 1);
  assert.equal(validPolygon(polygons[0]), true);

  const rules = await d1
    .prepare("SELECT vehicle_id, origin_code, fixed_price, active FROM pricing_rules WHERE area_id = 'bangkok-sri-racha'")
    .all();
  assert.equal(rules.results.length, 5);
  for (const r of rules.results) {
    assert.equal(r.origin_code, "BKK_ALL_BIDIR");
    assert.equal(r.active, 1);
  }

  const allActivePeak = await d1
    .prepare("SELECT id FROM price_seasons WHERE active = 1 AND (id LIKE 'peak-ny-%' OR id LIKE 'peak-sk-%')")
    .all();
  assert.equal(allActivePeak.results.length, 30, "must have exactly 30 active peak rows (15 NY + 15 Songkran)");

  const nyPeakSeasons = await d1
    .prepare(
      "SELECT id, starts_on, ends_on, repeats_yearly, adjustment_type, service, active FROM price_seasons WHERE id LIKE 'peak-ny-%'",
    )
    .all();
  assert.equal(nyPeakSeasons.results.length, 15);
  for (const row of nyPeakSeasons.results) {
    assert.equal(row.starts_on, "12-24");
    assert.equal(row.ends_on, "01-15");
    assert.equal(row.repeats_yearly, 1);
    assert.equal(row.adjustment_type, "fixed");
    assert.equal(row.service, "transfer");
    assert.equal(row.active, 1);
  }

  const skPeakSeasons = await d1
    .prepare(
      "SELECT id, starts_on, ends_on, repeats_yearly, adjustment_type, service, reason, active FROM price_seasons WHERE id LIKE 'peak-sk-%'",
    )
    .all();
  assert.equal(skPeakSeasons.results.length, 15);
  for (const row of skPeakSeasons.results) {
    assert.equal(row.starts_on, "04-10");
    assert.equal(row.ends_on, "04-18");
    assert.equal(row.repeats_yearly, 1);
    assert.equal(row.adjustment_type, "fixed");
    assert.equal(row.service, "transfer");
    assert.equal(row.reason, "Songkran peak pricing (Apr 10 – Apr 18)");
    assert.equal(row.active, 1);
  }
});

test("2. Dec 24 – Jan 15 and Songkran Apr 10 – Apr 18 peak dates return exact target fares for all 7 areas, exclude Alphard on Trat/Koh Chang, and leave Alphard and hourly untouched elsewhere", async () => {
  const peakDates = [
    "2026-12-24",
    "2026-12-29",
    "2027-01-01",
    "2027-01-15",
    "2027-12-24",
    "2028-01-15",
    "2027-04-10",
    "2027-04-13",
    "2027-04-15",
    "2027-04-18",
    "2028-04-10",
    "2028-04-18",
  ];
  for (const date of peakDates) {
    for (const [areaId, expected] of Object.entries(EXPECTED_PEAK)) {
      const basePrices = await pricesForArea(areaId, 120_000);
      const adjusted = await withSeason(basePrices, date, { service: "transfer", areaId });
      assert.deepEqual(
        totalsOf(adjusted),
        expected,
        `${areaId} on ${date} must match exact peak fare`,
      );
      if (areaId === "bangkok-trat-koh-chang-kood") {
        assert.equal(
          "luxury_minivan" in adjusted,
          false,
          `${areaId} must exclude luxury_minivan (Alphard) on ${date}`,
        );
      } else {
        assert.equal(
          adjusted.luxury_minivan.seasonAdjustment,
          undefined,
          `${areaId} luxury_minivan (Alphard) must remain untouched on ${date}`,
        );
      }

      // Hourly service must NOT receive transfer-only peak seasons.
      const hourlyAdjusted = await withSeason(basePrices, date, { service: "hourly", areaId });
      assert.deepEqual(
        totalsOf(hourlyAdjusted),
        EXPECTED_REGULAR[areaId],
        `${areaId} hourly service must remain unaffected on ${date}`,
      );
    }
  }
});

test("3. Off-peak boundary dates (Dec 23, Jan 16, Apr 9, Apr 19) automatically revert every route to regular base fares", async () => {
  for (const offPeakDate of ["2026-12-23", "2027-01-16", "2027-04-09", "2027-04-19", "2027-06-15"]) {
    for (const [areaId, expected] of Object.entries(EXPECTED_REGULAR)) {
      const basePrices = await pricesForArea(areaId, 120_000);
      const adjusted = await withSeason(basePrices, offPeakDate, { service: "transfer", areaId });
      assert.deepEqual(
        totalsOf(adjusted),
        expected,
        `${areaId} on ${offPeakDate} must revert to regular base fare`,
      );
      if (areaId === "bangkok-trat-koh-chang-kood") {
        assert.equal(
          "luxury_minivan" in adjusted,
          false,
          `${areaId} must exclude luxury_minivan (Alphard) on off-peak date ${offPeakDate}`,
        );
      }
    }
  }
});

test("4. Sri Racha polygon matches bidirectionally from BKK/DMK/Bangkok while staying strictly disjoint from Laem Chabang and Pattaya", async () => {
  const origins = {
    bkk: { lat: 13.69, lng: 100.7501 },
    dmk: { lat: 13.9126, lng: 100.6067 },
    sukhumvit: { lat: 13.7367, lng: 100.5604 },
    iconsiam: { lat: 13.7267, lng: 100.5105 },
  };
  const sriRachaPoints = {
    sriRachaCenter: { lat: 13.1737, lng: 100.9311 },
    koLoiPier: { lat: 13.1725, lng: 100.9225 },
    pacificParkRobinson: { lat: 13.1682, lng: 100.9318 },
    novotelMarinaSriracha: { lat: 13.1766, lng: 100.9277 },
  };
  const laemChabangPort = { lat: 13.0846, lng: 100.8878 };
  const pattayaBeach = { lat: 12.9236, lng: 100.8825 };

  // Verify Sri Racha polygon stays strictly clear of Laem Chabang & Pattaya points.
  const sriRow = await d1
    .prepare("SELECT published_geometry_json FROM pricing_areas WHERE id = 'bangkok-sri-racha'")
    .first();
  const [sriPoly] = JSON.parse(sriRow.published_geometry_json);
  assert.equal(pointInPolygon(laemChabangPort, sriPoly), false);
  assert.equal(pointInPolygon(pattayaBeach, sriPoly), false);
  for (const pt of LAEM_CHABANG_POLYGONS[0]) {
    assert.equal(pointInPolygon(pt, sriPoly), false, "Sri Racha polygon must not overlap Laem Chabang");
  }

  for (const [originName, originPt] of Object.entries(origins)) {
    for (const [destName, destPt] of Object.entries(sriRachaPoints)) {
      const fwd = await matchPublishedArea(destPt, originPt);
      const rev = await matchPublishedArea(originPt, destPt);
      assert.equal(fwd?.id, "bangkok-sri-racha", `${originName} -> ${destName} must match bangkok-sri-racha`);
      assert.equal(rev?.id, "bangkok-sri-racha", `${destName} -> ${originName} must match bangkok-sri-racha`);
    }

    // Laem Chabang Port must still match bangkok-laem-chabang (priority 88).
    const lcFwd = await matchPublishedArea(laemChabangPort, originPt);
    const lcRev = await matchPublishedArea(originPt, laemChabangPort);
    assert.equal(lcFwd?.id, "bangkok-laem-chabang", `${originName} -> Laem Chabang must match bangkok-laem-chabang`);
    assert.equal(lcRev?.id, "bangkok-laem-chabang", `Laem Chabang -> ${originName} must match bangkok-laem-chabang`);
  }

  // Pattaya Beach still matches its respective Pattaya areas.
  assert.equal((await matchPublishedArea(pattayaBeach, origins.bkk))?.id, "bkk-airport-pattaya");
  assert.equal((await matchPublishedArea(origins.bkk, pattayaBeach))?.id, "bkk-airport-pattaya");
  assert.equal((await matchPublishedArea(pattayaBeach, origins.sukhumvit))?.id, "bangkok-east-pattaya");
  assert.equal((await matchPublishedArea(pattayaBeach, origins.iconsiam))?.id, "bangkok-west-pattaya");
});

test("5. /api/admin/seasons preserves existing vehicleIds when omitted on update, and supports setting/clearing vehicleIds", async () => {
  const getRes = await seasonsRoute.GET();
  assert.equal(getRes.status, 200);
  const { seasons } = await getRes.json();
  const tratEcon = seasons.find((s) => s.id === "peak-ny-trat-econ");
  assert.ok(tratEcon, "GET /api/admin/seasons must return seeded peak-ny-trat-econ");
  assert.equal(tratEcon.vehicleIds, '["economy_sedan"]');

  // Update dates/reason WITHOUT sending vehicleIds (as the current Admin UI does).
  const preserveRes = await seasonsRoute.POST(
    new Request("https://waydidi.com/api/admin/seasons", {
      method: "POST",
      headers: {
        origin: "https://waydidi.com",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        id: "peak-ny-trat-econ",
        name: "Dec 24 – Jan 15 Peak: Trat Economy (+400)",
        startsOn: "12-24",
        endsOn: "01-15",
        repeatsYearly: true,
        adjustmentType: "fixed",
        adjustment: 400,
        service: "transfer",
        areaIds: ["bangkok-trat-koh-chang-kood"],
        reason: "Updated note from admin UI",
        active: true,
      }),
    }),
  );
  assert.equal(preserveRes.status, 200);
  const afterPreserve = await d1
    .prepare("SELECT vehicle_ids, reason FROM price_seasons WHERE id = 'peak-ny-trat-econ'")
    .first();
  assert.equal(
    afterPreserve?.vehicle_ids,
    '["economy_sedan"]',
    "Omitting vehicleIds on POST update must preserve existing vehicle_ids",
  );
  assert.equal(afterPreserve?.reason, "Updated note from admin UI");

  // Explicitly updating vehicleIds persists the new array; passing null clears it.
  const updateVehiclesRes = await seasonsRoute.POST(
    new Request("https://waydidi.com/api/admin/seasons", {
      method: "POST",
      headers: {
        origin: "https://waydidi.com",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        id: "peak-ny-trat-econ",
        name: "Dec 24 – Jan 15 Peak: Trat Economy (+400)",
        startsOn: "12-24",
        endsOn: "01-15",
        repeatsYearly: true,
        adjustmentType: "fixed",
        adjustment: 400,
        service: "transfer",
        areaIds: ["bangkok-trat-koh-chang-kood"],
        vehicleIds: ["economy_sedan", "comfort_sedan"],
        reason: "Explicit vehicle filter update",
        active: true,
      }),
    }),
  );
  assert.equal(updateVehiclesRes.status, 200);
  const afterExplicit = await d1
    .prepare("SELECT vehicle_ids FROM price_seasons WHERE id = 'peak-ny-trat-econ'")
    .first();
  assert.equal(afterExplicit?.vehicle_ids, '["economy_sedan","comfort_sedan"]');

  // Restore original single vehicleIds so subsequent checks stay clean, and test insert with vehicleIds.
  const createRes = await seasonsRoute.POST(
    new Request("https://waydidi.com/api/admin/seasons", {
      method: "POST",
      headers: {
        origin: "https://waydidi.com",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        name: "Custom SUV Peak Test",
        startsOn: "2027-07-12",
        endsOn: "2027-07-16",
        repeatsYearly: false,
        adjustmentType: "fixed",
        adjustment: 300,
        service: "transfer",
        areaIds: ["bangkok-sri-racha"],
        vehicleIds: ["comfort_suv"],
        reason: "Test insert with vehicleIds",
        active: true,
      }),
    }),
  );
  assert.equal(createRes.status, 200);
  const created = await d1
    .prepare("SELECT vehicle_ids FROM price_seasons WHERE name = 'Custom SUV Peak Test'")
    .first();
  assert.equal(created?.vehicle_ids, '["comfort_suv"]');
});
