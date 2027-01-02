// Which cars can be sold on which routes.
// Comfort BMW is retired and always stripped. Comfort Van (Alphard) is never sold on
// Koh Chang / Koh Kood / Trat island ferry routes or Southern Thailand routes
// (either as origin or destination).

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

const SOUTHERN_THAILAND_AREA_ID_RE =
  /(?:^|[-_/\s])(?:hkt|kbv|usm|urt|hdy|phuket|patong|kata|karon|kamala|bang[-_ ]?tao|mai[-_ ]?khao|rawai|krabi|ao[-_ ]?nang|klong[-_ ]?muang|tub[-_ ]?kaek|khao[-_ ]?lak|phang[-_ ]?nga|surat[-_ ]?thani|(?:koh|ko)[-_ ]?(?:lanta|samui|phangan|tao)|samui|phangan|chumphon|ranong|trang|hat[-_ ]?yai|songkhla|nakhon[-_ ]?si[-_ ]?thammarat|phatthalung|satun|pattani|yala|narathiwat)(?:$|[-_/\s])/i;

const SOUTHERN_THAILAND_TEXT_RE =
  /\b(?:phuket|patong|kata|karon|kamala|bang\s*tao|mai\s*khao|rawai|hkt|krabi|ao\s*nang|klong\s*muang|klong\s*jilad|tub\s*kaek|tubkaek|(?:koh|ko)\s*(?:lanta|samui|phangan|tao)|samui|kbv|khao\s*lak|phang[\s-]?nga|takua\s*pa|rassada\s*pier|surat\s*thani|chumphon|ranong|trang|hat\s*yai|songkhla|nakhon\s*si\s*thammarat|phatthalung|satun|pattani|yala|narathiwat|usm|urt|hdy)\b|ภูเก็ต|ป่าตอง|กะตะ|กะรน|กมลา|บางเทา|ไม้ขาว|ราไวย์|กระบี่|อ่าวนาง|คลองม่วง|ทับแขก|เกาะลันตา|เขาหลัก|พังงา|ตะกั่วป่า|สุราษฎร์ธานี|เกาะสมุย|เกาะพะงัน|เกาะเต่า|ชุมพร|ระนอง|ตรัง|หาดใหญ่|สงขลา|นครศรีธรรมราช|พัทลุง|สตูล|ปัตตานี|ยะลา|นราธิวาส/i;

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

/**
 * True when a geographic point lies in Southern Thailand (strictly south of Hua Hin / Prachuap Khiri Khan
 * and Koh Kood: lat 5.5..10.95, lng 97.5..102.5 — covers Chumphon, Ranong, Surat Thani, Koh Samui/Phangan/Tao,
 * Phang-Nga/Khao Lak, Phuket, Krabi/Ao Nang/Koh Lanta, Trang, Nakhon Si Thammarat, Phatthalung, Songkhla/Hat Yai,
 * Satun, Pattani, Yala, Narathiwat).
 */
export function isSouthernThailandPoint(point?: RoutePoint | null): boolean {
  const ll = toLatLng(point);
  if (!ll) return false;
  return ll.lat >= 5.5 && ll.lat <= 10.95 && ll.lng >= 97.5 && ll.lng <= 102.5;
}

/** True when a pricing area ID, hourly slug, or route key targets Southern Thailand. */
export function isSouthernThailandAreaId(areaId?: string | null): boolean {
  if (typeof areaId !== "string") return false;
  const trimmed = areaId.trim();
  return trimmed.length > 0 && SOUTHERN_THAILAND_AREA_ID_RE.test(trimmed);
}

/** True when free-text pickup/dropoff or route label references Southern Thailand in English or Thai. */
export function isSouthernThailandText(text?: string | null): boolean {
  if (typeof text !== "string") return false;
  const trimmed = text.trim();
  return trimmed.length > 0 && SOUTHERN_THAILAND_TEXT_RE.test(trimmed);
}

/** True when either origin or destination (by geo coordinates, area ID, or text) is in Southern Thailand. */
export function isSouthernThailandRoute(ctx?: RouteVehicleContext | null): boolean {
  if (!ctx) return false;
  return (
    isSouthernThailandPoint(ctx.from) ||
    isSouthernThailandPoint(ctx.to) ||
    isSouthernThailandAreaId(ctx.areaId) ||
    isSouthernThailandText(ctx.pickupText) ||
    isSouthernThailandText(ctx.dropoffText)
  );
}

/** True when Comfort Van (Alphard) is restricted on the route (Koh Chang / Koh Kood or Southern Thailand). */
export function isAlphardRestrictedRoute(ctx?: RouteVehicleContext | null): boolean {
  return isKohChangKoodRoute(ctx) || isSouthernThailandRoute(ctx);
}

/** Region-specific customer error copy when Comfort Van (Alphard) is unavailable on a route. */
export function alphardUnavailableMessage(ctx?: RouteVehicleContext | null): string {
  if (isSouthernThailandRoute(ctx)) {
    return "Comfort Van (Alphard) is not available for Southern Thailand routes. Please choose another vehicle.";
  }
  if (isKohChangKoodRoute(ctx)) {
    return "Comfort Van (Alphard) is not available for Koh Chang or Koh Kood routes. Please choose another vehicle.";
  }
  return "Comfort Van (Alphard) is not available on this route. Please choose another vehicle.";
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
  if (vehicleId === "luxury_minivan" && isAlphardRestrictedRoute(ctx)) return false;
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
 * - always Comfort Van (Alphard) on Koh Chang / Koh Kood / Trat island routes and Southern Thailand routes
 *   (origin or destination).
 */
export function limitVehicles<T>(
  prices: Record<string, T>,
  from?: RoutePoint | null,
  to?: RoutePoint | null,
  areaId?: string | null,
): Record<string, T> {
  const rest = { ...prices };
  delete rest.comfort_bmw;
  if (isAlphardRestrictedRoute({ from, to, areaId })) {
    delete rest.luxury_minivan;
  }
  return rest;
}

/** Whether the transfer results list shows a car: only cars the quote priced; before a quote, every active class. */
export function transferVehicleListed(id: string, quotedPrices: Record<string, unknown> | null | undefined) {
  if (id === "comfort_bmw") return false;
  return quotedPrices ? Object.hasOwn(quotedPrices, id) : ALL_VEHICLES.includes(id);
}
