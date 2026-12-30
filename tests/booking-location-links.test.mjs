import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { createServer } from "vite";
import { migrationStatements } from "./helpers/migrations.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));

const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("test")}}',
  compatibilityDate: "2026-05-22",
  d1Databases: ["DB"],
});
const d1 = await mf.getD1Database("DB");

for (const name of (await readdir(`${root}/drizzle`))
  .filter((n) => n.endsWith(".sql"))
  .sort()) {
  const statements = migrationStatements(
    await readFile(`${root}/drizzle/${name}`, "utf8"),
  ).filter((s) => s.trim());
  if (statements.length) await d1.batch(statements.map((s) => d1.prepare(s)));
}

globalThis.__bookingLocationEnv = { DB: d1 };

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "booking-location-links-test-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0booking-location-env";
      },
      load(id) {
        if (id === "\0booking-location-env") {
          return "export const env = globalThis.__bookingLocationEnv;";
        }
      },
    },
  ],
  server: { middlewareMode: true, hmr: false },
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__bookingLocationEnv;
});

const {
  googleMapsPlaceUrl,
  bookingLegLocationMeta,
  loadBookingQuotePlaceIds,
} = await vite.ssrLoadModule("/lib/booking-location-links.ts");

test("googleMapsPlaceUrl builds exact pin URL with placeId, without placeId, address fallback, and handles invalid coords", () => {
  // Exact lat/lng + placeId
  assert.equal(
    googleMapsPlaceUrl({
      lat: 13.0846,
      lng: 100.8878,
      placeId: "ChIJ_test+place/id=1",
      address: "Unnamed Road, Tambon Thung Suk La, Amphoe Si Racha",
    }),
    "https://www.google.com/maps/search/?api=1&query=13.0846,100.8878&query_place_id=ChIJ_test%2Bplace%2Fid%3D1",
  );

  // Exact lat/lng without placeId (missing or whitespace-only)
  assert.equal(
    googleMapsPlaceUrl({ lat: 13.69, lng: 100.7501, placeId: "   ", address: "Suvarnabhumi Airport" }),
    "https://www.google.com/maps/search/?api=1&query=13.69,100.7501",
  );
  assert.equal(
    googleMapsPlaceUrl({ lat: 0, lng: 0 }),
    "https://www.google.com/maps/search/?api=1&query=0,0",
  );

  // Invalid / NaN / Infinity / out-of-range / partial coords fall back to address
  for (const bad of [
    { lat: Number.NaN, lng: 100.75 },
    { lat: 13.69, lng: Number.POSITIVE_INFINITY },
    { lat: Number.NEGATIVE_INFINITY, lng: 100.75 },
    { lat: 91, lng: 100.75 },
    { lat: 13.69, lng: -181 },
    { lat: 13.69, lng: null },
    { lat: undefined, lng: 100.75 },
  ]) {
    assert.equal(
      googleMapsPlaceUrl({ ...bad, placeId: "ChIJ_should_not_attach", address: "Laem Chabang Port, Chon Buri" }),
      "https://www.google.com/maps/search/?api=1&query=Laem%20Chabang%20Port%2C%20Chon%20Buri",
    );
  }

  // Missing both coords and usable address returns null
  assert.equal(googleMapsPlaceUrl({ lat: null, lng: null, placeId: "ChIJ_only", address: "   " }), null);
  assert.equal(googleMapsPlaceUrl({}), null);
});

