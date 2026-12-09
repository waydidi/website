import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

const REQUIRED_TRACK_ROUTES = [
  "/fleet",
  "/airports",
  "/airport-vip-fast-track",
  "/cruise-port-transfers",
  "/island-ferry-transfers",
  "/golf-transfers",
  "/stops",
  "/reviews",
  "/gift-cards",
  "/corporate",
  "/events",
  "/hotels",
  "/vacation-rentals",
  "/creators",
  "/developers",
  "/sustainability",
  "/press",
  "/careers",
];

const EXPECTED_COMPANY_LINKS = [
  { href: "/about", publicLabel: "About us", homeKey: 't("footer.aboutUs")' },
  { href: "/contact", publicLabel: "Contact", homeKey: 't("footer.contact")' },
  { href: "/blog", publicLabel: "Travel guides", homeKey: 't("nav.blog")' },
  { href: "/partners", publicLabel: "Become our partner", homeKey: 't("footer.becomeOurPartner")' },
  {
    href: "/refund-policy",
    publicLabel: "Refund & Cancellation policy",
    homeKey: 't("footer.refundCancellationPolicy")',
  },
  { href: "/sitemap", publicLabel: "Sitemap", homeKey: 't("footer.sitemap")' },
];

test("PublicPathHeader excludes /embed so /embed/quote renders chromeless from SSR", () => {
  const headerSrc = read("components/public-header.tsx");
  assert.match(headerSrc, /OWN_HEADER\s*=\s*\[[^\]]*"\/embed"/);
  assert.equal(existsSync(path.join(root, "app/embed/quote/page.tsx")), true);
});

test("all 18 Track 1-6 routes are wired into lib/html-sitemap.ts and every target page exists", () => {
  const htmlSitemap = read("lib/html-sitemap.ts");
  assert.equal(existsSync(path.join(root, "app/sitemap/page.tsx")), true);

  for (const route of REQUIRED_TRACK_ROUTES) {
    assert.ok(
      htmlSitemap.includes(`"${route}"`),
      `lib/html-sitemap.ts missing link to ${route}`,
    );
    const pagePath = path.join(root, "app", route.slice(1), "page.tsx");
    assert.equal(existsSync(pagePath), true, `Missing page file for ${route}: ${pagePath}`);
  }
});

test("both PublicFooter and WaydidiFooter render the single Company section with exact 6 links in order", () => {
  const publicFooter = read("components/public-footer.tsx");
  assert.equal((publicFooter.match(/<FooterLinkGroup\b/g) ?? []).length, 1);
  assert.ok(publicFooter.includes('title="Company"'), 'public-footer.tsx missing title="Company"');

  let prevPublicIdx = -1;
  for (const { href, publicLabel } of EXPECTED_COMPANY_LINKS) {
    const entry = `{ label: "${publicLabel}", href: "${href}" }`;
    const idx = publicFooter.indexOf(entry);
    assert.ok(idx > -1, `public-footer.tsx missing Company link ${entry}`);
    assert.ok(idx > prevPublicIdx, `public-footer.tsx Company link out of order: ${href}`);
    prevPublicIdx = idx;
  }

  const homeFooter = read("components/home/footer.tsx");
  assert.equal((homeFooter.match(/<FooterLinks\b/g) ?? []).length, 1);
  assert.ok(homeFooter.includes('title={t("footer.company")}'), 'home/footer.tsx missing title={t("footer.company")}');

  let prevHomeIdx = -1;
  for (const { href, homeKey } of EXPECTED_COMPANY_LINKS) {
    const entry = `{ label: ${homeKey}, href: "${href}" }`;
    const idx = homeFooter.indexOf(entry);
    assert.ok(idx > -1, `home/footer.tsx missing Company link ${entry}`);
    assert.ok(idx > prevHomeIdx, `home/footer.tsx Company link out of order: ${href}`);
    prevHomeIdx = idx;
  }
});
