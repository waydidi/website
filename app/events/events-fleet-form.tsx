"use client";

import Image from "next/image";
import { useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Luggage,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  Users,
} from "lucide-react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import { WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import type { EventType, EventVehicleMix } from "@/lib/modules/corporate";

type FieldErrors = Partial<
  Record<
    | "eventName"
    | "eventType"
    | "venueCity"
    | "startDate"
    | "endDate"
    | "vehicleMix"
    | "contactName"
    | "contactEmail"
    | "contactPhone"
    | "manifestNotes",
    string
  >
>;

type CreatedEventInquiry = {
  id: string;
  eventName: string;
  eventType: EventType;
  venueCity: string;
  startDate: string;
  endDate: string;
  vehicleCount: number;
  vehicleMix: EventVehicleMix;
};

const EVENT_TYPE_OPTIONS: ReadonlyArray<{ value: EventType; label: string; hint: string }> = [
  { value: "conference", label: "Conference / Summit", hint: "QSNCC, BITEC, IMPACT delegates" },
  { value: "roadshow", label: "Executive Roadshow", hint: "Multi-stop CBD & investor loops" },
  { value: "wedding", label: "Destination Wedding", hint: "Guest shuttles & bridal VIPs" },
  { value: "diplomatic", label: "Diplomatic / Protocol", hint: "Embassy & official convoys" },
  { value: "other", label: "Other Group Event", hint: "Incentive trips & private retreats" },
];

const VENUE_PRESETS = [
  "QSNCC · Bangkok",
  "BITEC · Bangna, Bangkok",
  "IMPACT · Muang Thong Thani",
  "Phuket Resort Corridor",
  "Chiang Mai",
  "Hua Hin",
  "Koh Samui",
] as const;

const VEHICLE_MIX_CARDS: ReadonlyArray<{
  key: keyof EventVehicleMix;
  name: string;
  models: string;
  seats: number;
  bags: number;
  image: string;
  tag: string;
}> = [
  {
    key: "sedans",
    name: "Executive Sedans",
    models: "Toyota Camry Hybrid / BYD EV or similar",
    seats: 3,
    bags: 2,
    image: "/vehicle-comfort-sedan.webp",
    tag: "Speakers & VIPs",
  },
  {
    key: "suvs",
    name: "Executive SUVs",
    models: "Fortuner / Mu-X / Hybrid SUV",
    seats: 4,
    bags: 4,
    image: "/vehicle-comfort-suv.webp",
    tag: "Roadshows & Resort",
  },
  {
    key: "commuters",
    name: "Toyota Commuter Vans",
    models: "9–10 Seat High-Roof VIP Van",
    seats: 9,
    bags: 8,
    image: "/vehicle-premium-minivan.webp",
    tag: "Delegate Shuttles",
  },
  {
    key: "alphards",
    name: "VIP Toyota Alphards",
    models: "Alphard / Vellfire Executive Lounge",
    seats: 5,
    bags: 4,
    image: "/vehicle-luxury-minivan.webp",
    tag: "C-Suite & Bridal",
  },
];

function defaultEventDate(daysFromNow: number): string {
  return new Date(Date.now() + daysFromNow * 86_400_000).toLocaleDateString("en-CA", {
    timeZone: "Asia/Bangkok",
  });
}

const inputClass =
  "min-h-tap w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-[15.5px] text-plum outline-none transition focus:border-brand-deep focus:bg-white focus:ring-2 focus:ring-brand/25";

