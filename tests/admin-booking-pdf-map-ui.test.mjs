import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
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

const ridesMod = await vite.ssrLoadModule("/components/admin-overview/upcoming-rides.tsx");

test("app/admin/bookings/page.tsx wires quote place IDs, leg location map links (skipping hourly dropoff), and committed-status PDF downloads", async () => {
  const src = await readFile(`${root}/app/admin/bookings/page.tsx`, "utf8");

  assert.match(src, /import\s*\{[\s\S]*bookingLegLocationMeta[\s\S]*loadBookingQuotePlaceIds[\s\S]*\}\s*from\s*"@\/lib\/booking-location-links"/);
  assert.match(src, /loadBookingQuotePlaceIds\(\[\.\.\.activeRows,\s*\.\.\.binRows\]\.map\(\(r\)\s*=>\s*r\.fareQuoteId\)\)/);
  assert.match(src, /bookingLegLocationMeta\(row,\s*leg,\s*row\.fareQuoteId \? quotePlaceIds\.get\(row\.fareQuoteId\) : null\)/);
  assert.match(src, /row\.serviceType === "hourly"[\s\S]*toMapUrl:\s*null/);

  // Desktop pickup & drop-off cells keep title hover tooltips and safe external map links.
  assert.match(src, /title=\{shown\.from\}/);
  assert.match(src, /title=\{shown\.to\}/);
  assert.match(src, /target="_blank"/);
  assert.match(src, /rel="noopener noreferrer"/);
  assert.match(src, /hasExactPin \? "View pin" : "Open map"/);
  assert.match(src, /Open exact pin \(\$\{coords\.lat\.toFixed\(5\)\}, \$\{coords\.lng\.toFixed\(5\)\}\) on Google Maps/);

  // Actions column gates confirmation PDF download to confirmed/completed bookings outside the bin.
  assert.match(
    src,
    /\(row\.status === "confirmed" \|\| row\.status === "completed"\) && <a href=\{`\/api\/admin\/bookings\/\$\{encodeURIComponent\(row\.reference\)\}\/confirmation`\} download aria-label=\{`Download confirmation PDF for \$\{row\.reference\}`\} title="Download confirmation PDF"/,
  );
  assert.match(src, /<FileDown size=\{16\} aria-hidden="true" \/>/);

  // Map metadata passes through to RoundtripPill and BookingCards rides.
  assert.match(src, /fromMapUrl:\s*otherMaps\?\.fromMapUrl \?\? null/);
  assert.match(src, /toMapUrl:\s*otherMaps\?\.toMapUrl \?\? null/);
  assert.match(src, /fromMapUrl:\s*maps\.fromMapUrl,\s*toMapUrl:\s*maps\.toMapUrl/);
});

test("RoundtripPill supports optional leg map links with safe external attributes", async () => {
  const src = await readFile(`${root}/components/bookings-admin/roundtrip-pill.tsx`, "utf8");

  assert.match(src, /fromMapUrl\?:\s*string \| null/);
  assert.match(src, /toMapUrl\?:\s*string \| null/);
  assert.match(src, /fromHasExactPin\?:\s*boolean/);
  assert.match(src, /toHasExactPin\?:\s*boolean/);
  assert.match(src, /target="_blank"/);
  assert.match(src, /rel="noopener noreferrer"/);
  assert.match(src, /hasExactPin \? "View pin" : "Open map"/);
  assert.match(src, /\["From",\s*legLocationValue\(leg\.from,\s*leg\.fromMapUrl,\s*leg\.fromHasExactPin\)\]/);
  assert.match(src, /\["To",\s*legLocationValue\(leg\.to,\s*leg\.toMapUrl,\s*leg\.toHasExactPin\)\]/);
});

test("RideCard renders clickable map links ('View pin' vs 'Open map') and gates PDF download to confirmed/completed rides", () => {
  const baseRide = {
    reference: "WD-MAP01",
    pickupDate: "2026-12-30",
    pickupTime: "09:30",
    pickup: "Unnamed Road, Bang Lamung",
    dropoff: "Suvarnabhumi Airport",
    fromMapUrl: "https://www.google.com/maps/search/?api=1&query=13.07031,100.89446&query_place_id=ChIJ123",
    toMapUrl: "https://www.google.com/maps/search/?api=1&query=Suvarnabhumi%20Airport",
    fromHasExactPin: true,
    toHasExactPin: false,
    name: "Somchai Test",
    vehicle: "comfort_sedan",
    passengers: 2,
    luggage: 2,
    total: 2500,
    paymentStatus: "paid",
    status: "confirmed",
    driver: null,
    driverId: null,
  };

  const confirmedHtml = renderToStaticMarkup(
    React.createElement(ridesMod.RideCard, {
      r: baseRide,
      drivers: [],
      open: true,
      onToggle: () => {},
      onAddDriver: () => {},
      noAssign: true,
    }),
  );

  assert.match(confirmedHtml, /href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=13\.07031,100\.89446&amp;query_place_id=ChIJ123"/);
  assert.match(confirmedHtml, /href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=Suvarnabhumi%20Airport"/);
  assert.match(confirmedHtml, /target="_blank"[^>]*rel="noopener noreferrer"/);
  assert.match(confirmedHtml, />View pin<\/a>/);
  assert.match(confirmedHtml, />Open map<\/a>/);
  assert.match(confirmedHtml, /href="\/api\/admin\/bookings\/WD-MAP01\/confirmation"[^>]*download=""/);

  const completedHtml = renderToStaticMarkup(
    React.createElement(ridesMod.RideCard, {
      r: { ...baseRide, status: "completed" },
      drivers: [],
      open: true,
      onToggle: () => {},
      onAddDriver: () => {},
      noAssign: true,
    }),
  );
  assert.match(completedHtml, /href="\/api\/admin\/bookings\/WD-MAP01\/confirmation"/);

  for (const status of ["pending_payment", "cancelled"]) {
    const blockedHtml = renderToStaticMarkup(
      React.createElement(ridesMod.RideCard, {
        r: { ...baseRide, status },
        drivers: [],
        open: true,
        onToggle: () => {},
        onAddDriver: () => {},
        noAssign: true,
      }),
    );
    assert.doesNotMatch(
      blockedHtml,
      /\/api\/admin\/bookings\/WD-MAP01\/confirmation/,
      `RideCard must omit PDF download link for status=${status}`,
    );
  }
});
