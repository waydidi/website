"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { Dialog as DialogPrimitive } from "radix-ui";
import { CheckCircle2, ChevronDown, ChevronUp, Clock3, Hourglass, Plane, Users, X } from "lucide-react";
import { BookingStepHeader } from "./booking-step-header";
import type { CleanMapArea, CleanMapQuote } from "./route-map-panel";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

const COMMON_AIRLINES: Array<[string, string]> = [
  ["TG", "Thai Airways"],
  ["PG", "Bangkok Airways"],
  ["FD", "Thai AirAsia"],
  ["VZ", "Thai Vietjet Air"],
  ["SQ", "Singapore Airlines"],
  ["EK", "Emirates"],
  ["QR", "Qatar Airways"],
  ["EY", "Etihad Airways"],
  ["CX", "Cathay Pacific"],
  ["BR", "EVA Air"],
  ["NH", "ANA"],
  ["JL", "Japan Airlines"],
  ["KE", "Korean Air"],
  ["LH", "Lufthansa"],
  ["BA", "British Airways"],
  ["AF", "Air France"],
];

const FLIGHT_STATS = [
  {
    label: "Flights are delayed",
    value: "38%",
    percent: 38,
    icon: Hourglass,
    iconTone: "text-[#7C3AED]",
    barTone: "bg-[#7C3AED]",
  },
  {
    label: "Average delay time",
    value: "45 minutes",
    percent: 45,
    icon: Clock3,
    iconTone: "text-success",
    barTone: "bg-success",
  },
  {
    label: "Travelers track flights",
    value: "92%",
    percent: 92,
    icon: Users,
    iconTone: "text-brand-deep",
    barTone: "bg-brand",
  },
] as const;

