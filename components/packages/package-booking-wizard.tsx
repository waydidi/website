"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Clock,
  MapPin,
  Minus,
  Plus,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { PlacePicker } from "@/components/trip-planner/place-picker";
import { PackageAvailabilityCalendar } from "./package-availability-calendar";
import {
  formatDateLabel,
  formatThb,
  type AvailabilityDay,
  type PackageAddon,
  type PackageCar,
  type PackageQuoteResponse,
  type PackageVariant,
  type SelectedAddonInput,
  type WizardStep,
} from "./package-booking-types";

export type WizardSelectionState = {
  date: string;
  startTime: string;
  adults: number;
  children: number;
  variantId: string;
  vehicle: string;
  pickupText: string;
  pickupLat: number | null;
  pickupLng: number | null;
  addons: SelectedAddonInput[];
};

type Props = {
  open: boolean;
  step: WizardStep;
  totalSteps: 2 | 3;
  packageName?: string;
  slug: string;
  minDate: string;
  effectiveStartTimes: readonly string[];
  effectiveCars: readonly PackageCar[];
  variants: readonly PackageVariant[];
  addons: readonly PackageAddon[];
  selection: WizardSelectionState;
  quote: PackageQuoteResponse | null;
  quoteLoading: boolean;
  quoteError: string;
  onClose: () => void;
  onStepChange: (step: WizardStep) => void;
  onUpdate: (patch: Partial<WizardSelectionState>) => void;
  onSelectDate: (date: string, dayInfo: AvailabilityDay | null) => void;
  onSelectVariant: (variantId: string) => void;
  onAddonQtyChange: (addonId: string, qty: number) => void;
  onFinish: () => void;
};

