// Which cars can be sold on which routes.
// Every active class is sold everywhere it is priced. Comfort BMW is retired: old D1 price rows may
// still exist, so it is always stripped from a price list and never required.

type Point = { latitude: number; longitude: number };

/** @deprecated Comfort BMW is retired, so this is always false. Remove once no caller imports it. */
export function bmwAllowed(from: Point, to: Point) {
  void from;
  void to;
  return false;
}

/** Every car class. tests/vehicle-routes.test.mjs keeps this equal to VEHICLES. */
export const ALL_VEHICLES = [
  "economy_sedan",
  "comfort_sedan",
  "comfort_suv",
  "premium_minivan",
  "luxury_minivan",
];

/** Optional classes shown automatically whenever an area prices them, without blocking routes that haven't set them yet. */
export const OPTIONAL_VEHICLES = new Set(["comfort_sedan", "luxury_minivan"]);

/** True when every required car sold on this route has a price. A missing price means the area is not set up yet. */
export function routeHasAllPrices(prices: Record<string, unknown>, from?: Point, to?: Point) {
  void from;
  void to;
  return ALL_VEHICLES
    .filter((id) => !OPTIONAL_VEHICLES.has(id))
    .every((id) => Object.hasOwn(prices, id));
}

/** Removes cars that aren't sold from a price list: always the retired Comfort BMW, even if D1 still prices it. */
export function limitVehicles<T>(prices: Record<string, T>, from?: Point, to?: Point): Record<string, T> {
  void from;
  void to;
  const rest = { ...prices };
  delete rest.comfort_bmw;
  return rest;
}

/** Whether the transfer results list shows a car: only cars the quote priced; before a quote, every active class. */
export function transferVehicleListed(id: string, quotedPrices: Record<string, unknown> | null | undefined) {
  if (id === "comfort_bmw") return false;
  return quotedPrices ? Object.hasOwn(quotedPrices, id) : ALL_VEHICLES.includes(id);
}
