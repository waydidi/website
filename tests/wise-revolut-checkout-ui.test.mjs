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
const { WHATSAPP_URL } = await vite.ssrLoadModule("/lib/contact.ts");
const {
  buildWhatsAppCheckoutUrl,
  extractRouteStopNames,
  formatWhatsAppCheckoutMessage,
  formatWhatsAppVehicleName,
  stripInternalPaymentNotes,
} = await vite.ssrLoadModule("/lib/whatsapp-checkout.ts");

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
      rail: "thai_bank",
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

test("whatsapp-checkout formats Wise one-way transfer with human-readable vehicle, flight, and WHATSAPP_URL", () => {
  assert.equal(formatWhatsAppVehicleName("economy_sedan"), "Economy Sedan");
  assert.equal(formatWhatsAppVehicleName("comfort_sedan"), "Comfort Sedan");
  assert.equal(formatWhatsAppVehicleName("comfort_suv"), "Comfort SUV");
  assert.equal(formatWhatsAppVehicleName("premium_minivan"), "Premium Minivan");
  assert.equal(formatWhatsAppVehicleName("luxury_minivan"), "Comfort Van");

  const details = {
    reference: "WD-784512",
    paymentRail: "wise",
    serviceType: "transfer",
    pickup: "Suvarnabhumi Airport (BKK)",
    dropoff: "Hilton Pattaya",
    pickupDate: "2026-12-22",
    pickupTime: "10:30",
    vehicle: "comfort_suv",
    passengers: 3,
    luggage: 3,
    flightNumber: "tg921",
    customerName: "Alex Mercer",
    customerPhone: "+44 7700 900123",
    customerEmail: "alex@example.com",
    specialRequests: "Preferred bank transfer: Wise. Quiet ride please.",
    totalThb: 1850,
  };

  const msg = formatWhatsAppCheckoutMessage(details);
  assert.match(msg, /WD-784512/);
  assert.match(msg, /Payment method: Wise/);
  assert.match(msg, /Service: Private transfer/);
  assert.match(msg, /Route: Suvarnabhumi Airport \(BKK\) → Hilton Pattaya/);
  assert.match(msg, /Pickup date & time: 2026-12-22 at 10:30/);
  assert.match(msg, /Vehicle: Comfort SUV/);
  assert.doesNotMatch(msg, /comfort_suv/);
  assert.match(msg, /Passengers & luggage: 3 passengers, 3 bags/);
  assert.match(msg, /Flight number: TG921/);
  assert.match(msg, /Passenger name: Alex Mercer/);
  assert.match(msg, /Phone \/ WhatsApp: \+44 7700 900123/);
  assert.match(msg, /Email: alex@example\.com/);
  assert.match(msg, /Special requests: Quiet ride please\./);
  assert.doesNotMatch(msg, /Preferred bank transfer: Wise/);
  assert.match(msg, /Total fare: ฿1,850 THB/);

  const url = buildWhatsAppCheckoutUrl(details);
  assert.ok(url.startsWith(`${WHATSAPP_URL}?text=`));
  assert.equal(decodeURIComponent(url.slice(`${WHATSAPP_URL}?text=`.length)), msg);
});

