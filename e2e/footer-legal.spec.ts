import { expect, test } from "@playwright/test";

test("footer shows Your Privacy Choices below 6 payment badges balanced across mobile and desktop", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");

  const footer = page.locator("footer#support");
  await footer.scrollIntoViewIfNeeded();

  const terms = footer.getByRole("link", { name: "Terms of Use" });
  const privacyChoices = footer.getByRole("button", { name: "Your Privacy Choices" });
  const copyrightSection = footer.locator('[data-footer-copyright="true"]');
  const copyright = footer.getByText(/^© Copyright 2026 Waydidi Travel, all rights reserved$/);
  const dbd = footer.getByText(/^DBD Registration No\.: 16912020130$/);
  const paymentList = footer.getByRole("list", { name: "Accepted payment methods" });

  await expect(terms).toBeVisible();
  await expect(privacyChoices).toBeVisible();
  await expect(copyrightSection).toBeVisible();
  await expect(copyright).toBeVisible();
  await expect(dbd).toBeVisible();
  await expect(paymentList).toBeVisible();

  const termsBox = await terms.boundingBox();
  const paymentBox = await paymentList.boundingBox();
  const choicesBox = await privacyChoices.boundingBox();
  const copyrightSectionBox = await copyrightSection.boundingBox();
  const copyrightBox = await copyright.boundingBox();
  const dbdBox = await dbd.boundingBox();

  expect(paymentBox!.y, "Payment badges sit under Terms of Use").toBeGreaterThan(termsBox!.y);
  expect(
    choicesBox!.y,
    "Your Privacy Choices sits below the payment logos",
  ).toBeGreaterThan(paymentBox!.y + paymentBox!.height - 2);
  expect(
    copyrightSectionBox!.y,
    "Bottom copyright section sits below Your Privacy Choices",
  ).toBeGreaterThan(choicesBox!.y + choicesBox!.height - 2);
  const dividerWidth = await copyrightSection.evaluate((el) => getComputedStyle(el).borderTopWidth);
  expect(dividerWidth, "Bottom copyright section has a top divider line").toBe("1px");
  expect(
    dbdBox!.y,
    "DBD Registration No. sits directly below the copyright row",
  ).toBeGreaterThan(copyrightBox!.y + copyrightBox!.height - 2);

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
  ]);
  for (const logo of logos) {
    expect(logo.bg, `${logo.alt} has badge background`).not.toBe("rgba(0, 0, 0, 0)");
    expect(logo.complete, `${logo.alt} image loaded`).toBe(true);
  }
  const visa = logos.find((l) => l.alt === "Visa")!;
  const amex = logos.find((l) => l.alt === "American Express")!;
  const wise = logos.find((l) => l.alt === "Wise")!;
  const revolut = logos.find((l) => l.alt === "Revolut")!;
  expect(Math.abs(visa.y - amex.y), "Visa through American Express share Row 1 on mobile").toBeLessThanOrEqual(4);
  expect(wise.y, "Wise sits on Row 2 below American Express on mobile").toBeGreaterThan(amex.y);
  expect(Math.abs(wise.y - revolut.y), "Wise and Revolut share Row 2 on mobile").toBeLessThanOrEqual(4);
  expect(wise.x, "Wise sits on the left side of Revolut").toBeLessThan(revolut.x);

  // Desktop balances all 6 badges cleanly on one centered row with Wise left of Revolut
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
  for (const logo of desktopLogos) {
    expect(Math.abs(logo.y - dVisa.y), `${logo.alt} shares one balanced row on desktop`).toBeLessThanOrEqual(4);
  }
  expect(dWise.x, "Wise sits on the left side of Revolut on desktop").toBeLessThan(dRevolut.x);
});
