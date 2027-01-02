import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { Miniflare } from "miniflare";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));

const mf = new Miniflare({
  modules: true,
  script: 'export default { fetch() { return new Response("ok"); } }',
  compatibilityDate: "2026-05-15",
  d1Databases: ["DB"],
});
const db = await mf.getD1Database("DB");

const pricingMigration = await readFile(new URL("../drizzle/0004_brown_ricochet.sql", import.meta.url), "utf8");
for (const table of ["pricing_areas", "pricing_rules"]) {
  const sql = pricingMigration.match(new RegExp("CREATE TABLE `" + table + "` \\([\\s\\S]*?\\n\\);"))?.[0];
  assert.ok(sql, `missing table ${table}`);
  await db.prepare(sql).run();
}
await db
  .prepare(
    `CREATE TABLE IF NOT EXISTS hourly_area_rates (
      area_slug TEXT NOT NULL,
      vehicle_id TEXT NOT NULL,
      hourly_rate INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (area_slug, vehicle_id)
    )`,
  )
  .run();
await db
  .prepare(
    `CREATE TABLE IF NOT EXISTS blog_posts (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      excerpt TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      published_at TEXT,
      categories_json TEXT NOT NULL DEFAULT '[]',
      featured INTEGER NOT NULL DEFAULT 0,
      popular_rank INTEGER,
      featured_image TEXT,
      cover_json TEXT NOT NULL DEFAULT '{}',
      route_json TEXT,
      blocks_json TEXT NOT NULL DEFAULT '[]',
      seo_title TEXT,
      seo_description TEXT,
      author TEXT NOT NULL DEFAULT 'Waydidi team',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
  )
  .run();

globalThis.__seoLlmsEnv = { DB: db, MCP_PUBLIC: "0" };

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "seo-llms-cf-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0seo-llms-cf-env";
      },
      load(id) {
        if (id === "\0seo-llms-cf-env") return "export const env = globalThis.__seoLlmsEnv;";
      },
    },
  ],
  server: { middlewareMode: true, hmr: false },
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__seoLlmsEnv;
});

const { renderLlmsTxt, renderLlmsFullTxt, buildLlmsResponse } = await vite.ssrLoadModule("/lib/llms.ts");
const { GET: livePricingGet } = await vite.ssrLoadModule("/app/api/pricing/live/route.ts");
const {
  ORGANIZATION_ID,
  SOCIAL_PROFILES,
  organizationSchema,
  resolveSocialProfiles,
  transferRouteMetaDescription,
  transferRouteSchema,
  transferIndexSchema,
  blogIndexSchemas,
  agenciesServiceSchema,
} = await vite.ssrLoadModule("/components/seo.tsx");

const sampleTransferAreas = [
  {
    id: "area-bkk",
    name: "Bangkok City",
    minPriceThb: 900,
    minPriceMinor: 90000,
    vehicleBaseThb: {
      economy_sedan: 900,
      comfort_sedan: 1200,
      comfort_bmw: 1300,
      comfort_suv: 1300,
      premium_minivan: 1600,
      luxury_minivan: 3200,
    },
  },
  {
    id: "area-pattaya",
    name: "Pattaya",
    minPriceThb: 1500,
    minPriceMinor: 150000,
    vehicleBaseThb: {
      economy_sedan: 1500,
      comfort_suv: 2000,
      premium_minivan: 2500,
    },
  },
];

const sampleHourlyAreas = [
  {
    slug: "bangkok",
    minHourlyRateThb: 300,
    minHourlyRateMinor: 30000,
    hourlyRateThb: {
      economy_sedan: 300,
      comfort_sedan: 350,
      comfort_suv: 400,
      premium_minivan: 450,
      luxury_minivan: 900,
    },
  },
  {
    slug: "phuket",
    minHourlyRateThb: 350,
    minHourlyRateMinor: 35000,
    hourlyRateThb: {
      economy_sedan: 350,
      comfort_suv: 450,
      premium_minivan: 500,
    },
  },
];

const samplePosts = [
  {
    slug: "bangkok-airport-to-pattaya-guide",
    title: "Bangkok Airport to Pattaya Transfer Guide",
    excerpt: "Fixed-fare private car options, travel time, and pickup tips.",
    date: "2026-10-01",
  },
];

test("renderLlmsTxt outputs company facts, fleet, payment methods (no Stripe), policies, live fares, and gates MCP section", () => {
  const withoutMcp = renderLlmsTxt({
    transferAreas: sampleTransferAreas,
    hourlyAreas: sampleHourlyAreas,
    mcpPublic: false,
  });

  assert.match(withoutMcp, /Waydidi Travel/);
  assert.match(withoutMcp, /DBD Registration No\. 16912020130/);
  assert.match(withoutMcp, /Economy Sedan: up to 2 passengers, 2 large suitcases/);
  assert.match(withoutMcp, /Comfort Sedan: up to 3 passengers, 2 large suitcases/);
  assert.doesNotMatch(withoutMcp, /BMW/);
  assert.match(withoutMcp, /Minivan: up to 10 passengers, 8 large suitcases/);
  assert.match(withoutMcp, /Wise/);
  assert.match(withoutMcp, /Revolut/);
  assert.match(withoutMcp, /Thai bank transfer/);
  assert.doesNotMatch(withoutMcp, /Pay in cash/);
  assert.doesNotMatch(withoutMcp, /stripe/i);
  assert.match(withoutMcp, /120 minutes free waiting after actual flight landing/);
  assert.match(withoutMcp, /30 minutes free waiting/);
  assert.match(withoutMcp, /More than 48 hours before pickup/);
  assert.match(withoutMcp, /24–48 hours before pickup.*50%/);
  assert.match(withoutMcp, /Bangkok City: from THB 900/);
  assert.match(withoutMcp, /Pattaya: from THB 1,500/);
  assert.match(withoutMcp, /Bangkok: from THB 300\/hour \(4-hour minimum from THB 1,200\)/);
  assert.match(withoutMcp, /Phuket: from THB 350\/hour \(4-hour minimum from THB 1,400\)/);
  assert.match(withoutMcp, /https:\/\/waydidi\.com\/llms-full\.txt/);

  // MCP section must be omitted when mcpPublic is false
  assert.doesNotMatch(withoutMcp, /Public Read-Only MCP/);
  assert.doesNotMatch(withoutMcp, /https:\/\/waydidi\.com\/mcp/);
  assert.doesNotMatch(withoutMcp, /\/\.well-known\/mcp\.json/);

  const withMcp = renderLlmsTxt({
    transferAreas: sampleTransferAreas,
    hourlyAreas: sampleHourlyAreas,
    mcpPublic: true,
  });
  assert.match(withMcp, /## Public Read-Only MCP/);
  assert.match(withMcp, /https:\/\/waydidi\.com\/mcp/);
  assert.match(withMcp, /https:\/\/waydidi\.com\/\.well-known\/mcp\.json/);
  assert.match(withMcp, /search_places, get_quote, get_booking_link/);
  assert.doesNotMatch(withMcp, /stripe/i);
});

test("renderLlmsFullTxt outputs per-vehicle transfer/hourly tables, travel guides, and respects mcpPublic gating", () => {
  const fullNoMcp = renderLlmsFullTxt({
    transferAreas: sampleTransferAreas,
    hourlyAreas: sampleHourlyAreas,
    posts: samplePosts,
    mcpPublic: false,
  });

  assert.match(fullNoMcp, /\| Transfer Area \| Starting Fare \| Economy Sedan \| Comfort Sedan \| Comfort SUV \| Premium Minivan \| Comfort Van \|/);
  assert.doesNotMatch(fullNoMcp, /BMW/, "stale D1 Comfort BMW rows never reach llms-full.txt");
  assert.match(fullNoMcp, /\| Bangkok City \| THB 900 \| THB 900 \| THB 1,200 \| THB 1,300 \| THB 1,600 \| THB 3,200 \|/);
  assert.match(fullNoMcp, /\| Pattaya \| THB 1,500 \| THB 1,500 \| — \| THB 2,000 \| THB 2,500 \| — \|/);
  assert.match(fullNoMcp, /\| City \| Min \(4h\) \| Starting Rate \| Economy Sedan \| Comfort Sedan \| Comfort SUV \| Premium Minivan \| Comfort Van \|/);
  assert.match(fullNoMcp, /\| Bangkok \| THB 1,200 \| THB 300\/hr \| THB 300\/hr \| THB 350\/hr \| THB 400\/hr \| THB 450\/hr \| THB 900\/hr \|/);
  assert.match(fullNoMcp, /\[Bangkok Airport to Pattaya Transfer Guide\]\(https:\/\/waydidi\.com\/blog\/bangkok-airport-to-pattaya-guide\) — Fixed-fare private car options/);
  assert.doesNotMatch(fullNoMcp, /Public Read-Only MCP/);
  assert.doesNotMatch(fullNoMcp, /stripe/i);

  const fullWithMcp = renderLlmsFullTxt({
    transferAreas: sampleTransferAreas,
    hourlyAreas: sampleHourlyAreas,
    posts: samplePosts,
    mcpPublic: true,
  });
  assert.match(fullWithMcp, /## Public Read-Only MCP/);
});

test("buildLlmsResponse shares live D1 pricing catalog with /api/pricing/live and falls back gracefully without 500", async () => {
  await db
    .prepare(
      "INSERT INTO pricing_areas(id,name,code,status,pricing_type,priority,created_at,updated_at) VALUES('area-bkk','Bangkok Central','BKK','published','fixed',100,'t','t'),('area-manual','Remote Pier','MAN','published','manual',50,'t','t'),('area-draft','Draft Area','DRF','draft','fixed',10,'t','t')",
    )
    .run();
  await db
    .prepare(
      "INSERT INTO pricing_rules(id,area_id,vehicle_id,base_price,fixed_price,included_distance_km,extra_price_per_km,active,updated_at) VALUES('r1','area-bkk','economy_sedan',950,950,0,0,1,'t'),('r2','area-bkk','comfort_suv',1350,1350,0,0,1,'t'),('r-bmw','area-bkk','comfort_bmw',1250,1250,0,0,1,'t'),('r3','area-manual','economy_sedan',5000,5000,0,0,1,'t'),('r4','area-draft','economy_sedan',700,700,0,0,1,'t')",
    )
    .run();
  await db
    .prepare(
      "INSERT INTO hourly_area_rates(area_slug,vehicle_id,hourly_rate,active,sort_order,updated_at) VALUES('bangkok','_area',0,1,1,'t'),('bangkok','economy_sedan',320,1,1,'t'),('bangkok','comfort_bmw',999,1,1,'t'),('krabi','_area',0,0,2,'t'),('krabi','economy_sedan',400,1,2,'t')",
    )
    .run();
  await db
    .prepare(
      "INSERT INTO blog_posts(id,slug,title,excerpt,status,published_at,created_at,updated_at) VALUES('p1','thai-airport-tips','Thai Airport Pickup Tips','Meet your driver smoothly.','published','2026-01-01T00:00:00.000Z','t','t'),('p2','secret-draft','Draft Post','Do not leak.','draft',NULL,'t','t')",
    )
    .run();

  const liveRes = await livePricingGet();
  assert.equal(liveRes.status, 200);
  const liveJson = await liveRes.json();
  assert.equal(liveJson.transferAreas.length, 1);
  assert.equal(liveJson.transferAreas[0].name, "Bangkok Central");
  assert.equal(liveJson.transferAreas[0].minPriceThb, 950);
  assert.equal(liveJson.hourlyAreas.length, 1);
  assert.equal(liveJson.hourlyAreas[0].slug, "bangkok");
  assert.equal(liveJson.hourlyAreas[0].minHourlyRateThb, 320);

  const summaryRes = await buildLlmsResponse("summary", false);
  assert.equal(summaryRes.status, 200);
  assert.equal(summaryRes.headers.get("content-type"), "text/plain; charset=utf-8");
  assert.equal(summaryRes.headers.get("access-control-allow-origin"), "*");
  assert.equal(summaryRes.headers.get("cache-control"), "public, max-age=300, s-maxage=1800");
  assert.equal(summaryRes.headers.has("set-cookie"), false);
  const summaryText = await summaryRes.text();
  assert.match(summaryText, /Bangkok Central: from THB 950/);
  assert.doesNotMatch(summaryText, /Remote Pier/);
  assert.doesNotMatch(summaryText, /Draft Area/);
  assert.match(summaryText, /Bangkok: from THB 320\/hour \(4-hour minimum from THB 1,280\)/);
  assert.doesNotMatch(summaryText, /Krabi: from/);
  // Airport guides are static, so they appear without any live data, and only published guide summaries are listed.
  assert.match(summaryText, /## Thailand Airport Transfer Guides/);
  assert.match(summaryText, /\(https:\/\/waydidi\.com\/airports\)/);
  for (const slug of ["bkk", "dmk", "hkt", "cnx", "kbv", "usm", "utp"]) assert.match(summaryText, new RegExp(`\\(https://waydidi\\.com/airports/${slug}\\)`));
  assert.match(summaryText, /## Flagship Thailand Transfer Guides/);
  assert.match(summaryText, /\[Thai Airport Pickup Tips\]\(https:\/\/waydidi\.com\/blog\/thai-airport-tips\)/);
  assert.doesNotMatch(summaryText, /Draft Post|secret-draft|Do not leak/);
  assert.doesNotMatch(summaryText, /Public Read-Only MCP/);

  const fullRes = await buildLlmsResponse("full", true);
  assert.equal(fullRes.status, 200);
  assert.equal(fullRes.headers.get("content-type"), "text/plain; charset=utf-8");
  assert.equal(fullRes.headers.get("cache-control"), "public, max-age=300, s-maxage=1800");
  const fullText = await fullRes.text();
  assert.match(fullText, /\| Bangkok Central \| THB 950 \| THB 950 \| — \| THB 1,350 \| — \| — \|/);
  assert.doesNotMatch(fullText, /Comfort BMW|THB 1,250|THB 999/);
  assert.match(fullText, /\[Thai Airport Pickup Tips\]\(https:\/\/waydidi\.com\/blog\/thai-airport-tips\)/);
  assert.doesNotMatch(fullText, /Draft Post/);
  assert.match(fullText, /## Public Read-Only MCP/);

  // Graceful fallback when D1 binding is missing/unavailable (must return 200, never 500)
  const savedDb = globalThis.__seoLlmsEnv.DB;
  globalThis.__seoLlmsEnv.DB = null;
  try {
    const fallbackRes = await buildLlmsResponse("full", false);
    assert.equal(fallbackRes.status, 200);
    const fallbackText = await fallbackRes.text();
    assert.match(fallbackText, /Waydidi Travel/);
    assert.match(fallbackText, /Live transfer fare tables are currently unavailable/);
  } finally {
    globalThis.__seoLlmsEnv.DB = savedDb;
  }
});

test("worker serves /llms.txt and /llms-full.txt publicly when MCP_PUBLIC=0, keeps /mcp and /.well-known/mcp.json gated, blocks language prefixes, and obeys maintenance 503", async () => {
  const stubs = {
    "vinext/server/image-optimization":
      "export const DEFAULT_DEVICE_SIZES=[];export const DEFAULT_IMAGE_SIZES=[];export async function handleImageOptimization(){return new Response('image')}",
    "vinext/server/app-router-entry":
      "export default { async fetch(request) { const path = new URL(request.url).pathname; return new Response('rendered:' + path, { headers: { 'content-type': 'text/plain; charset=utf-8' } }); } }",
    "../lib/site-translate": "export async function cachedTranslations(){return new Map()}",
    "../lib/staff-security":
      "export const STAFF_COOKIE='staff';export function readCookie(r){const c=r.headers.get('cookie')||'';const m=c.match(/staff=([a-z]+)/);return m?m[1]:''}export async function staffForToken(db,t){return t==='valid'?{role:'owner'}:null}export function allowedStaffRoute(){return true}",
    "../lib/operations-automation": "export async function runOperationsAutomation(){}",
    "../lib/cee/bot": "export async function runCee(){}",
    "../lib/cee/schedule": "export const WAIT_MS=5000;",
  };
  const realWorkerModules = new Set([
    "../lib/worker-db",
    "../lib/admin-gate",
    "../lib/site",
    "../lib/edge-cache",
    "../lib/language-delivery",
    "../lib/language-html",
    "../lib/language-urls",
    "../lib/maintenance-paths",
  ]);
  const bundled = await build({
    entryPoints: ["worker/index.ts"],
    absWorkingDir: root,
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    external: ["cloudflare:workers", "node:*"],
    plugins: [
      {
        name: "seo-worker-boundaries",
        setup(b) {
          b.onResolve({ filter: /.*/ }, (args) => {
            if (
              args.importer.replaceAll("\\", "/").endsWith("/worker/index.ts") &&
              args.path.startsWith("../lib/") &&
              !realWorkerModules.has(args.path) &&
              !stubs[args.path]
            ) {
              stubs[args.path] = "export default {}";
            }
            return stubs[args.path] ? { path: args.path, namespace: "test-boundary" } : null;
          });
          b.onLoad({ filter: /.*/, namespace: "test-boundary" }, (args) => ({
            contents: stubs[args.path],
            loader: "js",
          }));
        },
      },
    ],
  });

  const workerOff = new Miniflare({
    modules: true,
    script: bundled.outputFiles[0].text,
    compatibilityDate: "2026-05-15",
    compatibilityFlags: ["nodejs_compat"],
    bindings: { PUBLIC_LANGUAGE_URLS: "1", MCP_PUBLIC: "0" },
    d1Databases: ["DB"],
  });
  try {
    const offDb = await workerOff.getD1Database("DB");
    await offDb.prepare("CREATE TABLE site_settings(key TEXT PRIMARY KEY, value TEXT)").run();

    for (const path of ["/llms.txt", "/llms-full.txt"]) {
      const res = await workerOff.dispatchFetch("https://waydidi.com" + path);
      assert.equal(res.status, 200, `${path} should be public even with MCP_PUBLIC=0`);
      assert.equal(await res.text(), "rendered:" + path);
    }

    const mcpRes = await workerOff.dispatchFetch("https://waydidi.com/mcp", { method: "POST", body: "{}" });
    assert.equal(mcpRes.status, 404);
    await mcpRes.text();

    const wellKnownRes = await workerOff.dispatchFetch("https://waydidi.com/.well-known/mcp.json");
    assert.equal(wellKnownRes.status, 404);
    await wellKnownRes.text();

    for (const badLangPath of ["/th/llms.txt", "/th/llms-full.txt", "/zh/llms-full.txt"]) {
      const res = await workerOff.dispatchFetch("https://waydidi.com" + badLangPath);
      assert.equal(res.status, 404, `${badLangPath} must fail closed`);
      await res.text();
    }
  } finally {
    await workerOff.dispose();
  }

  const workerMaintenance = new Miniflare({
    modules: true,
    script: bundled.outputFiles[0].text,
    compatibilityDate: "2026-05-15",
    compatibilityFlags: ["nodejs_compat"],
    bindings: { PUBLIC_LANGUAGE_URLS: "1", MCP_PUBLIC: "1" },
    d1Databases: ["DB"],
  });
  try {
    const mDb = await workerMaintenance.getD1Database("DB");
    await mDb.prepare("CREATE TABLE site_settings(key TEXT PRIMARY KEY, value TEXT)").run();
    await mDb.prepare("INSERT INTO site_settings VALUES('maintenance','on')").run();

    for (const path of ["/llms.txt", "/llms-full.txt", "/.well-known/mcp.json", "/mcp"]) {
      const res = await workerMaintenance.dispatchFetch("https://waydidi.com" + path, {
        headers: { cookie: "staff=valid" },
      });
      assert.equal(res.status, 503, `${path} must return 503 in maintenance even with staff cookie`);
      assert.equal(res.headers.get("retry-after"), "3600");
      assert.equal(res.headers.get("cache-control"), "no-store");
      assert.equal(res.headers.get("access-control-allow-origin"), "*");
      await res.text();
    }
  } finally {
    await workerMaintenance.dispose();
  }
});

test("resolveSocialProfiles and organizationSchema validate https-only profiles, dedupe, and emit Thailand areaServed + DBD identifier", () => {
  assert.deepEqual(resolveSocialProfiles(), SOCIAL_PROFILES);
  assert.equal(SOCIAL_PROFILES.length, 1);
  assert.match(SOCIAL_PROFILES[0], /^https:\/\/www\.tripadvisor\.com\//);

  const merged = resolveSocialProfiles(
    [
      SOCIAL_PROFILES[0],
      "https://www.instagram.com/waydidi.example",
      " https://www.instagram.com/waydidi.example ",
      "https://example.org",
      "https://example.org/",
      "http://insecure.example.com/profile",
      "javascript:alert(1)",
      "data:text/html,hi",
      "https://user:pass@secret.example.com/a",
      "https://bad url.example.com/a",
      "not-a-url",
      "",
    ].join(","),
  );
  assert.deepEqual(merged, [
    SOCIAL_PROFILES[0],
    "https://www.instagram.com/waydidi.example",
    "https://example.org",
  ]);

  const org = organizationSchema("https://www.instagram.com/waydidi.example");
  assert.equal(org["@id"], ORGANIZATION_ID);
  assert.deepEqual(org.areaServed, { "@type": "Country", name: "Thailand" });
  assert.deepEqual(org.identifier, {
    "@type": "PropertyValue",
    propertyID: "DBD Registration No.",
    value: "16912020130",
  });
  assert.deepEqual(org.sameAs, [SOCIAL_PROFILES[0], "https://www.instagram.com/waydidi.example"]);
});

test("transferRouteSchema emits Service + AggregateOffer + per-vehicle Offer + conditional verified AggregateRating", () => {
  const withPricesAndReviews = transferRouteSchema({
    slug: "bkk-airport-to-pattaya",
    fromName: "Suvarnabhumi Airport (BKK)",
    toName: "Pattaya",
    distanceKm: 121,
    durationText: "1h 45min",
    pricesMinor: {
      economy_sedan: 150000,
      comfort_suv: 200000,
      premium_minivan: 250000,
      invalid_zero: 0,
      invalid_neg: -100,
    },
    reviewCount: 14,
    averageRating: 4.9,
  });

  assert.equal(withPricesAndReviews["@type"], "Service");
  assert.equal(withPricesAndReviews.url, "https://waydidi.com/transfers/bkk-airport-to-pattaya");
  assert.deepEqual(withPricesAndReviews.provider, { "@id": ORGANIZATION_ID });
  assert.deepEqual(withPricesAndReviews.areaServed, [
    { "@type": "Place", name: "Suvarnabhumi Airport (BKK)" },
    { "@type": "Place", name: "Pattaya" },
  ]);
  assert.match(withPricesAndReviews.description, /Suvarnabhumi Airport \(BKK\) to Pattaya/);
  assert.match(withPricesAndReviews.description, /121 km/);
  assert.match(withPricesAndReviews.description, /1h 45min/);
  assert.match(withPricesAndReviews.description, /฿1,500/);

  assert.equal(withPricesAndReviews.offers["@type"], "AggregateOffer");
  assert.equal(withPricesAndReviews.offers.priceCurrency, "THB");
  assert.equal(withPricesAndReviews.offers.lowPrice, 1500);
  assert.equal(withPricesAndReviews.offers.highPrice, 2500);
  assert.equal(withPricesAndReviews.offers.offerCount, 3);
  assert.equal(withPricesAndReviews.offers.url, "https://waydidi.com/transfers/bkk-airport-to-pattaya");
  assert.equal(withPricesAndReviews.offers.offers.length, 3);
  assert.deepEqual(withPricesAndReviews.offers.offers[0], {
    "@type": "Offer",
    name: "Economy Sedan",
    description: "Up to 2 passengers and 2 large suitcases",
    priceCurrency: "THB",
    price: 1500,
    availability: "https://schema.org/InStock",
    url: "https://waydidi.com/transfers/bkk-airport-to-pattaya",
    seller: { "@id": ORGANIZATION_ID },
  });

  assert.deepEqual(withPricesAndReviews.aggregateRating, {
    "@type": "AggregateRating",
    ratingValue: 4.9,
    reviewCount: 14,
    bestRating: 5,
    worstRating: 1,
  });

  // Never fabricate offers or aggregateRating when unpriced or 0 reviews
  const unpricedNoReviews = transferRouteSchema({
    slug: "bangkok-to-hua-hin",
    fromName: "Bangkok",
    toName: "Hua Hin",
    distanceKm: 198,
    durationText: "3h",
    pricesMinor: null,
    reviewCount: 0,
    averageRating: null,
  });
  assert.equal("offers" in unpricedNoReviews, false);
  assert.equal("aggregateRating" in unpricedNoReviews, false);
  assert.match(unpricedNoReviews.description, /Bangkok to Hua Hin.*198 km.*3h/);
});

test("transferRouteMetaDescription generates unique route-specific descriptions with starting THB fare or clean fallback", () => {
  const priced = transferRouteMetaDescription({
    fromName: "Suvarnabhumi Airport (BKK)",
    toName: "Pattaya",
    durationText: "1h 45min",
    pricesMinor: { economy_sedan: 150000, comfort_suv: 200000 },
  });
  const unpriced = transferRouteMetaDescription({
    fromName: "Bangkok",
    toName: "Chiang Mai",
    durationText: "9h",
    pricesMinor: null,
  });

  assert.match(priced, /Suvarnabhumi Airport \(BKK\) to Pattaya/);
  assert.match(priced, /1h 45min/);
  assert.match(priced, /฿1,500/);
  assert.match(unpriced, /Bangkok to Chiang Mai/);
  assert.match(unpriced, /9h/);
  assert.doesNotMatch(unpriced, /฿/);
  assert.notEqual(priced, unpriced);
});

test("transferIndexSchema lists every route page as an ItemList with absolute URLs", () => {
  const schema = transferIndexSchema([
    { slug: "bkk-airport-to-pattaya", from: { name: "Suvarnabhumi Airport (BKK)" }, to: { name: "Pattaya" } },
    { slug: "phuket-airport-to-patong", from: { name: "Phuket Airport (HKT)" }, to: { name: "Patong" } },
  ]);
  assert.equal(schema["@context"], "https://schema.org");
  assert.equal(schema["@type"], "ItemList");
  assert.equal(schema.numberOfItems, 2);
  assert.deepEqual(schema.itemListElement.map((i) => [i.position, i.url, i.name]), [
    [1, "https://waydidi.com/transfers/bkk-airport-to-pattaya", "Suvarnabhumi Airport (BKK) to Pattaya"],
    [2, "https://waydidi.com/transfers/phuket-airport-to-patong", "Phuket Airport (HKT) to Patong"],
  ]);
  assert.equal(transferIndexSchema([]).numberOfItems, 0);
});

test("blogIndexSchemas emits BreadcrumbList, Blog and ItemList, and never a Service", () => {
  const schemas = blogIndexSchemas([
    { slug: "suvarnabhumi-airport-to-pattaya", title: "Suvarnabhumi Airport to Pattaya", excerpt: "Fixed fare.", date: "2026-01-01" },
    { slug: "choosing-the-right-car", title: "Choosing the right car" },
  ]);
  assert.deepEqual(schemas.map((s) => s["@type"]), ["BreadcrumbList", "Blog", "ItemList"]);
  const [crumbs, blog, list] = schemas;
  assert.deepEqual(crumbs.itemListElement.map((c) => c.name), ["Home", "Blog"]);
  assert.equal(blog.url, "https://waydidi.com/blog");
  assert.equal(blog.publisher["@id"], "https://waydidi.com/#organization");
  assert.equal(list.numberOfItems, 2);
  assert.equal(list.itemListElement[1].url, "https://waydidi.com/blog/choosing-the-right-car");
  assert.ok(!JSON.stringify(schemas).includes('"Service"'));
  assert.deepEqual(blogIndexSchemas([]).map((s) => s["@type"]), ["BreadcrumbList", "Blog", "ItemList"]);
});

test("agenciesServiceSchema is a Service linked to the Waydidi organization", () => {
  const schema = agenciesServiceSchema();
  assert.equal(schema["@type"], "Service");
  assert.equal(schema.provider["@id"], "https://waydidi.com/#organization");
  assert.equal(schema.url, "https://waydidi.com/agencies");
  assert.equal(schema.areaServed.name, "Thailand");
});

test("renderLlmsTxt lists all seven airport guides and only the guide summaries it is given", () => {
  const text = renderLlmsTxt({
    transferAreas: [],
    hourlyAreas: [],
    mcpPublic: false,
    posts: [{ slug: "choosing-the-right-car", title: "Choosing the right car", excerpt: "x", date: "2026-01-01" }],
  });
  assert.match(text, /## Thailand Airport Transfer Guides/);
  assert.equal((text.match(/\(https:\/\/waydidi\.com\/airports\/[a-z]+\)/g) || []).length, 7);
  assert.match(text, /## Flagship Thailand Transfer Guides\n- \[Choosing the right car\]\(https:\/\/waydidi\.com\/blog\/choosing-the-right-car\)/);
  const without = renderLlmsTxt({ transferAreas: [], hourlyAreas: [], mcpPublic: false });
  assert.doesNotMatch(without, /Flagship Thailand Transfer Guides/);
  assert.match(without, /Thailand Airport Transfer Guides/);
});
