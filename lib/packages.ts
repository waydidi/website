import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { smartTrips, tripPackages } from "@/db/schema";
import { attractionsById, planningData } from "@/lib/attractions";
import { paymentProviderFor } from "@/lib/payments/provider";
import { arrange, inputFromRow, planFor, saveTrip, snapshotTrip, type TripInput } from "@/lib/smart-trips";
import { startTripCheckout, TRIP_PAYMENT_RAILS, type TripPaymentRail } from "@/lib/trip-booking";
import { notifyTripSent } from "@/lib/trip-notify";
import { closedOn, fmt, sessionsOn, type AttractionData } from "@/lib/trip-plan";
import { VEHICLES, type VehicleId } from "@/lib/vehicles";

export { TRIP_PAYMENT_RAILS, type TripPaymentRail };

export type PackageRow = typeof tripPackages.$inferSelect;
export const PACKAGE_KINDS = ["half_day", "full_day", "evening", "multi_day"] as const;
export const KIND_LABEL: Record<(typeof PACKAGE_KINDS)[number], string> = { half_day: "Half day", full_day: "Full day", evening: "Evening", multi_day: "Multi-day" };
export const ADDON_PRICING_MODES = ["per_car", "per_person"] as const;
export type PackageAddonPricingMode = (typeof ADDON_PRICING_MODES)[number];

const json = <T,>(v: string | null | undefined, fallback: T): T => { try { return v ? JSON.parse(v) as T : fallback; } catch { return fallback; } };
const text = (max: number) => z.string().trim().max(max);
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Choose a valid time (HH:MM).");
const vehicleKey = z.enum(Object.keys(VEHICLES) as [string, ...string[]]);
const vehiclePricesSchema = z.record(vehicleKey, z.number().int().min(0).max(1_000_000));

function isValidCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export const packageVariantSchema = z.object({
  id: z.string().trim().regex(/^[a-z0-9-]{1,40}$/, "Use lowercase letters, numbers and dashes for option IDs."),
  label: text(100).min(1),
  summary: text(300).nullable().optional().transform((v) => v || undefined),
  durationLabel: text(60).nullable().optional().transform((v) => v || undefined),
  templateId: z.string().trim().min(1).max(60).nullable().optional().transform((v) => v || undefined),
  startTimes: z.array(time).min(1).max(8).optional(),
  prices: vehiclePricesSchema.optional(),
  maxPassengers: z.number().int().min(1).max(30).nullable().optional().transform((v) => v ?? undefined),
});
export type PackageVariant = z.infer<typeof packageVariantSchema>;

export const packageAddonSchema = z.object({
  id: z.string().trim().regex(/^[a-z0-9-]{1,40}$/, "Use lowercase letters, numbers and dashes for add-on IDs."),
  label: text(100).min(1),
  description: text(240).nullable().optional().transform((v) => v || undefined),
  priceThb: z.number().int().min(0).max(1_000_000),
  pricingMode: z.enum(ADDON_PRICING_MODES),
  maxQty: z.number().int().min(1).max(10),
});
export type PackageAddon = z.infer<typeof packageAddonSchema>;

export const packageSchema = z.object({
  id: z.string().max(60).optional(),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,80}$/, "Use lowercase letters, numbers and dashes for the web address."),
  city: z.string().trim().min(2).max(60),
  templateId: z.string().min(1).max(60),
  name: text(120).min(3),
  kind: z.enum(PACKAGE_KINDS),
  summary: text(400).nullable().optional().transform((v) => v || null),
  highlights: z.array(text(160)).max(10).default([]),
  included: z.array(text(160)).max(12).default([]),
  excluded: z.array(text(160)).max(12).default([]),
  startTimes: z.array(time).min(1, "Add at least one start time.").max(8),
  coverImage: text(500).nullable().optional().transform((v) => v || null),
  prices: vehiclePricesSchema,
  variants: z
    .array(packageVariantSchema)
    .max(12)
    .default([])
    .refine((items) => new Set(items.map((v) => v.id)).size === items.length, "Each package option must have a unique ID."),
  addons: z
    .array(packageAddonSchema)
    .max(20)
    .default([])
    .refine((items) => new Set(items.map((a) => a.id)).size === items.length, "Each add-on must have a unique ID."),
  minNoticeHours: z.number().int().min(0).max(240).default(24),
  published: z.boolean().default(false),
  sortOrder: z.number().int().min(0).max(999).default(0),
});
export type PackageInput = z.infer<typeof packageSchema>;

