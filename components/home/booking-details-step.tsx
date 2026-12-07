"use client";

import { COUNTRIES, MAIN_COUNTRY } from "@/lib/country-codes";
import { type ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import {
  AlertTriangle,
  ArrowLeft,
  CarFront,
  Check,
  ChevronDown,
  CircleHelp,
  Info,
  MapPin,
  MessageSquareText,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  ThumbsUp,
  UsersRound,
  X,
} from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import type { ReviewFieldErrors } from "@/lib/booking-review";
import type { Booking } from "./booking-flow";
import { useI18n } from "@/components/i18n-provider";
import { useCurrency } from "@/components/use-currency";
import { fullName } from "@/lib/person-name";
import { isAirportPickup } from "@/lib/waiting-policy";
import {
  cancellationFareMinor,
  type CancellationConfig,
  type CancellationOption,
} from "@/lib/cancellation-options";
import { BookingStepHeader } from "./booking-step-header";
import { RouteMapPanel, shortMapPlace, type CleanMapArea, type CleanMapQuote } from "./route-map-panel";
import type { Vehicle } from "@/components/booking-results-map";

type Traveller = { id: string; name: string; surname: string; email: string | null; phone: string | null; notes: string | null };

const DIAL_CODES = COUNTRIES;

const DEADLINE_DAY_FMT = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "Asia/Bangkok",
});

const DEADLINE_CLOCK_FMT = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Bangkok",
});

function Flag({ country, size }: { country: string; size: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- tiny local SVG, as in the locale picker
    <img
      src={`/flags/${country}.svg`}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className="shrink-0 rounded-full object-cover ring-1 ring-black/10"
    />
  );
}

function splitPhone(phone: string) {
  const match = phone.trim().match(/^(\+\d{1,4})\s*(.*)$/);
  const code = match && DIAL_CODES.some(([, c]) => c === match[1]) ? match[1] : "+66";
  return { code, local: match && code === match[1] ? match[2] : phone.replace(/^\+\d{1,4}\s*/, "") };
}

function formatDeadline(date: string, time: string, minusMinutes: number) {
  if (!date || !time) return "";
  const ms = new Date(`${date}T${time}:00+07:00`).getTime() - minusMinutes * 60_000;
  const d = new Date(ms);
  return `${DEADLINE_DAY_FMT.format(d)} · ${DEADLINE_CLOCK_FMT.format(d)}`;
}

const field = (invalid: boolean) =>
  `h-14 w-full rounded-xl px-4 text-base text-ink outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-brand-deep ${
    invalid ? "bg-danger-soft ring-1 ring-red-300" : "bg-[#F4F4F2]"
  }`;

