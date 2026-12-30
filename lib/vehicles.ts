// Seats and large suitcases per vehicle class. A "bag" is one checked
// suitcase; each comes with a carry-on, matching the passenger panel's
// "sets of bags". These are standard Thai transfer capacities pending
// confirmation from operations: change them here and every card, the
// booking form and checkout follow.
export const VEHICLES = {
  economy_sedan: { name: "Economy Sedan", total: 1250, passengers: 2, bags: 2 },
  comfort_sedan: { name: "Comfort Sedan", total: 1600, passengers: 3, bags: 2 },
  comfort_suv: { name: "Comfort SUV", total: 2200, passengers: 4, bags: 4 },
  premium_minivan: { name: "Premium Minivan", total: 2850, passengers: 10, bags: 8 },
  luxury_minivan: { name: "Comfort Van", total: 4500, passengers: 4, bags: 4 },
} as const;

export type VehicleId = keyof typeof VEHICLES;

/** Display names of retired classes, so old bookings still read well. Never sellable. */
export const RETIRED_VEHICLE_NAMES: Record<string, string> = { comfort_bmw: "Comfort BMW" };

// Same lookup as `resolveClientVehicleId` in vehicle-catalog.ts, kept dependency-free so this file loads
// natively under node (tests/vehicle-routes.test.mjs). tests/vehicle-capacity.test.mjs asserts both agree.
const LEGACY_VEHICLE_ALIASES: Record<string, VehicleId> = { comfort: "comfort_sedan", suv: "comfort_suv", minivan: "premium_minivan", "luxury minivan": "luxury_minivan" };
const normaliseVehicleText = (raw: string) => raw.trim().toLowerCase().replace(/[\s_-]+/g, " ");
const VEHICLE_LOOKUP = new Map<string, VehicleId>([
  ...(Object.keys(VEHICLES) as VehicleId[]).flatMap((id) => [
    [normaliseVehicleText(id), id] as const,
    [normaliseVehicleText(VEHICLES[id].name), id] as const,
  ]),
  ...Object.entries(LEGACY_VEHICLE_ALIASES).map(([alias, id]) => [alias, id] as const),
]);

/** A vehicle id, canonical name (any case) or legacy alias ("Comfort", "SUV", "Minivan") to its id. */
export function resolveVehicleId(raw: string): VehicleId | null {
  return typeof raw === "string" ? (VEHICLE_LOOKUP.get(normaliseVehicleText(raw)) ?? null) : null;
}

export function vehicleFits(id: VehicleId, passengers: number, bags: number) {
  const vehicle = VEHICLES[id];
  if (!vehicle) return false;
  return passengers <= vehicle.passengers && bags <= vehicle.bags;
}

// Capacity bookings were sold with before a catalog change. Used only so an admin can still edit the
// flight, time or phone of an old booking whose car or group size no longer passes today's rule.
const LEGACY_CAPACITY: Record<string, { passengers: number; bags: number }> = {
  comfort_bmw: { passengers: 2, bags: 2 },
  economy_sedan: { passengers: 3, bags: 2 },
};

/** Maps a stored booking vehicle (active id, canonical/legacy name, or retired BMW id/name) to its canonical key. */
export function resolveStoredVehicleId(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const active = resolveVehicleId(raw);
  if (active) return active;
  const retiredKey = raw.trim().toLowerCase().replace(/[\s_-]+/g, "_");
  return Object.hasOwn(RETIRED_VEHICLE_NAMES, retiredKey) ? retiredKey : null;
}

/** Admin edit check: today's capacity, or the old capacity when the car is unchanged and the group is not bigger. */
export function vehicleFitsForEdit(
  vehicle: string,
  passengers: number,
  bags: number,
  stored: { vehicle: string; passengers: number; luggage: number },
) {
  if (Object.hasOwn(VEHICLES, vehicle) && vehicleFits(vehicle as VehicleId, passengers, bags)) return true;
  const legacy = LEGACY_CAPACITY[vehicle];
  const storedId = resolveStoredVehicleId(stored.vehicle) ?? stored.vehicle;
  return Boolean(legacy)
    && vehicle === storedId
    && passengers <= stored.passengers && bags <= stored.luggage
    && passengers <= legacy.passengers && bags <= legacy.bags;
}

// The smallest class that carries the group, for preselecting a vehicle.
export function smallestFittingVehicle(passengers: number, bags: number): VehicleId | null {
  return (Object.keys(VEHICLES) as VehicleId[]).find((id) => vehicleFits(id, passengers, bags)) ?? null;
}
