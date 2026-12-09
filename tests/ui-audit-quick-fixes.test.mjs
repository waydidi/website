import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

test("RootLayout preloads primary variable font and uses AA-compliant skip link contrast", () => {
  const source = read("app/layout.tsx");
  assert.match(source, /rel="preload"[^>]*figtree-latin-wght-normal\.woff2/);
  assert.doesNotMatch(source, /rel="preload"[^>]*inter-latin-wght-normal\.woff2/);
  assert.match(source, /focus:text-brand-deep/);
  assert.doesNotMatch(source, /focus:text-brand-text/);
});

test("SiteHeader enforces WCAG AA contrast and uses Radix DialogPrimitive for the mobile drawer", () => {
  const source = read("components/site-header.tsx");
  assert.doesNotMatch(source, /#E57A00/i);
  assert.doesNotMatch(source, /bg-brand[^"]*text-white/);
  assert.match(source, /DialogPrimitive\.Root/);
  assert.match(source, /DialogPrimitive\.Content/);
  assert.match(source, /DialogPrimitive\.Title/);
  assert.match(source, /id="mobile-menu"/);
  assert.match(source, /text-brand-deep/);
  assert.match(source, /bg-brand[^"]*text-ink/);
});

test("BookingFlow & HeroServiceTabs use white active hero CTAs, 44px clear targets, alert semantics, and hero scrim", () => {
  const booking = read("components/home/booking-flow.tsx");
  assert.match(booking, /disabled=\{loading\}/);
  assert.match(booking, /aria-busy=\{loading\}/);
  assert.match(booking, /bg-brand[^"]*text-white/);
  assert.match(booking, /before:-inset-3/);
  assert.match(booking, /role="alert"/);
  assert.doesNotMatch(booking, /text-\[#9AA0AC\]/);
  assert.doesNotMatch(booking, /bg-black\/15/);

  const tabs = read("components/home/hero-service-tabs.tsx");
  assert.match(tabs, /ArrowRight/);
  assert.match(tabs, /tabIndex=/);
  assert.match(tabs, /isTransfer \? "font-semibold text-white"/);
  assert.match(tabs, /isHourly \? "font-semibold text-white"/);
  assert.match(tabs, /text-slate-700 hover:text-ink/);
});

test("PopularTransferRoutes and TopDayTripsSection support roving tabindex, tabpanel semantics, 44px tap targets, edge fade, and tabular-nums", () => {
  for (const rel of [
    "components/home/popular-transfer-routes.tsx",
    "components/city/top-day-trips-section.tsx",
  ]) {
    const source = read(rel);
    assert.match(source, /ArrowRight/, `${rel} missing ArrowRight handler`);
    assert.match(source, /ArrowLeft/, `${rel} missing ArrowLeft handler`);
    assert.match(source, /tabIndex=\{active \? 0 : -1\}/, `${rel} missing roving tabIndex`);
    assert.match(source, /role="tabpanel"/, `${rel} missing role="tabpanel"`);
    assert.match(source, /min-h-tap/, `${rel} missing 44px tap height`);
    assert.match(source, /mask-image:linear-gradient/, `${rel} missing right-edge scroll fade`);
    assert.match(source, /tabular-nums/, `${rel} missing tabular-nums`);
  }
});
