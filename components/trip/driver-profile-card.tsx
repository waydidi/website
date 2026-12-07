"use client";

import {
  CalendarPlus,
  CarFront,
  Check,
  Copy,
  Globe,
  MessageCircle,
  Phone,
  Printer,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react";
import { useState } from "react";
import { WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import type { ExpressSlaEvaluation } from "@/lib/express-dispatch";
import type { DriverProfileSummary } from "@/lib/trip-calendar-pass";

function initialsFor(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "WD";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function DriverProfileCard({
  driver,
  bookedVehicle,
  expressSla,
}: {
  driver: DriverProfileSummary | null;
  bookedVehicle?: string | null;
  expressSla?: ExpressSlaEvaluation | null;
}) {
  if (!driver) {
    return (
      <section
        aria-labelledby="driver-profile-heading"
        className="rounded-[26px] border border-stone-200/80 bg-white p-5 shadow-sm"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.14em] text-brand-deep">
              Chauffeur Assignment
            </p>
            <h2 id="driver-profile-heading" className="mt-1 text-lg font-black text-ink">
              Assigning your safety-vetted driver
            </h2>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800">
            <ShieldCheck size={14} aria-hidden="true" />
            Vetted Fleet
          </span>
        </div>
        <p className="mt-2.5 text-sm leading-6 text-slate-600">
          Your chauffeur&apos;s name, spoken languages, vehicle model, and license plate appear here automatically
          before pickup.
          {bookedVehicle ? ` Reserved class: ${bookedVehicle}.` : ""}
        </p>
        {expressSla?.eligible && expressSla.tier === "express_2h" && (
          <div className="mt-3.5 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 px-3.5 py-3 text-xs font-semibold text-amber-950">
            <Sparkles size={16} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
            <span>{expressSla.guaranteeCopy}</span>
          </div>
        )}
      </section>
    );
  }

  const initials = initialsFor(driver.name);
  const tripsLabel =
    driver.completedTrips > 0 ? `${driver.completedTrips.toLocaleString("en-US")} trips` : "Verified chauffeur";

  return (
    <section
      aria-labelledby="driver-profile-heading"
      className="rounded-[26px] border border-stone-200/80 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-black uppercase tracking-[0.14em] text-brand-deep">
          Your Assigned Chauffeur
        </p>
        {driver.safetyVetted && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200/80">
            <ShieldCheck size={14} aria-hidden="true" />
            Waydidi Safety-Vetted
          </span>
        )}
      </div>

      <div className="mt-4 flex items-center gap-4">
        <div className="relative shrink-0">
          <div
            className="grid size-16 place-items-center rounded-full bg-gradient-to-br from-[#1F1726] via-[#2F2438] to-[#8C4700] text-lg font-black tracking-wide text-amber-100 ring-4 ring-brand-soft"
            aria-hidden="true"
          >
            {initials}
          </div>
          {driver.safetyVetted && (
            <span
              className="absolute -bottom-0.5 -right-0.5 grid size-6 place-items-center rounded-full bg-emerald-600 text-white ring-2 ring-white"
              title="ID, license, and vehicle verified by Waydidi"
            >
              <Check size={13} strokeWidth={3} aria-hidden="true" />
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <h2 id="driver-profile-heading" translate="no" className="truncate text-xl font-black text-ink">
            {driver.name}
          </h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-extrabold text-amber-900 ring-1 ring-amber-200/80">
              <Star size={12} className="fill-amber-500 text-amber-500" aria-hidden="true" />
              {driver.rating.toFixed(1)} · {tripsLabel}
            </span>
          </div>
        </div>
      </div>

      {driver.spokenLanguages.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500">
            <Globe size={13} aria-hidden="true" />
            Speaks:
          </span>
          {driver.spokenLanguages.map((language) => (
            <span
              key={language}
              className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-semibold text-slate-700"
            >
              {language}
            </span>
          ))}
        </div>
      )}

      <div className="mt-4 rounded-2xl border border-stone-200/80 bg-[#FAF9F6] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-deep">
              <CarFront size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Verified Vehicle</p>
              <p translate="no" className="mt-0.5 font-extrabold text-ink">
                {driver.vehicle}
              </p>
              {(driver.vehicleType || driver.vehicleColor) && (
                <p className="text-xs font-medium text-slate-600">
                  {[driver.vehicleType, driver.vehicleColor].filter(Boolean).join(" · ")}
                </p>
              )}
            </div>
          </div>

          {driver.carPlate && (
            <div className="shrink-0 rounded-xl border-2 border-slate-900 bg-white px-3 py-1.5 text-center shadow-2xs">
              <p className="text-[9px] font-black uppercase tracking-[0.18em] text-slate-500">Thailand Plate</p>
              <p translate="no" className="font-mono text-sm font-black tracking-wide text-slate-950">
                {driver.carPlate}
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <a
          href={`tel:${driver.phone.replace(/\s+/g, "")}`}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-brand px-4 py-2.5 text-sm font-extrabold text-ink transition hover:bg-brand-hover"
        >
          <Phone size={16} aria-hidden="true" />
          Call Chauffeur
        </a>
        <a
          href={WHATSAPP_URL}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-stone-300 bg-white px-4 py-2.5 text-sm font-bold text-ink transition hover:bg-stone-50"
          title={`24/7 Waydidi Ops WhatsApp ${WHATSAPP}`}
        >
          <MessageCircle size={16} className="text-emerald-700" aria-hidden="true" />
          24/7 WhatsApp Ops
        </a>
      </div>
    </section>
  );
}

/** Interactive print/save, calendar, and reference-copy bar for the offline Mobile Trip Pass. */
export function TripPassActions({
  reference,
  calendarHref,
  dark = true,
}: {
  reference: string;
  calendarHref: string;
  dark?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function copyRef() {
    try {
      await navigator.clipboard.writeText(reference);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="no-print flex flex-wrap items-center gap-2">
      <a
        href={calendarHref}
        download={`waydidi-trip-${reference}.ics`}
        className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#FF8A05] px-4 py-2.5 text-sm font-extrabold text-[#1E1308] shadow-sm transition hover:bg-[#F28200] sm:flex-none"
      >
        <CalendarPlus size={15} aria-hidden="true" />
        Add to Calendar (.ics)
      </a>
      <button
        type="button"
        onClick={() => window.print()}
        className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2.5 text-sm font-bold transition sm:flex-none ${
          dark
            ? "border border-amber-300/30 bg-white/10 text-amber-100 hover:bg-white/15"
            : "border border-stone-300 bg-white text-ink hover:bg-stone-50"
        }`}
      >
        <Printer size={15} aria-hidden="true" />
        Print / Save PDF
      </button>
      <button
        type="button"
        onClick={() => void copyRef()}
        className={`inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2.5 text-xs font-bold transition ${
          dark
            ? "border border-white/15 bg-white/5 text-stone-200 hover:bg-white/10"
            : "border border-stone-300 bg-white text-slate-700 hover:bg-stone-50"
        }`}
      >
        {copied ? <Check size={14} className="text-emerald-400" aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        {copied ? "Ref Copied" : `Copy ${reference}`}
      </button>
    </div>
  );
}
