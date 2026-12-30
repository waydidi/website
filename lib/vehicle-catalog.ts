// Client-safe vehicle display and capacity metadata.
// Contains ZERO hardcoded prices — all fares come strictly from D1 API quotes.

export const CLIENT_VEHICLE_CAPACITY = {
  economy_sedan: { name: "Economy Sedan", passengers: 2, bags: 2 },
  comfort_sedan: { name: "Comfort Sedan", passengers: 3, bags: 2 },
  comfort_suv: { name: "Comfort SUV", passengers: 4, bags: 4 },
  premium_minivan: { name: "Premium Minivan", passengers: 10, bags: 8 },
  luxury_minivan: { name: "Comfort Van", passengers: 4, bags: 4 },
} as const;

export type ClientVehicleId = keyof typeof CLIENT_VEHICLE_CAPACITY;

/** Display names of retired classes, so old bookings still read well. Never sellable. */
export const RETIRED_CLIENT_VEHICLE_NAMES: Record<string, string> = { comfort_bmw: "Comfort BMW" };

// Names customers and old records used before the canonical names above. Keys are normalised
// (lower case, single spaces). "premium minivan" is NOT here: it is a canonical name now, though
// historic bookings stored it for the Alphard (luxury_minivan); callers that read old rows handle that.
const LEGACY_VEHICLE_ALIASES: Record<string, ClientVehicleId> = {
  "comfort": "comfort_sedan",
  "suv": "comfort_suv",
  "minivan": "premium_minivan",
  "luxury minivan": "luxury_minivan",
};

const normaliseVehicleText = (raw: string) => raw.trim().toLowerCase().replace(/[\s_-]+/g, " ");

const VEHICLE_LOOKUP = new Map<string, ClientVehicleId>([
  ...(Object.keys(CLIENT_VEHICLE_CAPACITY) as ClientVehicleId[]).flatMap((id) => [
    [normaliseVehicleText(id), id] as const,
    [normaliseVehicleText(CLIENT_VEHICLE_CAPACITY[id].name), id] as const,
  ]),
  ...Object.entries(LEGACY_VEHICLE_ALIASES).map(([alias, id]) => [alias, id] as const),
]);

/** A vehicle id, canonical name (any case) or legacy alias to its id; null when it matches none. */
export function resolveClientVehicleId(raw: string): ClientVehicleId | null {
  return typeof raw === "string" ? (VEHICLE_LOOKUP.get(normaliseVehicleText(raw)) ?? null) : null;
}

export function clientVehicleFits(id: ClientVehicleId, passengers: number, bags: number) {
  const vehicle = CLIENT_VEHICLE_CAPACITY[id];
  if (!vehicle) return false;
  return passengers <= vehicle.passengers && bags <= vehicle.bags;
}

export function smallestFittingClientVehicle(passengers: number, bags: number): ClientVehicleId | null {
  return (Object.keys(CLIENT_VEHICLE_CAPACITY) as ClientVehicleId[]).find((id) => clientVehicleFits(id, passengers, bags)) ?? null;
}
