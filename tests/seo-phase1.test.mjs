import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { Miniflare } from "miniflare";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));

globalThis.__seoPhase1Env = {
  PUBLIC_LANGUAGE_URLS: "1",
  SITEMAP_LANGUAGE_URLS: "1",
  PUBLIC_LANGUAGE_CODES: "en,th,zh,ko",
};

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true, hmr: false },
  plugins: [
    {
      name: "seo-phase1-boundaries",
      enforce: "pre",
      resolveId(id) {
        const norm = id.replaceAll("\\", "/");
        if (norm === "cloudflare:workers") return "\0seo-phase1-env";
        if (norm === "@/lib/blog-store" || norm.endsWith("/lib/blog-store")) return "\0seo-phase1-blog";
        if (norm === "@/lib/packages" || norm.endsWith("/lib/packages")) return "\0seo-phase1-packages";
        if (norm === "@/lib/promotion-pages" || norm.endsWith("/lib/promotion-pages")) return "\0seo-phase1-promotions";
        if (norm === "@/lib/transfer-routes-server" || norm.endsWith("/lib/transfer-routes-server")) return "\0seo-phase1-transfers";
      },
      load(id) {
        if (id === "\0seo-phase1-env") return "export const env = globalThis.__seoPhase1Env;";
        if (id === "\0seo-phase1-blog") {
          return 'export async function publishedPosts(){ return [{ slug: "bangkok-tips", title: "Bangkok Tips", excerpt: "Tips", date: "2026-10-01", categories: ["Guides"] }]; } export const publishedPostSummaries = publishedPosts;';
        }
        if (id === "\0seo-phase1-packages") {
          return 'export async function listPackages(){ return [{ slug: "ayutthaya-day-trip", updatedAt: "2026-10-10T00:00:00.000Z" }]; }';
        }
        if (id === "\0seo-phase1-promotions") {
          return 'export async function publishedPromotionPages(){ return [{ slug: "songkran-2026", updated_at: "2026-10-15T00:00:00.000Z" }]; }';
        }
        if (id === "\0seo-phase1-transfers") {
          return 'export async function publishedTransferRoutes(){ return [{ slug: "bkk-airport-to-pattaya", from: { slug: "bkk-airport", name: "Suvarnabhumi Airport (BKK)", lat: 13.69, lng: 100.7501, destination: "bangkok" }, to: { slug: "pattaya", name: "Pattaya", lat: 12.9346, lng: 100.8836, destination: "pattaya" }, distanceMeters: 125000, durationMinutes: 110, pricesMinor: { economy_sedan: 140000 }, updatedAt: "2026-12-10T09:30:00.000Z" }]; }';
        }
      },
    },
  ],
});

const {
  ORGANIZATION_ID,
  transferRouteMetaTitle,
  transferRouteMetaDescription,
  airportMetaTitle,
  airportMetaDescription,
  sightseeingStopMetaTitle,
  sightseeingStopMetaDescription,
  marketingPageSchemas,
  destinationSchemas,
  reviewsHubServiceSchema,
} = await vite.ssrLoadModule("/components/seo.tsx");
const { homeMetadata } = await vite.ssrLoadModule("/components/home/home-page.tsx");
const { TRANSFER_ROUTES, quoteTransferRoute, groupTransferRoutesByRegion } = await vite.ssrLoadModule("/lib/transfer-routes.ts");
const { AIRPORT_GUIDES, AIRPORT_SLUGS } = await vite.ssrLoadModule("/lib/seo-landing-data.ts");
const { AIRPORT_FREE_WAIT_MINUTES } = await vite.ssrLoadModule("/lib/waiting-policy.ts");
const { CURATED_SIGHTSEEING_STOPS } = await vite.ssrLoadModule("/lib/sightseeing-stops-public.ts");
const { publicPages, destinations, SITE_URL } = await vite.ssrLoadModule("/lib/public-content.ts");
const { SITE_LANGS, activePublicLanguages } = await vite.ssrLoadModule("/lib/site-languages.ts");
const {
  languageAlternates,
  chooseLanguageNavigation,
  resolveClientSiteLang,
} = await vite.ssrLoadModule("/lib/language-urls.ts");
const { languageDelivery } = await vite.ssrLoadModule("/lib/language-delivery.ts");
const { sitemapEntries } = await vite.ssrLoadModule("/lib/sitemap-entries.ts");
const { edgeTtl } = await vite.ssrLoadModule("/lib/edge-cache.ts");
const { default: appSitemap } = await vite.ssrLoadModule("/app/sitemap.ts");

