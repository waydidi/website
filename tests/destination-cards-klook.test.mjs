import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const cardsSrc = read("components/home/destination-cards.tsx");
const carouselSrc = read("components/home/destination-carousel.tsx");
const approvedTranslations = new Set(JSON.parse(read("lib/site-translation-sources.json")));

test("DestinationCards renders Klook-style header, white surface, and server-rendered portrait destination links", () => {
  assert.equal(/^"use client"/m.test(cardsSrc), false, "DestinationCards stays a Server Component for SEO links");
  assert.match(cardsSrc, /bg-white/);
  assert.match(cardsSrc, /max-w-\[1180px\]/);
  assert.match(cardsSrc, /Our destinations/);
  assert.equal(/Where to next\?/.test(cardsSrc), false, "old heading should be removed");
  assert.equal(/See more/.test(cardsSrc), false, "See more link should be removed from DestinationCards");
  assert.equal(/href="\/destinations"/.test(cardsSrc), false, "top-level /destinations link should be removed from DestinationCards");
  assert.match(cardsSrc, /href=\{`\/destinations\/\$\{destination\.slug\}`\}/);
  assert.match(cardsSrc, /aspect-\[3\/4\]/);
  assert.match(cardsSrc, /rounded-\[16px\]/);
  assert.match(cardsSrc, /destination\.name/);
  assert.match(cardsSrc, /destination\.kicker/);
  assert.equal(/activities/i.test(cardsSrc), false, "never copy Klook's fake activity counts");
});

test("DestinationCarousel provides accessible horizontal scroll track and desktop chevron controls", () => {
  assert.match(carouselSrc, /^"use client";/m);
  assert.match(carouselSrc, /role="region"/);
  assert.match(carouselSrc, /tabIndex=\{0\}/);
  assert.match(carouselSrc, /overflow-x-auto/);
  assert.match(carouselSrc, /overscroll-x-contain/);
  assert.match(carouselSrc, /snap-x snap-mandatory/);
  assert.match(carouselSrc, /aria-label="Scroll destinations left"/);
  assert.match(carouselSrc, /aria-label="Scroll destinations right"/);
});

test("new visible destination section UI copy is approved in site-translation-sources.json", () => {
  for (const label of [
    "Our destinations",
    "Waydidi destinations — scroll to explore",
    "Scroll destinations left",
    "Scroll destinations right",
  ]) {
    assert.equal(approvedTranslations.has(label), true, `Missing translation source: ${label}`);
  }
});
