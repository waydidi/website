import { env } from "cloudflare:workers";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { pricingAreas, pricingRules } from "@/db/schema";
import { pointInPolygon, validPolygon, type Point } from "./geo";
import { isVehicleAllowedOnRoute } from "./vehicle-routes";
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

export type PublishedPricingArea = {
  id: string;
  name: string;
  code: string;
  color: string;
  pricingType: string;
  priority: number;
  version: number;
  publishedGeometryJson: string | null;
  updatedAt: string;
  publishedAt: string | null;
};

type PricingRuleRow = {
  areaId: string;
  originCode: string;
  vehicleId: string;
  active: boolean;
  fixedPrice: number | null;
  basePrice: number;
  includedDistanceKm: number;
  extraPricePerKm: number;
};

export type AreaVehiclePrice = {
  total: number;
  basePrice: number;
  distanceSurcharge: number;
};

export type PublishedPricingSnapshot = {
  matchArea: (destination: Point, origin?: Point | null) => PublishedPricingArea | null;
  pricesForArea: (areaId: string, distanceMeters: number) => Record<string, AreaVehiclePrice>;
};

const PUBLISHED_PRICING_TTL_MS = 30_000;

type SnapshotCacheEntry = {
  generation: number;
  expiresAt: number;
  snapshot?: PublishedPricingSnapshot;
  inFlight?: Promise<PublishedPricingSnapshot>;
};

let snapshotCache = new WeakMap<object, SnapshotCacheEntry>();
let snapshotGeneration = 0;

/** Clears the in-isolate published pricing snapshot cache immediately (e.g. after admin pricing saves). */
export function invalidatePublishedPricingCache() {
  snapshotGeneration += 1;
  snapshotCache = new WeakMap<object, SnapshotCacheEntry>();
}

function computePricesForRules(
  rules: readonly Pick<
    PricingRuleRow,
    "vehicleId" | "active" | "fixedPrice" | "basePrice" | "includedDistanceKm" | "extraPricePerKm"
  >[],
  distanceMeters: number,
  areaId?: string,
): Record<string, AreaVehiclePrice> {
  return Object.fromEntries(
    rules
      .filter(
        (rule) =>
          rule.active &&
          VEHICLE_IDS.includes(rule.vehicleId as PricingVehicleId) &&
          isVehicleAllowedOnRoute(rule.vehicleId, { areaId }),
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

function buildPublishedPricingSnapshot(
  areas: readonly PublishedPricingArea[],
  rules: readonly PricingRuleRow[],
): PublishedPricingSnapshot {
  const originByArea = new Map<string, string>();
  const rulesByArea = new Map<string, PricingRuleRow[]>();
  for (const rule of rules) {
    if (!originByArea.has(rule.areaId)) {
      originByArea.set(rule.areaId, rule.originCode || "ANY");
    }
    const list = rulesByArea.get(rule.areaId);
    if (list) list.push(rule);
    else rulesByArea.set(rule.areaId, [rule]);
  }

  const parsedAreas: Array<{
    area: PublishedPricingArea;
    polygons: Point[][];
    originCode: string;
  }> = [];
  for (const area of areas) {
    try {
      const polygons = JSON.parse(
        area.publishedGeometryJson ?? "[]",
      ) as Point[][];
      parsedAreas.push({
        area,
        polygons,
        originCode: originByArea.get(area.id) ?? "ANY",
      });
    } catch {
      continue;
    }
  }

  return {
    matchArea(destination: Point, origin?: Point | null) {
      for (const entry of parsedAreas) {
        if (matchesOriginScope(entry.originCode, destination, entry.polygons, origin)) {
          return entry.area;
        }
      }
      return null;
    },
    pricesForArea(areaId: string, distanceMeters: number) {
      return computePricesForRules(rulesByArea.get(areaId) ?? [], distanceMeters, areaId);
    },
  };
}

async function fetchPublishedPricingSnapshot(): Promise<PublishedPricingSnapshot> {
  const db = getDb();
  const [areas, rules] = await Promise.all([
    db
      .select({
        id: pricingAreas.id,
        name: pricingAreas.name,
        code: pricingAreas.code,
        color: pricingAreas.color,
        pricingType: pricingAreas.pricingType,
        priority: pricingAreas.priority,
        version: pricingAreas.version,
        publishedGeometryJson: pricingAreas.publishedGeometryJson,
        updatedAt: pricingAreas.updatedAt,
        publishedAt: pricingAreas.publishedAt,
      })
      .from(pricingAreas)
      .where(eq(pricingAreas.status, "published"))
      .orderBy(desc(pricingAreas.priority)),
    db
      .select({
        areaId: pricingRules.areaId,
        originCode: pricingRules.originCode,
        vehicleId: pricingRules.vehicleId,
        active: pricingRules.active,
        fixedPrice: pricingRules.fixedPrice,
        basePrice: pricingRules.basePrice,
        includedDistanceKm: pricingRules.includedDistanceKm,
        extraPricePerKm: pricingRules.extraPricePerKm,
      })
      .from(pricingRules),
  ]);
  return buildPublishedPricingSnapshot(areas, rules);
}

/**
 * Loads all published pricing areas (excluding draft geometry) and rules in 2 narrow D1 queries,
 * parses every polygon once, and caches the snapshot in-isolate for 30s per DB binding with
 * in-flight promise deduplication.
 */
export async function loadPublishedPricingSnapshot(
  options?: { bypassCache?: boolean },
): Promise<PublishedPricingSnapshot> {
  if (options?.bypassCache) {
    return fetchPublishedPricingSnapshot();
  }
  const dbKey = (env as unknown as { DB?: unknown }).DB;
  if (!dbKey || typeof dbKey !== "object") {
    return fetchPublishedPricingSnapshot();
  }

  const now = Date.now();
  const existing = snapshotCache.get(dbKey);
  if (existing && existing.generation === snapshotGeneration) {
    if (existing.snapshot && existing.expiresAt > now) {
      return existing.snapshot;
    }
    if (existing.inFlight) {
      return existing.inFlight;
    }
  }

  const generation = snapshotGeneration;
  const cacheMap = snapshotCache;
  const inFlight = fetchPublishedPricingSnapshot()
    .then((snapshot) => {
      if (generation === snapshotGeneration && cacheMap === snapshotCache) {
        cacheMap.set(dbKey, {
          generation,
          expiresAt: Date.now() + PUBLISHED_PRICING_TTL_MS,
          snapshot,
        });
      }
      return snapshot;
    })
    .catch((error) => {
      if (cacheMap.get(dbKey)?.inFlight === inFlight) {
        cacheMap.delete(dbKey);
      }
      throw error;
    });

  cacheMap.set(dbKey, {
    generation,
    expiresAt: 0,
    inFlight,
  });
  return inFlight;
}

export async function matchPublishedArea(
  destination: Point,
  origin?: Point | null,
) {
  const snapshot = await loadPublishedPricingSnapshot({ bypassCache: true });
  return snapshot.matchArea(destination, origin);
}

export async function pricesForArea(areaId: string, distanceMeters: number) {
  const rules = await getDb()
    .select({
      vehicleId: pricingRules.vehicleId,
      active: pricingRules.active,
      fixedPrice: pricingRules.fixedPrice,
      basePrice: pricingRules.basePrice,
      includedDistanceKm: pricingRules.includedDistanceKm,
      extraPricePerKm: pricingRules.extraPricePerKm,
    })
    .from(pricingRules)
    .where(eq(pricingRules.areaId, areaId));
  return computePricesForRules(rules, distanceMeters, areaId);
}
