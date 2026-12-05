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

    await page.getByRole("textbox", { name: "Pickup location" }).click();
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
    await page.getByRole("textbox", { name: "Drop-off location" }).click();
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
