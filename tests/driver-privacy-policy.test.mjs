import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => readFile(`${root}/${rel}`, "utf8");

test("Driver Privacy Policy page defines metadata, dark #171D21 canvas, floating 752px white sheet, and uses <section> instead of <header>", async () => {
  const src = await read("app/drivers/privacy-policy/page.tsx");

  // Route metadata & canonical
  assert.match(src, /title:\s*"Driver Privacy Policy \| Waydidi Travel"/);
  assert.match(src, /canonical:\s*`\$\{SITE_URL\}\/drivers\/privacy-policy`/);
  assert.match(src, /<JsonLd data=\{breadcrumbSchema\(CRUMBS\)\} \/>/);

  // Exact dark canvas + floating white document sheet geometry
  assert.match(src, /bg-\[#171D21\]/);
  assert.match(src, /data-driver-privacy-canvas="true"/);
  assert.match(src, /data-driver-privacy-sheet="true"/);
  assert.match(src, /max-w-\[752px\]/);
  assert.match(src, /rounded-\[24px\] bg-white px-6 py-10[\s\S]*md:px-10 md:py-14/);
  assert.match(src, /Waydidi: Driver Privacy Policy/);
  assert.match(src, /<PublicFooter \/>/);

  // Critical CSS guard: must NOT use <header> as first child of <main>
  const mainBody = src.slice(src.indexOf("<main"));
  assert.doesNotMatch(mainBody, /<header\b/);
  assert.match(mainBody, /<section[\s\S]*aria-label="Driver privacy policy"/);
});

test("Driver Privacy Policy contains verified Waydidi PDPA details with zero Daytrip leakage", async () => {
  const src = await read("app/drivers/privacy-policy/page.tsx");

  assert.doesNotMatch(src, /daytrip/i, "Must contain zero Daytrip brand strings");
  assert.match(src, /16912020130/);
  assert.match(src, /import \{ SUPPORT_EMAIL, WHATSAPP, WHATSAPP_URL \} from "@\/lib\/contact"/);
  assert.match(src, /PDPA/);
  assert.match(src, /https:\/\/www\.pdpc\.or\.th/);
  assert.match(src, /\(1\) Who handles your data:/);
  assert.match(src, /\(2\) What data we handle, for what purpose, and on what lawful basis:/);
  assert.match(src, /\(3\) How long we keep your data:/);
  assert.match(src, /\(4\) Where your data is processed and cross-border transfers:/);
  assert.match(src, /\(5\) Your rights under Thailand PDPA:/);
  assert.match(src, /DRIVER DATA CATEGORIES, RECIPIENTS &amp; REQUEST PROCEDURES/);
  assert.match(src, /90 days/);
  assert.match(src, /\/data-deletion/);
  assert.match(src, /\/privacy/);
  assert.match(src, /\/safety-driver-standards/);
});

test("Sitemap and PublicFooter register /drivers/privacy-policy", async () => {
  const sitemap = await read("app/sitemap.ts");
  assert.match(sitemap, /path:\s*"\/drivers\/privacy-policy"/);

  const footer = await read("components/public-footer.tsx");
  assert.match(footer, /href="\/drivers\/privacy-policy"[\s\S]*Driver Privacy Policy/);
});