test("bookingLegLocationMeta maps outbound and reversed return legs accurately", () => {
  const row = {
    pickup: "Unnamed Road, Tambon Thung Suk La, Amphoe Si Racha, Chang Wat Chon Buri 20230, Thailand",
    dropoff: "Suvarnabhumi Airport (BKK), Bang Phli, Samut Prakan",
    pickupLatitude: 13.0846,
    pickupLongitude: 100.8878,
    dropoffLatitude: 13.69,
    dropoffLongitude: 100.7501,
    returnPickup: null,
    returnDropoff: null,
  };
  const quotePlaceIds = {
    pickupPlaceId: "ChIJ_LaemChabangPort",
    dropoffPlaceId: "ChIJ_SuvarnabhumiBKK",
  };

  const outbound = bookingLegLocationMeta(row, "outbound", quotePlaceIds);
  assert.equal(
    outbound.fromMapUrl,
    "https://www.google.com/maps/search/?api=1&query=13.0846,100.8878&query_place_id=ChIJ_LaemChabangPort",
  );
  assert.equal(
    outbound.toMapUrl,
    "https://www.google.com/maps/search/?api=1&query=13.69,100.7501&query_place_id=ChIJ_SuvarnabhumiBKK",
  );
  assert.equal(outbound.fromHasExactPin, true);
  assert.equal(outbound.toHasExactPin, true);
  assert.deepEqual(outbound.fromCoords, { lat: 13.0846, lng: 100.8878 });
  assert.deepEqual(outbound.toCoords, { lat: 13.69, lng: 100.7501 });

  // Return leg with null returnPickup/returnDropoff swaps dropoff -> pickup cleanly
  const retDefault = bookingLegLocationMeta(row, "return", quotePlaceIds);
  assert.equal(
    retDefault.fromMapUrl,
    "https://www.google.com/maps/search/?api=1&query=13.69,100.7501&query_place_id=ChIJ_SuvarnabhumiBKK",
  );
  assert.equal(
    retDefault.toMapUrl,
    "https://www.google.com/maps/search/?api=1&query=13.0846,100.8878&query_place_id=ChIJ_LaemChabangPort",
  );
  assert.equal(retDefault.fromHasExactPin, true);
  assert.equal(retDefault.toHasExactPin, true);
  assert.deepEqual(retDefault.fromCoords, { lat: 13.69, lng: 100.7501 });
  assert.deepEqual(retDefault.toCoords, { lat: 13.0846, lng: 100.8878 });

  // Return leg with explicit matching strings also keeps exact pins
  const retExplicitSame = bookingLegLocationMeta(
    { ...row, returnPickup: row.dropoff, returnDropoff: row.pickup },
    "return",
    quotePlaceIds,
  );
  assert.deepEqual(retExplicitSame, retDefault);
});

test("bookingLegLocationMeta does not reuse mismatched outbound coords for custom returnPickup / returnDropoff", () => {
  const row = {
    pickup: "Suvarnabhumi Airport (BKK)",
    dropoff: "Hilton Pattaya",
    pickupLatitude: 13.69,
    pickupLongitude: 100.7501,
    dropoffLatitude: 12.9345,
    dropoffLongitude: 100.8832,
    returnPickup: "InterContinental Pattaya Resort",
    returnDropoff: "Don Mueang International Airport (DMK)",
  };
  const quotePlaceIds = {
    pickupPlaceId: "ChIJ_BKK",
    dropoffPlaceId: "ChIJ_HiltonPattaya",
  };

  const retCustomBoth = bookingLegLocationMeta(row, "return", quotePlaceIds);
  assert.equal(
    retCustomBoth.fromMapUrl,
    "https://www.google.com/maps/search/?api=1&query=InterContinental%20Pattaya%20Resort",
  );
  assert.equal(
    retCustomBoth.toMapUrl,
    "https://www.google.com/maps/search/?api=1&query=Don%20Mueang%20International%20Airport%20(DMK)",
  );
  assert.equal(retCustomBoth.fromHasExactPin, false);
  assert.equal(retCustomBoth.toHasExactPin, false);
  assert.equal(retCustomBoth.fromCoords, null);
  assert.equal(retCustomBoth.toCoords, null);

  // One custom side + one matching side preserves exact pin only on the matching side
  const retPartial = bookingLegLocationMeta(
    { ...row, returnDropoff: row.pickup },
    "return",
    quotePlaceIds,
  );
  assert.equal(retPartial.fromHasExactPin, false);
  assert.equal(retPartial.fromCoords, null);
  assert.equal(retPartial.toHasExactPin, true);
  assert.deepEqual(retPartial.toCoords, { lat: 13.69, lng: 100.7501 });
  assert.equal(
    retPartial.toMapUrl,
    "https://www.google.com/maps/search/?api=1&query=13.69,100.7501&query_place_id=ChIJ_BKK",
  );
});

