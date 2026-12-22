import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { Miniflare } from "miniflare";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));

function wrapCountingDb(rawDb) {
  const queries = [];
  const proxy = new Proxy(rawDb, {
    get(target, prop, receiver) {
      if (prop === "prepare") {
        return (sql) => {
          queries.push(String(sql));
          return target.prepare(sql);
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return { proxy, queries };
}

const mf = new Miniflare({
  modules: true,
  script: 'export default { fetch() { return new Response("ok"); } }',
  compatibilityDate: "2026-05-15",
  d1Databases: ["DB", "DB2"],
});
const rawDb1 = await mf.getD1Database("DB");
const rawDb2 = await mf.getD1Database("DB2");

const pricingMigration = await readFile(new URL("../drizzle/0004_brown_ricochet.sql", import.meta.url), "utf8");
for (const targetDb of [rawDb1, rawDb2]) {
  for (const table of ["pricing_areas", "pricing_rules"]) {
    const sql = pricingMigration.match(new RegExp("CREATE TABLE `" + table + "` \\([\\s\\S]*?\\n\\);"))?.[0];
    assert.ok(sql, `missing table ${table}`);
    await targetDb.prepare(sql).run();
  }
  await targetDb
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
}

const db1Wrap = wrapCountingDb(rawDb1);
const db2Wrap = wrapCountingDb(rawDb2);

globalThis.__phase0Env = {
  DB: db1Wrap.proxy,
  TRANSFER_ROUTE_PAGES: "1",
};

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "phase0-cf-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0phase0-cf-env";
      },
      load(id) {
        if (id === "\0phase0-cf-env") return "export const env = globalThis.__phase0Env;";
      },
    },
  ],
  server: { middlewareMode: true, hmr: false },
});

// Separate Vite SSR instance that throws if pdf-receipt-font is ever loaded.
let receiptFontLoaded = false;
const noFontVite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "phase0-forbid-font",
      enforce: "pre",
      resolveId(id) {
        const norm = id.replaceAll("\\", "/");
        if (norm === "cloudflare:workers") return "\0phase0-nofont-env";
        if (norm === "@/lib/pdf-receipt-font" || norm.endsWith("/lib/pdf-receipt-font") || norm.endsWith("/lib/pdf-receipt-font.ts")) {
          return "\0phase0-forbidden-font";
        }
      },
      load(id) {
        if (id === "\0phase0-nofont-env") return "export const env = {};";
        if (id === "\0phase0-forbidden-font") {
          receiptFontLoaded = true;
          throw new Error("pdf-receipt-font must not be loaded when only using confirmationPdfName or English PDFs");
        }
      },
    },
  ],
  server: { middlewareMode: true, hmr: false },
});

after(async () => {
  await Promise.all([vite.close(), noFontVite.close(), mf.dispose()]);
  delete globalThis.__phase0Env;
});

const { invalidatePublishedPricingCache, loadPublishedPricingSnapshot } = await vite.ssrLoadModule("/lib/pricing.ts");
const { publishedTransferRoutes, publishedTransferRoute } = await vite.ssrLoadModule("/lib/transfer-routes-server.ts");
const { TRANSFER_ROUTES } = await vite.ssrLoadModule("/lib/transfer-routes.ts");
const { publishedPostSummaries } = await vite.ssrLoadModule("/lib/blog-store.ts");
const { createConfirmationPdf, confirmationPdfName } = await vite.ssrLoadModule("/lib/confirmation-pdf.ts");

