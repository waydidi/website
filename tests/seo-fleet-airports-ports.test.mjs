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
  cacheDir: path.join(root, ".wrangler", "vite-test-cache"),
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
});
after(async () => vite.close());

const {
  FLEET_CLASSES,
  FLEET_FAQ,
  AIRPORT_GUIDES,
  AIRPORT_SLUGS,
  getAirportBySlug,
  CRUISE_PORT_ROUTES,
  CRUISE_PORT_FAQ,
  ISLAND_FERRY_PIERS,
  ISLAND_FERRY_FAQ,
  GOLF_REGIONS,
  GOLF_FAQ,
  recommendGolfVehicle,
} = await vite.ssrLoadModule("/lib/seo-landing-data.ts");

const { VEHICLES } = await vite.ssrLoadModule("/lib/vehicles.ts");
const { AIRPORT_FREE_WAIT_MINUTES } = await vite.ssrLoadModule("/lib/waiting-policy.ts");

function assertPublicAssetExists(webPath) {
  assert.ok(webPath.startsWith("/"), `Expected leading slash on asset path: ${webPath}`);
  const diskPath = path.join(root, "public", webPath.slice(1));
  assert.ok(existsSync(diskPath), `Missing public asset: ${webPath} (${diskPath})`);
}

test("fleet classes match all 5 Waydidi vehicle specs and verified assets", () => {
  const expectedIds = [
    "economy_sedan",
    "comfort_sedan",
    "comfort_suv",
    "premium_minivan",
    "luxury_minivan",
  ];
  assert.deepEqual(
    FLEET_CLASSES.map((v) => v.id),
    expectedIds,
  );

  for (const spec of FLEET_CLASSES) {
    const canonical = VEHICLES[spec.id];
    assert.ok(canonical, `Missing canonical vehicle ${spec.id}`);
    assert.equal(spec.passengers, canonical.passengers);
    assert.equal(spec.largeSuitcases28, canonical.bags);
    assert.equal(spec.startingFareThb, canonical.total);
    assert.ok(spec.bestForRoutes.length >= 2);
    assert.ok(spec.highlights.length >= 3);
    assertPublicAssetExists(spec.image);
  }
  assert.ok(FLEET_FAQ.length >= 3);
});

test("all 7 Thailand airport guides have gate instructions, comparisons, routes, and lookup", () => {
  assert.deepEqual(AIRPORT_SLUGS, ["bkk", "dmk", "hkt", "cnx", "kbv", "usm", "utp"]);
  assert.equal(AIRPORT_GUIDES.length, 7);

  for (const airport of AIRPORT_GUIDES) {
    assertPublicAssetExists(airport.image);
    assert.ok(airport.meetingGateBadge.length > 5);
    assert.ok(airport.meetingSteps.length >= 4);
    assert.match(airport.flightDelayPolicy, new RegExp(`${AIRPORT_FREE_WAIT_MINUTES} minutes`, "i"));
    assert.ok(airport.comparisonRows.length >= 4);
    const waydidiRows = airport.comparisonRows.filter((r) => r.highlight);
    assert.equal(waydidiRows.length, 1, `Expected 1 highlighted Waydidi row for ${airport.iata}`);
    assert.ok(airport.popularRoutes.length >= 4);
    assert.ok(airport.faq.length >= 2);
  }

  assert.equal(getAirportBySlug("HKT")?.iata, "HKT");
  assert.equal(getAirportBySlug("  bkk ")?.iata, "BKK");
  assert.equal(getAirportBySlug("unknown-code"), null);
});

test("Laem Chabang cruise port data covers Terminals A1 & C0 and key destinations", () => {
  const ids = CRUISE_PORT_ROUTES.map((r) => r.id);
  assert.deepEqual(ids, ["bangkok-hotels", "pattaya-shore", "ayutthaya-shore", "bkk-airport"]);
  for (const route of CRUISE_PORT_ROUTES) {
    assertPublicAssetExists(route.image);
  }
  assert.ok(CRUISE_PORT_FAQ.some((item) => /A1/i.test(item.a) && /C0/i.test(item.a)));
});

