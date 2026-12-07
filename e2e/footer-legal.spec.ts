import { expect, test } from "@playwright/test";

test("footer shows Your Privacy Choices below payment badges with JCB and without Google Pay", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");

  const footer = page.locator("footer#support");
  await footer.scrollIntoViewIfNeeded();

  const terms = footer.getByRole("link", { name: "Terms of Use" });
  const privacyChoices = footer.getByRole("button", { name: "Your Privacy Choices" });
  const copyright = footer.getByText(/^© Copyright 2026 Waydidi Travel, all rights reserved$/);
  const paymentList = footer.getByRole("list", { name: "Accepted payment methods" });

  await expect(terms).toBeVisible();
  await expect(privacyChoices).toBeVisible();
  await expect(copyright).toBeVisible();
  await expect(paymentList).toBeVisible();

  const termsBox = await terms.boundingBox();
  const copyrightBox = await copyright.boundingBox();
  const paymentBox = await paymentList.boundingBox();
  const choicesBox = await privacyChoices.boundingBox();

  expect(copyrightBox!.y, "Copyright sits under Terms of Use").toBeGreaterThan(termsBox!.y);
  expect(paymentBox!.y, "Payment badges sit under copyright").toBeGreaterThan(copyrightBox!.y);
  expect(
    choicesBox!.y,
    "Your Privacy Choices sits below the payment logos",
  ).toBeGreaterThan(paymentBox!.y + paymentBox!.height - 2);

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
    "Stripe",
    "Wise",
    "Revolut",
  ]);
  for (const logo of logos) {
    expect(logo.bg, `${logo.alt} has badge background`).not.toBe("rgba(0, 0, 0, 0)");
    expect(logo.complete, `${logo.alt} image loaded`).toBe(true);
  }
  const stripe = logos.find((l) => l.alt === "Stripe")!;
  const wise = logos.find((l) => l.alt === "Wise")!;
  const revolut = logos.find((l) => l.alt === "Revolut")!;
  expect(wise.y, "Wise sits on Row 2 below Stripe").toBeGreaterThan(stripe.y);
  expect(Math.abs(wise.y - revolut.y), "Wise and Revolut share Row 2").toBeLessThanOrEqual(4);
  expect(wise.x, "Wise sits on the left side of Revolut").toBeLessThan(revolut.x);
});
