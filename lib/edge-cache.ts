// Which GET responses the Worker keeps in Cloudflare's edge cache, and for how long.
// Only pages whose HTML is the same for every visitor belong here: sign-in state, language
// and currency are applied in the browser after the page loads. A page that reads cookies
// or the customer session on the server (e.g. /help) must never be listed.
// Unit tested in tests/edge-cache.test.mjs.
import { parseLanguagePath } from "./language-urls";

const PUBLIC_PAGES = /^\/(destinations(\/[a-z0-9-]+)?|airports(\/[a-z0-9-]+)?|stops(\/[a-z0-9-]+)?|promotions(\/[a-z0-9-]+)?|fleet|golf-transfers|cruise-port-transfers|island-ferry-transfers|airport-vip-fast-track|corporate|events|hotels|vacation-rentals|creators|developers|gift-cards|sustainability|press|careers|about|contact|faq|airport-transfer|meet-and-greet|a-to-b-transfer|long-journeys|hourly-driver|luggage-policy|airport-pickup-instructions|safety-driver-standards|drivers|agencies|partners|terms|privacy|refund-policy|sitemap)$/;

/** Seconds a public GET response may be served from the edge cache (0 = never). */
export function edgeTtl(url: URL) {
  const parsed=parseLanguagePath(url.pathname);
  if(!parsed.valid)return 0;
  url=new URL(url);url.pathname=parsed.path;
  if (
    url.pathname === "/s" ||
    url.pathname.startsWith("/s/") ||
    url.pathname === "/go" ||
    url.pathname.startsWith("/go/") ||
    url.pathname === "/p" ||
    url.pathname.startsWith("/p/") ||
    url.pathname === "/api/affiliates/active" ||
    url.searchParams.has("store") ||
    url.searchParams.has("ref")
  ) return 0;
  if (url.pathname === "/sitemap.xml" && !parsed.prefixed) return 300;
  if (url.pathname === "/reviews") return url.search === "" ? 300 : 0;
  if (/^\/transfers(?:\/[a-z0-9-]+|\/city\/[a-z0-9-]+)?$/.test(url.pathname)) return 300;
  if (/^\/(th\/|zh\/)?blog(\/|$)/.test(url.pathname) && !url.searchParams.has("preview")) return 300;
  if (url.pathname === "/api/promotions") return 60;
  if (url.pathname === "/api/route-inclusions") return 300;
  if (url.pathname === "/api/embed/quote-prices") return 300;
  if (url.pathname === "/" || PUBLIC_PAGES.test(url.pathname)) return 300;
  // Tour packages show prices staff edit, so they refresh sooner.
  if (/^\/trips(?:\/[a-z0-9-]{3,80})?$/.test(url.pathname)) return 120;
  return 0;
}

const SESSION_COOKIES = ["waydidi_account", "waydidi_admin_session", "wd_store", "wd_ref", "wd_ref_sub"];

/**
 * Only a signed-out request may fill the cache. Cached pages do not depend on sign-in, but
 * this keeps a future server-rendered "Hi, name" from ever being stored and shown to others.
 */
export function mayFillEdgeCache(request: Request) {
  const cookies = request.headers.get("cookie") ?? "";
  return !SESSION_COOKIES.some((name) => new RegExp(`(?:^|;\\s*)${name}=[^;]+`).test(cookies));
}

/** Build-scoped cache version injected at Vite build time; safely falls back in dev/esbuild tests. */
export function currentBuildId(): string {
  return typeof __WD_BUILD_ID__ === "string" && __WD_BUILD_ID__.length > 0 ? __WD_BUILD_ID__ : "dev";
}

export interface EdgeCacheKeyOptions {
  buildId?: string;
  languagesEnabled?: boolean;
  sitemapLanguageUrls?: boolean;
  rawLanguageCodes?: string;
  activeLangs?: readonly string[];
  transferRoutePages?: boolean;
}

/**
 * Builds the `caches.default` lookup URL scoped to the current Worker build and active feature flags
 * so a new deploy never serves stale pre-deploy HTML referencing deleted `/assets/index-*.css` files.
 */
export function buildEdgeCacheUrl(url: URL, options: EdgeCacheKeyOptions = {}): URL {
  const cacheUrl = new URL(url);
  cacheUrl.searchParams.set("__wd_build", options.buildId ?? currentBuildId());
  if (options.languagesEnabled) {
    cacheUrl.searchParams.set("__wd_language_version", "2");
    cacheUrl.searchParams.set("__wd_sitemap_langs", options.sitemapLanguageUrls ? "1" : "0");
    if (options.rawLanguageCodes && options.activeLangs?.length) {
      cacheUrl.searchParams.set("__wd_language_codes", options.activeLangs.join(","));
    }
  }
  if (url.pathname === "/sitemap.xml") {
    cacheUrl.searchParams.set("__wd_sitemap_langs", options.sitemapLanguageUrls ? "1" : "0");
  }
  if (url.pathname === "/sitemap.xml" || /^\/(?:[a-z]{2,3}\/)?transfers(?:\/|$)/.test(url.pathname)) {
    cacheUrl.searchParams.set("__wd_transfer_pages", options.transferRoutePages ? "1" : "0");
  }
  return cacheUrl;
}

export function isHtmlContentType(contentType: string | null): boolean {
  return typeof contentType === "string" && /^text\/html\b/i.test(contentType.trim());
}

/**
 * Computes the client-facing `Cache-Control` header for edge-cached responses.
 * HTML always gets `no-store, must-revalidate` so Cloudflare's Zone Browser Cache TTL (4h default)
 * never rewrites `max-age=0` into `max-age=14400` and traps returning browsers on pre-deploy CSS.
 * Non-HTML feeds keep `must-revalidate` so browsers revalidate cleanly.
 */
export function clientCacheControlForEdgeResponse(
  contentType: string | null,
  ttl: number,
  upstreamCacheControl: string | null,
  source: "HIT" | "MISS",
): string {
  if (isHtmlContentType(contentType)) {
    return "no-store, must-revalidate";
  }
  if (source === "MISS" && upstreamCacheControl && upstreamCacheControl.trim().length > 0) {
    const trimmed = upstreamCacheControl.trim();
    if (/\b(?:no-store|no-cache|must-revalidate)\b/i.test(trimmed)) return trimmed;
    return `${trimmed}, must-revalidate`;
  }
  return `public, max-age=0, s-maxage=${ttl}, must-revalidate`;
}
