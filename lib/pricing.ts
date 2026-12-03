import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { pricingAreas, pricingRules } from "@/db/schema";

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
import { pointInPolygon, validPolygon, type Point } from "./geo";
export { pointInPolygon, validPolygon, type Point };

export async function matchPublishedArea(destination: Point) {
  const areas = await getDb()
    .select()
    .from(pricingAreas)
    .where(eq(pricingAreas.status, "published"))
    .orderBy(desc(pricingAreas.priority));
  for (const area of areas) {
    try {
      const polygons = JSON.parse(
        area.publishedGeometryJson ?? "[]",
      ) as Point[][];
      if (
        polygons.some(
          (polygon) =>
            validPolygon(polygon) && pointInPolygon(destination, polygon),
        )
      )
        return area;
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
        if (
          total <= 0 &&
          OPTIONAL_PRICING_VEHICLES.has(rule.vehicleId as PricingVehicleId)
        ) {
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
