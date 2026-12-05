import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  appType: "custom",
  configFile: false,
  root,
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
});
after(async () => vite.close());

const showcase = await vite.ssrLoadModule("/lib/popular-showcase.ts");

test("nextSplitExpandState toggles smoothly between 50/50 split, origin, and destination", () => {
  assert.equal(showcase.nextSplitExpandState("split", "origin"), "origin");
  assert.equal(showcase.nextSplitExpandState("origin", "origin"), "split");
  assert.equal(showcase.nextSplitExpandState("origin", "destination"), "destination");
  assert.equal(showcase.nextSplitExpandState("split", "destination"), "destination");
  assert.equal(showcase.nextSplitExpandState("destination", "destination"), "split");
  assert.equal(showcase.nextSplitExpandState("destination", "origin"), "origin");
});

test("popular transfer routes have distinct local origin and destination photos and no hardcoded prices", () => {
  const routes = showcase.buildPopularTransferItems();
  assert.ok(routes.length >= 8);
  for (const route of routes) {
    assert.notEqual(route.originSlug, route.destinationSlug);
    assert.equal(route.priceMinor, undefined);
    assert.equal(
      existsSync(path.join(root, "public", route.originPhoto.replace(/^\//, ""))),
      true,
      `Missing origin photo ${route.originPhoto}`,
    );
    assert.equal(
      existsSync(path.join(root, "public", route.destinationPhoto.replace(/^\//, ""))),
      true,
      `Missing destination photo ${route.destinationPhoto}`,
    );
  }
  for (const region of showcase.SHOWCASE_REGIONS) {
    assert.ok(showcase.filterTransfersByRegion(routes, region).length > 0, `Empty region ${region}`);
  }
});

test("sightseeing day trips cover every city page with valid split photos and live-only prices", () => {
  const trips = showcase.buildSightseeingDayTrips();
  assert.ok(trips.length >= 8);
  for (const trip of trips) {
    assert.notEqual(trip.originSlug, trip.destinationSlug);
    assert.equal(trip.priceThb, undefined);
    assert.equal(
      existsSync(path.join(root, "public", trip.originPhoto.replace(/^\//, ""))),
      true,
      `Missing origin photo ${trip.originPhoto}`,
    );
    assert.equal(
      existsSync(path.join(root, "public", trip.destinationPhoto.replace(/^\//, ""))),
      true,
      `Missing destination photo ${trip.destinationPhoto}`,
    );
  }
  for (const citySlug of Object.keys(showcase.DESTINATION_REGION_BY_SLUG)) {
    const cityTrips = showcase.dayTripsForCity(trips, citySlug);
    assert.ok(cityTrips.length >= 4, `Expected day trips for ${citySlug}`);
    assert.ok(
      cityTrips[0].originSlug === citySlug || cityTrips[0].destinationSlug === citySlug,
      `Expected first day trip on ${citySlug} page to feature ${citySlug}`,
    );
  }
  for (const region of showcase.SHOWCASE_REGIONS) {
    assert.ok(showcase.filterDayTripsByRegion(trips, region).length > 0, `Empty day-trip region ${region}`);
  }
});

test("every registered destination photo slug resolves to a local webp asset and display name", () => {
  assert.equal(showcase.DESTINATION_PHOTO_SLUGS.size, 19);
  for (const slug of showcase.DESTINATION_PHOTO_SLUGS) {
    const photo = showcase.destinationPhotoFor(slug);
    assert.equal(photo, `/destinations/${slug}.webp`);
    assert.equal(
      existsSync(path.join(root, "public", photo.replace(/^\//, ""))),
      true,
      `Missing destination photo ${photo}`,
    );
    assert.ok(
      typeof showcase.DESTINATION_NAME_BY_SLUG[slug] === "string" &&
        showcase.DESTINATION_NAME_BY_SLUG[slug].length > 0,
      `Missing display name for ${slug}`,
    );
  }
});

test("SplitRoutePhoto enforces 0.3s (duration-300) smooth left-to-right and right-to-left hover + click transitions", () => {
  const source = readFileSync(path.join(root, "components/split-route-photo.tsx"), "utf8");
  assert.equal(/duration-300/.test(source), true);
  assert.equal(/transition-\[width\]/.test(source), true);
  assert.equal(/w-\[100cqw\]/.test(source), true);
  assert.equal(/onPointerEnter/.test(source), true);
  assert.equal(/onPointerMove/.test(source), true);
  assert.equal(/onPointerLeave/.test(source), true);
});
