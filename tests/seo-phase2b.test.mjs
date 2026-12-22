import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));

// 1. Miniflare D1 with the real pricing_areas + pricing_rules schema from migrations.
const mf = new Miniflare({
  modules: true,
  script: 'export default { fetch() { return new Response("ok"); } }',
  compatibilityDate: "2026-05-15",
  d1Databases: ["DB"],
});
const db = await mf.getD1Database("DB");
const migration = await readFile(
  new URL("../drizzle/0004_brown_ricochet.sql", import.meta.url),
  "utf8",
);
for (const table of ["pricing_areas", "pricing_rules"]) {
  const sql = migration.match(
    new RegExp("CREATE TABLE `" + table + "` \\([\\s\\S]*?\\n\\);"),
  )?.[0];
  assert.ok(sql, `Missing CREATE TABLE for ${table}`);
  await db.prepare(sql).run();
}

globalThis.__seoPhase2bEnv = {
  DB: db,
  TRANSFER_ROUTE_PAGES: "1",
  PUBLIC_LANGUAGE_URLS: "1",
  PUBLIC_LANGUAGE_CODES: "en,th,zh,ko",
};

// Vite SSR server wired to real D1 for transfer route pricing tests.
const pricingVite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true, hmr: false },
  plugins: [
    {
      name: "seo-phase2b-pricing-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0seo-phase2b-env";
      },
      load(id) {
        if (id === "\0seo-phase2b-env") {
          return "export const env = globalThis.__seoPhase2bEnv;";
        }
      },
    },
  ],
});

// Separate Vite SSR server for app/sitemap.ts with deterministic empty dynamic loaders.
const sitemapVite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true, hmr: false },
  plugins: [
    {
      name: "seo-phase2b-sitemap-boundaries",
      enforce: "pre",
      resolveId(id) {
        const norm = id.replaceAll("\\", "/");
        if (norm === "cloudflare:workers") return "\0s2b-env";
        if (norm === "@/lib/blog-store" || norm.endsWith("/lib/blog-store")) return "\0s2b-blog";
        if (norm === "@/lib/packages" || norm.endsWith("/lib/packages")) return "\0s2b-packages";
        if (norm === "@/lib/promotion-pages" || norm.endsWith("/lib/promotion-pages")) return "\0s2b-promos";
        if (norm === "@/lib/transfer-routes-server" || norm.endsWith("/lib/transfer-routes-server")) return "\0s2b-transfers";
      },
      load(id) {
        if (id === "\0s2b-env") return "export const env = globalThis.__seoPhase2bEnv;";
        if (id === "\0s2b-blog") return "export async function publishedPostSummaries(){ return []; }";
        if (id === "\0s2b-packages") return "export async function listPackages(){ return []; }";
        if (id === "\0s2b-promos") return "export async function publishedPromotionPages(){ return []; }";
        if (id === "\0s2b-transfers") return "export async function publishedTransferRoutes(){ return []; }";
      },
    },
  ],
});

after(async () => {
  await Promise.all([pricingVite.close(), sitemapVite.close(), mf.dispose()]);
  delete globalThis.__seoPhase2bEnv;
});

const { TRANSFER_ROUTES, TRANSFER_CITIES } = await pricingVite.ssrLoadModule("/lib/transfer-routes.ts");
const {
  publishedTransferRoute,
  publishedTransferRoutes,
  resolveTransferRoutePage,
} = await pricingVite.ssrLoadModule("/lib/transfer-routes-server.ts");
const { invalidatePublishedPricingCache } = await pricingVite.ssrLoadModule("/lib/pricing.ts");
const {
  AO_NANG_POLYGONS,
  BAN_PHE_KOH_SAMET_POLYGONS,
} = await pricingVite.ssrLoadModule("/lib/regional-zones-data.ts");
const { edgeTtl } = await pricingVite.ssrLoadModule("/lib/edge-cache.ts");
const {
  activePublicLanguages,
  publicLanguagePath,
  parseLanguagePath,
  languagePath,
  languageAlternates,
} = await pricingVite.ssrLoadModule("/lib/language-urls.ts");
const { renderLlmsTxt, renderLlmsFullTxt } = await pricingVite.ssrLoadModule("/lib/llms.ts");
const { SITE_URL } = await pricingVite.ssrLoadModule("/lib/public-content.ts");
const { default: appSitemap } = await sitemapVite.ssrLoadModule("/app/sitemap.ts");

