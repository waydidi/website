"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  CarFront,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  MessageCircle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useTurnstile } from "@/components/use-turnstile";
import {
  PAYMENT_RAIL_OPTIONS,
  clearPackageDraft,
  formatDateLabel,
  formatThb,
  lowestStartingPrice,
  readPackageDraft,
  resolveEffectiveCars,
  resolveEffectiveStartTimes,
  writePackageDraft,
  type AvailabilityDay,
  type PackageAddon,
  type PackageBookResponse,
  type PackageCar,
  type PackageQuoteResponse,
  type PackageVariant,
  type TripPaymentRail,
  type WizardStep,
} from "./package-booking-types";
import { PackageBookingWizard, type WizardSelectionState } from "./package-booking-wizard";

export type PackageBookingProps = {
  slug: string;
  packageName?: string;
  startTimes: string[];
  cars: PackageCar[];
  minDate: string;
  variants?: PackageVariant[];
  addons?: PackageAddon[];
  paysoEnabled?: boolean;
};

const EMPTY_VARIANTS: PackageVariant[] = [];
const EMPTY_ADDONS: PackageAddon[] = [];

const fieldClass =
  "min-h-tap w-full rounded-xl border border-slate-200 bg-white px-3.5 text-[15px] text-plum outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/20";

async function postPackage<T>(slug: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`/api/packages/${encodeURIComponent(slug)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
  return data;
}

function submitButtonLabel(rail: TripPaymentRail, total: number, busy: boolean): string {
  if (busy) {
    if (rail === "payso") return "Opening payment…";
    if (rail === "wise" || rail === "revolut") return "Saving booking…";
    return "Confirming booking…";
  }
  const price = formatThb(total);
  if (rail === "payso") return `Pay ${price} online`;
  if (rail === "transfer") return `Bank transfer · ${price}`;
  if (rail === "wise") return `Book via Wise · ${price}`;
  if (rail === "revolut") return `Book via Revolut · ${price}`;
  return `Book · Pay ${price} at pickup`;
}

/** Adaptive 2/3-step progressive booking wizard + guest direct checkout with Waydidi payment rails & Turnstile. */
export function PackageBooking({
  slug,
  packageName,
  startTimes,
  cars,
  minDate,
  variants = EMPTY_VARIANTS,
  addons = EMPTY_ADDONS,
  paysoEnabled = false,
}: PackageBookingProps) {
  const totalSteps: 2 | 3 = addons.length > 0 ? 3 : 2;
  const startingFrom = useMemo(() => lowestStartingPrice(cars, variants), [cars, variants]);
  const availablePaymentRails = useMemo(
    () =>
      paysoEnabled
        ? PAYMENT_RAIL_OPTIONS
        : PAYMENT_RAIL_OPTIONS.filter((rail) => rail.id !== "payso"),
    [paysoEnabled],
  );

  const [selection, setSelection] = useState<WizardSelectionState>(() => {
    const initialVariant = variants[0] ?? null;
    const initialCars = resolveEffectiveCars(cars, initialVariant);
    const initialTimes = resolveEffectiveStartTimes(startTimes, initialVariant, null);
    return {
      date: "",
      startTime: initialTimes[0] ?? "",
      adults: 2,
      children: 0,
      variantId: initialVariant?.id ?? "",
      vehicle: initialCars[0]?.id ?? "",
      pickupText: "",
      pickupLat: null,
      pickupLng: null,
      addons: [],
    };
  });
  const [hydratedDraft, setHydratedDraft] = useState(false);
  const restoredSlugRef = useRef<string | null>(null);
  const [selectedDayInfo, setSelectedDayInfo] = useState<AvailabilityDay | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<WizardStep>(1);
  const [setupCompleted, setSetupCompleted] = useState(false);

  const [contact, setContact] = useState({ name: "", email: "", phone: "", agree: false });
  const [paymentMethod, setPaymentMethod] = useState<TripPaymentRail>(
    paysoEnabled ? "payso" : "transfer",
  );
  const effectivePaymentMethod: TripPaymentRail =
    !paysoEnabled && paymentMethod === "payso" ? "transfer" : paymentMethod;
  const [quoteState, setQuoteState] = useState<{
    key: string;
    quote: PackageQuoteResponse | null;
    error: string;
  }>({ key: "", quote: null, error: "" });
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [bookedResult, setBookedResult] = useState<PackageBookResponse | null>(null);

  const { widget: turnstileWidget, getToken: getTurnstileToken } = useTurnstile("package-book");

  const activeVariant = useMemo(
    () => variants.find((v) => v.id === selection.variantId) ?? variants[0] ?? null,
    [variants, selection.variantId],
  );

  const effectiveCars = useMemo(
    () => resolveEffectiveCars(cars, activeVariant),
    [cars, activeVariant],
  );

  const effectiveStartTimes = useMemo(
    () => resolveEffectiveStartTimes(startTimes, activeVariant, selectedDayInfo),
    [startTimes, activeVariant, selectedDayInfo],
  );

  // Restore non-PII selection IDs from sessionStorage once per slug after hydration.
  useEffect(() => {
    if (restoredSlugRef.current === slug) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      restoredSlugRef.current = slug;
      const saved = readPackageDraft(slug);
      if (saved) {
        const validVariant = variants.find((v) => v.id === saved.variantId) ?? variants[0] ?? null;
        const validCars = resolveEffectiveCars(cars, validVariant);
        const validTimes = resolveEffectiveStartTimes(startTimes, validVariant, null);
        const addonMap = new Map(addons.map((a) => [a.id, a]));
        const safeAddons = saved.addons
          .filter((a) => addonMap.has(a.id) && a.qty > 0)
          .map((a) => ({
            id: a.id,
            qty: Math.min(addonMap.get(a.id)!.maxQty, a.qty),
          }));

        setSelection((prev) => ({
          ...prev,
          date: saved.date && saved.date >= minDate ? saved.date : prev.date,
          startTime: validTimes.includes(saved.startTime)
            ? saved.startTime
            : validTimes[0] ?? prev.startTime,
          adults: saved.adults,
          children: saved.children,
          variantId: validVariant?.id ?? "",
          vehicle: validCars.some((c) => c.id === saved.vehicle)
            ? saved.vehicle
            : validCars[0]?.id ?? prev.vehicle,
          addons: safeAddons,
        }));
      }
      setHydratedDraft(true);
    });
    return () => {
      active = false;
    };
  }, [slug, minDate, cars, startTimes, variants, addons]);

  // Persist strictly non-PII selection IDs to sessionStorage.
  useEffect(() => {
    if (!hydratedDraft || bookedResult) return;
    writePackageDraft({
      slug,
      date: selection.date,
      startTime: selection.startTime,
      adults: selection.adults,
      children: selection.children,
      variantId: selection.variantId,
      vehicle: selection.vehicle,
      addons: selection.addons,
    });
  }, [
    hydratedDraft,
    bookedResult,
    slug,
    selection.date,
    selection.startTime,
    selection.adults,
    selection.children,
    selection.variantId,
    selection.vehicle,
    selection.addons,
  ]);

  const activeAddons = useMemo(
    () => selection.addons.filter((a) => a.qty > 0),
    [selection.addons],
  );

  const quotePayload = useMemo(
    () => ({
      date: selection.date,
      startTime: selection.startTime,
      pickupText: selection.pickupText.trim(),
      pickupLat: selection.pickupLat,
      pickupLng: selection.pickupLng,
      adults: selection.adults,
      children: selection.children,
      vehicle: selection.vehicle,
      ...(selection.variantId ? { variantId: selection.variantId } : {}),
      ...(activeAddons.length > 0 ? { addons: activeAddons } : {}),
    }),
    [selection, activeAddons],
  );

  const readyForQuote = Boolean(
    selection.date &&
      selection.startTime &&
      selection.pickupText.trim().length >= 2 &&
      selection.vehicle,
  );
  const quoteKey = useMemo(() => JSON.stringify(quotePayload), [quotePayload]);

  // Live debounced server quote check whenever selections change.
  useEffect(() => {
    if (!readyForQuote) return;
    let live = true;
    const controller = new AbortController();

    const timer = setTimeout(() => {
      postPackage<PackageQuoteResponse>(slug, JSON.parse(quoteKey), controller.signal)
        .then((q) => {
          if (!live) return;
          setQuoteState({ key: quoteKey, quote: q, error: "" });
        })
        .catch((err: unknown) => {
          if (!live) return;
          if (err instanceof DOMException && err.name === "AbortError") return;
          const message = err instanceof Error ? err.message : "Could not check availability.";
          setQuoteState({ key: quoteKey, quote: null, error: message });
        });
    }, 350);

    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [quoteKey, readyForQuote, slug]);

  const quoteLoading = readyForQuote && quoteState.key !== quoteKey;
  const quote = readyForQuote && quoteState.key === quoteKey ? quoteState.quote : null;
  const quoteError = readyForQuote && quoteState.key === quoteKey ? quoteState.error : "";

  const updateSelection = useCallback((patch: Partial<WizardSelectionState>) => {
    setSelection((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSelectDate = useCallback(
    (date: string, dayInfo: AvailabilityDay | null) => {
      setSelectedDayInfo(dayInfo);
      setSelection((prev) => {
        const nextTimes = resolveEffectiveStartTimes(startTimes, activeVariant, dayInfo);
        const nextStartTime = nextTimes.includes(prev.startTime)
          ? prev.startTime
          : nextTimes[0] ?? prev.startTime;
        return { ...prev, date, startTime: nextStartTime };
      });
    },
    [startTimes, activeVariant],
  );

  const handleSelectVariant = useCallback(
    (variantId: string) => {
      const nextVariant = variants.find((v) => v.id === variantId) ?? null;
      const nextCars = resolveEffectiveCars(cars, nextVariant);
      const nextTimes = resolveEffectiveStartTimes(startTimes, nextVariant, null);
      setSelectedDayInfo(null);
      setSelection((prev) => ({
        ...prev,
        variantId,
        startTime: nextTimes.includes(prev.startTime)
          ? prev.startTime
          : nextTimes[0] ?? prev.startTime,
        vehicle: nextCars.some((c) => c.id === prev.vehicle)
          ? prev.vehicle
          : nextCars[0]?.id ?? "",
      }));
    },
    [variants, cars, startTimes],
  );

  const handleAddonQtyChange = useCallback((addonId: string, qty: number) => {
    setSelection((prev) => {
      const rest = prev.addons.filter((a) => a.id !== addonId);
      return {
        ...prev,
        addons: qty > 0 ? [...rest, { id: addonId, qty }] : rest,
      };
    });
  }, []);

  const openWizardAt = useCallback((step: WizardStep) => {
    setSubmitError("");
    setWizardStep(step);
    setWizardOpen(true);
  }, []);

  const handleBook = async () => {
    setSubmitError("");
    if (!quote?.ok) {
      setSubmitError("Please resolve the schedule issue before confirming.");
      return;
    }
    if (contact.name.trim().length < 1) {
      setSubmitError("Enter your full name.");
      return;
    }
    if (!contact.email.includes("@")) {
      setSubmitError("Enter a valid email address.");
      return;
    }
    if (contact.phone.trim().length < 5) {
      setSubmitError("Enter a phone or WhatsApp number we can reach on the day.");
      return;
    }
    if (!contact.agree) {
      setSubmitError("Please accept the terms and cancellation policy.");
      return;
    }

    setBusy(true);
    try {
      const turnstileToken = await getTurnstileToken();
      const response = await postPackage<PackageBookResponse>(slug, {
        ...quotePayload,
        action: "book",
        name: contact.name.trim(),
        email: contact.email.trim(),
        phone: contact.phone.trim(),
        language: "en",
        agree: true,
        paymentMethod: effectivePaymentMethod,
        turnstileToken,
      });

      clearPackageDraft(slug);

      if (response.whatsappUrl) {
        setBookedResult(response);
        setBusy(false);
        return;
      }

      if (response.checkoutUrl) {
        window.location.href = response.checkoutUrl;
        return;
      }

      setBookedResult(response);
      setBusy(false);
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : "Could not complete booking.");
      setBusy(false);
    }
  };

  if (!effectiveCars.length && startingFrom === null) {
    return (
      <div className="rounded-[22px] bg-canvas p-5 text-[15px] text-slate-700">
        This trip isn&apos;t bookable online yet. Chat with us to arrange it.
      </div>
    );
  }

  const selectedCar =
    effectiveCars.find((c) => c.id === selection.vehicle) ?? effectiveCars[0] ?? null;
  const totalTravelers = selection.adults + selection.children;
  const selectedAddonDetails = activeAddons
    .map((picked) => {
      const def = addons.find((a) => a.id === picked.id);
      return def ? { ...def, qty: picked.qty } : null;
    })
    .filter((x): x is PackageAddon & { qty: number } => Boolean(x));

  const selectedRailMeta =
    availablePaymentRails.find((r) => r.id === effectivePaymentMethod) ?? availablePaymentRails[0];

  return (
    <>
      <div
        data-testid="package-booking-card"
        className="grid gap-4 rounded-[22px] border border-slate-200 bg-white p-5 shadow-sm"
      >
        {/* Post-booking WhatsApp / reference confirmation handoff (Wise / Revolut) */}
        {bookedResult ? (
          <div className="grid gap-4">
            <div className="flex items-start gap-3 rounded-2xl bg-success-soft p-4 text-success">
              <CheckCircle2 size={22} className="mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <p className="text-[16px] font-black">Booking request saved</p>
                {bookedResult.reference && (
                  <p className="mt-0.5 text-[13.5px] font-bold">
                    Reference: <span className="font-mono">{bookedResult.reference}</span>
                  </p>
                )}
                <p className="mt-1 text-[13px] leading-5 text-emerald-900">
                  Open WhatsApp below to receive payment instructions and confirm your driver.
                </p>
              </div>
            </div>

            {bookedResult.whatsappUrl && (
              <a
                href={bookedResult.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-tap w-full items-center justify-center gap-2 rounded-full bg-[#16A34A] px-5 text-[15px] font-black text-white transition hover:bg-[#15803D]"
              >
                <MessageCircle size={18} aria-hidden="true" />
                Open WhatsApp to complete payment
                <ExternalLink size={15} aria-hidden="true" />
              </a>
            )}

            {bookedResult.checkoutUrl && (
              <a
                href={bookedResult.checkoutUrl}
                className="inline-flex min-h-tap w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-[15px] font-black text-ink transition hover:bg-brand-hover"
              >
                View booking confirmation
                <ArrowRight size={16} aria-hidden="true" />
              </a>
            )}

            {bookedResult.itinerary && (
              <a
                href={bookedResult.itinerary}
                className="inline-flex min-h-tap w-full items-center justify-center rounded-full border border-slate-200 px-5 text-[14px] font-bold text-plum transition hover:bg-canvas"
              >
                View day itinerary
              </a>
            )}
          </div>
        ) : !setupCompleted ? (
          /* 1. Initial Low-Friction Sticky Card */
          <div className="grid gap-4">
            <div>
              <p className="text-[12px] font-extrabold uppercase tracking-[.12em] text-brand-deep">
                Private trip · Direct booking
              </p>
              {startingFrom !== null && (
                <p className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-[14px] font-bold text-slate-500">From</span>
                  <span className="text-[26px] font-black tracking-[-.025em] tabular-nums text-plum">
                    {formatThb(startingFrom)}
                  </span>
                  <span className="text-[14px] font-semibold text-slate-500">per car</span>
                </p>
              )}
            </div>

            <ul className="grid gap-2 rounded-2xl bg-canvas p-3.5 text-[13.5px] font-semibold text-slate-700">
              <li className="flex items-center gap-2">
                <CarFront size={16} className="shrink-0 text-brand-deep" aria-hidden="true" />
                <span>Private car &amp; local driver for your group</span>
              </li>
              <li className="flex items-center gap-2">
                <CalendarDays size={16} className="shrink-0 text-brand-deep" aria-hidden="true" />
                <span>Live opening-hours &amp; schedule check</span>
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck size={16} className="shrink-0 text-brand-deep" aria-hidden="true" />
                <span>Guest checkout — no account needed</span>
              </li>
            </ul>

            {selection.date && (
              <p className="rounded-xl bg-brand-wash px-3.5 py-2 text-[12.5px] font-bold text-brand-deep">
                Saved selection: {formatDateLabel(selection.date)} · {totalTravelers}{" "}
                {totalTravelers === 1 ? "traveler" : "travelers"}
              </p>
            )}

            <button
              type="button"
              data-testid="check-availability-btn"
              onClick={() => openWizardAt(1)}
              className="inline-flex min-h-tap w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-[15.5px] font-black text-ink transition hover:bg-brand-hover"
            >
              <span>Check availability</span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>

            <p className="text-center text-[12.5px] font-medium text-slate-500">
              {totalSteps === 3
                ? "Date, travelers, vehicle & add-ons in 3 quick steps"
                : "Date, travelers & vehicle in 2 quick steps"}
            </p>
          </div>
        ) : (
          /* 3. Populated Sticky Summary & Guest Direct Checkout */
          <div className="grid gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[18px] font-black tracking-[-.02em] text-plum">
                Your private trip
              </h2>
              <button
                type="button"
                onClick={() => openWizardAt(1)}
                className="text-[13px] font-bold text-brand-deep hover:underline"
              >
                Edit all
              </button>
            </div>

            {/* Step-by-step summary cards with direct Edit links */}
            <div className="divide-y divide-slate-200/80 overflow-hidden rounded-2xl border border-slate-200 bg-canvas/70 text-[13.5px]">
              {/* Step 1 summary */}
              <div className="flex items-start justify-between gap-3 p-3.5">
                <div className="min-w-0">
                  <p className="text-[11px] font-extrabold uppercase tracking-[.12em] text-slate-500">
                    1. Date &amp; travelers
                  </p>
                  <p className="mt-0.5 font-extrabold text-plum">
                    {formatDateLabel(selection.date)} · {selection.startTime}
                  </p>
                  <p className="text-slate-600">
                    {selection.adults} {selection.adults === 1 ? "adult" : "adults"}
                    {selection.children > 0
                      ? `, ${selection.children} ${selection.children === 1 ? "child" : "children"}`
                      : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openWizardAt(1)}
                  className="shrink-0 rounded-lg px-2 py-1 text-[13px] font-bold text-brand-deep hover:bg-brand-wash"
                >
                  Edit
                </button>
              </div>

              {/* Step 2 summary */}
              <div className="flex items-start justify-between gap-3 p-3.5">
                <div className="min-w-0">
                  <p className="text-[11px] font-extrabold uppercase tracking-[.12em] text-slate-500">
                    2. Option, pickup &amp; vehicle
                  </p>
                  {activeVariant && (
                    <p className="mt-0.5 font-extrabold text-brand-deep">{activeVariant.label}</p>
                  )}
                  <p className="mt-0.5 truncate font-bold text-plum" title={selection.pickupText}>
                    {selection.pickupText}
                  </p>
                  {selectedCar && (
                    <p className="text-slate-600">
                      {selectedCar.name} · up to {selectedCar.seats} seats
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => openWizardAt(2)}
                  className="shrink-0 rounded-lg px-2 py-1 text-[13px] font-bold text-brand-deep hover:bg-brand-wash"
                >
                  Edit
                </button>
              </div>

              {/* Step 3 summary (only when package has add-ons) */}
              {addons.length > 0 && (
                <div className="flex items-start justify-between gap-3 p-3.5">
                  <div className="min-w-0">
                    <p className="text-[11px] font-extrabold uppercase tracking-[.12em] text-slate-500">
                      3. Add-ons
                    </p>
                    {selectedAddonDetails.length > 0 ? (
                      <ul className="mt-0.5 space-y-0.5 font-bold text-plum">
                        {selectedAddonDetails.map((a) => (
                          <li key={a.id}>
                            {a.qty}× {a.label}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-0.5 text-slate-600">No add-ons selected</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openWizardAt(3)}
                    className="shrink-0 rounded-lg px-2 py-1 text-[13px] font-bold text-brand-deep hover:bg-brand-wash"
                  >
                    Edit
                  </button>
                </div>
              )}
            </div>

            {/* Live Server Total & Timeline */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-[14px]">
              {quoteLoading ? (
                <p className="font-semibold text-slate-600">Updating live quote…</p>
              ) : quoteError ? (
                <p className="flex items-start gap-2 font-semibold text-danger">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{quoteError}</span>
                </p>
              ) : quote ? (
                quote.errors.length > 0 ? (
                  <ul className="space-y-1 font-semibold text-danger">
                    {quote.errors.map((err) => (
                      <li key={err}>{err}</li>
                    ))}
                  </ul>
                ) : (
                  <div className="grid gap-2">
                    <div className="flex items-baseline justify-between gap-3 text-slate-600">
                      <span>{selectedCar?.name ?? "Private vehicle"}</span>
                      <span className="shrink-0 whitespace-nowrap font-bold tabular-nums text-plum">
                        {formatThb(quote.vehicleTotal ?? selectedCar?.price ?? quote.total)}
                      </span>
                    </div>

                    {quote.selectedAddons && quote.selectedAddons.length > 0
                      ? quote.selectedAddons.map((item) => (
                          <div key={item.id} className="flex items-baseline justify-between gap-3 text-slate-600">
                            <span>
                              {item.qty}× {item.label}
                            </span>
                            <span className="shrink-0 whitespace-nowrap font-bold tabular-nums text-plum">
                              {formatThb(item.subtotalThb)}
                            </span>
                          </div>
                        ))
                      : quote.addonsTotal && quote.addonsTotal > 0 ? (
                          <div className="flex items-baseline justify-between gap-3 text-slate-600">
                            <span>Add-ons</span>
                            <span className="shrink-0 whitespace-nowrap font-bold tabular-nums text-plum">
                              {formatThb(quote.addonsTotal)}
                            </span>
                          </div>
                        ) : null}

                    <div className="flex items-baseline justify-between gap-3 border-t border-slate-200 pt-2.5 text-[16.5px] font-black text-plum">
                      <span>Total</span>
                      <span className="shrink-0 whitespace-nowrap tabular-nums">{formatThb(quote.total)}</span>
                    </div>

                    {quote.feesOnSite > 0 && (
                      <p className="text-[12.5px] text-slate-600">
                        Plus {formatThb(quote.feesOnSite)} estimated admission/fees paid on site.
                      </p>
                    )}

                    {quote.timeline.length > 0 && (
                      <details className="group mt-1 rounded-xl bg-canvas px-3 py-2.5 text-[13px]">
                        <summary className="flex cursor-pointer list-none items-center justify-between font-bold text-plum">
                          <span>
                            View day schedule
                            {quote.returnAt ? ` · Back ~${quote.returnAt}` : ""}
                          </span>
                          <ChevronDown
                            size={15}
                            className="text-slate-500 transition group-open:rotate-180"
                            aria-hidden="true"
                          />
                        </summary>
                        <ol className="mt-2.5 space-y-1.5 border-t border-slate-200/80 pt-2">
                          {quote.timeline.map((stop, idx) => (
                            <li
                              key={`${stop.name}-${idx}`}
                              className="flex items-baseline justify-between gap-3"
                            >
                              <span className="text-slate-700">{stop.name}</span>
                              <span className="shrink-0 text-[12px] font-semibold tabular-nums text-slate-500">
                                {stop.start}–{stop.end}
                              </span>
                            </li>
                          ))}
                        </ol>
                      </details>
                    )}
                  </div>
                )
              ) : null}
            </div>

            {/* Guest Direct Checkout Form */}
            {quote?.ok && (
              <div className="grid gap-3.5 border-t border-slate-100 pt-2">
                <p className="text-[13.5px] font-extrabold text-plum">Lead traveler details</p>
                <input
                  className={fieldClass}
                  placeholder="Full name"
                  autoComplete="name"
                  value={contact.name}
                  onChange={(e) => setContact({ ...contact, name: e.target.value })}
                />
                <input
                  className={fieldClass}
                  type="email"
                  placeholder="Email for booking voucher"
                  autoComplete="email"
                  value={contact.email}
                  onChange={(e) => setContact({ ...contact, email: e.target.value })}
                />
                <input
                  className={fieldClass}
                  type="tel"
                  placeholder="Phone or WhatsApp"
                  autoComplete="tel"
                  value={contact.phone}
                  onChange={(e) => setContact({ ...contact, phone: e.target.value })}
                />

                {/* Payment Rail Selector */}
                <fieldset className="grid gap-2 pt-1">
                  <legend className="mb-1 text-[13.5px] font-extrabold text-plum">
                    Payment method
                  </legend>
                  {availablePaymentRails.map((rail) => {
                    const active = effectivePaymentMethod === rail.id;
                    return (
                      <label
                        key={rail.id}
                        className={`flex min-h-tap cursor-pointer items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-[13.5px] transition ${
                          active
                            ? "border-brand bg-brand-wash ring-1 ring-brand"
                            : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                      >
                        <input
                          type="radio"
                          name="package-payment-rail"
                          value={rail.id}
                          checked={active}
                          onChange={() => setPaymentMethod(rail.id)}
                          className="mt-1 size-4 accent-[var(--brand-deep)]"
                        />
                        <span className="min-w-0">
                          <span className="block font-bold text-plum">{rail.label}</span>
                          {active && (
                            <span className="mt-0.5 block text-[12px] text-slate-600">
                              {rail.description}
                            </span>
                          )}
                        </span>
                      </label>
                    );
                  })}
                </fieldset>

                {/* Cloudflare Turnstile */}
                {turnstileWidget}

                <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-5 text-slate-600">
                  <input
                    type="checkbox"
                    checked={contact.agree}
                    onChange={(e) => setContact({ ...contact, agree: e.target.checked })}
                    className="mt-0.5 size-4 accent-[var(--brand-deep)]"
                  />
                  <span>
                    I accept the{" "}
                    <Link href="/terms" className="font-semibold text-plum underline">
                      terms
                    </Link>{" "}
                    and{" "}
                    <Link href="/refund-policy" className="font-semibold text-plum underline">
                      cancellation policy
                    </Link>
                    .
                  </span>
                </label>

                <button
                  type="button"
                  data-testid="package-book-submit"
                  onClick={handleBook}
                  disabled={busy}
                  className="inline-flex min-h-tap w-full items-center justify-center gap-2 rounded-full bg-brand px-5 py-2.5 text-[15px] font-black text-ink transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <span>{submitButtonLabel(effectivePaymentMethod, quote.total, busy)}</span>
                </button>

                <p className="flex items-center justify-center gap-1.5 text-center text-[12px] text-slate-500">
                  <Sparkles size={13} className="text-brand-deep" aria-hidden="true" />
                  <span>{selectedRailMeta.description}</span>
                </p>
              </div>
            )}

            {submitError && (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-danger-soft px-3.5 py-2.5 text-[13.5px] font-semibold text-danger"
              >
                <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{submitError}</span>
              </p>
            )}
          </div>
        )}
      </div>

      {/* Progressive 2/3-Step Modal (Desktop) / Full-Screen 100dvh Sheet (Mobile) */}
      <PackageBookingWizard
        open={wizardOpen}
        step={wizardStep}
        totalSteps={totalSteps}
        packageName={packageName}
        slug={slug}
        minDate={minDate}
        effectiveStartTimes={effectiveStartTimes}
        effectiveCars={effectiveCars}
        variants={variants}
        addons={addons}
        selection={selection}
        quote={quote}
        quoteLoading={quoteLoading}
        quoteError={quoteError}
        onClose={() => setWizardOpen(false)}
        onStepChange={setWizardStep}
        onUpdate={updateSelection}
        onSelectDate={handleSelectDate}
        onSelectVariant={handleSelectVariant}
        onAddonQtyChange={handleAddonQtyChange}
        onFinish={() => {
          setSetupCompleted(true);
          setWizardOpen(false);
        }}
      />
    </>
  );
}
