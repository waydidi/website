import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => readFile(`${root}/${rel}`, "utf8");

test("/drivers page implements all 9 blueprint bands with exact color tokens, <section> first child, and zero Daytrip leakage", async () => {
  const page = await read("app/drivers/page.tsx");
  const faq = await read("components/drivers/driver-faq.tsx");
  const mockups = await read("components/drivers/trip-link-mockups.tsx");
  const form = await read("components/drivers/driver-form.tsx");

  for (const [name, src] of [
    ["app/drivers/page.tsx", page],
    ["components/drivers/driver-faq.tsx", faq],
    ["components/drivers/trip-link-mockups.tsx", mockups],
    ["components/drivers/driver-form.tsx", form],
  ]) {
    assert.doesNotMatch(src, /daytrip/i, `${name} must contain zero Daytrip strings`);
  }

  // First child of <main> must be <section>, never <header>
  const mainBody = page.slice(page.indexOf("<main"));
  assert.doesNotMatch(mainBody, /<header\b/);
  assert.match(mainBody, /<section[\s\S]*bg-\[#0D1012\]/);
  assert.match(page, /linear-gradient\(270deg, rgba\(13,16,18,0\) 5\.51%, #0D1012 100%\)/);

  // 5-item stats bar with #C1C7CD vertical dividers
  assert.match(page, /lg:border-l lg:border-\[#C1C7CD\] lg:pl-10/);
  for (const stat of ["Pre-booked", "Upfront fares", "Airport & intercity", "No app fees", "Local team"]) {
    assert.ok(page.includes(stat), `Missing stat pillar ${stat}`);
  }

  // Seamless white -> #F2F4F8 sheet & 4-col white Step cards
  assert.match(page, /rounded-t-\[32px\][\s\S]*linear-gradient\(180deg, #FFFFFF 20\.51%, #F2F4F8 59\.7%\)/);
  assert.match(page, /lg:grid lg:grid-cols-4 lg:gap-4/);
  for (const step of ["Step 1", "Step 2", "Step 3", "Step 4"]) {
    assert.ok(page.includes(`step: "${step}"`), `Missing onboarding ${step}`);
  }

  // Floating white 2-col Driver Tool sheet with 28px outlined circles & #DDE1E6 vertical connector
  assert.match(page, /rounded-\[32px\] bg-white py-20 lg:py-28/);
  assert.match(page, /size-7 shrink-0 place-items-center rounded-full border-\[1\.5px\] border-\[#171D21\] bg-white/);
  assert.match(page, /bg-\[#DDE1E6\]/);
  assert.match(page, /<TripLinkStackMockup \/>/);

  // 940px 234deg orange Join CTA banner
  assert.match(page, /max-w-\[940px\][\s\S]*linear-gradient\(234deg, #FF941A 0%, #E06A00 55%, #B85200 100%\)/);

  // Warm-cream #FFF3E6 FAQ band & 2-col multi-expand DriverFaq
  assert.match(page, /bg-\[#FFF3E6\] py-20 lg:py-28/);
  assert.match(faq, /new Set/);
  assert.match(faq, /lg:grid-cols-2 lg:items-start/);
  assert.match(faq, /text-\[#C96100\]/);
  assert.match(faq, /rounded-\[16px\] bg-white/);

  // Dark #171D21 showcase card with #2B3036 curved road SVG
  assert.match(page, /rounded-\[24px\] bg-\[#171D21\]/);
  assert.match(page, /stroke="#2B3036"/);

  // 4-column Thailand popular areas grid using live destinations
  assert.match(page, /lg:grid-cols-4[\s\S]*destinations\.map/);
  assert.match(page, /\/destinations\/\$\{d\.slug\}/);

  // Form consent links /drivers/privacy-policy & keeps Turnstile + honeypot
  assert.match(form, /href="\/drivers\/privacy-policy"/);
  assert.match(form, /useTurnstile\("driver_apply"\)/);
  assert.match(form, /name="company"/);
});
