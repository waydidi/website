import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { pricingAreas, pricingRules } from "@/db/schema";
import { pointInPolygon, validPolygon, type Point } from "./geo";
import {
  ORIGIN_SCOPES,
  ORIGIN_SCOPE_LABELS,
  ORIGIN_SCOPE_SHORT_LABELS,
  isAirportPoint,
  isOriginScope,
  matchesOriginScope,
  type OriginScope,
} from "./pricing-origin";

export {
  ORIGIN_SCOPES,
  ORIGIN_SCOPE_LABELS,
  ORIGIN_SCOPE_SHORT_LABELS,
  isAirportPoint,
  isOriginScope,
  matchesOriginScope,
  pointInPolygon,
  validPolygon,
  type OriginScope,
  type Point,
};

export const VEHICLE_IDS = [
  "economy_sedan",
  "comfort_sedan",
  "comfort_bmw",
  "comfort_suv",
  "premium_minivan",
  "luxury_minivan",
] as const;
export type PricingVehicleId = (typeof VEHICLE_IDS)[number];
/** Newer vehicle classes that stay hidden for an area until the admin enters a positive price. */
export const OPTIONAL_PRICING_VEHICLES = new Set<PricingVehicleId>([
  "comfort_sedan",
  "luxury_minivan",
]);

export async function matchPublishedArea(
  destination: Point,
  origin?: Point | null,
) {
  const db = getDb();
  const [areas, rules] = await Promise.all([
    db
      .select()
      .from(pricingAreas)
      .where(eq(pricingAreas.status, "published"))
      .orderBy(desc(pricingAreas.priority)),
    db
      .select({
        areaId: pricingRules.areaId,
        originCode: pricingRules.originCode,
      })
      .from(pricingRules),
  ]);

  const originByArea = new Map<string, string>();
  for (const rule of rules) {
    if (!originByArea.has(rule.areaId)) {
      originByArea.set(rule.areaId, rule.originCode || "ANY");
    }
  }

  for (const area of areas) {
    try {
      const polygons = JSON.parse(
        area.publishedGeometryJson ?? "[]",
      ) as Point[][];
      const originCode = originByArea.get(area.id) ?? "ANY";
      if (matchesOriginScope(originCode, destination, polygons, origin)) {
        return area;
      }
    } catch {
      continue;
    }
  }
  return null;
}

export async function pricesForArea(areaId: string, distanceMeters: number) {
  const rules = await getDb()
    .select()
    .from(pricingRules)
    .where(eq(pricingRules.areaId, areaId));
  return Object.fromEntries(
    rules
      .filter(
        (rule) =>
          rule.active &&
          VEHICLE_IDS.includes(rule.vehicleId as PricingVehicleId),
      )
      .flatMap((rule) => {
        const excessKm = Math.max(
          0,
          Math.ceil(distanceMeters / 1000 - rule.includedDistanceKm),
        );
        const raw =
          rule.fixedPrice ?? rule.basePrice + excessKm * rule.extraPricePerKm;
        const total = Math.ceil(raw / 50) * 50;
        // Omit disabled / 0-priced vehicle classes so they never leak into quotes or booking lists.
        if (total <= 0) {
          return [];
        }
        return [[
          rule.vehicleId,
          {
            total,
            basePrice: rule.fixedPrice ?? rule.basePrice,
            distanceSurcharge: rule.fixedPrice
              ? 0
              : Math.max(0, raw - rule.basePrice),
          },
        ]];
      }),
  );
}