test("publishedTransferRoutes executes <= 2 D1 queries over all TRANSFER_ROUTES, omits draft_geometry_json, and returns exact fares + updatedAt", async () => {
  const bkkPoly = JSON.stringify([
    [
      { lat: 13.48, lng: 100.32 },
      { lat: 13.48, lng: 100.95 },
      { lat: 13.97, lng: 100.95 },
      { lat: 13.97, lng: 100.32 },
    ],
  ]);
  const pattayaPoly = JSON.stringify([
    [
      { lat: 12.6, lng: 100.8 },
      { lat: 12.6, lng: 101.0 },
      { lat: 13.1, lng: 101.0 },
      { lat: 13.1, lng: 100.8 },
    ],
  ]);
  const hugeDraft = JSON.stringify(Array.from({ length: 500 }, () => ({ lat: 13.7, lng: 100.5 })));

  await rawDb1
    .prepare(
      "INSERT INTO pricing_areas(id,name,code,status,pricing_type,priority,draft_geometry_json,published_geometry_json,created_at,updated_at,published_at) VALUES('p0-bkk','Bangkok City','BKK','published','fixed',100,?,?,'2026-12-01T00:00:00.000Z','2026-12-18T10:15:00.000Z','2026-12-18T10:15:00.000Z'),('p0-pty','Pattaya','PTY','published','hybrid',90,?,?,'2026-12-01T00:00:00.000Z','2026-12-19T08:00:00.000Z','2026-12-19T08:00:00.000Z')",
    )
    .bind(hugeDraft, bkkPoly, hugeDraft, pattayaPoly)
    .run();

  const bkkRules = [
    ["p0-bkk-sedan", "p0-bkk", "BKK_DMK_BIDIR", "economy_sedan", 700, 700, 35, 0],
    ["p0-bkk-bmw", "p0-bkk", "BKK_DMK_BIDIR", "comfort_bmw", 1300, 1300, 35, 0],
    ["p0-bkk-suv", "p0-bkk", "BKK_DMK_BIDIR", "comfort_suv", 900, 900, 35, 0],
    ["p0-bkk-van", "p0-bkk", "BKK_DMK_BIDIR", "premium_minivan", 1300, 1300, 35, 0],
  ];
  for (const r of bkkRules) {
    await rawDb1
      .prepare(
        "INSERT INTO pricing_rules(id,area_id,origin_code,vehicle_id,base_price,fixed_price,included_distance_km,extra_price_per_km,active,updated_at) VALUES(?,?,?,?,?,?,?,?,1,'2026-12-18T10:15:00.000Z')",
      )
      .bind(...r)
      .run();
  }
  const ptyRules = [
    ["p0-pty-sedan", "p0-pty", "ANY", "economy_sedan", 1000, null, 100, 7],
    ["p0-pty-suv", "p0-pty", "ANY", "comfort_suv", 1400, null, 100, 9],
    ["p0-pty-van", "p0-pty", "ANY", "premium_minivan", 1900, null, 100, 11],
  ];
  for (const r of ptyRules) {
    await rawDb1
      .prepare(
        "INSERT INTO pricing_rules(id,area_id,origin_code,vehicle_id,base_price,fixed_price,included_distance_km,extra_price_per_km,active,updated_at) VALUES(?,?,?,?,?,?,?,?,1,'2026-12-19T08:00:00.000Z')",
      )
      .bind(...r)
      .run();
  }

  invalidatePublishedPricingCache();
  db1Wrap.queries.length = 0;

  assert.ok(TRANSFER_ROUTES.length >= 100, `Expected >= 100 curated routes, got ${TRANSFER_ROUTES.length}`);
  const routes = await publishedTransferRoutes();

  // Proof of 363 -> 2 query reduction across all ~108+ routes.
  assert.ok(
    db1Wrap.queries.length <= 2,
    `Expected <= 2 D1 queries across all ${TRANSFER_ROUTES.length} routes, got ${db1Wrap.queries.length}`,
  );
  for (const sql of db1Wrap.queries) {
    assert.doesNotMatch(sql, /draft_geometry_json/i, `Must never select draft_geometry_json: ${sql}`);
  }

  const bkkRoute = routes.find((r) => r.slug === "bkk-airport-to-bangkok");
  assert.ok(bkkRoute, "Expected bkk-airport-to-bangkok to be priced");
  assert.deepEqual(bkkRoute.pricesMinor, {
    economy_sedan: 70000,
    comfort_bmw: 130000,
    comfort_suv: 90000,
    premium_minivan: 130000,
  });
  assert.equal(bkkRoute.updatedAt, "2026-12-18T10:15:00.000Z");

  const ptyRoute = routes.find((r) => r.slug === "bkk-airport-to-pattaya");
  assert.ok(ptyRoute, "Expected bkk-airport-to-pattaya to be priced");
  // 1000 + (125 - 100) * 7 = 1175 -> ceil to 50 -> 1200 THB (120000 minor)
  assert.equal(ptyRoute.pricesMinor.economy_sedan, 120000);
  assert.equal(ptyRoute.updatedAt, "2026-12-19T08:00:00.000Z");

  // Warm 30s cache hit: second call runs 0 additional D1 queries.
  const beforeWarm = db1Wrap.queries.length;
  const routesAgain = await publishedTransferRoutes();
  assert.equal(routesAgain.length, routes.length);
  assert.equal(db1Wrap.queries.length, beforeWarm, "Warm snapshot cache should perform 0 D1 queries");
});