const EXPECTED_NEW_PAIRS = [
  ["patong-to-ao-nang", "ao-nang-to-patong", 165, 180],
  ["bkk-airport-to-ban-phe-pier", "ban-phe-pier-to-bkk-airport", 185, 165],
  ["bangkok-to-ban-phe-pier", "ban-phe-pier-to-bangkok", 200, 180],
  ["dmk-airport-to-ban-phe-pier", "ban-phe-pier-to-dmk-airport", 220, 195],
  ["bkk-airport-to-ayutthaya", "ayutthaya-to-bkk-airport", 95, 90],
  ["bkk-airport-to-khao-yai", "khao-yai-to-bkk-airport", 190, 180],
  ["dmk-airport-to-khao-yai", "khao-yai-to-dmk-airport", 165, 160],
  ["dmk-airport-to-kanchanaburi", "kanchanaburi-to-dmk-airport", 165, 160],
  ["dmk-airport-to-laem-chabang", "laem-chabang-to-dmk-airport", 145, 130],
  ["dmk-airport-to-rayong", "rayong-to-dmk-airport", 200, 180],
  ["dmk-airport-to-koh-chang-ferry-pier", "koh-chang-ferry-pier-to-dmk-airport", 340, 295],
  ["dmk-airport-to-laem-sok-pier", "laem-sok-pier-to-dmk-airport", 365, 320],
];

test("all Phase 2B TRANSFER_ROUTES exist with unique slugs, valid Thailand coordinates, and no duplicates", () => {
  const slugs = TRANSFER_ROUTES.map((r) => r.slug);
  const slugSet = new Set(slugs);
  assert.equal(slugSet.size, slugs.length, "TRANSFER_ROUTES must not contain duplicate slugs");

  const citySlugs = new Set(TRANSFER_CITIES.map((c) => c.slug));
  const bySlug = new Map(TRANSFER_ROUTES.map((r) => [r.slug, r]));

  for (const route of TRANSFER_ROUTES) {
    assert.notEqual(route.from.slug, route.to.slug, `Self-route not allowed: ${route.slug}`);
    assert.ok(route.distanceMeters > 0, `Positive distance required: ${route.slug}`);
    assert.ok(route.durationMinutes > 0, `Positive duration required: ${route.slug}`);
    for (const point of [route.from, route.to]) {
      assert.ok(
        Number.isFinite(point.lat) && point.lat >= 5 && point.lat <= 21,
        `Invalid Thailand lat for ${point.slug}: ${point.lat}`,
      );
      assert.ok(
        Number.isFinite(point.lng) && point.lng >= 97 && point.lng <= 106,
        `Invalid Thailand lng for ${point.slug}: ${point.lng}`,
      );
      assert.ok(
        citySlugs.has(point.destination),
        `Destination hub missing from TRANSFER_CITIES for ${point.slug}: ${point.destination}`,
      );
    }
  }

  for (const [forward, reverse, km, minutes] of EXPECTED_NEW_PAIRS) {
    const fwd = bySlug.get(forward);
    const rev = bySlug.get(reverse);
    assert.ok(fwd, `Missing Phase 2B forward route: ${forward}`);
    assert.ok(rev, `Missing Phase 2B reverse route: ${reverse}`);
    assert.equal(fwd.distanceMeters, km * 1000, `${forward} distanceMeters`);
    assert.equal(fwd.durationMinutes, minutes, `${forward} durationMinutes`);
    assert.equal(rev.distanceMeters, km * 1000, `${reverse} distanceMeters`);
    assert.equal(rev.durationMinutes, minutes, `${reverse} durationMinutes`);
    assert.equal(fwd.from.slug, rev.to.slug, `${forward} <-> ${reverse} symmetry`);
    assert.equal(fwd.to.slug, rev.from.slug, `${forward} <-> ${reverse} symmetry`);
  }
});

