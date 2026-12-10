import { expect, test } from "@playwright/test";
import { closeDevNotice } from "./dev-notice";

test("homepage search → Step 1 select ride + expandable itinerary → Step 2 passenger details with flight field & skip sheet → Step 3 checkout", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle"); // let React take over the form before clicking
  await closeDevNotice(page);
  await expect(page.getByRole("heading", { level: 1, name: "Private transfers with English-speaking drivers in Thailand." })).toBeVisible();
  const pickup = page.getByRole("textbox", { name: "Pickup location" });
  const dropoff = page.getByRole("textbox", { name: "Drop-off location" });
  await expect(pickup).toBeVisible();
  await expect(dropoff).toBeVisible();
  await expect(pickup).toHaveValue("");
  await expect(dropoff).toHaveValue("");

  await pickup.fill("Suvarnabhumi Airport (BKK)");
  await dropoff.fill("Hilton Pattaya");
  await page.getByRole("button", { name: /Departure/ }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Search" }).click();

  // Step 1 of 3: Select your ride (without Maps, live pricing is on request)
  await expect(page.getByRole("heading", { level: 1, name: "Select your ride" })).toBeVisible();
  await expect(page.getByText("Step 1 of 3")).toBeVisible();
  const cars = page.getByRole("listitem").getByRole("button", { name: /Total price/ });
  await expect(cars.first()).toBeVisible();
  expect(await cars.count()).toBeGreaterThan(1);
  await expect(page.getByText(/^(THB [\d,]+|On request)$/).first()).toBeVisible();

  // Expand itinerary drawer on Step 1
  const itineraryToggle = page.getByRole("button", { name: /Suvarnabhumi Airport/ }).first();
  await itineraryToggle.click();
  await expect(page.getByText("Itinerary")).toBeVisible();

  // Step 1 → Step 2: Passenger details (with Flight details visible for airport pickup)
  await page.getByRole("button", { name: /Next: Passenger details|Request a quote/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Passenger details" })).toBeVisible();
  await expect(page.getByText("Step 2 of 3")).toBeVisible();
  const flightInput = page.locator("#flight-number-input");
  await expect(flightInput).toBeVisible();
  await expect(page.getByRole("heading", { name: "Booking details" })).toBeVisible();

  await page.getByRole("textbox", { name: "First name" }).fill("Test");
  await page.getByRole("textbox", { name: "Last name" }).fill("Customer");
  await expect(page.locator('[data-booking-field="nameSignTag"]')).toHaveValue("Test Customer");
  await expect(page.locator('[data-booking-field="nameSignTag"]')).toBeDisabled();
  await page.getByRole("textbox", { name: /Mobile number/i }).fill("81 234 5678");
  await page.getByRole("textbox", { name: "Email address" }).fill("test@example.com");

  // Continuing without a flight number opens the "Skip flight tracking?" bottom sheet
  const nextBtn = page.getByRole("button", { name: /Next: Payment|Request a quote/ });
  await nextBtn.click();
  await expect(page.getByRole("heading", { name: "Skip flight tracking?" })).toBeVisible();
  const banner = page.locator('img[src="/skip-flight-tracking-airport.webp"]');
  await expect(banner).toBeVisible();
  await expect(page.getByText("38%")).toBeVisible();
  await expect(page.getByText("45 minutes")).toBeVisible();
  await expect(page.getByText("92%")).toBeVisible();

  // Clicking "Add flight details" closes sheet and focuses #flight-number-input
  await page.getByRole("button", { name: "Add flight details" }).click();
  await expect(page.getByRole("heading", { name: "Skip flight tracking?" })).toHaveCount(0);
  await expect(flightInput).toBeFocused();

  // Clicking Next again and choosing "Continue without tracking" advances to Step 3 of 3 (Checkout)
  await nextBtn.click();
  await expect(page.getByRole("heading", { name: "Skip flight tracking?" })).toBeVisible();
  await page.getByRole("button", { name: "Continue without tracking" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Checkout" })).toBeVisible();
  await expect(page.getByText("Step 3 of 3")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Checkout · Payso|Request your itinerary quote/ })).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "Payment method" })).toHaveCount(0);
});

test("airport pickup with flight number advances directly from Step 2 to Step 3 checkout without skip sheet", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await closeDevNotice(page);

  await page.getByRole("textbox", { name: "Pickup location" }).fill("Suvarnabhumi Airport (BKK)");
  await page.getByRole("textbox", { name: "Drop-off location" }).fill("Hilton Pattaya");
  await page.getByRole("button", { name: /Departure/ }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Search" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Select your ride" })).toBeVisible();
  await page.getByRole("button", { name: /Next: Passenger details|Request a quote/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Passenger details" })).toBeVisible();
  await expect(page.getByText("Step 2 of 3")).toBeVisible();

  const flightInput = page.locator("#flight-number-input");
  await flightInput.fill("tg 911");
  await expect(flightInput).toHaveValue("TG 911");
  await expect(page.getByText("Flight TG 911 added")).toBeVisible();

  await page.getByRole("textbox", { name: "First name" }).fill("Test");
  await page.getByRole("textbox", { name: "Last name" }).fill("Customer");
  await page.getByRole("textbox", { name: /Mobile number/i }).fill("81 234 5678");
  await page.getByRole("textbox", { name: "Email address" }).fill("test@example.com");

  await page.getByRole("button", { name: /Next: Payment|Request a quote/ }).click();
  await expect(page.getByRole("heading", { name: "Skip flight tracking?" })).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Checkout" })).toBeVisible();
  await expect(page.getByText("Step 3 of 3")).toBeVisible();
});

test("manage booking page loads", async ({ page }) => {
  const res = await page.goto("/booking/manage");
  expect(res?.status()).toBeLessThan(400);
  await expect(page.locator("main")).toBeVisible();
});

test("expanded Itinerary shows Distance and Approx. Driving time below the A → B route timeline", async ({ page }) => {
  await page.route("**/api/routes/compute", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        distanceMeters: 124000,
        durationSeconds: 5700,
        encodedPolyline: "oyprAcw|eR~ttCozX",
      }),
    }),
  );

  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await closeDevNotice(page);

  await page.getByRole("textbox", { name: "Pickup location" }).fill("Suvarnabhumi Airport (BKK)");
  await page.getByRole("textbox", { name: "Drop-off location" }).fill("Hilton Pattaya");
  await page.getByRole("button", { name: /Departure/ }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Search" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Select your ride" })).toBeVisible();
  await page.getByRole("button", { name: /Suvarnabhumi Airport/ }).first().click();

  const timeline = page.getByTestId("itinerary-route-timeline");
  const metrics = page.getByTestId("itinerary-route-metrics");
  await expect(timeline).toBeVisible();
  await expect(metrics).toBeVisible();

  await expect(timeline).not.toContainText("124.0 km");
  await expect(timeline).not.toContainText("~1 hr 35 min");
  await expect(metrics).toContainText("Distance: 124.0 km");
  await expect(metrics).toContainText("Approx. Driving time: ~1 hr 35 min");

  const timelineBox = await timeline.boundingBox();
  const metricsBox = await metrics.boundingBox();
  expect(timelineBox).not.toBeNull();
  expect(metricsBox).not.toBeNull();
  expect(metricsBox!.y).toBeGreaterThanOrEqual(timelineBox!.y + timelineBox!.height - 1);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