test("invalidatePublishedPricingCache immediately clears snapshot and WeakMap keys isolate distinct DB bindings", async () => {
  await rawDb1
    .prepare("UPDATE pricing_rules SET fixed_price = 850 WHERE id = 'p0-bkk-sedan'")
    .run();

  // Before invalidation, cached value (700 THB) is served with 0 D1 queries.
  const qBefore = db1Wrap.queries.length;
  const cachedRoute = await publishedTransferRoute("bkk-airport-to-bangkok");
  assert.equal(cachedRoute?.pricesMinor.economy_sedan, 70000);
  assert.equal(db1Wrap.queries.length, qBefore);

  // Immediately after invalidation, fresh D1 value (850 THB) is loaded in 2 queries.
  invalidatePublishedPricingCache();
  const freshRoute = await publishedTransferRoute("bkk-airport-to-bangkok");
  assert.equal(freshRoute?.pricesMinor.economy_sedan, 85000);
  assert.equal(db1Wrap.queries.length, qBefore + 2);

  // Switching env.DB to an empty second D1 binding must NOT inherit DB1's cached snapshot.
  const savedDb = globalThis.__phase0Env.DB;
  globalThis.__phase0Env.DB = db2Wrap.proxy;
  try {
    db2Wrap.queries.length = 0;
    const snap2 = await loadPublishedPricingSnapshot();
    assert.equal(snap2.matchArea({ lat: 13.7466, lng: 100.5347 }, { lat: 13.69, lng: 100.7501 }), null);
    assert.equal(db2Wrap.queries.length, 2);
  } finally {
    globalThis.__phase0Env.DB = savedDb;
  }
});

