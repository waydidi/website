import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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

const { isAirportPickup } = await vite.ssrLoadModule("/lib/waiting-policy.ts");
const { splitFullName } = await vite.ssrLoadModule("/lib/sign-in-handoff.ts");

test("isAirportPickup detects every Thai and international airport origin and excludes non-airport origins", () => {
  for (const airport of [
    "Suvarnabhumi Airport (BKK)",
    "Don Mueang International Airport (DMK)",
    "Phuket Airport (HKT)",
    "Chiang Mai (CNX)",
    "U-Tapao (UTP)",
    "Hat Yai (HDY)",
    "สนามบินกระบี่",
    "ท่าอากาศยานสุวรรณภูมิ",
    "Changi Airport Terminal 3",
    "Narita 空港",
  ]) {
    assert.equal(isAirportPickup(airport), true, `Expected airport: ${airport}`);
  }
  for (const nonAirport of [
    "Grande Centre Point Sukhumvit 55, Bangkok",
    "Hilton Pattaya",
    "Siam Paragon, Pathum Wan",
    "Hua Hin Clock Tower",
  ]) {
    assert.equal(isAirportPickup(nonAirport), false, `Expected non-airport: ${nonAirport}`);
  }
});

test("route map and booking results remove traffic color overlays, omit driving time/distance badge, use #0FC964 green route & Best for you badge, and preserve A-to-B pins", async () => {
  const resultsSrc = await readFile(`${root}/components/booking-results-map.tsx`, "utf8");
  const mapSrc = await readFile(`${root}/components/home/route-map-panel.tsx`, "utf8");
  assert.doesNotMatch(resultsSrc, /TRAFFIC_COLORS|\/api\/route-traffic/);
  assert.doesNotMatch(mapSrc, /TRAFFIC_COLORS|\/api\/route-traffic|routeMidpoint|results\.hoursMinutes|results\.km/);
  assert.match(mapSrc, /#0FC964/);
  assert.match(resultsSrc, /#0FC964/);
  assert.match(mapSrc, /ensureMapEngine/);
  assert.match(mapSrc, /invalidateSize\(\)/);
  assert.match(mapSrc, /waydidiPickupPin/);
  assert.match(mapSrc, /waydidiDropoffPin/);
});

test("Step 4 checkout is Payso-only (not client-selectable) and skips flight step if origin changes to non-airport", async () => {
  const flowSrc = await readFile(`${root}/components/home/booking-flow.tsx`, "utf8");
  assert.match(flowSrc, /Checkout · Payso/);
  assert.doesNotMatch(flowSrc, /role="radiogroup" aria-label="Payment method"/);
  assert.match(flowSrc, /stage === "flight" && !isAirportOrigin/);
  assert.match(flowSrc, /pickup:\s*initialRoute\?\.pickup\s*\?\?\s*""/);
  assert.match(flowSrc, /dropoff:\s*initialRoute\?\.dropoff\s*\?\?\s*""/);
  assert.doesNotMatch(flowSrc, /Grande Centre Point Sukhumvit 55, Bangkok/);
  assert.match(flowSrc, /draft\.stage !== "search"/);
  assert.match(flowSrc, /if \(stage === "search"\) \{\s*try \{\s*sessionStorage\.removeItem\(RECOVERY_DRAFT_KEY\)/);
});

test("flight details step includes Skip flight tracking bottom sheet and average stats bar table", async () => {
  const flightSrc = await readFile(`${root}/components/home/flight-details-step.tsx`, "utf8");
  assert.match(flightSrc, /Skip flight tracking\?/);
  assert.match(flightSrc, /Flights are delayed/);
  assert.match(flightSrc, /38%/);
  assert.match(flightSrc, /Average delay time/);
  assert.match(flightSrc, /45 minutes/);
  assert.match(flightSrc, /Travelers track flights/);
  assert.match(flightSrc, /92%/);
  assert.match(flightSrc, /Continue without tracking/);
});

test("confirmation client implements 10-second account redirect and sign-in pre-fill without URL PII", async () => {
  const confSrc = await readFile(`${root}/app/booking/confirmation/[reference]/confirmation-client.tsx`, "utf8");
  const signInSrc = await readFile(`${root}/components/account/sign-in-form.tsx`, "utf8");
  assert.match(confSrc, /useState\(10\)/);
  assert.match(confSrc, /saveBookingSignInPrefill/);
  assert.match(signInSrc, /readBookingSignInPrefill/);
  assert.deepEqual(splitFullName("Somchai Jaidee"), { name: "Somchai", surname: "Jaidee" });
  assert.deepEqual(splitFullName("Somchai"), { name: "Somchai", surname: "" });
});
