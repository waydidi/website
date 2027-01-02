import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true, hmr: false },
});

// Separate Vite SSR server with stubbed failing D1 loaders to verify loadHtmlSitemapSections() fails soft.
const failingLoaderVite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true, hmr: false },
  plugins: [
    {
      name: "html-sitemap-failing-loaders",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0hs-env";
        if (id === "@/lib/transfer-routes-server" || id.endsWith("/lib/transfer-routes-server") || id.endsWith("/lib/transfer-routes-server.ts")) return "\0hs-transfers";
        if (id === "@/lib/packages" || id.endsWith("/lib/packages") || id.endsWith("/lib/packages.ts")) return "\0hs-packages";
        if (id === "@/lib/blog-store" || id.endsWith("/lib/blog-store") || id.endsWith("/lib/blog-store.ts")) return "\0hs-blog";
        if (id === "@/lib/promotion-pages" || id.endsWith("/lib/promotion-pages") || id.endsWith("/lib/promotion-pages.ts")) return "\0hs-promos";
      },
      load(id) {
        if (id === "\0hs-env") return "export const env = {};";
        if (id === "\0hs-transfers") return 'export async function publishedTransferRoutes(){ throw new Error("D1 down"); }';
        if (id === "\0hs-packages") return 'export async function listPackages(){ throw new Error("D1 down"); }';
        if (id === "\0hs-blog") return 'export async function publishedPosts(){ throw new Error("D1 down"); } export async function publishedPostSummaries(){ throw new Error("D1 down"); }';
        if (id === "\0hs-promos") return 'export async function publishedPromotionPages(){ throw new Error("D1 down"); }';
      },
    },
  ],
});

after(async () => {
  await Promise.all([vite.close(), failingLoaderVite.close()]);
});

const { buildHtmlSitemapSections, isAllowedPublicSitemapHref } = await vite.ssrLoadModule("/lib/html-sitemap.ts");
const { publicPages, destinations } = await vite.ssrLoadModule("/lib/public-content.ts");
const { AIRPORT_GUIDES } = await vite.ssrLoadModule("/lib/seo-landing-data.ts");
const { CURATED_SIGHTSEEING_STOPS } = await vite.ssrLoadModule("/lib/sightseeing-stops-public.ts");
const { TRANSFER_ROUTES } = await vite.ssrLoadModule("/lib/transfer-routes.ts");
const { loadHtmlSitemapSections: loadFailingSections } = await failingLoaderVite.ssrLoadModule("/lib/html-sitemap.ts");

const TRACK_1_TO_6_ROUTES = [
  "/reviews",
  "/fleet",
  "/airports",
  "/cruise-port-transfers",
  "/island-ferry-transfers",
  "/golf-transfers",
  "/corporate",
  "/events",
  "/airport-vip-fast-track",
  "/stops",
  "/hotels",
  "/vacation-rentals",
  "/creators",
  "/developers",
  "/gift-cards",
  "/sustainability",
  "/press",
  "/careers",
];

