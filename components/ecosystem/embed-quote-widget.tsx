"use client";

import { ArrowUpRight, CalendarDays, CarFront, Clock3, Luggage, MapPin, ShieldCheck, Users } from "lucide-react";
import { useEffect, useState } from "react";
import {
  WIDGET_HUBS,
  WIDGET_VEHICLES,
  buildBookingHandoffUrl,
  normalizeWidgetLang,
  normalizeWidgetTheme,
  priceForVehicle,
  resolveOriginHub,
  routesForOrigin,
  sanitizePartnerSlug,
  sanitizeWidgetText,
  type WidgetLang,
  type WidgetRouteEstimate,
  type WidgetTheme,
  type WidgetVehicleTier,
} from "@/components/ecosystem/widget-config";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

type LiveQuoteRoute = WidgetRouteEstimate & { source?: "live" | "estimate" };

type LiveQuotePricesResponse = {
  ok?: boolean;
  originId?: string;
  currency?: string;
  liveCount?: number;
  routes?: LiveQuoteRoute[];
};

type WidgetCopy = {
  eyebrow: string;
  heading: string;
  partnerPrefix: string;
  fixedFareBadge: string;
  pickupLabel: string;
  dropoffLabel: string;
  dateLabel: string;
  passengersLabel: string;
  guestSingular: string;
  guestPlural: string;
  vehicleNames: Record<WidgetVehicleTier["id"], string>;
  liveFixedFare: string;
  estimatedFare: string;
  minDrive: (mins: number) => string;
  freeWait: string;
  cta: string;
  trustLine: string;
  poweredBy: string;
};

const COPY: Record<WidgetLang, WidgetCopy> = {
  en: {
    eyebrow: "Private Thailand Transfer",
    heading: "Instant Airport & Resort Quote",
    partnerPrefix: "Partner",
    fixedFareBadge: "Fixed fare",
    pickupLabel: "Pickup airport or hub",
    dropoffLabel: "Drop-off destination",
    dateLabel: "Pickup date",
    passengersLabel: "Passengers",
    guestSingular: "guest",
    guestPlural: "guests",
    vehicleNames: {
      economy_sedan: "Private Sedan",
      comfort_suv: "Family SUV",
      premium_minivan: "VIP Minivan",
    },
    liveFixedFare: "Live fixed fare",
    estimatedFare: "Estimated fare",
    minDrive: (m) => `~${m} min drive`,
    freeWait: `${AIRPORT_FREE_WAIT_MINUTES} min free airport wait`,
    cta: "Book private transfer on Waydidi",
    trustLine: "Flight tracking & Meet & Greet included",
    poweredBy: "Powered by Waydidi",
  },
  th: {
    eyebrow: "รถรับส่งส่วนตัวในไทย",
    heading: "เช็กราคาค่ารถสนามบินและรีสอร์ตทันที",
    partnerPrefix: "พาร์ตเนอร์",
    fixedFareBadge: "ราคาเหมาจ่าย",
    pickupLabel: "สนามบินหรือจุดรับ",
    dropoffLabel: "ปลายทางที่ต้องการไป",
    dateLabel: "วันที่เดินทาง",
    passengersLabel: "จำนวนผู้โดยสาร",
    guestSingular: "ท่าน",
    guestPlural: "ท่าน",
    vehicleNames: {
      economy_sedan: "รถเก๋งส่วนตัว",
      comfort_suv: "รถ SUV ครอบครัว",
      premium_minivan: "รถตู้ VIP",
    },
    liveFixedFare: "ราคาคงที่ล่าสุด",
    estimatedFare: "ราคาประมาณการ",
    minDrive: (m) => `เดินทาง ~${m} นาที`,
    freeWait: `รอรับที่สนามบินฟรี ${AIRPORT_FREE_WAIT_MINUTES} นาที`,
    cta: "จองรถส่วนตัวกับ Waydidi",
    trustLine: "ติดตามไฟลต์บินและป้ายต้อนรับฟรี",
    poweredBy: "ให้บริการโดย Waydidi",
  },
  zh: {
    eyebrow: "泰国私人专车接送",
    heading: "机场与度假村专车即时报价",
    partnerPrefix: "合作伙伴",
    fixedFareBadge: "一口价",
    pickupLabel: "接机机场或出发地",
    dropoffLabel: "送达目的地",
    dateLabel: "接送日期",
    passengersLabel: "乘客人数",
    guestSingular: "位乘客",
    guestPlural: "位乘客",
    vehicleNames: {
      economy_sedan: "私家轿车",
      comfort_suv: "家庭 SUV",
      premium_minivan: "VIP 商务车",
    },
    liveFixedFare: "实时一口价",
    estimatedFare: "参考报价",
    minDrive: (m) => `约 ${m} 分钟车程`,
    freeWait: `机场免费等待 ${AIRPORT_FREE_WAIT_MINUTES} 分钟`,
    cta: "前往 Waydidi 预订专车",
    trustLine: "含航班实时追踪与举牌接机",
    poweredBy: "由 Waydidi 提供支持",
  },
};

