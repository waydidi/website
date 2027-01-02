import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  configFile: false,
  appType: "custom",
  root,
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
});
after(() => vite.close());

const boardMod = await vite.ssrLoadModule("/components/promotions/promotions-board-client.tsx");

test("PromotionsBoardClient filters monthly codes across All, New users, Transfers, By the hour, and Round trips and formats discounts", () => {
  const samples = [
    { first_booking_only: 1, service: "any", discount_type: "percent", discount_value: 20, max_discount: 500 },
    { first_booking_only: 0, service: "transfer", discount_type: "fixed", discount_value: 300, max_discount: null },
    { first_booking_only: 0, service: "hourly", discount_type: "percent", discount_value: 15, max_discount: null },
    { first_booking_only: 0, service: "return", discount_type: "percent", discount_value: 10, max_discount: 400 },
  ];

  assert.equal(samples.filter((s) => boardMod.matchesPromotionCategory(s, "all")).length, 4);
  assert.equal(samples.filter((s) => boardMod.matchesPromotionCategory(s, "new_users")).length, 1);
  assert.equal(samples.filter((s) => boardMod.matchesPromotionCategory(s, "transfer")).length, 1);
  assert.equal(samples.filter((s) => boardMod.matchesPromotionCategory(s, "hourly")).length, 1);
  assert.equal(samples.filter((s) => boardMod.matchesPromotionCategory(s, "return")).length, 1);

  assert.equal(boardMod.formatPromotionDiscount(samples[0]), "20% off · up to THB 500");
  assert.equal(boardMod.formatPromotionDiscount(samples[1]), "THB 300 off");
  assert.equal(boardMod.formatPromotionDiscount(samples[2]), "15% off");
});

test("Public /promotions renders LINE MAN-style monthly quick-copy board, category filters, copy button, Book now links, published campaign grid, WaydidiFooter, and canonical SEO", async () => {
  const pageSrc = await readFile(`${root}/app/promotions/page.tsx`, "utf8");
  const boardSrc = await readFile(`${root}/components/promotions/promotions-board-client.tsx`, "utf8");
  const copySrc = await readFile(`${root}/components/promotions/copy-code-button.tsx`, "utf8");

  assert.match(pageSrc, /export const dynamic = "force-dynamic"/);
  assert.match(pageSrc, /publicMonthlyPromotions\(\)/);
  assert.match(pageSrc, /publishedPromotionPages\(\)/);
  assert.match(pageSrc, /WaydidiFooter/);
  assert.match(pageSrc, /canonical:\s*`\$\{SITE_URL\}\/promotions`/);
  assert.doesNotMatch(pageSrc, /index:\s*false/);
  assert.match(pageSrc, /sm:grid-cols-2 lg:grid-cols-3/);

  assert.match(boardSrc, /New users/);
  assert.match(boardSrc, /Transfers/);
  assert.match(boardSrc, /By the hour/);
  assert.match(boardSrc, /Round trips/);
  assert.match(boardSrc, /CopyCodeButton/);
  assert.match(boardSrc, /\/\?promo=\$\{encodeURIComponent\(promo\.code\)\}/);
  assert.match(boardSrc, /\/promotions\/\$\{promo\.slug\}/);

  assert.match(copySrc, /navigator\.clipboard\?\.writeText/);
  assert.match(copySrc, /Copy code/);
  assert.match(copySrc, /Copied/);
});

