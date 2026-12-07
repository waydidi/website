import { pickupTimestamp } from "@/lib/operations-calendar";

export const EXPRESS_SLA_MINUTES = 120;
export const EXPRESS_MIN_LEAD_MINUTES = 30;
export const EXPRESS_ESTIMATED_ASSIGN_MINUTES = 15;

export type ExpressZoneId = "bangkok" | "phuket";

export type ExpressZoneConfig = {
  id: ExpressZoneId;
  label: string;
  airports: readonly string[];
  slaMinutes: number;
  serviceHoursBangkok: { startHour: number; endHour: number; endMinute: number };
  bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number };
  keywords: RegExp;
};

export const EXPRESS_ZONES: Record<ExpressZoneId, ExpressZoneConfig> = {
  bangkok: {
    id: "bangkok",
    label: "Bangkok Metro & Airports",
    airports: ["BKK", "DMK"],
    slaMinutes: EXPRESS_SLA_MINUTES,
    serviceHoursBangkok: { startHour: 5, endHour: 23, endMinute: 30 },
    bounds: { minLat: 13.45, maxLat: 14.08, minLng: 100.25, maxLng: 100.96 },
    keywords:
      /\b(bangkok|suvarnabhumi|don\s*mueang|bkk|dmk|sukhumvit|silom|sathorn|siam|asoke|thonglor|ekkamai|pratunam|riverside|ratchada|ari|chatuchak|nonthaburi|samut\s*prakan|pathum\s*thani)\b|กรุงเทพ|สุวรรณภูมิ|ดอนเมือง/iu,
  },
  phuket: {
    id: "phuket",
    label: "Phuket Island & Airport",
    airports: ["HKT"],
    slaMinutes: EXPRESS_SLA_MINUTES,
    serviceHoursBangkok: { startHour: 5, endHour: 23, endMinute: 30 },
    bounds: { minLat: 7.72, maxLat: 8.24, minLng: 98.24, maxLng: 98.48 },
    keywords:
      /\b(phuket|hkt|patong|kata|karon|kamala|bang\s*tao|surin|rawai|mai\s*khao|laguna|nai\s*harn|nai\s*yang|cape\s*panwa|chalong|thalang|kathu)\b|ภูเก็ต|ป่าตอง/iu,
  },
};

export type ExpressSlaTier =
  | "express_2h"
  | "standard_guaranteed"
  | "overnight_subject_to_fleet"
  | "too_soon"
  | "outside_zone";

export type ExpressSlaEvaluation = {
  eligible: boolean;
  zone: ExpressZoneId | null;
  zoneLabel: string | null;
  slaMinutes: number | null;
  leadMinutes: number;
  tier: ExpressSlaTier;
  dispatchPriority: "urgent_express" | "normal";
  estimatedDriverAssignMinutes: number | null;
  guaranteeCopy: string;
};

export type ExpressSlaInput = {
  pickup: string;
  pickupDate: string;
  pickupTime: string;
  pickupPoint?: { latitude: number; longitude: number } | null;
  vehicleClass?: string | null;
  now?: Date | number;
};

/** Resolves whether a pickup location falls within Bangkok or Phuket Express On-Demand coverage. */
export function detectExpressZone(
  pickup: string,
  point?: { latitude: number; longitude: number } | null,
): ExpressZoneId | null {
  if (point && Number.isFinite(point.latitude) && Number.isFinite(point.longitude)) {
    for (const zone of Object.values(EXPRESS_ZONES)) {
      if (
        point.latitude >= zone.bounds.minLat &&
        point.latitude <= zone.bounds.maxLat &&
        point.longitude >= zone.bounds.minLng &&
        point.longitude <= zone.bounds.maxLng
      ) {
        return zone.id;
      }
    }
  }
  const text = pickup.trim();
  if (!text) return null;
  if (EXPRESS_ZONES.bangkok.keywords.test(text)) return "bangkok";
  if (EXPRESS_ZONES.phuket.keywords.test(text)) return "phuket";
  return null;
}

function bangkokClockMinutes(timestampMs: number): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(timestampMs);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

/**
 * Evaluates whether a transfer qualifies for Waydidi's 2-Hour Express On-Demand SLA
 * in Bangkok or Phuket.
 */
export function evaluateExpressSla(input: ExpressSlaInput): ExpressSlaEvaluation {
  const nowMs =
    typeof input.now === "number"
      ? input.now
      : input.now instanceof Date
        ? input.now.getTime()
        : Date.now();
  const zoneId = detectExpressZone(input.pickup, input.pickupPoint);
  const pickupMs = pickupTimestamp(input.pickupDate, input.pickupTime);
  const leadMinutes = Number.isFinite(pickupMs) ? Math.round((pickupMs - nowMs) / 60_000) : -1;

  if (!zoneId) {
    return {
      eligible: false,
      zone: null,
      zoneLabel: null,
      slaMinutes: null,
      leadMinutes,
      tier: "outside_zone",
      dispatchPriority: "normal",
      estimatedDriverAssignMinutes: null,
      guaranteeCopy: "2-Hour Express SLA applies to Bangkok (BKK/DMK) and Phuket (HKT) pickups.",
    };
  }

  const zone = EXPRESS_ZONES[zoneId];

  if (!Number.isFinite(pickupMs) || leadMinutes < EXPRESS_MIN_LEAD_MINUTES) {
    return {
      eligible: false,
      zone: zone.id,
      zoneLabel: zone.label,
      slaMinutes: null,
      leadMinutes,
      tier: "too_soon",
      dispatchPriority: "normal",
      estimatedDriverAssignMinutes: null,
      guaranteeCopy: `Express pickups in ${zone.label} require at least ${EXPRESS_MIN_LEAD_MINUTES} minutes lead time.`,
    };
  }

  if (leadMinutes <= EXPRESS_SLA_MINUTES) {
    const clockMins = bangkokClockMinutes(pickupMs);
    const startMins = zone.serviceHoursBangkok.startHour * 60;
    const endMins = zone.serviceHoursBangkok.endHour * 60 + zone.serviceHoursBangkok.endMinute;
    const inOperatingHours = clockMins >= startMins && clockMins <= endMins;

    if (!inOperatingHours) {
      return {
        eligible: false,
        zone: zone.id,
        zoneLabel: zone.label,
        slaMinutes: EXPRESS_SLA_MINUTES,
        leadMinutes,
        tier: "overnight_subject_to_fleet",
        dispatchPriority: "urgent_express",
        estimatedDriverAssignMinutes: 25,
        guaranteeCopy: `Overnight express request in ${zone.label} (23:30–05:00 BKK): priority night dispatch active.`,
      };
    }

    return {
      eligible: true,
      zone: zone.id,
      zoneLabel: zone.label,
      slaMinutes: EXPRESS_SLA_MINUTES,
      leadMinutes,
      tier: "express_2h",
      dispatchPriority: "urgent_express",
      estimatedDriverAssignMinutes: EXPRESS_ESTIMATED_ASSIGN_MINUTES,
      guaranteeCopy: `2-Hour Express On-Demand SLA active in ${zone.label}: priority driver match within ${EXPRESS_ESTIMATED_ASSIGN_MINUTES} min.`,
    };
  }

  return {
    eligible: true,
    zone: zone.id,
    zoneLabel: zone.label,
    slaMinutes: EXPRESS_SLA_MINUTES,
    leadMinutes,
    tier: "standard_guaranteed",
    dispatchPriority: "normal",
    estimatedDriverAssignMinutes: null,
    guaranteeCopy: `${zone.label} Express-backed zone: chauffeur confirmed ahead of pickup with 2-hour backup dispatch SLA.`,
  };
}
