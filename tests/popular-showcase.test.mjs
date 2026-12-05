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
const transferRoutes = await vite.ssrLoadModule("/lib/transfer-routes.ts");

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

test("relatedTransferRoutes returns deterministic static routes excluding self", () => {
  for (const route of transferRoutes.TRANSFER_ROUTES) {
    const first = transferRoutes.relatedTransferRoutes(route);
    const second = transferRoutes.relatedTransferRoutes(route);
    assert.deepEqual(
      first.fromOrigin.map((r) => r.slug),
      second.fromOrigin.map((r) => r.slug),
    );
    assert.deepEqual(
      first.toDestination.map((r) => r.slug),
      second.toDestination.map((r) => r.slug),
    );
    assert.ok(first.fromOrigin.length <= 12);
    assert.ok(first.toDestination.length <= 12);
    assert.ok(
      first.fromOrigin.length + first.toDestination.length > 0,
      `Expected at least one related route for ${route.slug}`,
    );
    assert.equal(
      first.fromOrigin.some((r) => r.slug === route.slug),
      false,
      `fromOrigin must exclude self (${route.slug})`,
    );
    assert.equal(
      first.toDestination.some((r) => r.slug === route.slug),
      false,
      `toDestination must exclude self (${route.slug})`,
    );
    assert.equal(
      new Set(first.fromOrigin.map((r) => r.slug)).size,
      first.fromOrigin.length,
    );
    assert.equal(
      new Set(first.toDestination.map((r) => r.slug)).size,
      first.toDestination.length,
    );
    for (const r of first.fromOrigin) {
      assert.equal(r.from.destination, route.from.destination);
    }
    for (const r of first.toDestination) {
      assert.equal(r.to.destination, route.to.destination);
    }
  }

  const bkkToPattaya = transferRoutes.TRANSFER_ROUTES.find(
    (r) => r.slug === "bangkok-to-pattaya",
  );
  assert.ok(bkkToPattaya);
  const related = transferRoutes.relatedTransferRoutes(bkkToPattaya);
  assert.ok(related.fromOrigin.length > 0);
  assert.ok(related.toDestination.length > 0);
});

test("transferRouteGallery returns 4 unique existing public webp photos for every route", () => {
  for (const route of transferRoutes.TRANSFER_ROUTES) {
    const gallery = transferRoutes.transferRouteGallery(route);
    assert.equal(gallery.length, 4, `Expected 4 gallery photos for ${route.slug}`);
    assert.deepEqual(gallery, transferRoutes.transferRouteGallery(route));
    const uniqueSrcs = new Set(gallery.map((item) => item.src));
    assert.equal(uniqueSrcs.size, 4, `Expected 4 unique gallery photos for ${route.slug}`);
    for (const item of gallery) {
      assert.equal(item.src.startsWith("/"), true, `Invalid src ${item.src}`);
      assert.equal(item.src.endsWith(".webp"), true, `Non-webp src ${item.src}`);
      assert.equal(item.alt.trim().length > 0, true, `Empty alt for ${route.slug}`);
      assert.equal(
        existsSync(path.join(root, "public", item.src.replace(/^\//, ""))),
        true,
        `Missing gallery asset ${item.src} for ${route.slug}`,
      );
    }
  }

  const bkkToPattaya = transferRoutes.TRANSFER_ROUTES.find(
    (r) => r.slug === "bangkok-to-pattaya",
  );
  const bkkAirportToCity = transferRoutes.TRANSFER_ROUTES.find(
    (r) => r.slug === "bkk-airport-to-bangkok",
  );
  assert.ok(bkkToPattaya && bkkAirportToCity);
  const pattayaGallery = transferRoutes.transferRouteGallery(bkkToPattaya);
  assert.equal(pattayaGallery[0].src, "/destinations/pattaya.webp");
  assert.equal(pattayaGallery[1].src, "/destinations/bangkok.webp");

  const sameDestGallery = transferRoutes.transferRouteGallery(bkkAirportToCity);
  assert.equal(sameDestGallery[0].src, "/destinations/bangkok.webp");
  assert.equal(new Set(sameDestGallery.map((p) => p.src)).size, 4);
});

test("homepage wires popular transfer cards to /transfers/[slug] with D1-only prices", () => {
  const routes = showcase.buildPopularTransferItems({ routePagesEnabled: true });
  assert.equal(routes.length, 16);
  for (const route of routes) {
    assert.equal(route.href, `/transfers/${route.slug}`);
    assert.equal(route.priceMinor, undefined);
  }
  const homeSrc = readFileSync(path.join(root, "components/home/home-content.tsx"), "utf8");
  assert.match(homeSrc, /routePagesEnabled:\s*true/);
  assert.match(homeSrc, /publishedTransferRoutes\(\)\.catch\(\(\) => \[\]\)/);
});
