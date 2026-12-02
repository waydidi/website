import { expect, test } from "@playwright/test";

// Single-Owner security hardening: "Stay signed in for 30 days" is unchecked by default
// (sessions expire after 8 hours / 30 minutes idle) and can be explicitly ticked when desired.
test.use({ storageState: { cookies: [], origins: [] } });

test("the admin sign-in page has Stay signed in unchecked by default and it can be opted in", async ({ page }) => {
  await page.goto("/admin");
  const box = page.getByLabel("Stay signed in for 30 days");
  await expect(box).not.toBeChecked();
  await expect(async () => { await box.check(); await expect(box).toBeChecked({ timeout: 1000 }); }).toPass({ timeout: 15_000 });
});
