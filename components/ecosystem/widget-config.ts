export type WidgetTheme = "light" | "dark";
export type WidgetLang = "en" | "th" | "zh";

export type WidgetHub = {
  id: string;
  label: string;
  region: "Bangkok" | "Phuket" | "Koh Samui" | "Pattaya" | "Hua Hin" | "Krabi";
  shortCode: string;
};

export type WidgetRouteEstimate = {
  originId: string;
  destinationLabel: string;
  durationMinutes: number;
  sedanThb: number;
  suvThb: number;
  vanThb: number;
};

export const WIDGET_HUBS: readonly WidgetHub[] = [
  { id: "bkk", label: "Suvarnabhumi Airport (BKK)", region: "Bangkok", shortCode: "BKK" },
  { id: "dmk", label: "Don Mueang Airport (DMK)", region: "Bangkok", shortCode: "DMK" },
  { id: "hkt", label: "Phuket International Airport (HKT)", region: "Phuket", shortCode: "HKT" },
  { id: "usm", label: "Samui International Airport (USM)", region: "Koh Samui", shortCode: "USM" },
  { id: "bangkok-city", label: "Central Bangkok (Sukhumvit / Riverside)", region: "Bangkok", shortCode: "BKK City" },
  { id: "pattaya", label: "Pattaya & Jomtien Beachfront", region: "Pattaya", shortCode: "Pattaya" },
  { id: "hua-hin", label: "Hua Hin & Cha-am Resorts", region: "Hua Hin", shortCode: "Hua Hin" },
  { id: "kbv", label: "Krabi International Airport (KBV)", region: "Krabi", shortCode: "KBV" },
] as const;

export const WIDGET_DESTINATIONS: readonly WidgetRouteEstimate[] = [
  { originId: "bkk", destinationLabel: "Central Bangkok Hotel (Sukhumvit / Silom)", durationMinutes: 45, sedanThb: 1250, suvThb: 1850, vanThb: 2450 },
  { originId: "bkk", destinationLabel: "Pattaya / Jomtien Resort", durationMinutes: 120, sedanThb: 1850, suvThb: 2450, vanThb: 3150 },
  { originId: "bkk", destinationLabel: "Hua Hin / Cha-am Beachfront", durationMinutes: 185, sedanThb: 2950, suvThb: 3650, vanThb: 4450 },
  { originId: "dmk", destinationLabel: "Central Bangkok Hotel (Siam / Riverside)", durationMinutes: 40, sedanThb: 1250, suvThb: 1850, vanThb: 2450 },
  { originId: "dmk", destinationLabel: "Pattaya Beachfront Hotel", durationMinutes: 135, sedanThb: 1950, suvThb: 2550, vanThb: 3250 },
  { originId: "hkt", destinationLabel: "Patong / Kata / Karon Beach Villa", durationMinutes: 60, sedanThb: 1350, suvThb: 1750, vanThb: 2250 },
  { originId: "hkt", destinationLabel: "Bang Tao / Kamala / Surin Luxury Resort", durationMinutes: 35, sedanThb: 1150, suvThb: 1550, vanThb: 2050 },
  { originId: "hkt", destinationLabel: "Rawai / Nai Harn Private Villa", durationMinutes: 75, sedanThb: 1550, suvThb: 1950, vanThb: 2550 },
  { originId: "usm", destinationLabel: "Bophut / Chaweng / Choeng Mon Villa", durationMinutes: 25, sedanThb: 1050, suvThb: 1450, vanThb: 1950 },
  { originId: "usm", destinationLabel: "Lamai / Lipa Noi / Taling Ngam Resort", durationMinutes: 45, sedanThb: 1350, suvThb: 1750, vanThb: 2350 },
  { originId: "bangkok-city", destinationLabel: "Suvarnabhumi Airport (BKK)", durationMinutes: 45, sedanThb: 1250, suvThb: 1850, vanThb: 2450 },
  { originId: "bangkok-city", destinationLabel: "Hua Hin Resort", durationMinutes: 180, sedanThb: 2900, suvThb: 3600, vanThb: 4350 },
  { originId: "pattaya", destinationLabel: "Suvarnabhumi Airport (BKK)", durationMinutes: 115, sedanThb: 1850, suvThb: 2450, vanThb: 3150 },
  { originId: "hua-hin", destinationLabel: "Suvarnabhumi Airport (BKK)", durationMinutes: 185, sedanThb: 2950, suvThb: 3650, vanThb: 4450 },
  { originId: "kbv", destinationLabel: "Ao Nang / Klong Muang Resort", durationMinutes: 40, sedanThb: 1250, suvThb: 1650, vanThb: 2150 },
] as const;

export type WidgetVehicleTier = {
  id: "economy_sedan" | "comfort_suv" | "premium_minivan";
  label: string;
  seats: number;
  bags: number;
};

export const WIDGET_VEHICLES: readonly WidgetVehicleTier[] = [
  { id: "economy_sedan", label: "Private Sedan", seats: 2, bags: 2 },
  { id: "comfort_suv", label: "Family SUV", seats: 4, bags: 4 },
  { id: "premium_minivan", label: "VIP Minivan", seats: 10, bags: 8 },
] as const;

