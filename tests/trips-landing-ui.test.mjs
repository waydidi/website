import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

const TRIPS_UI_FILES = [
  "app/trips/page.tsx",
  "components/trips/trips-hero-search.tsx",
  "components/trips/trips-carousel.tsx",
  "components/trips/trips-landing-view.tsx",
];

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true, hmr: false },
  plugins: [
    {
      name: "trips-ui-next-mocks",
      enforce: "pre",
      resolveId(id) {
        if (id === "next/link") return "\0next-link";
      },
      load(id) {
        if (id === "\0next-link") {
          return `import React from "react";
export default function Link({ href, children, ...rest }) {
  return React.createElement("a", { href: typeof href === "string" ? href : String(href ?? "#"), ...rest }, children);
}`;
        }
      },
    },
  ],
});

after(async () => {
  await vite.close();
});

const { buildTripsLandingData } = await vite.ssrLoadModule("/lib/trips-landing.ts");
const { TripsLandingView } = await vite.ssrLoadModule("/components/trips/trips-landing-view.tsx");

test("PublicPathHeader places /trips in HOMEPAGES (not OWN_HEADER) so /trips/[slug] keeps sticky SiteHeader", () => {
  const src = read("components/public-header.tsx");
  const homepagesMatch = src.match(/const HOMEPAGES\s*=\s*\[([^\]]+)\]/);
  assert.ok(homepagesMatch, "Expected HOMEPAGES array in components/public-header.tsx");
  assert.match(homepagesMatch[1], /"\/trips"/, "HOMEPAGES must include /trips");

  const ownHeaderMatch = src.match(/const OWN_HEADER\s*=\s*\[([^\]]+)\]/);
  assert.ok(ownHeaderMatch, "Expected OWN_HEADER array in components/public-header.tsx");
  assert.doesNotMatch(
    ownHeaderMatch[1],
    /"\/trips"/,
    "OWN_HEADER must NOT include /trips (which would hide sticky SiteHeader on /trips/[slug])",
  );
});

test("app/trips/page.tsx mounts SiteHeader overlay + WaydidiFooter, never calls notFound() or cookies(), and emits BreadcrumbList + ItemList", () => {
  const src = read("app/trips/page.tsx");
  assert.match(src, /<SiteHeader\s+overlay\s*\/>/);
  assert.match(src, /<WaydidiFooter\s+locale="en"\s*\/>/);
  assert.match(src, /await loadTripsLandingData\(\)/);
  assert.match(src, /breadcrumbSchema\(/);
  assert.match(src, /"@type":\s*"ItemList"/);
  assert.doesNotMatch(src, /\bnotFound\b/, "/trips must always return HTTP 200 and never call notFound()");
  assert.doesNotMatch(src, /\bcookies\s*\(/, "/trips must stay edge-cache-safe with zero server cookies() reads");
  assert.doesNotMatch(src, /next\/headers/, "/trips must not import next/headers");
});

test("Trips UI files enforce strict brand, contrast, CSP, refund copy, and non-tabbed directory invariants", () => {
  for (const rel of TRIPS_UI_FILES) {
    const src = read(rel);
    assert.doesNotMatch(src, /role=["']tab(?:panel|list)?["']/i, `${rel} must not render tabs`);
    assert.doesNotMatch(src, /Top countries to visit/i, `${rel} must omit Top countries to visit`);
    assert.doesNotMatch(src, /getyourguide/i, `${rel} must contain zero GetYourGuide trademarks or links`);
    assert.doesNotMatch(src, /<style[\s>]/i, `${rel} must contain zero inline <style> tags`);
    assert.doesNotMatch(src, /\b24\s*hours?\b/i, `${rel} must never hardcode 24 hours refund copy`);
    // Reject any className combining bg-brand with text-white
    assert.doesNotMatch(
      src,
      /className="[^"]*\bbg-brand\b[^"]*\btext-white\b[^"]*"/,
      `${rel} must never use text-white on bg-brand`,
    );
    assert.doesNotMatch(
      src,
      /className="[^"]*\btext-white\b[^"]*\bbg-brand\b[^"]*"/,
      `${rel} must never use text-white on bg-brand`,
    );
  }
});

test("TripsLandingView SSR renders all 7 sections, 3 split directory headings visibly at once, 48-hour refund copy, and zero tabs", () => {
  const data = buildTripsLandingData({
    packages: [
      {
        id: "pkg-1",
        slug: "ayutthaya-temples-private",
        city: "ayutthaya",
        name: "Ayutthaya Ancient Temples & River Cruise",
        kind: "full_day",
        highlights: ["Wat Mahathat", "Wat Chaiwatthanaram"],
        coverImage: "/destinations/ayutthaya.webp",
        prices: { sedan: 3600, suv: 4200 },
        published: true,
      },
    ],
  });

  const html = renderToStaticMarkup(React.createElement(TripsLandingView, { data }));

  // Hero + search controls
  assert.match(html, /Private day trips across Thailand/);
  assert.match(html, /role="combobox"/);
  assert.match(html, /Anytime/);
  assert.match(html, /2 travelers/);
  assert.match(html, /bg-brand[^>]*text-ink/);

  // All section headings rendered simultaneously
  assert.match(html, /Top destinations in Thailand/);
  assert.match(html, /Attractions you can(?:&#x27;|')t miss/);
  assert.match(html, /Go beyond the guidebook/);
  assert.match(html, /Waydidi Private Original/);
  assert.match(html, /Adventures to plan your trip around/);
  assert.match(html, /Why book with Waydidi\?/);

  // Refund copy comes from data.whyBook (48 hours), never 24 hours
  assert.match(html, /48 hours before pickup/);
  assert.doesNotMatch(html, /\b24\s*hours?\b/i);

  // All 3 split directory sections visible simultaneously with numbered inline categories
  assert.match(html, /id="trips-dir-attractions-heading"[^>]*>Top attractions in Thailand</);
  assert.match(html, /id="trips-dir-destinations-heading"[^>]*>Top destinations in Thailand</);
  assert.match(html, /id="trips-dir-categories-heading"[^>]*>Top attraction categories</);
  assert.match(html, /1\.\s*Bangkok temples/);

  // Zero tabs, zero countries, zero fake wishlist hearts
  assert.doesNotMatch(html, /role="tab"/i);
  assert.doesNotMatch(html, /role="tabpanel"/i);
  assert.doesNotMatch(html, /Top countries to visit/i);
  assert.doesNotMatch(html, /wishlist/i);
});
