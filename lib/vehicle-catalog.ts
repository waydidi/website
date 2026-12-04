// Client-safe vehicle display and capacity metadata.
// Contains ZERO hardcoded prices — all fares come strictly from D1 API quotes.

export const CLIENT_VEHICLE_CAPACITY = {
  economy_sedan: { name: "Economy sedan", passengers: 2, bags: 2 },
  comfort_sedan: { name: "Comfort", passengers: 2, bags: 2 },
  comfort_bmw: { name: "Comfort BMW", passengers: 2, bags: 2 },
  comfort_suv: { name: "SUV", passengers: 4, bags: 4 },
  premium_minivan: { name: "Minivan", passengers: 10, bags: 8 },
  luxury_minivan: { name: "Premium Minivan", passengers: 4, bags: 4 },
} as const;

export type ClientVehicleId = keyof typeof CLIENT_VEHICLE_CAPACITY;

export function clientVehicleFits(id: ClientVehicleId, passengers: number, bags: number) {
  const vehicle = CLIENT_VEHICLE_CAPACITY[id];
  return passengers <= vehicle.passengers && bags <= vehicle.bags;
}

export function smallestFittingClientVehicle(passengers: number, bags: number): ClientVehicleId | null {
  return (Object.keys(CLIENT_VEHICLE_CAPACITY) as ClientVehicleId[]).find((id) => clientVehicleFits(id, passengers, bags)) ?? null;
}