export function packageView(r: PackageRow) {
  return {
    ...r,
    highlights: json<string[]>(r.highlightsJson, []),
    included: json<string[]>(r.includedJson, []),
    excluded: json<string[]>(r.excludedJson, []),
    startTimes: json<string[]>(r.startTimesJson, []),
    prices: json<Record<string, number>>(r.pricesJson, {}),
    variants: json<PackageVariant[]>(r.variantsJson, []),
    addons: json<PackageAddon[]>(r.addonsJson, []),
  };
}
export type PackageView = ReturnType<typeof packageView>;

export class PackageSelectionError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = "PackageSelectionError";
    this.code = code;
    this.status = status;
  }
}

/** First bookable day (Bangkok time) given the notice period. */
export const earliestDate = (p: PackageView) => new Date(Date.now() + p.minNoticeHours * 3600_000 + 7 * 3600_000).toISOString().slice(0, 10);

/** Lowest positive price across base prices and any variant prices, for "From THB …". */
export const fromPrice = (p: Pick<PackageView, "prices" | "variants">) => {
  const values = [
    ...Object.values(p.prices),
    ...(p.variants ?? []).flatMap((v) => Object.values(v.prices ?? {})),
  ].filter((n) => typeof n === "number" && n > 0);
  return values.length ? Math.min(...values) : null;
};

export async function listPackages(opts: { city?: string; publishedOnly?: boolean } = {}) {
  const rows = await getDb().select().from(tripPackages).where(and(...(opts.city ? [eq(tripPackages.city, opts.city)] : []), ...(opts.publishedOnly ? [eq(tripPackages.published, true)] : [])))
    .orderBy(asc(tripPackages.city), asc(tripPackages.sortOrder), asc(tripPackages.name));
  return rows.map(packageView);
}

export async function packageBySlug(slug: string, publishedOnly = true) {
  const [row] = await getDb().select().from(tripPackages).where(and(eq(tripPackages.slug, slug), ...(publishedOnly ? [eq(tripPackages.published, true)] : []))).limit(1);
  return row ? packageView(row) : null;
}

export async function savePackage(input: PackageInput) {
  const now = new Date().toISOString();
  const normalizedVariants = input.variants.map((v) => ({
    ...v,
    ...(v.startTimes ? { startTimes: [...new Set(v.startTimes)].sort() } : {}),
  }));
  const values = {
    slug: input.slug,
    city: input.city,
    templateId: input.templateId,
    name: input.name,
    kind: input.kind,
    summary: input.summary,
    highlightsJson: JSON.stringify(input.highlights),
    includedJson: JSON.stringify(input.included),
    excludedJson: JSON.stringify(input.excluded),
    startTimesJson: JSON.stringify([...new Set(input.startTimes)].sort()),
    coverImage: input.coverImage,
    pricesJson: JSON.stringify(input.prices),
    variantsJson: JSON.stringify(normalizedVariants),
    addonsJson: JSON.stringify(input.addons),
    minNoticeHours: input.minNoticeHours,
    published: input.published,
    sortOrder: input.sortOrder,
    updatedAt: now,
  };
  if (input.id) { await getDb().update(tripPackages).set(values).where(eq(tripPackages.id, input.id)); return input.id; }
  const id = crypto.randomUUID();
  await getDb().insert(tripPackages).values({ ...values, id, createdAt: now });
  return id;
}

/** The template behind a package plus customer-facing stop details (pitch, photo, length). */
export async function packageStops(p: PackageView) {
  const [tpl] = await getDb().select().from(smartTrips).where(eq(smartTrips.id, p.templateId)).limit(1);
  if (!tpl) return { template: null, stops: [] };
  const input = inputFromRow(tpl);
  const views = await attractionsById(input.stops.map((s) => s.attractionId).filter((x): x is string => Boolean(x)));
  return {
    template: tpl,
    stops: input.stops.filter((s) => !s.skipped).map((s) => {
      const a = s.attractionId ? views[s.attractionId] : undefined;
      return { id: s.id, kind: s.kind, name: a ? (a.customerName || a.name) : s.name, durationMin: s.durationMin, sessionTime: s.sessionTime ?? null,
        pitch: a?.shortLine ?? null, cover: a?.coverImage ?? null, type: a?.category ?? s.kind, openTime: a?.openTime ?? null, closeTime: a?.closeTime ?? null, mealSlots: a?.mealSlots ?? [], published: a?.published ?? true };
    }),
  };
}

