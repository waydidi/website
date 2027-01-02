import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

const FOOTER_FILES = [
  "components/home/footer.tsx",
  "components/public-footer.tsx",
  "components/footer-support-row.tsx",
  "components/footer-link-group.tsx",
  "components/footer-legal.tsx",
  "components/footer-scroll-top.tsx",
];

test("WaydidiFooter and PublicFooter apply Daytrip two-tone orange hierarchy consistently", () => {
  const homeFooter = read("components/home/footer.tsx");
  const publicFooter = read("components/public-footer.tsx");

  for (const [name, src] of [
    ["components/home/footer.tsx", homeFooter],
    ["components/public-footer.tsx", publicFooter],
  ]) {
    assert.match(src, /bg-brand text-white/, `${name} keeps Waydidi orange surface`);
    assert.match(src, /<WaydidiWordmark/, `${name} shows WaydidiWordmark`);
    assert.match(src, /<FooterSupportRow/, `${name} includes FooterSupportRow`);
    assert.doesNotMatch(src, /FooterLanguageBar|data-footer-language-bar/, `${name} does not render FooterLanguageBar`);
    assert.match(src, /data-footer-legal-band="true"/, `${name} marks darker legal band`);
    assert.match(src, /bg-black\/\[0\.12\]/, `${name} uses darker bottom legal band`);
    assert.match(src, /<FooterLegal\b/, `${name} delegates payment badges, privacy choices, and bottom legal bar to FooterLegal`);
    assert.doesNotMatch(
      src,
      /<Link\s+href="\/terms"/,
      `${name} does not duplicate policy links above FooterLegal`,
    );
    assert.doesNotMatch(
      src,
      /<PrivacyChoices/,
      `${name} places Your Privacy Choices inside FooterLegal below payment badges`,
    );
  }

  assert.match(homeFooter, /id="support"/);
  assert.match(homeFooter, /t\("footer\.companyName"\)/);
  assert.match(homeFooter, /t\("footer\.companyLocation"\)/);
  assert.match(homeFooter, /t\("footer\.companySubtitle"\)/);
  assert.match(homeFooter, /policyLinks=\{policyLinks\}/, "WaydidiFooter passes localized policy links into FooterLegal");
  assert.match(publicFooter, /WAYDIDI TRAVEL/);
  assert.match(publicFooter, /Bangkok, Thailand/);
  assert.match(publicFooter, /Private transfers across Thailand/);
});

