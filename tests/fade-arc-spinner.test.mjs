import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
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

const fadeArcMod = await vite.ssrLoadModule("/components/loading-ui/fade-arc.tsx");
const spinnerMod = await vite.ssrLoadModule("/components/ui/spinner.tsx");
const adminLoadingMod = await vite.ssrLoadModule("/app/admin/loading.tsx");
const pageTransitionSrc = await readFile(`${root}/components/page-transition-loader.tsx`, "utf8");
const sonnerSrc = await readFile(`${root}/components/ui/sonner.tsx`, "utf8");
const globalsCss = await readFile(`${root}/app/globals.css`, "utf8");

const MIGRATED_CUSTOMER_FILES = [
  "components/home/booking-flow.tsx",
  "components/home/promotions.tsx",
  "components/booking/bank-transfer-panel.tsx",
  "components/booking-form/form-wizard.tsx",
  "components/booking-form/store-wizard.tsx",
  "components/transfers/transfer-booking-card.tsx",
  "components/trip/share-sheet.tsx",
  "components/trip/translated-trip-chat.tsx",
  "components/trip/trip-view.tsx",
  "components/itinerary/itinerary-actions.tsx",
  "components/itinerary/trip-feedback.tsx",
  "components/partner/analytics-panel.tsx",
  "components/partner/apply-form.tsx",
  "components/partner/content-kit.tsx",
  "components/partner/payout-profile-card.tsx",
  "components/partner-hub/bookings-panel.tsx",
  "components/partner-hub/commission-panel.tsx",
  "components/partner-hub/history-panel.tsx",
  "components/partner-hub/partner-forgot-password-form.tsx",
  "components/partner-hub/partner-reset-password-form.tsx",
  "components/partner-hub/partner-sign-in-form.tsx",
  "components/partner-hub/partner-sign-out-button.tsx",
  "components/partner-hub/settings-panel.tsx",
  "components/ecosystem/creator-apply-form.tsx",
  "components/ecosystem/developers-portal.tsx",
  "components/ecosystem/gift-card-studio.tsx",
  "components/agency/new-request.tsx",
  "app/corporate/corporate-portal-form.tsx",
  "app/events/events-fleet-form.tsx",
];

test("FadeArc renders two-arc SVG with unique gradient IDs, Waydidi Orange default, className overrides, accessible roles, and zero inline <style>", () => {
  const { FadeArc } = fadeArcMod;

  const html = renderToStaticMarkup(
    React.createElement(
      React.Fragment,
      null,
      React.createElement(FadeArc, null),
      React.createElement(FadeArc, {
        className: "size-6 text-current",
        "aria-hidden": "true",
        duration: "0.95s",
        spinDirection: "reverse",
      }),
    ),
  );

  // Zero inline <style> tags (CSP-safe)
  assert.doesNotMatch(html, /<style\b/i);

  // Both instances get unique collision-free -leading and -trailing gradient IDs
  const leadingIds = [...html.matchAll(/id="([^"]+-leading)"/g)].map((m) => m[1]);
  const trailingIds = [...html.matchAll(/id="([^"]+-trailing)"/g)].map((m) => m[1]);
  assert.equal(leadingIds.length, 2);
  assert.equal(trailingIds.length, 2);
  assert.notEqual(leadingIds[0], leadingIds[1]);
  assert.notEqual(trailingIds[0], trailingIds[1]);
  assert.ok(!leadingIds[0].includes(":"), "gradient ID should strip colons from useId()");
  assert.ok(html.includes(`fill="url(#${leadingIds[0]})"`));
  assert.ok(html.includes(`fill="url(#${trailingIds[0]})"`));

  // Uses currentColor stops and Loading UI FadeArc geometry
  assert.match(html, /stop-color="currentColor"/);
  assert.match(html, /stop-opacity="0\.55"/);
  assert.match(html, /M8\.749\.021a1\.5 1\.5 0 0 1 \.497 2\.958/);
  assert.match(html, /M15\.392 2\.673a1\.5 1\.5 0 0 1 2\.119-\.115/);

  // First instance: default text-brand + role="status" + aria-label="Loading"
  const svgs = html.match(/<svg\b[^>]*>/g) ?? [];
  assert.equal(svgs.length, 2);
  assert.match(svgs[0], /class="[^"]*text-brand[^"]*loading-ui-fade-arc[^"]*"/);
  assert.match(svgs[0], /role="status"/);
  assert.match(svgs[0], /aria-label="Loading"/);

  // Second instance: overrides text-brand with text-current, hides role/label when aria-hidden="true", applies --duration & direction
  assert.match(svgs[1], /class="[^"]*size-6[^"]*text-current[^"]*"/);
  assert.doesNotMatch(svgs[1], /\btext-brand\b/);
  assert.match(svgs[1], /aria-hidden="true"/);
  assert.doesNotMatch(svgs[1], /role="status"/);
  assert.doesNotMatch(svgs[1], /aria-label=/);
  assert.match(svgs[1], /--duration:0\.95s/);
  assert.match(svgs[1], /animation-direction:reverse/);
});

