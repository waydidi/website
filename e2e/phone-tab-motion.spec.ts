import { expect, test } from "@playwright/test";
import { signInStaff } from "./staff-session";

// The five-tab phone bar keeps immediate selection, unread counts and role-denial feedback.
test.skip(({ isMobile }) => !isMobile, "The bottom menu is the phone layout");

test.describe("owner", () => {
  test.use({ storageState: "e2e/.auth/admin.json" });
  test("five floating tabs match DANK styling and select the loaded workspace", async ({ page }) => {
    await page.goto("/admin");
    const nav = page.getByRole("navigation", { name: "Mobile admin sections" });
    const dashboard = nav.getByRole("link", { name: "Dashboard" });
    await expect(nav.getByRole("link")).toHaveCount(5);
    await expect(nav.getByRole("link", { name: "Reports" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Settings", exact: true })).toBeVisible();
    await expect(nav).toHaveCSS("background-color", "rgb(36, 36, 36)");
    await expect(nav).toHaveCSS("border-radius", "20px");
    await expect(dashboard).toHaveAttribute("aria-current", "page");
    await expect(dashboard).toHaveCSS("background-color", "rgb(255, 138, 5)");
    for (const [name, path] of [["Bookings", "/admin/bookings"], ["Reports", "/admin/reports"], ["Chat", "/admin/chat"], ["Dashboard", "/admin"]]) {
      const target = nav.getByRole("link", { name, exact: true });
      await target.click();
      await expect(page).toHaveURL(new RegExp(path + "$"));
      await expect(target).toHaveAttribute("aria-current", "page");
      await expect(target).toHaveCSS("background-color", "rgb(255, 138, 5)");
    }
    // Chat's badge is in the bar and closed while nothing is unread.
    await expect(nav.locator(".t-badge")).toHaveAttribute("data-open", "false");
  });

  test("Settings opens the existing profile and appearance workspace", async ({ page }) => {
    await page.goto("/admin");
    const nav = page.getByRole("navigation", { name: "Mobile admin sections" });
    await nav.getByRole("link", { name: "Settings", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/profile$/);
    await expect(page.getByRole("heading", { name: "Appearance", exact: true })).toBeVisible();
  });

  test("Chat's unread count pops in as a badge", async ({ page }) => {
    // Three customer messages waiting (the bar checks /api/admin/chat?summary=1).
    await page.route("**/api/admin/chat?summary=1", (route) => route.fulfill({ json: { items: [{ key: "chat:e2e", n: 3, text: "", href: "/admin/chat", urgent: true }] } }));
    await page.goto("/admin");
    const chat = page.getByRole("navigation", { name: "Mobile admin sections" }).getByRole("link", { name: /Chat/ });
    await expect(chat.locator(".t-badge")).toHaveAttribute("data-open", "true");
    await expect(chat.locator(".t-badge-dot")).toHaveText("3");
    await expect(chat).toContainText("3 unread");
  });
});

test("finance staff: Bookings shakes with a note and does not open", async ({ page, baseURL }) => {
  await signInStaff(page.context(), baseURL!, "finance");
  await page.goto("/admin/profile");
  await page.waitForLoadState("networkidle");
  // Tap only once the bar is interactive (before that, a tap is a plain link and the Worker refuses it).
  await expect.poll(() => page.locator('[data-tab="/admin/bookings"]').evaluate((el) => Object.keys(el).some((k) => k.startsWith("__react")))).toBe(true);
  const nav = page.getByRole("navigation", { name: "Mobile admin sections" });
  const bookings = nav.getByRole("link", { name: "Bookings" });
  await bookings.click({ force: true });
  await expect(nav.getByText("Your staff role can't open Bookings")).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/profile$/);
  await expect(nav.locator(".t-error-msg")).toHaveCSS("visibility", "visible");
  // The note fades away after the hold.
  await expect(nav.locator(".t-error-msg")).toHaveCSS("visibility", "hidden", { timeout: 6000 });
});
