// Seats and large suitcases per vehicle class. A "bag" is one checked
// suitcase; each comes with a carry-on, matching the passenger panel's
// "sets of bags". These are standard Thai transfer capacities pending
// confirmation from operations: change them here and every card, the
// booking form and checkout follow.
export const VEHICLES = {
  economy_sedan: { name: "Economy Sedan", total: 1250, passengers: 3, bags: 2 },
  comfort_sedan: { name: "Comfort Sedan", total: 1600, passengers: 3, bags: 2 },
  comfort_bmw: { name: "Comfort BMW", total: 1800, passengers: 2, bags: 2 },
  comfort_suv: { name: "Comfort SUV", total: 2200, passengers: 4, bags: 4 },
  premium_minivan: { name: "Premium Minivan", total: 2850, passengers: 10, bags: 8 },
  luxury_minivan: { name: "Luxury Minivan", total: 4500, passengers: 4, bags: 4 },
} as const;

export type VehicleId = keyof typeof VEHICLES;

// Same lookup as `resolveClientVehicleId` in vehicle-catalog.ts, kept dependency-free so this file loads
// natively under node (tests/vehicle-routes.test.mjs). tests/vehicle-capacity.test.mjs asserts both agree.
const LEGACY_VEHICLE_ALIASES: Record<string, VehicleId> = { comfort: "comfort_sedan", suv: "comfort_suv", minivan: "premium_minivan" };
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
  return passengers <= vehicle.passengers && bags <= vehicle.bags;
}

// The smallest class that carries the group, for preselecting a vehicle.
export function smallestFittingVehicle(passengers: number, bags: number): VehicleId | null {
  return (Object.keys(VEHICLES) as VehicleId[]).find((id) => vehicleFits(id, passengers, bags)) ?? null;
}
