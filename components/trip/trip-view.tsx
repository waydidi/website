"use client";

import {
  Bell,
  BellRing,
  CalendarPlus,
  Check,
  CircleAlert,
  Clock,
  ExternalLink,
  MapPin,
  Navigation,
  Plane,
  RefreshCw,
  Route,
  Signpost,
  Ticket,
  WifiOff,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import { RouteStopsDetails } from "@/components/route-stops-details";
import { useI18n } from "@/components/i18n-provider";
import { WaydidiLogo } from "@/components/waydidi-logo";
import { formatDate, intlLocale, type MessageKey } from "@/lib/i18n";
import { SITE_LANGS, type SiteLang } from "@/lib/site-languages";
import { LocalePicker } from "@/components/locale-picker";
import { ShareTripButton } from "@/components/trip/share-sheet";
import { DriverProfileCard } from "@/components/trip/driver-profile-card";
import { TranslatedTripChat } from "@/components/trip/translated-trip-chat";
import type { ExpressSlaEvaluation } from "@/lib/express-dispatch";
import type { FlightTrackingSnapshot } from "@/lib/modules/flight-tracking/aerodatabox";
import type { ArrivalQuickChip, TripChatMessage } from "@/lib/modules/trip-chat";
import { tripApiQuery } from "@/lib/trip-api-query";
import {
  DEMO_TRIP_REFERENCE,
  formatBangkokTime,
  getDemoChatMessages,
  getDemoTripPassData,
  type DriverProfileSummary,
} from "@/lib/trip-calendar-pass";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Google Maps JS has no bundled types here
  interface Window { google?: any }
}

type Stage = "confirmed" | "assigned" | "on_the_way" | "waiting" | "on_trip" | "arrived" | "no_show" | "cancelled";
type Point = { latitude: number; longitude: number };
type Trip = {
  routeStopsJson?: string | null;
  reference: string;
  access: "owner" | "shared";
  stage: Stage;
  leg: "outbound" | "return";
  legs: Array<{leg: "outbound" | "return";status: string;pickupDate:string;pickupTime:string}>;
  serviceType: string;
  bookedHours: number | null;
  pickup: string;
  dropoff: string;
  pickupDate: string;
  pickupTime: string;
  flightNumber: string | null;
  pickupPoint: Point | null;
  dropoffPoint: Point | null;
  meetingPoint: string | null;
  pickupSign: string | null;
  timeline: Array<{ stage: Stage; at: string | null }>;
  location: (Point & { accuracyMetres: number; at: string }) | null;
  eta: { minutes: number; target: "pickup" | "dropoff" } | null;
  standbyPhoto: boolean;
  canShare: boolean;
  freshness: {at:string;ageSeconds:number;stale:boolean}|null;
  driver: {name:string;phone:string}|null;
  updatedAt: string;
};

type TripEnhancements = {
  canChat: boolean;
  messages: TripChatMessage[];
  quickChips: readonly ArrivalQuickChip[];
  flight: FlightTrackingSnapshot | null;
  driverProfile: DriverProfileSummary | null;
  expressSla: ExpressSlaEvaluation | null;
  pushSubscribed: boolean;
};

const POLL_MS = 20_000;
const AUTH_PARAMS = ["token", "key", "share", "ride", "leg"] as const;

function authQuery() {
  const current = new URLSearchParams(window.location.search);
  const query = new URLSearchParams();
  for (const name of AUTH_PARAMS) {
    const value = current.get(name);
    if (value) query.set(name, value);
  }
  return query.toString();
}

function isDemoPreview(reference: string): boolean {
  if (typeof window === "undefined") return false;
  return (
    reference.toUpperCase() === DEMO_TRIP_REFERENCE &&
    new URLSearchParams(window.location.search).get("demo") === "1"
  );
}

