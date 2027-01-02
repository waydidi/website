import { expect, test } from "@playwright/test";

const EXPECTED_POLICY_LINKS = [
  { name: "Terms of Use", href: "/terms" },
  { name: "Privacy Policy", href: "/privacy" },
  { name: "Refund & Cancellation Policy", href: "/refund-policy" },
  { name: "Safety & Driver Standards", href: "/safety-driver-standards" },
  { name: "Luggage policy", href: "/luggage-policy" },
];

test("footer shows payment badges, Your Privacy Choices, and bottom bar with copyright left and 5 policy links right without DBD line", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");

  const footer = page.locator("footer#support");
  await footer.scrollIntoViewIfNeeded();

  const weAccept = footer.getByText("We accept", { exact: true });
  const paymentList = footer.getByRole("list", { name: "Accepted payment methods" });
  const privacyChoices = footer.getByRole("button", { name: "Your Privacy Choices" });
  const copyrightSection = footer.locator('[data-footer-copyright="true"]');
  const copyright = copyrightSection.getByText(/^© Copyright 2026 Waydidi Travel, all rights reserved$/);
  const scrollTopBtn = copyrightSection.getByRole("button", { name: "Back to top" });

  await expect(weAccept).toBeVisible();
  const mobileWeAcceptWeight = await weAccept.evaluate((el) => Number(getComputedStyle(el).fontWeight));
  expect(mobileWeAcceptWeight, "We accept is bold on mobile").toBeGreaterThanOrEqual(700);
  await expect(paymentList).toBeVisible();
  await expect(privacyChoices).toHaveCount(1);
  await expect(privacyChoices).toBeVisible();
  await expect(copyrightSection.getByRole("button", { name: "Your Privacy Choices" })).toBeVisible();
  await expect(copyrightSection).toBeVisible();
  await expect(copyright).toBeVisible();
  await expect(scrollTopBtn).toBeHidden();
  await expect(footer.getByText(/DBD Registration No\.:?\s*16912020130/i)).toHaveCount(0);

  for (const item of EXPECTED_POLICY_LINKS) {
    const link = copyrightSection.getByRole("link", { name: item.name, exact: true });
    await expect(link, `${item.name} is visible inside bottom bar`).toBeVisible();
    await expect(link).toHaveAttribute("href", item.href);
    await expect(footer.getByRole("link", { name: item.name, exact: true })).toHaveCount(1);
  }

  const weAcceptBox = await weAccept.boundingBox();
  const paymentBox = await paymentList.boundingBox();
  const copyrightSectionBox = await copyrightSection.boundingBox();
  const policyNavBox = await copyrightSection.getByRole("navigation", { name: "Legal policies" }).boundingBox();
  const choicesBox = await privacyChoices.boundingBox();

  expect(
    weAcceptBox!.y + weAcceptBox!.height,
    "We accept sits above mobile payment logos",
  ).toBeLessThanOrEqual(paymentBox!.y + 2);
  expect(
    copyrightSectionBox!.y,
    "Bottom legal bar sits below the payment logos on mobile",
  ).toBeGreaterThan(paymentBox!.y + paymentBox!.height - 2);
  expect(
    choicesBox!.y,
    "Your Privacy Choices sits at the very end of the mobile footer below the legal policy links",
  ).toBeGreaterThan(policyNavBox!.y + policyNavBox!.height - 2);
  const dividerWidth = await copyrightSection.evaluate((el) => getComputedStyle(el).borderTopWidth);
  expect(dividerWidth, "Bottom legal bar has a top divider line").toBe("1px");

  // Clicking Your Privacy Choices on mobile opens the consent preferences dialog cleanly
  await privacyChoices.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Customize Consent Preferences" })).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  const mobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(mobileOverflow, "No horizontal overflow on 390px mobile").toBe(false);

  const logos = await paymentList.locator("li").evaluateAll((items) =>
    items.map((li) => {
      const img = li.querySelector("img");
      const rect = li.getBoundingClientRect();
      return {
        alt: img?.getAttribute("alt") ?? "",
        bg: getComputedStyle(li).backgroundColor,
        complete: Boolean(img && img.complete && img.naturalWidth > 0),
        x: Math.round(rect.x),
        y: Math.round(rect.y),
      };
    }),
  );

  expect(logos.map((l) => l.alt)).toEqual([
    "Visa",
    "Mastercard",
    "JCB",
    "American Express",
    "Wise",
    "Revolut",
    "Thai QR Payment",
  ]);
  for (const logo of logos) {
    expect(logo.bg, `${logo.alt} has badge background`).not.toBe("rgba(0, 0, 0, 0)");
    expect(logo.complete, `${logo.alt} image loaded`).toBe(true);
  }
  const visa = logos.find((l) => l.alt === "Visa")!;
  const amex = logos.find((l) => l.alt === "American Express")!;
  const wise = logos.find((l) => l.alt === "Wise")!;
  const revolut = logos.find((l) => l.alt === "Revolut")!;
  const thaiQr = logos.find((l) => l.alt === "Thai QR Payment")!;
  expect(Math.abs(visa.y - amex.y), "Visa through American Express share Row 1 on mobile").toBeLessThanOrEqual(4);
  expect(wise.y, "Wise sits on Row 2 below American Express on mobile").toBeGreaterThan(amex.y);
  expect(Math.abs(wise.y - revolut.y), "Wise and Revolut share Row 2 on mobile").toBeLessThanOrEqual(4);
  expect(wise.x, "Wise sits on the left side of Revolut").toBeLessThan(revolut.x);
  expect(Math.abs(revolut.y - thaiQr.y), "Thai QR Payment shares Row 2 with Wise and Revolut on mobile").toBeLessThanOrEqual(4);
  expect(revolut.x, "Thai QR Payment sits on the right side of Revolut on mobile").toBeLessThan(thaiQr.x);

  // Desktop balances all 7 badges cleanly on one row with We accept above them, Privacy Choices left, and copyright left + 5 policy links & scroll-top right
  await page.setViewportSize({ width: 1440, height: 900 });
  await footer.scrollIntoViewIfNeeded();
  const desktopLogos = await paymentList.locator("li").evaluateAll((items) =>
    items.map((li) => {
      const img = li.querySelector("img");
      const rect = li.getBoundingClientRect();
      return {
        alt: img?.getAttribute("alt") ?? "",
        x: Math.round(rect.x),
        y: Math.round(rect.y),
      };
    }),
  );
  const dVisa = desktopLogos.find((l) => l.alt === "Visa")!;
  const dWise = desktopLogos.find((l) => l.alt === "Wise")!;
  const dRevolut = desktopLogos.find((l) => l.alt === "Revolut")!;
  const dThaiQr = desktopLogos.find((l) => l.alt === "Thai QR Payment")!;
  for (const logo of desktopLogos) {
    expect(Math.abs(logo.y - dVisa.y), `${logo.alt} shares one balanced row on desktop`).toBeLessThanOrEqual(4);
  }
  expect(dWise.x, "Wise sits on the left side of Revolut on desktop").toBeLessThan(dRevolut.x);
  expect(dRevolut.x, "Thai QR Payment sits on the right side of Revolut on desktop").toBeLessThan(dThaiQr.x);

  await expect(weAccept).toBeVisible();
  await expect(privacyChoices).toHaveCount(1);
  await expect(privacyChoices).toBeVisible();
  await expect(scrollTopBtn).toBeVisible();
  const dWeAcceptBox = await weAccept.boundingBox();
  const dPaymentBox = await paymentList.boundingBox();
  const dChoicesBox = await privacyChoices.boundingBox();
  expect(dWeAcceptBox!.y + dWeAcceptBox!.height, "We accept sits above desktop payment badges").toBeLessThanOrEqual(
    dPaymentBox!.y + 2,
  );
  expect(dChoicesBox!.x + dChoicesBox!.width, "Your Privacy Choices sits left of payment logos on desktop").toBeLessThan(
    dPaymentBox!.x,
  );

  const dCopyrightBox = await copyright.boundingBox();
  const dTermsBox = await copyrightSection.getByRole("link", { name: "Terms of Use", exact: true }).boundingBox();
  const dScrollTopBox = await scrollTopBtn.boundingBox();
  expect(dTermsBox!.x, "Policy links sit on the right of copyright on desktop").toBeGreaterThan(
    dCopyrightBox!.x + dCopyrightBox!.width,
  );
  expect(Math.abs(dTermsBox!.y - dCopyrightBox!.y), "Copyright and policy links share one desktop row").toBeLessThanOrEqual(8);
  expect(dScrollTopBox!.x, "Scroll-to-top button sits on the far right on desktop").toBeGreaterThan(dTermsBox!.x);
});
