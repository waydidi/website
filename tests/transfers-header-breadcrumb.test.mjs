import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

test("PublicPathHeader passes surface='light' only on /transfers sections and keeps default brand header elsewhere", () => {
  const src = read("components/public-header.tsx");
  assert.match(src, /inSection\(pathname,\s*"\/transfers"\)\s*\?\s*"light"\s*:\s*undefined/);
  assert.match(src, /<SiteHeader surface=\{surface\} \/>/);
});

test("SiteHeader supports surface='light' with white bar, orange logo, split LocalePicker, AA tinted Sign in pill, and dark mobile Menu", () => {
  const src = read("components/site-header.tsx");
  const navSrc = read("components/home/nav.tsx");
  const localeSrc = read("components/locale-picker.tsx");

  // Surface prop + light styling
  assert.match(src, /surface\?:\s*"brand"\s*\|\s*"light"/);
  assert.match(src, /surface\s*=\s*"brand"/);
  assert.match(src, /data-header-surface=\{surface\}/);
  assert.match(src, /border-b border-\[#DDE1E6\] bg-white text-\[#171D21\]/);
  assert.match(src, /const light = isLightSurface \|\| \(scrolled && !menuOpen\);/);
  assert.match(src, /<StorefrontCobrandLockup[\s\S]*light=\{light\}/);

  // NavDropdown supports light surface focus/hover styling
  assert.match(navSrc, /light\?:\s*boolean/);
  assert.match(navSrc, /text-\[#171D21\] transition hover:text-brand-deep focus-visible:ring-brand-deep/);
  assert.match(src, /<NavDropdown[\s\S]*light=\{isLightSurface\}/);

  // Split LocalePicker renders side-by-side Language + Currency triggers opening matching tabs
  assert.match(src, /<LocalePicker variant=\{isLightSurface \? "split" : "compact"\}/);
  assert.match(localeSrc, /variant\?:\s*"compact"\s*\|\s*"split"/);
  assert.match(localeSrc, /data-locale-trigger="language"/);
  assert.match(localeSrc, /setTab\("languages"\);\s*setOpen\(true\);/);
  assert.match(localeSrc, /language\.code\.toUpperCase\(\)/);
  assert.match(localeSrc, /data-locale-trigger="currency"/);
  assert.match(localeSrc, /setTab\("currency"\);\s*setOpen\(true\);/);
  assert.match(localeSrc, /CURRENCY_SYMBOLS\[currency\]/);

  // Soft tinted Sign in pill with CarFront icon + WCAG AA contrast (#A64F00 on #FFF3E6 = 5.14:1)
  assert.match(src, /data-header-signin="pill"/);
  assert.match(src, /rounded-full bg-\[#FFF3E6\] px-4 py-2 text-\[15\.33px\] font-semibold text-\[#A64F00\]/);
  assert.match(src, /<CarFront size=\{16\} aria-hidden="true" \/>/);

  // Mobile Menu button uses dark charcoal on light surface
  assert.match(src, /isLightSurface \? "text-\[#171D21\] focus-visible:ring-brand-deep"/);
});

test("SiteHeader desktop scrolled white nav uses black text, +1pt (15.33px) font size, visible focus rings, and keeps mobile untouched", () => {
  const src = read("components/site-header.tsx");
  const navSrc = read("components/home/nav.tsx");
  const localeSrc = read("components/locale-picker.tsx");

  // Desktop nav increases by +1pt (14px -> 15.33px) and switches to black text when scrolled onto white on brand surface
  assert.match(src, /const scrolledOnBrand = !isLightSurface && light;/);
  assert.match(
    src,
    /<nav className=\{`hidden items-center text-\[15\.33px\] font-medium xl:flex \$\{isLightSurface \? "gap-7 text-\[#171D21\]" : scrolledOnBrand \? "gap-6 text-black" : "gap-6"\}`\}>/,
  );
  assert.match(src, /<LocalePicker variant=\{isLightSurface \? "split" : "compact"\} className="text-\[15\.33px\]" \/>/);

  // LocalePicker avoids colliding text-[13.5px]/text-[14px] when a custom font-size is passed, preserving mobile default
  assert.match(localeSrc, /const hasCustomTextSize = /);
  assert.match(localeSrc, /const splitTextSize = hasCustomTextSize \? "" : "text-\[14px\]";/);
  assert.match(localeSrc, /const compactTextSize = hasCustomTextSize \? "" : "text-\[13\.5px\]";/);

  // Focus rings on brand nav items adapt to currentColor so they stay visible on scrolled white header
  assert.match(navSrc, /focus-visible:ring-current/);
  assert.doesNotMatch(navSrc, /focus-visible:ring-white\/80/);
  assert.match(localeSrc, /focus-visible:ring-current/);
  assert.doesNotMatch(localeSrc, /focus-visible:ring-white\/70/);

  // Mobile Menu button and drawer LocalePicker stay untouched
  assert.match(src, /px-1 text-\[16px\] font-medium transition-colors duration-300/);
  assert.match(src, /<div className="shrink-0 text-plum">\s*<LocalePicker \/>\s*<\/div>/);
});

test("/transfers/[slug] renders single-bottom-border breadcrumb aligned to max-w-[1200px] px-5 with Home > Transfers > Destinations > [Origin City] > [Route] and synced JSON-LD", () => {
  const src = read("app/transfers/[slug]/page.tsx");

  // Single bottom hairline (no border-y double border with white header)
  assert.match(src, /<div className="border-b border-\[#DDE1E6\] bg-white">/);
  assert.doesNotMatch(src, /border-y border-\[#DDE1E6\] bg-white/);

  // Left-aligned to header column max-w-[1200px] px-5
  assert.match(src, /aria-label="Breadcrumb"[\s\S]*mx-auto flex h-12 max-w-\[1200px\] items-center overflow-x-auto whitespace-nowrap px-5/);

  // Hierarchy: Home -> Transfers -> Destinations -> [Origin City when routesIndexLive] -> Route
  assert.match(src, /const originCity = transferCity\(route\.from\.destination\);/);
  assert.match(src, /\{\s*name:\s*"Home",\s*path:\s*"\/"\s*\}/);
  assert.match(src, /name:\s*"Transfers",\s*path:\s*routesIndexLive\s*\?\s*"\/transfers"\s*:\s*"\/#popular-transfer-routes-heading"/);
  assert.match(src, /\{\s*name:\s*"Destinations",\s*path:\s*"\/destinations"\s*\}/);
  assert.match(src, /routesIndexLive && originCity[\s\S]*path:\s*`\/transfers\/city\/\$\{originCity\.slug\}`/);
  assert.match(src, /\{\s*name:\s*routeTitle,\s*path:\s*`\/transfers\/\$\{route\.slug\}`\s*\}/);

  // Underlined parent links, plain normal-weight current page, muted ChevronRight separators, synced JsonLd
  assert.match(src, /underline decoration-\[#171D21\]\/75 underline-offset-\[3px\]/);
  assert.match(src, /aria-current="page" className="font-normal text-\[#171D21\]"/);
  assert.match(src, /<ChevronRight size=\{14\} className="shrink-0 text-\[#6E7681\]"/);
  assert.match(src, /breadcrumbSchema\(crumbs\)/);
});
