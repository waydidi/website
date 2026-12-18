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
const { STAGING_TOUR_GROUPS } = await vite.ssrLoadModule("/lib/staging-novatrip-tours.ts");

test("isStagingOnlyBuild fails closed for unset or non-'1' values and enables only for '1'", () => {
  assert.equal(isStagingOnlyBuild(undefined), false);
  assert.equal(isStagingOnlyBuild("0"), false);
  assert.equal(isStagingOnlyBuild("staging"), false);
  assert.equal(isStagingOnlyBuild(""), false);
  assert.equal(isStagingOnlyBuild("1"), true);
});

test("STAGING_TOUR_GROUPS has 3 groups x 4 tours with verified local images and internal destination routes", () => {
  assert.equal(STAGING_TOUR_GROUPS.length, 3);

  const seenGroupIds = new Set();
  const seenTourIds = new Set();
  let totalTours = 0;

  for (const group of STAGING_TOUR_GROUPS) {
    assert.ok(!seenGroupIds.has(group.id), `Duplicate group id: ${group.id}`);
    seenGroupIds.add(group.id);

    assert.match(group.bannerImage, /^\/destinations\/[a-z0-9-]+\.webp$/);
    assert.equal(
      existsSync(path.join(root, "public", group.bannerImage)),
      true,
      `Missing banner image on disk: ${group.bannerImage}`,
    );
    assert.match(group.href, /^\/destinations(\/[a-z0-9-]+)?$/);
    assert.equal(group.tours.length, 4, `Group ${group.id} must have 4 tours`);

    for (const tour of group.tours) {
      totalTours += 1;
      assert.ok(!seenTourIds.has(tour.id), `Duplicate tour id: ${tour.id}`);
      seenTourIds.add(tour.id);

      assert.match(tour.image, /^\/destinations\/[a-z0-9-]+\.webp$/);
      assert.equal(
        existsSync(path.join(root, "public", tour.image)),
        true,
        `Missing tour image on disk: ${tour.image}`,
      );
      assert.match(tour.href, /^\/destinations(\/[a-z0-9-]+)?$/);
      assert.ok(tour.title.trim().length > 0);
      assert.ok(tour.location.trim().length > 0);
      assert.equal(tour.duration, "1 day");
      assert.match(tour.priceThb, /^\d{1,3}(,\d{3})*$/);
    }
  }

  assert.equal(totalTours, 12);
});

test("staging tour data and component contain zero novatrip.co or external http URLs and keep staging gate intact", async () => {
  const [dataSrc, componentSrc, homeContentSrc, viteConfigSrc] = await Promise.all([
    readFile(path.join(root, "lib", "staging-novatrip-tours.ts"), "utf8"),
    readFile(path.join(root, "components", "home", "staging-tour-showcase.tsx"), "utf8"),
    readFile(path.join(root, "components", "home", "home-content.tsx"), "utf8"),
    readFile(path.join(root, "vite.config.ts"), "utf8"),
  ]);

  for (const [label, src] of [
    ["lib/staging-novatrip-tours.ts", dataSrc],
    ["components/home/staging-tour-showcase.tsx", componentSrc],
  ]) {
    assert.doesNotMatch(src, /novatrip\.co/i, `${label} must not reference novatrip.co`);
    assert.doesNotMatch(src, /https?:\/\//i, `${label} must not reference external http(s) URLs`);
  }

  assert.match(
    viteConfigSrc,
    /"process\.env\.WAYDIDI_STAGING_ONLY":\s*JSON\.stringify\(IS_STAGING \? "1" : "0"\)/,
  );
  assert.match(
    homeContentSrc,
    /<TopDayTripsSection items=\{dayTripItems\} \/>\s*\{isStagingOnlyBuild\(\) && <StagingTourShowcase \/>\}[\s\S]*<DestinationCards \/>/,
  );
});
