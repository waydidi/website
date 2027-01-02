import assert from "node:assert/strict";
import { globSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const vite = await createServer({ appType: "custom", configFile: false, root, resolve: { alias: { "@": root } }, server: { middlewareMode: true } });
const {
  buildEdgeCacheUrl,
  clientCacheControlForEdgeResponse,
  edgeTtl,
  mayFillEdgeCache,
} = await vite.ssrLoadModule("/lib/edge-cache.ts");
const { destinations, publicPages } = await vite.ssrLoadModule("/lib/public-content.ts");
const ttl = (path) => edgeTtl(new URL("https://waydidi.com" + path));

test("public marketing pages are cached; tour packages refresh sooner", () => {
  for (const path of ["/", "/destinations", "/drivers", "/agencies", "/partners", "/refund-policy", "/sitemap", "/th/sitemap", ...publicPages.map((p) => `/${p.slug}`), ...destinations.map((d) => `/destinations/${d.slug}`)])
    assert.equal(ttl(path), 300, path);
  assert.equal(ttl("/sitemap/extra"), 0);
  assert.equal(ttl("/trips/bangkok-temples"), 120);
  assert.equal(ttl("/trips"), 120);
  assert.equal(ttl("/transfers/city/bangkok"), 300);
  assert.equal(ttl("/transfers/city/bangkok/extra"), 0);
  assert.equal(ttl("/blog/some-post"), 300);
  assert.equal(ttl("/blog/some-post?preview=1"), 0);
});

test("personal, signed-in and live pages are never cached", () => {
  for (const path of ["/help", "/account", "/account/trips", "/booking/manage", "/trip/ABC", "/pay/ABC", "/reviews/submit/WD-1234", "/reviews/submit/WD-1234?token=abc", "/liff", "/liff/trips", "/admin", "/driver", "/api/account/session", "/destinations/phuket/extra", "/index.rsc", "/destinations.rsc", "/?ref=mint", "/destinations/phuket?ref=Mint"])
    assert.equal(ttl(path), 0, path);
});

test("only signed-out requests fill the cache", () => {
  const req = (cookie) => new Request("https://waydidi.com/", { headers: cookie ? { cookie } : {} });
  assert.equal(mayFillEdgeCache(req()), true);
  assert.equal(mayFillEdgeCache(req("waydidi-lang=th")), true);
  assert.equal(mayFillEdgeCache(req("waydidi-lang=th; wd_ref=mint")), false);
  assert.equal(mayFillEdgeCache(req("waydidi-lang=th; waydidi_account=abc")), false);
  assert.equal(mayFillEdgeCache(req("waydidi_admin_session=xyz")), false);
  assert.equal(mayFillEdgeCache(req("waydidi_account=")), true, "an empty (signed-out) cookie is not a session");
});

test("edge cache keys include __wd_build so new deploys immediately bust stale HTML", () => {
  const url = new URL("https://waydidi.com/about");
  const keyA = buildEdgeCacheUrl(url, { buildId: "aaa111-1" });
  const keyB = buildEdgeCacheUrl(url, { buildId: "bbb222-2" });
  assert.equal(keyA.searchParams.get("__wd_build"), "aaa111-1");
  assert.equal(keyB.searchParams.get("__wd_build"), "bbb222-2");
  assert.notEqual(keyA.toString(), keyB.toString());
});

test("client Cache-Control prevents Cloudflare 4h browser caching on HTML while keeping non-HTML revalidatable", () => {
  assert.equal(
    clientCacheControlForEdgeResponse("text/html; charset=utf-8", 300, "public, max-age=0, s-maxage=300", "HIT"),
    "no-store, must-revalidate",
  );
  assert.equal(
    clientCacheControlForEdgeResponse("text/html; charset=utf-8", 300, null, "MISS"),
    "no-store, must-revalidate",
  );
  assert.equal(
    clientCacheControlForEdgeResponse("application/xml", 300, null, "HIT"),
    "public, max-age=0, s-maxage=300, must-revalidate",
  );
  assert.equal(
    clientCacheControlForEdgeResponse("application/json", 300, "public, max-age=60, s-maxage=300", "MISS"),
    "public, max-age=60, s-maxage=300, must-revalidate",
  );
});

// The built Worker: a signed-out visit fills the cache, the next visitor gets the cached page.
const paths = globSync(`${root}/dist/server/**/*.js`).sort((a, b) => a === `${root}/dist/server/index.js` ? -1 : b === `${root}/dist/server/index.js` ? 1 : 0);
const mf = new Miniflare({ modules: paths.map((path) => ({ type: "ESModule", path })), compatibilityDate: "2026-05-15", compatibilityFlags: ["nodejs_compat"], d1Databases: ["DB"], assets: { directory: `${root}/dist/client`, routerConfig: { has_user_worker: true } } });
after(async () => { await mf.dispose(); await vite.close(); });

test("the Worker serves edge-cached public HTML with no-store, must-revalidate on MISS and HIT plus security headers", async () => {
  const signedIn = await mf.dispatchFetch("https://waydidi.com/about", { headers: { cookie: "waydidi_account=someone" } });
  assert.equal(signedIn.status, 200);
  assert.equal(signedIn.headers.get("x-waydidi-edge-cache"), "BYPASS");
  assert.equal(signedIn.headers.get("cache-control"), "no-store, must-revalidate");
  await signedIn.text();

  const first = await mf.dispatchFetch("https://waydidi.com/about");
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("x-waydidi-edge-cache"), "MISS", "a signed-in visit does not fill the cache");
  assert.equal(first.headers.get("cache-control"), "no-store, must-revalidate");
  assert.doesNotMatch(first.headers.get("cache-control") ?? "", /max-age=0|s-maxage/);
  await first.text();
  await new Promise((r) => setTimeout(r, 200));

  const second = await mf.dispatchFetch("https://waydidi.com/about");
  assert.equal(second.status, 200);
  assert.equal(second.headers.get("x-waydidi-edge-cache"), "HIT");
  assert.equal(second.headers.get("cache-control"), "no-store, must-revalidate");
  assert.doesNotMatch(second.headers.get("cache-control") ?? "", /max-age=0|s-maxage/);
  assert.ok(second.headers.get("content-security-policy"), "cached pages still get the security headers");
  await second.text();
});

test("built Worker injects a production build ID and hashed /assets/* headers are immutable", async () => {
  const workerBundle = await readFile(`${root}/dist/server/index.js`, "utf8");
  assert.doesNotMatch(workerBundle, /\b__WD_BUILD_ID__\b/, "Vite define must replace __WD_BUILD_ID__ in dist/server/index.js");
  assert.match(workerBundle, /__wd_build/, "built Worker must scope edge cache keys with __wd_build");

  const headersFile = await readFile(`${root}/dist/client/_headers`, "utf8");
  assert.match(headersFile, /^\/assets\/\*\r?\n\s+Cache-Control: public, max-age=31536000, immutable/m);
});
