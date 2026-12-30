import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { hourlyAreaRates, pricingAreas, pricingRules } from "@/db/schema";
import { VEHICLE_IDS, type PricingVehicleId } from "@/lib/pricing";
import { isVehicleAllowedOnRoute } from "@/lib/vehicle-routes";

export type LiveTransferArea = {
  id: string;
  name: string;
  minPriceThb: number;
  minPriceMinor: number;
  vehicleBaseThb: Record<string, number>;
};

export type LiveHourlyArea = {
  slug: string;
  minHourlyRateThb: number;
  minHourlyRateMinor: number;
  hourlyRateThb: Record<string, number>;
};

export type LivePricingCatalog = {
  source: "d1";
  currency: "THB";
  fetchedAt: string;
  transferAreas: LiveTransferArea[];
  hourlyAreas: LiveHourlyArea[];
};

type AreaRow = {
  id: string;
  name: string;
  pricingType: string;
  priority: number;
};

type RuleRow = {
  areaId: string;
  vehicleId: string;
  basePrice: number;
  fixedPrice: number | null;
};

type HourlyRow = {
  areaSlug: string;
  vehicleId: string;
  hourlyRate: number;
  active: boolean;
  sortOrder: number;
};

export function assembleLivePricingCatalog(
  areas: AreaRow[],
  rules: RuleRow[],
  hourlyRows: HourlyRow[],
  fetchedAt = new Date().toISOString(),
): LivePricingCatalog {
  const rulesByArea = new Map<string, Record<string, number>>();
  for (const r of rules) {
    if (!VEHICLE_IDS.includes(r.vehicleId as PricingVehicleId)) continue;
    if (!isVehicleAllowedOnRoute(r.vehicleId, { areaId: r.areaId })) continue;
    const fare = r.fixedPrice ?? r.basePrice;
    if (!Number.isFinite(fare) || fare <= 0) continue;
    const bucket = rulesByArea.get(r.areaId) ?? {};
    bucket[r.vehicleId] = fare;
    rulesByArea.set(r.areaId, bucket);
  }

  const transferAreas: LiveTransferArea[] = areas
    .filter((a) => a.pricingType !== "manual")
    .flatMap((a) => {
      const vehicleBaseThb = rulesByArea.get(a.id);
      if (!vehicleBaseThb || !Object.keys(vehicleBaseThb).length) return [];
      const minThb = Math.min(...Object.values(vehicleBaseThb));
      return [
        {
          id: a.id,
          name: a.name,
          minPriceThb: minThb,
          minPriceMinor: Math.round(minThb * 100),
          vehicleBaseThb,
        },
      ];
    });

  const inactiveHourlyAreas = new Set<string>();
  const sortOrderByArea = new Map<string, number>();
  for (const row of hourlyRows) {
    if (row.vehicleId === "_area") {
      sortOrderByArea.set(row.areaSlug, row.sortOrder);
      if (!row.active) inactiveHourlyAreas.add(row.areaSlug);
    }
  }

  const hourlyByArea = new Map<string, Record<string, number>>();
  for (const row of hourlyRows) {
    if (row.vehicleId === "_area" || !row.active) continue;
    if (inactiveHourlyAreas.has(row.areaSlug)) continue;
    // Retired classes (e.g. comfort_bmw) are not in VEHICLE_IDS, and route-restricted vehicles (Alphard on Koh Chang / Koh Kood and Southern Thailand) are excluded.
    if (!VEHICLE_IDS.includes(row.vehicleId as PricingVehicleId)) continue;
    if (!isVehicleAllowedOnRoute(row.vehicleId, { areaId: row.areaSlug })) continue;
    if (!Number.isFinite(row.hourlyRate) || row.hourlyRate <= 0) continue;
    const bucket = hourlyByArea.get(row.areaSlug) ?? {};
    bucket[row.vehicleId] = row.hourlyRate;
    hourlyByArea.set(row.areaSlug, bucket);
  }

  const hourlyAreas: LiveHourlyArea[] = Array.from(hourlyByArea.entries())
    .sort(([a], [b]) => (sortOrderByArea.get(a) ?? 999) - (sortOrderByArea.get(b) ?? 999))
    .map(([slug, hourlyRateThb]) => {
      const minHourlyThb = Math.min(...Object.values(hourlyRateThb));
      return {
        slug,
        minHourlyRateThb: minHourlyThb,
        minHourlyRateMinor: Math.round(minHourlyThb * 100),
        hourlyRateThb,
      };
    });

  return {
    source: "d1",
    currency: "THB",
    fetchedAt,
    transferAreas,
    hourlyAreas,
  };
}

/**
 * Live D1-only pricing catalog for published non-manual transfer areas and active hourly areas.
 * Shared by /api/pricing/live and /llms.txt + /llms-full.txt so live fares cannot drift.
 */
export async function fetchLivePricingCatalog(): Promise<LivePricingCatalog> {
  const db = getDb();
  const [areas, rules, hourlyRows] = await Promise.all([
    db
      .select({
        id: pricingAreas.id,
        name: pricingAreas.name,
        pricingType: pricingAreas.pricingType,
        priority: pricingAreas.priority,
      })
      .from(pricingAreas)
      .where(eq(pricingAreas.status, "published"))
      .orderBy(desc(pricingAreas.priority)),
    db
      .select({
        areaId: pricingRules.areaId,
        vehicleId: pricingRules.vehicleId,
        basePrice: pricingRules.basePrice,
        fixedPrice: pricingRules.fixedPrice,
      })
      .from(pricingRules)
      .where(eq(pricingRules.active, true)),
    db
      .select({
        areaSlug: hourlyAreaRates.areaSlug,
        vehicleId: hourlyAreaRates.vehicleId,
        hourlyRate: hourlyAreaRates.hourlyRate,
        active: hourlyAreaRates.active,
        sortOrder: hourlyAreaRates.sortOrder,
      })
      .from(hourlyAreaRates),
  ]);

  return assembleLivePricingCatalog(areas, rules, hourlyRows);
}
