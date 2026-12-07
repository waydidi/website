import assert from "node:assert/strict";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  appType: "custom",
  configFile: false,
  root,
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "blog-hardening-test-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0blog-test-env";
      },
      load(id) {
        if (id === "\0blog-test-env") return "export const env = {};";
      },
    },
  ],
  server: { middlewareMode: true, hmr: false },
});
after(async () => vite.close());

const { seoChecks, seoScore } = await vite.ssrLoadModule("/lib/blog-seo.ts");
const {
  BLOG_POSTS,
  isSafeBlogImageUrl,
  readingMinutes,
  safeJsonLd,
  selectRelatedPosts,
} = await vite.ssrLoadModule("/lib/blog-posts.ts");
const { postInputSchema, rowToPost } = await vite.ssrLoadModule("/lib/blog-store.ts");

const base = {
  title: "Bangkok to Hua Hin by private car",
  seoTitle: "",
  seoDescription: "",
  excerpt: "",
  slug: "bangkok-to-hua-hin",
  focusKeyword: "",
  blocks: [],
  featuredImage: null,
  hasRoute: false,
};
const status = (checks, id) => checks.find((c) => c.id === id)?.status;

const validPostInput = (overrides = {}) => ({
  title: "Bangkok to Hua Hin guide",
  slug: "bangkok-to-hua-hin-guide",
  excerpt: "Fixed-price private transfers.",
  status: "draft",
  categories: ["Getting there"],
  featured: false,
  featuredImage: "/hero-driver-customer.webp",
  cover: { headline: "Bangkok to Hua Hin", tone: "orange" },
  blocks: [{ type: "paragraph", text: "Helpful route overview." }],
  author: "Waydidi team",
  ...overrides,
});

test("asks for a focus keyword when none is set", () => {
  assert.equal(status(seoChecks(base), "kw"), "warn");
});

test("finds the focus keyword in title, intro and permalink", () => {
  const checks = seoChecks({
    ...base,
    focusKeyword: "Bangkok to Hua Hin",
    blocks: [{ type: "paragraph", text: "The drive from **Bangkok to Hua Hin** takes about three hours." }],
  });
  assert.equal(status(checks, "kw-title"), "good");
  assert.equal(status(checks, "kw-intro"), "good");
  assert.equal(status(checks, "kw-slug"), "good");
  assert.equal(status(checks, "kw-description"), "warn");
});

test("counts internal links and missing alt text", () => {
  const checks = seoChecks({
    ...base,
    blocks: [
      { type: "paragraph", text: "See [Pattaya](/destinations/pattaya) and [this](https://example.com)." },
      { type: "image", src: "/a.webp", alt: "" },
    ],
  });
  assert.equal(status(checks, "internal-links"), "warn");
  assert.equal(status(checks, "alt"), "bad");
});

test("a complete guide scores higher than an empty one", () => {
  const long = Array.from({ length: 700 }, () => "word").join(" ");
  const full = seoChecks({
    ...base,
    focusKeyword: "hua hin",
    seoDescription: "x".repeat(130),
    featuredImage: "/c.webp",
    hasRoute: true,
    blocks: [
      { type: "paragraph", text: `Hua Hin guide. ${long} [a](/blog/a) [b](/blog/b)` },
      { type: "heading", text: "One" },
      { type: "heading", text: "Two" },
      { type: "heading", text: "Three" },
      { type: "booking" },
      { type: "faq", items: [{ q: "Q", a: "A" }] },
    ],
  });
  assert.ok(seoScore(full) > seoScore(seoChecks(base)));
  assert.ok(seoScore(full) >= 90);
});

test("isSafeBlogImageUrl allows only safe relative paths and https URLs", () => {
  for (const good of [
    "/hero-driver-customer.webp",
    "/api/blog/media/test.webp",
    "https://waydidi.com/a.webp",
    "https://cdn.waydidi.com/photos/bkk.jpg?v=2",
  ]) {
    assert.equal(isSafeBlogImageUrl(good), true, `Expected safe: ${good}`);
  }

  for (const bad of [
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    "data:image/svg+xml,<svg onload=alert(1)>",
    "vbscript:msgbox(1)",
    "//evil.com/x.png",
    "/\\evil.com/x.png",
    "http://evil.com/x.png",
    "",
    "   ",
    "/has space.webp",
    "/has\nnewline.webp",
    "relative/path.webp",
    null,
    undefined,
  ]) {
    assert.equal(isSafeBlogImageUrl(bad), false, `Expected unsafe: ${String(bad)}`);
  }
});

test("safeJsonLd escapes HTML script-breaking characters and line separators cleanly", () => {
  const payload = {
    "@context": "https://schema.org",
    headline: "</script><script>alert(1)&x=1</script>\u2028\u2029",
  };
  const serialized = safeJsonLd(payload);
  assert.equal(serialized.includes("<"), false);
  assert.equal(serialized.includes(">"), false);
  assert.equal(serialized.includes("&"), false);
  assert.equal(serialized.includes("\u2028"), false);
  assert.equal(serialized.includes("\u2029"), false);
  assert.ok(serialized.includes("\\u003c/script\\u003e"));
  assert.ok(serialized.includes("\\u0026"));
  assert.ok(serialized.includes("\\u2028\\u2029"));
  assert.deepEqual(JSON.parse(serialized), payload);
});

