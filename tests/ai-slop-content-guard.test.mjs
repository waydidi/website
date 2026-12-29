import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  appType: "custom",
  configFile: false,
  root,
  cacheDir: path.join(root, ".wrangler", "vite-test-cache"),
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
});
after(async () => vite.close());

const publicContent = await vite.ssrLoadModule("/lib/public-content.ts");
const landing = await vite.ssrLoadModule("/lib/seo-landing-data.ts");
const stops = await vite.ssrLoadModule("/lib/sightseeing-stops-public.ts");
const blog = await vite.ssrLoadModule("/lib/blog-posts.ts");
const { AIRPORT_FREE_WAIT_MINUTES } = await vite.ssrLoadModule("/lib/waiting-policy.ts");
const { seoChecks, seoScore } = await vite.ssrLoadModule("/lib/blog-seo.ts");

// Keys whose values are code identifiers or asset paths, not customer-facing copy.
const NON_COPY_KEYS = new Set(["source", "seedKeys", "slug", "id", "icon", "tone"]);

/** Every customer-facing string in a module's runtime exports (identifier names are not included). */
function collectStrings(value, out = [], key = "") {
  if (typeof value === "string") {
    if (!NON_COPY_KEYS.has(key)) out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out, key);
  } else if (value && typeof value === "object" && !("$$typeof" in value)) {
    for (const [k, v] of Object.entries(value)) collectStrings(v, out, k);
  }
  return out;
}

const MODULES = {
  "lib/public-content.ts": publicContent,
  "lib/seo-landing-data.ts": landing,
  "lib/sightseeing-stops-public.ts": stops,
  "lib/blog-posts.ts": blog,
};

const copy = Object.fromEntries(
  Object.entries(MODULES).map(([file, mod]) => [
    file,
    Object.entries(mod)
      .filter(([, v]) => typeof v !== "function")
      .flatMap(([, v]) => collectStrings(v)),
  ]),
);

test("copy extraction really reads customer-facing text from all four modules", () => {
  for (const [file, strings] of Object.entries(copy)) {
    assert.ok(strings.length > 50, `${file} should expose plenty of runtime strings, got ${strings.length}`);
  }
});

test("no banned LLM clichés in customer-facing strings", () => {
  const banned = [
    "seamless", "seamlessly", "effortless", "effortlessly", "curated", "elevate", "whisper-quiet", "white-glove",
    "tailored", "glittering", "stress-free", "premier", "unforgettable", "hassle-free",
  ];
  const re = new RegExp(`(?<![\\w-])(${banned.join("|")})(?![\\w-])`, "i");
  const hits = [];
  for (const [file, strings] of Object.entries(copy)) {
    for (const s of strings) {
      const m = re.exec(s);
      if (m) hits.push(`${file}: "${m[1]}" in "${s.slice(Math.max(0, m.index - 40), m.index + 60)}"`);
    }
  }
  assert.deepEqual(hits, []);
});

test("no stale payment or fleet claims in customer-facing strings", () => {
  const stale = ["Stripe", "Apple Pay", "Google Pay", "9/9", "6/6", "9-seat"];
  const hits = [];
  for (const [file, strings] of Object.entries(copy)) {
    for (const s of strings) for (const term of stale) if (s.includes(term)) hits.push(`${file}: "${term}" in "${s.slice(0, 100)}"`);
  }
  assert.deepEqual(hits, []);
});

const postInput = (p) => ({
  title: p.title,
  seoTitle: p.seoTitle ?? "",
  seoDescription: p.seoDescription ?? "",
  excerpt: p.excerpt,
  slug: p.slug,
  focusKeyword: p.focusKeyword ?? "",
  blocks: p.blocks,
  featuredImage: p.cover?.photo ?? null,
  hasRoute: Boolean(p.route),
});
const stripMd = (t) => t.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
const blockWords = (b) =>
  b.type === "paragraph" || b.type === "heading" || b.type === "tip" || b.type === "quote" ? b.text
    : b.type === "list" ? b.items.join(" ")
    : b.type === "faq" ? b.items.map((f) => `${f.q} ${f.a}`).join(" ")
    : "";
