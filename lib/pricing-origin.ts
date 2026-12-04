import { pointInPolygon, validPolygon, type Point } from "./geo";

export const ORIGIN_SCOPES = [
  "ANY",
  "BKK_DMK_BIDIR",
  "BKK_DMK",
  "BKK_BIDIR",
  "BKK",
  "DMK_BIDIR",
  "DMK",
] as const;

export type OriginScope = (typeof ORIGIN_SCOPES)[number];

export const ORIGIN_SCOPE_LABELS: Record<OriginScope, string> = {
  ANY: "Any pickup (destination zone only)",
  BKK_DMK_BIDIR: "BKK & DMK Airports ↔ Area (both ways)",
  BKK_DMK: "From BKK & DMK Airports → Area (one-way)",
  BKK_BIDIR: "Suvarnabhumi (BKK) ↔ Area (both ways)",
  BKK: "From Suvarnabhumi (BKK) → Area (one-way)",
  DMK_BIDIR: "Don Mueang (DMK) ↔ Area (both ways)",
  DMK: "From Don Mueang (DMK) → Area (one-way)",
};

export const ORIGIN_SCOPE_SHORT_LABELS: Record<OriginScope, string> = {
  ANY: "Any pickup",
  BKK_DMK_BIDIR: "BKK/DMK ↔ Area",
  BKK_DMK: "BKK/DMK → Area",
  BKK_BIDIR: "BKK ↔ Area",
  BKK: "BKK → Area",
  DMK_BIDIR: "DMK ↔ Area",
  DMK: "DMK → Area",
};

// Radii stay strictly within lib/vehicle-routes.ts (4 km) so Comfort BMW eligibility
// never disagrees with airport-scoped area pricing.
const AIRPORT_ZONES = {
  BKK: { lat: 13.69, lng: 100.7501, radiusKm: 3.0 },
  DMK: { lat: 13.9126, lng: 100.6067, radiusKm: 2.2 },
} as const;

function haversineKm(a: Point, b: Point): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export function isOriginScope(value: unknown): value is OriginScope {
  return (
    typeof value === "string" &&
    (ORIGIN_SCOPES as readonly string[]).includes(value)
  );
}

export function isAirportPoint(point: Point, airport: "BKK" | "DMK"): boolean {
  const zone = AIRPORT_ZONES[airport];
  return haversineKm(point, zone) <= zone.radiusKm;
}

function matchesAirportGroup(
  point: Point,
  group: "BKK" | "DMK" | "BKK_DMK",
): boolean {
  if (group === "BKK") return isAirportPoint(point, "BKK");
  if (group === "DMK") return isAirportPoint(point, "DMK");
  return isAirportPoint(point, "BKK") || isAirportPoint(point, "DMK");
}

function pointInAnyPolygon(point: Point, polygons: Point[][]): boolean {
  return polygons.some(
    (polygon) => validPolygon(polygon) && pointInPolygon(point, polygon),
  );
}

/**
 * Checks whether a route (origin -> destination) matches an area's polygon and origin scope.
 * Non-ANY scopes fail closed when origin is missing or scope is unrecognized.
 */
export function matchesOriginScope(
  originCode: string | null | undefined,
  destination: Point,
  polygons: Point[][],
  origin?: Point | null,
): boolean {
  const scope = originCode || "ANY";
  if (scope === "ANY") {
    return pointInAnyPolygon(destination, polygons);
  }
  if (!origin || !isOriginScope(scope)) {
    return false;
  }
  const bidirectional = scope.endsWith("_BIDIR");
  const airportGroup = (
    bidirectional ? scope.slice(0, -"_BIDIR".length) : scope
  ) as "BKK" | "DMK" | "BKK_DMK";

  if (
    matchesAirportGroup(origin, airportGroup) &&
    pointInAnyPolygon(destination, polygons)
  ) {
    return true;
  }
  if (
    bidirectional &&
    pointInAnyPolygon(origin, polygons) &&
    matchesAirportGroup(destination, airportGroup)
  ) {
    return true;
  }
  return false;
}
