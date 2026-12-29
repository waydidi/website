import assert from "node:assert/strict";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { Miniflare } from "miniflare";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));

// 1. Bundle and run the real Cloudflare Worker (worker/index.ts) in Miniflare
// to prove fail-closed iframe headers across /embed/quote vs all other routes.
const workerStubs = {
  "vinext/server/image-optimization":
    "export const DEFAULT_DEVICE_SIZES=[];export const DEFAULT_IMAGE_SIZES=[];export async function handleImageOptimization(){return new Response('image')}",
  "vinext/server/app-router-entry": `export default {
    async fetch(request) {
      const path = new URL(request.url).pathname;
      return new Response('<html><body>' + path + '</body></html>', {
        status: 200,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'x-frame-options': 'DENY',
        },
      });
    },
  };`,
  "../lib/site-translate":
    "export async function cachedTranslations(){ return new Map(); }",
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

const bundled = await build({
  absWorkingDir: root,
  entryPoints: ["worker/index.ts"],
  bundle: true,
  write: false,
  format: "esm",
  platform: "browser",
  external: ["cloudflare:workers", "node:*"],
  plugins: [
    {
      name: "embed-csp-worker-boundaries",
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

const mf = new Miniflare({
  modules: true,
  script: bundled.outputFiles[0].text,
  compatibilityDate: "2026-05-15",
  compatibilityFlags: ["nodejs_compat"],
  bindings: {},
  d1Databases: ["DB"],
});
const db = await mf.getD1Database("DB");
await db.prepare("CREATE TABLE IF NOT EXISTS site_settings(key TEXT PRIMARY KEY, value TEXT)").run();

// 2. Load real app/sitemap.ts via Vite SSR with deterministic stubbed DB data sources.
globalThis.__sitemapTestEnv = { PUBLIC_LANGUAGE_URLS: "0" };
const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true, hmr: false },
  plugins: [
    {
      name: "sitemap-test-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0sitemap-env";
        if (id === "@/lib/blog-store") return "\0sitemap-blog";
        if (id === "@/lib/packages") return "\0sitemap-packages";
        if (id === "@/lib/promotion-pages") return "\0sitemap-promotions";
        if (id === "@/lib/transfer-routes-server") return "\0sitemap-transfers";
      },
      load(id) {
        if (id === "\0sitemap-env") return "export const env = globalThis.__sitemapTestEnv;";
        if (id === "\0sitemap-blog") {
          return 'export async function publishedPosts(){ return [{ slug: "bangkok-tips", title: "Bangkok Tips", excerpt: "Tips", date: "2026-10-01", categories: ["Guides"] }]; } export const publishedPostSummaries = publishedPosts;';
        }
        if (id === "\0sitemap-packages") {
          return 'export async function listPackages(){ return [{ slug: "ayutthaya-day-trip", updatedAt: "2026-10-10T00:00:00.000Z" }]; }';
        }
        if (id === "\0sitemap-promotions") {
          return 'export async function publishedPromotionPages(){ return [{ slug: "songkran-2026", updated_at: "2026-10-15T00:00:00.000Z" }, { slug: "songkran-2026", updated_at: "2026-10-15T00:00:00.000Z" }]; }';
        }
        if (id === "\0sitemap-transfers") {
          return 'export async function publishedTransferRoutes(){ return []; }';
        }
      },
    },
  ],
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__sitemapTestEnv;
});

const { default: sitemap } = await vite.ssrLoadModule("/app/sitemap.ts");
const { AIRPORT_SLUGS } = await vite.ssrLoadModule("/lib/seo-landing-data.ts");
const { CURATED_SIGHTSEEING_STOPS } = await vite.ssrLoadModule("/lib/sightseeing-stops-public.ts");
const { SITE_URL } = await vite.ssrLoadModule("/lib/public-content.ts");

test("worker allows third-party iframe embedding strictly on /embed/quote only", async () => {
  for (const embedUrl of [
    "https://waydidi.com/embed/quote",
    "https://waydidi.com/embed/quote?partner=siam-villa&origin=BKK&theme=dark",
  ]) {
    const res = await mf.dispatchFetch(embedUrl, { redirect: "manual" });
    assert.equal(res.status, 200, embedUrl);
    assert.equal(
      res.headers.get("x-frame-options"),
      null,
      `X-Frame-Options must be omitted on ${embedUrl}`,
    );
    const csp = res.headers.get("content-security-policy") ?? "";
    assert.match(csp, /frame-ancestors \*;/, `CSP must allow frame-ancestors * on ${embedUrl}`);
    assert.doesNotMatch(csp, /frame-ancestors 'none'/, `CSP must not block framing on ${embedUrl}`);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.ok(res.headers.get("strict-transport-security"));
    await res.text();
  }
});

test("worker strictly enforces X-Frame-Options DENY and frame-ancestors 'none' on all other routes", async () => {
  const lockedPaths = [
    "/",
    "/hotels",
    "/admin",
    "/reviews",
    "/embed",
    "/embed/quote/",
    "/embed/quote/extra",
    "/api/fare-quote",
    "/trip/WD-123456",
  ];

  for (const path of lockedPaths) {
    const res = await mf.dispatchFetch(`https://waydidi.com${path}`, { redirect: "manual" });
    assert.equal(
      res.headers.get("x-frame-options"),
      "DENY",
      `X-Frame-Options: DENY required on ${path}`,
    );
    const csp = res.headers.get("content-security-policy") ?? "";
    assert.match(csp, /frame-ancestors 'none';/, `frame-ancestors 'none' required on ${path}`);
    assert.doesNotMatch(csp, /frame-ancestors \*/, `frame-ancestors * forbidden on ${path}`);
    await res.text();
  }
});

test("app/sitemap.ts includes all Track 1-6 static, airport, and curated stop URLs without duplicates and excludes /embed/quote", async () => {
  const entries = await sitemap();
  const urls = entries.map((entry) => entry.url);
  const urlSet = new Set(urls);

  // Zero duplicate URLs (even when upstream returns duplicate promotion slugs)
  assert.equal(urlSet.size, urls.length, "Sitemap must not contain duplicate URLs");

  // All new static Track 1-6 routes
  const expectedStaticPaths = [
    "/fleet",
    "/airports",
    "/cruise-port-transfers",
    "/island-ferry-transfers",
    "/golf-transfers",
    "/reviews",
    "/corporate",
    "/events",
    "/airport-vip-fast-track",
    "/stops",
    "/hotels",
    "/vacation-rentals",
    "/creators",
    "/gift-cards",
    "/sitemap",
  ];
  for (const path of expectedStaticPaths) {
    assert.ok(urlSet.has(`${SITE_URL}${path}`), `Missing static route in sitemap: ${path}`);
  }
  // Thin company pages stay reachable from the HTML sitemap but are not offered to crawlers in sitemap.xml.
  for (const path of ["/developers", "/sustainability", "/press", "/careers"]) {
    assert.equal(urlSet.has(`${SITE_URL}${path}`), false, `${path} must not be in sitemap.xml`);
  }

  // All 7 /airports/[slug] guides
  assert.equal(AIRPORT_SLUGS.length, 7, "Expected 7 Thailand airport guides");
  for (const slug of AIRPORT_SLUGS) {
    assert.ok(
      urlSet.has(`${SITE_URL}/airports/${slug}`),
      `Missing airport guide in sitemap: /airports/${slug}`,
    );
  }

  // All curated /stops/[slug] stops
  assert.ok(CURATED_SIGHTSEEING_STOPS.length >= 8, "Expected at least 8 curated sightseeing stops");
  for (const stop of CURATED_SIGHTSEEING_STOPS) {
    assert.ok(
      urlSet.has(`${SITE_URL}/stops/${stop.slug}`),
      `Missing sightseeing stop in sitemap: /stops/${stop.slug}`,
    );
  }

  // Strictly exclude iframe widget and private/token routes
  assert.equal(urlSet.has(`${SITE_URL}/embed/quote`), false, "/embed/quote must be excluded from sitemap");
  for (const url of urls) {
    assert.doesNotMatch(url, /\/embed\/quote(?:$|[/?])/, `Forbidden embed route in sitemap: ${url}`);
    assert.doesNotMatch(url, /\/reviews\/submit\//, `Forbidden private review submit route: ${url}`);
    assert.doesNotMatch(url, /\/trip\//, `Forbidden private trip route: ${url}`);
  }
});
