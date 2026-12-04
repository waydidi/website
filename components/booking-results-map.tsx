"use client";

import {
  ArrowRightLeft,
  Briefcase,
  CarFront,
  Check,
  ChevronRight,
  CircleHelp,
  Flame,
  Luggage,
  Minus,
  Pencil,
  Plus,
  ThumbsUp,
  Users,
  X,
} from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useCurrency } from "@/components/use-currency";
import { useI18n } from "@/components/i18n-provider";
import { CancelCalendar3D } from "@/components/icons/cancel-calendar-3d";
import { inclusionLines, parseInclusions, type Inclusions } from "@/lib/route-inclusions";
import { waitingLine } from "@/lib/waiting-policy";
import { addonsTotal, CHILD_SEAT_THB, EXCHANGE_STOP_THB, FERRY_HOTEL_THB } from "@/lib/addons";
import { tierFreeAddons, type Tier } from "@/lib/member-tier-rules";
import { freeAddonsWithGifts } from "@/lib/gift-rules";
import { FULL_REFUND_HOURS, PARTIAL_REFUND_HOURS, PARTIAL_REFUND_PERCENT } from "@/lib/refund-policy";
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
  comfort_bmw: "BMW 3 Series or similar",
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
  comfort_bmw: {
    subtitle: "Executive sedan comfort",
    chips: ["Quiet business cabin", "Smooth highway ride"],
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

function cancelDeadlineAt(date: string, time: string, hours = FULL_REFUND_HOURS) {
  return new Date(`${date}T${time}:00+07:00`).getTime() - hours * 3600_000;
}

function cancelDeadline(date: string, time: string, hours = FULL_REFUND_HOURS) {
  const value = new Date(cancelDeadlineAt(date, time, hours));
  const day = value.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Bangkok" });
  const clock = value.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }).toLowerCase();
  return `${day}, ${clock}`;
}

function clockLabel(date: string, time: string, addMinutes = 0) {
  const value = new Date(new Date(`${date}T${time}:00+07:00`).getTime() + addMinutes * 60_000);
  return value.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
}

