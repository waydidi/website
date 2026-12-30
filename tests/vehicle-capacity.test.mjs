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

const { VEHICLES, vehicleFits, vehicleFitsForEdit, smallestFittingVehicle, resolveVehicleId, RETIRED_VEHICLE_NAMES } = await vite.ssrLoadModule("/lib/vehicles.ts");
const { CLIENT_VEHICLE_CAPACITY, clientVehicleFits, resolveClientVehicleId, RETIRED_CLIENT_VEHICLE_NAMES } = await vite.ssrLoadModule("/lib/vehicle-catalog.ts");
const { FLEET_CLASSES } = await vite.ssrLoadModule("/lib/seo-landing-data.ts");
const { checkoutInputSchema } = await vite.ssrLoadModule("/lib/booking-validation.ts");

test("every vehicle declares seats and bags and stays aligned with client catalog", () => {
  for (const [id, vehicle] of Object.entries(VEHICLES)) {
    assert.ok(Number.isInteger(vehicle.passengers) && vehicle.passengers > 0, `${id} passengers`);
    assert.ok(Number.isInteger(vehicle.bags) && vehicle.bags >= 0, `${id} bags`);
    assert.equal(CLIENT_VEHICLE_CAPACITY[id].passengers, vehicle.passengers, `${id} client passengers`);
    assert.equal(CLIENT_VEHICLE_CAPACITY[id].bags, vehicle.bags, `${id} client bags`);
  }
  assert.equal(VEHICLES.economy_sedan.passengers, 2);
  assert.equal(VEHICLES.economy_sedan.bags, 2);
  assert.equal(VEHICLES.comfort_sedan.passengers, 3);
  assert.equal(VEHICLES.comfort_sedan.bags, 2);
  assert.deepEqual(Object.keys(VEHICLES), ["economy_sedan", "comfort_sedan", "comfort_suv", "premium_minivan", "luxury_minivan"]);
  assert.equal("comfort_bmw" in VEHICLES, false);
  assert.equal("comfort_bmw" in CLIENT_VEHICLE_CAPACITY, false);
});

test("Economy Sedan carries 1-2 passengers; a third passenger needs a Comfort Sedan", () => {
  assert.equal(vehicleFits("economy_sedan", 2, 2), true);
  assert.equal(vehicleFits("economy_sedan", 3, 1), false);
  assert.equal(clientVehicleFits("economy_sedan", 3, 1), false);
  assert.equal(vehicleFits("comfort_sedan", 3, 2), true);
  assert.equal(vehicleFits("comfort_sedan", 4, 1), false);
});

test("the retired Comfort BMW is never sellable but keeps a display name", () => {
  assert.equal(vehicleFits("comfort_bmw", 1, 1), false);
  assert.equal(clientVehicleFits("comfort_bmw", 1, 1), false);
  assert.equal(resolveVehicleId("comfort_bmw"), null);
  assert.equal(resolveClientVehicleId("Comfort BMW"), null);
  assert.equal(RETIRED_VEHICLE_NAMES.comfort_bmw, "Comfort BMW");
  assert.equal(RETIRED_CLIENT_VEHICLE_NAMES.comfort_bmw, "Comfort BMW");
});

test("admin edits keep an unchanged historic booking editable but never widen it", () => {
  const oldEconomy = { vehicle: "economy_sedan", passengers: 3, luggage: 2 };
  assert.equal(vehicleFitsForEdit("economy_sedan", 3, 2, oldEconomy), true, "3-pax Economy booking stays editable");
  assert.equal(vehicleFitsForEdit("economy_sedan", 4, 2, oldEconomy), false, "cannot grow past the old limit");
  assert.equal(vehicleFitsForEdit("economy_sedan", 3, 3, oldEconomy), false);
  assert.equal(vehicleFitsForEdit("economy_sedan", 3, 1, { vehicle: "comfort_sedan", passengers: 3, luggage: 1 }), false, "switching a booking to Economy needs today's capacity");
  assert.equal(vehicleFitsForEdit("economy_sedan", 3, 1, { vehicle: "economy_sedan", passengers: 2, luggage: 1 }), false, "a 2-pax booking cannot grow to 3");
  const oldBmw = { vehicle: "comfort_bmw", passengers: 2, luggage: 2 };
  assert.equal(vehicleFitsForEdit("comfort_bmw", 2, 2, oldBmw), true, "unchanged BMW booking stays editable");
  assert.equal(vehicleFitsForEdit("comfort_bmw", 2, 2, { vehicle: "Comfort BMW", passengers: 2, luggage: 2 }), true, "historic display-name BMW booking stays editable");
  assert.equal(vehicleFitsForEdit("economy_sedan", 3, 2, { vehicle: "Economy sedan", passengers: 3, luggage: 2 }), true, "historic display-name 3-pax Economy booking stays editable");
  assert.equal(vehicleFitsForEdit("comfort_bmw", 1, 1, oldBmw), true);
  assert.equal(vehicleFitsForEdit("comfort_bmw", 3, 2, oldBmw), false);
  assert.equal(vehicleFitsForEdit("comfort_bmw", 2, 2, { vehicle: "comfort_sedan", passengers: 2, luggage: 2 }), false, "cannot move a booking onto the BMW");
  assert.equal(vehicleFitsForEdit("toString", 1, 1, { vehicle: "toString", passengers: 1, luggage: 1 }), false);
});

