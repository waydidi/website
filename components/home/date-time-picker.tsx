"use client";

import { ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { dateFromValue, dateValue, formatTimeLabel, pickupTimes } from "./dates";
import { intlLocale, type Locale } from "@/lib/i18n";
import { useI18n } from "@/components/i18n-provider";

function formatPickerDate(value: string, locale: Locale) {
  if (!value) return "Select date";
  const parsed = dateFromValue(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString(intlLocale(locale), {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function todayBangkokDate() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
}

export function DateTimePicker({
  open,
  kind,
  date,
  time,
  onDateChange,
  onTimeChange,
  onOpenChange,
  onDone,
  min,
  minTime,
}: {
  open: boolean;
  kind: "departure" | "return";
  date: string;
  time: string;
  onDateChange: (value: string) => void;
  onTimeChange: (value: string) => void;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
  min?: string;
  minTime?: string;
}) {
  const { locale, t } = useI18n();
  const departure = kind === "departure";
  const title = t(departure ? "picker.departure" : "picker.return");
  const today = todayBangkokDate();
  const parsedSelected = date ? dateFromValue(date) : dateFromValue(today);
  const selected = Number.isNaN(parsedSelected.getTime())
    ? dateFromValue(today)
    : parsedSelected;
  const [visibleMonth, setVisibleMonth] = useState(
    () => new Date(selected.getFullYear(), selected.getMonth(), 1),
  );
  const moveMonth = (amount: number) =>
    setVisibleMonth(
      (current) =>
        new Date(current.getFullYear(), current.getMonth() + amount, 1),
    );
  // A slot only counts as past when the chosen day is the earliest allowed one.
  const earliestTime = min && date === min ? minTime : undefined;
  const selectableTimes = earliestTime
    ? pickupTimes.filter((option) => option.value >= earliestTime)
    : pickupTimes;
  // Moving to today can strip the slot that was already chosen; show and commit
  // the earliest still-bookable one rather than an empty select.
  const effectiveTime = selectableTimes.some((option) => option.value === time)
    ? time
    : selectableTimes[0]?.value ?? time;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="font-home flex max-h-[90dvh] flex-col gap-0 overflow-hidden rounded-t-[20px] border-0 bg-white p-0 text-[#15161C] data-[state=open]:duration-300 motion-reduce:duration-0 md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:max-h-[90dvh] md:w-[min(94vw,760px)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[24px] md:shadow-2xl md:data-[state=open]:slide-in-from-bottom-0 md:data-[state=closed]:slide-out-to-bottom-0 md:data-[state=open]:zoom-in-95 md:data-[state=closed]:zoom-out-95 md:data-[state=open]:duration-200"
      >
        {/* Top handle + Header */}
        <div className="shrink-0 px-5 pt-2.5 md:px-7 md:pt-6">
          <div className="mx-auto h-1 w-10 rounded-full bg-[#CBD5E1] md:hidden" aria-hidden="true" />
          <SheetHeader className="flex-row items-center justify-between px-0 pb-2 pt-3 text-left md:pt-0">
            <SheetTitle className="text-[20px] font-semibold leading-tight tracking-[-.015em] text-[#15161C] md:text-[22px]">
              {title}
            </SheetTitle>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="grid size-8 place-items-center rounded-full bg-[#F1F5F9] text-brand-deep transition hover:bg-orange-50"
              aria-label={t(departure ? "picker.closeDeparture" : "picker.closeReturn")}
            >
              <X size={16} strokeWidth={2.25} />
            </button>
          </SheetHeader>
        </div>

        {/* Scrollable Calendar Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4 pt-2 md:px-7 md:pb-5">
          <div className="grid gap-8 md:grid-cols-2">
            <CalendarMonth
              month={visibleMonth}
              selected={date}
              today={today}
              onSelect={onDateChange}
              onPrevious={() => moveMonth(-1)}
              onNext={() => moveMonth(1)}
              nextMobileOnly
              min={min}
            />
            <div className="hidden md:block">
              <CalendarMonth
                month={new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 1)}
                selected={date}
                today={today}
                onSelect={onDateChange}
                onNext={() => moveMonth(1)}
                min={min}
              />
            </div>
          </div>
        </div>

        {/* Pinned Bottom Summary & Done CTA (matches Daytrip footer bar) */}
        <div className="shrink-0 border-t border-[#EAECEF] bg-white px-5 pb-[max(18px,env(safe-area-inset-bottom))] pt-3.5 md:flex md:items-center md:justify-between md:gap-5 md:px-7 md:py-4">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-white p-1.5 md:w-[360px]">
            <div className="min-w-0 flex-1 px-2.5 py-0.5">
              <span className="block text-[11px] font-medium leading-[15px] text-[#6B7280]">
                {t(departure ? "picker.departureDate" : "picker.returnDate")}
              </span>
              <span className="block truncate text-[14px] font-medium leading-[20px] text-[#15161C]">
                {formatPickerDate(date, locale)}
              </span>
            </div>
            <label className="relative flex w-[144px] shrink-0 cursor-pointer flex-col justify-center rounded-lg border-[1.5px] border-brand bg-white py-1 pl-3 pr-8 transition hover:bg-orange-50/40">
              <span className="block text-[11px] font-medium leading-[15px] text-[#6B7280]">
                {t(departure ? "picker.departureTime" : "picker.returnTime")}
              </span>
              <select
                value={effectiveTime}
                onChange={(event) => onTimeChange(event.target.value)}
                className="w-full cursor-pointer appearance-none bg-transparent text-[14px] font-medium leading-[20px] text-[#15161C] outline-none"
              >
                {selectableTimes.map((option) => (
                  <option key={option.value} value={option.value}>
                    {formatTimeLabel(option.value, locale)}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#15161C]"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={() => {
              if (effectiveTime !== time) onTimeChange(effectiveTime);
              onDone();
            }}
            className="mt-3 flex h-[46px] w-full items-center justify-center rounded-full bg-brand px-7 text-[15px] font-semibold text-white transition hover:bg-brand-hover md:mt-0 md:w-auto md:min-w-[120px]"
          >
            {t("common.done")}
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function CalendarMonth({
  month,
  selected,
  today,
  onSelect,
  onPrevious,
  onNext,
  nextMobileOnly = false,
  min,
}: {
  month: Date;
  selected: string;
  today: string;
  onSelect: (value: string) => void;
  onPrevious?: () => void;
  onNext?: () => void;
  nextMobileOnly?: boolean;
  min?: string;
}) {
  const { locale, t } = useI18n();
  // 4 January 2026 is a Sunday; the grid starts on Sunday.
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    new Date(2026, 0, 4 + index).toLocaleDateString(intlLocale(locale), { weekday: "short" }),
  );
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const daysInMonth = new Date(
    month.getFullYear(),
    month.getMonth() + 1,
    0,
  ).getDate();
  const totalSlots = Math.ceil((firstDay + daysInMonth) / 7) * 7;
  const cells = Array.from({ length: totalSlots }, (_, index) => {
    const day = index - firstDay + 1;
    return day >= 1 && day <= daysInMonth ? day : null;
  });
  // Day 0 of this month is the last day of the previous one. If even that sits
  // before the minimum, there is nothing selectable back there.
  const atMinMonth = Boolean(
    min && dateValue(new Date(month.getFullYear(), month.getMonth(), 0)) < min,
  );

  return (
    <div>
      <div className="mb-4 grid grid-cols-[32px_1fr_32px] items-center">
        {onPrevious ? (
          <button
            type="button"
            onClick={onPrevious}
            disabled={atMinMonth}
            className="grid size-8 place-items-center rounded-full bg-[#F1F5F9] text-[#374151] transition hover:bg-slate-200 disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:text-slate-300"
            aria-label={t("picker.previousMonth")}
          >
            <ChevronLeft size={16} />
          </button>
        ) : (
          <span />
        )}
        <h3 className="text-center text-[15.5px] font-semibold text-[#15161C]">
          {month.toLocaleDateString(intlLocale(locale), {
            month: "long",
            year: "numeric",
          })}
        </h3>
        {onNext ? (
          <button
            type="button"
            onClick={onNext}
            className={`grid size-8 place-items-center rounded-full bg-[#F1F5F9] text-[#374151] transition hover:bg-slate-200 ${nextMobileOnly ? "md:hidden" : ""}`}
            aria-label={t("picker.nextMonth")}
          >
            <ChevronRight size={16} />
          </button>
        ) : (
          <span />
        )}
      </div>
      <div className="mb-1.5 grid grid-cols-7 text-center text-[12.5px] font-semibold text-[#15161C]">
        {weekdays.map((day) => (
          <span key={day} className="py-1">
            {day}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-2.5 text-center">
        {cells.map((day, index) =>
          day ? (
            (() => {
              const value = dateValue(
                new Date(month.getFullYear(), month.getMonth(), day),
              );
              const active = value === selected;
              const isToday = value === today;
              const disabled = Boolean(min) && value < min!;
              return (
                <button
                  type="button"
                  key={value}
                  disabled={disabled}
                  aria-disabled={disabled}
                  onClick={() => onSelect(value)}
                  className={`mx-auto grid size-10 place-items-center rounded-full text-[14.5px] transition ${
                    active
                      ? "bg-brand font-semibold text-white"
                      : disabled
                        ? "cursor-not-allowed font-normal text-[#B6BDC9]"
                        : isToday
                          ? "font-bold text-[#15161C] hover:bg-orange-50"
                          : "font-normal text-[#15161C] hover:bg-orange-50"
                  }`}
                >
                  {day}
                </button>
              );
            })()
          ) : (
            <span key={`empty-${index}`} className="size-10" />
          ),
        )}
      </div>
    </div>
  );
}