export type ResolvedVariant = {
  variant: PackageVariant | null;
  templateId: string;
  startTimes: string[];
  prices: Record<string, number>;
};

export function resolvePackageVariant(p: PackageView, variantId?: string | null): ResolvedVariant {
  const requested = variantId?.trim() || undefined;
  let variant: PackageVariant | null = null;
  if (requested) {
    variant = p.variants.find((v) => v.id === requested) ?? null;
    if (!variant) {
      throw new PackageSelectionError("INVALID_VARIANT", "Selected package option is not available.");
    }
  } else if (p.variants.length > 0) {
    variant = p.variants[0]!;
  }
  const hasVariantPrices = Boolean(variant?.prices && Object.keys(variant.prices).length > 0);
  return {
    variant,
    templateId: variant?.templateId ?? p.templateId,
    startTimes: variant?.startTimes?.length ? variant.startTimes : p.startTimes,
    prices: hasVariantPrices ? variant!.prices! : p.prices,
  };
}

export type SelectedPackageAddon = {
  id: string;
  label: string;
  qty: number;
  unitPriceThb: number;
  pricingMode: PackageAddonPricingMode;
  subtotalThb: number;
};

export function priceSelectedAddons(
  p: PackageView,
  requested: readonly { id: string; qty: number }[] | undefined,
  guests: number,
): { selectedAddons: SelectedPackageAddon[]; addonsTotal: number } {
  if (!requested?.length) return { selectedAddons: [], addonsTotal: 0 };
  const catalog = new Map(p.addons.map((a) => [a.id, a]));
  const seen = new Set<string>();
  const selectedAddons: SelectedPackageAddon[] = [];
  let addonsTotal = 0;
  for (const item of requested) {
    if (seen.has(item.id)) {
      throw new PackageSelectionError("DUPLICATE_ADDON", "Duplicate add-on selected.");
    }
    seen.add(item.id);
    const def = catalog.get(item.id);
    if (!def) {
      throw new PackageSelectionError("INVALID_ADDON", "Selected add-on is not available for this trip.");
    }
    if (!Number.isInteger(item.qty) || item.qty < 1 || item.qty > def.maxQty) {
      throw new PackageSelectionError("INVALID_ADDON_QTY", `${def.label} allows up to ${def.maxQty}.`);
    }
    const subtotalThb =
      def.pricingMode === "per_person" ? def.priceThb * guests * item.qty : def.priceThb * item.qty;
    addonsTotal += subtotalThb;
    selectedAddons.push({
      id: def.id,
      label: def.label,
      qty: item.qty,
      unitPriceThb: def.priceThb,
      pricingMode: def.pricingMode,
      subtotalThb,
    });
  }
  return { selectedAddons, addonsTotal };
}

export type PackageAvailabilityDay = {
  date: string;
  available: boolean;
  reason?: string;
  startTimes: string[];
};

export type PackageMonthAvailability = {
  month: string;
  minDate: string;
  days: PackageAvailabilityDay[];
};