test("a vehicle fits a group up to its capacity and not beyond", () => {
  const sedan = VEHICLES.economy_sedan;
  assert.equal(vehicleFits("economy_sedan", sedan.passengers, sedan.bags), true);
  assert.equal(vehicleFits("economy_sedan", sedan.passengers + 1, sedan.bags), false);
  assert.equal(vehicleFits("economy_sedan", sedan.passengers, sedan.bags + 1), false);
});

test("the smallest fitting vehicle is chosen, and none when the group is too large", () => {
  assert.equal(smallestFittingVehicle(2, 2), "economy_sedan");
  assert.equal(smallestFittingVehicle(3, 2), "comfort_sedan");
  assert.equal(smallestFittingVehicle(4, 4), "comfort_suv");
  assert.equal(smallestFittingVehicle(6, 6), "premium_minivan");
  const largest = Math.max(...Object.values(VEHICLES).map((vehicle) => vehicle.passengers));
  assert.equal(smallestFittingVehicle(largest + 1, 0), null);
});

test("the largest vehicle carries the biggest group checkout accepts", () => {
  // Checkout validation caps passengers; some vehicle must carry that many.
  // superRefine wraps the object schema; its fields sit on the inner type.
  const passengerCap = checkoutInputSchema.innerType().shape.passengers.maxValue;
  assert.ok(Number.isInteger(passengerCap));
  assert.ok(smallestFittingVehicle(passengerCap, 0) !== null, `no vehicle carries ${passengerCap} passengers`);
});

const CANONICAL_NAMES = {
  economy_sedan: "Economy Sedan",
  comfort_sedan: "Comfort Sedan",
  comfort_suv: "Comfort SUV",
  premium_minivan: "Premium Minivan",
  luxury_minivan: "Comfort Van",
};

test("server and client vehicle catalogs share the same canonical display names", () => {
  assert.deepEqual(Object.keys(VEHICLES), Object.keys(CLIENT_VEHICLE_CAPACITY));
  for (const id of Object.keys(VEHICLES)) {
    assert.equal(VEHICLES[id].name, CANONICAL_NAMES[id], `${id} server name`);
    assert.equal(CLIENT_VEHICLE_CAPACITY[id].name, VEHICLES[id].name, `${id} name parity`);
  }
  assert.equal(new Set(Object.values(VEHICLES).map((v) => v.name)).size, Object.keys(VEHICLES).length, "names are unique");
});

test("the client catalog carries no prices", () => {
  for (const vehicle of Object.values(CLIENT_VEHICLE_CAPACITY)) {
    assert.deepEqual(Object.keys(vehicle).sort(), ["bags", "name", "passengers"]);
  }
});

for (const [label, resolve] of [["resolveVehicleId", () => resolveVehicleId], ["resolveClientVehicleId", () => resolveClientVehicleId]]) {
  test(`${label} accepts ids, canonical names in any case, and legacy aliases`, () => {
    const fn = resolve();
    for (const [id, name] of Object.entries(CANONICAL_NAMES)) {
      assert.equal(fn(id), id, `${id} id`);
      assert.equal(fn(name), id, `${name} name`);
      assert.equal(fn(name.toUpperCase()), id, `${name} upper case`);
      assert.equal(fn(`  ${name.toLowerCase()}  `), id, `${name} trimmed lower case`);
    }
    assert.equal(fn("Economy sedan"), "economy_sedan");
    assert.equal(fn("Comfort"), "comfort_sedan");
    assert.equal(fn("SUV"), "comfort_suv");
    assert.equal(fn("Minivan"), "premium_minivan");
  });

  test(`${label} resolves the Premium Minivan collision to the Commuter class and rejects unknown text`, () => {
    const fn = resolve();
    // "Premium Minivan" used to name the 4-seat Alphard; it now names the 10-seat Commuter.
    assert.equal(fn("Premium Minivan"), "premium_minivan");
    assert.equal(fn("Comfort Van"), "luxury_minivan");
    assert.equal(fn("Luxury Minivan"), "luxury_minivan");
    for (const bad of ["", "   ", "van", "Alphard", "constructor", "__proto__", "toString", "economy", "Comfort Sedan 2"]) {
      assert.equal(fn(bad), null, JSON.stringify(bad));
    }
  });
}

test("the server and client resolvers agree on every input", () => {
  const inputs = [...Object.keys(VEHICLES), ...Object.values(VEHICLES).map((v) => v.name), "Comfort", "SUV", "Minivan", "Economy sedan", "Premium minivan", "Luxury Minivan", "nope", ""];
  for (const input of inputs) assert.equal(resolveVehicleId(input), resolveClientVehicleId(input), JSON.stringify(input));
});

test("fleet page classes use the same names as the booking catalog", () => {
  for (const [id, name] of Object.entries(CANONICAL_NAMES)) {
    const fleetClass = FLEET_CLASSES.find((c) => c.id === id);
    assert.ok(fleetClass, id);
    assert.ok(fleetClass.title.startsWith(name), `${fleetClass.title} should start with ${name}`);
  }
});
