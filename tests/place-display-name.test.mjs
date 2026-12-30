import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const rootDir = fileURLToPath(new URL("..", import.meta.url));

const {
  isGenericStreetAddress,
  formatPlaceLabel,
  cleanPricingAreaLabel,
  formatBookingLocationDisplay,
} = await import("../lib/place-display-name.ts");

test("formatPlaceLabel strips Unnamed Road when displayName is present", () => {
  const result = formatPlaceLabel({
    displayName: { text: "Laem Chabang Port" },
    formattedAddress:
      "Unnamed Road, Tambon Thung Suk La, Amphoe Si Racha, Chang Wat Chon Buri 20230, Thailand",
  });
  assert.equal(
    result,
    "Laem Chabang Port, Tambon Thung Suk La, Amphoe Si Racha, Chang Wat Chon Buri 20230, Thailand",
  );
  assert.equal(result.toLowerCase().includes("unnamed road"), false);

  // Plain string displayName & bare "Unnamed Road"
  assert.equal(
    formatPlaceLabel({
      displayName: "Laem Chabang Port",
      formattedAddress: "Unnamed Road",
    }),
    "Laem Chabang Port",
  );
});

test("formatPlaceLabel avoids duplicating displayName when formattedAddress already starts with it", () => {
  const airportAddress =
    "Suvarnabhumi Airport, 999 Moo 1, Nong Prue, Bang Phli District, Samut Prakan 10540, Thailand";
  assert.equal(
    formatPlaceLabel({
      displayName: { text: "Suvarnabhumi Airport" },
      formattedAddress: airportAddress,
    }),
    airportAddress,
  );

  // Case-insensitive match
  assert.equal(
    formatPlaceLabel({
      displayName: "suvarnabhumi airport",
      formattedAddress: airportAddress,
    }),
    airportAddress,
  );
});

test("formatPlaceLabel prefixes normal hotels/resorts and handles fallbacks", () => {
  assert.equal(
    formatPlaceLabel({
      displayName: { text: "Mandarin Oriental, Bangkok" },
      formattedAddress: "48 Oriental Ave, Khwaeng Bang Rak, Bang Rak, Bangkok 10500, Thailand",
    }),
    "Mandarin Oriental, Bangkok, 48 Oriental Ave, Khwaeng Bang Rak, Bang Rak, Bangkok 10500, Thailand",
  );
  assert.equal(
    formatPlaceLabel({ displayName: { text: "BKK Terminal" }, formattedAddress: null }),
    "BKK Terminal",
  );
  assert.equal(
    formatPlaceLabel({ displayName: null, formattedAddress: "123 Sukhumvit Rd, Bangkok" }),
    "123 Sukhumvit Rd, Bangkok",
  );
  assert.equal(formatPlaceLabel({}), "Pickup");
  assert.equal(formatPlaceLabel({ fallback: "Destination" }), "Destination");
});

test("isGenericStreetAddress detects Unnamed Road and Plus Code prefixes without false positives", () => {
  assert.equal(
    isGenericStreetAddress(
      "Unnamed Road, Tambon Thung Suk La, Amphoe Si Racha, Chang Wat Chon Buri 20230, Thailand",
    ),
    true,
  );
  assert.equal(isGenericStreetAddress("unnamed road, Phuket"), true);
  assert.equal(isGenericStreetAddress("3VCC+4Q Tambon Thung Suk La, Chon Buri"), true);
  assert.equal(isGenericStreetAddress("7P523VCC+4Q3, Si Racha, Thailand"), true);
  assert.equal(isGenericStreetAddress("3VCC+4Q"), true);

  assert.equal(isGenericStreetAddress("Suvarnabhumi Airport, 999 Moo 1, Samut Prakan"), false);
  assert.equal(isGenericStreetAddress("48 Oriental Ave, Bang Rak, Bangkok 10500"), false);
  assert.equal(isGenericStreetAddress(""), false);
  assert.equal(isGenericStreetAddress(null), false);
});

