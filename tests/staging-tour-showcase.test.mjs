import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  configFile: false,
  appType: "custom",
  root,
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
});
after(() => vite.close());

const { isStagingOnlyBuild } = await vite.ssrLoadModule("/lib/staging-only.ts");
const {
  STAGING_TOUR_GROUPS,
  getAllStagingTours,
  getStagingTourBySlug,
} = await vite.ssrLoadModule("/lib/staging-novatrip-tours.ts");
const {
  buildAllTripsCatalog,
  CURATED_PACKAGES_CATEGORY_ID,
} = await vite.ssrLoadModule("/lib/all-trips.ts");

function assertValidThailandCoords(lat, lng, label) {
  assert.equal(typeof lat, "number", `${label}: lat must be a number`);
  assert.equal(typeof lng, "number", `${label}: lng must be a number`);
  assert.ok(lat >= 5.5 && lat <= 20.6, `${label}: lat ${lat} outside Thailand bounds`);
  assert.ok(lng >= 97.0 && lng <= 106.0, `${label}: lng ${lng} outside Thailand bounds`);
}

function assertLocalDestinationImage(src, label) {
  assert.match(src, /^\/destinations\/[a-z0-9-]+\.webp$/, `${label}: invalid local image ${src}`);
  assert.equal(
    existsSync(path.join(root, "public", src)),
    true,
    `${label}: missing image on disk: ${src}`,
  );
}

test("isStagingOnlyBuild fails closed for unset or non-'1' values and enables only for '1'", () => {
  assert.equal(isStagingOnlyBuild(undefined), false);
  assert.equal(isStagingOnlyBuild("0"), false);
  assert.equal(isStagingOnlyBuild("staging"), false);
  assert.equal(isStagingOnlyBuild(""), false);
  assert.equal(isStagingOnlyBuild("1"), true);
});

test("STAGING_TOUR_GROUPS has 3 groups x 4 tours with /tours/[slug] routes, verified local images, and full Thailand itinerary data", () => {
  assert.equal(STAGING_TOUR_GROUPS.length, 3);
  assert.equal(getAllStagingTours().length, 12);
  assert.equal(getStagingTourBySlug("non-existent-tour"), undefined);

  const seenGroupIds = new Set();
  const seenTourIds = new Set();
  let totalTours = 0;

  for (const group of STAGING_TOUR_GROUPS) {
    assert.ok(!seenGroupIds.has(group.id), `Duplicate group id: ${group.id}`);
    seenGroupIds.add(group.id);

    assertLocalDestinationImage(group.bannerImage, `Banner ${group.id}`);
    assert.equal(group.href, `/trips?category=${group.id}`);
    assert.equal(group.tours.length, 4, `Group ${group.id} must have 4 tours`);

    for (const tour of group.tours) {
      totalTours += 1;
      assert.ok(!seenTourIds.has(tour.id), `Duplicate tour id: ${tour.id}`);
      seenTourIds.add(tour.id);

      assertLocalDestinationImage(tour.image, `Tour ${tour.id}`);
      assert.equal(tour.href, `/tours/${tour.id}`, `Tour ${tour.id} href must point to /tours/${tour.id}`);
      assert.equal(getStagingTourBySlug(tour.id)?.id, tour.id);

      assert.ok(tour.title.trim().length > 0);
      assert.ok(tour.location.trim().length > 0);
      assert.ok(tour.departingFrom.trim().length > 0);
      assert.equal(tour.duration, "1 day");
      assert.match(tour.startTime, /^\d{2}:\d{2}$/);
      assert.match(tour.returnTime, /^\d{2}:\d{2}$/);
      assert.ok(Number.isInteger(tour.durationHours) && tour.durationHours > 0);
      assert.match(tour.priceThb, /^\d{1,3}(,\d{3})*$/);
      assert.equal(tour.priceAmount.toLocaleString("en-US"), tour.priceThb);
      assert.ok(tour.priceUnit === "per person" || tour.priceUnit === "per boat");
      if (tour.id === "neptune-private-luxury-longtail-krabi") {
        assert.equal(tour.priceUnit, "per boat");
      }

      assertValidThailandCoords(tour.pickupCoords.lat, tour.pickupCoords.lng, `${tour.id} pickupCoords`);

      assert.ok(tour.gallery.length >= 2 && tour.gallery.length <= 4, `${tour.id} gallery length`);
      const galleryUrls = new Set();
      for (const photo of tour.gallery) {
        assertLocalDestinationImage(photo.url, `${tour.id} gallery`);
        assert.ok(photo.caption.trim().length > 0);
        assert.ok(!galleryUrls.has(photo.url), `${tour.id} duplicate gallery URL ${photo.url}`);
        galleryUrls.add(photo.url);
      }

      assert.ok(tour.highlights.length >= 3 && tour.highlights.length <= 5, `${tour.id} highlights`);
      assert.ok(tour.stops.length >= 3 && tour.stops.length <= 5, `${tour.id} stops`);
      assert.ok(tour.included.length >= 3 && tour.included.length <= 5, `${tour.id} included`);
      assert.ok(tour.excluded.length >= 2 && tour.excluded.length <= 3, `${tour.id} excluded`);
      assert.ok(tour.packing.length >= 2 && tour.packing.length <= 4, `${tour.id} packing`);

      const stopIds = new Set();
      for (const stop of tour.stops) {
        assert.ok(!stopIds.has(stop.id), `${tour.id} duplicate stop id ${stop.id}`);
        stopIds.add(stop.id);
        assert.ok(stop.name.trim().length > 0);
        assert.ok(stop.description.trim().length > 0);
        assert.ok(stop.area.trim().length > 0);
        assertValidThailandCoords(stop.lat, stop.lng, `${tour.id}/${stop.id}`);
        assert.ok(stop.photos.length >= 1, `${tour.id}/${stop.id} must have at least 1 photo`);
        const stopPhotos = new Set();
        for (const photoUrl of stop.photos) {
          assertLocalDestinationImage(photoUrl, `${tour.id}/${stop.id}`);
          assert.ok(!stopPhotos.has(photoUrl), `${tour.id}/${stop.id} duplicate photo ${photoUrl}`);
          stopPhotos.add(photoUrl);
        }
      }
    }
  }

  assert.equal(totalTours, 12);
});

