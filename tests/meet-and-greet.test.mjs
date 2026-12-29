import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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

const { MEET_AND_GREET_AIRPORTS, MEET_AND_GREET_FAQ, resolveAirportCode } = await vite.ssrLoadModule(
  "/lib/meet-and-greet.ts",
);
const { edgeTtl } = await vite.ssrLoadModule("/lib/edge-cache.ts");
const { sitemapEntries } = await vite.ssrLoadModule("/lib/sitemap-entries.ts");

test("MEET_AND_GREET_AIRPORTS covers BKK and DMK with gates, terminals, and Google Maps URLs", () => {
  const codes = MEET_AND_GREET_AIRPORTS.map((a) => a.code);
  assert.deepEqual(codes, ["BKK", "DMK"]);

  const bkk = MEET_AND_GREET_AIRPORTS.find((a) => a.code === "BKK");
  assert.equal(bkk.meetingPoints.length, 1);
  assert.equal(bkk.meetingPoints[0].gate, "Gate 3");
  assert.match(bkk.meetingPoints[0].floor, /Level 2/);
  assert.equal(bkk.freeWaitMinutes, 120);
  assert.match(bkk.mapsUrl, /^https:\/\/www\.google\.com\/maps\//);

  const dmk = MEET_AND_GREET_AIRPORTS.find((a) => a.code === "DMK");
  assert.equal(dmk.meetingPoints.length, 2);
  assert.equal(dmk.meetingPoints[0].gate, "Gate 5");
  assert.match(dmk.meetingPoints[0].terminalLabel, /Terminal 1/);
  assert.equal(dmk.meetingPoints[1].gate, "Gate 11");
  assert.match(dmk.meetingPoints[1].terminalLabel, /Terminal 2/);
  assert.equal(dmk.freeWaitMinutes, 120);

  assert.ok(MEET_AND_GREET_FAQ.length >= 5);
});

test("resolveAirportCode defaults safely to BKK and recognizes DMK", () => {
  assert.equal(resolveAirportCode("dmk"), "DMK");
  assert.equal(resolveAirportCode(" DMK "), "DMK");
  assert.equal(resolveAirportCode("bkk"), "BKK");
  assert.equal(resolveAirportCode(null), "BKK");
  assert.equal(resolveAirportCode("unknown"), "BKK");
});

test("/meet-and-greet is edge-cached and listed in the sitemap", () => {
  assert.equal(edgeTtl(new URL("https://waydidi.com/meet-and-greet")), 300);

  const entries = sitemapEntries({
    siteUrl: "https://waydidi.com",
    pageSlugs: [],
    destinationSlugs: [],
    posts: [],
    packages: [],
    categorySlug: (c) => c.toLowerCase(),
  });
  assert.ok(
    entries.some((e) => e.url === "https://waydidi.com/meet-and-greet"),
    "sitemap must include /meet-and-greet",
  );
});

test("Meet & Greet link is placed in HTML Sitemap and Airport Transfer page, not top header nav", () => {
  const navSrc = readFileSync(resolve(root, "components/home/nav.tsx"), "utf8");
  assert.ok(!navSrc.includes("/meet-and-greet"), "Top header nav must not include /meet-and-greet");

  const htmlSitemapSrc = readFileSync(resolve(root, "lib/html-sitemap.ts"), "utf8");
  assert.ok(htmlSitemapSrc.includes("/meet-and-greet"), "HTML sitemap must link to /meet-and-greet");

  const homeFooterSrc = readFileSync(resolve(root, "components/home/footer.tsx"), "utf8");
  assert.ok(homeFooterSrc.includes("/sitemap"), "Home footer must link to /sitemap");

  const publicFooterSrc = readFileSync(resolve(root, "components/public-footer.tsx"), "utf8");
  assert.ok(publicFooterSrc.includes("/sitemap"), "Public footer must link to /sitemap");

  const airportTransferSrc = readFileSync(resolve(root, "app/airport-transfer/page.tsx"), "utf8");
  assert.ok(airportTransferSrc.includes("/meet-and-greet"), "Airport transfer page must link to /meet-and-greet");
});
