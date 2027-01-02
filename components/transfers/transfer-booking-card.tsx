"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Minus, Plus, ShieldCheck, X } from "lucide-react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import { useRef, useState, type FormEvent } from "react";
import { DateTimePicker } from "@/components/home/date-time-picker";
import { dateFromValue, formatTimeLabel } from "@/components/home/dates";
import { attachPlaceAutocomplete, loadMaps, resolveGooglePlaceId } from "@/lib/google-places";
import { FULL_REFUND_HOURS, PARTIAL_REFUND_HOURS, PARTIAL_REFUND_PERCENT } from "@/lib/refund-policy";
import { isRideId, parseRideSearch, rideUrl } from "@/lib/ride-search-rules";

function defaultBangkokDate(offsetDays = 1) {
  const now = new Date();
  now.setDate(now.getDate() + offsetDays);
  return now.toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
}

function formatShortDate(value: string) {
  if (!value) return "";
  const parsed = dateFromValue(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function TransferBookingCard({
  fromName,
  toName,
  variant,
  cardId,
}: {
  fromName: string;
  toName: string;
  variant: "desktop" | "mobile";
  cardId: string;
}) {
  const router = useRouter();
  const [pickup, setPickup] = useState(fromName);
  const [dropoff, setDropoff] = useState(toName);
  const [pickupPlaceId, setPickupPlaceId] = useState("");
  const [dropoffPlaceId, setDropoffPlaceId] = useState("");
  const [date, setDate] = useState(() => defaultBangkokDate(1));
  const [time, setTime] = useState("09:00");
  const [departureSelected, setDepartureSelected] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [travelersOpen, setTravelersOpen] = useState(false);
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [luggage, setLuggage] = useState(2);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const pickupInputRef = useRef<HTMLInputElement>(null);
  const dropoffInputRef = useRef<HTMLInputElement>(null);
  const autocompleteAttachedRef = useRef(false);

  const ensureAutocomplete = () => {
    if (autocompleteAttachedRef.current) return;
    autocompleteAttachedRef.current = true;
    void loadMaps().then((ok) => {
      if (!ok) {
        autocompleteAttachedRef.current = false;
        return;
      }
      const pEl = pickupInputRef.current;
      const dEl = dropoffInputRef.current;
      if (pEl) {
        attachPlaceAutocomplete(pEl, (place) => {
          setPickup(place.address);
          setPickupPlaceId(place.placeId);
          setError("");
        });
      }
      if (dEl) {
        attachPlaceAutocomplete(dEl, (place) => {
          setDropoff(place.address);
          setDropoffPlaceId(place.placeId);
          setError("");
        });
      }
    });
  };

  const totalPeople = adults + children;
  const travelersLabel = `${totalPeople} ${totalPeople === 1 ? "person" : "people"}, ${luggage} ${luggage === 1 ? "set of bags" : "sets of bags"}`;

  const fallbackUrl = () => {
    const params = new URLSearchParams({
      rebook: "again",
      pickup: pickup.trim() || fromName,
      dropoff: dropoff.trim() || toName,
      date,
      time,
      passengers: String(totalPeople),
      luggage: String(luggage),
    });
    return `/?${params.toString()}#booking-search`;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanPickup = pickup.trim();
    const cleanDropoff = dropoff.trim();
    if (cleanPickup.length < 2 || cleanDropoff.length < 2) {
      setError("Enter both your pickup and drop-off locations.");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      const [resolvedPickupId, resolvedDropoffId] = await Promise.all([
        pickupPlaceId ? Promise.resolve(pickupPlaceId) : resolveGooglePlaceId(cleanPickup),
        dropoffPlaceId ? Promise.resolve(dropoffPlaceId) : resolveGooglePlaceId(cleanDropoff),
      ]);

      if (resolvedPickupId && resolvedDropoffId) {
        const ride = parseRideSearch({
          pickupPlaceId: resolvedPickupId,
          dropoffPlaceId: resolvedDropoffId,
          pickup: cleanPickup,
          dropoff: cleanDropoff,
          date,
          time,
          adults,
          children,
          luggage,
        });
        if (ride) {
          const response = await fetch("/api/ride-search", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(ride),
          });
          if (response.ok) {
            const payload = (await response.json().catch(() => null)) as { ride?: string } | null;
            if (isRideId(payload?.ride)) {
              router.push(rideUrl(payload.ride));
              return;
            }
          }
        }
      }
      router.push(fallbackUrl());
    } catch {
      router.push(fallbackUrl());
    } finally {
      setSubmitting(false);
    }
  };

  const minDate = defaultBangkokDate(0);

  return (
    <div id={cardId} data-transfer-booking-card={variant} className="scroll-mt-24">
      <form
        onSubmit={(event) => void handleSubmit(event)}
        className={`rounded-[16px] bg-white p-4 shadow-[0_4px_16px_rgba(18,22,25,0.1)] ${
          variant === "mobile"
            ? "border-[1.5px] border-brand"
            : "border border-[#DDE1E6]"
        }`}
      >
        <div className="divide-y divide-[#DDE1E6] rounded-[16px] border border-[#DDE1E6] bg-white">
          {/* From */}
          <div className="relative flex min-h-[60px] items-center px-[14px] py-2">
            <label className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium leading-[15px] tracking-[0.25px] text-[#4C5258]">
                From
              </span>
              <input
                ref={pickupInputRef}
                type="text"
                value={pickup}
                onFocus={ensureAutocomplete}
                onChange={(event) => {
                  setPickup(event.target.value);
                  setPickupPlaceId("");
                  setError("");
                }}
                placeholder="City, hotel, airport"
                required
                className="mt-0.5 block w-full truncate bg-transparent text-[15px] font-medium leading-[20px] text-[#171D21] placeholder:font-normal placeholder:text-[#878D96] focus:outline-none"
              />
            </label>
            {pickup && (
              <button
                type="button"
                aria-label="Clear pickup location"
                onClick={() => {
                  setPickup("");
                  setPickupPlaceId("");
                  pickupInputRef.current?.focus();
                }}
                className="relative ml-2 grid size-6 shrink-0 cursor-pointer place-items-center rounded-full bg-[#E5E8EC] text-[#4C5258] transition before:absolute before:-inset-2 before:content-[''] hover:bg-[#D5DAE1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
              >
                <X size={13} strokeWidth={2.5} aria-hidden="true" />
              </button>
            )}
          </div>

          {/* To */}
          <div className="relative flex min-h-[60px] items-center px-[14px] py-2">
            <label className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium leading-[15px] tracking-[0.25px] text-[#4C5258]">
                To
              </span>
              <input
                ref={dropoffInputRef}
                type="text"
                value={dropoff}
                onFocus={ensureAutocomplete}
                onChange={(event) => {
                  setDropoff(event.target.value);
                  setDropoffPlaceId("");
                  setError("");
                }}
                placeholder="City, hotel, airport"
                required
                className="mt-0.5 block w-full truncate bg-transparent text-[15px] font-medium leading-[20px] text-[#171D21] placeholder:font-normal placeholder:text-[#878D96] focus:outline-none"
              />
            </label>
            {dropoff && (
              <button
                type="button"
                aria-label="Clear drop-off location"
                onClick={() => {
                  setDropoff("");
                  setDropoffPlaceId("");
                  dropoffInputRef.current?.focus();
                }}
                className="relative ml-2 grid size-6 shrink-0 cursor-pointer place-items-center rounded-full bg-[#E5E8EC] text-[#4C5258] transition before:absolute before:-inset-2 before:content-[''] hover:bg-[#D5DAE1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
              >
                <X size={13} strokeWidth={2.5} aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Departure */}
          <div className="flex min-h-[60px] items-center px-[14px] py-2">
            <button
              type="button"
              onClick={() => setDateOpen(true)}
              aria-expanded={dateOpen}
              className="flex w-full cursor-pointer items-center text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium leading-[15px] tracking-[0.25px] text-[#4C5258]">
                  Departure
                </span>
                <span
                  className={`mt-0.5 block truncate text-[15px] leading-[20px] ${
                    departureSelected ? "font-medium text-[#171D21]" : "font-normal text-[#878D96]"
                  }`}
                >
                  {departureSelected
                    ? `${formatShortDate(date)}, ${formatTimeLabel(time, "en")}`
                    : "Add date and time"}
                </span>
              </span>
            </button>
          </div>

          {/* Travelers */}
          <div className="flex min-h-[60px] flex-col justify-center px-[14px] py-2">
            <button
              type="button"
              onClick={() => setTravelersOpen((open) => !open)}
              aria-expanded={travelersOpen}
              className="flex w-full cursor-pointer items-center text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium leading-[15px] tracking-[0.25px] text-[#4C5258]">
                  Travelers
                </span>
                <span className="mt-0.5 block truncate text-[15px] font-medium leading-[20px] text-[#171D21]">
                  {travelersLabel}
                </span>
              </span>
            </button>

            {travelersOpen && (
              <div className="mt-3 space-y-2.5 border-t border-[#DDE1E6] pt-3">
                <StepperRow
                  label="Adults"
                  value={adults}
                  min={1}
                  max={20 - children}
                  onChange={(next) => {
                    setAdults(next);
                    const people = next + children;
                    if (luggage < people) setLuggage(people);
                  }}
                />
                <StepperRow
                  label="Children"
                  value={children}
                  min={0}
                  max={20 - adults}
                  onChange={(next) => {
                    setChildren(next);
                    const people = adults + next;
                    if (luggage < people) setLuggage(people);
                  }}
                />
                <StepperRow
                  label="Sets of bags"
                  value={luggage}
                  min={0}
                  max={40}
                  onChange={setLuggage}
                />
              </div>
            )}
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-2.5 text-[13px] font-medium text-danger">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          aria-busy={submitting}
          className="mt-4 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-brand px-5 text-[18px] font-medium leading-[24px] tracking-[-0.1px] text-white transition hover:bg-brand-hover active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-75"
        >
          {submitting && <FadeArc className="size-[17px] text-current" aria-hidden="true" />}
          {submitting ? "Checking live prices…" : "View options"}
        </button>
      </form>

      {/* Borderless floating Waydidi Refund Policy Card */}
      <div className="mt-4 flex items-start gap-2 rounded-[20px] bg-white p-4 shadow-[0_4px_16px_rgba(18,22,25,0.1)]">
        <ShieldCheck size={20} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
        <p className="text-[13.5px] leading-[1.45] text-[#171D21]">
          <strong className="font-medium">Standard:</strong> full refund more than {FULL_REFUND_HOURS} hours
          before pickup, {PARTIAL_REFUND_PERCENT}% at {PARTIAL_REFUND_HOURS}–{FULL_REFUND_HOURS} hours.
          Flexible option available at checkout.{" "}
          <Link href="/refund-policy" className="font-medium text-brand-deep underline underline-offset-2">
            Refund policy
          </Link>
        </p>
      </div>

      <DateTimePicker
        open={dateOpen}
        kind="departure"
        date={date}
        time={time}
        min={minDate}
        onDateChange={setDate}
        onTimeChange={setTime}
        onOpenChange={setDateOpen}
        onDone={() => {
          setDepartureSelected(true);
          setDateOpen(false);
        }}
      />
    </div>
  );
}

function StepperRow({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 text-[14px]">
      <span className="font-medium text-[#171D21]">{label}</span>
      <span className="flex items-center gap-2.5">
        <button
          type="button"
          aria-label={`Decrease ${label.toLowerCase()}`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
          className="grid size-8 cursor-pointer place-items-center rounded-full border border-[#DDE1E6] bg-white text-[#171D21] transition hover:border-brand disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Minus size={14} aria-hidden="true" />
        </button>
        <span className="w-5 text-center font-medium tabular-nums text-[#171D21]">{value}</span>
        <button
          type="button"
          aria-label={`Increase ${label.toLowerCase()}`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
          className="grid size-8 cursor-pointer place-items-center rounded-full border border-brand bg-brand text-white transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Plus size={14} aria-hidden="true" />
        </button>
      </span>
    </div>
  );
}