test("WaydidiFooter and PublicFooter use the single-Company 12-col desktop grid with exact 6 links in order", () => {
  const homeFooter = read("components/home/footer.tsx");
  const publicFooter = read("components/public-footer.tsx");

  for (const [name, src] of [
    ["components/home/footer.tsx", homeFooter],
    ["components/public-footer.tsx", publicFooter],
  ]) {
    assert.match(src, /sm:grid-cols-12/, `${name} uses 12-col horizontal tablet/desktop grid`);
    assert.match(src, /lg:col-span-/, `${name} places Brand, Company, and Need our help? on one desktop row`);
    assert.doesNotMatch(src, /TRANSFER_ROUTE_PAGES/, `${name} delegates route links to /sitemap`);
  }

  assert.equal((homeFooter.match(/<FooterLinks\b/g) ?? []).length, 1, "WaydidiFooter has one Company link group");
  assert.equal((publicFooter.match(/<FooterLinkGroup\b/g) ?? []).length, 1, "PublicFooter has one Company link group");

  const expectedHrefs = ["/about", "/contact", "/blog", "/partners", "/refund-policy", "/sitemap"];
  for (const [name, src] of [
    ["components/home/footer.tsx", homeFooter],
    ["components/public-footer.tsx", publicFooter],
  ]) {
    const companyBlock = src.match(/const companyLinks = \[([\s\S]*?)\];/);
    assert.ok(companyBlock, `${name} defines companyLinks`);
    const foundHrefs = [...companyBlock[1].matchAll(/href:\s*"([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(foundHrefs, expectedHrefs, `${name} keeps exact 6 Company links in order`);
  }
});

test("FooterSupportRow wires Need our help?, OpenWebsiteChat Online badge, and lib/contact links without the trip card", () => {
  const src = read("components/footer-support-row.tsx");
  assert.match(src, /import \{ OpenWebsiteChat \} from "@\/components\/website-chat"/);
  assert.match(src, /import \{ SUPPORT_EMAIL, WHATSAPP, WHATSAPP_URL \} from "@\/lib\/contact"/);
  assert.match(src, /Need our help\?/);
  assert.match(src, /Chat with Support/);
  assert.match(src, /bg-white[^\n"]*text-\[#A34200\]/);
  assert.match(src, /href=\{WHATSAPP_URL\}/);
  assert.match(src, /href=\{`mailto:\$\{SUPPORT_EMAIL\}`\}/);
  assert.doesNotMatch(src, /data-footer-trip-card/);
  assert.doesNotMatch(src, /Manage your trip anytime/);
});


test("FooterLinkGroup renders open Daytrip-style lists with mobile-only hairline dividers and FooterLegal integrates seamlessly", () => {
  const group = read("components/footer-link-group.tsx");
  assert.doesNotMatch(group, /<details\b/, "FooterLinkGroup must not use <details> accordion");
  assert.doesNotMatch(group, /<summary\b/, "FooterLinkGroup must not use <summary> accordion");
  assert.doesNotMatch(group, /ChevronDown/, "FooterLinkGroup must not render accordion chevrons");
  assert.match(group, /divide-y divide-white\/15/);
  assert.match(group, /sm:divide-y-0/);

  const support = read("components/footer-support-row.tsx");
  assert.match(support, /divide-y divide-white\/15/);
  assert.match(support, /sm:divide-y-0/);
  assert.doesNotMatch(support, /divide-white\/15 border-b/, "FooterSupportRow omits trailing bottom hairline");

  const legal = read("components/footer-legal.tsx");
  assert.match(legal, /data-end-footer="true"/);
  assert.doesNotMatch(legal, /bg-brand/, "FooterLegal stays transparent inside the darker bottom legal band");
  assert.match(legal, /© Copyright 2026 Waydidi Travel, all rights reserved/);
  assert.doesNotMatch(legal, /DBD Registration No\.|16912020130/, "FooterLegal removes DBD Registration No. from footer");
  assert.match(legal, /data-footer-copyright="true"[\s\S]*border-t border-white\/15/);
  assert.match(legal, /lg:flex-row[\s\S]*lg:justify-between/, "Bottom bar places PrivacyChoices left and policy links right on desktop");
  assert.match(legal, /<FooterScrollTop\s*\/>/, "Bottom bar renders accessible scroll-to-top control on far right");

  const defaultPolicyBlock = legal.match(/const DEFAULT_POLICY_LINKS[\s\S]*?=\s*\[([\s\S]*?)\];/);
  assert.ok(defaultPolicyBlock, "FooterLegal defines DEFAULT_POLICY_LINKS");
  const expectedPolicyHrefs = [
    "/terms",
    "/privacy",
    "/refund-policy",
    "/safety-driver-standards",
    "/luggage-policy",
  ];
  const foundPolicyHrefs = [...defaultPolicyBlock[1].matchAll(/href:\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(foundPolicyHrefs, expectedPolicyHrefs, "FooterLegal keeps exact 5 policy links in order");

  const paymentIdx = legal.indexOf('aria-label="Accepted payment methods"');
  const desktopCopyrightIdx = legal.indexOf("{legalLine}");
  const copyrightBandIdx = legal.indexOf('data-footer-copyright="true"');
  const privacyChoicesIdx = legal.indexOf("<PrivacyChoices");
  const policyNavIdx = legal.indexOf('aria-label="Legal policies"');
  const scrollTopIdx = legal.indexOf("<FooterScrollTop");
  const mobileCopyrightIdx = legal.lastIndexOf("{legalLine}");
  assert.equal(
    (legal.match(/<PrivacyChoices\b/g) ?? []).length,
    1,
    "FooterLegal renders a single PrivacyChoices button shared across mobile and desktop",
  );
  assert.ok(
    paymentIdx > -1 &&
      desktopCopyrightIdx > paymentIdx &&
      copyrightBandIdx > desktopCopyrightIdx &&
      privacyChoicesIdx > copyrightBandIdx &&
      policyNavIdx > privacyChoicesIdx &&
      scrollTopIdx > policyNavIdx &&
      mobileCopyrightIdx > scrollTopIdx,
    "FooterLegal orders payment methods -> desktop copyright -> bottom bar (PrivacyChoices -> 5 policy links -> desktop scroll-to-top -> mobile copyright)",
  );
  assert.match(
    legal,
    /hidden lg:inline-flex[\s\S]*?<FooterScrollTop\s*\/>/,
    "FooterLegal hides Back to top arrow on mobile (< lg) and shows it on desktop (lg+)",
  );
  assert.match(
    legal,
    /data-footer-copyright="true"[\s\S]*?<PrivacyChoices\s*\/>[\s\S]*?aria-label="Legal policies"[\s\S]*?lg:hidden[\s\S]*?\{legalLine\}/,
    "FooterLegal places PrivacyChoices first and mobile copyright at the very bottom of the bottom legal band below the policy links",
  );

  for (const rel of FOOTER_FILES) {
    assert.doesNotMatch(read(rel), /DBD Registration No\.|16912020130/, `${rel} omits DBD Registration No.`);
  }
});

test("FooterLegal places copyright left and 10% smaller payment logos with We accept right on desktop, including Thai QR Payment after Revolut", () => {
  const legal = read("components/footer-legal.tsx");
  const logoBlock = legal.match(/const PAYMENT_LOGOS[\s\S]*?=\s*\[([\s\S]*?)\];/);
  assert.ok(logoBlock, "FooterLegal defines PAYMENT_LOGOS");

  const foundNames = [...logoBlock[1].matchAll(/name:\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(
    foundNames,
    ["Visa", "Mastercard", "JCB", "American Express", "Wise", "Revolut", "Thai QR Payment"],
    "FooterLegal lists Thai QR Payment immediately right of Revolut",
  );
  assert.match(logoBlock[1], /src:\s*"\/payments\/thai-qr\.svg"/, "Thai QR Payment references /payments/thai-qr.svg");
  assert.ok(existsSync(path.join(root, "public/payments/thai-qr.svg")), "public/payments/thai-qr.svg exists");

  assert.match(
    legal,
    /data-footer-payments-row="true"[\s\S]*?lg:flex-row[\s\S]*?lg:justify-between/,
    "Desktop splits copyright and payment logos across one horizontal row",
  );
  assert.match(
    legal,
    /lg:order-2 lg:flex lg:flex-col lg:items-end[\s\S]*?text-center[^\n"]*font-bold[^\n"]*lg:text-right[^\n"]*lg:font-medium[\s\S]*?We accept/,
    "Shows bold centered 'We accept' above payment logos on mobile and right-aligned medium label on desktop",
  );
  assert.match(
    legal,
    /hidden[^\n"]*lg:order-1 lg:flex lg:justify-start[\s\S]*?\{legalLine\}/,
    "Desktop aligns copyright to the left and hides that upper slot on mobile",
  );
  assert.match(
    legal,
    /h-\[32px\][^\n"]*lg:h-\[29px\]/,
    "Desktop scales payment badge height down ~10% from 32px to 29px while preserving mobile 32px",
  );
  assert.match(legal, /lg:h-\[12\.5px\]/, "Desktop scales 14px payment marks down ~10%");
  assert.match(legal, /lg:h-\[20px\]/, "Desktop scales 22px payment marks down ~10%");
  assert.match(legal, /lg:h-\[11\.5px\]/, "Desktop scales 13px Revolut mark down ~10%");
});

test("footer components contain no placeholder social circles or fake App Store / Google Play links", () => {
  for (const rel of FOOTER_FILES) {
    const src = read(rel);
    assert.doesNotMatch(
      src,
      /Follow us|Download our app|App Store|Google Play|apps\.apple\.com|play\.google\.com|facebook\.com|instagram\.com|tiktok\.com|linkedin\.com/i,
      `${rel} must not contain placeholder social or app store links`,
    );
  }
});
