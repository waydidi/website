import {
  resolveOriginHub,
  routesForOrigin,
  type WidgetRouteEstimate,
} from "@/components/ecosystem/widget-config";
import { loadPublishedPricingSnapshot, type Point } from "@/lib/pricing";

export type EmbedQuotePriceRoute = WidgetRouteEstimate & {
  source: "live" | "estimate";
};

export type EmbedQuotePricesPayload = {
  ok: true;
  originId: string;
  currency: "THB";
  liveCount: number;
  routes: EmbedQuotePriceRoute[];
};

const ORIGIN_POINTS: Record<string, Point> = {
  bkk: { lat: 13.69, lng: 100.7501 },
  dmk: { lat: 13.9126, lng: 100.6067 },
  hkt: { lat: 8.1132, lng: 98.3169 },
  usm: { lat: 9.5478, lng: 100.0623 },
  "bangkok-city": { lat: 13.7367, lng: 100.5604 },
  pattaya: { lat: 12.9236, lng: 100.8825 },
  "hua-hin": { lat: 12.5684, lng: 99.9577 },
  kbv: { lat: 8.0991, lng: 98.9862 },
};

const CURATED_ROUTE_GEO: Record<string, { destination: Point; distanceMeters: number }> = {
  "bkk|Central Bangkok Hotel (Sukhumvit / Silom)": { destination: { lat: 13.7367, lng: 100.5604 }, distanceMeters: 32_000 },
  "bkk|Pattaya / Jomtien Resort": { destination: { lat: 12.9236, lng: 100.8825 }, distanceMeters: 125_000 },
  "bkk|Hua Hin / Cha-am Beachfront": { destination: { lat: 12.5684, lng: 99.9577 }, distanceMeters: 225_000 },
  "dmk|Central Bangkok Hotel (Siam / Riverside)": { destination: { lat: 13.7466, lng: 100.5347 }, distanceMeters: 25_000 },
  "dmk|Pattaya Beachfront Hotel": { destination: { lat: 12.9236, lng: 100.8825 }, distanceMeters: 155_000 },
  "hkt|Patong / Kata / Karon Beach Villa": { destination: { lat: 7.8966, lng: 98.2965 }, distanceMeters: 40_000 },
  "hkt|Bang Tao / Kamala / Surin Luxury Resort": { destination: { lat: 7.9977, lng: 98.2977 }, distanceMeters: 22_000 },
  "hkt|Rawai / Nai Harn Private Villa": { destination: { lat: 7.7797, lng: 98.3253 }, distanceMeters: 48_000 },
  "usm|Bophut / Chaweng / Choeng Mon Villa": { destination: { lat: 9.5357, lng: 100.062 }, distanceMeters: 6_000 },
  "usm|Lamai / Lipa Noi / Taling Ngam Resort": { destination: { lat: 9.466, lng: 100.0445 }, distanceMeters: 18_000 },
  "bangkok-city|Suvarnabhumi Airport (BKK)": { destination: { lat: 13.69, lng: 100.7501 }, distanceMeters: 32_000 },
  "bangkok-city|Hua Hin Resort": { destination: { lat: 12.5684, lng: 99.9577 }, distanceMeters: 200_000 },
  "pattaya|Suvarnabhumi Airport (BKK)": { destination: { lat: 13.69, lng: 100.7501 }, distanceMeters: 125_000 },
  "hua-hin|Suvarnabhumi Airport (BKK)": { destination: { lat: 13.69, lng: 100.7501 }, distanceMeters: 225_000 },
  "kbv|Ao Nang / Klong Muang Resort": { destination: { lat: 8.0322, lng: 98.8234 }, distanceMeters: 28_000 },
};

export type PricingResolverDeps = {
  matchArea: (destination: Point, origin?: Point | null) => Promise<{ id: string } | null>;
  pricesFor: (areaId: string, distanceMeters: number) => Promise<Record<string, { total: number } | undefined>>;
};

/**
 * Resolve live D1 fares for curated embed widget routes (zero Google Maps API calls),
 * falling back cleanly to static estimates when a pricing area or vehicle class is absent.
 */
export async function resolveEmbedQuotePrices(
  originRaw: string | null | undefined,
  deps?: PricingResolverDeps,
): Promise<EmbedQuotePricesPayload> {
  const hub = resolveOriginHub((originRaw ?? "").trim() || "bkk");
  const baseRoutes = routesForOrigin(hub.id);
  const originPoint = ORIGIN_POINTS[hub.id] ?? null;

  let resolvedDeps: PricingResolverDeps | null = deps ?? null;
  if (!resolvedDeps) {
    try {
      const snapshot = await loadPublishedPricingSnapshot();
      resolvedDeps = {
        matchArea: async (destination, origin) => snapshot.matchArea(destination, origin),
        pricesFor: async (areaId, distanceMeters) => snapshot.pricesForArea(areaId, distanceMeters),
      };
    } catch {
      resolvedDeps = null;
    }
  }

  let liveCount = 0;
  const routes: EmbedQuotePriceRoute[] = await Promise.all(
    baseRoutes.map(async (route) => {
      const geo = CURATED_ROUTE_GEO[`${route.originId}|${route.destinationLabel}`];
      if (!geo || !originPoint || !resolvedDeps) {
        return { ...route, source: "estimate" as const };
      }
      try {
        const area = await resolvedDeps.matchArea(geo.destination, originPoint);
        if (!area) return { ...route, source: "estimate" as const };
        const prices = await resolvedDeps.pricesFor(area.id, geo.distanceMeters);
        const sedan = prices.economy_sedan?.total;
        const suv = prices.comfort_suv?.total;
        const van = prices.premium_minivan?.total;
        if (
          typeof sedan === "number" &&
          sedan > 0 &&
          typeof suv === "number" &&
          suv > 0 &&
          typeof van === "number" &&
          van > 0
        ) {
          liveCount += 1;
          return {
            ...route,
            sedanThb: Math.round(sedan),
            suvThb: Math.round(suv),
            vanThb: Math.round(van),
            source: "live" as const,
          };
        }
      } catch {
        // Never fail the embed widget if D1 pricing is unavailable; fall back to static estimate.
      }
      return { ...route, source: "estimate" as const };
    }),
  );

  return {
    ok: true,
    originId: hub.id,
    currency: "THB",
    liveCount,
    routes,
  };
}
