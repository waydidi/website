import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

test("FleetSection is client-safe and imports CLIENT_VEHICLE_CAPACITY instead of VEHICLES", async () => {
  const src = await readFile(`${root}/components/home/fleet-section.tsx`, "utf8");
  assert.match(src, /^"use client";/);
  assert.match(src, /import \{ CLIENT_VEHICLE_CAPACITY, type ClientVehicleId \} from "@\/lib\/vehicle-catalog";/);
  assert.doesNotMatch(src, /from "@\/lib\/vehicles"/);
  assert.match(src, /export function FleetSection\(\)/);
});

test("FleetSection uses the clean 'Our fleets' header only and removes old header chrome and category pills", async () => {
  const src = await readFile(`${root}/components/home/fleet-section.tsx`, "utf8");
  assert.match(src, /id="fleet-heading"/);
  assert.match(src, />\s*Our fleets\s*</);
  assert.match(src, /text-\[26px\] font-semibold leading-\[1\.15\] tracking-\[-\.02em\] text-\[#15161C\] sm:text-\[30px\]/);
  assert.doesNotMatch(src, /Maximum comfort and safety for your trip/i);
  assert.doesNotMatch(src, /Licensed vehicles, professional drivers/i);
  assert.doesNotMatch(src, /bg-brand/);
  assert.doesNotMatch(src, /aria-pressed/);
  assert.doesNotMatch(src, /role="group"/);
  assert.doesNotMatch(src, /activeId|pillsRef|pillRefs|centerPillInBar|lockSyncUntilRef/);
});

test("FleetSection renders all 6 vehicles with HowItWorks-matched card sizing and enlarged car images", async () => {
  const src = await readFile(`${root}/components/home/fleet-section.tsx`, "utf8");
  for (const expected of [
    'id: "economy_sedan", name: "Economy", models: "Toyota Corolla Altis or similar"',
    'id: "comfort_sedan", name: "Comfort", models: "Toyota Camry or similar"',
    'id: "comfort_bmw", name: "Comfort BMW", models: "BMW 3 Series or similar"',
    'id: "comfort_suv", name: "SUV", models: "Toyota Fortuner or similar"',
    'id: "premium_minivan", name: "Minivan", models: "Toyota Commuter or similar"',
    'id: "luxury_minivan", name: "Premium Minivan", models: "Toyota Alphard or similar"',
  ]) {
    assert.ok(src.includes(expected), `Missing vehicle entry: ${expected}`);
  }
  assert.match(src, /max-w-\[1180px\]/);
  assert.match(src, /w-\[78%\] max-w-\[330px\]/);
  assert.match(src, /lg:w-\[calc\(\(100%-3rem\)\/3\)\]/);
  assert.match(src, /aspect-\[16\/13\]/);
  assert.match(src, /max-h-\[172px\].*max-w-\[96%\].*sm:max-h-\[186px\].*lg:max-h-\[210px\]/);
  assert.match(src, /\/vehicle-\$\{car\.id\.replace\(\/_\/g, "-"\)\}\.webp/);
  assert.match(src, /snap-x snap-mandatory/);
  assert.match(src, /<span className="sr-only">Passengers:<\/span>/);
  assert.match(src, /<span className="sr-only">Bags:<\/span>/);
});