export function EventsFleetForm() {
  const [form, setForm] = useState({
    eventName: "",
    eventType: "conference" as EventType,
    venueCity: "QSNCC · Bangkok",
    startDate: defaultEventDate(14),
    endDate: defaultEventDate(16),
    contactName: "",
    contactEmail: "",
    contactPhone: "",
    manifestNotes: "",
    hp: "",
  });
  const [vehicleMix, setVehicleMix] = useState<EventVehicleMix>({
    sedans: 2,
    suvs: 0,
    commuters: 3,
    alphards: 1,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitted, setSubmitted] = useState<CreatedEventInquiry | null>(null);

  const totalVehicles =
    vehicleMix.sedans + vehicleMix.suvs + vehicleMix.commuters + vehicleMix.alphards;
  const totalSeats =
    vehicleMix.sedans * 3 +
    vehicleMix.suvs * 4 +
    vehicleMix.commuters * 9 +
    vehicleMix.alphards * 5;
  const totalBags =
    vehicleMix.sedans * 2 +
    vehicleMix.suvs * 4 +
    vehicleMix.commuters * 8 +
    vehicleMix.alphards * 4;

  const adjustVehicle = (key: keyof EventVehicleMix, delta: number) => {
    setVehicleMix((current) => ({
      ...current,
      [key]: Math.max(0, Math.min(100, current[key] + delta)),
    }));
    if (fieldErrors.vehicleMix) {
      setFieldErrors((prev) => ({ ...prev, vehicleMix: undefined }));
    }
  };

  const updateField =
    <K extends keyof typeof form>(key: K) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const value = event.target.value;
      setForm((prev) => ({
        ...prev,
        [key]: value,
        ...(key === "startDate" && value > prev.endDate ? { endDate: value } : {}),
      }));
      if (key in fieldErrors) {
        setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
      }
    };

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFieldErrors({});

    try {
      const response = await fetch("/api/events/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          vehicleMix,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        inquiry?: CreatedEventInquiry;
        error?: string;
        fieldErrors?: FieldErrors;
      };

      if (!response.ok || !data.ok || !data.inquiry) {
        setError(data.error ?? "Please check your event fleet details and try again.");
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
        return;
      }

      setSubmitted(data.inquiry);
    } catch {
      setError("Network error while sending your event fleet brief. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (submitted) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-[26px] border border-emerald-200 bg-white p-7 text-center shadow-[0_8px_28px_rgba(33,23,38,.08)] sm:p-10"
      >
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-success-soft text-success">
          <CheckCircle2 size={30} aria-hidden="true" />
        </span>
        <p className="mt-4 text-[12px] font-black uppercase tracking-[.16em] text-success">
          Event fleet brief logged
        </p>
        <h3 className="mt-2 text-[24px] font-black tracking-[-.025em] text-plum">
          Your {submitted.vehicleCount}-vehicle fleet request is with Dispatch
        </h3>
        <p className="mx-auto mt-2.5 max-w-xl text-[15px] leading-6 text-slate-600">
          We received the group fleet brief for <strong className="text-plum">{submitted.eventName}</strong>{" "}
          in <strong className="text-plum">{submitted.venueCity}</strong> ({submitted.startDate} to{" "}
          {submitted.endDate}). Our Thailand events coordinator will return an itemized vehicle manifest &amp;
          fixed-rate quote within 4 business hours.
        </p>
        <div className="mx-auto mt-5 flex flex-wrap items-center justify-center gap-2 text-[13px] font-bold text-plum">
          <span className="rounded-full border border-slate-200 bg-canvas px-4 py-2">
            Inquiry ID: <code className="font-mono text-brand-deep">{submitted.id}</code>
          </span>
          <span className="rounded-full bg-brand-soft px-4 py-2 text-brand-deep">
            {submitted.vehicleMix.sedans} Sedans · {submitted.vehicleMix.suvs} SUVs ·{" "}
            {submitted.vehicleMix.commuters} Commuters · {submitted.vehicleMix.alphards} Alphards
          </span>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <a
            href={WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-tap items-center gap-2 rounded-full bg-[#16A34A] px-6 text-[14.5px] font-bold text-white transition hover:bg-[#15803D]"
          >
            <MessageCircle size={18} aria-hidden="true" />
            Share flight manifest via WhatsApp ({WHATSAPP})
          </a>
          <button
            type="button"
            onClick={() => setSubmitted(null)}
            className="inline-flex min-h-tap items-center rounded-full border border-slate-200 bg-white px-5 text-[14px] font-bold text-plum transition hover:bg-canvas"
          >
            Plan another event
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="relative space-y-7 rounded-[28px] border border-[#E6E4DF] bg-white p-5 shadow-[0_8px_30px_rgba(33,23,38,.07)] sm:p-8"
    >
      {/* Step 1: Event Type */}
      <fieldset>
        <legend className="text-[13px] font-black uppercase tracking-[.12em] text-brand-deep">
          1. Select Event Type
        </legend>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {EVENT_TYPE_OPTIONS.map((option) => {
            const active = form.eventType === option.value;
            return (
              <label
                key={option.value}
                className={`flex cursor-pointer flex-col rounded-2xl border-2 p-3.5 transition ${
                  active
                    ? "border-brand bg-brand-wash text-plum shadow-xs"
                    : "border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300"
                }`}
              >
                <input
                  type="radio"
                  name="eventType"
                  value={option.value}
                  checked={active}
                  onChange={() => setForm((prev) => ({ ...prev, eventType: option.value }))}
                  className="sr-only"
                />
                <span className="text-[14px] font-black text-plum">{option.label}</span>
                <span className="mt-1 text-[12px] leading-4 text-slate-600">{option.hint}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {/* Step 2: Interactive Vehicle Mix Builder */}
      <div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[13px] font-black uppercase tracking-[.12em] text-brand-deep">
              2. Build Your Multi-Vehicle Mix
            </p>
            <p className="mt-1 text-[14px] text-slate-600">
              Combine sedans, SUVs, Commuter vans, and VIP Alphards. Our operations team confirms exact staging times and backup vehicles.
            </p>
          </div>
          <div
            aria-live="polite"
            className="flex flex-wrap items-center gap-3 rounded-2xl bg-navy px-4 py-2.5 text-[13px] font-bold text-white"
          >
            <span className="text-brand-soft">{totalVehicles} vehicles</span>
            <span className="text-white/30">|</span>
            <span className="inline-flex items-center gap-1">
              <Users size={14} className="text-brand-soft" aria-hidden="true" />
              Up to {totalSeats} guests
            </span>
            <span className="text-white/30">|</span>
            <span className="inline-flex items-center gap-1">
              <Luggage size={14} className="text-brand-soft" aria-hidden="true" />
              {totalBags} bags
            </span>
          </div>
        </div>

        <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
          {VEHICLE_MIX_CARDS.map((card) => {
            const count = vehicleMix[card.key];
            return (
              <div
                key={card.key}
                className={`flex flex-col justify-between rounded-2xl border-2 p-4 transition ${
                  count > 0
                    ? "border-brand/70 bg-brand-wash/35"
                    : "border-[#E6E4DF] bg-canvas/50"
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div className="grid h-[64px] w-[96px] shrink-0 place-items-center rounded-xl bg-white p-2 shadow-xs">
                    <Image
                      src={card.image}
                      alt={card.name}
                      width={160}
                      height={96}
                      unoptimized
                      className="max-h-[50px] w-full object-contain"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="inline-block rounded-full bg-white px-2.5 py-0.5 text-[10.5px] font-black uppercase tracking-wider text-brand-deep ring-1 ring-slate-200/80">
                      {card.tag}
                    </span>
                    <h3 className="mt-1 text-[16px] font-black text-plum">{card.name}</h3>
                    <p className="text-[12.5px] text-slate-600">{card.models}</p>
                    <p className="mt-1 text-[12px] font-semibold text-slate-500">
                      {card.seats} pax · {card.bags} large bags / vehicle
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-black/8 pt-3">
                  <span className="text-[13px] font-bold text-slate-600">
                    {count > 0 ? `${count * card.seats} guest seats` : "Not selected"}
                  </span>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => adjustVehicle(card.key, -1)}
                      disabled={count === 0}
                      aria-label={`Remove one ${card.name}`}
                      className="grid size-10 cursor-pointer place-items-center rounded-full border border-slate-300 bg-white text-plum transition hover:border-brand disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Minus size={16} aria-hidden="true" />
                    </button>
                    <span
                      data-vehicle-count={card.key}
                      className="w-7 text-center font-mono text-[17px] font-black text-plum"
                    >
                      {count}
                    </span>
                    <button
                      type="button"
                      onClick={() => adjustVehicle(card.key, 1)}
                      aria-label={`Add one ${card.name}`}
                      className="grid size-10 cursor-pointer place-items-center rounded-full bg-brand text-ink transition hover:bg-brand-hover"
                    >
                      <Plus size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {fieldErrors.vehicleMix && (
          <p role="alert" className="mt-2 text-[13.5px] font-semibold text-danger">
            {fieldErrors.vehicleMix}
          </p>
        )}
      </div>

      {/* Step 3: Event Dates, Venue & Coordinator Contact */}
      <div className="space-y-4 border-t border-slate-100 pt-6">
        <p className="text-[13px] font-black uppercase tracking-[.12em] text-brand-deep">
          3. Venue Schedule &amp; Manifest Notes
        </p>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 text-[14px] font-bold text-plum">
            Event or roadshow name
            <input
              required
              type="text"
              maxLength={160}
              value={form.eventName}
              onChange={updateField("eventName")}
              placeholder="e.g. ASEAN FinTech Summit QSNCC 2026"
              aria-invalid={Boolean(fieldErrors.eventName)}
              className={inputClass}
            />
            {fieldErrors.eventName && (
              <span role="alert" className="text-[13px] font-semibold text-danger">
                {fieldErrors.eventName}
              </span>
            )}
          </label>

          <div className="grid gap-1.5">
            <label htmlFor="event-venue-city" className="text-[14px] font-bold text-plum">
              Primary venue / Thai city
            </label>
            <input
              id="event-venue-city"
              required
              type="text"
              maxLength={120}
              value={form.venueCity}
              onChange={updateField("venueCity")}
              placeholder="e.g. QSNCC Bangkok, BITEC, IMPACT, or Phuket"
              aria-invalid={Boolean(fieldErrors.venueCity)}
              className={inputClass}
            />
            {fieldErrors.venueCity && (
              <span role="alert" className="text-[13px] font-semibold text-danger">
                {fieldErrors.venueCity}
              </span>
            )}
          </div>
        </div>

        {/* Quick venue chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 inline-flex items-center gap-1 text-[12px] font-bold text-slate-500">
            <MapPin size={13} className="text-brand-deep" aria-hidden="true" />
            Quick select:
          </span>
          {VENUE_PRESETS.map((preset) => {
            const active = form.venueCity === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, venueCity: preset }))}
                className={`cursor-pointer rounded-full border px-3 py-1 text-[12px] font-bold transition ${
                  active
                    ? "border-brand bg-brand-soft text-brand-deep"
                    : "border-slate-200 bg-white text-slate-600 hover:border-brand/60"
                }`}
              >
                {preset}
              </button>
            );
          })}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 text-[14px] font-bold text-plum">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays size={15} className="text-brand-deep" aria-hidden="true" />
              Start date
            </span>
            <input
              required
              type="date"
              value={form.startDate}
              onChange={updateField("startDate")}
              aria-invalid={Boolean(fieldErrors.startDate)}
              className={inputClass}
            />
            {fieldErrors.startDate && (
              <span role="alert" className="text-[13px] font-semibold text-danger">
                {fieldErrors.startDate}
              </span>
            )}
          </label>

          <label className="grid gap-1.5 text-[14px] font-bold text-plum">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays size={15} className="text-brand-deep" aria-hidden="true" />
              End date
            </span>
            <input
              required
              type="date"
              min={form.startDate}
              value={form.endDate}
              onChange={updateField("endDate")}
              aria-invalid={Boolean(fieldErrors.endDate)}
              className={inputClass}
            />
            {fieldErrors.endDate && (
              <span role="alert" className="text-[13px] font-semibold text-danger">
                {fieldErrors.endDate}
              </span>
            )}
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <label className="grid gap-1.5 text-[14px] font-bold text-plum">
            Coordinator full name
            <input
              required
              type="text"
              autoComplete="name"
              maxLength={100}
              value={form.contactName}
              onChange={updateField("contactName")}
              placeholder="e.g. Kanyawee P."
              aria-invalid={Boolean(fieldErrors.contactName)}
              className={inputClass}
            />
            {fieldErrors.contactName && (
              <span role="alert" className="text-[13px] font-semibold text-danger">
                {fieldErrors.contactName}
              </span>
            )}
          </label>

          <label className="grid gap-1.5 text-[14px] font-bold text-plum">
            Email address
            <input
              required
              type="email"
              autoComplete="email"
              maxLength={254}
              value={form.contactEmail}
              onChange={updateField("contactEmail")}
              placeholder="events@agency.co.th"
              aria-invalid={Boolean(fieldErrors.contactEmail)}
              className={inputClass}
            />
            {fieldErrors.contactEmail && (
              <span role="alert" className="text-[13px] font-semibold text-danger">
                {fieldErrors.contactEmail}
              </span>
            )}
          </label>

          <label className="grid gap-1.5 text-[14px] font-bold text-plum">
            Phone / WhatsApp
            <input
              required
              type="tel"
              autoComplete="tel"
              maxLength={30}
              value={form.contactPhone}
              onChange={updateField("contactPhone")}
              placeholder="+66 81 234 5678"
              aria-invalid={Boolean(fieldErrors.contactPhone)}
              className={inputClass}
            />
            {fieldErrors.contactPhone && (
              <span role="alert" className="text-[13px] font-semibold text-danger">
                {fieldErrors.contactPhone}
              </span>
            )}
          </label>
        </div>

        <label className="grid gap-1.5 text-[14px] font-bold text-plum">
          Flight manifest, hotel loops &amp; staging notes (optional)
          <textarea
            rows={4}
            maxLength={2000}
            value={form.manifestNotes}
            onChange={updateField("manifestNotes")}
            placeholder="Share hotel pickup list, BKK/DMK arrival waves, branded Meet & Greet placard text, EV/Hybrid priority, or on-site dispatcher needs."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[15px] font-normal text-plum outline-none transition focus:border-brand-deep focus:bg-white focus:ring-2 focus:ring-brand/25"
          />
        </label>
      </div>

      {/* Honeypot hidden from real users */}
      <input
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        name="hp"
        value={form.hp}
        onChange={updateField("hp")}
        className="pointer-events-none absolute -left-[9999px] h-0 w-0 opacity-0"
      />

      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[14px] font-semibold text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[13px] leading-5 text-slate-500">
          Dedicated Thailand event dispatch lead assigned for every booking of 3+ vehicles.
        </p>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex min-h-[52px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full bg-brand px-8 text-[15.5px] font-black text-ink shadow-[0_6px_20px_rgba(255,138,5,0.28)] transition hover:bg-brand-hover disabled:opacity-60"
        >
          {busy && <FadeArc className="size-[18px] text-current" aria-hidden="true" />}
          {busy ? "Sending fleet brief…" : `Request ${totalVehicles || 1}-Vehicle Fleet Quote`}
        </button>
      </div>
    </form>
  );
}
