import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

const REQUIRED_TRACK_ROUTES = [
  "/fleet",
  "/airports",
  "/airport-vip-fast-track",
  "/cruise-port-transfers",
  "/island-ferry-transfers",
  "/golf-transfers",
  "/stops",
  "/reviews",
  "/gift-cards",
  "/corporate",
  "/events",
  "/hotels",
  "/vacation-rentals",
  "/creators",
  "/developers",
  "/sustainability",
  "/press",
  "/careers",
];

test("PublicPathHeader excludes /embed so /embed/quote renders chromeless from SSR", () => {
  const headerSrc = read("components/public-header.tsx");
  assert.match(headerSrc, /OWN_HEADER\s*=\s*\[[^\]]*"\/embed"/);
  assert.equal(existsSync(path.join(root, "app/embed/quote/page.tsx")), true);
});

test("both PublicFooter and WaydidiFooter link to all 18 Track 1-6 routes and every target page exists", () => {
  const publicFooter = read("components/public-footer.tsx");
  const homeFooter = read("components/home/footer.tsx");

  for (const route of REQUIRED_TRACK_ROUTES) {
    assert.ok(
      publicFooter.includes(`"${route}"`),
      `components/public-footer.tsx missing link to ${route}`,
    );
    assert.ok(
      homeFooter.includes(`"${route}"`),
      `components/home/footer.tsx missing link to ${route}`,
    );
    const pagePath = path.join(root, "app", route.slice(1), "page.tsx");
    assert.equal(existsSync(pagePath), true, `Missing page file for ${route}: ${pagePath}`);
  }
});

test("footer preserves existing E2E section headings and Contact links", () => {
  const publicFooter = read("components/public-footer.tsx");
  for (const token of ['title: "Transfer"', 'title: "Destinations"', 'title: "Help"', '"Contact support"']) {
    assert.ok(publicFooter.includes(token), `public-footer.tsx missing ${token}`);
  }

  const homeFooter = read("components/home/footer.tsx");
  for (const token of ['t("footer.ride")', 't("footer.trips")', 't("nav.destinations")', 't("footer.help")', 't("footer.contactUs")']) {
    assert.ok(homeFooter.includes(token), `home/footer.tsx missing ${token}`);
  }
});