function longDate(date: string) {
  return new Date(`${date}T12:00:00+07:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" });
}

function placeParts(value: string) {
  const [head, ...rest] = value.split(",");
  return { name: head?.trim() || value, detail: rest.join(",").trim() };
}

export function BookingResultsMap(props: Props) {
  const [arrivedFor, setArrivedFor] = useState<{ key: string; text: string | null }>({ key: "", text: null });
  const arrivedPoint = props.quote?.dropoff
    ? { lat: props.quote.dropoff.latitude, lng: props.quote.dropoff.longitude }
    : props.area?.dropoff ?? null;
  const arrivedKey = `${props.dropoff}|${arrivedPoint?.lat ?? ""}|${arrivedPoint?.lng ?? ""}`;
  useEffect(() => {
    const [place, lat, lng] = arrivedKey.split("|");
    if (!place.trim()) return;
    const ctrl = new AbortController();
    fetch(`/api/arrived?place=${encodeURIComponent(place)}${lat ? `&lat=${lat}&lng=${lng}` : ""}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? (r.json() as Promise<{ text: string | null }>) : { text: null }))
      .then((d) => setArrivedFor({ key: arrivedKey, text: d.text }))
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [arrivedKey]);
  const arrived = arrivedFor.key === arrivedKey ? arrivedFor.text : null;

  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [infoId, setInfoId] = useState<string | null>(null);
  const info = props.vehicles.find((v) => v.id === infoId) ?? null;

  const seats = props.childSeats ?? 0;
  const exchange = props.exchangeStop ?? false;
  const maxSeats = Math.min(4, Math.max(1, props.passengers ?? 4));
  const ferry = props.ferryHotelPeople ?? 0;
  const maxFerry = Math.max(1, props.passengers ?? 1);
  const extrasCount = seats + (exchange ? 1 : 0) + ferry;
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
  const lines = inclusionLines(inclusions, locale);

  const selected = props.vehicles.find((item) => item.id === props.selectedVehicle) ?? props.vehicles[0];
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
  const selectedAddonLabels = [
    ferryAvailable && ferry > 0 ? `${ferry} × ${t("addons.ferryHotel")}` : "",
    seats > 0 ? `${seats} × ${t("addons.childSeat")}` : "",
    exchange ? t("addons.exchange") : "",
  ].filter(Boolean);
  const passengers = props.passengers ?? 2;
  const luggage = props.luggage ?? Math.min(2, passengers);
  const { currency, money, thb } = useCurrency();

  const ready = Boolean(props.quote || props.quoteRequest || (props.area && props.checkoutReady !== false));
  const priceReady = ready && !props.loading && props.checkoutReady !== false && (props.quoteRequest || selected?.price !== null);
  const showSkeleton = !props.error && !props.quoteRequest && (!ready || props.loading || props.checkoutReady === false);
  const disabled = !ready || props.loading || !selected || selected.fits === false || props.checkoutReady === false || (!props.quoteRequest && selected.price === null);
  const fareText = (value: number | null) => (props.quoteRequest ? "Quote on request" : !priceReady || value === null ? "Calculating…" : money(value));
  const [code, amount] = [money(0).split(" ")[0], (v: number) => money(v).split(" ")[1]];

  const totalSteps = props.totalSteps ?? 3;
  const nextStepSubtitle = props.nextStepLabel ?? "Passenger details";
  const ctaLabel = props.quoteRequest
    ? "Request a quote"
    : props.nextStepLabel
      ? `Next: ${props.nextStepLabel}`
      : "Continue";

  const bookingSummary = (
    <>
      <div className="flex items-center justify-between">
        <strong className="text-[17px] font-bold text-ink">
          {props.hourly ? `${props.hourly.hours}-hour private driver` : props.returnTrip ? "Return" : "One way"}
        </strong>
        <span className="flex items-center gap-2 rounded-full border border-[#E5E7EB] px-3.5 py-1 text-[14px] font-medium text-ink">
          <Users size={16} aria-hidden="true" />
          {passengers} Passenger{passengers === 1 ? "" : "s"}
        </span>
      </div>

      <Leg
        title="Travel Date"
        date={props.date}
        time={props.time}
        from={props.pickup}
        to={props.dropoff}
        quote={props.quote}
        onEdit={() => {
          setDetailsOpen(false);
          (props.onEditRoute ?? props.onEdit)();
        }}
      />
      {props.returnTrip && props.returnDate && props.returnTime ? (
        <Leg
          title="Return"
          date={props.returnDate}
          time={props.returnTime}
          from={props.dropoff}
          to={props.pickup}
          quote={props.returnQuote ?? null}
          onEdit={() => {
            setDetailsOpen(false);
            (props.onEditRoute ?? props.onEdit)();
          }}
        />
      ) : (
        !props.hourly && (
          <button
            type="button"
            onClick={() => {
              setDetailsOpen(false);
              (props.onAddReturn ?? props.onEditRoute ?? props.onEdit)();
            }}
            className="mt-6 flex h-12 w-full items-center justify-center gap-2.5 rounded-xl border border-dashed border-[#D1D5DB] text-[15px] font-semibold text-ink transition hover:border-brand hover:bg-brand-wash/40"
          >
            <ArrowRightLeft size={18} className="text-brand-deep" aria-hidden="true" />
            Add return
          </button>
        )
      )}

      <div className="mt-6 border-t border-[#ECEAE4] pt-5">
        <h3 className="text-[17px] font-bold text-ink">Includes</h3>
        {props.returnTrip && selected && props.priceBreakdown?.[selected.id] && (
          <>
            <p className="mt-4 flex justify-between text-[15px] text-slate-600">
              <span>Outward</span>
              <span>{money(props.priceBreakdown[selected.id].outbound)}</span>
            </p>
            <p className="mt-2 flex justify-between text-[15px] text-slate-600">
              <span>Return</span>
              <span>{money(props.priceBreakdown[selected.id].return)}</span>
            </p>
          </>
        )}
        {!props.quoteRequest && (
          <p className="mt-3 flex items-center gap-2 text-[14px] text-slate-600">
            <Check size={16} className="shrink-0 text-success" aria-hidden="true" />
            All prices are fixed totals for your private ride
          </p>
        )}
        {lines.included.map((line) => (
          <p key={line} className="mt-2 flex items-center gap-2 text-[14px] text-slate-600">
            <Check size={16} className="shrink-0 text-success" aria-hidden="true" />
            {line}
          </p>
        ))}
        {seats > 0 && (
          <p className="mt-3 flex justify-between text-[15px] text-slate-600">
            <span>Child seat × {seats}</span>
            <span>{addonPrice(Math.max(0, seats - freeNow.childSeats) * CHILD_SEAT_THB)}</span>
          </p>
        )}
        {ferryAvailable && ferry > 0 && (
          <p className="mt-2 flex justify-between text-[15px] text-slate-600">
            <span>Ferry &amp; hotel transfer × {ferry}</span>
            <span>{addonPrice(FERRY_HOTEL_THB * ferry)}</span>
          </p>
        )}
        {exchange && (
          <p className="mt-2 flex justify-between text-[15px] text-slate-600">
            <span>Currency exchange stop</span>
            <span>{addonPrice(freeNow.exchangeStop ? 0 : EXCHANGE_STOP_THB)}</span>
          </p>
        )}
        <p className="mt-4 flex items-center justify-between border-t border-[#ECEAE4] pt-4">
          <span className="text-[16px] font-semibold text-ink">Total</span>
          <strong className="text-[22px] font-black text-ink">{fareText(total)}</strong>
        </p>
        <p className="mt-1 text-right text-[13px] text-slate-500">
          {!props.quoteRequest && priceReady && currency !== "THB" ? `~${thb(total)} · charged in THB` : selected?.name}
        </p>
      </div>
    </>
  );

  return (
    <section className="min-h-[calc(100svh-50px)] bg-white pb-28 lg:bg-[#F2F3F5]" aria-live="polite">
      {/* Step 1 header + Expandable Itinerary (with clean A → B map, no traffic colors) */}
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
      />

      <div className="mx-auto grid max-w-[1140px] items-start gap-5 bg-white px-3 py-2.5 lg:grid-cols-[minmax(0,1fr)_390px] lg:bg-transparent lg:px-6 lg:pt-3">
        {/* Main column: Mobile A → B map above vehicle cards + compact white vehicle cards */}
        <div className="min-w-0">
          {(props.quote?.pickup || props.area) && (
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
              <strong className="block text-[14px] font-bold">Live pricing isn&apos;t connected yet.</strong>
              <p className="mt-1 text-slate-700">
                Choose your vehicle and add your details. We&apos;ll confirm the exact price with you before anything is charged.
              </p>
            </div>
          )}

          {props.hourly && (
            <div className="mb-3 rounded-xl border border-orange-200 bg-brand-wash p-3.5 text-xs text-ink">
              <strong className="block text-[14px] font-bold">
                {props.hourly.hours}-hour private driver · {props.hourly.itinerary}
              </strong>
              <p className="mt-1 text-slate-700">
                Service area: {props.hourly.serviceArea}. Unlimited kilometres within the approved itinerary. Fuel, tolls, parking, ferries and driver return travel included.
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

          {arrived && (
            <p className="mb-2.5 flex items-center gap-2 truncate rounded-lg bg-success-soft px-3 py-1.5 text-[12px] font-semibold text-success">
              <span className="size-1.5 shrink-0 rounded-full bg-[#00B14F]" aria-hidden="true" />
              {arrived}
            </p>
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
                    onClick={() => props.onSelectVehicle(item.id)}
                    className={`w-full rounded-xl border-[1.5px] px-3.5 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep disabled:cursor-not-allowed disabled:opacity-45 sm:px-4 sm:py-3 ${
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
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#0FC964] px-2 py-0.5 text-[10.5px] font-bold leading-none text-white">
                              <ThumbsUp size={10} aria-hidden="true" />
                              {t("vehicle.bestForYou")}
                            </span>
                          )}
                          {badge === "popular" && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-[10.5px] font-semibold leading-none text-brand-deep">
                              <Flame size={10} aria-hidden="true" />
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
          {props.onExtrasChange && (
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
                      if (ferry === 0 && maxFerry > 0) setExtras({ ferryHotelPeople: 1 });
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
                    if (seats === 0 && maxSeats > 0) setExtras({ childSeats: 1 });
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

          {/* Free cancellation banner */}
          {ready &&
            !props.quoteRequest &&
            (cancelDeadlineAt(props.date, props.time) > clock ? (
              <div className="mt-3.5 flex items-center gap-3 rounded-xl border border-[#BFE8CF] bg-gradient-to-br from-[#F1FBF5] to-[#E6F7EE] p-3">
                <CancelCalendar3D size={42} className="shrink-0" />
                <div className="min-w-0">
                  <p className="text-[13.5px] font-bold text-[#17563A]">FREE Cancellation {FULL_REFUND_HOURS}H</p>
                  <p className="mt-0.5 text-[11.5px] leading-4 text-[#2B6A4D]">
                    Book today, lock the price. Cancel free until{" "}
                    <strong className="font-semibold text-[#17563A]">{cancelDeadline(props.date, props.time)}</strong>. After that,{" "}
                    {PARTIAL_REFUND_PERCENT}% is refunded until {PARTIAL_REFUND_HOURS} hours before pickup.{" "}
                    <a href="/refund-policy" target="_blank" className="underline underline-offset-2">
                      Policy
                    </a>
                  </p>
                </div>
              </div>
            ) : cancelDeadlineAt(props.date, props.time, PARTIAL_REFUND_HOURS) >= clock ? (
              <div className="mt-3.5 rounded-xl border border-[#F5D9A8] bg-[#FFF8EC] p-3">
                <p className="text-[13.5px] font-bold text-[#7A4A00]">{PARTIAL_REFUND_PERCENT}% refundable</p>
                <p className="mt-0.5 text-[11.5px] leading-4 text-[#6B4A16]">
                  Pickup is {PARTIAL_REFUND_HOURS}–{FULL_REFUND_HOURS} hours away. Cancel before{" "}
                  <strong className="font-semibold">{cancelDeadline(props.date, props.time, PARTIAL_REFUND_HOURS)}</strong> for a{" "}
                  {PARTIAL_REFUND_PERCENT}% refund.{" "}
                  <a href="/refund-policy" target="_blank" className="underline underline-offset-2">
                    Policy
                  </a>
                </p>
              </div>
            ) : null)}
        </div>

        {/* Desktop right column: clean A → B map (no traffic colors) + Your Booking */}
        <aside className="hidden flex-col gap-4 lg:sticky lg:top-6 lg:flex" aria-label="Your Booking">
          <div className="overflow-hidden rounded-[20px] border border-[#E6E4DF] bg-white p-3 shadow-sm">
            <RouteMapPanel
              pickup={props.pickup}
              dropoff={props.dropoff}
              quote={props.quote}
              area={props.area}
              className="h-[240px] w-full"
            />
          </div>
          <div className="rounded-[20px] border border-[#E6E4DF] bg-white p-5 text-ink shadow-sm">
            <h2 className="text-[18px] font-black tracking-[-.02em]">Your Booking</h2>
            <div className="mt-3">{bookingSummary}</div>
          </div>
        </aside>
      </div>

      {/* Compact Sticky Bottom CTA Bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#EAECEF] bg-white px-3.5 pb-[max(10px,env(safe-area-inset-bottom))] pt-2 shadow-[0_-6px_18px_rgba(33,20,10,0.06)]">
        <div className="mx-auto max-w-[640px] lg:max-w-[1140px]">
          <button
            type="button"
            onClick={() => setDetailsOpen(true)}
            aria-label="Open price details"
            className="flex w-full items-center justify-between gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
          >
            <span className="min-w-0">
              <span className="flex items-baseline gap-1">
                <strong className="whitespace-nowrap text-[15px] font-black text-ink">{fareText(total)}</strong>
                {!props.quoteRequest && <span className="text-[12.5px] text-slate-600">total</span>}
              </span>
              <span className="block text-[11px] leading-tight text-slate-500">
                {!props.quoteRequest && priceReady && currency !== "THB"
                  ? `~${thb(total)} · Incl. VAT`
                  : "Incl. VAT"}
              </span>
            </span>

            <span className="flex shrink-0 items-center gap-2">
              {extrasCount > 0 && (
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
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#0FC964] px-2.5 py-0.5 text-[12px] font-bold text-white">
                        <ThumbsUp size={12} aria-hidden="true" />
                        {t("vehicle.bestForYou")}
                      </span>
                    )}
                    {info.popular && info.id !== cheapest?.id && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-0.5 text-[12px] font-bold text-brand-deep">
                        <Flame size={12} aria-hidden="true" />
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

            <div className="mt-5 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[15.5px] font-bold leading-snug text-ink">Transport</p>
                  {selected && (
                    <p className="mt-0.5 text-[13.5px] text-slate-600">
                      {selected.name}
                      {props.returnTrip ? " (Round trip)" : ""}
                    </p>
                  )}
                </div>
                <strong className="shrink-0 whitespace-nowrap text-[15.5px] font-bold tabular-nums text-ink">
                  {fareText(transportTotal)}
                </strong>
              </div>

              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[15.5px] font-bold leading-snug text-ink">Additional services</p>
                  {selectedAddonLabels.length > 0 && (
                    <p className="mt-0.5 text-[13px] text-slate-600">{selectedAddonLabels.join(" · ")}</p>
                  )}
                </div>
                <strong className="shrink-0 whitespace-nowrap text-[15.5px] font-bold tabular-nums text-ink">
                  {props.quoteRequest ? "—" : money(extrasTotal)}
                </strong>
              </div>

              <div className="border-t border-[#ECEAE4] pt-4">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-[15px] font-medium text-ink">Total</span>
                  <strong className="whitespace-nowrap text-[22px] font-black tabular-nums text-ink">
                    {fareText(total)}
                  </strong>
                </div>
                {!props.quoteRequest && priceReady && currency !== "THB" && (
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

function Leg({
  title,
  date,
  time,
  from,
  to,
  quote,
  onEdit,
}: {
  title: string;
  date: string;
  time: string;
  from: string;
  to: string;
  quote: MapQuote | null;
  onEdit: () => void;
}) {
  const minutes = quote ? quote.averageDurationMinutes ?? quote.durationSeconds / 60 : 0;
  const km = quote ? quote.distanceMeters / 1000 : 0;
  const start = placeParts(from);
  const end = placeParts(to);
  return (
    <div className="mt-6">
      <div className="flex items-center justify-between">
        <p className="text-[14px] text-slate-500">
          <strong className="font-semibold text-ink">{title}</strong> · {longDate(date)}
        </p>
        <button type="button" onClick={onEdit} className="flex items-center gap-1.5 text-[14px] font-bold text-brand-deep hover:underline">
          <Pencil size={15} aria-hidden="true" />
          Edit
        </button>
      </div>
      <div className="relative mt-4 pl-7">
        <span className="absolute bottom-2.5 left-[6px] top-2 w-[2px] bg-brand" aria-hidden="true" />
        <span className="absolute left-0 top-1.5 size-3.5 rounded-full border-[3px] border-ink bg-white" aria-hidden="true" />
        <span className="absolute bottom-1 left-0 size-3.5 rounded-full bg-brand" aria-hidden="true" />
        <div className="flex justify-between gap-3">
          <p className="min-w-0 truncate text-[15px] font-bold text-ink">{start.name}</p>
          <p className="shrink-0 text-[14px] text-slate-500">{clockLabel(date, time)}</p>
        </div>
        {start.detail && <p className="truncate text-[13px] text-slate-500">{start.detail}</p>}
        {quote && (
          <div className="my-3 flex gap-2 text-[12px] font-semibold text-slate-600">
            <span className="rounded-full bg-brand-soft/70 px-2.5 py-0.5 text-brand-deep">
              ~{minutes >= 60 ? `${Math.floor(minutes / 60)} hr ${Math.round(minutes % 60)} min` : `${Math.round(minutes)} min`}
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5">
              ~{Math.round(km)} km
            </span>
          </div>
        )}
        <div className="flex justify-between gap-3">
          <p className="min-w-0 truncate text-[15px] font-bold text-ink">{end.name}</p>
          {quote && <p className="shrink-0 text-[14px] text-slate-500">{clockLabel(date, time, minutes)}</p>}
        </div>
        {end.detail && <p className="truncate text-[13px] text-slate-500">{end.detail}</p>}
      </div>
    </div>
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
        <span className={`absolute -top-2.5 left-4 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[.06em] ${item.bestForYou ? "bg-[#0FC964] text-white" : "bg-ink text-white"}`}>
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