type EmbedQuoteWidgetProps = {
  partner?: string;
  origin?: string;
  theme?: WidgetTheme | string;
  lang?: WidgetLang | string;
  standalone?: boolean;
  defaultDate?: string;
  siteUrl?: string;
};

export function EmbedQuoteWidget({
  partner,
  origin,
  theme = "light",
  lang = "en",
  standalone = false,
  defaultDate = "",
  siteUrl = "https://waydidi.com",
}: EmbedQuoteWidgetProps) {
  const safeTheme = normalizeWidgetTheme(theme);
  const safeLang = normalizeWidgetLang(lang);
  const copy = COPY[safeLang];
  const safePartner = sanitizePartnerSlug(partner);
  const cleanOrigin = sanitizeWidgetText(origin, 120);
  const initialHub = resolveOriginHub(cleanOrigin || "bkk");

  const [selectedOriginId, setSelectedOriginId] = useState<string>(initialHub.id);
  const [originLabel, setOriginLabel] = useState<string>(cleanOrigin || initialHub.label);
  const initialRoutes = routesForOrigin(selectedOriginId);
  const [destination, setDestination] = useState<string>(
    initialRoutes[0]?.destinationLabel ?? "Central Bangkok Hotel",
  );
  const [pickupDate, setPickupDate] = useState<string>(defaultDate);
  const [passengers, setPassengers] = useState<number>(2);
  const [vehicleId, setVehicleId] = useState<WidgetVehicleTier["id"]>("economy_sedan");
  const [liveByOrigin, setLiveByOrigin] = useState<Record<string, LiveQuoteRoute[]>>({});

  // Keep live builder preview synchronized when parent props change.
  const propHub = resolveOriginHub(cleanOrigin || "bkk");
  const effectiveOriginId = standalone ? selectedOriginId : propHub.id;
  const staticRoutes: LiveQuoteRoute[] = routesForOrigin(effectiveOriginId).map((r) => ({
    ...r,
    source: "estimate" as const,
  }));

  // Fetch live D1 fares whenever effectiveOriginId changes (abort-safe, zero layout shift fallback).
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/embed/quote-prices?origin=${encodeURIComponent(effectiveOriginId)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((res) => (res.ok ? (res.json() as Promise<LiveQuotePricesResponse>) : null))
      .then((data) => {
        if (controller.signal.aborted || !data?.ok || !Array.isArray(data.routes) || data.routes.length === 0) {
          return;
        }
        const key = data.originId || effectiveOriginId;
        setLiveByOrigin((prev) => ({
          ...prev,
          [key]: data.routes!,
        }));
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, [effectiveOriginId]);

  const liveRoutes = liveByOrigin[effectiveOriginId];
  const effectiveRoutes: LiveQuoteRoute[] =
    liveRoutes && liveRoutes.length > 0
      ? staticRoutes.map((base) => {
          const hit = liveRoutes.find((lr) => lr.destinationLabel === base.destinationLabel);
          return hit ? { ...base, ...hit } : base;
        })
      : staticRoutes;

  const effectiveOriginLabel = standalone ? originLabel : cleanOrigin || propHub.label;

  const matchedRoute =
    effectiveRoutes.find((r) => r.destinationLabel === destination) ?? effectiveRoutes[0];
  const isLiveFare = matchedRoute?.source === "live";

  const effectiveVehicleId: WidgetVehicleTier["id"] =
    passengers > 4
      ? "premium_minivan"
      : passengers > 2 && vehicleId === "economy_sedan"
        ? "comfort_suv"
        : vehicleId;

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
      aria-label={copy.heading}
      data-widget-theme={safeTheme}
      data-widget-lang={safeLang}
      data-widget-partner={safePartner || "direct"}
      data-widget-fare-source={isLiveFare ? "live" : "estimate"}
      className={`mx-auto w-full max-w-[520px] rounded-[20px] border p-4 shadow-[0_12px_32px_rgba(15,23,42,0.12)] sm:p-5 ${surfaceCls}`}
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className={`text-[11px] font-bold uppercase tracking-[0.08em] ${isDark ? "text-brand" : "text-brand-deep"}`}>
            {copy.eyebrow}
          </p>
          {standalone ? (
            <h1 className="mt-0.5 text-[18px] font-bold leading-tight tracking-[-.02em]">
              {copy.heading}
            </h1>
          ) : (
            <p className="mt-0.5 text-[18px] font-bold leading-tight tracking-[-.02em]">
              {copy.heading}
            </p>
          )}
        </div>
        {safePartner ? (
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
              isDark ? "bg-brand/20 text-[#FFB55A]" : "bg-brand-soft text-brand-deep"
            }`}
          >
            {copy.partnerPrefix} · {safePartner}
          </span>
        ) : (
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
              isDark ? "bg-white/10 text-white/80" : "bg-[#F3F4F6] text-[#4B5563]"
            }`}
          >
            {copy.fixedFareBadge}
          </span>
        )}
      </div>

      {/* Route Selectors */}
      <div className="mt-4 grid gap-3">
        <label className="grid gap-1 text-[12px] font-semibold">
          <span className={`inline-flex items-center gap-1.5 ${mutedTextCls}`}>
            <MapPin size={13} className="text-brand" aria-hidden="true" />
            {copy.pickupLabel}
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
            {copy.dropoffLabel}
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
              {copy.dateLabel}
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
              {copy.passengersLabel}
            </span>
            <select
              value={passengers}
              onChange={(e) => setPassengers(Number(e.target.value))}
              className={`min-h-[42px] w-full rounded-xl border px-3 text-[14px] font-medium outline-none transition ${fieldCls}`}
            >
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? copy.guestSingular : copy.guestPlural}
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
              <span className="text-[12px] font-bold leading-tight">{copy.vehicleNames[v.id]}</span>
              <span className={`mt-0.5 inline-flex items-center gap-1.5 text-[10.5px] ${mutedTextCls}`}>
                <Users size={10} aria-hidden="true" />
                {v.seats}
                <Luggage size={10} aria-hidden="true" />
                {v.bags}
              </span>
              <span
                className={`mt-1.5 text-[13.5px] font-extrabold tabular-nums ${
                  isDark ? "text-[#FFB55A]" : "text-brand-deep"
                }`}
              >
                ฿{fare.toLocaleString("en-US")}
              </span>
            </button>
          );
        })}
      </div>

      {/* Indicative / Live Price Strip + Book CTA */}
      <div className={`mt-3.5 flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${subCardCls}`}>
        <div>
          {isLiveFare ? (
            <span
              data-widget-live-badge="true"
              className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                isDark
                  ? "border border-emerald-400/35 bg-emerald-500/20 text-emerald-200"
                  : "border border-emerald-200 bg-emerald-50 text-emerald-700"
              }`}
            >
              <span className="inline-block size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              {copy.liveFixedFare}
            </span>
          ) : (
            <p className={`text-[11px] font-semibold ${mutedTextCls}`}>{copy.estimatedFare}</p>
          )}
          <p className="mt-0.5 text-[22px] font-extrabold leading-tight tracking-[-.02em] tabular-nums">
            ฿{estimatedThb.toLocaleString("en-US")}
            <span className={`ml-1 text-[11.5px] font-medium ${mutedTextCls}`}>THB</span>
          </p>
        </div>
        <div className={`text-right text-[11px] leading-4 ${mutedTextCls}`}>
          <p className="inline-flex items-center gap-1 font-semibold">
            <Clock3 size={11} className="text-brand" aria-hidden="true" />
            {copy.minDrive(matchedRoute?.durationMinutes ?? 45)}
          </p>
          <p>{copy.freeWait}</p>
        </div>
      </div>

      <a
        href={handoffUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3.5 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-[14.5px] font-bold text-ink shadow-[0_6px_18px_rgba(255,138,5,0.28)] transition hover:bg-brand-hover"
      >
        {copy.cta}
        <ArrowUpRight size={17} aria-hidden="true" />
      </a>

      {/* Clean White-Label Trust Footer */}
      <div className={`mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] ${mutedTextCls}`}>
        <span className="inline-flex items-center gap-1">
          <ShieldCheck size={13} className="text-emerald-600" aria-hidden="true" />
          {copy.trustLine}
        </span>
        <span className="font-semibold">{copy.poweredBy}</span>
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