test("patong <-> ao-nang and Bangkok/BKK/DMK <-> Ban Phe price cleanly against real D1 schema/rules and fail closed when unpublished", async () => {
  const aoNangGeo = JSON.stringify(AO_NANG_POLYGONS);
  const banPheGeo = JSON.stringify(BAN_PHE_KOH_SAMET_POLYGONS);

  await db
    .prepare(
      "INSERT INTO pricing_areas(id,name,code,status,pricing_type,priority,published_geometry_json,created_at,updated_at,published_at) VALUES('patong-ao-nang','Patong - Ao Nang','PAN','published','fixed',80,?,'2026-12-01T00:00:00.000Z','2026-12-20T10:00:00.000Z','2026-12-20T10:00:00.000Z')",
    )
    .bind(aoNangGeo)
    .run();

  const panRules = [
    ["pan-sedan", "economy_sedan", 3000],
    ["pan-suv", "comfort_suv", 3600],
    ["pan-van", "premium_minivan", 4200],
  ];
  for (const [id, vehicleId, fixedPrice] of panRules) {
    await db
      .prepare(
        "INSERT INTO pricing_rules(id,area_id,origin_code,vehicle_id,base_price,fixed_price,included_distance_km,extra_price_per_km,active,updated_at) VALUES(?,'patong-ao-nang','PATONG_BIDIR',?,?,?,0,0,1,'2026-12-20T10:00:00.000Z')",
      )
      .bind(id, vehicleId, fixedPrice, fixedPrice)
      .run();
  }

  await db
    .prepare(
      "INSERT INTO pricing_areas(id,name,code,status,pricing_type,priority,published_geometry_json,created_at,updated_at,published_at) VALUES('bangkok-ban-phe-koh-samet','Bangkok - Ban Phe Pier','BKP','published','fixed',80,?,'2026-12-01T00:00:00.000Z','2026-12-21T12:00:00.000Z','2026-12-21T12:00:00.000Z')",
    )
    .bind(banPheGeo)
    .run();

  const banPheRules = [
    ["bkp-sedan", "economy_sedan", 2500],
    ["bkp-suv", "comfort_suv", 3100],
    ["bkp-van", "premium_minivan", 3700],
  ];
  for (const [id, vehicleId, fixedPrice] of banPheRules) {
    await db
      .prepare(
        "INSERT INTO pricing_rules(id,area_id,origin_code,vehicle_id,base_price,fixed_price,included_distance_km,extra_price_per_km,active,updated_at) VALUES(?,'bangkok-ban-phe-koh-samet','BKK_ALL_BIDIR',?,?,?,0,0,1,'2026-12-21T12:00:00.000Z')",
      )
      .bind(id, vehicleId, fixedPrice, fixedPrice)
      .run();
  }

  invalidatePublishedPricingCache();

  // 1. Patong <-> Ao Nang (both directions)
  for (const slug of ["patong-to-ao-nang", "ao-nang-to-patong"]) {
    const priced = await publishedTransferRoute(slug);
    assert.ok(priced, `${slug} must price with live PATONG_BIDIR rules`);
    assert.equal(priced.pricesMinor.economy_sedan, 300000);
    assert.equal(priced.pricesMinor.comfort_suv, 360000);
    assert.equal(priced.pricesMinor.premium_minivan, 420000);
    assert.equal("comfort_bmw" in priced.pricesMinor, false, "BMW must not be sold on Phuket-Krabi routes");
    assert.equal(priced.updatedAt, "2026-12-20T10:00:00.000Z");
  }

  // 2. BKK / Bangkok / DMK <-> Ban Phe Pier (both directions)
  for (const slug of [
    "bkk-airport-to-ban-phe-pier",
    "ban-phe-pier-to-bkk-airport",
    "bangkok-to-ban-phe-pier",
    "ban-phe-pier-to-bangkok",
    "dmk-airport-to-ban-phe-pier",
    "ban-phe-pier-to-dmk-airport",
  ]) {
    const priced = await publishedTransferRoute(slug);
    assert.ok(priced, `${slug} must price with live BKK_ALL_BIDIR rules`);
    assert.equal(priced.pricesMinor.economy_sedan, 250000);
    assert.equal(priced.pricesMinor.comfort_suv, 310000);
    assert.equal(priced.pricesMinor.premium_minivan, 370000);
    assert.equal("comfort_bmw" in priced.pricesMinor, false);
    assert.equal(priced.updatedAt, "2026-12-21T12:00:00.000Z");
  }

  // All 8 priced routes appear in publishedTransferRoutes(), while unconfigured corridors fail closed
  const allPublishedSlugs = new Set((await publishedTransferRoutes()).map((r) => r.slug));
  assert.ok(allPublishedSlugs.has("patong-to-ao-nang"));
  assert.ok(allPublishedSlugs.has("ao-nang-to-patong"));
  assert.ok(allPublishedSlugs.has("bkk-airport-to-ban-phe-pier"));
  assert.ok(allPublishedSlugs.has("bangkok-to-ban-phe-pier"));
  assert.equal(allPublishedSlugs.has("bkk-airport-to-ayutthaya"), false, "Unconfigured route must fail closed");

  // 3. Unpublished areas fail closed immediately after cache invalidation
  await db.prepare("UPDATE pricing_areas SET status='draft' WHERE id IN ('patong-ao-nang','bangkok-ban-phe-koh-samet')").run();
  invalidatePublishedPricingCache();

  for (const slug of [
    "patong-to-ao-nang",
    "ao-nang-to-patong",
    "bkk-airport-to-ban-phe-pier",
    "bangkok-to-ban-phe-pier",
  ]) {
    assert.equal(await publishedTransferRoute(slug), null, `${slug} must fail closed when draft`);
    const resolved = await resolveTransferRoutePage(slug);
    assert.ok(resolved);
    assert.equal(resolved.pricesMinor, null, `${slug} must omit pricesMinor when draft`);
    assert.equal(resolved.indexable, false, `${slug} must be non-indexable when draft`);
  }
});