export function PackageBookingWizard({
  open,
  step,
  totalSteps,
  packageName,
  slug,
  minDate,
  effectiveStartTimes,
  effectiveCars,
  variants,
  addons,
  selection,
  quote,
  quoteLoading,
  quoteError,
  onClose,
  onStepChange,
  onUpdate,
  onSelectDate,
  onSelectVariant,
  onAddonQtyChange,
  onFinish,
}: Props) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  const totalTravelers = selection.adults + selection.children;
  const maxCarSeats = effectiveCars.reduce((max, c) => Math.max(max, c.seats), 0);
  const selectedCar = effectiveCars.find((c) => c.id === selection.vehicle) ?? effectiveCars[0] ?? null;
  const carTooSmall = selectedCar ? totalTravelers > selectedCar.seats : false;
  const smallestFittingCar = effectiveCars.find((c) => c.seats >= totalTravelers) ?? null;

  const step1Valid = Boolean(selection.date && selection.startTime && totalTravelers >= 1);
  const step2ReadyForQuote = Boolean(step1Valid && selection.pickupText.trim().length >= 2 && selectedCar);
  const step2Valid = Boolean(step2ReadyForQuote && !carTooSmall && (!quote || quote.ok));

  const addonQtyMap = new Map(selection.addons.map((a) => [a.id, a.qty]));
  const estimatedAddonsTotal = addons.reduce((sum, addon) => {
    const qty = addonQtyMap.get(addon.id) ?? 0;
    if (qty <= 0) return sum;
    const multiplier = addon.pricingMode === "per_person" ? totalTravelers : 1;
    return sum + addon.priceThb * qty * multiplier;
  }, 0);

  const displayTotal = quote?.ok
    ? quote.total
    : (selectedCar?.price ?? 0) + estimatedAddonsTotal;

  const stepsMeta: { num: WizardStep; label: string }[] = [
    { num: 1, label: "Date & travelers" },
    { num: 2, label: "Option, pickup & vehicle" },
    ...(totalSteps === 3 ? [{ num: 3 as WizardStep, label: "Add-ons" }] : []),
  ];

  const handleNext = () => {
    if (step === 1 && step1Valid) {
      onStepChange(2);
      return;
    }
    if (step === 2 && step2Valid) {
      if (totalSteps === 3) {
        onStepChange(3);
      } else {
        onFinish();
      }
      return;
    }
    if (step === 3) {
      onFinish();
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-end justify-center bg-night/60 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="package-wizard-title"
        className="flex h-[100dvh] w-full flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[90dvh] sm:max-w-[680px] sm:rounded-[26px] sm:border sm:border-slate-200"
      >
        {/* Sticky modal header */}
        <div className="shrink-0 border-b border-slate-200 bg-white px-5 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11.5px] font-black uppercase tracking-[.14em] text-brand-deep">
                Step {step} of {totalSteps}
              </p>
              <h2
                id="package-wizard-title"
                className="mt-0.5 truncate text-[19px] font-black tracking-[-.02em] text-plum sm:text-[21px]"
              >
                {step === 1
                  ? "Date & travelers"
                  : step === 2
                    ? "Option, pickup & vehicle"
                    : "Optional add-ons"}
              </h2>
              {packageName && (
                <p className="mt-0.5 truncate text-[13px] font-medium text-slate-500">
                  {packageName}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close booking steps"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-slate-200 text-plum transition hover:bg-canvas"
            >
              <X size={19} aria-hidden="true" />
            </button>
          </div>

          {/* Step pills */}
          <nav aria-label="Booking progress" className="mt-3.5 flex flex-wrap gap-2">
            {stepsMeta.map((item) => {
              const isCurrent = item.num === step;
              const isDone = item.num < step;
              const canJump =
                item.num === 1 ||
                (item.num === 2 && step1Valid) ||
                (item.num === 3 && step1Valid && step2Valid);
              return (
                <button
                  key={item.num}
                  type="button"
                  disabled={!canJump}
                  onClick={() => canJump && onStepChange(item.num)}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-[12.5px] font-bold transition ${
                    isCurrent
                      ? "bg-brand text-ink shadow-xs"
                      : isDone
                        ? "bg-brand-wash text-brand-deep hover:bg-brand-tint"
                        : "bg-canvas text-slate-500 disabled:cursor-not-allowed disabled:opacity-60"
                  }`}
                >
                  {isDone ? (
                    <Check size={13} aria-hidden="true" />
                  ) : (
                    <span className="tabular-nums">{item.num}.</span>
                  )}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
          {/* STEP 1: Date, Start Time & Travelers */}
          {step === 1 && (
            <>
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="inline-flex items-center gap-1.5 text-[13.5px] font-extrabold text-plum">
                    <CalendarDays size={15} className="text-brand-deep" aria-hidden="true" />
                    Select trip date
                  </p>
                  {selection.date && (
                    <span className="rounded-full bg-brand-wash px-2.5 py-0.5 text-[12px] font-bold text-brand-deep">
                      {formatDateLabel(selection.date)}
                    </span>
                  )}
                </div>
                <PackageAvailabilityCalendar
                  slug={slug}
                  minDate={minDate}
                  variantId={selection.variantId || undefined}
                  selectedDate={selection.date}
                  defaultStartTimes={effectiveStartTimes}
                  onSelectDate={onSelectDate}
                />
              </div>

              {/* Start time pills */}
              <div>
                <p className="mb-2 inline-flex items-center gap-1.5 text-[13.5px] font-extrabold text-plum">
                  <Clock size={15} className="text-brand-deep" aria-hidden="true" />
                  Pickup start time
                </p>
                <div className="flex flex-wrap gap-2">
                  {effectiveStartTimes.map((time) => {
                    const active = selection.startTime === time;
                    return (
                      <button
                        key={time}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onUpdate({ startTime: time })}
                        className={`min-h-tap rounded-xl border px-4 text-[14.5px] font-bold tabular-nums transition ${
                          active
                            ? "border-brand bg-brand-wash text-ink ring-1 ring-brand"
                            : "border-slate-200 bg-white text-plum hover:border-slate-300 hover:bg-canvas"
                        }`}
                      >
                        {time}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Travelers steppers */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="inline-flex items-center gap-1.5 text-[13.5px] font-extrabold text-plum">
                    <Users size={15} className="text-brand-deep" aria-hidden="true" />
                    Travelers
                  </p>
                  <span className="text-[12.5px] font-bold text-slate-600">
                    {totalTravelers} {totalTravelers === 1 ? "traveler" : "travelers"}
                    {maxCarSeats > 0 ? ` · Max ${maxCarSeats}/car` : ""}
                  </span>
                </div>

                <div className="mt-3 divide-y divide-slate-100">
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <p className="text-[14.5px] font-bold text-plum">Adults</p>
                      <p className="text-[12px] text-slate-500">Ages 12+</p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        aria-label="Decrease adults"
                        disabled={selection.adults <= 1}
                        onClick={() => onUpdate({ adults: Math.max(1, selection.adults - 1) })}
                        className="inline-flex size-11 items-center justify-center rounded-xl border border-slate-200 text-plum transition hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Minus size={16} aria-hidden="true" />
                      </button>
                      <span
                        data-testid="adults-count"
                        className="w-7 text-center text-[15px] font-black tabular-nums text-plum"
                      >
                        {selection.adults}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase adults"
                        disabled={selection.adults >= 20}
                        onClick={() => onUpdate({ adults: Math.min(20, selection.adults + 1) })}
                        className="inline-flex size-11 items-center justify-center rounded-xl border border-slate-200 text-plum transition hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Plus size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <p className="text-[14.5px] font-bold text-plum">Children</p>
                      <p className="text-[12px] text-slate-500">Ages 0–11</p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        aria-label="Decrease children"
                        disabled={selection.children <= 0}
                        onClick={() => onUpdate({ children: Math.max(0, selection.children - 1) })}
                        className="inline-flex size-11 items-center justify-center rounded-xl border border-slate-200 text-plum transition hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Minus size={16} aria-hidden="true" />
                      </button>
                      <span
                        data-testid="children-count"
                        className="w-7 text-center text-[15px] font-black tabular-nums text-plum"
                      >
                        {selection.children}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase children"
                        disabled={selection.children >= 10}
                        onClick={() => onUpdate({ children: Math.min(10, selection.children + 1) })}
                        className="inline-flex size-11 items-center justify-center rounded-xl border border-slate-200 text-plum transition hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Plus size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* STEP 2: Variant, Hotel Pickup, Vehicle & Live Quote Preview */}
          {step === 2 && (
            <>
              {variants.length > 0 && (
                <fieldset className="space-y-2.5">
                  <legend className="mb-1 text-[13.5px] font-extrabold text-plum">
                    Choose trip option
                  </legend>
                  {variants.map((variant) => {
                    const active = selection.variantId === variant.id;
                    const variantPrices = Object.values(variant.prices ?? {}).filter(
                      (n): n is number => typeof n === "number" && Number.isFinite(n) && n > 0,
                    );
                    const minVariantPrice = variantPrices.length > 0 ? Math.min(...variantPrices) : null;
                    return (
                      <label
                        key={variant.id}
                        className={`flex cursor-pointer items-start justify-between gap-3 rounded-2xl border p-4 transition ${
                          active
                            ? "border-brand bg-brand-wash ring-1 ring-brand"
                            : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="radio"
                            name="package-variant"
                            checked={active}
                            onChange={() => onSelectVariant(variant.id)}
                            className="mt-1 size-4 accent-[var(--brand-deep)]"
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[15px] font-black text-plum">
                                {variant.label}
                              </span>
                              {variant.durationLabel && (
                                <span className="rounded-full bg-white px-2.5 py-0.5 text-[11.5px] font-bold text-slate-600 ring-1 ring-slate-200">
                                  {variant.durationLabel}
                                </span>
                              )}
                            </div>
                            {variant.summary && (
                              <p className="mt-1 text-[13px] leading-5 text-slate-600">
                                {variant.summary}
                              </p>
                            )}
                          </div>
                        </div>
                        {minVariantPrice !== null && (
                          <span className="shrink-0 text-right text-[13.5px] font-black tabular-nums text-plum">
                            From {formatThb(minVariantPrice)}
                          </span>
                        )}
                      </label>
                    );
                  })}
                </fieldset>
              )}

              {/* Hotel / pickup address */}
              <div>
                <label
                  htmlFor="wizard-pickup-input"
                  className="mb-1.5 inline-flex items-center gap-1.5 text-[13.5px] font-extrabold text-plum"
                >
                  <MapPin size={15} className="text-brand-deep" aria-hidden="true" />
                  Hotel or pickup address
                </label>
                <PlacePicker
                  id="wizard-pickup-input"
                  className="min-h-tap w-full rounded-xl border border-slate-200 bg-white px-3.5 text-[15px] text-plum outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/20"
                  value={selection.pickupText}
                  placeholder="Search your hotel or address"
                  onChange={(p) =>
                    onUpdate({ pickupText: p.text, pickupLat: p.lat, pickupLng: p.lng })
                  }
                />
                <p className="mt-1.5 text-[12px] text-slate-500">
                  Used to calculate exact pickup timing, opening hours, and return time.
                </p>
              </div>

              {/* Vehicle radio cards */}
              <fieldset className="space-y-2">
                <legend className="mb-1 text-[13.5px] font-extrabold text-plum">
                  Private vehicle (priced per car)
                </legend>
                {carTooSmall && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-warning-soft px-3.5 py-2.5 text-[13px] font-semibold text-warning">
                    <span>
                      Your group ({totalTravelers} travelers) exceeds {selectedCar?.name}&apos;s{" "}
                      {selectedCar?.seats}-seat limit.
                    </span>
                    {smallestFittingCar && (
                      <button
                        type="button"
                        onClick={() => onUpdate({ vehicle: smallestFittingCar.id })}
                        className="rounded-full bg-white px-3 py-1 text-[12px] font-black text-plum ring-1 ring-amber-300 hover:bg-amber-50"
                      >
                        Switch to {smallestFittingCar.name}
                      </button>
                    )}
                  </div>
                )}

                {effectiveCars.map((car) => {
                  const active = selection.vehicle === car.id;
                  const tooSmall = totalTravelers > car.seats;
                  return (
                    <label
                      key={car.id}
                      className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3.5 transition ${
                        active
                          ? "border-brand bg-brand-wash ring-1 ring-brand"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      } ${tooSmall ? "opacity-55" : ""}`}
                    >
                      <span className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="wizard-car"
                          checked={active}
                          onChange={() => onUpdate({ vehicle: car.id })}
                          className="size-4 accent-[var(--brand-deep)]"
                        />
                        <span>
                          <span className="block text-[15px] font-bold text-plum">{car.name}</span>
                          <span className="block text-[12.5px] text-slate-600">
                            Up to {car.seats} seats
                            {tooSmall ? ` · Too small for ${totalTravelers}` : ""}
                          </span>
                        </span>
                      </span>
                      <span className="shrink-0 text-[15px] font-black tabular-nums text-plum">
                        {formatThb(car.price)}
                      </span>
                    </label>
                  );
                })}
              </fieldset>

              {/* Live server quote preview */}
              {step2ReadyForQuote && (
                <div className="rounded-2xl border border-slate-200 bg-canvas p-4 text-[13.5px]">
                  {quoteLoading ? (
                    <p className="font-semibold text-slate-600">
                      Checking live opening hours &amp; route timing…
                    </p>
                  ) : quoteError ? (
                    <p className="flex items-start gap-2 font-semibold text-danger">
                      <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <span>{quoteError}</span>
                    </p>
                  ) : quote ? (
                    quote.errors.length > 0 ? (
                      <ul className="space-y-1 font-semibold text-danger">
                        {quote.errors.map((err) => (
                          <li key={err} className="flex items-start gap-2">
                            <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                            <span>{err}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-extrabold text-plum">Estimated day schedule</p>
                          {quote.returnAt && (
                            <span className="text-[12.5px] font-semibold text-slate-600">
                              Back ~{quote.returnAt}
                            </span>
                          )}
                        </div>
                        {quote.timeline.length > 0 && (
                          <ol className="space-y-1.5 border-t border-slate-200/80 pt-2">
                            {quote.timeline.map((item, idx) => (
                              <li
                                key={`${item.name}-${idx}`}
                                className="flex items-baseline justify-between gap-3"
                              >
                                <span className="font-medium text-plum">{item.name}</span>
                                <span className="shrink-0 text-[12.5px] font-semibold tabular-nums text-slate-600">
                                  {item.start}–{item.end}
                                </span>
                              </li>
                            ))}
                          </ol>
                        )}
                        {quote.feesOnSite > 0 && (
                          <p className="border-t border-slate-200/80 pt-2 text-[12.5px] font-medium text-slate-600">
                            Plus {formatThb(quote.feesOnSite)} estimated admission/fees paid on site.
                          </p>
                        )}
                      </div>
                    )
                  ) : null}
                </div>
              )}
            </>
          )}

          {/* STEP 3: Optional Add-ons (only when addons.length > 0) */}
          {step === 3 && addons.length > 0 && (
            <>
              <div className="flex items-start gap-2.5 rounded-2xl bg-canvas px-4 py-3 text-[13px] text-slate-600">
                <Sparkles size={16} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                <span>
                  Enhance your private trip with optional add-ons. Every add-on is optional and
                  priced transparently before checkout.
                </span>
              </div>

              <div className="space-y-3">
                {addons.map((addon) => {
                  const qty = addonQtyMap.get(addon.id) ?? 0;
                  const maxQty = Math.max(1, addon.maxQty);
                  const modeLabel = addon.pricingMode === "per_person" ? "per person" : "per car";
                  const quotedAddon = quote?.selectedAddons?.find((x) => x.id === addon.id);
                  const lineTotal =
                    quotedAddon?.subtotalThb ??
                    (qty > 0
                      ? addon.priceThb * qty * (addon.pricingMode === "per_person" ? totalTravelers : 1)
                      : 0);

                  return (
                    <div
                      key={addon.id}
                      className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center ${
                        qty > 0 ? "border-brand bg-brand-wash/70" : "border-slate-200 bg-white"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[15px] font-black text-plum">{addon.label}</p>
                          <span className="rounded-full bg-white px-2.5 py-0.5 text-[11.5px] font-bold text-brand-deep ring-1 ring-slate-200">
                            {formatThb(addon.priceThb)} · {modeLabel}
                          </span>
                        </div>
                        {addon.description && (
                          <p className="mt-1 text-[13px] leading-5 text-slate-600">
                            {addon.description}
                          </p>
                        )}
                        {qty > 0 && (
                          <p className="mt-1.5 text-[12.5px] font-bold text-plum">
                            Subtotal: {formatThb(lineTotal)}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                        <button
                          type="button"
                          aria-label={`Remove ${addon.label}`}
                          disabled={qty <= 0}
                          onClick={() => onAddonQtyChange(addon.id, Math.max(0, qty - 1))}
                          className="inline-flex size-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-plum transition hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Minus size={16} aria-hidden="true" />
                        </button>
                        <span
                          data-testid={`addon-qty-${addon.id}`}
                          className="w-7 text-center text-[15px] font-black tabular-nums text-plum"
                        >
                          {qty}
                        </span>
                        <button
                          type="button"
                          aria-label={`Add ${addon.label}`}
                          disabled={qty >= maxQty}
                          onClick={() => onAddonQtyChange(addon.id, Math.min(maxQty, qty + 1))}
                          className="inline-flex size-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-plum transition hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Plus size={16} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Live server total preview */}
              <div className="rounded-2xl border border-slate-200 bg-canvas p-4 text-[14px]">
                <div className="flex items-center justify-between text-slate-600">
                  <span>{selectedCar?.name ?? "Private vehicle"}</span>
                  <span className="font-bold tabular-nums text-plum">
                    {formatThb(quote?.vehicleTotal ?? selectedCar?.price ?? 0)}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-slate-600">
                  <span>Add-ons</span>
                  <span className="font-bold tabular-nums text-plum">
                    {formatThb(quote?.addonsTotal ?? estimatedAddonsTotal)}
                  </span>
                </div>
                <div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2.5 text-[16px] font-black text-plum">
                  <span>{quoteLoading ? "Updating total…" : "Estimated total"}</span>
                  <span className="tabular-nums">{formatThb(displayTotal)}</span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Sticky modal footer */}
        <div className="shrink-0 border-t border-slate-200 bg-white px-5 py-4 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => onStepChange((step - 1) as WizardStep)}
                className="inline-flex min-h-tap items-center gap-1.5 rounded-full border border-slate-200 px-4 text-[14px] font-bold text-plum transition hover:bg-canvas"
              >
                <ArrowLeft size={16} aria-hidden="true" />
                Back
              </button>
            ) : (
              <div className="text-[13px]">
                {selectedCar && (
                  <>
                    <span className="block text-[11.5px] font-semibold text-slate-500">
                      Private car from
                    </span>
                    <span className="font-black tabular-nums text-plum">
                      {formatThb(selectedCar.price)}
                    </span>
                  </>
                )}
              </div>
            )}

            <div className="flex items-center gap-3">
              {step > 1 && displayTotal > 0 && (
                <div className="hidden text-right sm:block">
                  <span className="block text-[11.5px] font-semibold text-slate-500">
                    {quote?.ok ? "Confirmed total" : "Estimated total"}
                  </span>
                  <span className="text-[15px] font-black tabular-nums text-plum">
                    {formatThb(displayTotal)}
                  </span>
                </div>
              )}

              <button
                type="button"
                disabled={
                  (step === 1 && !step1Valid) ||
                  (step === 2 && (!step2Valid || quoteLoading)) ||
                  (step === 3 && quoteLoading)
                }
                onClick={handleNext}
                className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 text-[15px] font-black text-ink transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span>
                  {step === 1
                    ? "Continue"
                    : step === 2
                      ? totalSteps === 3
                        ? "Continue to add-ons"
                        : "Finish"
                      : "Finish"}
                </span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
