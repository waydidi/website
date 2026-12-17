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

const { BankTransferPanel, detectPreferredBankRail, validatePaymentSlipFile } =
  await vite.ssrLoadModule("/components/booking/bank-transfer-panel.tsx");

test("BankTransferPanel renders Wise Krung Thai Bank details, Copy buttons, and Upload payment picture control", () => {
  const html = renderToStaticMarkup(
    React.createElement(BankTransferPanel, { rail: "wise", mode: "checkout" }),
  );
  assert.match(html, /Krung Thai Bank · Wise transfer/);
  assert.match(html, /Individual \/ Person · Thailand · THB/);
  assert.match(html, /Krung Thai Bank Public Company Limited/);
  assert.match(html, /Narubordee Naowarat/);
  assert.match(html, /Waydidi Owner/);
  assert.match(html, /6783-610-101/);
  assert.match(html, /KRTHTHBKXXX/);
  assert.match(html, /aria-label="Copy Account number"/);
  assert.match(html, /aria-label="Copy Account holder name"/);
  assert.match(html, /Upload payment picture/);
  assert.match(html, /accept="image\/jpeg,image\/png,image\/webp"/);
  assert.match(html, /Attach your payment slip picture here before pressing checkout/);
  assert.match(html, /pending while the Waydidi team confirms it/);
});

test("BankTransferPanel renders Revolut split First/Last name, SWIFT, Copy buttons, and Upload picture control", () => {
  const html = renderToStaticMarkup(
    React.createElement(BankTransferPanel, { rail: "revolut", mode: "checkout" }),
  );
  assert.match(html, /Krung Thai Bank · Revolut transfer/);
  assert.match(html, /First name/);
  assert.match(html, /Narubordee/);
  assert.match(html, /Last name/);
  assert.match(html, /Naowarat/);
  assert.match(html, /Waydidi Owner/);
  assert.match(html, /KRTHTHBKXXX/);
  assert.match(html, /6783-610-101/);
  assert.match(html, /aria-label="Copy First name"/);
  assert.match(html, /aria-label="Copy Last name"/);
  assert.match(html, /aria-label="Copy SWIFT \/ BIC code"/);
  assert.match(html, /Upload payment picture/);
});

test("BankTransferPanel in confirmation mode renders copyable booking reference and live upload control", () => {
  const html = renderToStaticMarkup(
    React.createElement(BankTransferPanel, {
      rail: "wise",
      mode: "confirmation",
      reference: "WD-202699",
      token: "tok-123",
      amountThb: 1800,
    }),
  );
  assert.match(html, /WD-202699/);
  assert.match(html, /aria-label="Copy Reference"/);
  assert.match(html, /฿1,800 THB/);
  assert.match(html, /data-upload-payment-picture="confirmation"/);
});

test("detectPreferredBankRail and validatePaymentSlipFile enforce rail matching and file rules", () => {
  assert.equal(detectPreferredBankRail("Preferred bank transfer: Revolut."), "revolut");
  assert.equal(detectPreferredBankRail("Preferred bank transfer: Thai bank / PromptPay."), "thai_bank");
  assert.equal(detectPreferredBankRail("Preferred bank transfer: Wise."), "wise");
  assert.equal(detectPreferredBankRail(null), "wise");

  assert.equal(validatePaymentSlipFile({ type: "image/jpeg", size: 512_000 }), null);
  assert.equal(validatePaymentSlipFile({ type: "image/png", size: 5 * 1024 * 1024 }), null);
  assert.equal(validatePaymentSlipFile({ type: "image/webp", size: 120_000 }), null);
  assert.match(validatePaymentSlipFile({ type: "application/pdf", size: 100_000 }) ?? "", /JPEG, PNG, or WebP/i);
  assert.match(validatePaymentSlipFile({ type: "image/png", size: 5 * 1024 * 1024 + 1 }) ?? "", /5 MB/i);
});

test("Checkout Step 3 uses non-nested radio buttons, integrates BankTransferPanel, sets slip_uploaded on success, and keeps slip_retry fallback", async () => {
  const src = await readFile(`${root}/components/home/booking-flow.tsx`, "utf8");
  const panelSrc = await readFile(`${root}/components/booking/bank-transfer-panel.tsx`, "utf8");
  assert.match(src, /import \{ BankTransferPanel \} from "@\/components\/booking\/bank-transfer-panel";/);
  assert.match(src, /data-payment-card=\{opt\.id\}/);
  // Ensure the radio button closes before BankTransferPanel is rendered (no nested <button> inside role="radio")
  const radioBlock = src.match(/role="radio"[\s\S]*?<BankTransferPanel[\s\S]*?\/>/);
  assert.ok(radioBlock, "Expected role=\"radio\" followed by BankTransferPanel");
  assert.match(radioBlock[0], /<\/button>\s*\{on && \(/, "Radio <button> must close before sibling panel renders BankTransferPanel");
  assert.match(src, /if \(next === "cash"\) setPaymentSlipFile\(null\);/);
  assert.match(src, /Uploading payment picture…/);
  assert.match(src, /Complete checkout · \$\{money\(payable\)\}/);
  assert.match(src, /\/api\/bookings\/\$\{encodeURIComponent\(result\.reference\)\}\/slips/);
  assert.match(src, /if \(slipRes\.ok\) \{[\s\S]*?resolved\.searchParams\.set\("slip_uploaded", "1"\)/);
  assert.match(src, /resolved\.searchParams\.set\("slip_retry", "1"\)/);
  assert.match(panelSrc, /Ready to submit with checkout/);
});

test("Booking Confirmation page shows pending transfer state with Clock3, slip_uploaded, onSlipChange hydration, and preserves confirmed states", async () => {
  const src = await readFile(`${root}/app/booking/confirmation/[reference]/confirmation-client.tsx`, "utf8");
  assert.match(src, /import \{\s*BankTransferPanel,\s*detectPreferredBankRail,/);
  assert.match(
    src,
    /const isPendingTransfer =\s*booking\.status === "confirmed" &&\s*booking\.paymentMethod === "transfer" &&\s*booking\.paymentStatus !== "paid" &&\s*booking\.total > 0;/,
  );
  assert.match(src, /booking\.status === "confirmed" &&\s*booking\.paymentMethod === "transfer" &&\s*booking\.paymentStatus !== "paid"/);
  assert.match(src, /detectPreferredBankRail\(booking\.specialRequests\)/);
  assert.match(src, /params\.get\("slip_retry"\) === "1"/);
  assert.match(src, /params\.get\("slip_uploaded"\) === "1"/);
  assert.match(src, /<Clock3 size=\{30\} \/>/);
  assert.match(src, /Booking pending · payment slip received/);
  assert.match(src, /Booking pending · waiting for payment slip/);
  assert.match(src, /Your booking is pending\./);
  assert.match(src, /Please wait for the Waydidi team to confirm your booking\./);
  assert.match(src, /Please upload your payment slip picture below so the Waydidi team can confirm your booking\./);
  assert.match(src, /Payment slip submitted · awaiting confirmation/);
  assert.match(src, /Your booking is pending, and your payment picture could not be uploaded just now\./);
  assert.match(src, /slips\.some\(\(s\) => s\.status !== "rejected"\)/);
  assert.match(src, /setSlipUploaded\(true\)/);
  assert.match(src, /onSlipChange=\{handleSlipChange\}/);
  assert.match(src, /Your ride is booked\./);
  assert.match(src, /mode="confirmation"/);
  assert.match(src, /reference=\{booking\.reference\}/);
});
