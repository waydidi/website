import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

const { decodePolyline } = await vite.ssrLoadModule("/lib/polyline.ts");

test("decodePolyline decodes encoded routes without importing demo pricing", () => {
  assert.deepEqual(decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@"), [
    [38.5, -120.2],
    [40.7, -120.95],
    [43.252, -126.453],
  ]);
});

test("client booking flow and map panel never import static demo pricing", () => {
  const bookingFlow = readFileSync(path.join(root, "components/home/booking-flow.tsx"), "utf8");
  const routeMap = readFileSync(path.join(root, "components/home/route-map-panel.tsx"), "utf8");
  const priceSuggest = readFileSync(path.join(root, "lib/price-suggest.ts"), "utf8");

  assert.equal(bookingFlow.includes("lib/demo-route"), false);
  assert.equal(bookingFlow.includes("/api/demo-quote"), false);
  assert.equal(bookingFlow.includes("DEMO_PRICES"), false);
  assert.equal(bookingFlow.includes("@/lib/vehicles"), false);
  assert.equal(bookingFlow.includes("?? item.price"), false);
  assert.equal(/price:\s*\d{3,5}/.test(bookingFlow), false);

  assert.equal(routeMap.includes("lib/demo-route"), false);
  assert.equal(routeMap.includes("lib/polyline"), true);

  assert.equal(priceSuggest.includes("lib/demo-route"), false);
});

test("transitions.dev skeleton-loader-and-reveal CSS tokens and wrapper are wired", () => {
  const css = readFileSync(path.join(root, "app/globals.css"), "utf8");
  const bookingMap = readFileSync(path.join(root, "components/booking-results-map.tsx"), "utf8");
  const skeletonReveal = readFileSync(path.join(root, "components/ui/skeleton-reveal.tsx"), "utf8");

  for (const token of ["--pulse-dur", "--pulse-min", "--reveal-dur", "--reveal-blur", "--reveal-ease", ".t-skel", ".is-revealed", ".is-resetting"]) {
    assert.equal(css.includes(token), true, `globals.css missing ${token}`);
  }
  assert.equal(bookingMap.includes("SkeletonReveal"), true);
  assert.equal(skeletonReveal.includes("export function SkeletonReveal"), true);
});

test("retired /api/demo-quote fails closed with 410 and no-store", async () => {
  const mod = await vite.ssrLoadModule("/app/api/demo-quote/route.ts");
  const response = await mod.POST();
  assert.equal(response.status, 410);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const body = await response.json();
  assert.equal(body.code, "DEMO_PRICING_RETIRED");
  assert.equal("prices" in body, false);
});
