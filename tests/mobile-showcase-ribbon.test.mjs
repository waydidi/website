import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

test("MobileShowcaseSection uses the curvy loop-de-loop ribbon path with once-only viewport trigger and no guide/shimmer overlays", () => {
  const src = read("components/home/mobile-showcase-section.tsx");

  assert.match(src, /^"use client";/, "MobileShowcaseSection is a client component for IntersectionObserver draw trigger");
  assert.match(src, /const COASTAL_RIBBON_PATH\s*=\s*"M -24\s+102[\s\S]*1464\s+40"/);
  assert.match(src, /viewBox="0 0 1440 240"/, "SVG viewBox has vertical headroom for the right loop-de-loop and lower switchback");
  assert.match(src, /new IntersectionObserver\(/, "Draws once when entering the viewport");
  assert.match(src, /observer\.disconnect\(\)/, "Disconnects observer after first reveal");
  assert.match(src, /onAnimationEnd=\{\(\) => setRibbonState\("done"\)\}/, "Settles into static done state after 1.75s");
  assert.doesNotMatch(src, /mobile-showcase-ribbon-flow|data-mobile-showcase-ribbon-flow/, "Removes infinite shimmer path");
  assert.doesNotMatch(src, /strokeOpacity="0\.34"/, "Removes dim background guide track so draw-in reveals cleanly");

  const svgMatch = src.match(/<svg\b[^>]*data-mobile-showcase-ribbon=""[\s\S]*?<\/svg>/);
  assert.ok(svgMatch, "Renders the coastal ribbon SVG");
  const pathCount = (svgMatch[0].match(/<path\b/g) ?? []).length;
  assert.equal(pathCount, 1, "Coastal ribbon SVG renders a single crisp solid neon-lime path");
});

test("globals.css animates mobile-showcase-ribbon-draw once over 1.75s with forwards fill and honors prefers-reduced-motion", () => {
  const css = read("app/globals.css");

  assert.match(
    css,
    /@keyframes mobile-showcase-ribbon-draw\s*\{\s*0%\s*\{\s*stroke-dashoffset:\s*100;\s*\}\s*100%\s*\{\s*stroke-dashoffset:\s*0;\s*\}\s*\}/,
    "Keyframes draw strictly from offset 100 to 0 without reversing",
  );
  assert.match(
    css,
    /\.mobile-showcase-ribbon-draw\.is-playing\s*\{[\s\S]*animation:\s*mobile-showcase-ribbon-draw\s+1\.75s\s+cubic-bezier\([^)]+\)\s+1\s+forwards;/,
    "Ribbon draw runs once over 1.75s and stops statically at forwards end state",
  );
  assert.doesNotMatch(
    css,
    /mobile-showcase-ribbon-draw[^\n]*infinite|mobile-showcase-ribbon-flow/,
    "No infinite loop or shimmer remains for the showcase ribbon",
  );
  assert.match(
    css,
    /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.mobile-showcase-ribbon-draw\s*\{\s*animation:\s*none !important;\s*stroke-dasharray:\s*none;\s*stroke-dashoffset:\s*0;\s*\}/,
    "Reduced-motion renders completed static ribbon immediately",
  );
});
