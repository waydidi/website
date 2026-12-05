import { expect, test } from "@playwright/test";

test("footer shows Your Privacy Choices under Terms of Use and transparent payment logos with JCB between Mastercard and AMEX", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");

  const footer = page.locator("footer#support");
  await footer.scrollIntoViewIfNeeded();

  const terms = footer.getByRole("link", { name: "Terms of Use" });
  const privacyChoices = footer.getByRole("button", { name: "Your Privacy Choices" });
  const copyright = footer.getByText(/© Copyright 2026 Waydidi Travel/);
  const paymentList = footer.getByRole("list", { name: "Accepted payment methods" });

  await expect(terms).toBeVisible();
  await expect(privacyChoices).toBeVisible();
  await expect(copyright).toBeVisible();
  await expect(paymentList).toBeVisible();

  const termsBox = await terms.boundingBox();
  const choicesBox = await privacyChoices.boundingBox();
  const copyrightBox = await copyright.boundingBox();

  expect(choicesBox!.y, "Your Privacy Choices sits under Terms of Use").toBeGreaterThan(termsBox!.y);
  expect(choicesBox!.y, "Your Privacy Choices sits above the copyright bar").toBeLessThan(copyrightBox!.y);

  const logos = await paymentList.locator("li").evaluateAll((items) =>
    items.map((li) => {
      const img = li.querySelector("img");
      return {
        alt: img?.getAttribute("alt") ?? "",
        bg: getComputedStyle(li).backgroundColor,
        complete: Boolean(img && img.complete && img.naturalWidth > 0),
      };
    }),
  );

  expect(logos.map((l) => l.alt)).toEqual([
    "Visa",
    "Mastercard",
    "JCB",
    "American Express",
    "Google Pay",
    "Stripe",
    "Wise",
    "Revolut",
  ]);
  for (const logo of logos) {
    expect(logo.bg, `${logo.alt} has transparent background`).toBe("rgba(0, 0, 0, 0)");
    expect(logo.complete, `${logo.alt} image loaded`).toBe(true);
  }
});
