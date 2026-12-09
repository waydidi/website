import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { PRE_HIDE } from "../lib/site-languages.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

test("Self-hosted Noto Sans Thai variable font and unified semantic design tokens are configured", () => {
  const fontFile = path.join(root, "public/fonts/noto-sans-thai-thai-wght-normal.woff2");
  assert.equal(existsSync(fontFile), true, "Missing public/fonts/noto-sans-thai-thai-wght-normal.woff2");
  assert.ok(statSync(fontFile).size > 10_000, "Thai WOFF2 looks unexpectedly small");

  const fontsCss = read("app/fonts.css");
  assert.match(fontsCss, /font-family:\s*'Noto Sans Thai Variable'/);
  assert.match(fontsCss, /noto-sans-thai-thai-wght-normal\.woff2/);

  const globals = read("app/globals.css");
  for (const token of [
    "--surface-canvas",
    "--surface-card",
    "--surface-muted",
    "--border-hairline",
    "--text-primary",
    "--text-muted",
    "--shadow-card",
    "--shadow-floating",
    "--font-display",
    "--font-ui",
    "Noto Sans Thai Variable",
  ]) {
    assert.equal(globals.includes(token), true, `app/globals.css missing ${token}`);
  }
  assert.doesNotMatch(globals, /\.no-scrollbar\s*\{/);
  for (const token of ["--font-display", "--font-ui", "--font-sans"]) {
    assert.match(
      globals,
      new RegExp(`${token}:\\s*"Figtree Variable",\\s*"Noto Sans Thai Variable",\\s*"Inter Variable"`),
      `app/globals.css ${token} should lead with Figtree Variable + Noto Sans Thai Variable`,
    );
  }
  assert.doesNotMatch(globals, /font-feature-settings:\s*"cv11"/);
});

test("BookingFlow code-splits post-search views with next/dynamic and uses responsive hero <picture>", () => {
  const source = read("components/home/booking-flow.tsx");
  assert.match(source, /import dynamic from "next\/dynamic"/);
  assert.match(source, /const BookingResultsMap = dynamic\(/);
  assert.match(source, /const CheckoutSummary = dynamic\(/);
  assert.match(source, /const MultiCityForm = dynamic\(/);
  assert.match(source, /const BookingDetailsStep = dynamic\(/);
  assert.match(source, /const FlightDetailsStep = dynamic\(/);
  assert.match(source, /<picture/);
  assert.match(source, /hero-home-mobile\.webp/);
  assert.match(source, /hero-hourly-mobile\.webp/);
  assert.match(source, /hero-hourly\.webp/);
  assert.match(source, /fetchPriority="high"/);

  const mobileHero = path.join(root, "public/hero-home-mobile.webp");
  const desktopHero = path.join(root, "public/hero-home.webp");
  assert.equal(existsSync(mobileHero), true, "Missing public/hero-home-mobile.webp");
  assert.ok(
    statSync(mobileHero).size < statSync(desktopHero).size / 2,
    "Mobile hero WebP should be less than half the desktop hero size",
  );

  const mobileHourlyHero = path.join(root, "public/hero-hourly-mobile.webp");
  const desktopHourlyHero = path.join(root, "public/hero-hourly.webp");
  assert.equal(existsSync(mobileHourlyHero), true, "Missing public/hero-hourly-mobile.webp");
  assert.equal(existsSync(desktopHourlyHero), true, "Missing public/hero-hourly.webp");
  assert.ok(
    statSync(mobileHourlyHero).size < statSync(desktopHourlyHero).size / 2,
    "Mobile hourly hero WebP should be less than half the desktop hourly hero size",
  );
});

test("SkeletonReveal runs on GPU compositor properties (opacity + transform) and is adopted in Partner Hub", () => {
  const globals = read("app/globals.css");
  const skelSection = globals.slice(globals.indexOf(".t-skel {"), globals.indexOf("@media (prefers-reduced-motion: reduce)", globals.indexOf(".t-skel {")));
  assert.match(skelSection, /transform:\s*translate3d/);
  assert.doesNotMatch(skelSection, /filter:\s*blur/);

  for (const rel of [
    "components/partner-hub/bookings-panel.tsx",
    "components/partner-hub/history-panel.tsx",
  ]) {
    const src = read(rel);
    assert.match(src, /SkeletonReveal/, `${rel} should use SkeletonReveal`);
    assert.match(src, /PartnerListSkeleton/, `${rel} should use PartnerListSkeleton`);
  }
});

test("Site translation pre-hide does not blank the whole body for LCP, skips URL-language routes, and parses as valid top-level JS", () => {
  const globals = read("app/globals.css");
  assert.doesNotMatch(globals, /html\.wd-tx body\s*\{\s*visibility:\s*hidden/);
  assert.match(globals, /html\.wd-tx #main-content/);

  const langs = read("lib/site-languages.ts");
  assert.match(langs, /dataset\.urlLanguage/);
  assert.match(langs, /800/);
  assert.doesNotMatch(langs, /2500/);

  // Must parse cleanly as a top-level <script> (no illegal top-level return).
  assert.doesNotThrow(() => new vm.Script(PRE_HIDE));
});
