import { expect, test } from "@playwright/test";

// Phones: the header shows the logo and the menu button only; Sign in is inside the menu.
test.skip(({ isMobile }) => !isMobile, "The phone header");

test("the phone header has no sign-in icon; Sign in is in the top-down 0.4s mobile menu", async ({ page }) => {
  await page.goto("/about");
  const header = page.getByRole("banner");
  await expect(header.getByRole("button", { name: /open (the )?(navigation )?menu/i })).toBeVisible();
  await expect(header.locator('a[href="/account/sign-in"]:visible, a[href="/account"]:visible')).toHaveCount(0);
  // Tap until the page is interactive (a tap before hydration does nothing).
  await expect(async () => {
    await header.getByRole("button", { name: /open (the )?(navigation )?menu/i }).click();
    await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15_000 });
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/account/sign-in");

  // Wait for the 400ms top-down slide animation to settle, then verify top-anchored full-width geometry and animation metadata.
  await page.waitForTimeout(450);
  const sheet = await page.locator('[data-mobile-menu-sheet="top"]').evaluate((el) => {
    const rect = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      top: Math.round(rect.top),
      left: Math.round(rect.left),
      width: Math.round(rect.width),
      viewportWidth: window.innerWidth,
      animationName: cs.animationName,
      animationDuration: cs.animationDuration,
      className: el.className,
    };
  });
  expect(sheet.top, "top-down sheet sits flush at top edge").toBe(0);
  expect(sheet.left, "top-down sheet spans from left edge").toBe(0);
  expect(sheet.width, "top-down sheet is full viewport width").toBe(sheet.viewportWidth);
  expect(sheet.animationName, "uses top-down slide keyframe").toBe("waydidi-mobile-menu-down");
  expect(sheet.animationDuration, "animates in 0.4s (400ms)").toBe("0.4s");
  expect(sheet.className).not.toContain("slide-in-from-right");
  expect(sheet.className).not.toContain("w-[82vw]");
});
