import { readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "@playwright/test";

test.use({ storageState: "e2e/.auth/admin.json" });
const ids = ["DANK01", "DANK02"];
const databases = () => readdirSync(".wrangler/state/v3/d1/miniflare-D1DatabaseObject").filter((file) => file.endsWith(".sqlite") && file !== "metadata.sqlite")
  .map((file) => `.wrangler/state/v3/d1/miniflare-D1DatabaseObject/${file}`).filter((path) => {
    const db = new DatabaseSync(path, { readOnly: true });
    try { return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='bookings'").get(); } finally { db.close(); }
  });
test.beforeAll(() => {
  for (const path of databases()) {
    const db = new DatabaseSync(path);
    try {
      ids.forEach((id, index) => db.prepare(`INSERT OR REPLACE INTO bookings(reference,customer_name,customer_email,customer_phone,pickup,dropoff,pickup_date,pickup_time,passengers,luggage,vehicle,payment_method,payment_status,total,status,created_at,access_token_hash,updated_at)
        VALUES(?,?,'layout@example.invalid','0800000000','Airport','Hotel',?,'09:00',2,1,'economy_sedan',?,?,1800,'confirmed',?,?,?)`).run(id, `Layout Customer ${index + 1}`, `2099-07-0${index + 1}`, index ? "cash" : "card", index ? "cash_due" : "paid", new Date().toISOString(), `synthetic-${id}`, new Date().toISOString()));
    } finally { db.close(); }
  }
});
test.afterAll(() => {
  for (const path of databases()) {
    const db = new DatabaseSync(path);
    try { for (const id of ids) db.prepare("DELETE FROM bookings WHERE reference=?").run(id); } finally { db.close(); }
  }
});

test("DANK list layout has a Create dropdown and working search, filters and dates", async ({ page }, testInfo) => {
  await page.goto("/admin/bookings");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "Bookings", exact: true })).toBeVisible();
  await expect(page.getByText("Latest 100 bookings", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reconcile payments", exact: true })).toHaveCount(0);
  await expect(page.getByRole("tablist", { name: "Service", exact: true })).toHaveCount(0);
  await expect(page.getByText(/^\d+ (confirmed|pending|email issues|refund approvals)$/)).toHaveCount(0);
  const table = page.getByRole("table");
  await expect(table.getByText("DANK01", { exact: true })).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Search bookings" }).fill("DANK02");
  await expect(table.getByText("DANK02", { exact: true })).toHaveCount(1);
  await expect(table.getByText("DANK01", { exact: true })).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Search bookings" }).fill("");
  await page.getByRole("button", { name: "Pickup date range", exact: true }).click();
  await page.getByLabel("From date", { exact: true }).fill("2099-07-01");
  await page.getByLabel("To date", { exact: true }).fill("2099-07-01");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(table.getByText("DANK01", { exact: true })).toHaveCount(1);
  await expect(table.getByText("DANK02", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Pickup date range", exact: true }).click();
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  const filters = page.getByRole("dialog", { name: "Filter bookings" });
  await filters.getByRole("button", { name: "Collect cash", exact: true }).click();
  await filters.getByRole("button", { name: "Done", exact: true }).click();
  await expect(table.getByText("DANK02", { exact: true })).toHaveCount(1);
  await expect(table.getByText("DANK01", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Filter, 1 active" }).click();
  await filters.getByRole("button", { name: "Clear all" }).click();
  await filters.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: /^Form/ })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Booking", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("bookings-list.png"), fullPage: true });
});

test("Create choices open the existing form-link and booking flows", async ({ page }) => {
  await page.route("**/api/admin/forms", (route) => route.fulfill({ json: route.request().method() === "POST" ? { token: "synthetic-layout-form" } : { forms: [] } }));
  await page.goto("/admin/bookings");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("menuitem", { name: /^Form/ }).click();
  const form = page.getByRole("dialog", { name: "Create form", exact: true });
  await expect(form).toBeVisible();
  await form.getByRole("button", { name: "Transfer", exact: true }).click();
  await expect(form.getByRole("link", { name: /synthetic-layout-form/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("menuitem", { name: "Booking", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Create booking", exact: true });
  await expect(picker).toBeVisible();
  await picker.getByRole("button", { name: "By the hour", exact: true }).click();
  const booking = page.getByRole("dialog", { name: "New booking · By the hour", exact: true });
  await expect(booking).toBeVisible();
  await expect(booking.getByLabel("First name", { exact: true })).toBeVisible();
});