function buildDemoTripBundle(): { trip: Trip; extras: TripEnhancements } {
  const demo = getDemoTripPassData();
  const trip: Trip = {
    reference: demo.reference,
    access: "owner",
    stage: "waiting",
    leg: "outbound",
    legs: [{ leg: "outbound", status: "confirmed", pickupDate: demo.pickupDate, pickupTime: demo.pickupTime }],
    serviceType: demo.serviceType,
    bookedHours: null,
    pickup: demo.pickup,
    dropoff: demo.dropoff,
    pickupDate: demo.pickupDate,
    pickupTime: demo.pickupTime,
    flightNumber: demo.flight?.flightNumber ?? "TG911",
    pickupPoint: { latitude: 13.69, longitude: 100.7501 },
    dropoffPoint: { latitude: 13.7235, longitude: 100.5143 },
    meetingPoint: demo.meetingGuide.instructions,
    pickupSign: demo.pickupSign,
    timeline: [
      { stage: "confirmed", at: "2026-12-14T10:15:00.000Z" },
      { stage: "assigned", at: "2026-12-15T05:10:00.000Z" },
      { stage: "on_the_way", at: "2026-12-15T06:40:00.000Z" },
      { stage: "waiting", at: "2026-12-15T07:12:00.000Z" },
      { stage: "on_trip", at: null },
      { stage: "arrived", at: null },
    ],
    location: null,
    eta: null,
    standbyPhoto: false,
    canShare: false,
    freshness: null,
    driver: demo.driver ? { name: demo.driver.name, phone: demo.driver.phone } : null,
    updatedAt: "2026-12-15T07:43:00.000Z",
  };
  const extras: TripEnhancements = {
    canChat: true,
    messages: getDemoChatMessages(),
    quickChips: [],
    flight: demo.flight,
    driverProfile: demo.driver,
    expressSla: demo.expressSla,
    pushSubscribed: false,
  };
  return { trip, extras };
}