export function FlightDetailsStep({
  pickup,
  dropoff,
  date,
  time,
  passengers,
  luggage,
  vehicleName,
  flightNumber,
  onFlightChange,
  total,
  totalSteps = 4,
  returnTrip = false,
  returnDate,
  returnTime,
  quote = null,
  area = null,
  onBack,
  onContinue,
  onEditDate,
  onEditRoute,
  onEditTrip,
}: {
  pickup: string;
  dropoff: string;
  date: string;
  time: string;
  passengers: number;
  luggage: number;
  vehicleName: string;
  flightNumber: string;
  onFlightChange: (value: string) => void;
  total: string;
  totalSteps?: number;
  returnTrip?: boolean;
  returnDate?: string;
  returnTime?: string;
  quote?: CleanMapQuote | null;
  area?: CleanMapArea | null;
  onBack: () => void;
  onContinue: () => void;
  onEditDate?: () => void;
  onEditRoute?: () => void;
  onEditTrip?: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [airlineOpen, setAirlineOpen] = useState(false);
  const [selectedAirline, setSelectedAirline] = useState("TG");
  const [flightDigits, setFlightDigits] = useState("");
  const [skipSheetOpen, setSkipSheetOpen] = useState(false);

  const normalizedFlight = flightNumber.trim().toUpperCase();

  function handleNext() {
    if (!normalizedFlight) {
      setSkipSheetOpen(true);
      return;
    }
    onContinue();
  }

  function applyAirlineSearch() {
    const digits = flightDigits.replace(/\D/g, "").slice(0, 5);
    if (!digits) return;
    onFlightChange(`${selectedAirline} ${digits}`);
    setAirlineOpen(false);
  }

  return (
    <section className="min-h-[calc(100svh-64px)] bg-canvas pb-36">
      <BookingStepHeader
        title="Add flight details"
        nextLabel="Passenger details"
        stepNumber={2}
        totalSteps={totalSteps}
        onBack={onBack}
        pickup={pickup}
        dropoff={dropoff}
        date={date}
        time={time}
        passengers={passengers}
        luggage={luggage}
        vehicleName={vehicleName}
        flightNumber={normalizedFlight}
        returnTrip={returnTrip}
        returnDate={returnDate}
        returnTime={returnTime}
        quote={quote}
        area={area}
        onEditDate={onEditDate}
        onEditRoute={onEditRoute}
        onEditTrip={onEditTrip}
      />

      <div className="mx-auto max-w-[640px] px-4 pt-4 sm:px-6">
        <div className="rounded-[22px] border border-[#E6E4DF] bg-white p-5 shadow-sm sm:p-7">
          {/* Flight number input */}
          <label htmlFor="flight-number-input" className="sr-only">
            Flight number
          </label>
          <div className="relative flex items-center rounded-xl bg-[#F4F4F2] px-4 focus-within:ring-2 focus-within:ring-brand-deep">
            <Plane size={20} className="shrink-0 text-ink" aria-hidden="true" />
            <input
              ref={inputRef}
              id="flight-number-input"
              type="text"
              maxLength={30}
              autoCapitalize="characters"
              value={flightNumber}
              onChange={(e) => onFlightChange(e.target.value.toUpperCase())}
              placeholder="Flight number (e.g. TG 911)"
              className="h-14 w-full bg-transparent px-3 text-[16px] font-medium uppercase text-ink outline-none placeholder:normal-case placeholder:font-normal placeholder:text-slate-400"
            />
            {flightNumber && (
              <button
                type="button"
                onClick={() => onFlightChange("")}
                aria-label="Clear flight number"
                className="grid size-8 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-200 hover:text-ink"
              >
                <X size={16} />
              </button>
            )}
          </div>
          <p className="mt-2.5 text-[13px] text-slate-500">
            If your flight has connections, enter your final arrival flight.
          </p>

          {/* Divider + Search by airport and airline */}
          <div className="my-5 flex items-center gap-3 text-[13px] font-semibold text-slate-500">
            <span className="h-px flex-1 bg-[#ECEAE4]" />
            <span>or</span>
            <span className="h-px flex-1 bg-[#ECEAE4]" />
          </div>

          <button
            type="button"
            onClick={() => setAirlineOpen((prev) => !prev)}
            aria-expanded={airlineOpen}
            className="flex w-full items-center justify-between rounded-xl px-1 py-2 text-[15px] font-bold text-brand-deep transition hover:text-brand-darker"
          >
            <span>Search by airport and airline instead</span>
            {airlineOpen ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
          </button>

          {airlineOpen && (
            <div className="mt-3 grid gap-3 rounded-2xl border border-[#ECEAE4] bg-canvas p-4">
              <div>
                <label htmlFor="flight-airport-readonly" className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                  Arrival airport
                </label>
                <input
                  id="flight-airport-readonly"
                  type="text"
                  readOnly
                  value={pickup}
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#E5E7EB] bg-white px-3 text-sm font-medium text-slate-600"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
                <div>
                  <label htmlFor="flight-airline-select" className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                    Airline
                  </label>
                  <select
                    id="flight-airline-select"
                    value={selectedAirline}
                    onChange={(e) => setSelectedAirline(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#E5E7EB] bg-white px-3 text-base text-ink outline-none focus:border-brand"
                  >
                    {COMMON_AIRLINES.map(([code, name]) => (
                      <option key={code} value={code}>
                        {name} ({code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="flight-digits-input" className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                    Number
                  </label>
                  <input
                    id="flight-digits-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={5}
                    value={flightDigits}
                    onChange={(e) => setFlightDigits(e.target.value.replace(/\D/g, ""))}
                    placeholder="e.g. 911"
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#E5E7EB] bg-white px-3 text-base text-ink outline-none focus:border-brand"
                  />
                </div>
              </div>
              <button
                type="button"
                disabled={!flightDigits.trim()}
                onClick={applyAirlineSearch}
                className="min-h-tap rounded-full bg-brand px-5 text-sm font-bold text-white transition hover:bg-brand-hover disabled:opacity-45"
              >
                Use {selectedAirline} {flightDigits || "…"}
              </button>
            </div>
          )}

          {/* Select your flight visual state / Confirmation state */}
          <div className="mt-7">
            <h2 className="text-[18px] font-black tracking-[-.02em] text-ink">Select your flight</h2>
            {normalizedFlight ? (
              <div className="mt-4 rounded-2xl border border-emerald-200 bg-success-soft p-5">
                <div className="flex items-start gap-3">
                  <CheckCircle2 size={22} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
                  <div>
                    <p className="text-[16px] font-black text-ink">Flight {normalizedFlight} added</p>
                    <p className="mt-1 text-[14px] leading-5 text-slate-700">
                      Your driver will monitor arrival updates for <strong>{pickup}</strong> and includes{" "}
                      <strong>{AIRPORT_FREE_WAIT_MINUTES} minutes free waiting</strong> after landing.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-6 flex flex-col items-center py-6 text-center">
                <span className="grid size-20 place-items-center rounded-full bg-brand-soft/60 text-brand-deep">
                  <Plane size={36} aria-hidden="true" />
                </span>
                <p className="mt-4 max-w-[340px] text-[15px] leading-6 text-slate-600">
                  Add details for the flight that arrives to <strong className="font-semibold text-ink">{pickup}</strong>
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sticky Bottom Bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E6E4DF] bg-white px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_24px_rgba(33,20,10,0.06)]">
        <div className="mx-auto max-w-[640px]">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <strong className="text-[18px] font-black text-ink">{total}</strong>{" "}
              <span className="text-[14px] text-slate-600">total</span>
              <span className="block text-[12px] text-slate-500">Incl. VAT</span>
            </div>
            {!normalizedFlight && (
              <button
                type="button"
                onClick={() => setSkipSheetOpen(true)}
                className="text-[13px] font-bold text-brand-deep hover:underline"
              >
                No flight number?
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={handleNext}
            className="mt-3 flex min-h-[50px] w-full items-center justify-center rounded-full bg-brand px-6 text-[16px] font-black text-white shadow-md shadow-orange-950/10 transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
          >
            Next: Passenger details
          </button>
        </div>
      </div>

      {/* "Skip flight tracking?" bottom sheet with average attributes bar table */}
      <DialogPrimitive.Root open={skipSheetOpen} onOpenChange={setSkipSheetOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-[80] bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <DialogPrimitive.Content className="font-home fixed inset-x-0 bottom-0 z-[81] flex max-h-[90dvh] flex-col rounded-t-[26px] bg-white text-ink shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom sm:inset-x-auto sm:left-1/2 sm:w-[500px] sm:-translate-x-1/2">
            <div className="mx-auto mt-3 h-1.5 w-12 rounded-full bg-slate-300" aria-hidden="true" />
            <div className="flex items-center justify-between px-5 pt-4">
              <DialogPrimitive.Title className="text-[22px] font-black tracking-[-.02em] text-ink">
                Skip flight tracking?
              </DialogPrimitive.Title>
              <DialogPrimitive.Close
                aria-label="Close"
                className="grid size-9 place-items-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
              >
                <X size={18} />
              </DialogPrimitive.Close>
            </div>

            <div className="flex-1 overflow-y-auto px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-4">
              {/* Waydidi airport arrival photo banner */}
              <div className="relative h-[165px] w-full overflow-hidden rounded-2xl bg-brand-soft">
                <Image
                  src="/hero-driver-customer.webp"
                  alt="Waydidi driver greeting passengers with luggage"
                  fill
                  unoptimized
                  className="object-cover object-center"
                />
              </div>

              <DialogPrimitive.Description className="mt-4 text-[14px] leading-6 text-slate-600">
                Adding your flight helps us track delays and adjust your pickup time accordingly. You can still continue with a fixed pickup time if that works better for you.
              </DialogPrimitive.Description>

              {/* Average attributes bar table */}
              <div
                className="mt-4 divide-y divide-[#ECEAE4] rounded-2xl border border-[#ECEAE4] bg-[#F7F7F8] px-4 py-1"
                role="table"
                aria-label="Flight delay and tracking averages"
              >
                {FLIGHT_STATS.map((row) => {
                  const Icon = row.icon;
                  return (
                    <div key={row.label} role="row" className="py-3">
                      <div className="flex items-center justify-between gap-3">
                        <span role="cell" className="flex items-center gap-2.5 text-[14px] font-medium text-ink">
                          <Icon size={17} className={`shrink-0 ${row.iconTone}`} aria-hidden="true" />
                          {row.label}
                        </span>
                        <strong role="cell" className="shrink-0 text-[15px] font-black tabular-nums text-ink">
                          {row.value}
                        </strong>
                      </div>
                      <div
                        className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80"
                        aria-hidden="true"
                      >
                        <div
                          className={`h-full rounded-full ${row.barTone}`}
                          style={{ width: `${row.percent}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 grid gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setSkipSheetOpen(false);
                    window.setTimeout(() => inputRef.current?.focus(), 60);
                  }}
                  className="flex min-h-[50px] w-full items-center justify-center rounded-full bg-brand px-6 text-[16px] font-black text-white transition hover:bg-brand-hover"
                >
                  Add flight details
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSkipSheetOpen(false);
                    onContinue();
                  }}
                  className="flex min-h-[50px] w-full items-center justify-center rounded-full bg-[#F3F4F6] px-6 text-[15px] font-bold text-ink transition hover:bg-slate-200"
                >
                  Continue without tracking
                </button>
              </div>
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </section>
  );
}
