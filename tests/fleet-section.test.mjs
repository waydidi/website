import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  appType: "custom",
  configFile: false,
  root,
  cacheDir: path.join(root, ".wrangler", "vite-test-cache"),
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
});
after(async () => vite.close());

const { CLIENT_VEHICLE_CAPACITY } = await vite.ssrLoadModule("/lib/vehicle-catalog.ts");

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

test("FleetSection renders all 6 vehicles with canonical catalog names and 3:4 portrait sizing scaled +10% (200/227/249px)", async () => {
  const src = await readFile(`${root}/components/home/fleet-section.tsx`, "utf8");
  for (const [id, canonicalName, models] of [
    ["economy_sedan", "Economy Sedan", "Toyota Corolla Altis or similar"],
    ["comfort_sedan", "Comfort Sedan", "Toyota Camry or similar"],
    ["comfort_bmw", "Comfort BMW", "BMW 3 Series or similar"],
    ["comfort_suv", "Comfort SUV", "Toyota Fortuner or similar"],
    ["premium_minivan", "Premium Minivan", "Toyota Commuter or similar"],
    ["luxury_minivan", "Luxury Minivan", "Toyota Alphard or similar"],
  ]) {
    assert.ok(
      src.includes(`id: "${id}", models: "${models}"`),
      `Missing vehicle entry: ${id}`,
    );
    assert.equal(
      CLIENT_VEHICLE_CAPACITY[id].name,
      canonicalName,
      `Expected canonical vehicle name for ${id}`,
    );
  }
  assert.match(src, /const v = CLIENT_VEHICLE_CAPACITY\[car\.id\];/);
  assert.match(src, /alt=\{v\.name\}/);
  assert.match(src, /\{v\.name\}/);
  assert.match(src, /max-w-\[1180px\]/);
  assert.match(src, /aspect-\[3\/4\] w-\[200px\][\s\S]*sm:w-\[227px\] lg:w-\[249px\]/);
  assert.doesNotMatch(src, /w-\[78%\] max-w-\[330px\]/);
  assert.doesNotMatch(src, /lg:w-\[calc\(\(100%-3rem\)\/3\)\]/);
  assert.match(src, /\/vehicle-\$\{car\.id\.replace\(\/_\/g, "-"\)\}\.webp/);
  assert.match(src, /snap-x snap-mandatory/);
  assert.match(src, /<span className="sr-only">Passengers:<\/span>/);
  assert.match(src, /<span className="sr-only">Bags:<\/span>/);
});