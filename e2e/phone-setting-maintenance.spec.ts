import { expect, test } from "@playwright/test";

// Phone: Settings opens the profile page; the owner finds the maintenance switch there.
test.use({ storageState: "e2e/.auth/admin.json" });
test.skip(({ isMobile }) => !isMobile, "The bottom menu is the phone layout");

test("the owner sees the maintenance mode switch from the phone Settings tab", async ({ page }) => {
  await page.goto("/admin");
  const nav = page.getByRole("navigation", { name: "Mobile admin sections" });
  await nav.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/profile$/);
  await expect(page.getByRole("switch", { name: "Maintenance mode" })).toBeVisible();
  await expect(page.getByRole("link", { name: "All settings" })).toHaveAttribute("href", "/admin/settings");
});