test("worker/index.ts caches GET /llms.txt and /llms-full.txt (separated by MCP_PUBLIC, obeying maintenance 503) and never caches /mcp", async () => {
  const stubs = {
    "vinext/server/image-optimization":
      "export const DEFAULT_DEVICE_SIZES=[];export const DEFAULT_IMAGE_SIZES=[];export async function handleImageOptimization(){return new Response('image')}",
    "vinext/server/app-router-entry": `
      const counts = new Map();
      export default {
        async fetch(request, env) {
          const path = new URL(request.url).pathname;
          const mcp = env?.MCP_PUBLIC === '1' ? '1' : '0';
          const key = path + '|mcp=' + mcp;
          const n = (counts.get(key) ?? 0) + 1;
          counts.set(key, n);
          return new Response('render#' + n + ':' + key, {
            status: 200,
            headers: { 'content-type': 'text/plain; charset=utf-8' },
          });
        },
      };
    `,
    "../lib/site-translate": "export async function cachedTranslations(){return new Map()}",
    "../lib/staff-security":
      "export const STAFF_COOKIE='staff';export function readCookie(){return ''}export async function staffForToken(){return null}export function allowedStaffRoute(){return false}",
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

  // Wrap worker/index.ts so one Miniflare instance (sharing caches.default) can toggle MCP_PUBLIC per request.
  const entrySource = `
    import worker from './worker/index.ts';
    export default {
      async fetch(request, env, ctx) {
        const mcpHeader = request.headers.get('x-test-mcp-public');
        const nextEnv = mcpHeader !== null ? { ...env, MCP_PUBLIC: mcpHeader } : env;
        return worker.fetch(request, nextEnv, ctx);
      },
    };
  `;

  const bundled = await build({
    absWorkingDir: root,
    stdin: { contents: entrySource, resolveDir: root, loader: "ts" },
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    external: ["cloudflare:workers", "node:*"],
    plugins: [
      {
        name: "phase0-worker-boundaries",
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

  const workerMf = new Miniflare({
    modules: true,
    script: bundled.outputFiles[0].text,
    compatibilityDate: "2026-05-15",
    compatibilityFlags: ["nodejs_compat"],
    bindings: { PUBLIC_LANGUAGE_URLS: "1", MCP_PUBLIC: "0" },
    d1Databases: ["DB"],
  });
  try {
    const wDb = await workerMf.getD1Database("DB");
    await wDb.prepare("CREATE TABLE site_settings(key TEXT PRIMARY KEY, value TEXT)").run();

    // 1. GET /llms.txt with MCP_PUBLIC=0 fills cache and serves cached copy on 2nd request.
    const r1 = await workerMf.dispatchFetch("https://waydidi.com/llms.txt", {
      headers: { "x-test-mcp-public": "0" },
    });
    assert.equal(r1.status, 200);
    assert.equal(await r1.text(), "render#1:/llms.txt|mcp=0");

    const r2 = await workerMf.dispatchFetch("https://waydidi.com/llms.txt", {
      headers: { "x-test-mcp-public": "0" },
    });
    assert.equal(r2.status, 200);
    assert.equal(await r2.text(), "render#1:/llms.txt|mcp=0", "2nd /llms.txt must hit caches.default");

    // 2. Toggling MCP_PUBLIC=1 uses a separate cache key (no stale MCP=0 response).
    const r3 = await workerMf.dispatchFetch("https://waydidi.com/llms.txt", {
      headers: { "x-test-mcp-public": "1" },
    });
    assert.equal(r3.status, 200);
    assert.equal(await r3.text(), "render#1:/llms.txt|mcp=1");

    const r4 = await workerMf.dispatchFetch("https://waydidi.com/llms.txt", {
      headers: { "x-test-mcp-public": "1" },
    });
    assert.equal(r4.status, 200);
    assert.equal(await r4.text(), "render#1:/llms.txt|mcp=1", "2nd /llms.txt with MCP_PUBLIC=1 must hit cache");

    // 3. GET /llms-full.txt also caches cleanly in caches.default.
    const f1 = await workerMf.dispatchFetch("https://waydidi.com/llms-full.txt", {
      headers: { "x-test-mcp-public": "0" },
    });
    assert.equal(f1.status, 200);
    assert.equal(await f1.text(), "render#1:/llms-full.txt|mcp=0");

    const f2 = await workerMf.dispatchFetch("https://waydidi.com/llms-full.txt", {
      headers: { "x-test-mcp-public": "0" },
    });
    assert.equal(f2.status, 200);
    assert.equal(await f2.text(), "render#1:/llms-full.txt|mcp=0", "2nd /llms-full.txt must hit cache");

    // 4. /mcp and /.well-known/mcp.json are NEVER cached.
    const m1 = await workerMf.dispatchFetch("https://waydidi.com/mcp", {
      method: "POST",
      body: "{}",
      headers: { "x-test-mcp-public": "1" },
    });
    assert.equal(await m1.text(), "render#1:/mcp|mcp=1");
    const m2 = await workerMf.dispatchFetch("https://waydidi.com/mcp", {
      method: "POST",
      body: "{}",
      headers: { "x-test-mcp-public": "1" },
    });
    assert.equal(await m2.text(), "render#2:/mcp|mcp=1", "/mcp must never be cached");

    const wk1 = await workerMf.dispatchFetch("https://waydidi.com/.well-known/mcp.json", {
      headers: { "x-test-mcp-public": "1" },
    });
    assert.equal(await wk1.text(), "render#1:/.well-known/mcp.json|mcp=1");
    const wk2 = await workerMf.dispatchFetch("https://waydidi.com/.well-known/mcp.json", {
      headers: { "x-test-mcp-public": "1" },
    });
    assert.equal(await wk2.text(), "render#2:/.well-known/mcp.json|mcp=1", "/.well-known/mcp.json must never be cached");
  } finally {
    await workerMf.dispose();
  }

  // 5. Maintenance mode still overrides /llms.txt and /llms-full.txt with 503 no-store.
  const maintMf = new Miniflare({
    modules: true,
    script: bundled.outputFiles[0].text,
    compatibilityDate: "2026-05-15",
    compatibilityFlags: ["nodejs_compat"],
    bindings: { PUBLIC_LANGUAGE_URLS: "1", MCP_PUBLIC: "1" },
    d1Databases: ["DB"],
  });
  try {
    const mDb = await maintMf.getD1Database("DB");
    await mDb.prepare("CREATE TABLE site_settings(key TEXT PRIMARY KEY, value TEXT)").run();
    await mDb.prepare("INSERT INTO site_settings VALUES('maintenance','on')").run();
    for (const p of ["/llms.txt", "/llms-full.txt"]) {
      const res = await maintMf.dispatchFetch("https://waydidi.com" + p);
      assert.equal(res.status, 503, `${p} must return 503 in maintenance`);
      assert.equal(res.headers.get("cache-control"), "no-store");
      await res.text();
    }
  } finally {
    await maintMf.dispose();
  }
});

test("publishedPostSummaries returns exact sitemap/llms metadata without selecting blocks_json", async () => {
  await rawDb1
    .prepare(
      `INSERT INTO blog_posts(id,slug,title,excerpt,status,published_at,categories_json,blocks_json,created_at,updated_at)
       VALUES
       ('bp-1','bkk-airport-guide','BKK Airport Guide','Fast pickup tips.','published','2026-10-05T00:00:00.000Z','["Airports","Bangkok"]','[{"type":"paragraph","text":"HUGE_BODY_NEVER_SELECTED"}]','2026-10-01T00:00:00.000Z','2026-10-09T12:00:00.000Z'),
       ('bp-2','draft-post','Hidden Draft','Secret.','draft',NULL,'["Draft"]','[]','2026-10-01T00:00:00.000Z','2026-10-02T00:00:00.000Z')`,
    )
    .run();

  db1Wrap.queries.length = 0;
  const summaries = await publishedPostSummaries();

  assert.equal(summaries.length, 1);
  assert.deepEqual(summaries[0], {
    slug: "bkk-airport-guide",
    title: "BKK Airport Guide",
    excerpt: "Fast pickup tips.",
    date: "2026-10-05",
    updated: "2026-10-09",
    categories: ["Airports", "Bangkok"],
  });
  for (const sql of db1Wrap.queries) {
    assert.doesNotMatch(sql, /blocks_json|cover_json|route_json|seo_title|seo_description|featured_image|author/i, `Over-fetched blog column in SQL: ${sql}`);
  }
});

test("confirmationPdfName works without loading pdf-receipt-font, and createConfirmationPdf still outputs valid %PDF- bytes", async () => {
  // 1. Loading lib/pdf-names.ts, lib/email.ts, and generating an English PDF never touches pdf-receipt-font.
  const pdfNamesMod = await noFontVite.ssrLoadModule("/lib/pdf-names.ts");
  assert.equal(pdfNamesMod.confirmationPdfName("WD-ABC123!", "2026-12-25"), "Waydidi-WD-ABC123.pdf");
  assert.equal(confirmationPdfName("WD-ABC123!", "2026-12-25"), "Waydidi-WD-ABC123.pdf");

  await noFontVite.ssrLoadModule("/lib/email.ts");
  const { createConfirmationPdf: createEnglishPdf } = await noFontVite.ssrLoadModule("/lib/confirmation-pdf.ts");
  const englishBytes = await createEnglishPdf({
    reference: "WD-EN01",
    customerName: "Jane Doe",
    customerEmail: "jane@example.com",
    pickup: "Suvarnabhumi Airport (BKK)",
    dropoff: "Sukhumvit Hotel, Bangkok",
    pickupDate: "2026-12-25",
    pickupTime: "10:00",
    passengers: 2,
    luggage: 2,
    vehicle: "Economy sedan",
    total: 900,
    customerPhone: "+66812345678",
    flightNumber: "TG101",
    pickupSign: "Jane Doe",
    pickupInstructions: null,
    childSeats: 0,
    oversizedLuggage: false,
    specialRequests: null,
    paymentMethod: "transfer",
    paymentStatus: "paid",
  });
  assert.equal(receiptFontLoaded, false, "pdf-receipt-font must not be loaded for confirmationPdfName, email, or English PDFs");
  assert.equal(Buffer.from(englishBytes.slice(0, 5)).toString("ascii"), "%PDF-");

  // 2. Thai confirmation PDF dynamically loads pdf-receipt-font and still produces valid %PDF- bytes.
  const thaiBytes = await createConfirmationPdf({
    reference: "WD-TH01",
    customerName: "สมชาย ใจดี",
    customerEmail: "somchai@example.com",
    pickup: "สนามบินสุวรรณภูมิ",
    dropoff: "โรงแรมสุขุมวิท กรุงเทพ",
    pickupDate: "2026-12-25",
    pickupTime: "11:00",
    passengers: 2,
    luggage: 2,
    vehicle: "Economy sedan",
    total: 900,
    customerPhone: "+66812345678",
    flightNumber: null,
    pickupSign: null,
    pickupInstructions: null,
    childSeats: 0,
    oversizedLuggage: false,
    specialRequests: null,
    paymentMethod: "cash",
    paymentStatus: "pending",
  });
  assert.equal(Buffer.from(thaiBytes.slice(0, 5)).toString("ascii"), "%PDF-");
});
