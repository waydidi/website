"use client";

import { useState } from "react";
import { CarFront, ChevronDown, ChevronLeft, ChevronUp, Plane, Users } from "lucide-react";
import { RouteMapPanel, shortMapPlace, type CleanMapArea, type CleanMapQuote } from "./route-map-panel";

const SHORT_DAY_FMT = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "Asia/Bangkok",
});

const CLOCK_FMT = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Bangkok",
});

function formatShortDay(date: string) {
  if (!date) return "";
  return SHORT_DAY_FMT.format(new Date(`${date}T12:00:00+07:00`));
}

function formatClock(date: string, time: string, addMinutes = 0) {
  if (!date || !time) return time || "";
  const ms = new Date(`${date}T${time}:00+07:00`).getTime() + addMinutes * 60_000;
  return CLOCK_FMT.format(new Date(ms));
}

function splitPlace(value: string) {
  const [head, ...rest] = value.split(",");
  return { name: head?.trim() || value, detail: rest.join(",").trim() };
}

function formatApproxDuration(minutes: number) {
  const total = Math.max(1, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (hours <= 0) return `${mins} min`;
  return mins > 0 ? `${hours} hr ${mins} min` : `${hours} hr`;
}

export type StepHeaderProps = {
  title: string;
  nextLabel?: string;
  stepNumber: number;
  totalSteps: number;
  onBack: () => void;
  pickup: string;
  dropoff: string;
  date: string;
  time: string;
  passengers: number;
  luggage: number;
  vehicleName?: string;
  flightNumber?: string;
  returnTrip?: boolean;
  returnDate?: string;
  returnTime?: string;
  quote?: CleanMapQuote | null;
  area?: CleanMapArea | null;
  onEditDate?: () => void;
  onEditRoute?: () => void;
  onEditTrip?: () => void;
  onVehicleDetails?: () => void;
  showMapInItinerary?: boolean;
  hideMapOnDesktop?: boolean;
  defaultExpanded?: boolean;
  hideItineraryBarOnDesktop?: boolean;
};

/**
 * Waydidi G7 step header + expandable Itinerary drawer (with A → B clean route map
 * using Waydidi's teardrop pins and no traffic overlay colors).
 */
export function BookingStepHeader({
  title,
  nextLabel,
  stepNumber,
  totalSteps,
  onBack,
  pickup,
  dropoff,
  date,
  time,
  passengers,
  luggage,
  vehicleName,
  flightNumber,
  returnTrip = false,
  returnDate,
  returnTime,
  quote = null,
  area = null,
  onEditDate,
  onEditRoute,
  onEditTrip,
  onVehicleDetails,
  showMapInItinerary = false,
  hideMapOnDesktop = false,
  defaultExpanded = false,
  hideItineraryBarOnDesktop = false,
}: StepHeaderProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const start = splitPlace(pickup);
  const end = splitPlace(dropoff);
  const minutes = quote ? quote.averageDurationMinutes ?? quote.durationSeconds / 60 : 0;
  const km = quote ? quote.distanceMeters / 1000 : 0;

  return (
    <div className="bg-[#F2F3F5]">
      {/* Top step navigation bar */}
      <div className="border-b border-[#EAECEF] bg-white">
        <div className="mx-auto flex max-w-[1140px] items-center gap-2.5 px-3.5 py-2.5 sm:px-6">
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back"
            className="grid size-8 shrink-0 place-items-center rounded-full bg-[#F2F3F5] text-ink transition hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[15px] font-bold leading-tight tracking-[-.015em] text-ink sm:text-[17px]">
              {title}
            </h1>
            {nextLabel && (
              <p className="mt-0.5 truncate text-[11.5px] leading-tight text-slate-500">
                Next: {nextLabel}
              </p>
            )}
          </div>
          <span className="shrink-0 rounded-full border border-brand bg-white px-3 py-0.5 text-[11.5px] font-bold text-brand-deep">
            Step {stepNumber} of {totalSteps}
          </span>
        </div>
      </div>

      {/* Expandable Trip / Itinerary summary bar (full-bleed white separated by thin grey strips) */}
      <div className={hideItineraryBarOnDesktop ? "py-1.5 lg:hidden" : "py-1.5 lg:px-6 lg:pt-3 lg:pb-1"}>
        <div className="mx-auto max-w-[1140px]">
          <div className="overflow-hidden rounded-xl bg-white shadow-[0_1px_2px_rgba(33,20,10,0.04)] lg:border lg:border-[#E6E4DF]">
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              className="flex w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left transition hover:bg-slate-50/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-deep sm:px-5"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-bold leading-snug text-ink sm:text-[15px]">
                  {shortMapPlace(pickup)}
                  {dropoff && dropoff !== pickup ? ` → ${shortMapPlace(dropoff)}` : ""}
                </p>
                <p className="mt-0.5 truncate text-[12px] text-slate-500">
                  {expanded
                    ? "Itinerary"
                    : `${formatShortDay(date)} · ${formatClock(date, time)} · ${passengers} ${passengers === 1 ? "adult" : "adults"}`}
                </p>
              </div>
              <span className="grid size-7 shrink-0 place-items-center rounded-full text-slate-600">
                {expanded ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
              </span>
            </button>

            {expanded && (
              <div className="border-t border-[#ECEAE4] px-4 pb-5 pt-4 sm:px-5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[14px] font-semibold text-slate-500">
                    {formatShortDay(date)}
                    {returnTrip && returnDate ? ` · Return ${formatShortDay(returnDate)}` : ""}
                  </p>
                  {(onEditDate || onEditRoute) && (
                    <button
                      type="button"
                      onClick={onEditDate ?? onEditRoute}
                      className="text-[14px] font-bold text-brand-deep hover:underline"
                    >
                      Change
                    </button>
                  )}
                </div>

                {/* Vertical A → B itinerary timeline */}
                <div data-testid="itinerary-route-timeline" className="relative mt-4 pl-7">
                  <span
                    className="absolute bottom-2.5 left-[7px] top-2.5 w-[2px] bg-[#E5E7EB]"
                    aria-hidden="true"
                  />
                  {/* Pickup dot */}
                  <span
                    className="absolute left-0 top-1.5 grid size-4 place-items-center rounded-full border-[3px] border-ink bg-white"
                    aria-hidden="true"
                  />
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[15px] font-bold text-ink">{start.name}</p>
                      {start.detail && <p className="mt-0.5 text-[13px] text-slate-500">{start.detail}</p>}
                    </div>
                    <span className="shrink-0 text-[14px] font-semibold text-slate-600">
                      {formatClock(date, time)}
                    </span>
                  </div>

                  {/* Drop-off dot */}
                  <div className="relative mt-4">
                    <span
                      className="absolute -left-7 top-1.5 size-4 rounded-full bg-brand"
                      aria-hidden="true"
                    />
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[15px] font-bold text-ink">{end.name}</p>
                        {end.detail && <p className="mt-0.5 text-[13px] text-slate-500">{end.detail}</p>}
                      </div>
                      {quote && minutes > 0 && (
                        <span className="shrink-0 text-[14px] font-semibold text-slate-600">
                          {formatClock(date, time, minutes)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Distance & approximate driving time below the A → B route */}
                {quote && (km > 0 || minutes > 0) && (
                  <div
                    data-testid="itinerary-route-metrics"
                    className="mt-3.5 space-y-1 border-t border-[#ECEAE4] pt-3 text-[13.5px] leading-snug text-slate-600"
                  >
                    {km > 0 && (
                      <p>
                        Distance:{" "}
                        <span className="font-semibold text-ink">{km.toFixed(1)} km</span>
                      </p>
                    )}
                    {minutes > 0 && (
                      <p>
                        Approx. Driving time:{" "}
                        <span className="font-semibold text-ink">~{formatApproxDuration(minutes)}</span>
                      </p>
                    )}
                  </div>
                )}

                {/* Return leg summary when round trip */}
                {returnTrip && returnDate && returnTime && (
                  <div className="mt-4 rounded-xl bg-brand-wash/70 px-3.5 py-2.5 text-[13px] text-ink">
                    <strong>Return transfer:</strong> {shortMapPlace(dropoff)} → {shortMapPlace(pickup)} ·{" "}
                    {formatShortDay(returnDate)}, {formatClock(returnDate, returnTime)}
                  </div>
                )}

                {/* Embedded clean A → B Map (Waydidi pins, NO traffic colors) */}
                {showMapInItinerary && (quote?.pickup || area) && (
                  <div className={hideMapOnDesktop ? "mt-4 lg:hidden" : "mt-4"}>
                    <RouteMapPanel
                      pickup={pickup}
                      dropoff={dropoff}
                      quote={quote}
                      area={area}
                      className="h-[220px] w-full border border-[#E6E4DF]"
                    />
                  </div>
                )}

                {/* Passengers, luggage, flight & vehicle summary rows */}
                <div className="mt-4 space-y-2.5 border-t border-[#ECEAE4] pt-4 text-[14px] text-ink">
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2.5 font-medium">
                      <Users size={17} className="shrink-0 text-slate-500" aria-hidden="true" />
                      {passengers} {passengers === 1 ? "adult" : "adults"} · {luggage} {luggage === 1 ? "bag" : "bags"}
                    </span>
                    {onEditTrip && (
                      <button
                        type="button"
                        onClick={onEditTrip}
                        className="font-bold text-brand-deep hover:underline"
                      >
                        Change
                      </button>
                    )}
                  </div>
                  {flightNumber && (
                    <div className="flex items-center gap-2.5 font-medium text-ink">
                      <Plane size={17} className="shrink-0 text-brand-deep" aria-hidden="true" />
                      <span>Flight {flightNumber.toUpperCase()} · Delay tracking active</span>
                    </div>
                  )}
                  {vehicleName && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2.5 font-medium">
                        <CarFront size={17} className="shrink-0 text-slate-500" aria-hidden="true" />
                        {vehicleName}
                      </span>
                      {onVehicleDetails && (
                        <button
                          type="button"
                          onClick={onVehicleDetails}
                          className="font-bold text-brand-deep hover:underline"
                        >
                          Details
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
