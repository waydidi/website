import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

function collectFiles(dirRel) {
  const full = path.join(root, dirRel);
  const out = [];
  for (const entry of readdirSync(full, { withFileTypes: true })) {
    const rel = path.join(dirRel, entry.name);
    if (entry.isDirectory()) out.push(...collectFiles(rel));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(rel);
  }
  return out;
}

test("PublicPathHeader includes /blog in OWN_HEADER and BlogHeader uses light editorial styling, AAA CTA, and 0.4s top sheet", () => {
  const publicHeaderSrc = read("components/public-header.tsx");
  const blogHeaderSrc = read("components/blog/blog-header.tsx");

  assert.match(publicHeaderSrc, /OWN_HEADER\s*=\s*\[[^\]]*"\/blog"/);
  assert.match(blogHeaderSrc, /data-blog-header="true"/);
  assert.match(blogHeaderSrc, /border-b border-\[#E5E7EB\] bg-white/);
  assert.match(blogHeaderSrc, /<WaydidiLogo className="h-\[34px\] w-\[90px\] sm:h-\[51px\] sm:w-\[134px\]" \/>/);
  assert.match(blogHeaderSrc, /data-mobile-menu-sheet="top"/);
  assert.match(blogHeaderSrc, /data-site-menu-open/);
  assert.match(blogHeaderSrc, /bg-brand[^\n"]*text-ink/);
  assert.match(blogHeaderSrc, /aria-controls="blog-mobile-menu"/);
});

test("zero bg-brand text-white WCAG contrast violations exist anywhere in app/blog/** or components/blog/**", () => {
  const files = [...collectFiles("app/blog"), ...collectFiles("components/blog")];
  assert.ok(files.length >= 9, `Expected >= 9 blog UI files, got ${files.length}`);
  for (const rel of files) {
    const src = read(rel);
    assert.doesNotMatch(
      src,
      /bg-brand[^"\n`]*text-white/,
      `${rel} must use WCAG AAA bg-brand text-ink instead of bg-brand text-white`,
    );
  }
});

test("BlogCover renders full-bleed photos guarded by isSafeBlogImageUrl, removes 48% split overlay, and preserves PostEditor compatibility", () => {
  const coverSrc = read("components/blog/blog-cover.tsx");
  const editorSrc = read("components/blog-admin/post-editor.tsx");

  assert.match(coverSrc, /import \{[^}]*isSafeBlogImageUrl[^}]*\} from "@\/lib\/blog-posts"/);
  assert.match(coverSrc, /isSafeBlogImageUrl\(post\.cover\.photo\)/);
  assert.doesNotMatch(coverSrc, /w-\[48%\]/);
  assert.match(coverSrc, /size\?: "large" \| "medium" \| "thumb"/);
  assert.match(coverSrc, /chips\?: boolean/);
  assert.match(coverSrc, /showArrow\?: boolean/);
  assert.match(coverSrc, /export const formatBlogDate/);

  // PostEditor still passes size="medium" and now supports pull-quote editing
  assert.match(editorSrc, /<BlogCover post=\{previewPost\} size="medium" \/>/);
  assert.match(editorSrc, /type:\s*"quote"/);
  assert.match(editorSrc, /attribution/);
});

test("Blog pages use safeJsonLd, selectRelatedPosts, isSafeBlogImageUrl, BlogCtaBand, and PublicFooter without raw JSON-LD", () => {
  const indexSrc = read("app/blog/page.tsx");
  const catSrc = read("app/blog/category/[slug]/page.tsx");
  const postSrc = read("app/blog/[slug]/page.tsx");

  for (const [name, src] of [
    ["app/blog/page.tsx", indexSrc],
    ["app/blog/category/[slug]/page.tsx", catSrc],
    ["app/blog/[slug]/page.tsx", postSrc],
  ]) {
    assert.match(src, /<BlogHeader/, `${name} renders BlogHeader`);
    assert.match(src, /<BlogCtaBand/, `${name} renders BlogCtaBand`);
    assert.match(src, /<PublicFooter/, `${name} preserves PublicFooter`);
    assert.doesNotMatch(src, /border-t-\[3px\] border-charcoal/, `${name} removes legacy 3px black rules`);
  }

  for (const [name, src] of [
    ["app/blog/category/[slug]/page.tsx", catSrc],
    ["app/blog/[slug]/page.tsx", postSrc],
  ]) {
    assert.match(src, /safeJsonLd\(jsonLd\)/, `${name} serializes JSON-LD via safeJsonLd`);
    assert.doesNotMatch(src, /JSON\.stringify\(jsonLd\)/, `${name} avoids raw JSON.stringify for JSON-LD`);
  }

  assert.match(postSrc, /selectRelatedPosts\(post,\s*allPosts,\s*3\)/);
  assert.match(postSrc, /isSafeBlogImageUrl\(block\.src\)/);
  assert.match(postSrc, /case "quote":/);
  assert.match(postSrc, /renamedSlug\(slug\)/);
  assert.match(postSrc, /getWaydidiAdmin\(\)/);
  assert.match(postSrc, /routeHref\(post\.route,\s*post\.slug\)/);
});

test("Mobile article experience provides collapsible <details> TOC and ArticleBar hides when data-site-menu-open is active", () => {
  const postSrc = read("app/blog/[slug]/page.tsx");
  const barSrc = read("components/blog/article-bar.tsx");
  const listSrc = read("components/blog/latest-list.tsx");

  assert.match(postSrc, /<details className="[^"]*lg:hidden">/);
  assert.match(postSrc, /className="[^"]*hidden[^"]*lg:block"/);
  assert.match(barSrc, /data-article-bar="true"/);
  assert.match(barSrc, /data-site-menu-open/);
  assert.match(barSrc, /bg-brand[^\n"]*text-ink/);
  assert.match(listSrc, /text-\[16px\]/);
  assert.match(listSrc, /FEATURED_KEY/);
  assert.match(listSrc, /PAGE_STEP = 6/);
});
