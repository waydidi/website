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

const { PartnerThemeProvider } = await vite.ssrLoadModule(
  "/components/partner-hub/partner-theme-provider.tsx",
);
const { PartnerSignInForm } = await vite.ssrLoadModule(
  "/components/partner-hub/partner-sign-in-form.tsx",
);
const { PartnerForgotPasswordForm } = await vite.ssrLoadModule(
  "/components/partner-hub/partner-forgot-password-form.tsx",
);
const { PartnerResetPasswordForm } = await vite.ssrLoadModule(
  "/components/partner-hub/partner-reset-password-form.tsx",
);

function renderWithTheme(node, theme = "light") {
  return renderToStaticMarkup(
    React.createElement(
      PartnerThemeProvider,
      { initialTheme: theme, initialClock: "10:00" },
      node,
    ),
  );
}

test("PartnerSignInForm renders a clear Forgot password? link to /partner/forgot-password", () => {
  const html = renderWithTheme(
    React.createElement(PartnerSignInForm, { nextPath: "/partner/hub/bookings" }),
    "light",
  );
  assert.match(html, /href="\/partner\/forgot-password"/);
  assert.match(html, /Forgot password\?/);
});

test("PartnerForgotPasswordForm renders account input, Send reset link CTA, and Back to sign in link in light and dark themes", () => {
  for (const theme of ["light", "dark"]) {
    const html = renderWithTheme(React.createElement(PartnerForgotPasswordForm), theme);
    assert.match(html, /Reset your password/);
    assert.match(html, /Work email or partner ID/);
    assert.match(html, /id="partner-forgot-account"/);
    assert.match(html, /Send reset link/);
    assert.match(html, /href="\/partner\/sign-in"/);
    assert.match(html, /Back to sign in/);
  }
});

test("PartnerResetPasswordForm handles missing token gracefully and renders password reset fields when token is present", () => {
  const missingHtml = renderWithTheme(
    React.createElement(PartnerResetPasswordForm, { token: "" }),
    "light",
  );
  assert.match(missingHtml, /data-reset-token-missing="true"/);
  assert.match(missingHtml, /Request a new reset link/);
  assert.match(missingHtml, /href="\/partner\/forgot-password"/);

  const validHtml = renderWithTheme(
    React.createElement(PartnerResetPasswordForm, { token: "tok-valid-reset-123" }),
    "dark",
  );
  assert.match(validHtml, /Choose a new password/);
  assert.match(validHtml, /id="partner-new-password"/);
  assert.match(validHtml, /id="partner-confirm-password"/);
  assert.match(validHtml, /Minimum 8 characters/);
  assert.match(validHtml, /Update password/);
  assert.match(validHtml, /aria-label="Show new password"/);
  assert.match(validHtml, /aria-label="Show confirm password"/);
});

test("Forgot & Reset Password pages use PartnerThemeProvider, noindex robots, and wire Turnstile & backend endpoints", async () => {
  const [forgotPage, forgotForm, resetPage, resetForm] = await Promise.all([
    readFile(`${root}/app/partner/forgot-password/page.tsx`, "utf8"),
    readFile(`${root}/components/partner-hub/partner-forgot-password-form.tsx`, "utf8"),
    readFile(`${root}/app/partner/reset-password/page.tsx`, "utf8"),
    readFile(`${root}/components/partner-hub/partner-reset-password-form.tsx`, "utf8"),
  ]);

  assert.match(forgotPage, /robots:\s*\{\s*index:\s*false,\s*follow:\s*false\s*\}/);
  assert.match(forgotPage, /PartnerThemeProvider/);
  assert.match(forgotForm, /useTurnstile\("partner-hub-forgot"\)/);
  assert.match(forgotForm, /\/api\/partner-hub\/auth\/forgot-password/);
  assert.match(forgotForm, /If an approved Partner Hub account matches those details/);

  assert.match(resetPage, /robots:\s*\{\s*index:\s*false,\s*follow:\s*false\s*\}/);
  assert.match(resetPage, /PartnerThemeProvider/);
  assert.match(resetPage, /searchParams/);
  assert.match(resetForm, /\/api\/partner-hub\/auth\/reset-password/);
  assert.match(resetForm, /Your password has been updated\. All previous sessions have been signed out\./);
});

test("AdminAffiliates adds Partner Hub payouts section, month filter, satang formatting, idempotencyKey, and 409 RIDES_IN_HOLD handling", async () => {
  const src = await readFile(`${root}/components/admin-affiliates/affiliates.tsx`, "utf8");
  assert.match(src, /data-partner-hub-payouts="true"/);
  assert.match(src, /Partner Hub payouts \(Hotels &amp; Stores\)/);
  assert.match(src, /\/api\/admin\/partner-hub\/payouts/);
  assert.match(src, /source:\s*"affiliate"\s*\|\s*"partner_hub"/);
  assert.match(src, /idempotencyKey/);
  assert.match(src, /crypto\.randomUUID/);
  assert.match(src, /RIDES_IN_HOLD/);
  assert.match(src, /No payout profile set/);
  assert.match(src, /aria-label="Partner Hub payout month"/);
  assert.match(src, /<option value="">All unpaid<\/option>/);
  assert.match(src, /data-hub-mark-paid=\{p\.id\}/);
  assert.match(src, /Remittance email sent\./);
});
