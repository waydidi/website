import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  decodeEncodedPolyline,
  formatRouteDistance,
  formatRouteDuration,
  parseRoutesDurationSeconds,
  routeComputeRequestSchema,
  toRoutesWaypoint,
} from "../lib/route-compute.ts";

test("routeComputeRequestSchema accepts placeId or address and rejects invalid or extra keys", () => {
  const byPlaceId = routeComputeRequestSchema.safeParse({
    origin: { placeId: "ChIJorigin" },
    destination: { placeId: "ChIJdest" },
  });
  assert.equal(byPlaceId.success, true);

  const byAddress = routeComputeRequestSchema.safeParse({
    origin: { address: "Suvarnabhumi Airport" },
    destination: { address: "Pattaya Beach" },
  });
  assert.equal(byAddress.success, true);

  const emptyOrigin = routeComputeRequestSchema.safeParse({
    origin: {},
    destination: { placeId: "ChIJdest" },
  });
  assert.equal(emptyOrigin.success, false);

  const extraKey = routeComputeRequestSchema.safeParse({
    origin: { placeId: "ChIJorigin", apiKey: "leaked" },
    destination: { placeId: "ChIJdest" },
  });
  assert.equal(extraKey.success, false);
});

test("toRoutesWaypoint prefers placeId over address", () => {
  assert.deepEqual(toRoutesWaypoint({ placeId: "ChIJ123", address: "Bangkok" }), { placeId: "ChIJ123" });
  assert.deepEqual(toRoutesWaypoint({ address: "Bangkok" }), { address: "Bangkok" });
});

test("duration and distance helpers format Google Routes API values", () => {
  assert.equal(parseRoutesDurationSeconds("5420s"), 5420);
  assert.equal(parseRoutesDurationSeconds("invalid"), 0);
  assert.equal(formatRouteDistance(850), "850 m");
  assert.equal(formatRouteDistance(12450), "12.5 km");
  assert.equal(formatRouteDistance(148600), "149 km");
  assert.equal(formatRouteDuration(60), "1 min");
  assert.equal(formatRouteDuration(2700), "45 mins");
  assert.equal(formatRouteDuration(5400), "1 hr 30 mins");
});

test("decodeEncodedPolyline decodes the standard Google encoded polyline sample", () => {
  const points = decodeEncodedPolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
  assert.equal(points.length, 3);
  assert.ok(Math.abs(points[0].lat - 38.5) < 1e-4);
  assert.ok(Math.abs(points[0].lng - -120.2) < 1e-4);
  assert.ok(Math.abs(points[2].lat - 43.252) < 1e-4);
  assert.ok(Math.abs(points[2].lng - -126.453) < 1e-4);
});

test("GoogleRoutePicker uses Routes API without DirectionsService/DirectionsRenderer and preserves selected Place IDs on fallback", () => {
  const source = readFileSync(new URL("../components/google-route-picker.tsx", import.meta.url), "utf8");
  assert.equal(/DirectionsService/.test(source), false);
  assert.equal(/DirectionsRenderer/.test(source), false);
  assert.equal(/\/api\/routes\/compute/.test(source), true);
  assert.equal(/importLibrary\("routes"\)/.test(source), true);
  assert.equal(/emitFallbackOrClear/.test(source), true);
});

test("Admin PricingWorkspace uses Places API (New) attachPlaceAutocomplete instead of legacy Autocomplete", () => {
  const source = readFileSync(new URL("../app/admin/pricing/pricing-workspace.tsx", import.meta.url), "utf8");
  assert.equal(/new\s+maps\.places\.Autocomplete\b/.test(source), false);
  assert.equal(/attachPlaceAutocomplete/.test(source), true);
});
