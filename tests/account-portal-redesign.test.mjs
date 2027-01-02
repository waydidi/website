import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

test("PublicPathHeader includes /account in OWN_HEADER while preserving existing sections", () => {
  const src = read("components/public-header.tsx");
  for (const section of ["/account", "/account/sign-in", "/blog", "/reservation", "/embed", "/promotions"]) {
    assert.match(src, new RegExp(`OWN_HEADER\\s*=\\s*\\[[^\\]]*"${section.replace(/\//g, "\\/")}"`), `missing ${section}`);
  }
});

test("AccountNav and AccountShell implement sticky white portal header, Customer bottom sheet with My coupons, and centered single-column layout", () => {
  const nav = read("components/account/account-nav.tsx");
  const shell = read("components/account/account-shell.tsx");

  assert.match(nav, /<WaydidiLogo className="h-\[34px\] w-\[90px\] sm:h-\[51px\] sm:w-\[134px\]" \/>/);
  assert.match(nav, /bg-white/);
  assert.match(nav, /href:\s*"\/account\/trips",\s*label:\s*"My trips"/);
  assert.match(nav, /href:\s*"\/account\/coupons",\s*label:\s*"My coupons"/);
  assert.match(nav, /href:\s*"\/account",\s*label:\s*"Account"/);
  assert.match(nav, /DialogPrimitive\.Title[^>]*>\s*Customer\s*<\/DialogPrimitive\.Title>/);
  assert.match(nav, /Log out/);
  assert.match(nav, /fetch\("\/api\/account\/session",\s*\{\s*method:\s*"DELETE"\s*\}\)/);
  assert.match(nav, /window\.location\.assign\("\/"\)/);
  assert.doesNotMatch(nav, /daytrip/i);

  assert.match(shell, /max-w-\[680px\]/);
  assert.doesNotMatch(shell, /PublicFooter/);
  assert.doesNotMatch(shell, /variant="sidebar"|variant="tabs"/);
});

test("NeedHelpCard wires Chat with Customer Support and Frequently Asked Questions", () => {
  const src = read("components/account/need-help-card.tsx");
  assert.match(src, /Need help\?/);
  assert.match(src, /Chat with Customer Support/);
  assert.match(src, /waydidi:open-chat/);
  assert.match(src, /Frequently Asked Questions/);
  assert.match(src, /href="\/faq"/);
});

test("Account page and AccountSettingsView render Personal information, Email address, Notifications, Need help, and edit modals", () => {
  const page = read("app/account/page.tsx");
  const view = read("components/account/account-settings-view.tsx");

  assert.match(page, /requireCustomer\("\/account"\)/);
  assert.match(page, /agencyForCustomer/);
  assert.match(page, /href="\/agency"/);
  assert.match(page, /AccountSettingsView/);

  assert.match(view, /Manage your account settings/);
  assert.match(view, /Personal information/);
  assert.match(view, /aria-label="Edit name"/);
  assert.match(view, /aria-label="Edit mobile number"/);
  assert.match(view, /"Not set"/);
  assert.match(view, /Email address/);
  assert.match(view, /Notifications/);
  assert.match(view, /Marketing emails/);
  assert.match(view, /Offers, travel tips and reminders about bookings you didn&apos;t finish\. Emails about your trips are always sent\./);
  assert.match(view, /role="switch"/);
  assert.match(view, /fetch\("\/api\/account\/profile",\s*\{[\s\S]*method:\s*"PATCH"/);
  assert.match(view, /<NeedHelpCard\s*\/>/);
  assert.doesNotMatch(view, /daytrip/i);
});

test("My trips and My coupons pages implement clean empty states, existing data lists, and NeedHelpCard", () => {
  const trips = read("app/account/trips/page.tsx");
  const coupons = read("app/account/coupons/page.tsx");

  assert.match(trips, /No trips yet/);
  assert.match(trips, /Your booked trips will appear here/);
  assert.match(trips, /TripCard/);
  assert.match(trips, /<NeedHelpCard\s*\/>/);

  assert.match(coupons, /title="My coupons"/);
  assert.match(coupons, /Offers and rewards for your next Waydidi ride/);
  assert.match(coupons, /No coupons yet/);
  assert.match(coupons, /Your available coupons and rewards will appear here/);
  assert.match(coupons, /TierCard/);
  assert.match(coupons, /LoyaltyCard/);
  assert.match(coupons, /MysteryBoxes/);
  assert.match(coupons, /GiftWallet/);
  assert.match(coupons, /CouponWallet/);
  assert.match(coupons, /<NeedHelpCard\s*\/>/);
});

test("Existing /account sub-routes remain intact", () => {
  for (const rel of [
    "app/account/profile/page.tsx",
    "app/account/settings/page.tsx",
    "app/account/receipts/page.tsx",
    "app/account/places/page.tsx",
    "app/account/passengers/page.tsx",
    "app/account/billing/page.tsx",
    "app/account/membership/page.tsx",
    "app/account/trips/[reference]/page.tsx",
  ]) {
    assert.equal(existsSync(path.join(root, rel)), true, `missing ${rel}`);
  }
});