/** Computes per-day Bangkok (+07:00) availability for a month using notice period, variant times, and attraction closures. */
export async function packageMonthAvailability(
  p: PackageView,
  month: string,
  variantId?: string | null,
  nowMs = Date.now(),
): Promise<PackageMonthAvailability> {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) {
    throw new PackageSelectionError("INVALID_MONTH", "Choose a valid month (YYYY-MM).");
  }
  const year = Number(match[1]);
  const monthNum = Number(match[2]);
  if (year < 2020 || year > 2100) {
    throw new PackageSelectionError("INVALID_MONTH", "Month is out of range.");
  }

  const resolved = resolvePackageVariant(p, variantId);
  const [tpl] = await getDb().select().from(smartTrips).where(eq(smartTrips.id, resolved.templateId)).limit(1);
  if (!tpl) throw new Error("NO_TEMPLATE");
  const input = inputFromRow(tpl);
  const activeStops = input.stops.filter((s) => !s.skipped);
  const views = await attractionsById(
    activeStops.map((s) => s.attractionId).filter((x): x is string => Boolean(x)),
  );
  const dataById: Record<string, AttractionData> = Object.fromEntries(
    Object.values(views).map((v) => [v.id, planningData(v)]),
  );

  const cutoffMs = nowMs + p.minNoticeHours * 3600_000;
  const bangkokCutoffDate = new Date(cutoffMs + 7 * 3600_000).toISOString().slice(0, 10);
  const hasStartOnCutoffDay = resolved.startTimes.some(
    (t) => new Date(`${bangkokCutoffDate}T${t}:00+07:00`).getTime() >= cutoffMs,
  );
  const minDate = hasStartOnCutoffDay
    ? bangkokCutoffDate
    : new Date(Date.parse(`${bangkokCutoffDate}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

  const daysInMonth = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  const days: PackageAvailabilityDay[] = [];

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = `${month}-${String(day).padStart(2, "0")}`;
    const validStartTimes = resolved.startTimes.filter(
      (t) => new Date(`${date}T${t}:00+07:00`).getTime() >= cutoffMs,
    );
    if (validStartTimes.length === 0) {
      days.push({
        date,
        available: false,
        reason: `Please book at least ${p.minNoticeHours} hours ahead.`,
        startTimes: [],
      });
      continue;
    }

    let closedReason: string | undefined;
    for (const stop of activeStops) {
      if (!stop.attractionId) continue;
      const attraction = dataById[stop.attractionId];
      if (!attraction) continue;
      if (closedOn(attraction, date)) {
        closedReason = `${attraction.name} is closed on this date.`;
        break;
      }
      if (stop.sessionTime && stop.programId) {
        const program = attraction.programs.find((prog) => prog.id === stop.programId);
        if (program && !sessionsOn(attraction, program, date).includes(stop.sessionTime)) {
          closedReason = `No ${stop.sessionTime} session for ${attraction.name} on this date.`;
          break;
        }
      }
    }

    if (closedReason) {
      days.push({ date, available: false, reason: closedReason, startTimes: [] });
    } else {
      days.push({ date, available: true, startTimes: validStartTimes });
    }
  }

  return { month, minDate, days };
}

export const addonSelectionSchema = z.object({
  id: z.string().trim().min(1).max(40),
  qty: z.number().int().min(1).max(10),
});

export const bookingSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.")
    .refine(isValidCalendarDate, "Choose a valid calendar date."),
  startTime: time,
  pickupText: z.string().trim().min(2, "Enter your hotel or pickup address.").max(300),
  pickupLat: z.number().nullable().default(null),
  pickupLng: z.number().nullable().default(null),
  adults: z.number().int().min(1).max(20),
  children: z.number().int().min(0).max(10),
  vehicle: vehicleKey,
  variantId: z.string().trim().max(40).nullable().optional().transform((v) => v || undefined),
  addons: z.array(addonSelectionSchema).max(20).optional().default([]),
});
export type PackageBooking = z.infer<typeof bookingSchema>;

/** Builds the trip for a customer's date, hotel, option, add-ons, and group, strictly server-priced from D1. */
export async function quotePackage(p: PackageView, b: PackageBooking) {
  if (!isValidCalendarDate(b.date)) {
    throw new PackageSelectionError("INVALID_DATE", "Choose a valid calendar date.");
  }
  const start = new Date(`${b.date}T${b.startTime}:00+07:00`).getTime();
  if (!Number.isFinite(start)) {
    throw new PackageSelectionError("INVALID_DATE", "Choose a valid date and start time.");
  }

  const resolved = resolvePackageVariant(p, b.variantId);
  const guests = b.adults + b.children;
  const { selectedAddons, addonsTotal } = priceSelectedAddons(p, b.addons, guests);

  const [tpl] = await getDb().select().from(smartTrips).where(eq(smartTrips.id, resolved.templateId)).limit(1);
  if (!tpl) throw new Error("NO_TEMPLATE");

  const price = resolved.prices[b.vehicle];
  const errors: string[] = [];
  if (!resolved.startTimes.includes(b.startTime)) errors.push("Choose one of the listed start times.");
  if (!price || price <= 0) errors.push("This car isn't available for this trip. Choose another.");
  const vehicle = VEHICLES[b.vehicle as VehicleId];
  if (vehicle && guests > vehicle.passengers) errors.push(`${vehicle.name} seats ${vehicle.passengers}. Choose a bigger car.`);
  if (resolved.variant?.maxPassengers && guests > resolved.variant.maxPassengers) {
    errors.push(`${resolved.variant.label} allows up to ${resolved.variant.maxPassengers} passengers.`);
  }
  if (start < Date.now() + p.minNoticeHours * 3600_000) errors.push(`Please book at least ${p.minNoticeHours} hours ahead.`);

  const base = inputFromRow(tpl);
  const title = resolved.variant ? `${p.name} — ${resolved.variant.label}`.slice(0, 120) : p.name;
  const draft: TripInput = {
    ...base,
    id: undefined,
    isTemplate: false,
    templateName: null,
    title,
    tripDate: b.date,
    startTime: b.startTime,
    pickupText: b.pickupText,
    pickupLat: b.pickupLat,
    pickupLng: b.pickupLng,
    endText: null,
    endLat: null,
    endLng: null,
    adults: b.adults,
    children: b.children,
    vehicle: b.vehicle,
    transportPrice: price ?? 0,
    discount: 0,
  };
  // Fixed-session stops stay put; the rest re-order for this hotel and day.
  if (draft.pickupLat != null) draft.stops = (await arrange(draft)) as TripInput["stops"];
  const planned = await planFor(draft);
  const closures = planned.plan.problems.filter((x) => x.level === "error").map((x) => x.message);
  const vehicleTotal = planned.total;
  const total = vehicleTotal + addonsTotal;

  return {
    ok: errors.length === 0 && closures.length === 0,
    errors: [...errors, ...closures],
    draft,
    vehicleTotal,
    addonsTotal,
    total,
    fees: planned.fees,
    returnAt: planned.plan.returnAt == null ? null : fmt(planned.plan.returnAt),
    variantId: resolved.variant?.id ?? null,
    variantLabel: resolved.variant?.label ?? null,
    selectedAddons,
    timeline: planned.plan.stops.map((s) => ({ name: s.name, start: fmt(s.start), end: fmt(s.end) })),
  };
}

/** Creates the customer's trip (frozen at today's details) and starts checkout on the chosen payment rail. */
export async function bookPackage(
  p: PackageView,
  b: PackageBooking,
  contact: {
    name: string;
    email: string;
    phone: string;
    language: "en" | "th" | "zh";
    paymentMethod?: TripPaymentRail;
  },
  origin: string,
) {
  const paymentMethod: TripPaymentRail = contact.paymentMethod ?? "transfer";
  const q = await quotePackage(p, b);
  if (!q.ok) return { ok: false as const, status: 409 as const, errors: q.errors };

  // Fail closed for Pay Solutions before inserting smart_trips when disabled.
  if (paymentMethod === "payso" && !paymentProviderFor("payso").enabled) {
    return {
      ok: false as const,
      status: 503 as const,
      errors: ["Online payment is currently unavailable. Please choose bank transfer or cash."],
    };
  }

  const addonSummary = q.selectedAddons.length
    ? `Add-ons: ${q.selectedAddons.map((a) => `${a.label} x${a.qty} (THB ${a.subtotalThb.toLocaleString("en-US")})`).join(", ")}`
    : null;
  const optionNote = q.variantLabel ? `Option: ${q.variantLabel}` : null;
  const noteSuffix = [optionNote, addonSummary].filter(Boolean).join(" · ") || null;

  const saved = await saveTrip(
    {
      ...q.draft,
      transportPrice: q.draft.transportPrice + q.addonsTotal,
      customerName: contact.name,
      customerEmail: contact.email,
      customerPhone: contact.phone,
      language: contact.language,
      notes: noteSuffix,
      title: q.draft.title,
    },
    { name: "Website" },
  );
  const now = new Date().toISOString();
  await getDb().update(smartTrips).set({ packageId: p.id, status: "sent", sentAt: now }).where(eq(smartTrips.id, saved.id));
  const [trip] = await getDb().select().from(smartTrips).where(eq(smartTrips.id, saved.id)).limit(1);
  const { snapshot } = await snapshotTrip(trip, "Website", `Booked from package ${p.slug}`);
  const [fresh] = await getDb().select().from(smartTrips).where(eq(smartTrips.id, saved.id)).limit(1);
  const result = await startTripCheckout([{ trip: fresh, snap: snapshot }], contact, origin, {
    paymentMethod,
    noteSuffix,
  });
  if (!result.ok) {
    return { ok: false as const, status: result.status, errors: [result.error] };
  }
  if (result.alreadyPaid) {
    return { ok: false as const, status: 409 as const, errors: ["This trip is already paid."] };
  }
  // The itinerary link arrives by email too, so the customer can see their day before and after paying.
  await notifyTripSent({ ...fresh, total: snapshot.total }, `${origin}/itinerary/${fresh.token}`, null).catch(() => undefined);
  return {
    ok: true as const,
    checkoutUrl: result.checkoutUrl,
    whatsappUrl: result.whatsappUrl,
    reference: result.reference,
    paymentMethod: result.paymentMethod,
    paymentStatus: result.paymentStatus,
    bookingStatus: result.bookingStatus,
    itinerary: `${origin}/itinerary/${fresh.token}`,
  };
}
