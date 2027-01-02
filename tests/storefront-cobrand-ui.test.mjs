import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

test("SiteHeader and StorefrontCobrandLockup render Waydidi | Store logo left lockup, auto-hydrate /api/storefronts/active, and preserve right-side Menu & 0.4s top sheet", () => {
  const headerSrc = read("components/site-header.tsx");
  const lockupSrc = read("components/storefront-cobrand-lockup.tsx");

  assert.match(headerSrc, /storefront\?: PublicStorefrontBranding \| null/);
  assert.match(headerSrc, /fetch\("\/api\/storefronts\/active"/);
  assert.match(headerSrc, /<StorefrontCobrandLockup[\s\S]*storefront=\{activeStorefront\}/);
  assert.match(headerSrc, /data-mobile-menu-sheet="top"/);
  assert.match(headerSrc, /t\("nav\.menu"\)/);

  assert.match(lockupSrc, /data-cobrand-store=\{storefront\.slug\}/);
  assert.match(lockupSrc, /<WaydidiLogo/);
  assert.match(lockupSrc, /min-\[360px\]:h-\[38px\] min-\[360px\]:w-\[100px\] sm:h-\[51px\] sm:w-\[134px\]/);
  assert.match(lockupSrc, /min-\[360px\]:h-\[50px\] min-\[360px\]:w-\[132px\] sm:h-\[51px\] sm:w-\[134px\]/);
  assert.match(lockupSrc, /isSafeStorefrontLogoUrl/);
  assert.match(lockupSrc, /\/api\/storefront-logos\//);
  assert.match(lockupSrc, /w-px/);
  assert.match(lockupSrc, /\/api\/storefronts\/\$\{encodeURIComponent\(slug\)\}\/scan/);
  // Client bundle safety: must NOT runtime-import server-only lib/storefront (uses import type only)
  assert.doesNotMatch(lockupSrc, /^import\s+\{[^}]*\}\s+from\s+"@\/lib\/storefront"/m);
  assert.doesNotMatch(headerSrc, /^import\s+\{[^}]*\}\s+from\s+"@\/lib\/storefront"/m);
});

test("/s/[slug] renders full Waydidi HomePage with StorefrontSessionActivator instead of StoreWizard and preserves inactive fallback", () => {
  const pageSrc = read("app/s/[slug]/page.tsx");
  assert.match(pageSrc, /import \{ HomePage \} from "@\/components\/home\/home-page"/);
  assert.match(pageSrc, /<HomePage locale="en" storefront=\{branding\} \/>/);
  assert.match(pageSrc, /<StorefrontSessionActivator slug=\{store\.slug\} \/>/);
  assert.match(pageSrc, /toPublicStorefrontBranding\(store\)/);
  assert.match(pageSrc, /This QR code isn&apos;t active/);
  assert.doesNotMatch(pageSrc, /StoreWizard/);
});

test("HomePage -> HomeContent -> BookingFlow threads storefront branding to SiteHeader, step header, and /api/checkout source", () => {
  const homePageSrc = read("components/home/home-page.tsx");
  const homeContentSrc = read("components/home/home-content.tsx");
  const flowSrc = read("components/home/booking-flow.tsx");

  assert.match(homePageSrc, /storefront\?: PublicStorefrontBranding \| null/);
  assert.match(homePageSrc, /<HomeContent locale=\{locale\} storefront=\{storefront\} \/>/);
  assert.match(homeContentSrc, /storefront\?: PublicStorefrontBranding \| null/);
  assert.match(homeContentSrc, /<BookingFlow[\s\S]*storefront=\{storefront\}/);
  assert.match(flowSrc, /<SiteHeader overlay storefront=\{storefront\} \/>/);
  assert.match(flowSrc, /<StorefrontCobrandLockup[\s\S]*storefront=\{storefront\}/);
  assert.match(flowSrc, /<WaydidiLogo className="h-\[38px\] w-\[100px\] min-\[360px\]:h-\[50px\] min-\[360px\]:w-\[132px\] sm:h-\[51px\] sm:w-\[134px\]" \/>/);
  assert.match(flowSrc, /source:\s*storefront\s*\?\s*storeSource\(storefront\.slug\)/);
});

test("Admin storefronts page & workspace support logo upload, live Waydidi | Store preview, 30d scans, and collected customer transactions", () => {
  const adminPageSrc = read("app/admin/storefronts/page.tsx");
  const workspaceSrc = read("components/storefronts-admin/storefronts-workspace.tsx");

  assert.match(adminPageSrc, /storefrontScanCounts\(30\)/);
  assert.match(adminPageSrc, /storefront_transactions/);
  assert.match(adminPageSrc, /logoUrl:\s*s\.logoUrl \?\? null/);
  assert.match(adminPageSrc, /scans30:/);
  assert.match(adminPageSrc, /transactionCount:/);

  assert.match(workspaceSrc, /\/api\/admin\/storefronts\/logos/);
  assert.match(workspaceSrc, /data-cobrand-preview="true"/);
  assert.match(workspaceSrc, /Live header preview/);
  assert.match(workspaceSrc, /\/api\/admin\/storefronts\/\$\{encodeURIComponent\(storeId\)\}\/transactions/);
  assert.match(workspaceSrc, /QR Scans \(30d\)/);
  assert.match(workspaceSrc, /Collected customer transactions/);
  assert.match(workspaceSrc, /Booking Ref/);
  assert.match(workspaceSrc, /Payment Status/);
  assert.match(workspaceSrc, /logoUrl:\s*f\.logoUrl\.trim\(\) \|\| null/);
});