/** Strictly strips unsafe characters so partner slugs are URL- and attribute-safe. */
export function sanitizePartnerSlug(raw: string | undefined | null): string {
  if (!raw) return "";
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

/** Strips tags/control chars from widget origin strings. */
export function sanitizeWidgetText(raw: string | undefined | null, maxLength = 120): string {
  if (!raw) return "";
  return raw
    .replace(/[<>"'`\r\n\t]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

export function normalizeWidgetTheme(raw: string | undefined | null): WidgetTheme {
  return raw?.trim().toLowerCase() === "dark" ? "dark" : "light";
}

export function normalizeWidgetLang(raw: string | undefined | null): WidgetLang {
  const lowered = raw?.trim().toLowerCase() ?? "";
  if (lowered === "th" || lowered.startsWith("th-")) return "th";
  if (lowered === "zh" || lowered.startsWith("zh-")) return "zh";
  return "en";
}

export function resolveOriginHub(originText: string): WidgetHub {
  const lowered = originText.trim().toLowerCase();
  const matched = WIDGET_HUBS.find(
    (hub) =>
      hub.id === lowered ||
      hub.shortCode.toLowerCase() === lowered ||
      hub.label.toLowerCase() === lowered ||
      hub.region.toLowerCase() === lowered ||
      (lowered.length >= 3 && hub.label.toLowerCase().includes(lowered)),
  );
  return matched ?? WIDGET_HUBS[0];
}

export function routesForOrigin(originId: string): readonly WidgetRouteEstimate[] {
  const filtered = WIDGET_DESTINATIONS.filter((r) => r.originId === originId);
  return filtered.length > 0 ? filtered : WIDGET_DESTINATIONS.slice(0, 3);
}

export function priceForVehicle(route: WidgetRouteEstimate, vehicleId: WidgetVehicleTier["id"]): number {
  if (vehicleId === "comfort_suv") return route.suvThb;
  if (vehicleId === "premium_minivan") return route.vanThb;
  return route.sedanThb;
}

export function buildEmbedUrl(options: {
  partner?: string;
  origin?: string;
  theme?: WidgetTheme;
  lang?: WidgetLang;
  baseUrl?: string;
}): string {
  const base = (options.baseUrl ?? "https://waydidi.com").replace(/\/+$/, "");
  const params = new URLSearchParams();
  const partner = sanitizePartnerSlug(options.partner);
  params.set("partner", partner || "YOUR_CODE");
  const origin = sanitizeWidgetText(options.origin, 100);
  if (origin) params.set("origin", origin);
  params.set("theme", normalizeWidgetTheme(options.theme));
  if (options.lang) {
    const safeLang = normalizeWidgetLang(options.lang);
    if (safeLang !== "en") params.set("lang", safeLang);
  }
  return `${base}/embed/quote?${params.toString()}`;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function buildEmbedIframeSnippet(options: {
  partner?: string;
  origin?: string;
  theme?: WidgetTheme;
  lang?: WidgetLang;
  height?: number;
  baseUrl?: string;
}): string {
  const safeHeight = Number.isFinite(options.height)
    ? Math.max(380, Math.min(820, Math.round(options.height as number)))
    : 500;
  const src = buildEmbedUrl(options);
  return `<iframe src="${escapeHtmlAttr(src)}" title="Waydidi Private Transfer Quote" width="100%" height="${safeHeight}" style="border:0;border-radius:18px;overflow:hidden" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
}

/**
 * Builds the booking handoff URL on Waydidi while preserving partner attribution (`?ref=<partner>`),
 * which triggers Waydidi's 30-day `wd_ref` affiliate cookie in `worker/index.ts`.
 */
export function buildBookingHandoffUrl(options: {
  partner?: string;
  origin: string;
  destination: string;
  pickupDate?: string;
  passengers?: number;
  vehicleId?: WidgetVehicleTier["id"];
  baseUrl?: string;
}): string {
  const base = (options.baseUrl ?? "https://waydidi.com").replace(/\/+$/, "");
  const params = new URLSearchParams();
  const partner = sanitizePartnerSlug(options.partner);
  if (partner) {
    params.set("ref", partner);
  }
  params.set("rebook", "chat");
  const cleanOrigin = sanitizeWidgetText(options.origin, 120);
  const cleanDestination = sanitizeWidgetText(options.destination, 120);
  if (cleanOrigin) params.set("pickup", cleanOrigin);
  if (cleanDestination) params.set("dropoff", cleanDestination);
  if (options.pickupDate && /^\d{4}-\d{2}-\d{2}$/.test(options.pickupDate)) {
    params.set("date", options.pickupDate);
  }
  const pax = Number.isFinite(options.passengers)
    ? Math.max(1, Math.min(10, Math.round(options.passengers as number)))
    : 2;
  params.set("passengers", String(pax));
  if (options.vehicleId) params.set("vehicle", options.vehicleId);
  params.set("utm_source", "embed_widget");
  params.set("utm_medium", "iframe");
  return `${base}/?${params.toString()}`;
}