test("/family-car-seat-transfers and /group-van-transfers are wired into app/sitemap.ts, edgeTtl, publicLanguagePath, and llms.txt", async () => {
  const verticalPaths = ["/family-car-seat-transfers", "/group-van-transfers"];
  const wave1 = activePublicLanguages("en,th,zh,ko");

  // 1. publicLanguagePath & Wave-1 URL helpers
  for (const path of verticalPaths) {
    assert.equal(publicLanguagePath(path), true, `publicLanguagePath(${path}) must be true`);
    assert.deepEqual(parseLanguagePath(path), {
      lang: "en",
      path,
      prefixed: false,
      valid: true,
    });
    for (const lang of ["th", "zh", "ko"]) {
      const prefixed = `/${lang}${path}`;
      assert.equal(languagePath(path, lang), prefixed);
      assert.deepEqual(parseLanguagePath(prefixed), {
        lang,
        path,
        prefixed: true,
        valid: true,
      });
    }
    const alts = languageAlternates(path, SITE_URL, wave1);
    assert.deepEqual(Object.keys(alts), ["en", "th", "zh-Hans", "ko", "x-default"]);
    assert.equal(alts.en, `${SITE_URL}${path}`);
    assert.equal(alts.th, `${SITE_URL}/th${path}`);
    assert.equal(alts["zh-Hans"], `${SITE_URL}/zh${path}`);
    assert.equal(alts.ko, `${SITE_URL}/ko${path}`);
    assert.equal(alts["x-default"], `${SITE_URL}${path}`);
  }

  // 2. edgeTtl: 300s for canonical + Wave-1 localized paths; 0 for subpaths & ref/store params
  for (const path of verticalPaths) {
    assert.equal(edgeTtl(new URL(`${SITE_URL}${path}`)), 300, path);
    for (const lang of ["th", "zh", "ko"]) {
      assert.equal(edgeTtl(new URL(`${SITE_URL}/${lang}${path}`)), 300, `/${lang}${path}`);
    }
    assert.equal(edgeTtl(new URL(`${SITE_URL}${path}/extra`)), 0, `${path}/extra`);
    assert.equal(edgeTtl(new URL(`${SITE_URL}${path}?ref=mint`)), 0, `${path}?ref=mint`);
    assert.equal(edgeTtl(new URL(`${SITE_URL}${path}?store=siam`)), 0, `${path}?store=siam`);
  }

  // 3. app/sitemap.ts with Wave-1 languages enabled
  globalThis.__seoPhase2bEnv.PUBLIC_LANGUAGE_URLS = "1";
  globalThis.__seoPhase2bEnv.PUBLIC_LANGUAGE_CODES = "en,th,zh,ko";
  const entriesWave1 = await appSitemap();
  const urlsWave1 = entriesWave1.map((e) => e.url);
  assert.equal(new Set(urlsWave1).size, urlsWave1.length, "Zero duplicate sitemap URLs");

  for (const path of verticalPaths) {
    for (const expectedUrl of [
      `${SITE_URL}${path}`,
      `${SITE_URL}/th${path}`,
      `${SITE_URL}/zh${path}`,
      `${SITE_URL}/ko${path}`,
    ]) {
      const entry = entriesWave1.find((e) => e.url === expectedUrl);
      assert.ok(entry, `Missing Wave-1 sitemap entry: ${expectedUrl}`);
      assert.deepEqual(Object.keys(entry.alternates?.languages ?? {}), [
        "en",
        "th",
        "zh-Hans",
        "ko",
        "x-default",
      ]);
    }
    assert.equal(
      urlsWave1.includes(`${SITE_URL}/fr${path}`),
      false,
      `Unlaunched language prefix must not appear in sitemap: /fr${path}`,
    );
  }

  // 4. app/sitemap.ts with PUBLIC_LANGUAGE_URLS="0"
  globalThis.__seoPhase2bEnv.PUBLIC_LANGUAGE_URLS = "0";
  const entriesEnOnly = await appSitemap();
  const urlsEnOnly = new Set(entriesEnOnly.map((e) => e.url));
  for (const path of verticalPaths) {
    assert.ok(urlsEnOnly.has(`${SITE_URL}${path}`), `Missing EN sitemap entry: ${path}`);
    assert.equal(urlsEnOnly.has(`${SITE_URL}/th${path}`), false);
  }

  // 5. renderLlmsTxt & renderLlmsFullTxt
  const llmsSummary = renderLlmsTxt({
    transferAreas: [],
    hourlyAreas: [],
    mcpPublic: false,
  });
  const llmsFull = renderLlmsFullTxt({
    transferAreas: [],
    hourlyAreas: [],
    posts: [],
    mcpPublic: false,
  });
  for (const path of verticalPaths) {
    assert.ok(llmsSummary.includes(`${SITE_URL}${path}`), `renderLlmsTxt missing ${path}`);
    assert.ok(llmsFull.includes(`${SITE_URL}${path}`), `renderLlmsFullTxt missing ${path}`);
  }
});
