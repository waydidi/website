"use client";

import {
  ArrowLeft,
  Briefcase,
  CarFront,
  Check,
  ChevronRight,
  CircleHelp,
  Luggage,
  Minus,
  Plus,
  Users,
  X,
} from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useCurrency } from "@/components/use-currency";
import { useI18n } from "@/components/i18n-provider";
import { inclusionLines, parseInclusions, type Inclusions } from "@/lib/route-inclusions";
import { waitingLine } from "@/lib/waiting-policy";
import { addonsTotal, CHILD_SEAT_THB, EXCHANGE_STOP_THB, FERRY_HOTEL_THB } from "@/lib/addons";
import { tierFreeAddons, type Tier } from "@/lib/member-tier-rules";
import { freeAddonsWithGifts } from "@/lib/gift-rules";
import { BookingStepHeader } from "@/components/home/booking-step-header";
import { WaydidiBirdLoader } from "@/components/page-transition-loader";
import { SkeletonReveal, VehicleResultsSkeleton } from "@/components/ui/skeleton-reveal";
import {
  RouteMapPanel,
  loadLeaflet,
  shortMapPlace,
  waydidiDropoffPin,
  waydidiPickupPin,
} from "@/components/home/route-map-panel";
import Image from "next/image";
import { useEffect, useState } from "react";

export { loadLeaflet };
export const shortPlace = shortMapPlace;
export const grabPickup = waydidiPickupPin;
export const grabDropoff = waydidiDropoffPin;

export type MapQuote = {
  distanceMeters: number;
  durationSeconds: number;
  averageDurationMinutes?: number;
  encodedPolyline?: string;
  pickup?: { latitude: number; longitude: number };
  dropoff?: { latitude: number; longitude: number };
  path?: [number, number][];
  inclusions?: Inclusions;
};

export type Vehicle = {
  id: string;
  name: string;
  tagline: string;
  price: number | null;
  image?: string;
  popular?: boolean;
  bestForYou?: boolean;
  passengers?: number;
  bags?: number;
  fits?: boolean;
};

type Props = {
  area?: {
    name: string;
    polygons: [number, number][][];
    pickup?: { lat: number; lng: number } | null;
    dropoff?: { lat: number; lng: number } | null;
  } | null;
  hourly?: {
    hours: number;
    itinerary: string;
    serviceArea: string;
    overtimeRate: number;
    averageDurationMinutes?: number | null;
  };
  quoteRequest?: boolean;
  quoteRequestNote?: string;
  pickup: string;
  dropoff: string;
  date: string;
  time: string;
  vehicles: Vehicle[];
  selectedVehicle: string;
  quote: MapQuote | null;
  returnQuote?: MapQuote | null;
  returnDate?: string;
  returnTime?: string;
  returnTrip?: boolean;
  priceBreakdown?: Record<string, { outbound: number; return: number; total: number }>;
  checkoutReady?: boolean;
  loading: boolean;
  searchCycle?: number;
  error: string;
  onSelectVehicle: (id: string) => void;
  onEdit: () => void;
  onEditDate?: () => void;
  onEditRoute?: () => void;
  onAddReturn?: () => void;
  onContinue: () => void;
  onRetry: () => void;
  passengers?: number;
  luggage?: number;
  onEditTrip?: () => void;
  childSeats?: number;
  exchangeStop?: boolean;
  ferryHotelPeople?: number;
  memberTier?: Tier | null;
  giftVouchers?: { childSeat: boolean; exchangeStop: boolean };
  onExtrasChange?: (extras: { childSeats: number; exchangeStop: boolean; ferryHotelPeople: number }) => void;
  /** Step metadata for Waydidi's Step 1–4 flow. */
  totalSteps?: number;
  nextStepLabel?: string;
};

const VEHICLE_MODELS: Record<string, string> = {
  economy_sedan: "Toyota Corolla Altis or similar",
  comfort_sedan: "Toyota Camry or similar",
  comfort_suv: "Toyota Fortuner or similar",
  premium_minivan: "Toyota Commuter or similar",
  luxury_minivan: "Toyota Alphard or similar",
};

const VEHICLE_HIGHLIGHTS: Record<string, { subtitle: string; chips: [string, string] }> = {
  economy_sedan: {
    subtitle: "Comfortable private sedan",
    chips: ["Comfortable interior", "Medium space for luggage"],
  },
  comfort_sedan: {
    subtitle: "Executive sedan comfort",
    chips: ["Spacious rear legroom", "Smooth quiet ride"],
  },
  comfort_suv: {
    subtitle: "More space for everyone",
    chips: ["Great for small families", "Spacious luggage area"],
  },
  premium_minivan: {
    subtitle: "Great for bigger groups",
    chips: ["Built for maximum capacity", "Plenty of luggage room"],
  },
  luxury_minivan: {
    subtitle: "First-class VIP lounge",
    chips: ["Captain reclining seats", "Executive privacy cabin"],
  },
};

const SHORT_DAY_FMT = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "Asia/Bangkok",
});

const SHORT_CLOCK_FMT = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Bangkok",
});

function formatShortDay(date: string) {
  if (!date) return "";
  return SHORT_DAY_FMT.format(new Date(`${date}T12:00:00+07:00`));
}

function clockLabel(date: string, time: string, addMinutes = 0) {
  if (!date || !time) return time || "";
  const value = new Date(new Date(`${date}T${time}:00+07:00`).getTime() + addMinutes * 60_000);
  return SHORT_CLOCK_FMT.format(value);
}

function placeParts(value: string) {
  const [head, ...rest] = value.split(",");
  return { name: head?.trim() || value, detail: rest.join(",").trim() };
}

