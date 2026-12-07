import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

test("SiteHeader mobile menu pops down full-width from the top in 400ms with no right-side drawer classes", () => {
  const headerSrc = read("components/site-header.tsx");
  const cssSrc = read("app/globals.css");

  assert.match(headerSrc, /data-mobile-menu-sheet="top"/);
  assert.match(headerSrc, /mobile-menu-top-sheet fixed inset-x-0 top-0 z-50 flex h-\[100dvh\] max-h-\[100dvh\] w-full/);
  assert.match(headerSrc, /duration-\[400ms\]/);
  assert.match(headerSrc, /id="mobile-menu"/);
  assert.doesNotMatch(headerSrc, /slide-in-from-right|slide-out-to-right|w-\[82vw\]|max-w-\[340px\]|inset-y-0 right-0/);

  assert.match(cssSrc, /@keyframes waydidi-mobile-menu-down[\s\S]*translate3d\(0,\s*-100%,\s*0\)/);
  assert.match(cssSrc, /@keyframes waydidi-mobile-menu-up[\s\S]*translate3d\(0,\s*-100%,\s*0\)/);
  assert.match(cssSrc, /\.mobile-menu-top-sheet\[data-state="open"\][\s\S]*400ms/);
  assert.match(cssSrc, /\.mobile-menu-top-sheet\[data-state="closed"\][\s\S]*400ms/);
  assert.match(cssSrc, /\.mobile-menu-top-sheet\s*\{\s*animation:\s*none !important;\s*\}/);
});
