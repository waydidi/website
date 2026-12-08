import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const layoutSrc = root("components/legal-document-page.tsx");
const termsSrc = root("app/terms/page.tsx");
const refundSrc = root("app/refund-policy/page.tsx");

test("shared LegalDocumentPage locks hero, 640px reading column, semantic header avoidance, and PublicFooter", () => {
  assert.match(layoutSrc, /<main className="font-home bg-white text-ink">/);
  assert.match(layoutSrc, /aria-label="Document header"/);
  assert.match(layoutSrc, /bg-plum/);
  assert.match(layoutSrc, /max-w-\[640px\]/);
  assert.match(layoutSrc, /<PublicFooter \/>/);
  assert.match(layoutSrc, /breadcrumbSchema\(crumbs\)/);
  assert.equal(/<header\b/.test(stripComments(layoutSrc)), false, "never render <header> inside <main> because globals.css hides main > header:first-child");
  assert.equal(/transferServiceSchema|"@type":\s*"Service"/.test(layoutSrc), false);
});

test("both /terms and /refund-policy use LegalDocumentPage and dynamic single-source constants", () => {
  for (const [label, src] of [
    ["app/terms/page.tsx", termsSrc],
    ["app/refund-policy/page.tsx", refundSrc],
  ]) {
    assert.match(src, /from "@\/components\/legal-document-page"/, label);
    assert.match(src, /<LegalDocumentPage\b/, label);
    assert.match(src, /from "@\/lib\/refund-policy"/, label);
    assert.match(src, /from "@\/lib\/waiting-policy"/, label);
    assert.match(src, /from "@\/lib\/contact"/, label);
    assert.equal(/<header\b/.test(stripComments(src)), false, `${label} must not render <header>`);
    assert.equal(/transferServiceSchema/.test(src), false, `${label} must not emit Service JSON-LD`);
  }
});

test("/refund-policy preserves CancellationPolicyOptions and keyboard-accessible refund schedule table", () => {
  assert.match(refundSrc, /<CancellationPolicyOptions\b/);
  assert.match(refundSrc, /tabIndex=\{0\}[\s\S]*role="region"[\s\S]*aria-label="Refund amounts"/);
  assert.match(refundSrc, /href[:=]\s*"\/terms"/);
  assert.match(termsSrc, /href[:=]\s*"\/refund-policy"/);
});
