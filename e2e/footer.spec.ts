import { expect, test, type Page } from "@playwright/test";
import { closeDevNotice } from "./dev-notice";

// Footer links: Daytrip-style single Company group + Need our help? (no <details>/<summary> accordion).
// The homepage uses components/home/footer.tsx; other pages (e.g. /refund-policy) use components/public-footer.tsx.
const cases: { path: string; titles: string[]; open: (page: Page) => Promise<void> }[] = [
  {
    path: "/",
    titles: ["Company", "Need our help?"],
    open: async (page) => {
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      await closeDevNotice(page);
    },
  },
  {
    path: "/refund-policy",
    titles: ["Company", "Need our help?"],
    open: async (page) => {
      await page.goto("/refund-policy");
    },
  },
];

for (const { path, titles, open } of cases) {
  test(`footer link groups on ${path}`, async ({ page }) => {
    await open(page);
    const footer = page.locator("footer").last();
    await expect(footer.locator("summary")).toHaveCount(0);
    for (const title of titles) {
      await expect(footer.getByRole("heading", { name: title, exact: true })).toBeVisible();
    }
    const contact = footer.getByRole("link", { name: "Contact", exact: true });
    await expect(contact).toBeVisible();
    await expect(contact).toHaveAttribute("href", "/contact");

    const sitemap = footer.getByRole("link", { name: "Sitemap", exact: true });
    await expect(sitemap).toBeVisible();
    await expect(sitemap).toHaveAttribute("href", "/sitemap");
  });
}
