import { expect, test, type Page } from "@playwright/test";
import { closeDevNotice } from "./dev-notice";

// Footer links: Daytrip-style open sections on both desktop and mobile (no <details>/<summary> accordion).
// The homepage uses components/home/footer.tsx; other pages (e.g. /refund-policy) use components/public-footer.tsx.
const cases: { path: string; titles: string[]; link: string; open: (page: Page) => Promise<void> }[] = [
  { path: "/", titles: ["Transfer", "Trips", "Destinations", "Business & B2B", "Help"], link: "Contact us", open: async (page) => { await page.goto("/"); await page.waitForLoadState("networkidle"); await closeDevNotice(page); } },
  { path: "/refund-policy", titles: ["Transfer", "Destinations", "Business & B2B", "Help"], link: "Contact support", open: async (page) => { await page.goto("/refund-policy"); } },
];
for (const { path, titles, link, open } of cases) test(`footer link groups on ${path}`, async ({ page }) => {
  await open(page);
  const footer = page.locator("footer").last();
  await expect(footer.locator("summary")).toHaveCount(0);
  for (const title of titles) {
    await expect(footer.getByRole("heading", { name: title, exact: true })).toBeVisible();
  }
  const contact = footer.getByRole("link", { name: link, exact: true });
  await expect(contact).toBeVisible();
  await expect(contact).toHaveAttribute("href", "/contact");
});