test("staging tour data, component, and /tours/[slug] page enforce staging gate and avoid external hotlinks", async () => {
  const [dataSrc, componentSrc, tourPageSrc, actionsSrc, homeContentSrc, viteConfigSrc] =
    await Promise.all([
      readFile(path.join(root, "lib", "staging-novatrip-tours.ts"), "utf8"),
      readFile(path.join(root, "components", "home", "staging-tour-showcase.tsx"), "utf8"),
      readFile(path.join(root, "app", "tours", "[slug]", "page.tsx"), "utf8"),
      readFile(path.join(root, "components", "tours", "staging-tour-actions.tsx"), "utf8"),
      readFile(path.join(root, "components", "home", "home-content.tsx"), "utf8"),
      readFile(path.join(root, "vite.config.ts"), "utf8"),
    ]);

  for (const [label, src] of [
    ["lib/staging-novatrip-tours.ts", dataSrc],
    ["components/home/staging-tour-showcase.tsx", componentSrc],
    ["app/tours/[slug]/page.tsx", tourPageSrc],
    ["components/tours/staging-tour-actions.tsx", actionsSrc],
  ]) {
    assert.doesNotMatch(src, /novatrip\.co/i, `${label} must not reference novatrip.co`);
    assert.doesNotMatch(src, /https?:\/\//i, `${label} must not hardcode external http(s) URLs`);
  }

  const stagingGateMatches = tourPageSrc.match(/if\s*\(\s*!isStagingOnlyBuild\(\)\s*\)\s*notFound\(\)/g) ?? [];
  assert.equal(
    stagingGateMatches.length,
    2,
    "app/tours/[slug]/page.tsx must gate both generateMetadata and StagingTourPage with isStagingOnlyBuild()",
  );
  assert.match(tourPageSrc, /robots:\s*\{\s*index:\s*false,\s*follow:\s*false\s*\}/);
  assert.match(tourPageSrc, /referrer:\s*"no-referrer"/);
  assert.match(actionsSrc, /WHATSAPP_URL/);
  assert.match(actionsSrc, /data-testid="booking-bar"/);

  assert.match(
    viteConfigSrc,
    /"process\.env\.WAYDIDI_STAGING_ONLY":\s*JSON\.stringify\(IS_STAGING \? "1" : "0"\)/,
  );
  assert.match(
    homeContentSrc,
    /<TopDayTripsSection items=\{dayTripItems\} \/>\s*\{isStagingOnlyBuild\(\) && <StagingTourShowcase \/>\}[\s\S]*<DestinationCards \/>/,
  );
});

test("trip/tour detail pages use SiteHeader overlay and align sticky section tabs underneath", async () => {
  const [publicHeaderSrc, sectionTabsSrc, tourPageSrc, itineraryPageSrc] = await Promise.all([
    readFile(path.join(root, "components", "public-header.tsx"), "utf8"),
    readFile(path.join(root, "components", "itinerary", "section-tabs.tsx"), "utf8"),
    readFile(path.join(root, "app", "tours", "[slug]", "page.tsx"), "utf8"),
    readFile(path.join(root, "app", "itinerary", "[token]", "page.tsx"), "utf8"),
  ]);

  assert.match(publicHeaderSrc, /const OVERLAY_SECTIONS = \["\/tours", "\/itinerary"\];/);
  assert.match(publicHeaderSrc, /OVERLAY_SECTIONS\.some\(\(s\) => inSection\(pathname, s\)\)/);
  assert.match(publicHeaderSrc, /return <SiteHeader overlay \/>;/);
  assert.doesNotMatch(publicHeaderSrc, /className="public-path-header"><SiteHeader overlay \/>/);
  assert.match(publicHeaderSrc, /<SiteHeader \/>/);

  assert.match(sectionTabsSrc, /top-\[63px\]/);
  assert.match(sectionTabsSrc, /sm:top-\[69px\]/);

  for (const [label, src] of [
    ["app/tours/[slug]/page.tsx", tourPageSrc],
    ["app/itinerary/[token]/page.tsx", itineraryPageSrc],
  ]) {
    assert.match(src, /bg-slate-950/, `${label} must wrap TripGallery in a dark hero backdrop`);
    assert.match(src, /from-black\/55 via-black\/25 to-transparent/, `${label} must include a top dark scrim for white overlay header text`);
    assert.match(src, /sm:block lg:hidden/, `${label} must hide blurred pillarbox backdrop on desktop`);
    assert.match(src, /lg:max-w-none/, `${label} must let TripGallery span full-bleed on desktop`);
    assert.match(src, /lg:grid-cols-\[minmax\(0,1fr\)_380px\]/, `${label} must use a 2-column desktop grid with a 380px booking sidebar`);
    assert.match(src, /data-testid="desktop-booking-card"/, `${label} must render the desktop sticky booking sidebar card`);
    assert.match(src, /lg:sticky lg:top-\[140px\]/, `${label} must stick the desktop booking sidebar cleanly below header and tabs`);
  }

  const [gallerySrc, tourActionsSrc, itineraryActionsSrc] = await Promise.all([
    readFile(path.join(root, "components", "itinerary", "trip-gallery.tsx"), "utf8"),
    readFile(path.join(root, "components", "tours", "staging-tour-actions.tsx"), "utf8"),
    readFile(path.join(root, "components", "itinerary", "itinerary-actions.tsx"), "utf8"),
  ]);
  assert.match(sectionTabsSrc, /lg:max-w-\[1200px\]/);
  assert.match(gallerySrc, /lg:aspect-auto/);
  assert.match(gallerySrc, /max-w-\[1200px\]/);
  assert.match(tourActionsSrc, /data-testid="booking-bar"[\s\S]*lg:hidden/);
  assert.match(itineraryActionsSrc, /data-testid="booking-bar"[\s\S]*lg:hidden/);
});

test("/trips All-Trips page uses 700px hero, exact overlay header, staging-gated catalog, and seamless tour links", async () => {
  const [publicHeaderSrc, tripsPageSrc, catalogSrc, allTripsLibSrc, showcaseSrc, tourPageSrc] =
    await Promise.all([
      readFile(path.join(root, "components", "public-header.tsx"), "utf8"),
      readFile(path.join(root, "app", "trips", "page.tsx"), "utf8"),
      readFile(path.join(root, "components", "trips", "all-trips-catalog.tsx"), "utf8"),
      readFile(path.join(root, "lib", "all-trips.ts"), "utf8"),
      readFile(path.join(root, "components", "home", "staging-tour-showcase.tsx"), "utf8"),
      readFile(path.join(root, "app", "tours", "[slug]", "page.tsx"), "utf8"),
    ]);

  // Exact /trips gets SiteHeader overlay; /trips/[slug] stays on non-overlay header
  assert.match(publicHeaderSrc, /const OVERLAY_PATHS = \["\/trips"\];/);
  assert.match(publicHeaderSrc, /OVERLAY_PATHS\.includes\(pathname\)/);
  assert.doesNotMatch(publicHeaderSrc, /OVERLAY_SECTIONS\s*=\s*\[[^\]]*"\/trips"/);

  // 700px hero & local imagery only
  assert.match(tripsPageSrc, /data-testid="all-trips-hero"/);
  assert.match(tripsPageSrc, /h-\[700px\]/);
  assert.match(tripsPageSrc, /src="\/destinations\/krabi\.webp"/);
  assertLocalDestinationImage("/destinations/krabi.webp", "/trips hero");
  assert.match(tripsPageSrc, /if\s*\(\s*!stagingEnabled\s*&&\s*!packages\.length\s*\)\s*notFound\(\)/);
  assert.match(tripsPageSrc, /<PublicFooter \/>/);

  for (const [label, src] of [
    ["app/trips/page.tsx", tripsPageSrc],
    ["components/trips/all-trips-catalog.tsx", catalogSrc],
    ["lib/all-trips.ts", allTripsLibSrc],
  ]) {
    assert.doesNotMatch(src, /https?:\/\//i, `${label} must not hardcode external URLs`);
    assert.doesNotMatch(src, /novatrip\.co/i, `${label} must not reference novatrip.co`);
  }

  // Homepage showcase and tour detail back link wire cleanly to /trips
  assert.match(showcaseSrc, /href="\/trips"[\s\S]*View All Tours/);
  assert.match(tourPageSrc, /href="\/trips"[\s\S]*← All tours/);
  assert.match(catalogSrc, /waydidi_staging_saved_tours/);

  // Catalog assembly: staging includes all 12 staging tours + deduplicated D1 packages
  const samplePkg = {
    id: "pkg-1",
    slug: "ayutthaya-heritage-day",
    city: "ayutthaya",
    name: "Ayutthaya Heritage Private Day Trip",
    kind: "full_day",
    summary: "Explore ancient temple ruins with your own driver.",
    highlights: ["Private air-conditioned car and driver"],
    coverImage: "/destinations/ayutthaya.webp",
    prices: { sedan: 3200, suv: 3900 },
  };
  const duplicatePkg = {
    ...samplePkg,
    id: "pkg-dup",
    slug: "bangkok-elephant-experience",
    name: "Bangkok Elephant Experience Duplicate",
  };

  const stagingCatalog = buildAllTripsCatalog({
    packages: [samplePkg, duplicatePkg],
    includeStagingTours: true,
  });
  assert.equal(stagingCatalog.trips.length, 13);
  assert.equal(
    stagingCatalog.trips.filter((t) => t.source === "staging").length,
    12,
  );
  assert.equal(
    stagingCatalog.trips.filter((t) => t.source === "package").length,
    1,
  );
  assert.ok(
    stagingCatalog.categories.some((c) => c.id === CURATED_PACKAGES_CATEGORY_ID),
  );
  assert.equal(
    stagingCatalog.trips.find((t) => t.slug === "ayutthaya-heritage-day")?.href,
    "/trips/ayutthaya-heritage-day",
  );

  // Production (WAYDIDI_ENV unset / includeStagingTours false): fail closed, zero staging tours leaked
  const prodEmpty = buildAllTripsCatalog({
    packages: [],
    includeStagingTours: false,
  });
  assert.equal(prodEmpty.trips.length, 0);
  assert.equal(prodEmpty.categories.length, 0);

  const prodWithPkg = buildAllTripsCatalog({
    packages: [samplePkg],
    includeStagingTours: false,
  });
  assert.equal(prodWithPkg.trips.length, 1);
  assert.equal(prodWithPkg.trips[0].source, "package");
  assert.equal(prodWithPkg.trips[0].priceThb, "3,200");
  assert.equal(
    prodWithPkg.trips.some((t) => t.href.startsWith("/tours/")),
    false,
  );
});
