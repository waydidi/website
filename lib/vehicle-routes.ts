// Which cars can be sold on which routes.
// Comfort BMW is retired and always stripped. Luxury Minivan (Alphard) is never sold on
// Koh Chang / Koh Kood / Trat island ferry routes (either as origin or destination).

type LatLngPoint = { lat: number; lng: number };
type LatLonPoint = { latitude: number; longitude: number };
export type RoutePoint = LatLonPoint | LatLngPoint;

export type RouteVehicleContext = {
  from?: RoutePoint | null;
  to?: RoutePoint | null;
  areaId?: string | null;
  pickupText?: string | null;
  dropoffText?: string | null;
};

function toLatLng(point?: RoutePoint | null): LatLngPoint | null {
  if (!point) return null;
  const lat = "lat" in point ? point.lat : point.latitude;
  const lng = "lng" in point ? point.lng : point.longitude;
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

function pointInRing(point: LatLngPoint, polygon: readonly LatLngPoint[]): boolean {
  let inside = false;
  for (let current = 0, previous = polygon.length - 1; current < polygon.length; previous = current++) {
    const a = polygon[current];
    const b = polygon[previous];
    const intersects =
      a.lng > point.lng !== b.lng > point.lng &&
      point.lat < ((b.lat - a.lat) * (point.lng - a.lng)) / (b.lng - a.lng || Number.EPSILON) + a.lat;
    if (intersects) inside = !inside;
  }
  return inside;
}

const boxRing = (south: number, north: number, west: number, east: number): readonly LatLngPoint[] => [
  { lat: south, lng: west },
  { lat: south, lng: east },
  { lat: north, lng: east },
  { lat: north, lng: west },
  { lat: south, lng: west },
];

/**
 * Geographic zones covering Koh Chang, Koh Kood, Koh Mak, and Trat mainland island ferry piers / Trat Airport.
 * Strictly disjoint from Ban Phe / Koh Samet (lng <= 101.53), Rayong, Pattaya, and Chanthaburi city.
 */
const KOH_CHANG_KOOD_ZONES: readonly (readonly LatLngPoint[])[] = [
  // Trat mainland ferry piers (Ao Thammachat, Centrepoint, Laem Ngop, Laem Sok), Trat Town & Trat Airport (TDX)
  [
    { lat: 12.325, lng: 102.255 },
    { lat: 12.325, lng: 102.635 },
    { lat: 11.985, lng: 102.635 },
    { lat: 11.985, lng: 102.535 },
    { lat: 12.11, lng: 102.455 },
    { lat: 12.13, lng: 102.38 },
    { lat: 12.13, lng: 102.255 },
    { lat: 12.325, lng: 102.255 },
  ],
  // Koh Chang island & surrounding ferry docks
  boxRing(11.885, 12.18, 102.235, 102.525),
  // Koh Kood island & surrounding piers
  boxRing(11.545, 11.765, 102.475, 102.625),
  // Koh Mak island
  boxRing(11.765, 11.88, 102.425, 102.535),
];

const KOH_CHANG_KOOD_AREA_ID_RE =
  /(?:^|[-_])trat-koh-chang-kood$|(?:^|[-_/])(?:koh[-_ ]?(?:chang|kood|kud|kut|mak)|ao[-_ ]?thammachat|laem[-_ ]?sok|laem[-_ ]?ngop)(?:$|[-_/])/i;

const KOH_CHANG_KOOD_TEXT_RE =
  /\b(?:koh|ko)\s*(?:chang|kood|kud|kut|mak)\b|\b(?:ao\s*thammachat|centrepoint\s*pier|centerpoint\s*pier|laem\s*ngop|laem\s*sok)\b|เกาะช้าง|เกาะกูด|เกาะหมาก|อ่าวธรรมชาติ|แหลมศอก|แหลมงอบ/i;

/** True when a geographic point lies in Koh Chang, Koh Kood, Koh Mak, or Trat island ferry piers. */
export function isKohChangKoodPoint(point?: RoutePoint | null): boolean {
  const ll = toLatLng(point);
  if (!ll) return false;
  return KOH_CHANG_KOOD_ZONES.some((ring) => pointInRing(ll, ring));
}

/** True when a pricing area ID, hourly slug, or route key targets Koh Chang / Koh Kood / Trat islands. */
export function isKohChangKoodAreaId(areaId?: string | null): boolean {
  if (typeof areaId !== "string") return false;
  const trimmed = areaId.trim();
  return trimmed.length > 0 && KOH_CHANG_KOOD_AREA_ID_RE.test(trimmed);
}

/** True when free-text pickup/dropoff or route label references Koh Chang, Koh Kood, Koh Mak, or their piers. */
export function isKohChangKoodText(text?: string | null): boolean {
  if (typeof text !== "string") return false;
  const trimmed = text.trim();
  return trimmed.length > 0 && KOH_CHANG_KOOD_TEXT_RE.test(trimmed);
}

/** True when either origin or destination (by geo coordinates, area ID, or text) is in Koh Chang / Koh Kood. */
export function isKohChangKoodRoute(ctx?: RouteVehicleContext | null): boolean {
  if (!ctx) return false;
  return (
    isKohChangKoodPoint(ctx.from) ||
    isKohChangKoodPoint(ctx.to) ||
    isKohChangKoodAreaId(ctx.areaId) ||
    isKohChangKoodText(ctx.pickupText) ||
    isKohChangKoodText(ctx.dropoffText)
  );
}

/** @deprecated Comfort BMW is retired, so this is always false. Remove once no caller imports it. */
export function bmwAllowed(from: RoutePoint, to: RoutePoint) {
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

/** True when a vehicle class is allowed to be quoted or booked on the given route. */
export function isVehicleAllowedOnRoute(vehicleId: string, ctx?: RouteVehicleContext | null): boolean {
  if (vehicleId === "comfort_bmw") return false;
  if (!ALL_VEHICLES.includes(vehicleId)) return false;
  if (vehicleId === "luxury_minivan" && isKohChangKoodRoute(ctx)) return false;
  return true;
}

/** True when every required car sold on this route has a price. A missing price means the area is not set up yet. */
export function routeHasAllPrices(prices: Record<string, unknown>, from?: RoutePoint, to?: RoutePoint) {
  void from;
  void to;
  return ALL_VEHICLES
    .filter((id) => !OPTIONAL_VEHICLES.has(id))
    .every((id) => Object.hasOwn(prices, id));
}

/**
 * Removes cars that aren't sold from a price list:
 * - always the retired Comfort BMW, even if D1 still prices it;
 * - always Luxury Minivan (Alphard) on Koh Chang / Koh Kood / Trat island routes (origin or destination).
 */
export function limitVehicles<T>(
  prices: Record<string, T>,
  from?: RoutePoint | null,
  to?: RoutePoint | null,
  areaId?: string | null,
): Record<string, T> {
  const rest = { ...prices };
  delete rest.comfort_bmw;
  if (isKohChangKoodRoute({ from, to, areaId })) {
    delete rest.luxury_minivan;
  }
  return rest;
}

/** Whether the transfer results list shows a car: only cars the quote priced; before a quote, every active class. */
export function transferVehicleListed(id: string, quotedPrices: Record<string, unknown> | null | undefined) {
  if (id === "comfort_bmw") return false;
  return quotedPrices ? Object.hasOwn(quotedPrices, id) : ALL_VEHICLES.includes(id);
}
