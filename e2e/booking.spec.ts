import { expect, test } from "@playwright/test";
import { closeDevNotice } from "./dev-notice";

test("homepage search → Step 1 select ride + expandable itinerary → Step 2 passenger details with flight field & skip sheet → Step 3 checkout", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle"); // let React take over the form before clicking
  await closeDevNotice(page);
  await expect(page.getByRole("heading", { level: 1, name: "Private transfers with English-speaking drivers in Thailand." })).toBeVisible();
  const pickup = page.getByRole("combobox", { name: "Pickup location" });
  const dropoff = page.getByRole("combobox", { name: "Drop-off location" });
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

  // Step 1 itinerary check: desktop renders permanent Itinerary card in right aside + Back bar; phone uses top collapsible toggle
  const isDesktop = (page.viewportSize()?.width ?? 1280) >= 1024;
  if (isDesktop) {
    const desktopAside = page.getByRole("complementary", { name: "Itinerary and route map" });
    await expect(desktopAside.getByRole("heading", { level: 2, name: "Itinerary" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Back", exact: true })).toBeVisible();
  } else {
    const itineraryToggle = page.getByRole("button", { name: /Suvarnabhumi Airport/ }).first();
    await itineraryToggle.click();
    await expect(itineraryToggle).toContainText("Itinerary");
  }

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
  await expect(page.getByRole("heading", { name: /Payment method|Request your itinerary quote/ })).toBeVisible();
  const radioGroup = page.getByRole("radiogroup", { name: "Payment method" });
  if (await radioGroup.isVisible()) {
    const wise = radioGroup.getByRole("radio", { name: /^Wise\b/ });
    const revolut = radioGroup.getByRole("radio", { name: /^Revolut\b/ });
    const thaiBank = radioGroup.getByRole("radio", { name: /^Thai bank transfer \/ PromptPay\b/ });
    await expect(radioGroup.getByRole("radio")).toHaveCount(3);
    await expect(radioGroup.getByRole("radio", { name: /^Pay in cash\b/ })).toHaveCount(0);
    await expect(page.getByText("Pay in cash")).toHaveCount(0);
    await expect(wise).toHaveAttribute("aria-checked", "true");
    await expect(revolut).toBeVisible();
    await expect(thaiBank).toBeVisible();
    await revolut.click();
    await expect(revolut).toHaveAttribute("aria-checked", "true");
    await expect(page.getByText("Revolut (via WhatsApp)")).toBeVisible();
    await thaiBank.click();
    await expect(thaiBank).toHaveAttribute("aria-checked", "true");
    await expect(page.getByText("Thai bank / PromptPay")).toBeVisible();
  }
});

test("Step 3 checkout renders Wise, Revolut, and Thai bank/PromptPay radio choices (no Pay in cash) and updates Summary", async ({ page }) => {
  await page.route("**/api/hourly-quote", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        quoteId: "hq-e2e-checkout",
        area: { id: "bangkok", name: "Bangkok", color: "#FF8A05" },
        bookedHours: 4,
        prices: {
          economy_sedan: { total: 1800, basePrice: 1800, includedDistanceMeters: 80000, extraHourRate: 450, extraDistanceRate: 20 },
          comfort_sedan: { total: 2400, basePrice: 2400, includedDistanceMeters: 80000, extraHourRate: 600, extraDistanceRate: 25 },
          comfort_suv: { total: 2600, basePrice: 2600, includedDistanceMeters: 80000, extraHourRate: 650, extraDistanceRate: 25 },
          premium_minivan: { total: 3200, basePrice: 3200, includedDistanceMeters: 80000, extraHourRate: 800, extraDistanceRate: 30 },
          luxury_minivan: { total: 5600, basePrice: 5600, includedDistanceMeters: 80000, extraHourRate: 1400, extraDistanceRate: 45 },
        },
        expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
      }),
    }),
  );
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await closeDevNotice(page);

  // By the hour always prices locally via /api/hourly-quote even without Google Maps.
  await page.getByRole("tab", { name: /By the hour/i }).click();
  await page.getByRole("combobox", { name: /Pick-up|Pickup/i }).fill("Bangkok Marriott Marquis Queen's Park");
  await page.getByRole("button", { name: /Departure/ }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Search" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Select your ride" })).toBeVisible();
  await page.getByRole("button", { name: /Next: Passenger details/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Passenger details" })).toBeVisible();

  await page.getByRole("textbox", { name: "First name" }).fill("Test");
  await page.getByRole("textbox", { name: "Last name" }).fill("Customer");
  await page.getByRole("textbox", { name: /Mobile number/i }).fill("81 234 5678");
  await page.getByRole("textbox", { name: "Email address" }).fill("test@example.com");
  await page.getByRole("button", { name: /Next: Payment/ }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Checkout" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Payment method" })).toBeVisible();
  const radioGroup = page.getByRole("radiogroup", { name: "Payment method" });
  await expect(radioGroup).toBeVisible();

  const wise = radioGroup.getByRole("radio", { name: /^Wise\b/ });
  const revolut = radioGroup.getByRole("radio", { name: /^Revolut\b/ });
  const thaiBank = radioGroup.getByRole("radio", { name: /^Thai bank transfer \/ PromptPay\b/ });
  await expect(radioGroup.getByRole("radio")).toHaveCount(3);
  await expect(radioGroup.getByRole("radio", { name: /^Pay in cash\b/ })).toHaveCount(0);
  await expect(page.getByText("Pay in cash")).toHaveCount(0);
  await expect(wise).toHaveAttribute("aria-checked", "true");
  await expect(revolut).toBeVisible();
  await expect(thaiBank).toBeVisible();
  await expect(page.getByText("Wise (via WhatsApp)")).toBeVisible();

  await revolut.click();
  await expect(revolut).toHaveAttribute("aria-checked", "true");
  await expect(wise).toHaveAttribute("aria-checked", "false");
  await expect(page.getByText("Revolut (via WhatsApp)")).toBeVisible();

  await thaiBank.click();
  await expect(thaiBank).toHaveAttribute("aria-checked", "true");
  await expect(revolut).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("h3", { hasText: "Summary" }).locator("..")).toContainText("Thai bank / PromptPay");
});

