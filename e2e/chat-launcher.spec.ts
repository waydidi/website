import { expect, test } from "@playwright/test";
import { closeDevNotice } from "./dev-notice";

// The "Chat with us" button stays in the bottom-right corner while scrolling above the footer,
// and hides cleanly when the end-footer enters the viewport so it never overlaps payment badges.
test("the chat button stays at the bottom right while scrolling and hides at the end-footer", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await closeDevNotice(page);
  const button = page.locator("[data-chat-launcher]");
  await expect(button).toBeVisible();
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (const y of [0, 600, Math.floor(height / 2)]) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(150);
    const [box, view, hidden] = await Promise.all([
      button.boundingBox(),
      page.evaluate(() => ({ w: document.documentElement.clientWidth, h: window.innerHeight })),
      button.getAttribute("data-chat-hidden-footer"),
    ]);
    expect(hidden, `visible above end-footer at scroll ${y}`).toBe("false");
    expect(view.h - (box!.y + box!.height), `bottom gap at scroll ${y}`).toBeLessThanOrEqual(40);
    expect(view.w - (box!.x + box!.width), `right gap at scroll ${y}`).toBeLessThanOrEqual(30);
  }
  // Scroll to the end-footer: closed floating launcher hides smoothly.
  await page.evaluate((top) => window.scrollTo(0, top), height);
  await expect(button).toHaveAttribute("data-chat-hidden-footer", "true");
  await expect(button).toHaveAttribute("aria-hidden", "true");
  const animated = await button.evaluate((el) => [el, ...el.querySelectorAll("*")].filter((n) => getComputedStyle(n).animationName !== "none").length);
  expect(animated, "no echo or other animation on the button").toBe(0);
});
