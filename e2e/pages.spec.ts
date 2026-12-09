import { expect, test } from "@playwright/test";

// Every important page must load without a server error or a browser console error.
const PAGES = ["/", "/partners", "/meet-and-greet", "/destinations", "/blog", "/sitemap", "/refund-policy", "/terms", "/privacy", "/data-deletion", "/maintenance", "/account/sign-in", "/admin"];

for (const path of PAGES) {
  test(`${path} loads cleanly`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const res = await page.goto(path);
    expect(res?.status(), `HTTP status for ${path}`).toBeLessThan(400);
    await expect(page.locator("main").first()).toBeVisible();
    await expect(page.locator("h1").first()).toBeVisible();
    expect(errors, `uncaught errors on ${path}`).toEqual([]);
  });
}

test("account page sends signed-out visitors to sign in", async ({ page }) => {
  await page.goto("/account");
  await expect(page).toHaveURL(/\/account\/sign-in/);
});

test("meet and greet page shows BKK and DMK meeting points and airport switcher", async ({ page }) => {
  await page.goto("/meet-and-greet");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Meet & Greet");
  await expect(page.getByRole("tab", { name: /BKK/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#airport-panel-bkk")).toContainText("Gate 3");

  await page.getByRole("tab", { name: /DMK/ }).click();
  await expect(page.getByRole("tab", { name: /DMK/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#airport-panel-dmk")).toContainText("Gate 5");
  await expect(page.locator("#airport-panel-dmk")).toContainText("Gate 11");
});

test("unknown page shows 404", async ({ page }) => {
  const res = await page.goto("/this-page-does-not-exist-xyz");
  expect(res?.status()).toBe(404);
});