test("whatsapp-checkout formats Revolut return trip with add-ons, route stops, and strips internal notes", () => {
  const stops = extractRouteStopNames(
    JSON.stringify([
      { offerId: "s1", attractionId: "a1", name: "Sanctuary of Truth", durationMinutes: 90, priceMinor: 40000 },
    ]),
  );
  assert.deepEqual(stops, ["Sanctuary of Truth"]);
  assert.deepEqual(extractRouteStopNames("not-json"), []);
  assert.equal(
    stripInternalPaymentNotes("Preferred bank transfer: Revolut.\nBaby stroller in trunk."),
    "Baby stroller in trunk.",
  );

  const msg = formatWhatsAppCheckoutMessage({
    reference: "WD-998877",
    paymentRail: "revolut",
    serviceType: "transfer",
    pickup: "Suvarnabhumi Airport (BKK)",
    dropoff: "Mandarin Oriental Bangkok",
    pickupDate: "2026-12-24",
    pickupTime: "14:00",
    returnPickup: "Mandarin Oriental Bangkok",
    returnDropoff: "Suvarnabhumi Airport (BKK)",
    returnDate: "2026-12-29",
    returnTime: "08:00",
    vehicle: "premium_minivan",
    passengers: 5,
    luggage: 6,
    customerName: "Mina Sato",
    customerPhone: "+81 90 1234 5678",
    customerEmail: "mina@example.com",
    childSeats: 2,
    exchangeStop: true,
    ferryHotelPeople: 4,
    oversizedLuggage: true,
    pickupSign: "SATO FAMILY",
    pickupInstructions: "Meet at Gate 4",
    routeStopNames: stops,
    specialRequests:
      "Preferred bank transfer: Revolut. Currency exchange stop requested. Ferry & hotel transfer requested for 4. Please bring cold water.",
    totalThb: 4200,
  });

  assert.match(msg, /Payment method: Revolut/);
  assert.match(msg, /Return route: Mandarin Oriental Bangkok → Suvarnabhumi Airport \(BKK\)/);
  assert.match(msg, /Return date & time: 2026-12-29 at 08:00/);
  assert.match(msg, /Vehicle: Premium Minivan/);
  assert.doesNotMatch(msg, /comfort_suv|premium_minivan/);
  assert.match(msg, /Add-ons: 2 child seats · Currency exchange stop · Ferry & hotel transfer \(4 people\) · Oversized luggage · Route stops: Sanctuary of Truth/);
  assert.match(msg, /Pickup sign: SATO FAMILY/);
  assert.match(msg, /Pickup instructions: Meet at Gate 4/);
  assert.match(msg, /Special requests: Please bring cold water\./);
  assert.doesNotMatch(msg, /Preferred bank transfer: Revolut/);
  assert.match(msg, /Total fare: ฿4,200 THB/);
});

test("whatsapp-checkout formats hourly private driver and omits empty optional lines", () => {
  const msg = formatWhatsAppCheckoutMessage({
    reference: "WD-554433",
    paymentRail: "wise",
    serviceType: "hourly",
    bookedHours: 6,
    pickup: "Siam Kempinski Hotel Bangkok",
    dropoff: null,
    pickupDate: "2026-12-26",
    pickupTime: "09:00",
    vehicle: "luxury_minivan",
    passengers: 1,
    luggage: 1,
    flightNumber: "",
    customerName: "Nora Lind",
    customerPhone: "+46 70 123 4567",
    customerEmail: "nora@example.com",
    specialRequests: "Preferred bank transfer: Wise.",
    totalThb: 6500,
  });

  assert.match(msg, /Service: 6-hour private driver/);
  assert.match(msg, /Pickup: Siam Kempinski Hotel Bangkok/);
  assert.match(msg, /Vehicle: Comfort Van/);
  assert.match(msg, /Passengers & luggage: 1 passenger, 1 bag/);
  assert.doesNotMatch(msg, /Drop-off:/);
  assert.doesNotMatch(msg, /Return route:/);
  assert.doesNotMatch(msg, /Flight number:/);
  assert.doesNotMatch(msg, /Add-ons:/);
  assert.doesNotMatch(msg, /Pickup sign:/);
  assert.doesNotMatch(msg, /Pickup instructions:/);
  assert.doesNotMatch(msg, /Special requests:/);
  assert.match(msg, /Total fare: ฿6,500 THB/);
});

