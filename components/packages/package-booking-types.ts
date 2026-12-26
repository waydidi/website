import { VEHICLES, type VehicleId } from "@/lib/vehicles";

export type PackageCar = {
  id: string;
  name: string;
  seats: number;
  price: number;
};

export type PackageVariant = {
  id: string;
  label: string;
  summary?: string | null;
  durationLabel?: string | null;
  startTimes?: string[];
  prices?: Partial<Record<string, number>>;
  maxPassengers?: number | null;
};

export type PackageAddon = {
  id: string;
  label: string;
  description?: string | null;
  priceThb: number;
  pricingMode: "per_car" | "per_person";
  maxQty: number;
};

export type TripPaymentRail = "payso" | "transfer" | "wise" | "revolut" | "cash";

export type AvailabilityDay = {
  date: string;
  available: boolean;
  reason?: string;
  startTimes: string[];
};

export type AvailabilityResponse = {
  month: string;
  minDate: string;
  days: AvailabilityDay[];
};

export type SelectedAddonInput = {
  id: string;
  qty: number;
};

export type QuotedAddon = {
  id: string;
  label: string;
  qty: number;
  unitPriceThb: number;
  pricingMode: "per_car" | "per_person";
  subtotalThb: number;
};

export type PackageQuoteResponse = {
  ok: boolean;
  errors: string[];
  vehicleTotal?: number;
  addonsTotal?: number;
  total: number;
  feesOnSite: number;
  returnAt: string | null;
  variantId?: string | null;
  variantLabel?: string | null;
  selectedAddons?: QuotedAddon[];
  timeline: { name: string; start: string; end: string }[];
};

export type PackageBookResponse = {
  checkoutUrl: string;
  whatsappUrl?: string | null;
  reference?: string | null;
  paymentMethod?: TripPaymentRail | string;
  paymentStatus?: string | null;
  bookingStatus?: string | null;
  itinerary?: string | null;
};

/** Strictly non-PII draft persisted in sessionStorage (no name, email, phone, address, or prices). */
export type PackageBookingDraft = {
  slug: string;
  date: string;
  startTime: string;
  adults: number;
  children: number;
  variantId: string;
  vehicle: string;
  addons: SelectedAddonInput[];
};

export type WizardStep = 1 | 2 | 3;

export type PaymentRailOption = {
  id: TripPaymentRail;
  label: string;
  description: string;
};

export const PAYMENT_RAIL_OPTIONS: readonly PaymentRailOption[] = [
  {
    id: "payso",
    label: "Pay online (Card / PromptPay)",
    description: "Instant card or PromptPay QR checkout",
  },
  {
    id: "transfer",
    label: "Thai bank transfer / PromptPay",
    description: "Pay via local Thai bank transfer or PromptPay QR",
  },
  {
    id: "wise",
    label: "Wise",
    description: "Confirm via WhatsApp with Wise transfer instructions",
  },
  {
    id: "revolut",
    label: "Revolut",
    description: "Confirm via WhatsApp with Revolut transfer instructions",
  },
  {
    id: "cash",
    label: "Pay in cash at pickup",
    description: "Pay your driver in THB on the day of your trip",
  },
] as const;

export function formatThb(amount: number): string {
  return `THB ${Math.round(amount).toLocaleString("en-US")}`;
}

export function formatDateLabel(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(dt.getTime())) return isoDate;
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

export function resolveEffectiveCars(
  baseCars: readonly PackageCar[],
  variant: PackageVariant | null | undefined,
): PackageCar[] {
  if (!variant?.prices) return [...baseCars];
  const baseById = new Map(baseCars.map((car) => [car.id, car]));
  const resolved: PackageCar[] = [];
  for (const [id, price] of Object.entries(variant.prices)) {
    if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) continue;
    if (!(id in VEHICLES)) continue;
    const spec = VEHICLES[id as VehicleId];
    const base = baseById.get(id);
    resolved.push({
      id,
      price,
      name: base?.name ?? spec.name,
      seats: base?.seats ?? spec.passengers,
    });
  }
  return resolved.length > 0 ? resolved : [...baseCars];
}

export function resolveEffectiveStartTimes(
  baseStartTimes: readonly string[],
  variant: PackageVariant | null | undefined,
  dayInfo: AvailabilityDay | null | undefined,
): string[] {
  if (dayInfo && dayInfo.startTimes.length > 0) return [...dayInfo.startTimes];
  if (variant?.startTimes && variant.startTimes.length > 0) return [...variant.startTimes];
  return [...baseStartTimes];
}

export function lowestStartingPrice(
  baseCars: readonly PackageCar[],
  variants: readonly PackageVariant[],
): number | null {
  const prices: number[] = [];
  for (const car of baseCars) {
    if (car.price > 0) prices.push(car.price);
  }
  for (const variant of variants) {
    for (const [id, p] of Object.entries(variant.prices ?? {})) {
      if (id in VEHICLES && typeof p === "number" && Number.isFinite(p) && p > 0) prices.push(p);
    }
  }
  return prices.length > 0 ? Math.min(...prices) : null;
}

const DRAFT_PREFIX = "waydidi_pkg_draft_v1:";

export function readPackageDraft(slug: string): PackageBookingDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`${DRAFT_PREFIX}${slug}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PackageBookingDraft> | null;
    if (!parsed || parsed.slug !== slug) return null;
    const date = typeof parsed.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date : "";
    const startTime = typeof parsed.startTime === "string" && /^\d{2}:\d{2}$/.test(parsed.startTime) ? parsed.startTime : "";
    const adults = typeof parsed.adults === "number" && Number.isInteger(parsed.adults) ? Math.max(1, Math.min(20, parsed.adults)) : 2;
    const children = typeof parsed.children === "number" && Number.isInteger(parsed.children) ? Math.max(0, Math.min(10, parsed.children)) : 0;
    const variantId = typeof parsed.variantId === "string" ? parsed.variantId.slice(0, 80) : "";
    const vehicle = typeof parsed.vehicle === "string" ? parsed.vehicle.slice(0, 60) : "";
    const addons: SelectedAddonInput[] = Array.isArray(parsed.addons)
      ? parsed.addons
          .filter(
            (a): a is SelectedAddonInput =>
              Boolean(a) &&
              typeof a.id === "string" &&
              a.id.length > 0 &&
              typeof a.qty === "number" &&
              Number.isInteger(a.qty) &&
              a.qty > 0,
          )
          .map((a) => ({ id: a.id.slice(0, 80), qty: Math.min(20, a.qty) }))
      : [];
    return { slug, date, startTime, adults, children, variantId, vehicle, addons };
  } catch {
    return null;
  }
}

export function writePackageDraft(draft: PackageBookingDraft): void {
  if (typeof window === "undefined") return;
  try {
    const safe: PackageBookingDraft = {
      slug: draft.slug,
      date: draft.date,
      startTime: draft.startTime,
      adults: draft.adults,
      children: draft.children,
      variantId: draft.variantId,
      vehicle: draft.vehicle,
      addons: draft.addons.filter((a) => a.qty > 0).map((a) => ({ id: a.id, qty: a.qty })),
    };
    window.sessionStorage.setItem(`${DRAFT_PREFIX}${draft.slug}`, JSON.stringify(safe));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

export function clearPackageDraft(slug: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(`${DRAFT_PREFIX}${slug}`);
  } catch {
    // Ignore storage errors.
  }
}
