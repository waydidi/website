import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

test("PublicPathHeader excludes /destinations in HOMEPAGES so BookingFlow renders a single overlay header", () => {
  const headerSrc = read("components/public-header.tsx");
  assert.match(headerSrc, /HOMEPAGES\s*=\s*\[[^\]]*"\/destinations"/);
  // Preserve existing OWN_HEADER entries untouched
  for (const section of ["/reservation", "/account", "/blog", "/embed", "/promotions"]) {
    assert.match(
      headerSrc,
      new RegExp(`OWN_HEADER\\s*=\\s*\\[[^\\]]*"${section.replace(/\//g, "\\/")}"`),
      `missing ${section} in OWN_HEADER`,
    );
  }
});

test("/destinations page implements all blueprint bands, SEO JSON-LD, zero-404 guards, and zero Daytrip or fake review leakage", () => {
  const pageSrc = read("app/destinations/page.tsx");

  // Band 1: BookingFlow hero + breadcrumb + live search
  assert.match(pageSrc, /<BookingFlow/);
  assert.match(pageSrc, /multiCity=\{multiCityEnabled\(\)\}/);
  assert.match(pageSrc, /title:\s*"Private Transfers & Day Trips Across Thailand"/);
  assert.match(pageSrc, /image:\s*"\/hero-home\.webp"/);
  assert.match(pageSrc, /homeSpacing:\s*true/);
  assert.match(pageSrc, /<Breadcrumbs crumbs=\{crumbs\} className="text-white"/);

  // SEO metadata & structured data
  assert.match(pageSrc, /export const metadata:\s*Metadata/);
  assert.match(pageSrc, /canonical:\s*`\$\{SITE_URL\}\/destinations`/);
  assert.match(pageSrc, /breadcrumbSchema\(crumbs\)/);
  assert.match(pageSrc, /"@type":\s*"ItemList"/);
  assert.match(pageSrc, /faqSchema\(faq\)/);

  // Band 2: Factual Waydidi trust strip (no fake TripAdvisor/Trustpilot counts)
  assert.match(pageSrc, /data-destinations-band="trust-strip"/);
  assert.match(pageSrc, /Free cancellation >24h before pickup/);
  assert.match(pageSrc, /60 min free airport flight-tracked waiting/);
  assert.match(pageSrc, /Fixed upfront THB fares, tolls included/);
  assert.match(pageSrc, /Verified Thai private drivers/);
  assert.doesNotMatch(pageSrc, /tripadvisor|trustpilot|5,314|1,079|2\+ million|app store|google play/i);

  // Band 3 & 4: Region Explorer + 12 Popular Cities & Airports
  assert.match(pageSrc, /<DestinationsExplorer/);
  for (const regionName of [
    "Bangkok & Central",
    "East Coast & Islands",
    "Andaman Coast",
    "Gulf Coast",
    "Northern Thailand",
    "Airports & Piers",
  ]) {
    assert.ok(pageSrc.includes(`"${regionName}"`), `Missing region section ${regionName}`);
  }
  const popularCityMatches = pageSrc.match(/id:\s*"pop-/g) ?? [];
  assert.equal(popularCityMatches.length, 12, "Band 4 must render 12 popular cities & airports");

  // Band 5: 6-Item Trust / USP Band (#FFF3E6)
  assert.match(pageSrc, /data-destinations-band="usp-grid"/);
  assert.match(pageSrc, /bg-\[#FFF3E6\]/);

  // Band 6 & 8: Conditional live D1 day trips & travel guides
  assert.match(pageSrc, /listPackages\(\{\s*publishedOnly:\s*true\s*\}\)/);
  assert.match(pageSrc, /dayTripCities\.length > 0/);
  assert.match(pageSrc, /publishedPosts\(\)/);
  assert.match(pageSrc, /guideItems\.length > 0/);

  // Band 9: 2-col FAQ
  assert.match(pageSrc, /<DestinationsFaq items=\{faq\}/);

  // Band 10 & 11: 4-col directories + Zero-404 guard
  assert.match(pageSrc, /data-destinations-band="popular-transfers"/);
  assert.match(pageSrc, /data-destinations-band="airports-specialized"/);
  assert.match(pageSrc, /publishedTransferRoutes\(\)/);
  assert.match(pageSrc, /transferHubs\(priced\)/);
  assert.match(pageSrc, /routePagesOn && pricedSlugs\.has\(route\.slug\)/);
  assert.match(pageSrc, /routePagesOn && pricedCities\.has\(citySlug\)/);
  assert.match(pageSrc, /transferBookingUrl\(route\)/);

  // Zero Daytrip brand leakage & preserve PublicFooter
  assert.doesNotMatch(pageSrc, /\bdaytrip\b|daytrip\.com/i);
  assert.match(pageSrc, /<PublicFooter \/>/);
});

test("Every local /destinations/*.webp image referenced in app/destinations/page.tsx exists on disk", () => {
  const pageSrc = read("app/destinations/page.tsx");
  const matches = [...pageSrc.matchAll(/\/destinations\/[a-z0-9-]+\.webp/g)].map((m) => m[0]);
  assert.ok(matches.length >= 12, "Expected destination webp images to be referenced");
  for (const rel of new Set(matches)) {
    const filePath = path.join(root, "public", rel.slice(1));
    assert.equal(existsSync(filePath), true, `Missing public asset: ${rel}`);
  }
});

test("DestinationsExplorer implements rounded-t-[32px] white sheet, semantic region filter pills with X clear, bright un-scrimmed photo cards, and accessible carousels", () => {
  const explorerSrc = read("components/destinations/destinations-explorer.tsx");

  assert.match(explorerSrc, /rounded-t-\[32px\] bg-white/);
  assert.match(explorerSrc, /aria-pressed=\{true\}/);
  assert.match(explorerSrc, /aria-pressed=\{false\}/);
  assert.match(explorerSrc, /aria-label=\{`Clear \$\{activeRegion\.name\} filter`\}/);
  assert.match(explorerSrc, /data-region-pill-active="true"/);
  assert.match(explorerSrc, /aspect-\[278\/264\]/);
  assert.match(explorerSrc, /rounded-\[20px\]/);
  assert.match(explorerSrc, /group-hover:scale-\[1\.04\]/);
  assert.match(explorerSrc, /left-3 top-3 rounded-full bg-white/);
  assert.match(explorerSrc, /aria-label=\{`Previous \$\{label\}`\}/);
  assert.match(explorerSrc, /aria-label=\{`Next \$\{label\}`\}/);
  assert.match(explorerSrc, /scrollbar-none/);
  assert.doesNotMatch(explorerSrc, /bg-gradient-to-t from-plum/, "Cards must stay bright and un-scrimmed");
  assert.doesNotMatch(explorerSrc, /\bdaytrip\b|daytrip\.com/i);
});

test("DestinationsFaq implements 2-column independent multi-expand accordion on #FFF3E6 with AAA See all FAQs CTA", () => {
  const faqSrc = read("components/destinations/destinations-faq.tsx");

  assert.match(faqSrc, /bg-\[#FFF3E6\]/);
  assert.match(faqSrc, /data-faq-columns="2"/);
  assert.match(faqSrc, /lg:grid-cols-2 lg:items-start/);
  assert.match(faqSrc, /aria-expanded=\{isOpen\}/);
  assert.match(faqSrc, /aria-controls=\{panelId\}/);
  assert.match(faqSrc, /href="\/faq"/);
  assert.match(faqSrc, /See all FAQs/);
  assert.match(faqSrc, /bg-brand[^\n"]*text-ink/);
  assert.doesNotMatch(faqSrc, /bg-brand[^\n"]*text-white/, "Never use white text on bg-brand orange");
  assert.doesNotMatch(faqSrc, /\bdaytrip\b|daytrip\.com/i);
});
