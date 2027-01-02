import { expect, test } from "@playwright/test";
import { closeDevNotice } from "./dev-notice";

for (const [label, width, height] of [
  ["phone", 390, 844],
  ["tablet", 768, 1024],
] as const) {
  test(`tapping From and To on ${label} (${width}x${height}) does not scroll the page and opens an 80% smooth 0.3s bottom sheet`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await closeDevNotice(page);

    const beforeFromY = await page.evaluate(() => window.scrollY);
    expect(beforeFromY).toBe(0);

    await page.getByRole("combobox", { name: "Pickup location" }).click();
    const fromDialog = page.getByRole("dialog", { name: "Where from?" });
    await expect(fromDialog).toBeVisible();

    const fromMetrics = await fromDialog.evaluate((el) => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return {
        height: rect.height,
        animationDuration: style.animationDuration,
        scrollY: window.scrollY,
      };
    });
    expect(Math.round(fromMetrics.height)).toBeCloseTo(Math.round(height * 0.8), 1);
    expect(fromMetrics.animationDuration).toBe("0.3s");
    expect(fromMetrics.scrollY).toBe(0);

    // Wait past the 0.3s animation + focus timer to ensure no delayed scroll jump happens.
    await page.waitForTimeout(450);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    await fromDialog.getByRole("button", { name: "Close location search" }).click();
    await expect(fromDialog).toBeHidden();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    // Repeat for "To" ("Where to?").
    await page.getByRole("combobox", { name: "Drop-off location" }).click();
    const toDialog = page.getByRole("dialog", { name: "Where to?" });
    await expect(toDialog).toBeVisible();

    const toMetrics = await toDialog.evaluate((el) => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return {
        height: rect.height,
        animationDuration: style.animationDuration,
        scrollY: window.scrollY,
      };
    });
    expect(Math.round(toMetrics.height)).toBeCloseTo(Math.round(height * 0.8), 1);
    expect(toMetrics.animationDuration).toBe("0.3s");
    expect(toMetrics.scrollY).toBe(0);

    await page.waitForTimeout(450);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    await toDialog.getByRole("button", { name: "Close location search" }).click();
    await expect(toDialog).toBeHidden();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });
}

test("desktop (1440x900) From and To highlight the active pill, open the floating dropdown with Thailand popular cities/airports and custom route footer, and populate on selection", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await closeDevNotice(page);

  const pickup = page.getByRole("combobox", { name: "Pickup location" });
  const dropoff = page.getByRole("combobox", { name: "Drop-off location" });
  const dropdown = page.getByTestId("desktop-location-dropdown");

  await pickup.click();
  await expect(page.locator('[data-location-active="pickup"]')).toBeVisible();
  await expect(page.locator('[data-active-pill="true"]').getByRole("combobox", { name: "Pickup location" })).toBeVisible();
  await expect(dropdown).toBeVisible();
  await expect(dropdown).toHaveAttribute("data-dropdown-field", "pickup");
  await expect(dropdown.getByRole("option", { name: /Chiang Mai/ })).toBeVisible();
  await expect(dropdown.getByRole("option", { name: /Bangkok/ }).first()).toBeVisible();
  await expect(dropdown.getByRole("option", { name: /Bangkok Suvarnabhumi International Airport/ })).toBeAttached();
  await expect(dropdown.getByText("Can't find it or need a round trip?")).toBeVisible();
  const customRouteLink = dropdown.getByRole("link", { name: /Request a custom route/ });
  await expect(customRouteLink).toBeVisible();
  const footerBox = await customRouteLink.boundingBox();
  expect(footerBox).not.toBeNull();
  expect(footerBox!.y + footerBox!.height).toBeLessThanOrEqual(900);

  await dropdown.getByRole("option", { name: /^Bangkok\s*Thailand$/ }).click();
  await expect(pickup).toHaveValue("Bangkok");
  await expect(dropdown).toHaveCount(0);

  await dropoff.click();
  await expect(page.locator('[data-location-active="dropoff"]')).toBeVisible();
  await expect(page.locator('[data-active-pill="true"]').getByRole("combobox", { name: "Drop-off location" })).toBeVisible();
  await expect(dropdown).toBeVisible();
  await expect(dropdown).toHaveAttribute("data-dropdown-field", "dropoff");

  await dropdown.getByRole("option", { name: /^Pattaya\s*Thailand$/ }).click();
  await expect(dropoff).toHaveValue("Pattaya");
  await expect(dropdown).toHaveCount(0);

  // Re-opening a pre-filled field immediately shows the curated popular list (not a loading spinner).
  await pickup.click();
  await expect(dropdown).toBeVisible();
  await expect(dropdown.getByRole("option", { name: /Chiang Mai/ })).toBeVisible();
  await expect(dropdown.getByText("Searching places")).toHaveCount(0);

  await page.keyboard.press("Escape");
  await expect(dropdown).toHaveCount(0);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