test("island ferry piers cover all 5 mainland hubs with timing cutoffs", () => {
  assert.deepEqual(
    ISLAND_FERRY_PIERS.map((p) => p.id),
    ["koh-chang", "koh-kood", "koh-samet", "koh-samui", "koh-lanta"],
  );
  for (const pier of ISLAND_FERRY_PIERS) {
    assertPublicAssetExists(pier.image);
    assert.ok(pier.pierName.length > 5);
    assert.ok(pier.lastBoatWarning.length > 5);
    assert.ok(pier.timingAdvice.length > 20);
  }
  assert.ok(ISLAND_FERRY_FAQ.length >= 3);
});

test("golf regions and interactive vehicle recommender cover SUV, Alphard, Commuter, and 2-van split", () => {
  assert.deepEqual(
    GOLF_REGIONS.map((g) => g.id),
    ["bangkok-golf", "pattaya-golf", "hua-hin-golf", "phuket-golf"],
  );
  for (const region of GOLF_REGIONS) {
    assertPublicAssetExists(region.image);
    assert.ok(region.courses.length >= 3);
  }
  assert.ok(GOLF_FAQ.length >= 3);

  // Solo/Duo with 2 golf bags + 2 suitcases -> Comfort SUV (with Alphard VIP upgrade)
  const duo = recommendGolfVehicle({ golfers: 2, golfBags: 2, suitcases: 2 });
  assert.equal(duo.primaryVehicle.id, "comfort_suv");
  assert.equal(duo.vipUpgrade?.id, "luxury_minivan");
  assert.equal(duo.needsTwoVehicles, false);

  // Trio with 3 golf bags + 2 suitcases -> Toyota Alphard
  const trio = recommendGolfVehicle({ golfers: 3, golfBags: 3, suitcases: 2 });
  assert.equal(trio.primaryVehicle.id, "luxury_minivan");
  assert.equal(trio.needsTwoVehicles, false);

  // Classic foursome with 4 golf bags + 4 suitcases -> Toyota Commuter VIP
  const foursome = recommendGolfVehicle({ golfers: 4, golfBags: 4, suitcases: 4 });
  assert.equal(foursome.primaryVehicle.id, "premium_minivan");
  assert.equal(foursome.needsTwoVehicles, false);

  // 8 golfers with 8 hard golf travel bags + 6 suitcases -> 2 vehicles recommended
  const bigGroup = recommendGolfVehicle({ golfers: 8, golfBags: 8, suitcases: 6 });
  assert.equal(bigGroup.primaryVehicle.id, "premium_minivan");
  assert.equal(bigGroup.needsTwoVehicles, true);

  // Clamping edge values
  const clamped = recommendGolfVehicle({ golfers: 0, golfBags: 0, suitcases: -3 });
  assert.equal(clamped.primaryVehicle.id, "comfort_suv");
});

test("all 6 flagship SEO page files exist with metadata, JsonLd, Breadcrumbs, PublicFooter, and valid assets", () => {
  const pages = [
    "app/fleet/page.tsx",
    "app/airports/page.tsx",
    "app/airports/[slug]/page.tsx",
    "app/cruise-port-transfers/page.tsx",
    "app/island-ferry-transfers/page.tsx",
    "app/golf-transfers/page.tsx",
  ];

  for (const rel of pages) {
    const full = path.join(root, rel);
    assert.ok(existsSync(full), `Missing page file ${rel}`);
    const src = readFileSync(full, "utf8");
    assert.ok(
      src.includes("export const metadata") || src.includes("export async function generateMetadata"),
      `Page ${rel} missing Next.js metadata export`,
    );
    assert.ok(src.includes("<JsonLd"), `Page ${rel} missing JsonLd structured data`);
    assert.ok(src.includes("<Breadcrumbs"), `Page ${rel} missing Breadcrumbs`);
    assert.ok(src.includes("<PublicFooter"), `Page ${rel} missing PublicFooter`);

    // Verify every inline /...webp image reference exists in public/
    const imageMatches = src.match(/\/[a-z0-9/_-]+\.webp/gi) ?? [];
    for (const img of imageMatches) {
      assertPublicAssetExists(img);
    }
  }
});