test("cleanPricingAreaLabel and formatBookingLocationDisplay handle N69JED generic fallback and non-generic addresses", () => {
  assert.equal(
    cleanPricingAreaLabel("Laem Chabang Cruise Port (Bangkok & Airports)"),
    "Laem Chabang Cruise Port",
  );
  assert.equal(cleanPricingAreaLabel("Pattaya City (Pattaya)"), "Pattaya City");
  assert.equal(cleanPricingAreaLabel("Bangkok Central"), "Bangkok Central");
  assert.equal(cleanPricingAreaLabel("   "), null);
  assert.equal(cleanPricingAreaLabel(null), null);

  // Existing N69JED-style booking: Unnamed Road + pricingArea -> clean primary with raw secondary
  const n69jed = formatBookingLocationDisplay({
    address:
      "Unnamed Road, Tambon Thung Suk La, Amphoe Si Racha, Chang Wat Chon Buri 20230, Thailand",
    pricingArea: "Laem Chabang Cruise Port (Bangkok & Airports)",
  });
  assert.deepEqual(n69jed, {
    primary: "Laem Chabang Cruise Port",
    secondary:
      "Unnamed Road, Tambon Thung Suk La, Amphoe Si Racha, Chang Wat Chon Buri 20230, Thailand",
    isGenericFallback: true,
  });

  // Plus-code generic address with pricing area -> generic fallback
  const plusCode = formatBookingLocationDisplay({
    address: "3VCC+4Q Tambon Thung Suk La, Chon Buri 20230",
    pricingArea: "Laem Chabang Cruise Port (Pattaya)",
  });
  assert.deepEqual(plusCode, {
    primary: "Laem Chabang Cruise Port",
    secondary: "3VCC+4Q Tambon Thung Suk La, Chon Buri 20230",
    isGenericFallback: true,
  });

  // Non-generic address stays untouched
  const normal = formatBookingLocationDisplay({
    address: "Mandarin Oriental, Bangkok, 48 Oriental Ave, Bang Rak, Bangkok 10500",
    pricingArea: "Bangkok Central (Bangkok & Airports)",
  });
  assert.deepEqual(normal, {
    primary: "Mandarin Oriental, Bangkok, 48 Oriental Ave, Bang Rak, Bangkok 10500",
    secondary: null,
    isGenericFallback: false,
  });

  // Generic address without pricing area preserves raw address without crashing
  const genericNoArea = formatBookingLocationDisplay({
    address: "Unnamed Road, Chon Buri",
    pricingArea: null,
  });
  assert.deepEqual(genericNoArea, {
    primary: "Unnamed Road, Chon Buri",
    secondary: null,
    isGenericFallback: false,
  });
});

test("fare-quote and hourly-quote request displayName in X-Goog-FieldMask and format labels with formatPlaceLabel", async () => {
  const fareQuoteSrc = await readFile(path.join(rootDir, "app/api/fare-quote/route.ts"), "utf8");
  const hourlyQuoteSrc = await readFile(path.join(rootDir, "app/api/hourly-quote/route.ts"), "utf8");

  assert.match(fareQuoteSrc, /"X-Goog-FieldMask":\s*"id,displayName,formattedAddress,location"/);
  assert.match(fareQuoteSrc, /import\s*\{[^}]*formatPlaceLabel[^}]*\}\s*from\s*"@\/lib\/place-display-name"/);
  assert.match(fareQuoteSrc, /pickupText:\s*formatPlaceLabel\(/);
  assert.match(fareQuoteSrc, /dropoffText:\s*formatPlaceLabel\(/);

  assert.match(
    hourlyQuoteSrc,
    /"X-Goog-FieldMask":\s*"id,displayName,formattedAddress,location,addressComponents"/,
  );
  assert.match(hourlyQuoteSrc, /import\s*\{[^}]*formatPlaceLabel[^}]*\}\s*from\s*"@\/lib\/place-display-name"/);
  assert.match(hourlyQuoteSrc, /const pickupText = formatPlaceLabel\(/);
  assert.match(hourlyQuoteSrc, /const dropoffText = dropoff \? formatPlaceLabel\(/);
});
