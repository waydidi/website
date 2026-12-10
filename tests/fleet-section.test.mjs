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

test("FleetSection preserves Waydidi copy and excludes reference headlines", async () => {
  const src = await readFile(`${root}/components/home/fleet-section.tsx`, "utf8");
  assert.match(src, /id="fleet-heading"/);
  assert.match(src, /Maximum comfort and safety for your trip/);
  assert.match(src, /Licensed vehicles, professional drivers/);
  assert.doesNotMatch(src, /Car Classes/i);
  assert.doesNotMatch(src, /Solo or group transfer/i);
  assert.doesNotMatch(src, /Choose your perfect fit/i);
});

test("FleetSection renders all 6 existing Waydidi vehicles with interactive pills and snap carousel", async () => {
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
  assert.match(src, /\/vehicle-\$\{car\.id\.replace\(\/_\/g, "-"\)\}\.webp/);
  assert.match(src, /aria-pressed=\{isActive\}/);
  assert.match(src, /bg-plum text-white/);
  assert.doesNotMatch(src, /bg-brand text-white/);
  assert.match(src, /bg-brand/);
  assert.match(src, /snap-x snap-mandatory/);
  assert.match(src, /<span className="sr-only">Passengers:<\/span>/);
  assert.match(src, /<span className="sr-only">Bags:<\/span>/);
});