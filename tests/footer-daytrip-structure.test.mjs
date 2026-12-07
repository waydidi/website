import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

const FOOTER_FILES = [
  "components/home/footer.tsx",
  "components/public-footer.tsx",
  "components/footer-support-row.tsx",
  "components/footer-language-bar.tsx",
  "components/footer-link-group.tsx",
  "components/footer-legal.tsx",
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
    assert.match(src, /<FooterLanguageBar/, `${name} includes FooterLanguageBar`);
    assert.match(src, /data-footer-legal-band="true"/, `${name} marks darker legal band`);
    assert.match(src, /bg-black\/\[0\.12\]/, `${name} uses darker bottom legal band`);

    const termsIdx = src.indexOf('href="/terms"');
    const legalIdx = src.indexOf("<FooterLegal");
    assert.ok(termsIdx > -1 && legalIdx > termsIdx, `${name} orders Terms -> FooterLegal`);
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
  assert.match(publicFooter, /WAYDIDI TRAVEL/);
  assert.match(publicFooter, /Bangkok, Thailand/);
  assert.match(publicFooter, /Private transfers across Thailand/);
});

test("FooterSupportRow wires Need our help?, OpenWebsiteChat Online badge, lib/contact links, and darker trip card", () => {
  const src = read("components/footer-support-row.tsx");
  assert.match(src, /import \{ OpenWebsiteChat \} from "@\/components\/website-chat"/);
  assert.match(src, /import \{ SUPPORT_EMAIL, WHATSAPP, WHATSAPP_URL \} from "@\/lib\/contact"/);
  assert.match(src, /Need our help\?/);
  assert.match(src, /Chat with Support/);
  assert.match(src, /bg-white[^\n"]*text-\[#A34200\]/);
  assert.match(src, /href=\{WHATSAPP_URL\}/);
  assert.match(src, /href=\{`mailto:\$\{SUPPORT_EMAIL\}`\}/);
  assert.match(src, /data-footer-trip-card="true"/);
  assert.match(src, /bg-black\/\[0\.14\]/);
  assert.match(src, /Manage your trip anytime/);
  assert.match(src, /WhatsApp Support/);
  assert.match(src, /href="\/booking\/manage"/);
  assert.match(src, /Manage Booking/);
});

test("FooterLanguageBar renders dot-separated SITE_LANGS buttons with LocalePicker cookie and navigation parity", () => {
  const src = read("components/footer-language-bar.tsx");
  assert.match(src, /"use client"/);
  assert.match(src, /import \{ LANG_COOKIE, SITE_LANGS/);
  assert.match(src, /import \{ siteLang \} from "@\/components\/site-translator"/);
  assert.match(src, /import \{ languagePath \} from "@\/lib\/language-urls"/);
  assert.match(src, /data-footer-language-bar="true"/);
  assert.match(src, /translate="no"/);
  assert.match(src, /lang\.code\.toUpperCase\(\)/);
  assert.match(src, /document\.documentElement\.dataset\.urlLanguage/);
  assert.match(src, /window\.location\.reload\(\)/);
});

test("FooterLinkGroup keeps mobile <details>/<summary> with hairline dividers and FooterLegal integrates seamlessly", () => {
  const group = read("components/footer-link-group.tsx");
  assert.match(group, /<details className="group sm:hidden">/);
  assert.match(group, /divide-y divide-white\/15/);

  const legal = read("components/footer-legal.tsx");
  assert.match(legal, /data-end-footer="true"/);
  assert.doesNotMatch(legal, /bg-brand/, "FooterLegal stays transparent inside the darker bottom legal band");
  assert.match(legal, /© Copyright 2026 Waydidi Travel, all rights reserved/);
  const paymentIdx = legal.indexOf('aria-label="Accepted payment methods"');
  const choicesIdx = legal.indexOf("<PrivacyChoices");
  assert.ok(
    paymentIdx > -1 && choicesIdx > paymentIdx,
    "FooterLegal renders Your Privacy Choices below the Accepted payment methods list",
  );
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