test("Checkout Step 3 hides BankTransferPanel for Wise/Revolut, opens WhatsApp handoff safely, keeps Thai bank slip upload, removes Pay in cash, and preserves historical cash receipt labels", async () => {
  const src = await readFile(`${root}/components/home/booking-flow.tsx`, "utf8");
  const receiptsSrc = await readFile(`${root}/app/account/receipts/page.tsx`, "utf8");
  const tripDetailSrc = await readFile(`${root}/app/account/trips/[reference]/page.tsx`, "utf8");

  assert.match(src, /import \{ buildWhatsAppCheckoutUrl \} from "@\/lib\/whatsapp-checkout";/);
  assert.match(src, /data-payment-card=\{opt\.id\}/);
  // BankTransferPanel renders ONLY for thai_bank, never inside Wise/Revolut or nested in <button role="radio">
  const radioBlock = src.match(/role="radio"[\s\S]*?<BankTransferPanel[\s\S]*?\/>/);
  assert.ok(radioBlock, "Expected role=\"radio\" followed by BankTransferPanel");
  assert.match(radioBlock[0], /<\/button>\s*\{on && \(/, "Radio <button> must close before sibling panel renders BankTransferPanel");
  assert.match(radioBlock[0], /\{opt\.id === "thai_bank" && \(\s*<BankTransferPanel/);

  assert.match(src, /if \(next !== "thai_bank"\) setPaymentSlipFile\(null\);/);
  assert.match(src, /Continue via WhatsApp · \$\{money\(payable\)\}/);
  assert.match(src, /Complete checkout · \$\{money\(payable\)\}/);
  assert.match(src, /Confirm booking · \$\{money\(payable\)\}/);
  assert.match(src, /window\.open\("", "_blank"\)/);
  assert.match(src, /whatsappPopup\.opener = null;\s*whatsappPopup\.location\.replace\(whatsappUrl\);/);
  assert.match(src, /if \(!whatsappHandoffDone\) whatsappPopup\?\.close\(\);/);
  assert.match(src, /resolved\.searchParams\.set\("whatsapp", "1"\);/);
  assert.match(src, /paymentChoice === "thai_bank" &&\s*payable > 0 &&\s*paymentSlipFile &&\s*result\.reference/);
  assert.doesNotMatch(src, /title:\s*"Pay in cash"/);
  assert.doesNotMatch(src, /summaryLabel:\s*"Pay in cash"/);
  assert.doesNotMatch(src, /id:\s*"cash"/);
  assert.doesNotMatch(src, /Cash to driver/);
  assert.match(receiptsSrc, /cash_due: "Pay in cash"/);
  assert.doesNotMatch(receiptsSrc, /Cash to driver/);
  assert.match(tripDetailSrc, /trip\.paymentMethod === "cash" \? "Pay in cash"/);
  assert.doesNotMatch(tripDetailSrc, /Cash to driver/);
});

test("Booking Confirmation page shows WhatsApp handoff card for pending Wise/Revolut, preserves Thai bank slip upload, and disables AccountPrompt autoRedirect", async () => {
  const src = await readFile(`${root}/app/booking/confirmation/[reference]/confirmation-client.tsx`, "utf8");
  assert.match(src, /import \{\s*buildWhatsAppCheckoutUrl,\s*extractRouteStopNames,\s*\} from "@\/lib\/whatsapp-checkout";/);
  assert.match(
    src,
    /const isPendingTransfer =\s*booking\.status === "confirmed" &&\s*booking\.paymentMethod === "transfer" &&\s*booking\.paymentStatus !== "paid" &&\s*booking\.total > 0;/,
  );
  assert.match(src, /const isWhatsAppRail = selectedRail === "wise" \|\| selectedRail === "revolut";/);
  assert.match(src, /const isPendingWhatsAppRail = isPendingTransfer && isWhatsAppRail;/);
  assert.match(src, /data-whatsapp-handoff-card="true"/);
  assert.match(src, /data-whatsapp-handoff-cta="true"/);
  assert.match(src, /Open WhatsApp with booking details/);
  assert.match(src, /href=\{whatsappHref\}/);
  assert.match(src, /target="_blank"/);
  assert.match(src, /rel="noopener noreferrer"/);
  assert.match(src, /\{showBankTransferCard && !isPendingWhatsAppRail && \(/);
  assert.match(src, /autoRedirect=\{booking\.status === "confirmed" && !upsellEngaged && !showBankTransferCard\}/);
  assert.match(src, /<Clock3 size=\{30\} \/>/);
  assert.match(src, /Your booking is pending\./);
  assert.match(src, /Your ride is booked\./);
});