test("Public /promotions/[slug] uses CampaignBody, CopyCodeButton, breadcrumb, promotionTerms, WebPage JSON-LD, notFound(), and WaydidiFooter", async () => {
  const slugSrc = await readFile(`${root}/app/promotions/[slug]/page.tsx`, "utf8");
  const bodySrc = await readFile(`${root}/components/promotions/campaign-body.tsx`, "utf8");

  assert.match(slugSrc, /export const dynamic = "force-dynamic"/);
  assert.match(slugSrc, /publishedPromotionPage\(slug\)/);
  assert.match(slugSrc, /if \(!p\) notFound\(\)/);
  assert.match(slugSrc, /promotionTerms\(/);
  assert.match(slugSrc, /"@type":\s*"WebPage"/);
  assert.match(slugSrc, /aria-label="Breadcrumb"/);
  assert.match(slugSrc, /WaydidiFooter/);

  assert.match(bodySrc, /CopyCodeButton/);
  assert.match(bodySrc, /Book your ride/);
  assert.match(bodySrc, /\/\?promo=\$\{encodeURIComponent\(code\)\}/);
  assert.match(bodySrc, /RichText/);
  assert.match(bodySrc, /Terms and conditions/);
});

test("Admin Promotions workspace supports 60/40 PromotionEditor with all 5 vehicle classes, iPhone preview, permalink lock, image upload, and redemptions modal using booking_reference", async () => {
  const adminSrc = await readFile(`${root}/components/promotions-admin.tsx`, "utf8");
  const editorSrc = await readFile(`${root}/components/promotions/promotion-editor.tsx`, "utf8");
  const newPageSrc = await readFile(`${root}/app/admin/promotions/new/page.tsx`, "utf8");
  const editPageSrc = await readFile(`${root}/app/admin/promotions/[id]/page.tsx`, "utf8");

  // Admin table + AnimatedSearchInput + redemptions modal with booking_reference (never booking_display_id)
  assert.match(adminSrc, /AnimatedSearchInput/);
  assert.match(adminSrc, /\/api\/admin\/promotions\/\$\{encodeURIComponent\(promotion\.id\)\}\/redemptions/);
  assert.match(adminSrc, /row\.booking_reference/);
  assert.doesNotMatch(adminSrc, /booking_display_id|booking-display-ids/);

  // 60/40 editor with sticky scrollable iPhone preview, artwork upload, permalink lock notice, and all 5 vehicles
  assert.match(editorSrc, /xl:grid-cols-\[minmax\(0,3fr\)_minmax\(0,2fr\)\]/);
  assert.match(editorSrc, /data-testid="promotion-phone-screen"/);
  assert.match(editorSrc, /<CampaignBody[\s\S]*preview/);
  assert.match(editorSrc, /\/api\/admin\/promotions\/images/);
  assert.match(editorSrc, /Published page addresses are permanent/);
  assert.doesNotMatch(editorSrc, /comfort_bmw/);
  for (const vehicleId of [
    "economy_sedan",
    "comfort_sedan",
    "comfort_suv",
    "premium_minivan",
    "luxury_minivan",
  ]) {
    assert.match(editorSrc, new RegExp(`id:\\s*"${vehicleId}"`), `Missing vehicle class ${vehicleId}`);
  }

  assert.match(newPageSrc, /<PromotionEditor \/>/);
  assert.match(editPageSrc, /promotionContent\(id\)/);
});

test("PromotionsHeader provides LMWN white editorial header, OWN_HEADER excludes /promotions, and links use only always-live routes", async () => {
  const publicHeaderSrc = await readFile(`${root}/components/public-header.tsx`, "utf8");
  const promoHeaderSrc = await readFile(`${root}/components/promotions/promotions-header.tsx`, "utf8");

  assert.match(publicHeaderSrc, /OWN_HEADER\s*=\s*\[[^\]]*"\/promotions"/);
  assert.match(publicHeaderSrc, /OWN_HEADER\s*=\s*\[[^\]]*"\/reservation"/);
  assert.match(publicHeaderSrc, /OWN_HEADER\s*=\s*\[[^\]]*"\/embed"/);

  assert.match(promoHeaderSrc, /border-b border-\[#DEE2E4\] bg-white/);
  assert.match(promoHeaderSrc, /h-\[72px\][\s\S]*lg:h-\[81px\]/);
  assert.match(promoHeaderSrc, /<WaydidiLogo className="h-\[38px\] w-\[100px\] sm:h-\[51px\] sm:w-\[134px\]" \/>/);
  assert.match(promoHeaderSrc, /data-mobile-menu-sheet="top"/);
  assert.match(promoHeaderSrc, /mobile-menu-top-sheet/);
  assert.doesNotMatch(promoHeaderSrc, /href:\s*"\/transfers"/, "Must not link to feature-flagged /transfers");
  for (const href of [
    "/airport-transfer",
    "/hourly-driver",
    "/destinations",
    "/promotions",
    "/partners",
    "/blog",
    "/help",
  ]) {
    assert.ok(promoHeaderSrc.includes(`"${href}"`), `PromotionsHeader missing live route ${href}`);
  }
});

test("Public /promotions and /promotions/[slug] adopt LMWN orange editorial hierarchy, bg-brand text-ink contrast, safe inline pictures, and FAQ schema", async () => {
  const pageSrc = await readFile(`${root}/app/promotions/page.tsx`, "utf8");
  const boardSrc = await readFile(`${root}/components/promotions/promotions-board-client.tsx`, "utf8");
  const slugSrc = await readFile(`${root}/app/promotions/[slug]/page.tsx`, "utf8");
  const bodySrc = await readFile(`${root}/components/promotions/campaign-body.tsx`, "utf8");

  assert.match(pageSrc, /<PromotionsHeader/);
  assert.match(pageSrc, /border-l-\[6px\] border-brand/);
  assert.match(pageSrc, /bg-\[#F5F7FA\]/);
  assert.match(pageSrc, /"@type":\s*"FAQPage"/);
  assert.match(pageSrc, /\\u003c/);
  assert.match(pageSrc, /bg-brand[^\n"]*text-ink/);

  assert.match(boardSrc, /bg-brand text-ink/);
  assert.match(boardSrc, /bg-\[#FFF9F2\]/);
  assert.match(boardSrc, /border-l-\[6px\] border-brand/);
  assert.match(boardSrc, /Browse codes by category/);
  assert.doesNotMatch(boardSrc, /bg-brand[^\n"]*text-white/, "Never use white text on bg-brand orange");

  assert.match(slugSrc, /<PromotionsHeader/);
  assert.match(slugSrc, /\\u003c/);

  assert.match(bodySrc, /parsePromotionBody\(content\.body\)/);
  assert.match(bodySrc, /isSafePromotionImageUrl\(block\.src\)/);
  assert.match(bodySrc, /border-l-\[6px\] border-brand/);
  assert.match(bodySrc, /bg-\[#F5F7FA\]/);
  assert.match(bodySrc, /bg-brand text-ink/);
  assert.doesNotMatch(bodySrc, /dangerouslySetInnerHTML/);
  assert.doesNotMatch(bodySrc, /bg-brand[^\n"]*text-white/, "Never use white text on bg-brand orange");
});

test("PromotionEditor provides visual Block + Picture composer synced to page.body with LMWN template and MAX_INLINE_PROMOTION_IMAGES cap", async () => {
  const editorSrc = await readFile(`${root}/components/promotions/promotion-editor.tsx`, "utf8");

  assert.match(editorSrc, /parsePromotionBody/);
  assert.match(editorSrc, /serializePromotionBlocks/);
  assert.match(editorSrc, /MAX_INLINE_PROMOTION_IMAGES/);
  assert.match(editorSrc, /isSafePromotionImageUrl/);
  assert.match(editorSrc, /data-testid="promotion-block-composer"/);
  assert.match(editorSrc, /Insert LMWN template/);
  assert.match(editorSrc, /Heading \(LMWN bar\)/);
  assert.match(editorSrc, /How-to-apply steps/);
  assert.match(editorSrc, /FAQ Q&A/);
  assert.match(editorSrc, /Replace picture/);
  assert.match(editorSrc, /Raw markdown/);
});
