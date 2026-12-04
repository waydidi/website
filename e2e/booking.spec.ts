import { expect, test } from "@playwright/test";
import { closeDevNotice } from "./dev-notice";

test("homepage search → Step 1 select ride + expandable itinerary → Step 2 flight details + skip sheet → Step 3 passenger details → Step 4 checkout", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle"); // let React take over the form before clicking
  await closeDevNotice(page);
  await expect(page.getByRole("heading", { level: 1, name: "Your Thailand Journey Starts Here. Private transfers with English-speaking drivers." })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Pickup location" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Drop-off location" })).toBeVisible();

  await page.getByRole("button", { name: "Search" }).click();

  // Step 1: Select your ride (airport origin → 4-step flow)
  await expect(page.getByRole("heading", { level: 1, name: "Select your ride" })).toBeVisible();
  await expect(page.getByText("Step 1 of 4")).toBeVisible();
  const cars = page.getByRole("listitem").getByRole("button", { name: /Total price/ });
  await expect(cars.first()).toBeVisible();
  expect(await cars.count()).toBeGreaterThan(1);
  await expect(page.getByText(/^THB [\d,]+$/).first()).toBeVisible();

  // Expand itinerary drawer on Step 1
  const itineraryToggle = page.getByRole("button", { name: /Suvarnabhumi Airport/ }).first();
  await itineraryToggle.click();
  await expect(page.getByText("Itinerary")).toBeVisible();

  // Step 1 → Step 2: Add flight details (shown because origin is an airport)
  await page.getByRole("button", { name: /Next: Add flight details/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Add flight details" })).toBeVisible();
  await expect(page.getByText("Step 2 of 4")).toBeVisible();

  // Clicking Next with no flight triggers the "Skip flight tracking?" bottom sheet with stats table
  await page.getByRole("button", { name: "Next: Passenger details" }).click();
  await expect(page.getByRole("heading", { name: "Skip flight tracking?" })).toBeVisible();
  await expect(page.getByText("38%")).toBeVisible();
  await expect(page.getByText("45 minutes")).toBeVisible();
  await expect(page.getByText("92%")).toBeVisible();
  await page.getByRole("button", { name: "Continue without tracking" }).click();

  // Step 3: Passenger details
  await expect(page.getByRole("heading", { level: 1, name: "Passenger details" })).toBeVisible();
  await expect(page.getByText("Step 3 of 4")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Lead passenger" })).toBeVisible();
  await page.getByRole("textbox", { name: "First name" }).fill("Test");
  await page.getByRole("textbox", { name: "Last name" }).fill("Customer");
  await page.getByRole("textbox", { name: /Mobile number/i }).fill("81 234 5678");
  await page.getByRole("textbox", { name: "Email address" }).fill("test@example.com");

  // Step 3 → Step 4: Checkout (Payso only, not client-selectable)
  await page.getByRole("button", { name: "Next: Payment" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Checkout" })).toBeVisible();
  await expect(page.getByText("Step 4 of 4")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Checkout · Payso" })).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "Payment method" })).toHaveCount(0);
});

test("manage booking page loads", async ({ page }) => {
  const res = await page.goto("/booking/manage");
  expect(res?.status()).toBeLessThan(400);
  await expect(page.locator("main")).toBeVisible();
});