export function BookingDetailsStep({
  quoteRequired = false,
  booking,
  change,
  fieldErrors,
  savedTravellers,
  applyTraveller,
  total,
  onBack,
  onContinue,
  signedIn = false,
  savedBilling = [],
  saveBilling = false,
  onSaveBillingChange,
  stepNumber = 3,
  totalSteps = 4,
  vehicleName = "",
  returnTrip = false,
  returnDate,
  returnTime,
  quote = null,
  area = null,
  onEditDate,
  onEditRoute,
  onEditTrip,
  cancellationSettings,
  cancellationOption = "standard",
  onCancellationChange,
  baseFare = 0,
  onlinePayment = true,
  cancellationNoticeHours = 72,
  upgradeVehicle = null,
  upgradeDelta = 0,
  onUpgradeVehicle,
  routeStopsSlot,
}: {
  booking: Booking;
  quoteRequired?: boolean;
  change: <K extends keyof Booking>(key: K, value: Booking[K]) => void;
  fieldErrors: ReviewFieldErrors;
  savedTravellers: Traveller[];
  applyTraveller: (traveller: Traveller) => void;
  total: string;
  onBack: () => void;
  onContinue: () => void;
  signedIn?: boolean;
  savedBilling?: { id: string; name: string; taxId: string; branch: string; address: string }[];
  saveBilling?: boolean;
  onSaveBillingChange?: (value: boolean) => void;
  stepNumber?: number;
  totalSteps?: number;
  vehicleName?: string;
  returnTrip?: boolean;
  returnDate?: string;
  returnTime?: string;
  quote?: CleanMapQuote | null;
  area?: CleanMapArea | null;
  onEditDate?: () => void;
  onEditRoute?: () => void;
  onEditTrip?: () => void;
  cancellationSettings?: CancellationConfig;
  cancellationOption?: CancellationOption;
  onCancellationChange?: (value: CancellationOption) => void;
  baseFare?: number;
  onlinePayment?: boolean;
  cancellationNoticeHours?: number;
  upgradeVehicle?: Vehicle | null;
  upgradeDelta?: number;
  onUpgradeVehicle?: (id: string) => void;
  routeStopsSlot?: ReactNode;
}) {
  const { t } = useI18n();
  const { money } = useCurrency();
  const airport = isAirportPickup(booking.pickup);
  const [specialOpen, setSpecialOpen] = useState(
    () => Boolean(booking.specialRequests || (!airport && booking.flightNumber)),
  );
  const phone = splitPhone(booking.phone);
  const [signHelp, setSignHelp] = useState(false);

  const autoSign = fullName(booking.name, booking.surname);
  const [signEdited, setSignEdited] = useState(() => Boolean(booking.pickupSign) && booking.pickupSign !== autoSign);
  useEffect(() => {
    if (!signEdited && booking.pickupSign !== autoSign) change("pickupSign", autoSign);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSign, signEdited]);

  const [dialOpen, setDialOpen] = useState(false);
  const [dialQuery, setDialQuery] = useState("");
  const dialNeedle = dialQuery.trim().toLowerCase().replace(/^\+/, "");
  const dialMatches = dialNeedle
    ? DIAL_CODES.filter(([, code, name]) => name.toLowerCase().includes(dialNeedle) || code.replace("+", "").startsWith(dialNeedle))
    : DIAL_CODES;

  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);

  const showCancellation = Boolean(cancellationSettings?.enabled && !quoteRequired && onCancellationChange && baseFare > 0);
  const policyOptions: CancellationOption[] = [
    "flexible",
    "standard",
    ...(onlinePayment && cancellationNoticeHours > 48 ? (["non_refundable"] as const) : []),
  ];
  const baseFareMinor = Math.round(baseFare * 100);
  const standardFareMinor = cancellationSettings
    ? cancellationFareMinor(baseFareMinor, "standard", cancellationSettings)
    : baseFareMinor;

  return (
    <section className="min-h-[calc(100svh-64px)] bg-white pb-32 lg:bg-[#F2F3F5]">
      <BookingStepHeader
        title="Passenger details"
        nextLabel={quoteRequired ? "Submit quote request" : "Payment"}
        stepNumber={stepNumber}
        totalSteps={totalSteps}
        onBack={onBack}
        pickup={booking.pickup}
        dropoff={booking.dropoff}
        date={booking.date}
        time={booking.time}
        passengers={booking.passengers}
        luggage={booking.luggage}
        vehicleName={vehicleName}
        flightNumber={booking.flightNumber}
        returnTrip={returnTrip}
        returnDate={returnDate}
        returnTime={returnTime}
        quote={quote}
        area={area}
        onEditDate={onEditDate}
        onEditRoute={onEditRoute}
        onEditTrip={onEditTrip}
      />

      <div className="mx-auto max-w-[760px] space-y-2.5 px-3 py-2.5 sm:px-4 lg:space-y-3 lg:px-6 lg:pt-3">
        {/* Booking details card */}
        <div className="rounded-xl border border-[#E3E5E8] bg-white p-3.5 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[20px] font-black tracking-[-.02em] text-ink sm:text-[22px]">
                Booking details
              </h2>
            </div>
            <span className="text-[13px] font-medium text-slate-500">Adult (over 18)</span>
          </div>

          {savedTravellers.length > 0 && (
            <div className="mt-3">
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <UsersRound size={17} aria-hidden="true" />
                <span className="sr-only">Saved traveller</span>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const tr = savedTravellers.find((x) => x.id === e.target.value);
                    if (tr) applyTraveller(tr);
                  }}
                  className="rounded-full border border-[#D9D9D9] bg-white px-3.5 py-2 text-sm font-medium outline-none focus:border-brand"
                >
                  <option value="" disabled>
                    Fill from saved travellers…
                  </option>
                  {savedTravellers.map((tr) => (
                    <option key={tr.id} value={tr.id}>
                      {tr.name} {tr.surname}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3.5">
            {(
              [
                ["name", "First name", "given-name", "text"],
                ["surname", "Last name", "family-name", "text"],
              ] as const
            ).map(([key, label, auto, type]) => (
              <div key={key}>
                <label className="sr-only" htmlFor={`lead-${key}`}>
                  {label}
                </label>
                <input
                  id={`lead-${key}`}
                  data-booking-field={key}
                  type={type}
                  autoComplete={auto}
                  value={booking[key]}
                  onChange={(e) => change(key, e.target.value)}
                  placeholder={label}
                  aria-invalid={Boolean(fieldErrors[key])}
                  className={field(Boolean(fieldErrors[key]))}
                />
                {fieldErrors[key] && <p className="mt-1.5 text-sm font-medium text-danger">{fieldErrors[key]}</p>}
              </div>
            ))}

            {/* Auto-filled, read-only grey Name sign tag */}
            <div>
              <label
                htmlFor="lead-name-sign-tag"
                className="mb-1.5 block text-[13px] font-bold text-slate-500"
              >
                Name sign tag
              </label>
              <input
                id="lead-name-sign-tag"
                data-booking-field="nameSignTag"
                type="text"
                readOnly
                disabled
                aria-readonly="true"
                tabIndex={-1}
                value={[booking.name.trim(), booking.surname.trim()].filter(Boolean).join(" ")}
                placeholder="Auto-filled from First name & Last name"
                className="h-14 w-full cursor-not-allowed select-none pointer-events-none rounded-xl border border-[#E0DFDC] bg-[#EAEAE8] px-4 text-[15px] font-medium text-slate-500 outline-none placeholder:text-slate-400"
              />
            </div>

            {/* Phone with country dial code */}
            <div>
              <div
                className={`flex h-14 items-center gap-2 rounded-xl px-3.5 ${
                  fieldErrors.phone ? "bg-danger-soft ring-1 ring-red-300" : "bg-[#F4F4F2]"
                } focus-within:ring-2 focus-within:ring-brand-deep`}
              >
                <button
                  type="button"
                  onClick={() => setDialOpen(true)}
                  aria-label={`Country code ${phone.code}. Change`}
                  className="flex shrink-0 items-center gap-1.5 border-r border-slate-300/80 pr-2.5"
                >
                  <Flag
                    country={MAIN_COUNTRY[phone.code] ?? DIAL_CODES.find(([, c]) => c === phone.code)?.[0] ?? "th"}
                    size={22}
                  />
                  <span className="text-[15px] font-semibold text-ink">{phone.code}</span>
                  <ChevronDown size={15} className="text-slate-500" aria-hidden="true" />
                </button>
                <label htmlFor="lead-phone" className="sr-only">
                  Mobile number (WhatsApp if possible)
                </label>
                <input
                  id="lead-phone"
                  data-booking-field="phone"
                  type="tel"
                  autoComplete="tel-national"
                  inputMode="tel"
                  value={phone.local}
                  onChange={(e) => change("phone", `${phone.code} ${e.target.value}`.trim())}
                  placeholder="Phone / WhatsApp"
                  size={1}
                  aria-invalid={Boolean(fieldErrors.phone)}
                  className="w-0 min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-slate-400"
                />
              </div>
              {fieldErrors.phone && <p className="mt-1.5 text-sm font-medium text-danger">{fieldErrors.phone}</p>}
            </div>

            {/* Email */}
            <div>
              <label className="sr-only" htmlFor="lead-email">
                Email address
              </label>
              <input
                id="lead-email"
                data-booking-field="email"
                type="email"
                autoComplete="email"
                value={booking.email}
                onChange={(e) => change("email", e.target.value)}
                placeholder="Email address"
                aria-invalid={Boolean(fieldErrors.email)}
                className={field(Boolean(fieldErrors.email))}
              />
              {fieldErrors.email && <p className="mt-1.5 text-sm font-medium text-danger">{fieldErrors.email}</p>}
            </div>

            {/* Tax invoice for work */}
            <div className="pt-1">
              <label className="flex cursor-pointer items-start gap-3 text-[15px] text-ink">
                <input
                  type="checkbox"
                  checked={Boolean(booking.taxInvoice)}
                  onChange={(e) => change("taxInvoice", e.target.checked)}
                  className="mt-1 size-5 shrink-0 rounded accent-brand"
                />
                <span>
                  <strong className="block font-bold text-ink">{t("tax.request")}</strong>
                  <span className="mt-0.5 block text-[13px] leading-5 text-slate-500">
                    Issued with your company&apos;s billing details, for tax or accounting. Can be requested up to 24 hours after departure.
                  </span>
                </span>
              </label>

              {booking.taxInvoice && (
                <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3 rounded-2xl border border-[#ECEAE4] bg-canvas p-4">
                  <p className="text-xs text-slate-600">{t("tax.note")}</p>
                  {savedBilling.length > 0 && (
                    <label className="block text-sm text-slate-600">
                      <span className="sr-only">Use saved billing details</span>
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          const p = savedBilling.find((x) => x.id === e.target.value);
                          if (!p) return;
                          change("taxName", p.name);
                          change("taxId", p.taxId);
                          change("taxBranch", p.branch);
                          change("taxAddress", p.address);
                        }}
                        className="w-full rounded-xl border border-[#D9D9D9] bg-white px-3 py-3 text-base outline-none focus:border-brand"
                      >
                        <option value="" disabled>
                          {t("tax.useSaved")}
                        </option>
                        {savedBilling.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} · {p.taxId}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {(
                    [
                      ["taxName", t("tax.name"), "organization"],
                      ["taxId", t("tax.taxId"), "off"],
                    ] as const
                  ).map(([key, label, auto]) => (
                    <div key={key}>
                      <label className="sr-only" htmlFor={`tax-${key}`}>
                        {label}
                      </label>
                      <input
                        id={`tax-${key}`}
                        data-booking-field={key}
                        autoComplete={auto}
                        inputMode={key === "taxId" ? "numeric" : undefined}
                        maxLength={key === "taxId" ? 17 : 200}
                        value={booking[key] ?? ""}
                        onChange={(e) => change(key, e.target.value)}
                        placeholder={label}
                        aria-invalid={Boolean(fieldErrors[key])}
                        className={field(Boolean(fieldErrors[key]))}
                      />
                      {fieldErrors[key] && <p className="mt-1.5 text-sm font-medium text-danger">{fieldErrors[key]}</p>}
                    </div>
                  ))}
                  <div>
                    <label className="sr-only" htmlFor="tax-branch">
                      Branch
                    </label>
                    <input
                      id="tax-branch"
                      value={booking.taxBranch ?? ""}
                      onChange={(e) => change("taxBranch", e.target.value)}
                      maxLength={60}
                      placeholder={t("tax.branch")}
                      className={field(false)}
                    />
                  </div>
                  <div>
                    <label className="sr-only" htmlFor="tax-taxAddress">
                      Billing address
                    </label>
                    <textarea
                      id="tax-taxAddress"
                      data-booking-field="taxAddress"
                      autoComplete="street-address"
                      value={booking.taxAddress ?? ""}
                      onChange={(e) => change("taxAddress", e.target.value)}
                      maxLength={500}
                      rows={3}
                      placeholder={t("tax.address")}
                      aria-invalid={Boolean(fieldErrors.taxAddress)}
                      className={`${field(Boolean(fieldErrors.taxAddress))} h-auto py-3 resize-none`}
                    />
                    {fieldErrors.taxAddress && (
                      <p className="mt-1.5 text-sm font-medium text-danger">{fieldErrors.taxAddress}</p>
                    )}
                  </div>
                  {signedIn && onSaveBillingChange && (
                    <label className="flex cursor-pointer items-center gap-3 text-sm text-slate-600">
                      <input
                        type="checkbox"
                        checked={saveBilling}
                        onChange={(e) => onSaveBillingChange(e.target.checked)}
                        className="size-4 shrink-0 accent-brand"
                      />
                      {t("tax.save")}
                    </label>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Special requirements expandable row (matching screenshot 5) */}
        <div className="overflow-hidden rounded-xl border border-[#E3E5E8] bg-white">
          <button
            type="button"
            onClick={() => setSpecialOpen((prev) => !prev)}
            aria-expanded={specialOpen}
            className="flex min-h-[56px] w-full items-center justify-between gap-3 px-3.5 py-3.5 text-left transition hover:bg-slate-50/70 sm:px-5"
          >
            <span className="flex items-center gap-3 text-[15px] font-bold text-ink">
              <MessageSquareText size={19} className="text-slate-600" aria-hidden="true" />
              I have special requirements
            </span>
            <span className="grid size-8 place-items-center rounded-full text-slate-600">
              {specialOpen ? <Minus size={18} aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}
            </span>
          </button>

          {specialOpen && (
            <div className="space-y-3.5 border-t border-[#ECEAE4] px-3.5 pb-4 pt-3.5 sm:px-5">
              <div>
                <div className="relative">
                  <label className="sr-only" htmlFor="lead-sign">
                    Meet &amp; Greet sign name
                  </label>
                  <input
                    id="lead-sign"
                    value={booking.pickupSign}
                    onChange={(e) => {
                      setSignEdited(e.target.value !== "" && e.target.value !== autoSign);
                      change("pickupSign", e.target.value);
                    }}
                    maxLength={80}
                    placeholder="Meet & Greet sign name (optional)"
                    className={`${field(false)} pr-12`}
                  />
                  <button
                    type="button"
                    onClick={() => setSignHelp(!signHelp)}
                    aria-expanded={signHelp}
                    aria-label="About Meet & Greet"
                    className="absolute right-3 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-slate-500"
                  >
                    <CircleHelp size={19} />
                  </button>
                </div>
                {signHelp && (
                  <p className="mt-2 flex gap-2 text-xs text-slate-600">
                    <Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                    The name your driver holds on a sign at pickup. Leave blank to use the lead passenger&apos;s name.
                  </p>
                )}
              </div>

              {!airport && (
                <div>
                  <label className="sr-only" htmlFor="lead-flight-opt">
                    Flight or train number (optional)
                  </label>
                  <input
                    id="lead-flight-opt"
                    value={booking.flightNumber}
                    onChange={(e) => change("flightNumber", e.target.value.toUpperCase())}
                    maxLength={30}
                    placeholder="Flight or train number (optional)"
                    className={`${field(false)} uppercase placeholder:normal-case`}
                  />
                </div>
              )}

              <div>
                <label className="sr-only" htmlFor="lead-notes">
                  Notes for driver
                </label>
                <textarea
                  id="lead-notes"
                  value={booking.specialRequests}
                  onChange={(e) => change("specialRequests", e.target.value)}
                  maxLength={500}
                  rows={3}
                  placeholder="Accessibility needs, child seats, extra luggage or meeting notes"
                  className="w-full resize-none rounded-xl bg-[#F4F4F2] px-4 py-3 text-base text-ink outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-brand-deep"
                />
              </div>
            </div>
          )}
        </div>

        {/* Route stops add-on slot (preserved when available on route) */}
        {routeStopsSlot}

        {/* Cancellation policy cards (matching screenshots 6 & 7 in Waydidi style) */}
        {showCancellation && cancellationSettings && (
          <fieldset className="rounded-xl border border-[#E3E5E8] bg-white p-3.5 sm:p-5">
            <legend className="sr-only">{t("cancellation.choose")}</legend>
            <h2 className="text-[19px] font-black tracking-[-.02em] text-ink">Cancellation policy</h2>
            <div className="mt-4 flex gap-3 overflow-x-auto pb-2 sm:grid sm:grid-cols-3 sm:overflow-visible sm:pb-0">
              {policyOptions.map((opt) => {
                const selected = opt === cancellationOption;
                const fareMinor = cancellationFareMinor(baseFareMinor, opt, cancellationSettings);
                const deltaMinor = fareMinor - standardFareMinor;
                const deltaLabel =
                  deltaMinor > 0
                    ? `+${money(deltaMinor / 100)}`
                    : deltaMinor < 0
                      ? `−${money(Math.abs(deltaMinor) / 100)}`
                      : "Included";

                const title =
                  opt === "flexible"
                    ? "Fully Flexible"
                    : opt === "standard"
                      ? "Standard"
                      : "Non-refundable";
                const summary =
                  opt === "flexible"
                    ? t("cancellation.flexibleTerms", { hours: cancellationSettings.fullRefundHours })
                    : opt === "standard"
                      ? `Free cancellation up to ${cancellationSettings.fullRefundHours} hours before pickup.`
                      : "The best price for fixed plans. No refund after booking.";
                const bullets =
                  opt === "flexible"
                    ? ["Your trip depends on a flight or changing plans", "You want peace of mind if anything shifts"]
                    : opt === "standard"
                      ? ["Your plans are set, with a safety net"]
                      : ["Your schedule is confirmed and final"];
                const deadline =
                  opt === "flexible"
                    ? formatDeadline(booking.date, booking.time, 15)
                    : opt === "standard"
                      ? formatDeadline(booking.date, booking.time, cancellationSettings.fullRefundHours * 60)
                      : "";

                return (
                  <label
                    key={opt}
                    className={`flex min-w-[230px] flex-1 cursor-pointer flex-col overflow-hidden rounded-2xl border-2 transition sm:min-w-0 ${
                      selected
                        ? "border-brand bg-brand-wash/45 shadow-sm"
                        : "border-[#E6E4DF] bg-white hover:border-brand/50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="cancellation-option"
                      value={opt}
                      checked={selected}
                      onChange={() => onCancellationChange?.(opt)}
                      className="sr-only"
                    />
                    {opt === "flexible" && (
                      <div className="flex items-center gap-1.5 bg-brand-soft px-3.5 py-2 text-[12px] font-bold text-brand-deep">
                        <ShieldCheck size={14} aria-hidden="true" />
                        Safest choice
                      </div>
                    )}
                    <div className="flex flex-1 flex-col p-4">
                      <strong className="text-[16px] font-black text-ink">{title}</strong>
                      <p className="mt-1.5 text-[13px] leading-5 text-slate-600">{summary}</p>
                      <p className="mt-3 text-[10px] font-black uppercase tracking-wider text-slate-400">Ideal if</p>
                      <ul className="mt-1.5 space-y-1 text-[12px] leading-4 text-slate-700">
                        {bullets.map((b) => (
                          <li key={b} className="flex items-start gap-1.5">
                            <Check size={13} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                      {deadline && (
                        <div className="mt-3 rounded-xl bg-slate-100/90 px-3 py-2 text-[11px] text-slate-600">
                          <span className="block">Fully refundable until</span>
                          <strong className="font-bold text-ink">{deadline}</strong>
                        </div>
                      )}
                      <div className="mt-auto flex items-center justify-between border-t border-black/8 pt-3.5">
                        <span
                          aria-hidden="true"
                          className={`grid size-5 place-items-center rounded-full border-2 ${
                            selected ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-transparent"
                          }`}
                        >
                          <Check size={12} strokeWidth={3} />
                        </span>
                        <span className="text-right">
                          <strong className="block text-[15px] font-black text-ink">{deltaLabel}</strong>
                          <span className="block text-[11px] text-slate-500">
                            Total {money(fareMinor / 100)}
                          </span>
                        </span>
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-slate-500">{t("cancellation.fareNote")}</p>
          </fieldset>
        )}

        {/* Pickup and drop-off location section (matching screenshots 7 & 8) */}
        <div className="rounded-xl border border-[#E3E5E8] bg-white p-3.5 sm:p-5">
          <h2 className="text-[19px] font-black tracking-[-.02em] text-ink">Pickup and drop-off location</h2>
          <div className="mt-3 flex items-start gap-2.5 rounded-xl bg-brand-soft/65 px-3.5 py-3 text-[13px] text-ink">
            <Info size={16} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
            <span>You can add or change these up to 24 hours before departure.</span>
          </div>

          <div className="mt-3.5 flex items-center gap-2.5 rounded-xl bg-[#F4F4F2] px-4 py-3.5 text-[14px] font-medium text-ink">
            <span className="size-3 shrink-0 rounded-full border-[3px] border-ink bg-white" aria-hidden="true" />
            <span className="min-w-0 truncate">{booking.pickup}</span>
          </div>

          {airport && (
            <div className="mt-3 overflow-hidden rounded-2xl border border-amber-200 bg-warning-soft/80">
              <div className="flex items-center justify-between gap-2 bg-amber-100/70 px-4 py-2.5">
                <span className="flex items-center gap-2 text-[13px] font-bold text-[#7A4A00]">
                  <AlertTriangle size={15} aria-hidden="true" />
                  Airport meeting point
                </span>
                <span className="rounded-full bg-ink px-3 py-1 text-[11px] font-bold text-white">
                  Meet &amp; Greet included
                </span>
              </div>
              <div className="p-4">
                <p className="text-[13px] leading-5 text-slate-700">
                  Heads up: meeting point instructions are available for <strong>{shortMapPlace(booking.pickup)}</strong>. You&apos;ll receive your exact gate and driver details before your transfer.
                </p>
                {quote?.pickup && (
                  <div className="mt-3">
                    <RouteMapPanel
                      pickup={booking.pickup}
                      dropoff={booking.dropoff}
                      quote={quote}
                      mode="meeting_point"
                      meetingPointLabel="Meeting point"
                      className="h-[175px] w-full border border-amber-200/80"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {booking.dropoff && (
            <div className="mt-3 flex items-center gap-2.5 rounded-xl bg-[#F4F4F2] px-4 py-3.5 text-[14px] font-medium text-ink">
              <MapPin size={16} className="shrink-0 text-brand-deep" aria-hidden="true" />
              <span className="min-w-0 truncate">{booking.dropoff}</span>
            </div>
          )}
        </div>

        {/* Upgrade your ride card (matching screenshot 8) */}
        {upgradeVehicle && upgradeDelta > 0 && onUpgradeVehicle && !quoteRequired && (
          <div className="rounded-xl border border-[#E3E5E8] bg-white p-3.5 sm:p-5">
            <h2 className="text-[19px] font-black tracking-[-.02em] text-ink">Upgrade your ride</h2>
            <div className="mt-3.5 rounded-2xl border-2 border-brand/50 bg-brand-wash/40 p-4">
              <div className="flex items-start justify-between gap-3">
                <strong className="text-[18px] font-black text-ink">{upgradeVehicle.name}</strong>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-200 bg-success-soft px-2.5 py-0.5 text-[11px] font-bold text-success">
                  <ThumbsUp size={11} aria-hidden="true" />
                  Recommended for you
                </span>
              </div>
              <div className="mt-3 grid grid-cols-[110px_minmax(0,1fr)] items-center gap-4">
                <span className="grid h-[66px] place-items-center rounded-xl bg-slate-100 p-2">
                  {upgradeVehicle.image ? (
                    <Image
                      src={upgradeVehicle.image}
                      alt={upgradeVehicle.name}
                      width={180}
                      height={110}
                      loading="eager"
                      unoptimized
                      className="max-h-[54px] w-full object-contain"
                    />
                  ) : (
                    <CarFront size={36} className="text-slate-400" aria-hidden="true" />
                  )}
                </span>
                <p className="text-[14px] leading-5 text-slate-700">
                  Small price, big upgrade: enjoy the extra comfort and space of a{" "}
                  <strong className="text-ink">{upgradeVehicle.name}</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onUpgradeVehicle(upgradeVehicle.id)}
                className="mt-4 flex min-h-tap w-full items-center justify-center rounded-full bg-brand px-5 text-[15px] font-black text-white transition hover:bg-brand-hover"
              >
                Upgrade for +{money(upgradeDelta)}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Country code bottom sheet */}
      <DialogPrimitive.Root
        open={dialOpen}
        onOpenChange={(open) => {
          setDialOpen(open);
          if (!open) setDialQuery("");
        }}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-[80] bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <DialogPrimitive.Content className="font-home fixed inset-x-0 bottom-0 z-[81] flex max-h-[80dvh] flex-col rounded-t-[24px] bg-white text-navy shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom sm:inset-x-auto sm:left-1/2 sm:w-[520px] sm:-translate-x-1/2">
            <div className="flex items-center justify-between border-b border-[#EEF1F6] px-6 py-5">
              <DialogPrimitive.Title className="text-lg font-bold">Country code</DialogPrimitive.Title>
              <DialogPrimitive.Close className="grid size-9 place-items-center rounded-full hover:bg-slate-100" aria-label="Close">
                <X size={24} />
              </DialogPrimitive.Close>
            </div>
            <DialogPrimitive.Description className="sr-only">
              Choose the country code for your mobile number
            </DialogPrimitive.Description>
            <div className="px-4 pt-3">
              <label className="flex h-12 items-center gap-2 rounded-xl bg-[#F4F4F2] px-4 focus-within:ring-2 focus-within:ring-brand-deep">
                <Search size={18} className="shrink-0 text-slate-500" aria-hidden="true" />
                <span className="sr-only">Search country or code</span>
                <input
                  type="search"
                  value={dialQuery}
                  onChange={(e) => setDialQuery(e.target.value)}
                  placeholder="Search country or code"
                  className="w-full bg-transparent text-base outline-none placeholder:text-slate-400"
                />
              </label>
            </div>
            <ul className="flex-1 overflow-y-auto px-4 py-3">
              {dialMatches.length === 0 && (
                <li className="px-3 py-6 text-center text-slate-500">No countries match &ldquo;{dialQuery}&rdquo;.</li>
              )}
              {dialMatches.map(([country, code, name]) => {
                const selected = code === phone.code;
                return (
                  <li key={country}>
                    <button
                      type="button"
                      onClick={() => {
                        change("phone", `${code} ${phone.local}`.trim());
                        setDialOpen(false);
                        setDialQuery("");
                      }}
                      aria-current={selected || undefined}
                      className={`flex min-h-14 w-full items-center gap-4 rounded-xl px-3 text-left text-base transition ${
                        selected ? "bg-brand-soft/60 font-bold text-brand-deep" : "hover:bg-slate-50"
                      }`}
                    >
                      <Flag country={country} size={28} />
                      <span className="flex-1">{name}</span>
                      <span className="text-slate-500">{code}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      {/* Sticky bottom bar */}
      {mounted &&
        createPortal(
          <div className="font-home fixed inset-x-0 bottom-0 z-40 border-t border-[#E3E5E8] bg-white px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_24px_rgba(33,20,10,0.06)]">
            <div className="mx-auto max-w-[760px]">
              <div className="flex items-baseline justify-between gap-2">
                <p className="flex items-baseline gap-1.5">
                  <strong className="text-[18px] font-black text-ink">{total}</strong>
                  {!quoteRequired && <span className="text-[14px] text-slate-600">total</span>}
                </p>
                <span className="text-[12px] text-slate-500">Incl. VAT</span>
              </div>
              <div className="mt-2.5 flex gap-3">
                <button
                  type="button"
                  onClick={onBack}
                  aria-label="Back"
                  className="grid h-[50px] w-14 shrink-0 place-items-center rounded-full border border-[#D9D9D9] text-ink transition hover:bg-slate-50"
                >
                  <ArrowLeft size={20} />
                </button>
                <button
                  type="button"
                  onClick={onContinue}
                  className="h-[50px] flex-1 rounded-full bg-brand text-[16px] font-black text-white shadow-md shadow-orange-950/10 transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                >
                  {quoteRequired ? "Request a quote" : "Next: Payment"}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
}
