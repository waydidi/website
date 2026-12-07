"use client";

import { ArrowUpRight, CalendarDays, CarFront, Clock3, Luggage, MapPin, ShieldCheck, Users } from "lucide-react";
import { useEffect, useState } from "react";
import {
  WIDGET_HUBS,
  WIDGET_VEHICLES,
  buildBookingHandoffUrl,
  normalizeWidgetTheme,
  priceForVehicle,
  resolveOriginHub,
  routesForOrigin,
  sanitizePartnerSlug,
  sanitizeWidgetText,
  type WidgetTheme,
  type WidgetVehicleTier,
} from "@/components/ecosystem/widget-config";

type EmbedQuoteWidgetProps = {
  partner?: string;
  origin?: string;
  theme?: WidgetTheme | string;
  standalone?: boolean;
  defaultDate?: string;
  siteUrl?: string;
};

export function EmbedQuoteWidget({
  partner,
  origin,
  theme = "light",
  standalone = false,
  defaultDate = "",
  siteUrl = "https://waydidi.com",
}: EmbedQuoteWidgetProps) {
  const safeTheme = normalizeWidgetTheme(theme);
  const safePartner = sanitizePartnerSlug(partner);
  const cleanOrigin = sanitizeWidgetText(origin, 120);
  const initialHub = resolveOriginHub(cleanOrigin || "bkk");

  const [selectedOriginId, setSelectedOriginId] = useState<string>(initialHub.id);
  const [originLabel, setOriginLabel] = useState<string>(cleanOrigin || initialHub.label);
  const routes = routesForOrigin(selectedOriginId);
  const [destination, setDestination] = useState<string>(routes[0]?.destinationLabel ?? "Central Bangkok Hotel");
  const [pickupDate, setPickupDate] = useState<string>(defaultDate);
  const [passengers, setPassengers] = useState<number>(2);
  const [vehicleId, setVehicleId] = useState<WidgetVehicleTier["id"]>("economy_sedan");

  // Keep live builder preview synchronized when parent props change.
  const propHub = resolveOriginHub(cleanOrigin || "bkk");
  const effectiveOriginId = standalone ? selectedOriginId : propHub.id;
  const effectiveRoutes = routesForOrigin(effectiveOriginId);
  const effectiveOriginLabel = standalone ? originLabel : cleanOrigin || propHub.label;

  const matchedRoute =
    effectiveRoutes.find((r) => r.destinationLabel === destination) ?? effectiveRoutes[0];

  const effectiveVehicleId: WidgetVehicleTier["id"] =
    passengers > 4 ? "premium_minivan" : passengers > 2 && vehicleId === "economy_sedan" ? "comfort_suv" : vehicleId;

  const estimatedThb = matchedRoute ? priceForVehicle(matchedRoute, effectiveVehicleId) : 1250;

  // Hide site-level header cleanly while mounted as standalone /embed/quote iframe page.
  useEffect(() => {
    if (!standalone) return;
    const header = document.querySelector<HTMLElement>(".public-path-header");
    if (!header) return;
    const previousDisplay = header.style.display;
    const previousAriaHidden = header.getAttribute("aria-hidden");
    header.style.display = "none";
    header.setAttribute("aria-hidden", "true");
    return () => {
      header.style.display = previousDisplay;
      if (previousAriaHidden === null) header.removeAttribute("aria-hidden");
      else header.setAttribute("aria-hidden", previousAriaHidden);
    };
  }, [standalone]);

  const handoffUrl = buildBookingHandoffUrl({
    partner: safePartner,
    origin: effectiveOriginLabel,
    destination: matchedRoute?.destinationLabel ?? destination,
    pickupDate,
    passengers,
    vehicleId: effectiveVehicleId,
    baseUrl: siteUrl,
  });

  const isDark = safeTheme === "dark";

  const surfaceCls = isDark
    ? "bg-[#15161C] text-[#F5F6F8] border-[#2A2D38]"
    : "bg-white text-[#15161C] border-[#E5E7EB]";
  const fieldCls = isDark
    ? "border-[#2F3340] bg-[#1E2029] text-[#F5F6F8] placeholder:text-[#8E96A5] focus:border-brand"
    : "border-[#DCE1EA] bg-[#F8FAFC] text-[#15161C] placeholder:text-[#6B7280] focus:border-brand-deep focus:bg-white";
  const mutedTextCls = isDark ? "text-[#A7AEBC]" : "text-[#5B616E]";
  const subCardCls = isDark ? "border-[#2A2D38] bg-[#1C1E26]" : "border-[#E5E9F0] bg-[#F5F6F8]";

  const handleOriginChange = (nextId: string) => {
    setSelectedOriginId(nextId);
    const nextHub = WIDGET_HUBS.find((h) => h.id === nextId);
    if (nextHub) {
      setOriginLabel(nextHub.label);
      const nextRoutes = routesForOrigin(nextHub.id);
      if (nextRoutes[0]) setDestination(nextRoutes[0].destinationLabel);
    }
  };

  const cardContent = (
    <section
      aria-label="Private transfer instant quote"
      data-widget-theme={safeTheme}
      data-widget-partner={safePartner || "direct"}
      className={`mx-auto w-full max-w-[520px] rounded-[20px] border p-4 shadow-[0_12px_32px_rgba(15,23,42,0.12)] sm:p-5 ${surfaceCls}`}
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className={`text-[11px] font-bold uppercase tracking-[0.08em] ${isDark ? "text-brand" : "text-brand-deep"}`}>
            Private Thailand Transfer
          </p>
          <h1 className="mt-0.5 text-[18px] font-bold leading-tight tracking-[-.02em]">
            Instant Airport &amp; Resort Quote
          </h1>
        </div>
        {safePartner ? (
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
              isDark ? "bg-brand/20 text-[#FFB55A]" : "bg-brand-soft text-brand-deep"
            }`}
          >
            Partner · {safePartner}
          </span>
        ) : (
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
              isDark ? "bg-white/10 text-white/80" : "bg-[#F3F4F6] text-[#4B5563]"
            }`}
          >
            Fixed fare
          </span>
        )}
      </div>

      {/* Route Selectors */}
      <div className="mt-4 grid gap-3">
        <label className="grid gap-1 text-[12px] font-semibold">
          <span className={`inline-flex items-center gap-1.5 ${mutedTextCls}`}>
            <MapPin size={13} className="text-brand" aria-hidden="true" />
            Pickup airport or hub
          </span>
          {standalone ? (
            <select
              value={selectedOriginId}
              onChange={(e) => handleOriginChange(e.target.value)}
              className={`min-h-[42px] w-full rounded-xl border px-3 text-[14px] font-medium outline-none transition ${fieldCls}`}
            >
              {WIDGET_HUBS.map((hub) => (
                <option key={hub.id} value={hub.id}>
                  {hub.label}
                </option>
              ))}
            </select>
          ) : (
            <div className={`flex min-h-[42px] items-center rounded-xl border px-3 text-[14px] font-medium ${fieldCls}`}>
              <span className="truncate">{effectiveOriginLabel}</span>
            </div>
          )}
        </label>

        <label className="grid gap-1 text-[12px] font-semibold">
          <span className={`inline-flex items-center gap-1.5 ${mutedTextCls}`}>
            <CarFront size={13} className="text-brand" aria-hidden="true" />
            Drop-off destination
          </span>
          <select
            value={matchedRoute?.destinationLabel ?? destination}
            onChange={(e) => setDestination(e.target.value)}
            className={`min-h-[42px] w-full rounded-xl border px-3 text-[14px] font-medium outline-none transition ${fieldCls}`}
          >
            {effectiveRoutes.map((route) => (
              <option key={route.destinationLabel} value={route.destinationLabel}>
                {route.destinationLabel} (~{route.durationMinutes} min)
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1 text-[12px] font-semibold">
            <span className={`inline-flex items-center gap-1.5 ${mutedTextCls}`}>
              <CalendarDays size={13} className="text-brand" aria-hidden="true" />
              Pickup date
            </span>
            <input
              type="date"
              value={pickupDate}
              onChange={(e) => setPickupDate(e.target.value)}
              className={`min-h-[42px] w-full rounded-xl border px-3 text-[14px] font-medium outline-none transition ${fieldCls}`}
            />
          </label>

          <label className="grid gap-1 text-[12px] font-semibold">
            <span className={`inline-flex items-center gap-1.5 ${mutedTextCls}`}>
              <Users size={13} className="text-brand" aria-hidden="true" />
              Passengers
            </span>
            <select
              value={passengers}
              onChange={(e) => setPassengers(Number(e.target.value))}
              className={`min-h-[42px] w-full rounded-xl border px-3 text-[14px] font-medium outline-none transition ${fieldCls}`}
            >
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? "guest" : "guests"}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Vehicle Tier Selector */}
      <div className="mt-3.5 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Vehicle class">
        {WIDGET_VEHICLES.map((v) => {
          const disabled = passengers > v.seats;
          const active = effectiveVehicleId === v.id;
          const fare = matchedRoute ? priceForVehicle(matchedRoute, v.id) : 1250;
          return (
            <button
              key={v.id}
              type="button"
              disabled={disabled}
              onClick={() => setVehicleId(v.id)}
              className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition ${
                active
                  ? "border-brand bg-brand/15 ring-1 ring-brand"
                  : isDark
                    ? "border-[#2A2D38] bg-[#1C1E26] hover:border-[#3E4354]"
                    : "border-[#E5E9F0] bg-[#F8FAFC] hover:border-[#CBD5E1]"
              } ${disabled ? "cursor-not-allowed opacity-40" : "cursor-pointer"}`}
            >
              <span className="text-[12px] font-bold leading-tight">{v.label}</span>
              <span className={`mt-0.5 inline-flex items-center gap-1.5 text-[10.5px] ${mutedTextCls}`}>
                <Users size={10} aria-hidden="true" />
                {v.seats}
                <Luggage size={10} aria-hidden="true" />
                {v.bags}
              </span>
              <span className={`mt-1.5 text-[13.5px] font-extrabold ${isDark ? "text-[#FFB55A]" : "text-brand-deep"}`}>
                ฿{fare.toLocaleString("en-US")}
              </span>
            </button>
          );
        })}
      </div>

      {/* Indicative Price Strip + Book CTA */}
      <div className={`mt-3.5 flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${subCardCls}`}>
        <div>
          <p className={`text-[11px] font-semibold ${mutedTextCls}`}>Estimated fixed fare</p>
          <p className="text-[22px] font-extrabold leading-tight tracking-[-.02em]">
            ฿{estimatedThb.toLocaleString("en-US")}
            <span className={`ml-1 text-[11.5px] font-medium ${mutedTextCls}`}>THB</span>
          </p>
        </div>
        <div className={`text-right text-[11px] leading-4 ${mutedTextCls}`}>
          <p className="inline-flex items-center gap-1 font-semibold">
            <Clock3 size={11} className="text-brand" aria-hidden="true" />
            ~{matchedRoute?.durationMinutes ?? 45} min drive
          </p>
          <p>60 min free airport wait</p>
        </div>
      </div>

      <a
        href={handoffUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3.5 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-[14.5px] font-bold text-ink shadow-[0_6px_18px_rgba(255,138,5,0.28)] transition hover:bg-brand-hover"
      >
        Book private transfer on Waydidi
        <ArrowUpRight size={17} aria-hidden="true" />
      </a>

      {/* Clean White-Label Trust Footer */}
      <div className={`mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] ${mutedTextCls}`}>
        <span className="inline-flex items-center gap-1">
          <ShieldCheck size={13} className="text-emerald-600" aria-hidden="true" />
          Flight tracking &amp; Meet &amp; Greet included
        </span>
        <span className="font-semibold">Powered by Waydidi</span>
      </div>
    </section>
  );

  if (!standalone) {
    return cardContent;
  }

  return (
    <main
      className={`fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto p-3 sm:p-5 ${
        isDark ? "bg-[#0E0F14]" : "bg-[#F4F6FA]"
      }`}
    >
      {cardContent}
    </main>
  );
}