test("postInputSchema validates quote blocks and rejects unsafe featuredImage and image.src URLs", () => {
  const validQuote = postInputSchema.safeParse(
    validPostInput({
      blocks: [
        { type: "quote", text: "Pre-booking removes all arrival guesswork.", attribution: "Waydidi Travel Desk" },
        { type: "quote", text: "Fixed pricing includes tolls." },
        { type: "image", src: "/api/blog/media/test.webp", alt: "Driver greeting guests" },
        { type: "image", src: "", alt: "Draft image slot" },
      ],
    }),
  );
  assert.equal(validQuote.success, true);

  const emptyQuote = postInputSchema.safeParse(
    validPostInput({ blocks: [{ type: "quote", text: "   " }] }),
  );
  assert.equal(emptyQuote.success, false);

  for (const unsafe of [
    "javascript:alert(1)",
    "data:image/svg+xml,<svg/>",
    "//evil.com/x.png",
    "http://evil.com/x.png",
  ]) {
    const badFeatured = postInputSchema.safeParse(validPostInput({ featuredImage: unsafe }));
    assert.equal(badFeatured.success, false, `featuredImage should reject ${unsafe}`);

    const badBlock = postInputSchema.safeParse(
      validPostInput({ blocks: [{ type: "image", src: unsafe, alt: "Bad image" }] }),
    );
    assert.equal(badBlock.success, false, `image.src should reject ${unsafe}`);
  }
});

test("rowToPost defensively drops unsafe legacy image URLs while preserving safe media and quote blocks", () => {
  const post = rowToPost({
    id: "post-1",
    slug: "legacy-post",
    title: "Legacy Post",
    excerpt: "Excerpt",
    status: "published",
    publishedAt: "2026-09-20T00:00:00.000Z",
    categoriesJson: JSON.stringify(["Getting there"]),
    featured: false,
    popularRank: null,
    featuredImage: "javascript:alert(1)",
    coverJson: JSON.stringify({ headline: "Legacy", tone: "navy" }),
    routeJson: null,
    blocksJson: JSON.stringify([
      { type: "quote", text: "Travel comfortably across Thailand.", attribution: "Waydidi team" },
      { type: "image", src: "http://evil.com/x.png", alt: "Unsafe legacy image" },
      { type: "image", src: "/hero-driver-customer.webp", alt: "Safe image" },
    ]),
    seoTitle: null,
    seoDescription: null,
    author: "Waydidi team",
    createdAt: "2026-09-20T00:00:00.000Z",
    updatedAt: "2026-09-20T00:00:00.000Z",
  });

  assert.equal(post.cover.photo, undefined);
  assert.deepEqual(post.blocks?.[0], {
    type: "quote",
    text: "Travel comfortably across Thailand.",
    attribution: "Waydidi team",
  });
  assert.equal(post.blocks?.[1].type, "image");
  assert.equal(post.blocks?.[1].src, "");
  assert.equal(post.blocks?.[2].type, "image");
  assert.equal(post.blocks?.[2].src, "/hero-driver-customer.webp");
});

test("blog SEO checks and readingMinutes count quote block words, keywords, and internal links", () => {
  const quoteWords = Array.from({ length: 620 }, () => "word").join(" ");
  const checks = seoChecks({
    ...base,
    focusKeyword: "Bangkok to Hua Hin",
    blocks: [
      {
        type: "quote",
        text: `Bangkok to Hua Hin tip: ${quoteWords} See [Hua Hin](/destinations/hua-hin) and [Airport](/airport-transfer).`,
        attribution: "Waydidi editorial",
      },
    ],
  });
  assert.equal(status(checks, "words"), "good");
  assert.equal(status(checks, "kw-intro"), "good");
  assert.equal(status(checks, "internal-links"), "good");

  const shortPost = {
    slug: "q-test",
    title: "Quote reading time",
    excerpt: "",
    date: "2026-09-20",
    categories: ["travel-tips"],
    cover: { headline: "Quote", tone: "orange" },
    blocks: [{ type: "quote", text: Array.from({ length: 900 }, () => "travel").join(" ") }],
  };
  assert.ok(readingMinutes(shortPost) >= 4);
});

test("selectRelatedPosts prioritizes matching categories newest-first and tops up cleanly without duplicates", () => {
  const makePost = (slug, date, categories) => ({
    slug,
    title: slug,
    excerpt: slug,
    date,
    categories,
    cover: { headline: slug, tone: "orange" },
  });

  const current = makePost("current-post", "2026-09-20", ["Travel tips"]);
  const pool = [
    current,
    makePost("older-match", "2026-08-01", ["travel-tips"]),
    makePost("newer-match", "2026-09-15", ["Travel tips"]),
    makePost("newer-match", "2026-09-15", ["Travel tips"]), // duplicate slug in pool
    makePost("newest-other", "2026-09-25", ["Getting there"]),
    makePost("older-other", "2026-07-01", ["Day trips"]),
  ];

  const related = selectRelatedPosts(current, pool, 3);
  assert.deepEqual(
    related.map((p) => p.slug),
    ["newer-match", "older-match", "newest-other"],
  );
  assert.equal(related.some((p) => p.slug === current.slug), false);

  // Also verify against real starter posts for a narrow category
  const cashPost = BLOG_POSTS.find((p) => p.slug === "cash-or-card-in-thailand");
  const starterRelated = selectRelatedPosts(cashPost, BLOG_POSTS, 3);
  assert.equal(starterRelated.length, 3);
  assert.equal(new Set(starterRelated.map((p) => p.slug)).size, 3);
  assert.equal(starterRelated.some((p) => p.slug === cashPost.slug), false);
});