const publicAsset = (webPath) => existsSync(path.join(root, "public", webPath.replace(/^\//, "")));

test("all 8 starter blog posts are fully rewritten: SEO score >= 95%, >= 800 words, real public assets", () => {
  const slugs = [
    "suvarnabhumi-airport-to-pattaya", "arriving-at-suvarnabhumi-airport", "ayutthaya-day-trip-private-driver",
    "don-mueang-to-pattaya", "choosing-the-right-car", "bangkok-to-hua-hin", "koh-chang-from-bangkok", "cash-or-card-in-thailand",
  ];
  assert.deepEqual(blog.BLOG_POSTS.map((p) => p.slug), slugs);
  for (const p of blog.BLOG_POSTS) {
    assert.ok(p.blocks?.length, `${p.slug} must be written as blocks`);
    assert.ok(!("_verification" in p), `${p.slug} must not carry editor-only _verification data`);
    assert.ok(!/\| Waydidi$/.test(p.seoTitle ?? ""), `${p.slug} seoTitle must not include the suffix the page adds`);
    const score = seoScore(seoChecks(postInput(p)));
    assert.ok(score >= 95, `${p.slug} SEO score ${score} < 95`);
    const words = stripMd(p.blocks.map(blockWords).join(" ")).split(/\s+/).filter(Boolean).length;
    assert.ok(words >= 800, `${p.slug} has ${words} words (< 800)`);
    const assets = [p.cover?.photo, ...p.blocks.filter((b) => b.type === "image").map((b) => b.src)].filter(Boolean);
    assert.ok(assets.length >= 1, `${p.slug} must reference at least one public asset`);
    for (const a of assets) assert.ok(publicAsset(a), `${p.slug} references missing public asset ${a}`);
  }
});

test("all 9 destinations are fully fleshed out", () => {
  assert.equal(publicContent.destinations.length, 9);
  for (const d of publicContent.destinations) {
    assert.ok(d.areas?.length >= 6, `${d.slug} areas`);
    assert.ok(d.journeys?.length >= 4, `${d.slug} journeys`);
    assert.ok(d.tips?.length >= 4, `${d.slug} tips`);
    assert.ok(d.faq?.length >= 4, `${d.slug} faq`);
    assert.ok(d.seoTitle && d.seoDescription, `${d.slug} seo metadata`);
  }
});

test("public pages: seo metadata present, About has no FAQ, expanded pages are not thin", () => {
  const bySlug = Object.fromEntries(publicContent.publicPages.map((p) => [p.slug, p]));
  for (const slug of ["hourly-driver", "a-to-b-transfer", "long-journeys", "luggage-policy", "airport-pickup-instructions", "safety-driver-standards", "about"]) {
    const p = bySlug[slug];
    assert.ok(p, slug);
    assert.ok(p.seoTitle && p.seoDescription, `${slug} seo metadata`);
    assert.ok(p.sections.length >= 3, `${slug} sections`);
  }
  assert.equal(bySlug.about.faq, undefined, "about must stay without a faq array (single BreadcrumbList schema)");
});

test("airport guides use live Bangkok fares and do not claim city expressway tolls are included", () => {
  for (const slug of ["bkk", "dmk"]) {
    const guide = landing.AIRPORT_GUIDES.find((g) => g.slug === slug);
    const text = JSON.stringify({ ...guide, faq: guide.faq.map((f) => f.a) }); // questions may ask "is X included?"
    assert.ok(text.includes("฿700"), `${slug} must show the live ฿700 Bangkok starting fare`);
    assert.ok(!text.includes("฿1,250"), `${slug} must not hardcode ฿1,250`);
    assert.ok(!/(?:expressway|tollway)(?: tolls?)? included|tolls? (?:&|and) (?:expressway|tollway) included/i.test(text), `${slug} must not claim city expressway tolls are included`);
    assert.ok(/paid at cost/i.test(text), `${slug} must say central Bangkok expressway tolls are paid at cost`);
    assert.match(guide.flightDelayPolicy, new RegExp(`^${AIRPORT_FREE_WAIT_MINUTES} minutes`));
  }
});
