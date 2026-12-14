import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

test("BookingFlow defaults to 4 hours, clamps URL/MCP/draft hours to >= 4, and offers 4-10 hours in DurationPicker", async () => {
  const src = await readFile(`${root}/components/home/booking-flow.tsx`, "utf8");
  assert.match(src, /bookedHours:\s*4,/);
  assert.doesNotMatch(src, /bookedHours:\s*3,/);
  assert.match(src, /bookedHours:\s*Math\.max\(4,\s*draft\.booking\.bookedHours \?\? 4\)/);
  assert.match(src, /bookedHours:\s*mcp\.hours != null \? Math\.max\(4,\s*mcp\.hours\) : current\.bookedHours/);
  assert.match(src, /bookedHours:\s*hourly \? Math\.max\(4,\s*count\("hours",\s*current\.bookedHours\)\) : current\.bookedHours/);
  assert.match(src, /options=\{Array\.from\(\{\s*length:\s*7\s*\},\s*\(_,\s*i\)\s*=>\s*i \+ 4\)\.filter\(\(h\)\s*=>\s*!cityToCity \|\| h >= 6\)\}/);
  assert.doesNotMatch(src, /Array\.from\(\{\s*length:\s*8\s*\},\s*\(_,\s*i\)\s*=>\s*i \+ 3\)/);
});

test("Hourly UI uses explicit city-zone inclusions/exclusions copy and removes legacy unlimited-km wording", async () => {
  const bookingFlow = await readFile(`${root}/components/home/booking-flow.tsx`, "utf8");
  const resultsMap = await readFile(`${root}/components/booking-results-map.tsx`, "utf8");
  const adminHourly = await readFile(`${root}/app/admin/hourly/workspace.tsx`, "utf8");

  const expectedSummary =
    "Fuel &amp; highway tolls included within city zone · Parking, attraction tickets &amp; intercity day trips extra · Price held for 30 minutes";
  const matches = bookingFlow.match(new RegExp(expectedSummary.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) ?? [];
  assert.equal(matches.length, 2, "Expected explicit hourly inclusions copy in both summary pill and vehicle step");
  assert.doesNotMatch(bookingFlow, /Unlimited kilometres/i);

  assert.match(
    resultsMap,
    /Fuel &amp; highway tolls included within city zone · Parking, attraction tickets &amp; intercity day trips extra\./,
  );
  assert.doesNotMatch(resultsMap, /Unlimited kilometres/i);

  assert.match(adminHourly, /\(4 to 10 hours;/);
  assert.doesNotMatch(adminHourly, /\(3 to 10 hours;/);
});