function arrayBufferToBase64Url(buffer: ArrayBuffer | null): string | null {
  if (!buffer) return null;
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function TripView({ reference, lang }: { reference: string; lang: SiteLang }) {
  const { t, locale } = useI18n();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [extras, setExtras] = useState<TripEnhancements | null>(null);
  const [failure, setFailure] = useState<"not_found" | "expired" | "error" | null>(null);
  const [online, setOnline] = useState(true);
  const [clock, setClock] = useState(() => Date.now());
  const [pushState, setPushState] = useState<"idle" | "busy" | "subscribed" | "unsupported" | "error">("idle");
  const [pushNote, setPushNote] = useState<string | null>(null);
  useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),20000);return()=>clearInterval(timer);},[]);
  // Only read in the browser; nothing that depends on it renders before the trip loads.
  const exchanged=useRef<Promise<Response> | null>(null);
  const [query] = useState<string | null>(() => (typeof window === "undefined" ? null : authQuery()));
  const [demoMode] = useState<boolean>(() => isDemoPreview(reference));

  const load = useCallback(async () => {
    if (demoMode) {
      const demo = buildDemoTripBundle();
      setTrip(demo.trip);
      setExtras((current) => current ?? demo.extras);
      setFailure(null);
      return;
    }
    if (query === null) return;
    try {
      const params=new URLSearchParams(query);
      if(["token","key","share","ride"].some(key=>params.has(key))) {
        exchanged.current??=fetch("/api/trip/access",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({reference,query})});
        if(!(await exchanged.current).ok) {setFailure("expired");return;}
        // The address keeps the link's code, so "Open in browser" (Telegram, LINE) or a refresh still opens the trip.
      }
      const apiQ = tripApiQuery(query);
      const [response, extrasResponse] = await Promise.all([
        fetch(`/api/trip/${encodeURIComponent(reference)}${apiQ}`, { cache: "no-store" }),
        fetch(`/api/trip/${encodeURIComponent(reference)}/messages${apiQ}`, { cache: "no-store" }).catch(() => null),
      ]);
      if (response.status === 404) { setFailure("not_found"); return; }
      if (response.status === 410) { setFailure("expired"); return; }
      if (!response.ok) throw new Error("Trip unavailable");
      setTrip((await response.json()) as Trip);
      if (extrasResponse && extrasResponse.ok) {
        const data = (await extrasResponse.json().catch(() => null)) as (TripEnhancements & { ok?: boolean }) | null;
        if (data?.ok) {
          setExtras({
            canChat: Boolean(data.canChat),
            messages: Array.isArray(data.messages) ? data.messages : [],
            quickChips: Array.isArray(data.quickChips) ? data.quickChips : [],
            flight: data.flight ?? null,
            driverProfile: data.driverProfile ?? null,
            expressSla: data.expressSla ?? null,
            pushSubscribed: Boolean(data.pushSubscribed),
          });
          if (data.pushSubscribed) setPushState("subscribed");
        }
      }
      setFailure(null);
    } catch {
      setFailure((current) => current ?? "error");
    }
  }, [reference, query, demoMode]);

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    if (demoMode) return () => window.clearTimeout(first);
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, POLL_MS);
    const resume = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", resume);
    return () => { window.clearTimeout(first); window.clearInterval(timer); document.removeEventListener("visibilitychange", resume); };
  }, [load, demoMode]);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);

  async function enablePushAlerts() {
    if (demoMode) {
      setPushState("subscribed");
      setPushNote("Live flight delay & chauffeur arrival alerts enabled (preview).");
      return;
    }
    if (typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      setPushState("unsupported");
      setPushNote("Web Push alerts aren't supported on this browser. Save the Offline Trip Pass or use WhatsApp alerts.");
      return;
    }
    setPushState("busy");
    setPushNote(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPushState("error");
        setPushNote("Notifications were not permitted. Enable them in browser settings anytime.");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      const subscription = existing ?? (await reg.pushManager.subscribe({ userVisibleOnly: true }));
      const p256dh = arrayBufferToBase64Url(subscription.getKey("p256dh"));
      const auth = arrayBufferToBase64Url(subscription.getKey("auth"));
      if (!subscription.endpoint || !p256dh || !auth) {
        setPushState("error");
        setPushNote("Could not read browser push encryption keys.");
        return;
      }
      const res = await fetch(
        `/api/trip/${encodeURIComponent(reference)}/push-subscribe${tripApiQuery(query)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint, keys: { p256dh, auth } }),
        },
      );
      if (!res.ok) throw new Error("Subscribe failed");
      setPushState("subscribed");
      setPushNote("You'll receive instant alerts for flight changes and chauffeur arrival.");
    } catch {
      setPushState("error");
      setPushNote("Could not activate browser alerts right now — WhatsApp & email alerts remain active.");
    }
  }

  const timeLocale = locale === "en" && lang !== "en" ? SITE_LANGS.find((l) => l.code === lang)!.htmlLang : intlLocale(locale);
  const time = (value: string) => new Date(value).toLocaleTimeString(timeLocale, { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });

  if (!trip && failure) {
    return (
      <main className="grid min-h-screen place-items-center bg-surface p-5 text-ink">
        <div className="w-full max-w-md rounded-[28px] bg-white p-8 text-center shadow-xl">
          <CircleAlert className="mx-auto text-brand-deep" size={44} aria-hidden="true" />
          <h1 className="mt-5 text-2xl font-black">{failure === "expired" ? t("trip.shareExpired") : t("trip.notFound")}</h1>
          <p className="mt-3 text-slate-600">{failure === "expired" ? t("trip.shareExpiredHelp") : t("trip.notFoundHelp")}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {failure === "error" && <button type="button" onClick={() => void load()} className="inline-flex h-12 items-center gap-2 rounded-full bg-brand px-6 font-bold text-ink"><RefreshCw size={18} aria-hidden="true" /> {t("trip.retry")}</button>}
            <Link href="/booking/manage" className="inline-flex h-12 items-center rounded-full border border-slate-300 px-6 font-bold">{t("trip.findBooking")}</Link>
          </div>
        </div>
      </main>
    );
  }
  if (!trip) {
    return (
      <main className="grid min-h-screen place-items-center bg-brand text-white" aria-busy="true">
        <p className="flex items-center gap-3 font-bold"><FadeArc className="size-7 text-current" aria-hidden="true" /> {t("trip.loading")}</p>
      </main>
    );
  }

  const stale=!!trip.freshness && (trip.freshness.stale||clock-Date.parse(trip.freshness.at)>90000);
  const shared = trip.access === "shared";
  const owner = !shared;
  // Live location and arrival time are only shared after pickup.
  const live = ["on_the_way","waiting","on_trip"].includes(trip.stage);
  const apiQ = demoMode ? "?demo=1" : tripApiQuery(query);
  const passHref = `/trip/${encodeURIComponent(trip.reference)}/pass${apiQ}`;
  const calendarHref = `/api/trip/${encodeURIComponent(trip.reference)}/calendar${apiQ}`;

  const effectiveDriverProfile: DriverProfileSummary | null =
    extras?.driverProfile ??
    (owner && trip.driver
      ? {
          name: trip.driver.name,
          phone: trip.driver.phone,
          vehicle: "Waydidi Private Transfer",
          vehicleType: null,
          vehicleColor: null,
          carPlate: null,
          completedTrips: 0,
          rating: 4.9,
          spokenLanguages: ["Thai (Native)", "English (Conversational)"],
          safetyVetted: true,
          assignedAt: null,
        }
      : null);

  return (
    <main className="font-home min-h-screen bg-surface pb-16 text-ink">
      {trip.legs.length > 1 && <nav className="mx-auto flex max-w-3xl gap-3 p-4" aria-label={t("trip.legs")}>{trip.legs.map(j => { const params = new URLSearchParams(); params.set("leg",j.leg); return <a key={j.leg} href={`?${params}`} className={`rounded-full px-4 py-2 font-bold ${trip.leg === j.leg ? "bg-orange-500 text-white" : "bg-slate-100"}`}>{j.leg === "outbound" ? t("trip.leg.outbound") : t("trip.leg.return")} · {j.pickupDate}</a>; })}</nav>}
      <header className="bg-brand px-4 pb-10 pt-4 text-white">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3">
          <Link href="/" aria-label={t("nav.home")} className="inline-flex text-white"><WaydidiLogo className="h-[48px] w-auto" /></Link>
          <div className="flex items-center gap-1">
            {trip.canShare && <ShareTripButton reference={trip.reference} query={query ?? ""} />}
            <LanguageLinks lang={lang} />
          </div>
        </div>
        <div className="mx-auto mt-7 max-w-xl">
          <p className="text-xs font-black uppercase tracking-[.16em] text-white/85">{shared ? t("trip.sharedTitle") : t("trip.title")} · {t("trip.reference", { reference: trip.reference })}</p>
          {trip.driver && trip.stage !== "confirmed" && <p className="mt-3">{(() => { const [before, after = ""] = t("trip.driver", { name: "\u0000" }).split("\u0000"); return <>{before}<strong translate="no">{trip.driver.name}</strong>{after}</>; })()} · <a className="underline" href={`tel:${trip.driver.phone}`}>{trip.driver.phone}</a></p>}
          {live && <p className="mt-2 text-sm" role="status">{!online ? t("trip.live.offline") : trip.freshness ? t(stale ? "trip.live.stale" : "trip.live.updated", { time: time(trip.freshness.at) }) : t("trip.live.waiting")}</p>}
          <h1 className="mt-2 text-[32.5px] font-semibold leading-[1.08] tracking-[-.03em] sm:text-[45.3px]">{t(`trip.headline.${trip.stage}` as MessageKey)}</h1>
          {live && (
            <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-white/20 px-4 py-2 text-sm font-black" aria-live="polite">
              <span className="relative flex size-2.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-white opacity-75 motion-reduce:animate-none" /><span className="relative inline-flex size-2.5 rounded-full bg-white" /></span>
              {trip.eta && !stale && online ? t(trip.eta.target === "pickup" ? "trip.eta.pickup" : "trip.eta.dropoff", { minutes: trip.eta.minutes }) : t("trip.eta.unknown")}
            </p>
          )}
          {shared && <p className="mt-3 text-sm text-white/90">{t("trip.sharedNote")}</p>}
        </div>
      </header>

      <div className="mx-auto -mt-5 max-w-xl space-y-4 px-4">
        {!online && (
          <p role="status" className="flex items-center gap-2 rounded-2xl bg-amber-50 p-4 text-sm font-bold text-amber-900"><WifiOff size={18} aria-hidden="true" /> {t("trip.offline")}</p>
        )}

        {/* Quick Trip Pass, Calendar (.ics) & Web Push Action Strip */}
        <section
          aria-label="Trip pass and alerts"
          className="rounded-[26px] border border-stone-200/80 bg-white p-4 shadow-sm"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={passHref}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#15161C] px-3.5 py-2.5 text-sm font-extrabold text-amber-200 shadow-xs transition hover:bg-[#22242E]"
            >
              <Ticket size={16} className="text-[#FF9E2C]" aria-hidden="true" />
              Offline Trip Pass
            </Link>
            <a
              href={calendarHref}
              download={`waydidi-trip-${trip.reference}.ics`}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-stone-300 bg-white px-3.5 py-2.5 text-sm font-bold text-ink transition hover:bg-stone-50"
            >
              <CalendarPlus size={16} className="text-brand-deep" aria-hidden="true" />
              Calendar (.ics)
            </a>
            {owner && (
              <button
                type="button"
                disabled={pushState === "busy" || pushState === "subscribed"}
                onClick={() => void enablePushAlerts()}
                className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition sm:w-auto ${
                  pushState === "subscribed"
                    ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                    : "bg-brand-soft text-brand-deep hover:bg-brand-tint"
                }`}
              >
                {pushState === "subscribed" ? (
                  <BellRing size={15} aria-hidden="true" />
                ) : (
                  <Bell size={15} aria-hidden="true" />
                )}
                {pushState === "subscribed"
                  ? "Alerts Active"
                  : pushState === "busy"
                    ? "Enabling..."
                    : "Live Alerts"}
              </button>
            )}
          </div>
          {pushNote && (
            <p role="status" className="mt-2.5 text-xs font-semibold text-slate-600">
              {pushNote}
            </p>
          )}
        </section>

        {/* Live Automated AeroDataBox Flight Tracking Banner */}
        {(extras?.flight || trip.flightNumber) && (
          <FlightStatusBanner
            flight={extras?.flight ?? null}
            fallbackFlightNumber={trip.flightNumber}
            pickupTime={trip.pickupTime}
          />
        )}

        {/* Express 2-Hour On-Demand SLA Badge (Bangkok / Phuket) */}
        {extras?.expressSla?.eligible && extras.expressSla.tier === "express_2h" && (
          <section className="flex items-start gap-3 rounded-[22px] border border-amber-300/80 bg-gradient-to-r from-[#FFF7EC] to-[#FFEFD8] px-4 py-3.5 shadow-2xs">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-ink">
              <Zap size={18} aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-black uppercase tracking-[0.12em] text-brand-deep">
                2-Hour Express On-Demand SLA
              </p>
              <p className="mt-0.5 text-sm font-semibold text-ink">{extras.expressSla.guaranteeCopy}</p>
            </div>
          </section>
        )}

        {live && <LiveMap trip={trip} time={time} />}

        {trip.stage === "waiting" && <MeetCard trip={trip} query={query ?? ""} />}

        {(trip.stage === "no_show" || trip.stage === "cancelled") && (
          <section className="rounded-[26px] bg-white p-5 shadow-sm">
            <p className="leading-7 text-slate-700">{trip.stage === "no_show" ? t("trip.noShowHelp") : t("trip.notFoundHelp")}</p>
            <Link href="/contact" className="mt-4 inline-flex h-12 items-center rounded-full bg-ink px-6 font-bold text-white">{t("trip.contact")}</Link>
          </section>
        )}

        {/* Pre-Arrival Driver Profile Card (owner only) */}
        {owner && trip.stage !== "cancelled" && (
          <DriverProfileCard
            driver={effectiveDriverProfile}
            expressSla={extras?.expressSla ?? null}
          />
        )}

        {/* Auto-Translated Customer <-> Driver In-Trip Chat (owner only) */}
        {owner && trip.stage !== "cancelled" && trip.stage !== "no_show" && (
          <TranslatedTripChat
            reference={trip.reference}
            query={query ?? ""}
            lang={lang}
            messages={extras?.messages ?? []}
            quickChips={extras?.quickChips}
            canChat={extras?.canChat ?? true}
            driverName={effectiveDriverProfile?.name ?? trip.driver?.name ?? null}
            demoMode={demoMode}
            onMessageSent={(message) =>
              setExtras((current) =>
                current
                  ? { ...current, messages: [...current.messages, message] }
                  : {
                      canChat: true,
                      messages: [message],
                      quickChips: [],
                      flight: null,
                      driverProfile: effectiveDriverProfile,
                      expressSla: null,
                      pushSubscribed: false,
                    },
              )
            }
          />
        )}

        <section className="rounded-[26px] bg-white p-5 shadow-sm">
          <p className="text-sm font-bold text-slate-500">{t("trip.route.when", { date: formatDate(trip.pickupDate), time: trip.pickupTime })}</p>
          <div className="mt-4 flex gap-3">
            <MapPin className="mt-0.5 shrink-0 text-brand" size={19} aria-hidden="true" />
            <div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">{t("trip.route.pickup")}</p><p translate="no" className="mt-1 font-bold leading-5">{trip.pickup}</p></div>
          </div>
          <div className="my-3 ml-[9px] h-5 border-l-2 border-dotted border-slate-300" aria-hidden="true" />
          <div className="flex gap-3">
            <Route className="mt-0.5 shrink-0 text-brand" size={19} aria-hidden="true" />
            <div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">{t("trip.route.dropoff")}</p><p translate="no" className="mt-1 font-bold leading-5">{trip.dropoff}</p></div>
          </div>
          {trip.flightNumber && <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1.5 text-sm font-bold"><Plane size={15} aria-hidden="true" /> {t("trip.route.flight", { flight: trip.flightNumber })}</p>}
        </section>

        {trip.leg === "outbound" && <RouteStopsDetails routeStopsJson={trip.routeStopsJson} />}
        <Timeline trip={trip} time={time} />


        <p className="text-center text-xs text-slate-500">{t("trip.updated", { time: time(trip.updatedAt) })}</p>
      </div>
    </main>
  );
}