export function BookingResultsMap(props: Props) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [infoId, setInfoId] = useState<string | null>(null);
  const info = props.vehicles.find((v) => v.id === infoId) ?? null;

  const seats = props.childSeats ?? 0;
  const exchange = props.exchangeStop ?? false;
  const maxSeats = Math.min(4, Math.max(1, props.passengers ?? 4));
  const ferry = props.ferryHotelPeople ?? 0;
  const maxFerry = Math.max(1, props.passengers ?? 1);
  const setExtras = (next: { childSeats?: number; exchangeStop?: boolean; ferryHotelPeople?: number }) =>
    props.onExtrasChange?.({ childSeats: seats, exchangeStop: exchange, ferryHotelPeople: ferry, ...next });

  const { locale, t } = useI18n();
  const [lookedUp, setLookedUp] = useState<Inclusions | null>(null);
  useEffect(() => {
    const q = props.quote;
    if (!q?.pickup || !q.dropoff || q.inclusions) return;
    let alive = true;
    fetch(`/api/route-inclusions?plat=${q.pickup.latitude}&plng=${q.pickup.longitude}&dlat=${q.dropoff.latitude}&dlng=${q.dropoff.longitude}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { inclusions?: unknown } | null) => {
        if (alive && body) setLookedUp(parseInclusions(JSON.stringify(body.inclusions)));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [props.quote]);

  const inclusions = props.hourly
    ? { tolls: true, ferry: true, route: null }
    : props.quote?.inclusions ?? lookedUp ?? { tolls: false, ferry: false, route: null };
  const ferryAvailable = Boolean(inclusions.hotelTransfer);
  const extrasCount = seats + (exchange ? 1 : 0) + (ferryAvailable ? ferry : 0);
  const lines = inclusionLines(inclusions, locale);

  const selected = props.selectedVehicle
    ? props.vehicles.find((item) => item.id === props.selectedVehicle)
    : undefined;
  const cheapest = props.quoteRequest
    ? undefined
    : props.vehicles
        .filter((v) => v.fits !== false && v.price !== null)
        .reduce<Vehicle | undefined>(
          (best, v) => (!best || (v.price ?? Infinity) < (best.price ?? Infinity) ? v : best),
          undefined,
        );
  const freeNow = freeAddonsWithGifts(
    tierFreeAddons(props.memberTier, props.childSeats ?? 0, props.exchangeStop ?? false),
    props.childSeats ?? 0,
    props.exchangeStop ?? false,
    props.giftVouchers ?? { childSeat: false, exchangeStop: false },
  );
  const freeSeatsMax = (props.memberTier?.freeChildSeats ?? 0) + (props.giftVouchers?.childSeat ? 1 : 0);
  const addonPrice = (amountVal: number) => (amountVal > 0 ? `+${money(amountVal)}` : "Free");
  const transportTotal = selected
    ? (props.priceBreakdown?.[selected.id]?.total ?? selected.price ?? 0)
    : 0;
  const extrasTotal = selected
    ? addonsTotal(
        props.childSeats ?? 0,
        props.exchangeStop ?? false,
        freeNow,
        ferryAvailable ? ferry : 0,
      )
    : 0;
  const total = transportTotal + extrasTotal;
  const selectedAddonLabels = selected
    ? [
        ferryAvailable && ferry > 0 ? `${ferry} × ${t("addons.ferryHotel")}` : "",
        seats > 0 ? `${seats} × ${t("addons.childSeat")}` : "",
        exchange ? t("addons.exchange") : "",
      ].filter(Boolean)
    : [];
  const passengers = props.passengers ?? 2;
  const luggage = props.luggage ?? Math.min(2, passengers);
  const { currency, money, thb } = useCurrency();

  const ready = Boolean(props.quote || props.quoteRequest || (props.area && props.checkoutReady !== false));
  const hasVehiclePrices = selected ? selected.price !== null : props.vehicles.some((v) => v.price !== null);
  const priceReady = ready && !props.loading && props.checkoutReady !== false && (props.quoteRequest || hasVehiclePrices);
  const showSkeleton = !props.error && !props.quoteRequest && (!ready || props.loading || props.checkoutReady === false);
  const disabled = !ready || props.loading || !selected || selected.fits === false || props.checkoutReady === false || (!props.quoteRequest && selected.price === null);
  const fareText = (value: number | null) => (props.quoteRequest ? "Quote on request" : !priceReady || value === null ? "Calculating…" : money(value));
  const summaryTotalText = !selected ? "—" : fareText(total);
  const [code, amount] = [money(0).split(" ")[0], (v: number) => money(v).split(" ")[1]];

  const totalSteps = props.totalSteps ?? 3;
  const nextStepSubtitle = props.nextStepLabel ?? "Passenger details";
  const mobileCtaLabel = !selected
    ? "Select a vehicle"
    : props.quoteRequest
      ? "Request a quote"
      : props.nextStepLabel
        ? `Next: ${props.nextStepLabel}`
        : "Continue";
  const ctaLabel = !selected
    ? "Select a vehicle"
    : props.quoteRequest
      ? "Request a quote"
      : `Next: ${nextStepSubtitle}`;

  const pickupPlace = placeParts(props.pickup);
  const dropoffPlace = placeParts(props.dropoff);
  const quoteMinutes = props.quote
    ? props.quote.averageDurationMinutes ?? props.quote.durationSeconds / 60
    : 0;

  const itineraryCard = (
    <div className="overflow-hidden rounded-[20px] border border-[#E6E4DF] bg-white text-ink shadow-sm">
      {/* Row 1: Header */}
      <div className="flex items-center justify-between gap-3 border-b border-[#ECEAE4] px-5 py-4">
        <h2 className="text-[17px] font-bold tracking-[-.015em] text-ink sm:text-[18px]">Itinerary</h2>
        <button
          type="button"
          onClick={() => setDetailsOpen(true)}
          className="rounded text-[14px] font-semibold text-[#A64F00] transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
        >
          Details
        </button>
      </div>

      {/* Row 2: Date & Vertical Route Timeline */}
      <div className="border-b border-[#ECEAE4] px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 truncate text-[14px] font-medium text-slate-500">
            {formatShortDay(props.date)}
            {props.returnTrip && props.returnDate ? ` · Return ${formatShortDay(props.returnDate)}` : ""}
          </p>
          <button
            type="button"
            onClick={props.onEditDate ?? props.onEditRoute ?? props.onEdit}
            className="shrink-0 rounded text-[14px] font-semibold text-[#A64F00] transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
          >
            Change
          </button>
        </div>

        <div data-testid="booking-itinerary-timeline" className="relative mt-3.5 space-y-3.5 pl-6">
          <span
            className="absolute bottom-2.5 left-[6.5px] top-2.5 w-[1.5px] bg-[#D1D5DB]"
            aria-hidden="true"
          />

          <div className="relative flex items-baseline justify-between gap-3">
            <span
              className="absolute -left-6 top-[3px] grid size-[14px] place-items-center rounded-full border-[2px] border-ink bg-white"
              aria-hidden="true"
            >
              <span className="size-[5px] rounded-full bg-ink" />
            </span>
            <span className="min-w-0 truncate text-[15px] font-semibold text-ink">{pickupPlace.name}</span>
            <span className="shrink-0 text-[14px] font-medium tabular-nums text-slate-500">
              {clockLabel(props.date, props.time)}
            </span>
          </div>

          {selected && exchange && (
            <div className="relative flex items-baseline justify-between gap-3">
              <span
                className="absolute -left-6 top-[3px] size-[14px] rounded-full border-[2px] border-slate-400 bg-white"
                aria-hidden="true"
              />
              <span className="min-w-0 truncate text-[14px] text-slate-500">Currency exchange stop</span>
            </div>
          )}

          <div className="relative flex items-baseline justify-between gap-3">
            <span
              className="absolute -left-6 top-[3px] size-[14px] rounded-full bg-ink"
              aria-hidden="true"
            />
            <span className="min-w-0 truncate text-[15px] font-semibold text-ink">{dropoffPlace.name}</span>
            {props.quote && quoteMinutes > 0 && (
              <span className="shrink-0 text-[14px] font-medium tabular-nums text-slate-500">
                {clockLabel(props.date, props.time, quoteMinutes)}
              </span>
            )}
          </div>
        </div>

        {props.returnTrip && props.returnDate && props.returnTime && (
          <p className="mt-3 rounded-lg bg-brand-wash/70 px-3 py-2 text-[12.5px] leading-snug text-ink">
            <strong className="font-semibold">Return:</strong> {dropoffPlace.name} → {pickupPlace.name} ·{" "}
            {formatShortDay(props.returnDate)}, {clockLabel(props.returnDate, props.returnTime)}
          </p>
        )}
      </div>

      {/* Row 3: Passengers, Bags & Vehicle */}
      <div className="space-y-2.5 border-b border-[#ECEAE4] px-5 py-4 text-[14.5px] text-ink">
        <div className="flex items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2.5 font-medium text-ink">
            <Users size={16} className="shrink-0 text-slate-500" aria-hidden="true" />
            <span className="truncate">
              {passengers} {passengers === 1 ? "adult" : "adults"} · {luggage} {luggage === 1 ? "bag" : "bags"}
            </span>
          </span>
          <button
            type="button"
            onClick={props.onEditTrip ?? props.onEdit}
            className="shrink-0 rounded text-[14px] font-semibold text-[#A64F00] transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
          >
            Change
          </button>
        </div>
        <div className="flex items-center gap-2.5">
          <CarFront size={16} className="shrink-0 text-slate-500" aria-hidden="true" />
          <span className={selected ? "truncate font-medium text-ink" : "truncate text-slate-500"}>
            {selected ? selected.name : "Select a vehicle"}
          </span>
        </div>
      </div>

      {/* Row 4: Price Line Items */}
      <div className="space-y-2 border-b border-[#ECEAE4] px-5 py-4 text-[14.5px]">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-ink">Transport</span>
          <span className="shrink-0 font-medium tabular-nums text-ink">
            {!selected ? "—" : fareText(transportTotal)}
          </span>
        </div>
        {selected && ferryAvailable && ferry > 0 && (
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-ink">Ferry &amp; hotel transfer × {ferry}</span>
            <span className="shrink-0 font-medium tabular-nums text-ink">
              {addonPrice(FERRY_HOTEL_THB * ferry)}
            </span>
          </div>
        )}
        {selected && seats > 0 && (
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-ink">Child seat × {seats}</span>
            <span className="shrink-0 font-medium tabular-nums text-ink">
              {addonPrice(Math.max(0, seats - freeNow.childSeats) * CHILD_SEAT_THB)}
            </span>
          </div>
        )}
        {selected && exchange && (
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-ink">Currency exchange stop</span>
            <span className="shrink-0 font-medium tabular-nums text-ink">
              {addonPrice(freeNow.exchangeStop ? 0 : EXCHANGE_STOP_THB)}
            </span>
          </div>
        )}
      </div>

      {/* Row 5: Total & Price breakdown */}
      <div className="flex items-start justify-between gap-3 px-5 py-4">
        <div className="min-w-0">
          <p className="text-[16px] leading-snug">
            <strong className="font-bold text-ink">Total</strong>{" "}
            <span className="text-[13px] font-normal text-slate-500">incl. VAT</span>
          </p>
          <button
            type="button"
            onClick={() => setDetailsOpen(true)}
            className="mt-1 rounded text-[13.5px] font-semibold text-brand-deep transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
          >
            Price breakdown
          </button>
        </div>
        <div className="shrink-0 text-right">
          <strong className="block whitespace-nowrap text-[22px] font-black leading-tight tabular-nums text-ink">
            {summaryTotalText}
          </strong>
          {selected && !props.quoteRequest && priceReady && currency !== "THB" && (
            <span className="mt-0.5 block text-[11.5px] text-slate-500">~{thb(total)}</span>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <section className="min-h-[calc(100svh-50px)] bg-white pb-28 lg:bg-[#F2F3F5] lg:pb-24" aria-live="polite">
      {/* Step 1 header (mobile keeps collapsible itinerary strip; desktop shows dedicated card above map) */}
      <BookingStepHeader
        title="Select your ride"
        nextLabel={props.quoteRequest ? "Booking details" : nextStepSubtitle}
        stepNumber={1}
        totalSteps={totalSteps}
        onBack={props.onEdit}
        pickup={props.pickup}
        dropoff={props.dropoff}
        date={props.date}
        time={props.time}
        passengers={passengers}
        luggage={luggage}
        vehicleName={selected?.name}
        returnTrip={props.returnTrip}
        returnDate={props.returnDate}
        returnTime={props.returnTime}
        quote={props.quote}
        area={props.area}
        onEditDate={props.onEditDate}
        onEditRoute={props.onEditRoute ?? props.onEdit}
        onEditTrip={props.onEditTrip ?? props.onEdit}
        onVehicleDetails={selected ? () => setInfoId(selected.id) : undefined}
        showMapInItinerary={false}
        hideItineraryBarOnDesktop={true}
      />

      <div className="mx-auto grid max-w-[1140px] items-start gap-5 bg-white px-3 py-2.5 lg:grid-cols-[minmax(0,1fr)_390px] lg:bg-transparent lg:px-6 lg:pt-4">
        {/* Main column: Mobile A → B map above vehicle cards + compact white vehicle cards */}
        <div className="min-w-0">
          {(props.quote?.pickup || props.quote?.encodedPolyline || props.area) && (
            <div className="mb-2.5 lg:hidden">
              <RouteMapPanel
                pickup={props.pickup}
                dropoff={props.dropoff}
                quote={props.quote}
                area={props.area}
                className="h-[185px] w-full rounded-xl border border-[#E3E5E8] sm:h-[210px]"
              />
            </div>
          )}
          {props.error ? (
            <div className="mb-3 rounded-xl border border-orange-200 bg-brand-soft/80 p-3.5 text-xs text-ink">
              <strong className="block font-bold">We couldn&apos;t calculate this route.</strong>
              <span className="mt-0.5 block text-slate-700">Please check your pickup and destination.</span>
              <div className="mt-2.5 flex gap-2">
                <button type="button" onClick={props.onEdit} className="min-h-9 rounded-full bg-white px-3.5 font-semibold text-ink">
                  Edit trip
                </button>
                <button type="button" onClick={props.onRetry} className="min-h-9 rounded-full bg-brand px-3.5 font-bold text-white">
                  Try again
                </button>
              </div>
            </div>
          ) : null}

          {!ready && !props.error && (
            <div className="mb-3 flex items-center gap-3 rounded-xl border border-[#E6E4DF] bg-white px-4 py-3 text-xs text-ink">
              <WaydidiBirdLoader size={28} label="Calculating route" />
              <span className="font-medium">Calculating your route and live prices…</span>
            </div>
          )}

          {props.quoteRequest && !props.hourly && (
            <div className="mb-3 rounded-xl border border-orange-200 bg-brand-wash p-3.5 text-xs text-ink">
              <strong className="block text-[14px] font-bold">Custom quote route</strong>
              <p className="mt-1 text-slate-700">
                This route is priced by our operations team. Choose your vehicle and add your trip details — we&apos;ll confirm your exact fixed price before any payment.
              </p>
            </div>
          )}

          {props.hourly && (
            <div className="mb-3 rounded-xl border border-orange-200 bg-brand-wash p-3.5 text-xs text-ink">
              <strong className="block text-[14px] font-bold">
                {props.hourly.hours}-hour private driver · {props.hourly.itinerary}
              </strong>
              <p className="mt-1 leading-relaxed text-slate-700">
                Service area: {props.hourly.serviceArea}. Fuel &amp; highway tolls included within city zone · Parking, attraction tickets &amp; intercity day trips extra.
              </p>
              {props.hourly.averageDurationMinutes && (
                <p className="mt-1 text-slate-700">Average travel time: {props.hourly.averageDurationMinutes} minutes</p>
              )}
              {!props.quoteRequest && (
                <p className="mt-1 text-slate-700">
                  Overtime: {amount(props.hourly.overtimeRate)} {code}/hour. First 15 minutes free, then each started hour is charged. Price held for 30 minutes.
                </p>
              )}
              {props.quoteRequest && (
                <p className="mt-1.5 font-medium text-ink">
                  {props.quoteRequestNote || "We’ll confirm your itinerary and price before payment."} Choose your vehicle and continue to request a quote.
                </p>
              )}
            </div>
          )}

          {/* Stacked compact Waydidi Vehicle Cards wrapped in Transitions.dev SkeletonReveal */}
          <SkeletonReveal
            loading={showSkeleton}
            cycleKey={props.searchCycle ?? 0}
            skeleton={<VehicleResultsSkeleton count={Math.max(3, props.vehicles.length)} />}
          >
          <ul className="grid gap-2.5">
            {props.vehicles.map((item) => {
              const active = item.id === selected?.id;
              const off = !ready || item.fits === false;
              const badge = !priceReady || item.fits === false ? null : item.bestForYou ? "best" : item.popular ? "popular" : null;
              const meta = VEHICLE_HIGHLIGHTS[item.id] ?? {
                subtitle: item.tagline,
                chips: ["Private door-to-door", "Fixed total price"] as [string, string],
              };
              const subtitle =
                item.id === "economy_sedan" && item.passengers !== undefined
                  ? `Ideal for up to ${item.passengers} people`
                  : meta.subtitle;
              const paxLabel = item.passengers !== undefined ? `1–${item.passengers}` : null;
              const bagsCount = item.bags;

              return (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={off}
                    aria-pressed={active}
                    onClick={() => {
                      props.onSelectVehicle(active ? "" : item.id);
                      if (active) {
                        props.onExtrasChange?.({ childSeats: 0, exchangeStop: false, ferryHotelPeople: 0 });
                      }
                    }}
                    className={`w-full rounded-xl border-[2.5px] px-3.5 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep disabled:cursor-not-allowed disabled:opacity-45 sm:px-4 sm:py-3 ${
                      active
                        ? "border-brand bg-brand-wash/70 shadow-[0_2px_10px_rgba(255,138,5,0.10)]"
                        : "border-[#E3E5E8] bg-white enabled:hover:border-brand/50"
                    }`}
                  >
                    {/* Top row: name + badge on left, price on right */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <strong className="text-[15px] font-bold leading-tight tracking-[-.01em] text-ink sm:text-[16px]">
                            {item.name}
                          </strong>
                          {badge === "best" && (
                            <span className="inline-flex items-center rounded-full bg-[#0FC964] text-white font-bold px-2.5 py-0.5 text-[10.5px] leading-none">
                              {t("vehicle.bestForYou")}
                            </span>
                          )}
                          {badge === "popular" && (
                            <span className="inline-flex items-center rounded-full bg-[#8B1A2B] text-white font-semibold px-2.5 py-0.5 text-[10.5px] leading-none">
                              Most popular
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[12px] font-medium leading-tight text-brand-deep">
                          {subtitle}
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <span className="block whitespace-nowrap leading-tight text-ink">
                          {!props.quoteRequest && (
                            <span className="text-[12px] font-semibold text-slate-600">{code} </span>
                          )}
                          <strong className="text-[16px] font-bold tabular-nums sm:text-[17px]">
                            {props.quoteRequest ? (
                              "On request"
                            ) : !priceReady || item.price === null ? (
                              <span
                                role="status"
                                aria-label="Loading quote"
                                className="inline-block h-4 w-16 animate-pulse rounded bg-slate-200"
                              />
                            ) : (
                              amount(item.price)
                            )}
                          </strong>
                        </span>
                        {!props.quoteRequest && priceReady && item.price !== null && currency !== "THB" && (
                          <span className="block text-[10.5px] leading-tight text-slate-500">~{thb(item.price)}</span>
                        )}
                        <span className="block text-[10.5px] leading-tight text-slate-400">
                          {props.hourly ? `${props.hourly.hours} hours` : props.returnTrip ? t("results.roundTrip") : t("results.totalPrice")}
                        </span>
                      </div>
                    </div>

                    {/* Middle row: compact vehicle image + 2 concise chips */}
                    <div className="mt-2 grid grid-cols-[96px_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[112px_minmax(0,1fr)]">
                      <span className="grid h-[46px] place-items-center sm:h-[52px]">
                        {item.image ? (
                          <Image
                            src={item.image}
                            alt=""
                            width={180}
                            height={110}
                            unoptimized
                            className={`max-h-[46px] w-full object-contain sm:max-h-[52px] ${item.id === "comfort_suv" ? "scale-110" : ""}`}
                          />
                        ) : (
                          <CarFront size={34} className="text-slate-400" aria-hidden="true" />
                        )}
                      </span>
                      <div className="flex flex-col items-start gap-1">
                        {meta.chips.map((chip) => (
                          <span
                            key={chip}
                            className={`inline-block rounded-md px-2 py-0.5 text-[11.5px] font-medium leading-4 text-ink ${
                              active ? "bg-white/95" : "bg-[#F4F5F7]"
                            }`}
                          >
                            {chip}
                          </span>
                        ))}
                      </div>
                    </div>

                    {item.fits === false && (
                      <p className="mt-1.5 text-[11.5px] font-semibold text-danger">Too small for your group</p>
                    )}

                    {/* Bottom divider row: compact passenger/bag/carry-on icons + details trigger + selected check */}
                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-black/8 pt-2 text-[11.5px] text-slate-600">
                      <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        {paxLabel !== null && (
                          <span className="inline-flex items-center gap-1 font-medium">
                            <Users size={13} className="text-slate-500" aria-hidden="true" />
                            <span>{paxLabel}</span>
                          </span>
                        )}
                        {bagsCount !== undefined && (
                          <>
                            <span className="inline-flex items-center gap-1 font-medium">
                              <Luggage size={13} className="text-slate-500" aria-hidden="true" />
                              <span>{bagsCount} bags</span>
                            </span>
                            <span className="inline-flex items-center gap-1 font-medium">
                              <Briefcase size={12} className="text-slate-500" aria-hidden="true" />
                              <span>{bagsCount} carry-ons</span>
                            </span>
                          </>
                        )}
                        <span
                          role="button"
                          tabIndex={0}
                          aria-label={`${item.name} details`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setInfoId(item.id);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              e.stopPropagation();
                              setInfoId(item.id);
                            }
                          }}
                          className="inline-flex items-center gap-0.5 rounded-full px-1 py-0.5 text-brand-deep hover:bg-brand-soft/70"
                        >
                          <CircleHelp size={13} aria-hidden="true" />
                          <span className="font-semibold">Details</span>
                        </span>
                      </span>

                      <span
                        aria-hidden="true"
                        className={`grid size-5 shrink-0 place-items-center rounded-full border-[1.5px] transition ${
                          active ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-transparent"
                        }`}
                      >
                        <Check size={11} strokeWidth={3} />
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
          </SkeletonReveal>

          {/* Inline Additional service section directly below the vehicle cards */}
          {props.onExtrasChange && selected && selected.fits !== false && !showSkeleton && (
            <div className="mt-4">
              <h2 className="text-[15px] font-bold tracking-[-.01em] text-ink sm:text-[16px]">
                Additional service
              </h2>
              <p className="mt-0.5 text-[12px] text-slate-500">{t("addons.subtitle")}</p>
              <div className="mt-2.5 grid gap-2.5">
                {ferryAvailable && (
                  <div
                    role="group"
                    aria-label={t("addons.ferryHotel")}
                    onClick={() => {
                      if (ferry > 0) setExtras({ ferryHotelPeople: 0 });
                      else if (maxFerry > 0) setExtras({ ferryHotelPeople: 1 });
                    }}
                    className={`w-full cursor-pointer rounded-xl border-[1.5px] px-3.5 py-2.5 text-left transition sm:px-4 sm:py-3 ${
                      ferry > 0
                        ? "border-brand bg-brand-wash/70 shadow-[0_2px_10px_rgba(255,138,5,0.10)]"
                        : "border-[#E3E5E8] bg-white hover:border-brand/50"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Image
                        src="/ferry-3d.webp"
                        alt=""
                        width={42}
                        height={42}
                        unoptimized
                        className="size-10 shrink-0 object-contain"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <strong className="text-[14px] font-bold leading-tight text-ink sm:text-[15px]">
                            {t("addons.ferryHotel")}
                          </strong>
                          <span className="shrink-0 whitespace-nowrap text-[13px] font-bold text-ink">
                            {ferry > 0 ? `+${money(FERRY_HOTEL_THB * ferry)}` : `+${money(FERRY_HOTEL_THB)}`}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11.5px] leading-4 text-slate-500">{t("addons.ferryHotelDesc")}</p>
                        <div className="mt-2 flex items-center justify-between gap-2 border-t border-black/8 pt-2">
                          <span className="text-[11.5px] font-medium text-brand-deep">
                            +{t("addons.perPerson", { price: money(FERRY_HOTEL_THB) })}
                          </span>
                          <span
                            className="flex items-center gap-2.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              aria-label="Fewer ferry tickets"
                              disabled={ferry === 0}
                              onClick={() => setExtras({ ferryHotelPeople: ferry - 1 })}
                              className="grid size-7 place-items-center rounded-full border border-[#D9D9D9] bg-white text-ink disabled:opacity-35"
                            >
                              <Minus size={14} aria-hidden="true" />
                            </button>
                            <span className="w-4 text-center text-[13.5px] font-bold tabular-nums text-ink" aria-live="polite">
                              {ferry}
                            </span>
                            <button
                              type="button"
                              aria-label="More ferry tickets"
                              disabled={ferry >= maxFerry}
                              onClick={() => setExtras({ ferryHotelPeople: ferry + 1 })}
                              className="grid size-7 place-items-center rounded-full border border-brand bg-brand text-white disabled:opacity-35"
                            >
                              <Plus size={14} aria-hidden="true" />
                            </button>
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Child seat card */}
                <div
                  role="group"
                  aria-label={t("addons.childSeat")}
                  onClick={() => {
                    if (seats > 0) setExtras({ childSeats: 0 });
                    else if (maxSeats > 0) setExtras({ childSeats: 1 });
                  }}
                  className={`w-full cursor-pointer rounded-xl border-[1.5px] px-3.5 py-2.5 text-left transition sm:px-4 sm:py-3 ${
                    seats > 0
                      ? "border-brand bg-brand-wash/70 shadow-[0_2px_10px_rgba(255,138,5,0.10)]"
                      : "border-[#E3E5E8] bg-white hover:border-brand/50"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Image
                      src="/addon-child-seat.webp"
                      alt=""
                      width={42}
                      height={42}
                      unoptimized
                      className="size-10 shrink-0 object-contain"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <strong className="text-[14px] font-bold leading-tight text-ink sm:text-[15px]">
                          {t("addons.childSeat")}
                        </strong>
                        <span className="shrink-0 whitespace-nowrap text-[13px] font-bold text-ink">
                          {seats > 0
                            ? addonPrice(Math.max(0, seats - freeNow.childSeats) * CHILD_SEAT_THB)
                            : `+${money(CHILD_SEAT_THB)}`}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11.5px] leading-4 text-slate-500">
                        {t("addons.childSeatDesc", { max: maxSeats })}
                      </p>
                      <div className="mt-2 flex items-center justify-between gap-2 border-t border-black/8 pt-2">
                        <span className="text-[11.5px] font-medium text-brand-deep">
                          {freeSeatsMax ? (
                            <>
                              <span className="text-success">
                                {freeSeatsMax} free (
                                {[props.memberTier?.freeChildSeats ? props.memberTier.name : null, props.giftVouchers?.childSeat ? "gift" : null]
                                  .filter(Boolean)
                                  .join(" + ")}
                                )
                              </span>{" "}
                              · then {t("addons.each", { price: money(CHILD_SEAT_THB) })}
                            </>
                          ) : (
                            t("addons.each", { price: money(CHILD_SEAT_THB) })
                          )}
                        </span>
                        <span
                          className="flex items-center gap-2.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            aria-label="Remove child seat"
                            disabled={seats === 0}
                            onClick={() => setExtras({ childSeats: seats - 1 })}
                            className="grid size-7 place-items-center rounded-full border border-[#D9D9D9] bg-white text-ink disabled:opacity-35"
                          >
                            <Minus size={14} aria-hidden="true" />
                          </button>
                          <span className="w-4 text-center text-[13.5px] font-bold tabular-nums text-ink" aria-live="polite">
                            {seats}
                          </span>
                          <button
                            type="button"
                            aria-label="Add child seat"
                            disabled={seats >= maxSeats}
                            onClick={() => setExtras({ childSeats: seats + 1 })}
                            className="grid size-7 place-items-center rounded-full border border-brand bg-brand text-white disabled:opacity-35"
                          >
                            <Plus size={14} aria-hidden="true" />
                          </button>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Currency exchange stop card */}
                <button
                  type="button"
                  aria-pressed={exchange}
                  onClick={() => setExtras({ exchangeStop: !exchange })}
                  className={`w-full rounded-xl border-[1.5px] px-3.5 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep sm:px-4 sm:py-3 ${
                    exchange
                      ? "border-brand bg-brand-wash/70 shadow-[0_2px_10px_rgba(255,138,5,0.10)]"
                      : "border-[#E3E5E8] bg-white hover:border-brand/50"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Image
                      src="/addon-currency-exchange.webp"
                      alt=""
                      width={42}
                      height={42}
                      unoptimized
                      className="size-10 shrink-0 object-contain"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <strong className="text-[14px] font-bold leading-tight text-ink sm:text-[15px]">
                          {t("addons.exchange")}
                        </strong>
                        <span className="shrink-0 whitespace-nowrap text-[13px] font-bold text-ink">
                          {props.memberTier?.freeExchangeStop || props.giftVouchers?.exchangeStop ? (
                            <span className="text-success">Free</span>
                          ) : (
                            `+${money(EXCHANGE_STOP_THB)}`
                          )}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11.5px] leading-4 text-slate-500">{t("addons.exchangeDesc")}</p>
                      <div className="mt-2 flex items-center justify-between gap-2 border-t border-black/8 pt-2">
                        <span className="text-[11.5px] font-medium text-brand-deep">
                          {props.memberTier?.freeExchangeStop || props.giftVouchers?.exchangeStop ? (
                            <>
                              <s className="font-normal text-slate-400">+{money(EXCHANGE_STOP_THB)}</s>{" "}
                              <span className="text-success">
                                Free ({props.memberTier?.freeExchangeStop ? props.memberTier.name : "gift"})
                              </span>
                            </>
                          ) : (
                            "Quick stop on the way"
                          )}
                        </span>
                        <span
                          aria-hidden="true"
                          className={`grid size-5 shrink-0 place-items-center rounded-full border-[1.5px] transition ${
                            exchange ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-transparent"
                          }`}
                        >
                          <Check size={11} strokeWidth={3} />
                        </span>
                      </div>
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Desktop right column: Itinerary card ABOVE clean A → B map */}
        <aside className="hidden flex-col gap-4 lg:sticky lg:top-6 lg:flex" aria-label="Itinerary and route map">
          {itineraryCard}
          <div className="overflow-hidden rounded-[20px] border border-[#E6E4DF] bg-white p-3 shadow-sm">
            <RouteMapPanel
              pickup={props.pickup}
              dropoff={props.dropoff}
              quote={props.quote}
              area={props.area}
              className="h-[240px] w-full"
            />
          </div>
        </aside>
      </div>

      {/* Mobile Compact Sticky Bottom CTA Bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#EAECEF] bg-white px-3.5 pb-[max(10px,env(safe-area-inset-bottom))] pt-2 shadow-[0_-6px_18px_rgba(33,20,10,0.06)] lg:hidden">
        <div className="mx-auto max-w-[640px]">
          <button
            type="button"
            onClick={() => setDetailsOpen(true)}
            aria-label="Open price details"
            className="flex w-full items-center justify-between gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
          >
            <span className="min-w-0">
              <span className="flex items-baseline gap-1">
                <strong className="whitespace-nowrap text-[15px] font-black text-ink">{summaryTotalText}</strong>
                {selected && !props.quoteRequest && <span className="text-[12.5px] text-slate-600">total</span>}
              </span>
              <span className="block text-[11px] leading-tight text-slate-500">
                {!selected
                  ? "Select a vehicle"
                  : !props.quoteRequest && priceReady && currency !== "THB"
                    ? `~${thb(total)} · Incl. VAT`
                    : "Incl. VAT"}
              </span>
            </span>

            <span className="flex shrink-0 items-center gap-2">
              {selected && extrasCount > 0 && (
                <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-[11.5px] font-bold text-brand-deep">
                  +{extrasCount} add-on{extrasCount === 1 ? "" : "s"}
                </span>
              )}
              <ChevronRight size={20} className="shrink-0 text-slate-600" aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={props.onContinue}
            className="mt-2 flex min-h-[44px] w-full items-center justify-center rounded-full bg-brand px-5 text-[15px] font-bold text-white shadow-sm transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {mobileCtaLabel}
          </button>
        </div>
      </div>

      {/* Desktop Horizontal Sticky Bottom Navigation Bar (Back + Next) */}
      <div className="fixed inset-x-0 bottom-0 z-40 hidden rounded-t-[20px] border-t border-[#EAECEF] bg-white px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-6px_22px_rgba(33,20,10,0.08)] lg:block">
        <div className="mx-auto flex max-w-[1140px] items-center justify-between gap-3 sm:px-2">
          <button
            type="button"
            onClick={props.onEdit}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#FFF3E6] px-5 text-[15px] font-bold text-[#A64F00] transition hover:bg-[#FFE6CC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
          >
            <ArrowLeft size={17} aria-hidden="true" />
            <span>Back</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={props.onContinue}
            className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-brand px-6 text-[15px] font-bold text-white shadow-sm transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {ctaLabel}
          </button>
        </div>
      </div>

      {/* Vehicle details bottom sheet */}
      <DialogPrimitive.Root
        open={Boolean(info)}
        onOpenChange={(open) => {
          if (!open) setInfoId(null);
        }}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-[80] bg-black/45 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <DialogPrimitive.Content className="font-home fixed inset-x-0 bottom-0 z-[81] flex max-h-[85dvh] flex-col rounded-t-[24px] bg-white text-ink shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom sm:inset-x-auto sm:left-1/2 sm:w-[520px] sm:-translate-x-1/2">
            {info && (
              <>
                <div className="mx-auto mt-3 h-1.5 w-12 rounded-full bg-slate-300" aria-hidden="true" />
                <div className="flex items-center justify-between px-5 pt-4">
                  <DialogPrimitive.Title className="text-[22px] font-black leading-tight">Vehicle details</DialogPrimitive.Title>
                  <DialogPrimitive.Close className="grid size-10 place-items-center rounded-full hover:bg-slate-100" aria-label="Close">
                    <X size={22} />
                  </DialogPrimitive.Close>
                </div>
                <div className="flex-1 overflow-y-auto px-5 pb-4">
                  <div className="flex flex-wrap items-center gap-2.5 border-b border-[#ECEAE4] py-4">
                    <p className="text-[17px] font-bold">Class: {info.name}</p>
                    {info.bestForYou && (
                      <span className="inline-flex items-center rounded-full bg-[#0FC964] text-white font-bold px-2.5 py-0.5 text-[12px]">
                        {t("vehicle.bestForYou")}
                      </span>
                    )}
                    {info.popular && info.id !== cheapest?.id && (
                      <span className="inline-flex items-center rounded-full bg-[#8B1A2B] text-white font-semibold px-2.5 py-0.5 text-[12px]">
                        Most popular
                      </span>
                    )}
                  </div>
                  <DialogPrimitive.Description className="sr-only">
                    Vehicle details and price for {info.name}
                  </DialogPrimitive.Description>
                  <h3 className="mt-5 text-[15px] font-bold">Capacity &amp; model</h3>
                  <ul className="mt-3 grid gap-2.5 text-[15px] text-slate-700">
                    <li className="flex items-center gap-3">
                      <CarFront size={18} className="text-brand-deep" aria-hidden="true" />
                      {VEHICLE_MODELS[info.id] ?? info.tagline}
                    </li>
                    {info.passengers !== undefined && (
                      <li className="flex items-center gap-3">
                        <Users size={18} className="text-brand-deep" aria-hidden="true" />
                        Up to {info.passengers} passengers
                      </li>
                    )}
                    {info.bags !== undefined && (
                      <li className="flex items-center gap-3">
                        <Luggage size={18} className="text-brand-deep" aria-hidden="true" />
                        Up to {info.bags} checked bags + {info.bags} carry-ons
                      </li>
                    )}
                  </ul>
                  <h3 className="mt-5 text-[15px] font-bold">Included</h3>
                  <ul className="mt-3 grid gap-2 text-[15px] text-slate-700">
                    {[
                      "Private car and driver for your group",
                      "Door-to-door",
                      "Fixed price agreed before you book",
                      waitingLine(props.pickup, locale),
                      ...lines.included,
                    ].map((line) => (
                      <li key={line} className="flex items-center gap-2.5">
                        <Check size={17} className="shrink-0 text-success" aria-hidden="true" />
                        {line}
                      </li>
                    ))}
                  </ul>
                  {lines.excluded.length > 0 && (
                    <>
                      <h3 className="mt-5 text-[15px] font-bold">Excluded</h3>
                      <ul className="mt-3 grid gap-2 text-[15px] text-slate-700">
                        {lines.excluded.map((line) => (
                          <li key={line} className="flex items-center gap-2.5">
                            <X size={17} className="shrink-0" aria-hidden="true" />
                            {line}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  <h3 className="mt-5 text-[15px] font-bold">Price breakdown</h3>
                  {props.returnTrip && props.priceBreakdown?.[info.id] ? (
                    <>
                      <p className="mt-2.5 flex justify-between text-[15px] text-slate-600">
                        <span>Outward</span>
                        <span>{money(props.priceBreakdown[info.id].outbound)}</span>
                      </p>
                      <p className="mt-1.5 flex justify-between text-[15px] text-slate-600">
                        <span>Return</span>
                        <span>{money(props.priceBreakdown[info.id].return)}</span>
                      </p>
                    </>
                  ) : (
                    <p className="mt-2.5 flex justify-between text-[15px] text-slate-600">
                      <span>Outward</span>
                      <span>{fareText(info.price)}</span>
                    </p>
                  )}
                  <p className="mt-3 flex justify-between border-t border-[#ECEAE4] pt-3 text-[16px] font-bold">
                    <span>Total</span>
                    <span>{fareText(props.priceBreakdown?.[info.id]?.total ?? info.price)}</span>
                  </p>
                </div>
                <div className="px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-2">
                  <DialogPrimitive.Close className="h-12 w-full rounded-full bg-brand text-[16px] font-black text-white transition hover:bg-brand-hover">
                    Close
                  </DialogPrimitive.Close>
                </div>
              </>
            )}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      {/* Price details bottom popup */}
      <DialogPrimitive.Root open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-[80] bg-black/45 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <DialogPrimitive.Content className="font-home fixed inset-x-0 bottom-0 z-[81] flex max-h-[85dvh] flex-col rounded-t-[24px] bg-white px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3 text-ink shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom sm:inset-x-auto sm:left-1/2 sm:w-[520px] sm:-translate-x-1/2">
            <div className="mx-auto h-1 w-12 rounded-full bg-slate-300" aria-hidden="true" />
            <div className="flex items-center justify-between pt-4">
              <div>
                <DialogPrimitive.Title className="text-[22px] font-bold tracking-[-.02em] leading-tight">
                  Price details
                </DialogPrimitive.Title>
                <DialogPrimitive.Description className="sr-only">
                  Transport, additional services and total fare breakdown
                </DialogPrimitive.Description>
              </div>
              <DialogPrimitive.Close
                className="grid size-9 place-items-center rounded-full bg-slate-100 text-brand-deep transition hover:bg-orange-50"
                aria-label="Close"
              >
                <X size={19} />
              </DialogPrimitive.Close>
            </div>

            <div className="mt-5 space-y-4 overflow-y-auto">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[15.5px] font-bold leading-snug text-ink">Transport</p>
                  {selected ? (
                    <p className="mt-0.5 text-[13.5px] text-slate-600">
                      {selected.name}
                      {props.returnTrip ? " (Round trip)" : ""}
                    </p>
                  ) : (
                    <p className="mt-0.5 text-[13.5px] text-slate-500">Select a vehicle</p>
                  )}
                  {props.returnTrip && selected && props.priceBreakdown?.[selected.id] && (
                    <div className="mt-1.5 space-y-0.5 text-[12.5px] text-slate-500">
                      <p>Outward: {money(props.priceBreakdown[selected.id].outbound)}</p>
                      <p>Return: {money(props.priceBreakdown[selected.id].return)}</p>
                    </div>
                  )}
                </div>
                <strong className="shrink-0 whitespace-nowrap text-[15.5px] font-bold tabular-nums text-ink">
                  {!selected ? "—" : fareText(transportTotal)}
                </strong>
              </div>

              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-[15.5px] font-bold leading-snug text-ink">
                    <span>Additional services</span>
                    {selected && extrasCount > 0 && (
                      <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-bold text-brand-deep">
                        +{extrasCount} add-on{extrasCount === 1 ? "" : "s"}
                      </span>
                    )}
                  </p>
                  {selectedAddonLabels.length > 0 && (
                    <p className="mt-0.5 text-[13px] text-slate-600">{selectedAddonLabels.join(" · ")}</p>
                  )}
                </div>
                <strong className="shrink-0 whitespace-nowrap text-[15.5px] font-bold tabular-nums text-ink">
                  {!selected || props.quoteRequest ? "—" : money(extrasTotal)}
                </strong>
              </div>

              {(!props.quoteRequest || lines.included.length > 0) && (
                <div className="space-y-1.5 border-t border-[#ECEAE4] pt-3.5 text-[13px] text-slate-600">
                  {!props.quoteRequest && (
                    <p className="flex items-center gap-2">
                      <Check size={15} className="shrink-0 text-success" aria-hidden="true" />
                      All prices are fixed totals for your private ride
                    </p>
                  )}
                  {lines.included.map((line) => (
                    <p key={line} className="flex items-center gap-2">
                      <Check size={15} className="shrink-0 text-success" aria-hidden="true" />
                      {line}
                    </p>
                  ))}
                </div>
              )}

              <div className="border-t border-[#ECEAE4] pt-4">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-[15px] font-medium text-ink">Total</span>
                  <strong className="whitespace-nowrap text-[22px] font-black tabular-nums text-ink">
                    {summaryTotalText}
                  </strong>
                </div>
                {selected && !props.quoteRequest && priceReady && currency !== "THB" && (
                  <p className="mt-1 text-right text-[12px] text-slate-500">
                    Approx. {thb(total)} · Incl. VAT
                  </p>
                )}
              </div>
            </div>

            <DialogPrimitive.Close className="mt-6 flex h-12 w-full items-center justify-center rounded-full bg-brand text-[16px] font-bold text-white transition hover:bg-brand-hover">
              Close
            </DialogPrimitive.Close>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </section>
  );
}

// Shared by the fallback hourly vehicle step when no area map is present.
export function VehicleOption({
  item,
  active,
  disabled = false,
  note,
  priceText,
  onSelect,
}: {
  item: Vehicle;
  active: boolean;
  disabled?: boolean;
  note?: string;
  priceText?: string;
  onSelect: () => void;
}) {
  const { t } = useI18n();
  const tooSmall = item.fits === false;
  const { money } = useCurrency();
  return (
    <button
      type="button"
      disabled={disabled || tooSmall}
      onClick={onSelect}
      aria-pressed={active}
      className={`relative grid min-h-[118px] w-full grid-cols-[92px_1fr_auto] items-center gap-3 rounded-[22px] border-2 p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep disabled:cursor-not-allowed disabled:opacity-45 ${
        active ? "border-brand bg-cream shadow-md shadow-orange-950/5" : "border-slate-200 bg-white enabled:hover:border-orange-200"
      }`}
    >
      {(item.bestForYou || item.popular) && (
        <span className={`absolute -top-2.5 left-4 rounded-full px-2.5 py-0.5 text-[11px] uppercase tracking-[.06em] ${item.bestForYou ? "bg-[#0FC964] text-white font-bold" : "bg-[#8B1A2B] text-white font-semibold"}`}>
          {item.bestForYou ? t("vehicle.bestForYou") : "Most popular"}
        </span>
      )}
      <span className="grid h-[82px] place-items-center">
        {item.image ? (
          <Image src={item.image} alt="" width={184} height={156} unoptimized className="max-h-[78px] w-full object-contain" />
        ) : (
          <span className="grid size-16 place-items-center rounded-full bg-brand-soft text-brand-deep">
            <CarFront size={30} aria-hidden="true" />
          </span>
        )}
      </span>
      <span className="min-w-0">
        <strong className="block text-base text-ink">{item.name}</strong>
        <span className="mt-1 block text-xs text-slate-600">{item.tagline}</span>
        {tooSmall && <span className="mt-1 block text-xs font-semibold text-danger">Too small for your group</span>}
      </span>
      <span className="text-right">
        <strong className="block text-lg font-black text-ink">
          {priceText ?? (item.price !== null ? money(item.price) : "—")}
        </strong>
        {note && <span className="block text-xs text-slate-500">{note}</span>}
      </span>
    </button>
  );
}
