import assert from "node:assert/strict";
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

const {
  ROUTES_API_FIELD_MASK,
  computeRouteInputSchema,
  buildGoogleRoutesPayload,
  parseGoogleDurationSeconds,
  formatDistanceText,
  formatDurationText,
  normalizeGoogleRoute,
  mapGoogleRoutesError,
} = await vite.ssrLoadModule("/lib/routes-api-rules.ts");

test("computeRouteInputSchema accepts placeId, latLng, and optional intermediates", () => {
  const byPlaceId = computeRouteInputSchema.safeParse({
    origin: { placeId: "ChIJ_BKK_123" },
    destination: { placeId: "ChIJ_Pattaya_456" },
  });
  assert.equal(byPlaceId.success, true);
  assert.equal(byPlaceId.data.travelMode, "DRIVE");
  assert.equal(byPlaceId.data.routingPreference, "TRAFFIC_AWARE");

  const mixedWithStops = computeRouteInputSchema.safeParse({
    origin: { placeId: "ChIJ_BKK_123" },
    destination: { latLng: { latitude: 12.9346, longitude: 100.8836 } },
    intermediates: [{ latLng: { latitude: 13.3611, longitude: 100.9847 } }],
    routingPreference: "TRAFFIC_AWARE_OPTIMAL",
    departureTime: "2026-12-10T09:00:00+07:00",
  });
  assert.equal(mixedWithStops.success, true);
});

test("computeRouteInputSchema rejects invalid coordinates, extra keys, and too many stops", () => {
  assert.equal(
    computeRouteInputSchema.safeParse({
      origin: { latLng: { latitude: 95, longitude: 100 } },
      destination: { placeId: "ChIJ_Pattaya_456" },
    }).success,
    false,
  );

  assert.equal(
    computeRouteInputSchema.safeParse({
      origin: { placeId: "ChIJ_BKK_123" },
      destination: { placeId: "ChIJ_Pattaya_456" },
      apiKey: "should-never-be-accepted",
    }).success,
    false,
  );

  const tooManyStops = Array.from({ length: 9 }, (_, i) => ({ placeId: `ChIJ_stop_${i}` }));
  assert.equal(
    computeRouteInputSchema.safeParse({
      origin: { placeId: "ChIJ_BKK_123" },
      destination: { placeId: "ChIJ_Pattaya_456" },
      intermediates: tooManyStops,
    }).success,
    false,
  );
});

test("buildGoogleRoutesPayload builds Routes API v2 payload and omits past departureTime", () => {
  const input = computeRouteInputSchema.parse({
    origin: { placeId: "ChIJ_BKK_123" },
    destination: { latLng: { latitude: 12.9346, longitude: 100.8836 } },
    intermediates: [{ placeId: "ChIJ_Stop_1" }],
    routingPreference: "TRAFFIC_AWARE_OPTIMAL",
    departureTime: "2026-12-10T09:00:00+07:00",
  });

  const futureNow = Date.parse("2026-12-09T09:00:00+07:00");
  const payload = buildGoogleRoutesPayload(input, futureNow);
  assert.deepEqual(payload.origin, { placeId: "ChIJ_BKK_123" });
  assert.deepEqual(payload.destination, {
    location: { latLng: { latitude: 12.9346, longitude: 100.8836 } },
  });
  assert.deepEqual(payload.intermediates, [{ placeId: "ChIJ_Stop_1" }]);
  assert.equal(payload.departureTime, "2026-12-10T09:00:00+07:00");
  assert.equal(payload.trafficModel, "BEST_GUESS");

  // Past departureTime is omitted so Google doesn't reject the request
  const pastPayload = buildGoogleRoutesPayload(input, Date.parse("2026-12-11T09:00:00+07:00"));
  assert.equal("departureTime" in pastPayload, false);
});

test("normalizeGoogleRoute parses distance, duration, polyline, viewport, and field mask", () => {
  assert.equal(
    ROUTES_API_FIELD_MASK,
    "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.viewport",
  );
  assert.equal(parseGoogleDurationSeconds("5220s"), 5220);
  assert.equal(parseGoogleDurationSeconds("5220.2s"), 5221);
  assert.equal(parseGoogleDurationSeconds("bad"), null);

  assert.equal(formatDistanceText(850), "850 m");
  assert.equal(formatDistanceText(12400), "12.4 km");
  assert.equal(formatDistanceText(122450), "122 km");
  assert.equal(formatDurationText(5220), "1 hr 27 mins");
  assert.equal(formatDurationText(3600), "1 hr");
  assert.equal(formatDurationText(900), "15 mins");

  const normalized = normalizeGoogleRoute({
    routes: [
      {
        distanceMeters: 122450,
        duration: "5220s",
        polyline: { encodedPolyline: "_p~iF~ps|U" },
        viewport: {
          low: { latitude: 12.93, longitude: 100.75 },
          high: { latitude: 13.69, longitude: 100.99 },
        },
      },
    ],
  });
  assert.deepEqual(normalized, {
    distanceMeters: 122450,
    durationSeconds: 5220,
    distanceText: "122 km",
    durationText: "1 hr 27 mins",
    encodedPolyline: "_p~iF~ps|U",
    viewport: {
      low: { latitude: 12.93, longitude: 100.75 },
      high: { latitude: 13.69, longitude: 100.99 },
    },
  });

  assert.equal(normalizeGoogleRoute({ routes: [] }), null);
});

test("mapGoogleRoutesError maps Google API failures cleanly", () => {
  assert.equal(mapGoogleRoutesError(403, "PERMISSION_DENIED").code, "ROUTES_API_DENIED");
  assert.equal(mapGoogleRoutesError(400, "INVALID_ARGUMENT").status, 400);
  assert.equal(mapGoogleRoutesError(429, "RESOURCE_EXHAUSTED").status, 503);
  assert.equal(mapGoogleRoutesError(500).code, "ROUTES_API_UNAVAILABLE");
});