test("airport pickup with flight number advances directly from Step 2 to Step 3 checkout without skip sheet", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await closeDevNotice(page);

  await page.getByRole("combobox", { name: "Pickup location" }).fill("Suvarnabhumi Airport (BKK)");
  await page.getByRole("combobox", { name: "Drop-off location" }).fill("Hilton Pattaya");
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

  await page.getByRole("combobox", { name: "Pickup location" }).fill("Suvarnabhumi Airport (BKK)");
  await page.getByRole("combobox", { name: "Drop-off location" }).fill("Hilton Pattaya");
  await page.getByRole("button", { name: /Departure/ }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Search" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Select your ride" })).toBeVisible();

  const isDesktop = (page.viewportSize()?.width ?? 1280) >= 1024;
  if (isDesktop) {
    await expect(page.getByRole("button", { name: /Suvarnabhumi Airport.*Hilton Pattaya/ })).toHaveCount(0);

    const aside = page.getByRole("complementary", { name: "Itinerary and route map" });
    const itineraryTimeline = aside.getByTestId("booking-itinerary-timeline");
    const itineraryCard = aside.locator("> div").first();
    const mapPanel = aside.locator('[aria-label^="Route map from"]');

    await expect(aside.getByRole("heading", { level: 2, name: "Itinerary" })).toBeVisible();
    await expect(itineraryTimeline).toBeVisible();
    await expect(mapPanel).toBeVisible();
    await expect(aside).toContainText("Suvarnabhumi Airport (BKK)");
    await expect(aside).toContainText("Hilton Pattaya");
    await expect(aside).toContainText("Transport");
    await expect(aside).toContainText("Price breakdown");
    await expect(page.getByRole("button", { name: "Back", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Next: Passenger details|Request a quote/ })).toBeVisible();

    const itineraryCardBox = await itineraryCard.boundingBox();
    const mapBox = await mapPanel.boundingBox();
    expect(itineraryCardBox).not.toBeNull();
    expect(mapBox).not.toBeNull();
    expect(mapBox!.y).toBeGreaterThanOrEqual(itineraryCardBox!.y + itineraryCardBox!.height - 1);
  } else {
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
  }

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("From and To circular clear buttons clear each field without opening the mobile sheet and hide when empty", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await closeDevNotice(page);

  const pickup = page.getByRole("combobox", { name: "Pickup location" });
  const dropoff = page.getByRole("combobox", { name: "Drop-off location" });
  const clearPickup = page.getByRole("button", { name: "Clear pick-up location" });
  const clearDropoff = page.getByRole("button", { name: "Clear drop-off location" });

  // Hidden when fields are empty
  await expect(pickup).toHaveValue("");
  await expect(dropoff).toHaveValue("");
  await expect(clearPickup).toHaveCount(0);
  await expect(clearDropoff).toHaveCount(0);

  // Populating both fields reveals both clear buttons without horizontal overflow
  await pickup.fill("Suvarnabhumi Airport (BKK)");
  await dropoff.fill("Hilton Pattaya");
  await expect(clearPickup).toBeVisible();
  await expect(clearDropoff).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  // Clearing From empties only From, does not open the mobile sheet, and hides the From clear button
  await clearPickup.click();
  await expect(pickup).toHaveValue("");
  await expect(dropoff).toHaveValue("Hilton Pattaya");
  await expect(clearPickup).toHaveCount(0);
  await expect(clearDropoff).toBeVisible();
  await expect(page.getByRole("heading", { name: /Where from\?|Where to\?/ })).toHaveCount(0);

  // Clearing To empties To, does not open the mobile sheet, and hides the To clear button
  await clearDropoff.click();
  await expect(dropoff).toHaveValue("");
  await expect(clearDropoff).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /Where from\?|Where to\?/ })).toHaveCount(0);

  // On phone viewports, tapping the From input still opens the mobile sheet and its Clear search button works
  const vp = page.viewportSize();
  if (vp && vp.width < 1024) {
    await pickup.click();
    await expect(page.getByRole("heading", { name: "Where from?" })).toBeVisible();
    const sheetInput = page.getByRole("textbox", { name: "Search pick-up location" });
    await sheetInput.fill("Bangkok");
    const clearSearch = page.getByRole("button", { name: "Clear search" });
    await expect(clearSearch).toBeVisible();
    await clearSearch.click();
    await expect(sheetInput).toHaveValue("");
    await page.getByRole("button", { name: "Close location search" }).click();
  }
});