// Bundle localizePublicHtml + real Worker for Miniflare HTMLRewriter & PUBLIC_LANGUAGE_CODES tests.
const htmlBundle = await build({
  absWorkingDir: root,
  stdin: {
    contents: `import { localizePublicHtml } from './lib/language-html';
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const active = url.searchParams.get('codes')?.split(',').filter(Boolean);
    return localizePublicHtml(
      new Response('<html lang="en"><head><title>Private transfer</title><link rel="canonical" href="https://waydidi.com/about"></head><body><h1>Private transfer</h1></body></html>', { headers: { 'content-type': 'text/html' } }),
      { lang: 'th', path: '/about', origin: 'https://waydidi.com', emitAlternates: true, ...(active ? { activeLangs: active } : {}) },
      async () => new Map([['Private transfer', 'รถรับส่ง']])
    );
  }
};`,
    resolveDir: root,
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "browser",
});

const workerStubs = {
  "vinext/server/image-optimization":
    "export const DEFAULT_DEVICE_SIZES=[];export const DEFAULT_IMAGE_SIZES=[];export async function handleImageOptimization(){return new Response('image')}",
  "vinext/server/app-router-entry": `export default {
    async fetch(request) {
      const path = new URL(request.url).pathname;
      return new Response('<html lang="en"><head><title>Private transfer</title></head><body><h1>Private transfer</h1><p>' + path + '</p></body></html>', {
        headers: { 'content-type': 'text/html; charset=utf-8' }
      });
    }
  };`,
  "../lib/site-translate":
    "export async function cachedTranslations(lang){ return new Map([['Private transfer', lang === 'th' ? 'รถรับส่ง' : lang === 'ko' ? '프라이빗 픽업' : '接送']]); }",
  "../lib/staff-security":
    "export const STAFF_COOKIE='staff';export function readCookie(){return '';}export async function staffForToken(){return null;}export function allowedStaffRoute(){return false;}",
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

const workerBundle = await build({
  absWorkingDir: root,
  entryPoints: ["worker/index.ts"],
  bundle: true,
  write: false,
  format: "esm",
  platform: "browser",
  external: ["cloudflare:workers", "node:*"],
  plugins: [
    {
      name: "seo-phase1-worker-boundaries",
      setup(pluginBuild) {
        pluginBuild.onResolve({ filter: /.*/ }, (args) => {
          if (
            args.importer.replaceAll("\\", "/").endsWith("/worker/index.ts") &&
            args.path.startsWith("../lib/") &&
            !realWorkerModules.has(args.path) &&
            !workerStubs[args.path]
          ) {
            workerStubs[args.path] = "export default {};";
          }
          return workerStubs[args.path]
            ? { path: args.path, namespace: "test-boundary" }
            : null;
        });
        pluginBuild.onLoad({ filter: /.*/, namespace: "test-boundary" }, (args) => ({
          contents: workerStubs[args.path],
          loader: "js",
        }));
      },
    },
  ],
});

const htmlMf = new Miniflare({
  modules: true,
  script: htmlBundle.outputFiles[0].text,
  compatibilityDate: "2026-05-15",
});
const workerMf = new Miniflare({
  modules: true,
  script: workerBundle.outputFiles[0].text,
  compatibilityDate: "2026-05-15",
  compatibilityFlags: ["nodejs_compat"],
  bindings: { PUBLIC_LANGUAGE_URLS: "1", SITEMAP_LANGUAGE_URLS: "1", PUBLIC_LANGUAGE_CODES: "en,th,zh,ko" },
  d1Databases: ["DB"],
});
const workerDb = await workerMf.getD1Database("DB");
await workerDb.prepare("CREATE TABLE IF NOT EXISTS site_settings(key TEXT PRIMARY KEY, value TEXT)").run();

after(async () => {
  await htmlMf.dispose();
  await workerMf.dispose();
  await vite.close();
  delete globalThis.__seoPhase1Env;
});

test("homepage metadata title is <= 60 chars and description is 120-155 chars in both layout and homeMetadata", () => {
  const meta = homeMetadata("en");
  assert.equal(typeof meta.title, "string");
  assert.equal(typeof meta.description, "string");
  assert.ok(meta.title.length <= 60, `Homepage title too long (${meta.title.length}): ${meta.title}`);
  assert.ok(
    meta.description.length >= 120 && meta.description.length <= 155,
    `Homepage description out of 120-155 range (${meta.description.length}): ${meta.description}`,
  );

  const layoutSrc = readFileSync(path.join(root, "app", "layout.tsx"), "utf8");
  assert.ok(layoutSrc.includes(meta.title), "app/layout.tsx title must match tightened English homepage title");
  assert.ok(layoutSrc.includes(meta.description), "app/layout.tsx description must match tightened English homepage description");
});

test("transfer route titles (<= 65) and descriptions (<= 160) include real 'From ฿X' only when live prices exist", () => {
  const samplePrices = { economy_sedan: 140000, comfort_suv: 170000, premium_minivan: 240000 };
  for (const route of TRANSFER_ROUTES) {
    const withPriceTitle = transferRouteMetaTitle({
      fromName: route.from.name,
      toName: route.to.name,
      pricesMinor: samplePrices,
    });
    assert.ok(withPriceTitle.length <= 65, `${route.slug} priced title > 65 (${withPriceTitle.length}): ${withPriceTitle}`);
    assert.match(withPriceTitle, /From ฿1,400/, `${route.slug} priced title must include real lowest fare`);
    assert.match(withPriceTitle, /\| Waydidi$/);

    const noPriceTitle = transferRouteMetaTitle({
      fromName: route.from.name,
      toName: route.to.name,
      pricesMinor: null,
    });
    assert.ok(noPriceTitle.length <= 65, `${route.slug} unpriced title > 65 (${noPriceTitle.length}): ${noPriceTitle}`);
    assert.doesNotMatch(noPriceTitle, /฿/, `${route.slug} unpriced title must never invent a fare`);
    assert.match(noPriceTitle, /\| Waydidi$/);

    const withPriceDesc = transferRouteMetaDescription({
      fromName: route.from.name,
      toName: route.to.name,
      durationText: "2h 30min",
      pricesMinor: samplePrices,
    });
    assert.ok(withPriceDesc.length <= 160, `${route.slug} priced desc > 160 (${withPriceDesc.length}): ${withPriceDesc}`);
    assert.match(withPriceDesc, /฿1,400/);

    const noPriceDesc = transferRouteMetaDescription({
      fromName: route.from.name,
      toName: route.to.name,
      durationText: "2h 30min",
      pricesMinor: null,
    });
    assert.ok(noPriceDesc.length <= 160, `${route.slug} unpriced desc > 160 (${noPriceDesc.length}): ${noPriceDesc}`);
    assert.doesNotMatch(noPriceDesc, /฿/, `${route.slug} unpriced desc must never invent a fare`);
  }

  // Zero / invalid prices fail closed (no invented fare)
  const zeroTitle = transferRouteMetaTitle({
    fromName: "Bangkok",
    toName: "Pattaya",
    pricesMinor: { economy_sedan: 0, comfort_suv: -500 },
  });
  assert.doesNotMatch(zeroTitle, /฿/);
});

test("all Thailand airport guides fit <= 60 char titles and <= 155 char descriptions with IATA, gate, comparison, and 120-min wait", () => {
  assert.equal(AIRPORT_GUIDES.length, AIRPORT_SLUGS.length);
  for (const airport of AIRPORT_GUIDES) {
    const title = airportMetaTitle(airport);
    const desc = airportMetaDescription(airport);
    assert.ok(title.length <= 60, `${airport.iata} title > 60 (${title.length}): ${title}`);
    assert.ok(title.includes(airport.iata), `${airport.iata} title missing IATA`);
    assert.ok(title.includes(airport.name), `${airport.iata} title missing airport name`);
    assert.ok(desc.length <= 155, `${airport.iata} desc > 155 (${desc.length}): ${desc}`);
    assert.ok(desc.includes(airport.iata), `${airport.iata} desc missing IATA`);
    assert.ok(desc.includes(airport.meetingGateBadge), `${airport.iata} desc missing meeting gate`);
    assert.match(desc, new RegExp(`${AIRPORT_FREE_WAIT_MINUTES}-min`, "i"), `${airport.iata} desc missing ${AIRPORT_FREE_WAIT_MINUTES}-min wait`);
    assert.match(desc, /Taxi vs\. Grab/i, `${airport.iata} desc missing Taxi vs. Grab comparison`);
  }
});

test("all curated sightseeing stops fit <= 60 char titles and <= 155 char descriptions preserving +฿ fee", () => {
  assert.ok(CURATED_SIGHTSEEING_STOPS.length >= 8);
  for (const stop of CURATED_SIGHTSEEING_STOPS) {
    const expectedFee = `+฿${stop.extraStopFeeThb.toLocaleString("en-US")}`;
    const title = sightseeingStopMetaTitle(stop);
    const desc = sightseeingStopMetaDescription(stop);
    assert.ok(title.length <= 60, `${stop.slug} title > 60 (${title.length}): ${title}`);
    assert.ok(title.includes(expectedFee), `${stop.slug} title missing ${expectedFee}: ${title}`);
    assert.ok(desc.length <= 155, `${stop.slug} desc > 155 (${desc.length}): ${desc}`);
    assert.ok(desc.includes(expectedFee), `${stop.slug} desc missing ${expectedFee}: ${desc}`);
  }
});

test("JSON-LD schemas: FAQPage on /faq, ORGANIZATION_ID link on destinations, fail-closed AggregateRating on /reviews", () => {
  // 1. Public info pages: /faq emits BreadcrumbList + FAQPage; /about emits BreadcrumbList only
  const faqPage = publicPages.find((p) => p.slug === "faq");
  assert.ok(faqPage?.faq?.length);
  const faqSchemas = marketingPageSchemas(faqPage);
  assert.equal(faqSchemas.length, 2);
  assert.equal(faqSchemas[0]["@type"], "BreadcrumbList");
  assert.equal(faqSchemas[1]["@type"], "FAQPage");
  assert.equal(faqSchemas[1].mainEntity.length, faqPage.faq.length);

  const aboutPage = publicPages.find((p) => p.slug === "about");
  const aboutSchemas = marketingPageSchemas(aboutPage);
  assert.equal(aboutSchemas.length, 1);
  assert.equal(aboutSchemas[0]["@type"], "BreadcrumbList");

  // 2. Destination pages: TaxiService.provider links to ORGANIZATION_ID and emits FAQPage when destination has FAQs
  const bangkok = destinations.find((d) => d.slug === "bangkok");
  const bkkSchemas = destinationSchemas(bangkok);
  const bkkService = bkkSchemas.find((s) => s["@type"] === "TaxiService");
  const bkkFaq = bkkSchemas.find((s) => s["@type"] === "FAQPage");
  assert.deepEqual(bkkService?.provider, { "@id": ORGANIZATION_ID });
  assert.ok(bkkFaq, "Bangkok destination must emit FAQPage JSON-LD");
  assert.equal(bkkFaq.mainEntity.length, bangkok.faq.length);

  const phuket = destinations.find((d) => d.slug === "phuket");
  const hktSchemas = destinationSchemas(phuket);
  const hktService = hktSchemas.find((s) => s["@type"] === "TaxiService");
  assert.deepEqual(hktService?.provider, { "@id": ORGANIZATION_ID });
  // Phuket ships a real FAQ array, so it emits FAQPage JSON-LD (while /about still emits none).
  assert.ok(phuket.faq?.length >= 4, "Phuket must ship a real FAQ array");
  const hktFaq = hktSchemas.find((s) => s["@type"] === "FAQPage");
  assert.ok(hktFaq, "Phuket destination must emit FAQPage JSON-LD");
  assert.equal(hktFaq.mainEntity.length, phuket.faq.length);
  assert.equal(marketingPageSchemas(aboutPage).some((s) => s["@type"] === "FAQPage"), false);

  // 3. Reviews hub: fail-closed AggregateRating
  const emptySchema = reviewsHubServiceSchema({ totalCount: 0, averageRating: null });
  assert.equal(emptySchema["@type"], "Service");
  assert.deepEqual(emptySchema.provider, { "@id": ORGANIZATION_ID });
  assert.equal("aggregateRating" in emptySchema, false, "Must omit aggregateRating when totalCount === 0");

  const zeroAvgSchema = reviewsHubServiceSchema({ totalCount: 5, averageRating: 0 });
  assert.equal("aggregateRating" in zeroAvgSchema, false, "Must omit aggregateRating when averageRating <= 0");

  const liveSchema = reviewsHubServiceSchema({ totalCount: 37, averageRating: 4.916 });
  assert.deepEqual(liveSchema.provider, { "@id": ORGANIZATION_ID });
  assert.deepEqual(liveSchema.aggregateRating, {
    "@type": "AggregateRating",
    ratingValue: 4.92,
    reviewCount: 37,
    bestRating: 5,
    worstRating: 1,
  });
});

test("activePublicLanguages filters Wave-1 languages cleanly and stays backwards-compatible when unset", async () => {
  // Unset/blank preserves all 12 SITE_LANGS
  assert.deepEqual(activePublicLanguages(undefined), SITE_LANGS.map((l) => l.code));
  assert.deepEqual(activePublicLanguages(""), SITE_LANGS.map((l) => l.code));
  assert.deepEqual(activePublicLanguages("   "), SITE_LANGS.map((l) => l.code));

  // Wave-1 subset: en first, valid only, deduped
  const wave1 = activePublicLanguages("en,th,zh,ko");
  assert.deepEqual(wave1, ["en", "th", "zh", "ko"]);
  assert.deepEqual(activePublicLanguages("ko, TH, invalid, zz, th, xx"), ["en", "ko", "th"]);
  assert.deepEqual(activePublicLanguages("invalid,nope"), ["en"]);

  // languageAlternates with wave1 -> strictly 4 languages + x-default
  const altWave1 = languageAlternates("/about", SITE_URL, wave1);
  assert.deepEqual(Object.keys(altWave1), ["en", "th", "zh-Hans", "ko", "x-default"]);
  assert.equal(altWave1.en, `${SITE_URL}/about`);
  assert.equal(altWave1.th, `${SITE_URL}/th/about`);
  assert.equal(altWave1["zh-Hans"], `${SITE_URL}/zh/about`);
  assert.equal(altWave1.ko, `${SITE_URL}/ko/about`);
  assert.equal(altWave1["x-default"], `${SITE_URL}/about`);

  // languageAlternates without activeLangs -> all 12 + x-default (backwards-compatible)
  assert.equal(Object.keys(languageAlternates("/about", SITE_URL)).length, 13);

  // languageDelivery with wave1 rejects unlaunched languages while allowing wave1
  for (const pathOk of ["/about", "/th/about", "/zh/about", "/ko/about"]) {
    const d = languageDelivery(new Request(`${SITE_URL}${pathOk}`), true, wave1);
    assert.equal(d.valid, true, pathOk);
  }
  for (const pathBlocked of ["/fr/about", "/de/about", "/hi/about", "/ru/about"]) {
    const d = languageDelivery(new Request(`${SITE_URL}${pathBlocked}`), true, wave1);
    assert.equal(d.valid, false, `${pathBlocked} must be rejected when outside activeLangs`);
    assert.equal(d.request.headers.get("x-waydidi-language"), null);
  }
  // Backwards-compatible when activeLangs omitted
  assert.equal(languageDelivery(new Request(`${SITE_URL}/fr/about`), true).valid, true);

  // localizePublicHtml emits strictly 5 hreflang tags + data-url-languages when activeLangs is Wave-1
  const resWave1 = await htmlMf.dispatchFetch("https://waydidi.com/th/about?codes=en,th,zh,ko");
  const htmlWave1 = await resWave1.text();
  const hreflangs = [...htmlWave1.matchAll(/hreflang="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(hreflangs, ["en", "th", "zh-Hans", "ko", "x-default"]);
  assert.match(htmlWave1, /data-url-languages="en,th,zh,ko"/);

  // localizePublicHtml without activeLangs emits all 12 SITE_LANGS in data-url-languages
  const resAll = await htmlMf.dispatchFetch("https://waydidi.com/th/about");
  const htmlAll = await resAll.text();
  assert.match(
    htmlAll,
    new RegExp(`data-url-languages="${SITE_LANGS.map((l) => l.code).join(",")}"`),
  );

  // Real Worker enforces PUBLIC_LANGUAGE_CODES="en,th,zh,ko" end-to-end
  for (const okPath of ["/about", "/th/about", "/zh/about", "/ko/about"]) {
    const res = await workerMf.dispatchFetch(`https://waydidi.com${okPath}`, { redirect: "manual" });
    assert.equal(res.status, 200, okPath);
    const body = await res.text();
    const tags = [...body.matchAll(/hreflang="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(tags, ["en", "th", "zh-Hans", "ko", "x-default"], okPath);
    assert.match(body, /data-url-languages="en,th,zh,ko"/, okPath);
  }
  for (const blockedPath of ["/fr/about", "/hi/about"]) {
    const res = await workerMf.dispatchFetch(`https://waydidi.com${blockedPath}`, { redirect: "manual" });
    assert.equal(res.status, 404, `${blockedPath} must 404 when not in PUBLIC_LANGUAGE_CODES`);
    await res.text();
  }
});

test("Wave-1 client language helpers avoid 404 prefixes while keeping all 12 languages working via cookie", () => {
  const wave1 = "en,th,zh,ko";

  // chooseLanguageNavigation: active Wave-1 language assigns prefixed URL
  assert.deepEqual(
    chooseLanguageNavigation({
      pathname: "/about",
      search: "?ref=a",
      hash: "#faq",
      code: "ko",
      urlLanguage: "en",
      urlLanguages: wave1,
    }),
    { mode: "assign", url: "/ko/about?ref=a#faq" },
  );
  assert.deepEqual(
    chooseLanguageNavigation({
      pathname: "/th/about",
      code: "en",
      urlLanguage: "th",
      urlLanguages: wave1,
    }),
    { mode: "assign", url: "/about" },
  );

  // Non-Wave-1 language from prefixed URL assigns canonical English URL (never /fr/...)
  assert.deepEqual(
    chooseLanguageNavigation({
      pathname: "/th/about",
      search: "?x=1",
      hash: "#top",
      code: "fr",
      urlLanguage: "th",
      urlLanguages: wave1,
    }),
    { mode: "assign", url: "/about?x=1#top" },
  );

  // Non-Wave-1 language when already unprefixed reloads cleanly (never /fr/...)
  assert.deepEqual(
    chooseLanguageNavigation({
      pathname: "/about",
      search: "?x=1",
      code: "fr",
      urlLanguage: "en",
      urlLanguages: wave1,
    }),
    { mode: "reload" },
  );

  // URL languages disabled -> always reloads
  assert.deepEqual(
    chooseLanguageNavigation({
      pathname: "/about",
      code: "ko",
      urlLanguage: undefined,
      urlLanguages: undefined,
    }),
    { mode: "reload" },
  );

  // resolveClientSiteLang: non-Wave-1 cookie works on canonical English URL
  assert.equal(
    resolveClientSiteLang({ pathname: "/", urlLanguage: "en", urlLanguages: wave1, cookieLang: "fr" }),
    "fr",
  );
  // Active Wave-1 cookie must NOT override explicit English URL "/"
  assert.equal(
    resolveClientSiteLang({ pathname: "/", urlLanguage: "en", urlLanguages: wave1, cookieLang: "th" }),
    "en",
  );
  // Prefixed Wave-1 URL always wins over any cookie (even non-Wave-1 cookie)
  assert.equal(
    resolveClientSiteLang({ pathname: "/th/about", urlLanguage: "th", urlLanguages: wave1, cookieLang: "fr" }),
    "th",
  );
  // When all 12 URLs are active (urlLanguages omitted), cookie does not override English URL
  assert.equal(
    resolveClientSiteLang({ pathname: "/", urlLanguage: "en", urlLanguages: undefined, cookieLang: "fr" }),
    "en",
  );
  // When URL languages are disabled (!urlLanguage), cookie controls client language
  assert.equal(
    resolveClientSiteLang({ pathname: "/", urlLanguage: undefined, urlLanguages: undefined, cookieLang: "th" }),
    "th",
  );
  assert.equal(
    resolveClientSiteLang({ pathname: "/", urlLanguage: undefined, urlLanguages: undefined, cookieLang: "invalid" }),
    "en",
  );
});

test("sitemapEntries and app/sitemap.ts respect PUBLIC_LANGUAGE_CODES and real transfer updatedAt", async () => {
  const wave1 = activePublicLanguages("en,th,zh,ko");
  const entries = sitemapEntries({
    siteUrl: SITE_URL,
    pageSlugs: ["faq"],
    destinationSlugs: ["bangkok"],
    transferSlugs: ["bkk-airport-to-pattaya", "bkk-airport-to-hua-hin"],
    transferUpdatedBySlug: {
      "bkk-airport-to-pattaya": "2026-12-10 09:30:00",
      "bkk-airport-to-hua-hin": "not-a-date",
    },
    languageUrls: true,
    activeLangs: wave1,
    posts: [],
    packages: [],
    categorySlug: (c) => c.toLowerCase(),
  });

  // Only en, th, zh, ko URLs emitted — never fr/de/hi
  assert.equal(entries.some((e) => /\/(fr|de|vi|ru|es|id|fil|hi)(\/|$)/.test(new URL(e.url).pathname)), false);
  const pattayaEn = entries.find((e) => e.url === `${SITE_URL}/transfers/bkk-airport-to-pattaya`);
  const huaHinEn = entries.find((e) => e.url === `${SITE_URL}/transfers/bkk-airport-to-hua-hin`);
  assert.ok(pattayaEn);
  assert.equal(pattayaEn.lastModified?.toISOString(), "2026-12-10T09:30:00.000Z");
  assert.deepEqual(Object.keys(pattayaEn.alternates?.languages ?? {}), ["en", "th", "zh-Hans", "ko", "x-default"]);
  assert.equal(huaHinEn?.lastModified, undefined, "Invalid transfer timestamp must be omitted, never faked");

  // quoteTransferRoute carries valid D1 updatedAt and omits invalid values
  const sampleRoute = TRANSFER_ROUTES.find((r) => r.slug === "bkk-airport-to-pattaya");
  const pricedWithDate = await quoteTransferRoute(sampleRoute, {
    matchArea: async () => ({ id: "a1", pricingType: "fixed", updatedAt: "2026-12-15 12:00:00" }),
    prices: async () => ({ economy_sedan: { total: 1400 }, comfort_suv: { total: 1700 }, premium_minivan: { total: 2400 } }),
  });
  assert.equal(pricedWithDate?.updatedAt, "2026-12-15T12:00:00Z");

  const pricedWithBadDate = await quoteTransferRoute(sampleRoute, {
    matchArea: async () => ({ id: "a1", pricingType: "fixed", updatedAt: "x" }),
    prices: async () => ({ economy_sedan: { total: 1400 }, comfort_suv: { total: 1700 }, premium_minivan: { total: 2400 } }),
  });
  assert.equal("updatedAt" in pricedWithBadDate, false);

  // Empty activeLangs: [] matches languageAlternates (en only), whereas undefined preserves all 12 SITE_LANGS
  const emptyActiveEntries = sitemapEntries({
    siteUrl: SITE_URL,
    pageSlugs: ["faq"],
    destinationSlugs: [],
    languageUrls: true,
    activeLangs: [],
    posts: [],
    packages: [],
    categorySlug: (c) => c.toLowerCase(),
  });
  const faqEmptyEntries = emptyActiveEntries.filter((e) => new URL(e.url).pathname.endsWith("/faq"));
  assert.equal(faqEmptyEntries.length, 1);
  assert.equal(faqEmptyEntries[0].url, `${SITE_URL}/faq`);
  assert.deepEqual(Object.keys(faqEmptyEntries[0].alternates?.languages ?? {}), ["en", "x-default"]);

  const defaultActiveEntries = sitemapEntries({
    siteUrl: SITE_URL,
    pageSlugs: ["faq"],
    destinationSlugs: [],
    languageUrls: true,
    posts: [],
    packages: [],
    categorySlug: (c) => c.toLowerCase(),
  });
  const faqDefaultEntries = defaultActiveEntries.filter((e) => new URL(e.url).pathname.endsWith("/faq"));
  assert.equal(faqDefaultEntries.length, SITE_LANGS.length);

  // app/sitemap.ts with PUBLIC_LANGUAGE_URLS="1" and PUBLIC_LANGUAGE_CODES="en,th,zh,ko"
  const fullEntries = await appSitemap();
  const urls = fullEntries.map((e) => e.url);
  assert.equal(new Set(urls).size, urls.length, "app/sitemap.ts must deduplicate all URLs");
  assert.ok(urls.includes(`${SITE_URL}/ko/airports/bkk`));
  assert.ok(urls.includes(`${SITE_URL}/th/stops/maeklong-railway-market`));
  assert.ok(urls.includes(`${SITE_URL}/zh/transfers/bkk-airport-to-pattaya`));
  assert.equal(urls.some((u) => /\/(fr|de|vi|ru|es|id|fil|hi)(\/|$)/.test(new URL(u).pathname)), false);
  const transferEntry = fullEntries.find((e) => e.url === `${SITE_URL}/transfers/bkk-airport-to-pattaya`);
  assert.equal(transferEntry?.lastModified?.toISOString(), "2026-12-10T09:30:00.000Z");
});

test("app/sitemap.ts emits no /th/, /zh/, /ko/ URLs unless SITEMAP_LANGUAGE_URLS=1, and omits thin company pages", async () => {
  const env = globalThis.__seoPhase1Env;
  const prefixed = /^\/(th|zh|ko)(\/|$)/;
  const on = (await appSitemap()).map((e) => e.url);
  assert.ok(on.some((u) => prefixed.test(new URL(u).pathname)), "both switches on emit language URLs");
  const saved = { ...env };
  try {
    delete env.SITEMAP_LANGUAGE_URLS;
    const offUrls = (await appSitemap()).map((e) => e.url);
    assert.equal(offUrls.some((u) => prefixed.test(new URL(u).pathname)), false, "language URLs need SITEMAP_LANGUAGE_URLS=1");
    assert.ok(offUrls.includes(`${SITE_URL}/airports/bkk`));
    assert.ok(offUrls.length < on.length);
    delete env.PUBLIC_LANGUAGE_URLS;
    env.SITEMAP_LANGUAGE_URLS = "1";
    const urlsOnly = (await appSitemap()).map((e) => e.url);
    assert.equal(urlsOnly.some((u) => prefixed.test(new URL(u).pathname)), false, "SITEMAP_LANGUAGE_URLS alone is not enough");
  } finally {
    Object.assign(env, saved);
  }
  for (const path of ["/careers", "/press", "/sustainability", "/developers"]) {
    assert.equal(on.includes(`${SITE_URL}${path}`), false, `${path} is a thin page and stays out of sitemap.xml`);
  }
});

test("groupTransferRoutesByRegion returns the four regions in order and never drops or duplicates a route", () => {
  const groups = groupTransferRoutesByRegion(TRANSFER_ROUTES);
  assert.deepEqual(groups.slice(0, 4).map((g) => g.title), ["Bangkok & Central", "East Coast & Gulf Islands", "Phuket, Krabi & South", "Chiang Mai & North"]);
  const grouped = groups.flatMap((g) => g.routes.map((r) => r.slug));
  assert.equal(grouped.length, TRANSFER_ROUTES.length);
  assert.deepEqual([...grouped].sort(), TRANSFER_ROUTES.map((r) => r.slug).sort());
  const regionOf = (slug) => groups.find((g) => g.routes.some((r) => r.slug === slug))?.title;
  assert.equal(regionOf("bkk-airport-to-bangkok"), "Bangkok & Central");
  assert.equal(regionOf("bkk-airport-to-pattaya"), "East Coast & Gulf Islands");
  assert.equal(regionOf("pattaya-to-bkk-airport"), "East Coast & Gulf Islands");
  assert.equal(regionOf("bangkok-to-koh-chang-ferry-pier"), "East Coast & Gulf Islands");
  assert.equal(regionOf("phuket-airport-to-patong"), "Phuket, Krabi & South");
  assert.equal(regionOf("bangkok-to-chiang-mai"), "Chiang Mai & North");
  assert.equal(regionOf("chiang-mai-to-bangkok"), "Chiang Mai & North");
  assert.equal(regionOf("bangkok-to-ayutthaya"), "Bangkok & Central");
  assert.equal(groups.some((g) => g.id === "other"), false, "every curated route has a region");
});

test("groupTransferRoutesByRegion keeps an unknown destination in a fallback bucket and tolerates an empty list", () => {
  const base = TRANSFER_ROUTES.find((r) => r.slug === "bkk-airport-to-pattaya");
  const mystery = { ...base, slug: "x-to-y", from: { ...base.from, destination: "nowhere" }, to: { ...base.to, destination: "elsewhere" } };
  const groups = groupTransferRoutesByRegion([base, mystery]);
  assert.equal(groups.length, 5);
  assert.equal(groups[4].id, "other");
  assert.deepEqual(groups[4].routes.map((r) => r.slug), ["x-to-y"]);
  assert.deepEqual(groups[1].routes.map((r) => r.slug), ["bkk-airport-to-pattaya"]);
  const empty = groupTransferRoutesByRegion([]);
  assert.equal(empty.length, 4);
  assert.ok(empty.every((g) => g.routes.length === 0));
});

test("edgeTtl caches all Phase 1 public SEO pages, /sitemap.xml, and clean /reviews while bypassing filtered/private URLs", () => {
  const ttl = (p) => edgeTtl(new URL(`${SITE_URL}${p}`));
  const cachedPaths = [
    "/airports",
    "/airports/bkk",
    "/th/airports/hkt",
    "/stops",
    "/stops/maeklong-railway-market",
    "/ko/stops/ancient-city-muang-boran",
    "/fleet",
    "/golf-transfers",
    "/cruise-port-transfers",
    "/island-ferry-transfers",
    "/airport-vip-fast-track",
    "/corporate",
    "/events",
    "/hotels",
    "/vacation-rentals",
    "/creators",
    "/developers",
    "/gift-cards",
    "/sustainability",
    "/press",
    "/careers",
    "/promotions",
    "/promotions/songkran-2026",
    "/reviews",
    "/th/reviews",
    "/sitemap.xml",
  ];
  for (const p of cachedPaths) {
    assert.equal(ttl(p), 300, `Expected 300s edge cache for ${p}`);
  }

  const uncachedPaths = [
    "/reviews?rating=5",
    "/reviews?category=airport",
    "/reviews?route=bkk-airport-to-pattaya",
    "/th/reviews?rating=4",
    "/th/sitemap.xml",
    "/airports/bkk/extra",
    "/stops/maeklong-railway-market/extra",
    "/promotions/songkran-2026/extra",
    "/fleet?ref=mint",
    "/airports/bkk?store=siam",
    "/sitemap.xml?ref=mint",
    "/admin",
    "/api/admin/bookings",
    "/account",
    "/booking/manage",
  ];
  for (const p of uncachedPaths) {
    assert.equal(ttl(p), 0, `Expected 0s (uncached) for ${p}`);
  }
});
