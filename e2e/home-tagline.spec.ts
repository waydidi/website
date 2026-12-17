import { expect, test } from "@playwright/test";

test("the home page removes the Travel Effortlessly section and keeps the six service cards absent", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("section[aria-labelledby=home-tagline]")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Travel Effortlessly." })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Our services" })).toHaveCount(0);
  await expect(page.getByText("Ride between any two Thai cities, door to door, at a fixed price.")).toHaveCount(0);
});