test("bookingLegLocationMeta handles missing coords cleanly (e.g., manual / hourly bookings)", () => {
  const manual = bookingLegLocationMeta(
    {
      pickup: "Grand Hyatt Erawan Bangkok",
      dropoff: null,
      pickupLatitude: null,
      pickupLongitude: null,
      dropoffLatitude: null,
      dropoffLongitude: null,
      serviceType: "hourly",
    },
    "outbound",
  );
  assert.equal(
    manual.fromMapUrl,
    "https://www.google.com/maps/search/?api=1&query=Grand%20Hyatt%20Erawan%20Bangkok",
  );
  assert.equal(manual.toMapUrl, null);
  assert.equal(manual.fromHasExactPin, false);
  assert.equal(manual.toHasExactPin, false);
  assert.equal(manual.fromCoords, null);
  assert.equal(manual.toCoords, null);
});

test("loadBookingQuotePlaceIds chunks > 90 IDs safely in D1, deduplicates, and degrades gracefully on DB errors", async () => {
  // Empty / blank input returns empty Map
  assert.equal((await loadBookingQuotePlaceIds([null, undefined, "", "   "])).size, 0);

  // Seed 125 fare_quotes rows to exercise > 90 chunking (90 + 35)
  const now = new Date().toISOString();
  const seededIds = [];
  const inserts = [];
  for (let i = 0; i < 125; i++) {
    const id = `fq-loc-${i}`;
    seededIds.push(id);
    inserts.push(
      d1
        .prepare(
          `INSERT INTO fare_quotes(
             id, pickup_place_id, dropoff_place_id, pickup_text, dropoff_text,
             area_id, area_name, distance_meters, duration_seconds,
             vehicle_prices_json, pricing_version, timezone, expires_at, created_at
           ) VALUES (?, ?, ?, 'From', 'To', 'area-1', 'Area 1', 10000, 900, '{}', 1, 'Asia/Bangkok', ?, ?)`,
        )
        .bind(id, `place-p-${i}`, `place-d-${i}`, now, now),
    );
  }
  await d1.batch(inserts);

  // Include duplicates, nulls, and a missing ID
  const loaded = await loadBookingQuotePlaceIds([
    ...seededIds,
    seededIds[0],
    null,
    undefined,
    "non-existent-quote",
  ]);
  assert.equal(loaded.size, 125);
  assert.deepEqual(loaded.get("fq-loc-0"), {
    pickupPlaceId: "place-p-0",
    dropoffPlaceId: "place-d-0",
  });
  assert.deepEqual(loaded.get("fq-loc-124"), {
    pickupPlaceId: "place-p-124",
    dropoffPlaceId: "place-d-124",
  });
  assert.equal(loaded.has("non-existent-quote"), false);

  // Resilient when DB binding is unavailable or query throws
  const savedDb = globalThis.__bookingLocationEnv.DB;
  try {
    globalThis.__bookingLocationEnv.DB = undefined;
    const missingDbFallback = await loadBookingQuotePlaceIds(["fq-loc-0"]);
    assert.equal(missingDbFallback.size, 0);

    globalThis.__bookingLocationEnv.DB = {
      prepare() {
        throw new Error("simulated D1 outage");
      },
    };
    const throwingDbFallback = await loadBookingQuotePlaceIds(["fq-loc-0"]);
    assert.equal(throwingDbFallback.size, 0);
  } finally {
    globalThis.__bookingLocationEnv.DB = savedDb;
  }
});