function FlightStatusBanner({
  flight,
  fallbackFlightNumber,
  pickupTime,
}: {
  flight: FlightTrackingSnapshot | null;
  fallbackFlightNumber: string | null;
  pickupTime: string;
}) {
  const code = flight?.flightNumber ?? fallbackFlightNumber;
  if (!code) return null;

  const scheduledLocal = formatBangkokTime(flight?.scheduledArrival) ?? pickupTime;
  const estimatedLocal = formatBangkokTime(flight?.estimatedArrival) ?? scheduledLocal;
  const freeWaitUntilLocal = formatBangkokTime(flight?.freeWaitingUntil);
  const status = flight?.status ?? "scheduled";
  const statusBadgeClass =
    status === "delayed" || status === "diverted"
      ? "bg-amber-100 text-amber-950 ring-1 ring-amber-300"
      : status === "cancelled"
        ? "bg-red-100 text-red-900 ring-1 ring-red-300"
        : status === "landed"
          ? "bg-sky-100 text-sky-900 ring-1 ring-sky-300"
          : "bg-emerald-100 text-emerald-900 ring-1 ring-emerald-300";

  return (
    <section
      aria-labelledby="live-flight-heading"
      className="overflow-hidden rounded-[26px] border border-stone-200/80 bg-white shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#171923] px-5 py-3.5 text-white">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-full bg-[#FF8A05]/20 text-[#FFA336]">
            <Plane size={16} aria-hidden="true" />
          </span>
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.16em] text-amber-200/80">
              Automated Live Flight Tracking
            </p>
            <h2 id="live-flight-heading" translate="no" className="text-base font-black tracking-wide text-white">
              {code}
              {flight?.departureAirport && flight?.arrivalAirport
                ? ` · ${flight.departureAirport} → ${flight.arrivalAirport}`
                : ""}
            </h2>
          </div>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${statusBadgeClass}`}>
          {flight?.statusLabel ?? "Tracking Active"}
        </span>
      </div>

      <div className="p-5">
        {flight?.airline && (
          <p className="text-xs font-bold text-slate-500">{flight.airline}</p>
        )}
        <div className="mt-2.5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-stone-50 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Scheduled Touchdown</p>
            <p className="mt-1 text-xl font-black text-ink">{scheduledLocal} <span className="text-xs font-bold text-slate-500">BKK</span></p>
          </div>
          <div className="rounded-2xl bg-[#FFF6EC] p-3.5 ring-1 ring-amber-200/80">
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-deep">Estimated Touchdown</p>
            <p className="mt-1 text-xl font-black text-ink">
              {estimatedLocal} <span className="text-xs font-bold text-slate-500">BKK</span>
            </p>
          </div>
        </div>

        <div className="mt-3.5 flex items-start gap-2.5 rounded-2xl bg-emerald-50/90 px-4 py-3 text-xs font-semibold text-emerald-950 ring-1 ring-emerald-200/70">
          <Clock size={16} className="mt-0.5 shrink-0 text-emerald-700" aria-hidden="true" />
          <p className="leading-5">
            <strong className="font-extrabold">
              {flight?.freeWaitingMinutes ?? AIRPORT_FREE_WAIT_MINUTES}-minute free airport waiting included
            </strong>
            {freeWaitUntilLocal ? ` — automatically adjusted to ${freeWaitUntilLocal} BKK` : ""}.
            {flight?.windowAdjusted
              ? " Your chauffeur's pickup window shifted automatically with your flight at zero extra fee."
              : " We continuously track touchdown and adjust your pickup window automatically if delayed."}
          </p>
        </div>
      </div>
    </section>
  );
}

function LanguageLinks({ lang }: { lang: SiteLang }) {
  // The homepage's language button (flag, no currency) and bottom sheet, with every site language.
  // Keeps the trip's access key in the address when switching language. English is set explicitly,
  // since without ?lang= the page follows the visitor's browser language.
  function open(item: string) {
    const params = new URLSearchParams(window.location.search);
    params.set("lang", item);
    window.location.assign(`${window.location.pathname}?${params}`);
  }
  return <LocalePicker languagesOnly current={lang} onChoose={open} className="text-white" />;
}

/** The step a stage sits on in the trip progress list. */
const timelineStage = (stage: Stage): Stage => (stage === "assigned" || stage === "on_the_way" ? "confirmed" : stage);

function Timeline({ trip, time }: { trip: Trip; time: (value: string) => string }) {
  const { t } = useI18n();
  // Four steps: Booking confirmed → Driver is on stand by → On the way → Arrived. A driver being
  // assigned or heading to the pickup still sits on the first step.
  const order: Stage[] = ["confirmed", "waiting", "on_trip", "arrived"];
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
  // Times from another day also show the date (dd/mm).
  const stamp = (value: string) => {
    const day = new Date(value).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
    return day === today ? time(value) : `${formatDate(day).slice(0, 5)} ${time(value)}`;
  };
  const terminal = trip.stage === "no_show" || trip.stage === "cancelled";
  const reached = terminal ? -1 : order.indexOf(timelineStage(trip.stage));
  return (
    <section className="rounded-[26px] bg-white p-5 shadow-sm" aria-labelledby="trip-timeline">
      <h2 id="trip-timeline" className="text-lg font-black">{t("trip.timeline")}</h2>
      <ol className="mt-5">
        {order.map((stage, index) => {
          const at = trip.timeline.find((item) => item.stage === stage)?.at ?? null;
          const done = terminal ? Boolean(at) : index < reached;
          const current = index === reached;
          return (
            <li key={stage} className="grid grid-cols-[34px_1fr] gap-3" aria-current={current ? "step" : undefined}>
              <div className="flex flex-col items-center">
                <span className={`grid size-8 place-items-center rounded-full border-2 text-sm font-black ${done ? "border-brand bg-brand text-ink" : current ? "border-brand bg-brand-soft text-brand-deep" : "border-slate-200 text-slate-400"}`}>
                  {done ? <Check size={16} strokeWidth={3} aria-hidden="true" /> : index + 1}
                </span>
                {index < order.length - 1 && <span className={`min-h-7 w-0.5 flex-1 ${done ? "bg-brand" : "bg-slate-200"}`} aria-hidden="true" />}
              </div>
              <div className="pb-5">
                <p className={`font-black ${done || current ? "text-ink" : "text-slate-500"}`}>{t(`trip.stage.${stage}` as MessageKey)}</p>
                {at && <p className="text-sm text-slate-500">{stamp(at)}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      {terminal && <p className="rounded-2xl bg-red-50 p-4 font-bold text-red-800">{t(`trip.stage.${trip.stage}` as MessageKey)}</p>}
    </section>
  );
}

function MeetCard({ trip, query }: { trip: Trip; query: string }) {
  const { t } = useI18n();
  return (
    <section className="overflow-hidden rounded-[26px] bg-white shadow-sm">
      {trip.standbyPhoto && (
        <figure>
          {/* eslint-disable-next-line @next/next/no-img-element -- private, uncached evidence photo */}
          <img src={`/api/trip/${encodeURIComponent(trip.reference)}/photo${tripApiQuery(query)}`} alt={t("trip.meet.photoAlt")} className="aspect-[4/3] w-full object-cover" onError={(event) => { const figure = event.currentTarget.closest("figure"); if (figure) figure.hidden = true; }} />
          <figcaption className="px-5 pt-3 text-xs font-semibold text-slate-500">{t("trip.meet.photoCaption")}</figcaption>
        </figure>
      )}
      <div className="p-5">
        <h2 className="text-lg font-black">{t("trip.meet.title")}</h2>
        {trip.pickupSign && (
          <p className="mt-3 flex items-start gap-3 rounded-2xl bg-brand-soft p-4 font-bold text-ink">
            <Signpost className="mt-0.5 shrink-0 text-brand-deep" size={20} aria-hidden="true" /> {t("trip.meet.sign", { name: trip.pickupSign })}
          </p>
        )}
        {trip.meetingPoint && (
          <div className="mt-3 rounded-2xl bg-surface p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{t("trip.meet.point")}</p>
            <p translate="no" className="mt-1 font-bold leading-6">{trip.meetingPoint}</p>
          </div>
        )}
      </div>
    </section>
  );
}

function LiveMap({ trip, time }: { trip: Trip; time: (value: string) => string }) {
  const { t } = useI18n();
  const mapRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Google Maps JS objects
  const mapState = useRef<{ map: any; car: any; target: any } | null>(null);
  const [mapsReady, setMapsReady] = useState(false);
  const isPrePickup = trip.stage === "on_the_way" || trip.stage === "waiting" || trip.stage === "assigned";
  const target = isPrePickup ? (trip.pickupPoint ?? trip.dropoffPoint) : (trip.dropoffPoint ?? trip.pickupPoint);
  const targetLabel = isPrePickup ? t("trip.map.pickup") : t("trip.map.dropoff");

  useEffect(() => {
    let cancelled = false;
    async function loadMaps() {
      if (window.google?.maps) { setMapsReady(true); return; }
      const response = await fetch("/api/maps/config", { cache: "no-store" });
      const { apiKey } = (await response.json()) as { apiKey?: string };
      if (!apiKey || cancelled) return;
      const existing = document.querySelector<HTMLScriptElement>("script[data-waydidi-google-maps]");
      if (existing) { existing.addEventListener("load", () => !cancelled && setMapsReady(true), { once: true }); return; }
      const script = document.createElement("script");
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly`;
      script.async = true;
      script.dataset.waydidiGoogleMaps = "true";
      script.addEventListener("load", () => !cancelled && setMapsReady(true), { once: true });
      document.head.appendChild(script);
    }
    loadMaps().catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  const car = trip.location;
  useEffect(() => {
    if (!mapsReady || !mapRef.current || !window.google?.maps) return;
    const maps = window.google.maps;
    if (!mapState.current) {
      const map = new maps.Map(mapRef.current, { disableDefaultUI: true, zoomControl: true, clickableIcons: false, gestureHandling: "cooperative" });
      const dot = (fill: string, scale: number) => ({ path: maps.SymbolPath.CIRCLE, fillColor: fill, fillOpacity: 1, strokeColor: "#ffffff", strokeWeight: 4, scale });
      mapState.current = {
        map,
        car: new maps.Marker({ map, title: t("trip.map.driver"), icon: dot("#FF8A05", 11), zIndex: 2 }),
        target: new maps.Marker({ map, title: targetLabel, icon: dot("#21140A", 8), zIndex: 1 }),
      };
    }
    const { map, car: carMarker, target: targetMarker } = mapState.current;
    const bounds = new maps.LatLngBounds();
    if (car) { const position = { lat: car.latitude, lng: car.longitude }; carMarker.setPosition(position); carMarker.setVisible(true); bounds.extend(position); } else carMarker.setVisible(false);
    if (target) { const position = { lat: target.latitude, lng: target.longitude }; targetMarker.setPosition(position); targetMarker.setTitle(targetLabel); targetMarker.setVisible(true); bounds.extend(position); } else targetMarker.setVisible(false);
    if (car && target) map.fitBounds(bounds, 56);
    else if (car || target) { map.setCenter(bounds.getCenter()); map.setZoom(14); }
  }, [mapsReady, car, target, targetLabel, t]);

  const openUrl = car ? `https://www.google.com/maps/search/?api=1&query=${car.latitude},${car.longitude}` : null;
  return (
    <section className="overflow-hidden rounded-[26px] bg-white shadow-sm">
      <div className="relative h-72 bg-[linear-gradient(135deg,#f0eee9,#dfe7df)]">
        <div ref={mapRef} className="absolute inset-0" role="img" aria-label={t("trip.map.label")} />
        {!mapsReady && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            <Navigation className="text-brand-deep" size={34} aria-hidden="true" />
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
        <span className="font-semibold text-slate-600">{car ? t("trip.map.lastSeen", { time: time(car.at) }) : t("trip.map.waiting")}</span>
        {openUrl && (
          <a href={openUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 font-black text-brand-deep">
            {t("trip.map.open")} <ExternalLink size={14} aria-hidden="true" />
          </a>
        )}
      </div>
    </section>
  );
}
