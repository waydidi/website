import { expect, test } from "@playwright/test";

// The fixed five-tab menu replaces More. The trip planner remains available by its URL.
test.use({ storageState: "e2e/.auth/admin.json" });
test.skip(({ isMobile }) => !isMobile, "The bottom menu is the phone layout");

test("the phone menu has the five requested sections and the trip planner remains accessible", async ({ page }) => {
  await page.goto("/admin");
  const nav = page.getByRole("navigation", { name: "Mobile admin sections" });
  await expect(nav.getByRole("link")).toHaveText(["Dashboard", "Bookings", "Reports", "Chat", "Settings"]);
  await expect(nav.getByRole("button", { name: "More" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Partners" })).toHaveCount(0);
  await page.goto("/admin/trips");
  await expect(page).toHaveURL(/\/admin\/trips$/);
});