function routeExistsInRepo(href) {
  if (href === "/") return existsSync(path.join(root, "app", "page.tsx"));
  const clean = href.replace(/^\//, "");
  // Direct static Next/vinext page file
  if (existsSync(path.join(root, "app", ...clean.split("/"), "page.tsx"))) return true;
  // Dynamic /[slug] backed by publicPages
  if (!clean.includes("/") && publicPages.some((p) => p.slug === clean) && existsSync(path.join(root, "app", "[slug]", "page.tsx"))) {
    return true;
  }
  // Dynamic /destinations/[slug]
  if (clean.startsWith("destinations/")) {
    const slug = clean.slice("destinations/".length);
    return destinations.some((d) => d.slug === slug) && existsSync(path.join(root, "app", "destinations", "[slug]", "page.tsx"));
  }
  // Dynamic /airports/[slug]
  if (clean.startsWith("airports/")) {
    const slug = clean.slice("airports/".length);
    return AIRPORT_GUIDES.some((a) => a.slug === slug) && existsSync(path.join(root, "app", "airports", "[slug]", "page.tsx"));
  }
  // Dynamic /stops/[slug]
  if (clean.startsWith("stops/")) {
    const slug = clean.slice("stops/".length);
    return CURATED_SIGHTSEEING_STOPS.some((s) => s.slug === slug) && existsSync(path.join(root, "app", "stops", "[slug]", "page.tsx"));
  }
  return false;
}

test("all 18 Track 1–6 routes are present and every static href resolves to a real route in the repo", () => {
  const sections = buildHtmlSitemapSections({ transfers: [], packages: [], posts: [], promotions: [] });
  const allLinks = sections.flatMap((s) => s.links);
  const hrefs = allLinks.map((l) => l.href);
  const hrefSet = new Set(hrefs);

  assert.equal(hrefSet.size, hrefs.length, "Zero duplicate hrefs across all sections");

  for (const trackHref of TRACK_1_TO_6_ROUTES) {
    assert.ok(hrefSet.has(trackHref), `Missing Track 1–6 route in HTML sitemap: ${trackHref}`);
  }

  for (const href of hrefs) {
    assert.equal(routeExistsInRepo(href), true, `Static HTML sitemap href does not resolve to a real route: ${href}`);
  }

  // Verify expected static section counts (8 base sections when conditional transfers are empty; /trips is always live)
  assert.deepEqual(
    sections.map((s) => s.id),
    [
      "services",
      "destinations",
      "airports",
      "sightseeing-stops",
      "day-trips",
      "guides-and-promotions",
      "business-and-partners",
      "company-and-policies",
    ],
  );
  assert.equal(sections.find((s) => s.id === "services").links.length, 13);
  assert.equal(sections.find((s) => s.id === "destinations").links.length, 1 + destinations.length);
  assert.equal(sections.find((s) => s.id === "airports").links.length, 1 + AIRPORT_GUIDES.length);
  assert.equal(sections.find((s) => s.id === "sightseeing-stops").links.length, 1 + CURATED_SIGHTSEEING_STOPS.length);
  assert.deepEqual(sections.find((s) => s.id === "day-trips").links, [{ label: "All private day trips", href: "/trips" }]);
  assert.equal(sections.find((s) => s.id === "business-and-partners").links.length, 9);
  assert.equal(sections.find((s) => s.id === "company-and-policies").links.length, 15);
});

test("transfer-routes fails closed when empty while /trips stays live and packages deduplicate cleanly", () => {
  const empty = buildHtmlSitemapSections({ transfers: [], packages: [], posts: [], promotions: [] });
  assert.equal(empty.some((s) => s.id === "transfer-routes"), false, "transfer-routes must be omitted when transfers is empty");
  assert.equal(empty.flatMap((s) => s.links).some((l) => l.href === "/transfers"), false);
  assert.deepEqual(empty.find((s) => s.id === "day-trips")?.links, [{ label: "All private day trips", href: "/trips" }]);

  const sampleTransfer = TRANSFER_ROUTES.find((r) => r.slug === "bkk-airport-to-pattaya");
  assert.ok(sampleTransfer);

  const populated = buildHtmlSitemapSections({
    transfers: [sampleTransfer, sampleTransfer],
    packages: [
      { slug: "ayutthaya-temples", name: "Ayutthaya Temples Day Trip" },
      { slug: "ayutthaya-temples", name: "Duplicate Package" },
    ],
    posts: [
      { slug: "bkk-arrival-guide", title: "BKK Arrival Guide", categories: ["Airport Guides", "Bangkok"] },
      { slug: "bkk-arrival-guide", title: "Duplicate Post", categories: ["Airport Guides"] },
    ],
    promotions: [
      { slug: "songkran-2026", title: "Songkran Transfer Offer" },
      { slug: "songkran-2026", title: "Duplicate Promo" },
    ],
  });

  assert.deepEqual(
    populated.map((s) => s.id),
    [
      "services",
      "destinations",
      "airports",
      "transfer-routes",
      "sightseeing-stops",
      "day-trips",
      "guides-and-promotions",
      "business-and-partners",
      "company-and-policies",
    ],
  );

  const allHrefs = populated.flatMap((s) => s.links.map((l) => l.href));
  assert.equal(new Set(allHrefs).size, allHrefs.length, "Zero duplicate hrefs even with duplicated inputs");

  const transferLinks = populated.find((s) => s.id === "transfer-routes").links;
  assert.ok(transferLinks.some((l) => l.href === "/transfers"));
  assert.ok(transferLinks.some((l) => l.href === "/transfers/city/bangkok"));
  assert.ok(transferLinks.some((l) => l.href === "/transfers/city/pattaya"));
  assert.ok(transferLinks.some((l) => l.href === "/transfers/bkk-airport-to-pattaya"));

  const dayTripLinks = populated.find((s) => s.id === "day-trips").links;
  assert.deepEqual(dayTripLinks, [
    { label: "All private day trips", href: "/trips" },
    { label: "Ayutthaya Temples Day Trip", href: "/trips/ayutthaya-temples" },
  ]);

  const guideLinks = populated.find((s) => s.id === "guides-and-promotions").links.map((l) => l.href);
  assert.ok(guideLinks.includes("/blog"));
  assert.ok(guideLinks.includes("/blog/category/airport-guides"));
  assert.ok(guideLinks.includes("/blog/category/bangkok"));
  assert.ok(guideLinks.includes("/blog/bkk-arrival-guide"));
  assert.ok(guideLinks.includes("/promotions"));
  assert.ok(guideLinks.includes("/promotions/songkran-2026"));
});

test("strictly excludes embed, admin, account, token, and private paths even when injected via dynamic inputs", () => {
  const forbiddenPaths = [
    "/embed",
    "/embed/quote",
    "/admin",
    "/admin/bookings",
    "/admin-setup",
    "/account",
    "/account/trips",
    "/agency",
    "/agency/trips",
    "/partner",
    "/partner/hub",
    "/driver",
    "/driver/trip/tok",
    "/trip/WD-123456",
    "/pay/WD-123456",
    "/chat-pay/123",
    "/quote/abc",
    "/itinerary/abc",
    "/f/tok",
    "/s/slug",
    "/liff",
    "/liff/trips",
    "/marketing/tok",
    "/reviews/submit/WD-123456",
    "/booking/confirmation/WD-123456",
    "/booking/check",
    "/reservation",
    "/maintenance",
    "/agencies/register",
    "//evil.example/phish",
    "https://evil.example/admin",
    "/blog/../admin",
  ];

  for (const bad of forbiddenPaths) {
    assert.equal(isAllowedPublicSitemapHref(bad), false, `Must reject forbidden path: ${bad}`);
  }

  // Public routes that share prefixes with forbidden ones MUST remain allowed
  for (const allowed of ["/partners", "/drivers", "/trips", "/trips/ayutthaya", "/stops", "/reviews", "/agencies", "/booking/manage", "/sitemap"]) {
    assert.equal(isAllowedPublicSitemapHref(allowed), true, `Must allow public path: ${allowed}`);
  }

  // Inject malicious/traversal slugs into every dynamic channel; transfer-routes and day-trips must fail closed
  const sections = buildHtmlSitemapSections({
    transfers: [
      { slug: "../admin", from: { name: "A", destination: "bangkok" }, to: { name: "B", destination: "pattaya" } },
      { slug: "/embed/quote", from: { name: "A", destination: "bangkok" }, to: { name: "B", destination: "pattaya" } },
    ],
    packages: [
      { slug: "../trip/WD-999", name: "Bad Trip" },
      { slug: "sub/../../pay/WD-999", name: "Bad Pay" },
    ],
    posts: [
      { slug: "../reviews/submit/WD-1", title: "Bad Review", categories: ["../admin", "Valid Guide"] },
      { slug: "embed/quote", title: "Bad Embed", categories: ["embed/quote"] },
      { slug: "clean-guide", title: "Clean Guide", categories: ["Guides"] },
    ],
    promotions: [
      { slug: "../admin-setup", title: "Bad Admin" },
      { slug: "pay/WD-1", title: "Bad Pay" },
    ],
  });

  // Conditional transfer-routes omits itself when no valid transfers survive; day-trips retains only safe /trips
  assert.equal(sections.some((s) => s.id === "transfer-routes"), false);
  assert.deepEqual(sections.find((s) => s.id === "day-trips")?.links, [{ label: "All private day trips", href: "/trips" }]);

  const hrefs = sections.flatMap((s) => s.links.map((l) => l.href));
  assert.ok(hrefs.includes("/blog/clean-guide"));
  for (const href of hrefs) {
    assert.equal(isAllowedPublicSitemapHref(href), true, `Leaked unsafe href: ${href}`);
    assert.doesNotMatch(href, /embed|admin|\/trip\/|\/pay\/|reviews\/submit|booking\/confirmation|agencies\/register/i);
  }
});

test("loadHtmlSitemapSections fails soft when D1 loaders reject", async () => {
  const sections = await loadFailingSections();
  assert.ok(sections.length >= 8, "Static sections still render when D1 fails");
  assert.equal(sections.some((s) => s.id === "transfer-routes"), false);
  assert.deepEqual(sections.find((s) => s.id === "day-trips")?.links, [{ label: "All private day trips", href: "/trips" }]);
  assert.ok(sections.some((s) => s.id === "services"));
  assert.ok(sections.some((s) => s.id === "company-and-policies"));
});