test("app/globals.css defines CSP-safe loading-ui-fade-arc keyframes and reduced-motion rule", () => {
  assert.match(globalsCss, /@keyframes\s+loading-ui-fade-arc-spin\s*\{\s*to\s*\{\s*transform:\s*rotate\(360deg\);/);
  assert.match(globalsCss, /\.loading-ui-fade-arc\s*\{[^}]*animation:\s*loading-ui-fade-arc-spin\s+var\(--duration,\s*1s\)\s+linear\s+infinite;/);
  assert.match(globalsCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*\.loading-ui-fade-arc\s*\{[^}]*animation-duration:\s*3s;/);
  assert.match(globalsCss, /\.waydidi-progress-bar\s*\{/);
});

test("Shared primitives, PageTransitionLoader, and AdminLoading all render FadeArc", () => {
  // Spinner renders FadeArc with Waydidi Orange default
  const spinnerHtml = renderToStaticMarkup(React.createElement(spinnerMod.Spinner, null));
  assert.match(spinnerHtml, /loading-ui-fade-arc/);
  assert.match(spinnerHtml, /text-brand/);
  assert.match(spinnerHtml, /role="status"/);

  // AdminLoading renders FadeArc inline alongside Loading workspace…
  const adminHtml = renderToStaticMarkup(React.createElement(adminLoadingMod.default, null));
  assert.match(adminHtml, /loading-ui-fade-arc/);
  assert.match(adminHtml, /size-5/);
  assert.match(adminHtml, /text-brand/);
  assert.match(adminHtml, /Loading workspace…/);

  // Toaster (sonner.tsx) uses FadeArc and drops Loader2Icon
  assert.match(sonnerSrc, /import\s*\{\s*FadeArc\s*\}\s*from\s*"@\/components\/loading-ui\/fade-arc"/);
  assert.match(sonnerSrc, /loading:\s*<FadeArc\s+className="size-4 text-brand"\s+aria-hidden="true"\s*\/>/);
  assert.doesNotMatch(sonnerSrc, /Loader2Icon/);

  // PageTransitionLoader replaces bird loader visual with FadeArc while keeping exported symbols
  assert.match(pageTransitionSrc, /import\s*\{\s*FadeArc\s*\}\s*from\s*"@\/components\/loading-ui\/fade-arc"/);
  assert.match(pageTransitionSrc, /export function WaydidiBirdLoader\(/);
  assert.match(pageTransitionSrc, /export function PageTransitionLoader\(/);
  assert.match(pageTransitionSrc, /export function triggerPageLoading\(/);
  assert.match(pageTransitionSrc, /export const PAGE_LOADING_EVENT/);
  assert.match(pageTransitionSrc, /<FadeArc[\s\S]*className="text-brand"[\s\S]*style=\{\{\s*width:\s*size,\s*height:\s*size\s*\}\}/);
  assert.match(pageTransitionSrc, /waydidi-progress-bar/);
  assert.doesNotMatch(pageTransitionSrc, /waydidi-bird-loader/);
});

test("All 29 migrated customer-facing files use FadeArc and drop Loader2/LoaderCircle", async () => {
  for (const relPath of MIGRATED_CUSTOMER_FILES) {
    const src = await readFile(`${root}/${relPath}`, "utf8");
    assert.match(
      src,
      /import\s*\{\s*FadeArc\s*\}\s*from\s*"@\/components\/loading-ui\/fade-arc"/,
      `${relPath} should import FadeArc`,
    );
    assert.match(src, /<FadeArc\b/, `${relPath} should render <FadeArc />`);
    assert.doesNotMatch(src, /\bLoader2\b/, `${relPath} should not reference Loader2`);
    assert.doesNotMatch(src, /\bLoaderCircle\b/, `${relPath} should not reference LoaderCircle`);
    assert.doesNotMatch(src, /\banimate-spin\b/, `${relPath} should not use animate-spin`);
  }
});
