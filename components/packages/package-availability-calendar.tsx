"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Info } from "lucide-react";
import type { AvailabilityDay, AvailabilityResponse } from "./package-booking-types";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

function parseMonth(ym: string): { year: number; month: number } {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) {
    const now = new Date();
    return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 };
  }
  return { year: y, month: m };
}

function formatMonthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function shiftMonth(ym: string, delta: number): string {
  const { year, month } = parseMonth(ym);
  const dt = new Date(Date.UTC(year, month - 1 + delta, 1));
  return formatMonthKey(dt.getUTCFullYear(), dt.getUTCMonth() + 1);
}

function monthHeading(ym: string): string {
  const { year, month } = parseMonth(ym);
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

function daysInMonth(ym: string): { date: string; dayNum: number }[] {
  const { year, month } = parseMonth(ym);
  const total = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const out: { date: string; dayNum: number }[] = [];
  for (let d = 1; d <= total; d++) {
    out.push({
      date: `${ym}-${String(d).padStart(2, "0")}`,
      dayNum: d,
    });
  }
  return out;
}

/** Monday = 0, Sunday = 6 */
function firstWeekdayOffset(ym: string): number {
  const { year, month } = parseMonth(ym);
  const jsDay = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return (jsDay + 6) % 7;
}

type Props = {
  slug: string;
  minDate: string;
  variantId?: string;
  selectedDate: string;
  defaultStartTimes: readonly string[];
  onSelectDate: (date: string, dayInfo: AvailabilityDay | null) => void;
};

export function PackageAvailabilityCalendar({
  slug,
  minDate,
  variantId,
  selectedDate,
  defaultStartTimes,
  onSelectDate,
}: Props) {
  const minMonth = minDate.slice(0, 7);
  const maxMonth = useMemo(() => shiftMonth(minMonth, 18), [minMonth]);

  const [month, setMonth] = useState<string>(() => {
    const candidate = selectedDate.slice(0, 7);
    return candidate && candidate >= minMonth ? candidate : minMonth;
  });
  const [availability, setAvailability] = useState<AvailabilityResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [inspectedReason, setInspectedReason] = useState<string>("");

  const cacheRef = useRef<Map<string, AvailabilityResponse>>(new Map());
  const cacheKey = `${slug}|${month}|${variantId ?? ""}`;

  useEffect(() => {
    const cached = cacheRef.current.get(cacheKey);
    if (cached) {
      setAvailability(cached);
      setFallbackMode(false);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setFallbackMode(false);

    const qs = new URLSearchParams({ month });
    if (variantId) qs.set("variantId", variantId);

    fetch(`/api/packages/${encodeURIComponent(slug)}/availability?${qs.toString()}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("availability_unavailable");
        const data = (await res.json()) as AvailabilityResponse;
        if (!data || !Array.isArray(data.days)) throw new Error("invalid_availability");
        if (!active) return;
        cacheRef.current.set(cacheKey, data);
        setAvailability(data);
        setFallbackMode(false);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setAvailability(null);
        setFallbackMode(true);
        setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [cacheKey, month, slug, variantId]);

  const effectiveMinDate = availability?.minDate && availability.minDate > minDate ? availability.minDate : minDate;

  const dayMap = useMemo(() => {
    const map = new Map<string, AvailabilityDay>();
    for (const day of availability?.days ?? []) {
      map.set(day.date, day);
    }
    return map;
  }, [availability]);

  const cells = useMemo(() => daysInMonth(month), [month]);
  const leadingEmpty = useMemo(() => firstWeekdayOffset(month), [month]);

  const canGoPrev = month > minMonth;
  const canGoNext = month < maxMonth;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      {/* Month navigation */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            if (canGoPrev) {
              setInspectedReason("");
              setMonth((m) => shiftMonth(m, -1));
            }
          }}
          disabled={!canGoPrev}
          aria-label="Previous month"
          className="inline-flex size-11 items-center justify-center rounded-xl border border-slate-200 text-plum transition hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-35"
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>

        <div className="text-center">
          <p className="text-[15px] font-black text-plum">{monthHeading(month)}</p>
          {loading && <p className="text-[11.5px] font-semibold text-slate-500">Checking dates…</p>}
        </div>

        <button
          type="button"
          onClick={() => {
            if (canGoNext) {
              setInspectedReason("");
              setMonth((m) => shiftMonth(m, 1));
            }
          }}
          disabled={!canGoNext}
          aria-label="Next month"
          className="inline-flex size-11 items-center justify-center rounded-xl border border-slate-200 text-plum transition hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-35"
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>

      {/* Weekday headers */}
      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[11.5px] font-bold uppercase tracking-wider text-slate-500">
        {WEEKDAYS.map((day) => (
          <div key={day} className="py-1">
            {day}
          </div>
        ))}
      </div>

      {/* Days grid */}
      <div
        className={`mt-1 grid grid-cols-7 gap-1 transition-opacity ${loading ? "opacity-60" : "opacity-100"}`}
        role="grid"
        aria-label={`Availability for ${monthHeading(month)}`}
      >
        {Array.from({ length: leadingEmpty }).map((_, idx) => (
          <div key={`empty-${idx}`} aria-hidden="true" className="h-11" />
        ))}

        {cells.map(({ date, dayNum }) => {
          const info = dayMap.get(date) ?? null;
          const isPast = date < effectiveMinDate;
          const isExplicitlyClosed = !isPast && info !== null && !info.available;
          const isAvailable = !isPast && (info ? info.available : true);
          const isSelected = selectedDate === date;
          const reason = isExplicitlyClosed ? info?.reason || "Unavailable on this date" : isPast ? "Before earliest booking date" : "";

          return (
            <button
              key={date}
              type="button"
              disabled={!isAvailable && !isExplicitlyClosed}
              aria-pressed={isSelected}
              aria-disabled={!isAvailable}
              title={reason || `${date} — Available`}
              onClick={() => {
                if (!isAvailable) {
                  if (reason) setInspectedReason(`${date}: ${reason}`);
                  return;
                }
                setInspectedReason("");
                onSelectDate(
                  date,
                  info ?? {
                    date,
                    available: true,
                    startTimes: [...defaultStartTimes],
                  },
                );
              }}
              className={`relative flex h-11 flex-col items-center justify-center rounded-xl text-[14px] tabular-nums transition ${
                isSelected
                  ? "bg-brand font-black text-ink shadow-xs ring-2 ring-brand-deep/35"
                  : isAvailable
                    ? "font-bold text-plum hover:bg-brand-wash"
                    : isExplicitlyClosed
                      ? "cursor-not-allowed bg-slate-50 font-medium text-slate-400 line-through"
                      : "cursor-not-allowed text-slate-300"
              }`}
            >
              <span>{dayNum}</span>
              {!isPast && (
                <span
                  aria-hidden="true"
                  className={`mt-0.5 size-1.5 rounded-full ${
                    isSelected
                      ? "bg-ink"
                      : isAvailable
                        ? "bg-success"
                        : "bg-slate-300"
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Legend & closed-day / fallback notices */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[12px] text-slate-600">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span aria-hidden="true" className="size-2 rounded-full bg-success" />
            Available
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span aria-hidden="true" className="size-2 rounded-full bg-slate-300" />
            Unavailable
          </span>
        </div>
        {fallbackMode && (
          <span className="text-[11.5px] font-medium text-slate-500">
            Standard schedule shown
          </span>
        )}
      </div>

      {inspectedReason && (
        <p className="mt-2.5 flex items-start gap-1.5 rounded-xl bg-warning-soft px-3 py-2 text-[12.5px] font-semibold text-warning">
          <Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{inspectedReason}</span>
        </p>
      )}
    </div>
  );
}
