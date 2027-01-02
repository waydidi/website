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

test("transferRouteGallery returns >= 4 deterministic unique existing public webp photos for every route and uses curated city attractions when available", () => {
  for (const route of transferRoutes.TRANSFER_ROUTES) {
    const gallery = transferRoutes.transferRouteGallery(route);
    assert.ok(gallery.length >= 4, `Expected >= 4 gallery photos for ${route.slug}, got ${gallery.length}`);
    assert.deepEqual(gallery, transferRoutes.transferRouteGallery(route));
    const uniqueSrcs = new Set(gallery.map((item) => item.src));
    assert.equal(uniqueSrcs.size, gallery.length, `Expected unique gallery photos for ${route.slug}`);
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
  const bkkToHuaHin = transferRoutes.TRANSFER_ROUTES.find(
    (r) => r.slug === "bangkok-to-hua-hin",
  );
  const phuketToKrabi = transferRoutes.TRANSFER_ROUTES.find(
    (r) => r.slug === "phuket-airport-to-krabi",
  );
  const krabiAirportToAoNang = transferRoutes.TRANSFER_ROUTES.find(
    (r) => r.slug === "krabi-airport-to-ao-nang",
  );
  assert.ok(bkkToPattaya && bkkAirportToCity && bkkToHuaHin && phuketToKrabi && krabiAirportToAoNang);

  const pattayaGallery = transferRoutes.transferRouteGallery(bkkToPattaya);
  assert.equal(pattayaGallery.length, 10);
  assert.deepEqual(
    pattayaGallery.slice(0, 4).map((p) => p.src),
    [
      "/destinations/attractions/pattaya/sanctuary-of-truth.webp",
      "/destinations/attractions/bangkok/wat-arun.webp",
      "/destinations/attractions/pattaya/pattaya-beach.webp",
      "/destinations/attractions/bangkok/grand-palace.webp",
    ],
  );
  assert.equal(pattayaGallery[0].alt, "The Sanctuary of Truth, Pattaya");
  assert.equal(
    pattayaGallery.filter((p) => p.src.startsWith("/destinations/attractions/pattaya/")).length,
    5,
  );
  assert.equal(
    pattayaGallery.filter((p) => p.src.startsWith("/destinations/attractions/bangkok/")).length,
    5,
  );

  const sameDestGallery = transferRoutes.transferRouteGallery(bkkAirportToCity);
  assert.equal(sameDestGallery.length, 5);
  assert.equal(
    sameDestGallery.every((p) => p.src.startsWith("/destinations/attractions/bangkok/")),
    true,
  );
  assert.equal(sameDestGallery[0].src, "/destinations/attractions/bangkok/wat-arun.webp");

  const oneCuratedGallery = transferRoutes.transferRouteGallery(bkkToHuaHin);
  assert.equal(oneCuratedGallery.length, 6);
  assert.equal(oneCuratedGallery[0].src, "/destinations/hua-hin.webp");
  assert.equal(oneCuratedGallery[1].src, "/destinations/attractions/bangkok/wat-arun.webp");

  const phuketKrabiGallery = transferRoutes.transferRouteGallery(phuketToKrabi);
  assert.equal(phuketKrabiGallery.length, 4);
  assert.equal(phuketKrabiGallery[0].src, "/destinations/krabi.webp");
  assert.equal(phuketKrabiGallery[1].src, "/destinations/phuket.webp");

  const kbvAoNangGallery = transferRoutes.transferRouteGallery(krabiAirportToAoNang);
  assert.equal(kbvAoNangGallery.length, 4);
  assert.equal(kbvAoNangGallery[0].src, "/destinations/krabi.webp");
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

test("RouteDestinationPhoto renders full destination default with zero city pills, 300ms 50/50 split on hover/focus/220ms touch-hold, and whole photo inside Link", async () => {
  const cardMod = await vite.ssrLoadModule("/components/home/route-destination-photo-card.tsx");
  assert.equal(cardMod.HOLD_DELAY_MS, 220);
  assert.equal(cardMod.SCROLL_SLOP_PX, 10);
  assert.equal(cardMod.exceededHoldScrollSlop({ x: 100, y: 100 }, { x: 104, y: 106 }), false);
  assert.equal(cardMod.exceededHoldScrollSlop({ x: 100, y: 100 }, { x: 100, y: 112 }), true);

  const cardSrc = readFileSync(path.join(root, "components/home/route-destination-photo-card.tsx"), "utf8");
  assert.match(cardSrc, /data-split-state=\{isSplit \? "split" : "destination"\}/);
  assert.match(cardSrc, /duration-300/);
  assert.match(cardSrc, /transition-\[width\]/);
  assert.match(cardSrc, /w-\[100cqw\]/);
  assert.match(cardSrc, /HOLD_DELAY_MS = 220/);
  assert.match(cardSrc, /onContextMenu/);
  assert.match(cardSrc, /:focus-visible/);
  assert.match(cardSrc, /<Link[\s\S]*href=\{href\}[\s\S]*<RouteDestinationPhoto/);
  assert.doesNotMatch(cardSrc, /bg-black\/55/);

  const popularSrc = readFileSync(path.join(root, "components/home/popular-transfer-routes.tsx"), "utf8");
  assert.match(popularSrc, /RouteDestinationPhotoCard/);
  assert.doesNotMatch(popularSrc, /SplitRoutePhoto/);
  assert.match(popularSrc, /href=\{route\.href\}/);
});

test("transfer detail page uses resolveTransferRoutePage, fail-closed SEO/pricing, white orange CTAs, real road map card, and zero Daytrip copy", async () => {
  const pageSrc = readFileSync(path.join(root, "app/transfers/[slug]/page.tsx"), "utf8");
  const bookingCardSrc = readFileSync(path.join(root, "components/transfers/transfer-booking-card.tsx"), "utf8");
  const mapCardSrc = readFileSync(path.join(root, "components/transfers/transfer-route-map-card.tsx"), "utf8");
  const vehiclesSrc = readFileSync(path.join(root, "components/transfers/transfer-vehicles-section.tsx"), "utf8");
  const stickySrc = readFileSync(path.join(root, "components/transfers/transfer-sticky-bar.tsx"), "utf8");
  const gallerySrc = readFileSync(path.join(root, "components/transfers/transfer-photo-gallery.tsx"), "utf8");
  const moreRoutesSrc = readFileSync(path.join(root, "components/transfers/transfer-more-routes.tsx"), "utf8");

  assert.match(pageSrc, /resolveTransferRoutePage\(slug\)/);
  assert.doesNotMatch(pageSrc, /publishedTransferRoute\(/);
  assert.doesNotMatch(pageSrc, /<BookingFlow/);
  assert.match(pageSrc, /robots:\s*\{\s*index:\s*indexable,\s*follow:\s*true\s*\}/);
  assert.match(pageSrc, /transferRouteSchema\(\{[\s\S]*\bpricesMinor\b[\s\S]*\}\)/);
  const seoMod = await vite.ssrLoadModule("/components/seo.tsx");
  const noPriceSchema = seoMod.transferRouteSchema({
    slug: "bangkok-to-pattaya",
    fromName: "Bangkok",
    toName: "Pattaya",
    distanceKm: 150,
    durationText: "2h",
    pricesMinor: null,
  });
  assert.equal("offers" in noPriceSchema, false);
  const emptyPriceSchema = seoMod.transferRouteSchema({
    slug: "bangkok-to-pattaya",
    fromName: "Bangkok",
    toName: "Pattaya",
    distanceKm: 150,
    durationText: "2h",
    pricesMinor: {},
  });
  assert.equal("offers" in emptyPriceSchema, false);
  assert.match(pageSrc, /relatedTransferRoutes\(route\)/);
  assert.match(pageSrc, /transferRouteGallery\(route\)/);
  assert.match(pageSrc, /transferPagesEnabled\(\)/);
  assert.match(pageSrc, /const hubs = indexable\s*\?/);
  assert.match(pageSrc, /routesIndexLive \? "\/transfers" : "\/#popular-transfer-routes-heading"/);
  assert.match(pageSrc, /\{routesIndexLive && \(\s*<Link\s+href="\/transfers"/);

  assert.match(bookingCardSrc, /bg-brand[^"]*text-white[^"]*hover:bg-brand-hover|bg-brand[^"]*text-white/);
  assert.match(bookingCardSrc, /\/api\/ride-search/);
  assert.match(stickySrc, /bg-brand[^"]*text-white/);
  assert.match(mapCardSrc, /\/api\/routes\/compute/);
  assert.match(mapCardSrc, /IntersectionObserver/);
  assert.match(mapCardSrc, /RouteMapPanel/);
  assert.match(mapCardSrc, /Total distance/);
  assert.match(mapCardSrc, /Estimated time/);
  assert.match(vehiclesSrc, /Check live price/);

  const combined = [pageSrc, bookingCardSrc, mapCardSrc, vehiclesSrc, stickySrc, gallerySrc, moreRoutesSrc].join("\n");
  assert.doesNotMatch(
    combined,
    /Daytrip|2\+ million|130 countries|5,314|4,645|US\$8 per person|15 min before pickup|Child seats included free|Pet-friendly/i,
  );
});

test("TopDayTripsSection reuses RouteDestinationPhotoCard without SplitRoutePhoto, keeps guide links outside main card Link, and unused cancel-calendar-3d icon is removed", () => {
  const dayTripsSrc = readFileSync(path.join(root, "components/city/top-day-trips-section.tsx"), "utf8");
  assert.match(dayTripsSrc, /import \{ RouteDestinationPhotoCard \} from "@\/components\/home\/route-destination-photo-card";/);
  assert.doesNotMatch(dayTripsSrc, /SplitRoutePhoto/);
  assert.match(
    dayTripsSrc,
    /<RouteDestinationPhotoCard[\s\S]*href=\{trip\.href\}[\s\S]*originPhoto=\{trip\.originPhoto\}[\s\S]*destinationPhoto=\{trip\.destinationPhoto\}[\s\S]*destinationName=\{trip\.destinationName\}[\s\S]*<\/RouteDestinationPhotoCard>\s*<div[^>]*>[\s\S]*href=\{`\/destinations\/\$\{trip\.originSlug\}`\}[\s\S]*href=\{`\/destinations\/\$\{trip\.destinationSlug\}`\}/,
  );
  assert.equal(existsSync(path.join(root, "components/icons/cancel-calendar-3d.tsx")), false);
});
