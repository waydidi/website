"use client";

import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  ExternalLink,
  MapPin,
  PlaneLanding,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useState } from "react";
import { WaydidiLogo } from "@/components/waydidi-logo";
import {
  MEET_AND_GREET_AIRPORTS,
  resolveAirportCode,
  type AirportCode,
  type AirportMeetingPoint,
} from "@/lib/meet-and-greet";

function GateCard({ point }: { point: AirportMeetingPoint }) {
  const [copied, setCopied] = useState(false);

  async function copyPoint() {
    try {
      await navigator.clipboard.writeText(point.copyText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard unavailable in restricted context
    }
  }

  return (
    <article className="flex flex-col justify-between rounded-[24px] border border-slate-200/90 bg-white p-5 shadow-[0_4px_20px_rgba(33,23,38,.05)] sm:p-7">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-[12px] font-black uppercase tracking-wider text-brand-deep">
              <PlaneLanding size={13} aria-hidden="true" />
              {point.flightType}
            </span>
            <h3 className="mt-3 text-[21px] font-black tracking-[-.02em] text-plum sm:text-[23px]">
              {point.terminalLabel}
            </h3>
          </div>

          <div className="rounded-2xl bg-navy px-4 py-2.5 text-right text-white">
            <p className="text-[11px] font-bold uppercase tracking-wider text-white/75">{point.floor}</p>
            <p className="mt-0.5 text-[24px] font-black leading-none tracking-[-.02em] text-brand">
              {point.gate}
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-start gap-2.5 rounded-2xl bg-brand-wash/75 px-4 py-3.5 text-[14px] leading-6 text-plum">
          <MapPin size={18} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
          <div>
            <span className="font-bold">Exact landmark: </span>
            <span>{point.landmark}</span>
          </div>
        </div>

        <p className="mt-4 text-[15px] leading-7 text-slate-600">{point.summary}</p>

        {/* Visual indoor terminal walking path */}
        <div className="mt-5 rounded-2xl border border-slate-200/80 bg-canvas p-4">
          <p className="text-[11px] font-black uppercase tracking-[.14em] text-slate-500">
            Inside-terminal walking path
          </p>
          <ol className="mt-3 grid gap-2 sm:grid-cols-4">
            {point.flowSteps.map((step, index) => {
              const isLast = index === point.flowSteps.length - 1;
              return (
                <li
                  key={step}
                  className={`relative flex items-center gap-2 rounded-xl px-3 py-2.5 text-[13px] font-bold leading-4 ${
                    isLast
                      ? "bg-brand text-ink shadow-xs"
                      : "border border-slate-200/80 bg-white text-plum"
                  }`}
                >
                  <span
                    className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-black ${
                      isLast ? "bg-ink text-white" : "bg-brand-soft text-brand-deep"
                    }`}
                  >
                    {index + 1}
                  </span>
                  <span className="min-w-0">{step}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-slate-500">
          <ShieldCheck size={15} className="text-brand-deep" aria-hidden="true" />
          Indoor air-conditioned pickup zone
        </span>
        <button
          type="button"
          onClick={copyPoint}
          className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-4 text-[13px] font-bold text-plum transition hover:border-brand hover:bg-brand-wash"
        >
          {copied ? (
            <>
              <Check size={15} className="text-success" aria-hidden="true" />
              <span>Copied instructions</span>
            </>
          ) : (
            <>
              <Copy size={15} aria-hidden="true" />
              <span>Copy meeting point</span>
            </>
          )}
        </button>
      </div>
    </article>
  );
}

export function AirportMeetingGuide() {
  const [selected, setSelected] = useState<AirportCode>("BKK");

  useEffect(() => {
    const syncFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const queryAirport = params.get("airport");
      const hash = window.location.hash.replace(/^#/, "").toLowerCase();
      if (queryAirport) {
        setSelected(resolveAirportCode(queryAirport));
      } else if (hash === "dmk" || hash === "bkk") {
        setSelected(resolveAirportCode(hash));
      }
    };
    syncFromUrl();
    window.addEventListener("hashchange", syncFromUrl);
    return () => window.removeEventListener("hashchange", syncFromUrl);
  }, []);

  const airport =
    MEET_AND_GREET_AIRPORTS.find((a) => a.code === selected) ?? MEET_AND_GREET_AIRPORTS[0];

  function selectAirport(code: AirportCode) {
    setSelected(code);
    const slug = code.toLowerCase();
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `#${slug}`);
    }
  }

  return (
    <section id="meeting-points" className="scroll-mt-24 py-14 sm:py-20">
      <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
        {/* Anchor IDs so deep links #bkk and #dmk scroll right into the guide */}
        <span id="bkk" className="sr-only" aria-hidden="true" />
        <span id="dmk" className="sr-only" aria-hidden="true" />

        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              Bangkok Airport Meeting Points
            </p>
            <h2 className="mt-2 text-[30px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[38px]">
              Choose your arrival airport
            </h2>
            <p className="mt-3 text-[16px] leading-7 text-slate-600">
              Select Suvarnabhumi (BKK) or Don Mueang (DMK) for exact terminal floors, numbered exit gates,
              and step-by-step arrival instructions.
            </p>
          </div>

          {/* Interactive BKK / DMK Switcher */}
          <div
            role="tablist"
            aria-label="Select Bangkok airport"
            className="inline-grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-canvas p-1.5"
          >
            {MEET_AND_GREET_AIRPORTS.map((item) => {
              const active = item.code === selected;
              return (
                <button
                  key={item.code}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={`airport-panel-${item.slug}`}
                  id={`airport-tab-${item.slug}`}
                  onClick={() => selectAirport(item.code)}
                  className={`flex min-h-[48px] cursor-pointer flex-col items-start rounded-xl px-4 py-2 text-left transition sm:min-w-[180px] ${
                    active
                      ? "bg-brand text-ink shadow-sm"
                      : "text-slate-600 hover:bg-white hover:text-plum"
                  }`}
                >
                  <span className="text-[15px] font-black leading-tight">{item.code}</span>
                  <span
                    className={`text-[12px] font-semibold ${
                      active ? "text-ink/80" : "text-slate-500"
                    }`}
                  >
                    {item.code === "BKK" ? "Suvarnabhumi" : "Don Mueang"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active airport details panel */}
        <div
          role="tabpanel"
          id={`airport-panel-${airport.slug}`}
          aria-labelledby={`airport-tab-${airport.slug}`}
          className="mt-8 space-y-6"
        >
          {/* Airport banner */}
          <div className="flex flex-col justify-between gap-4 rounded-[26px] bg-navy p-6 text-white sm:flex-row sm:items-center sm:p-8">
            <div>
              <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-soft">
                {airport.badge}
              </p>
              <h3 className="mt-1.5 text-[26px] font-black tracking-[-.025em] sm:text-[32px]">
                {airport.name} ({airport.code})
              </h3>
              <p className="mt-1 text-[14px] font-medium text-white/75">{airport.thaiName}</p>
              <p className="mt-3 max-w-2xl text-[15px] leading-6 text-white/85">{airport.tagline}</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <a
                href={airport.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-tap items-center gap-2 rounded-full bg-white px-5 text-[14px] font-bold text-plum transition hover:bg-brand-soft"
              >
                <span>Open in Google Maps</span>
                <ExternalLink size={15} aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Meeting point cards (1 wide card for BKK; 2 terminal cards for DMK) */}
          <div
            className={`grid gap-5 ${
              airport.meetingPoints.length > 1 ? "lg:grid-cols-2" : "grid-cols-1"
            }`}
          >
            {airport.meetingPoints.map((point) => (
              <GateCard key={point.id} point={point} />
            ))}
          </div>

          {/* Step-by-step arrival checklist + practical tips */}
          <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
            <div className="rounded-[24px] border border-slate-200/90 bg-white p-6 shadow-[0_4px_18px_rgba(33,23,38,.04)] sm:p-7">
              <h3 className="text-[20px] font-black tracking-[-.02em] text-plum">
                Step-by-step at {airport.code}
              </h3>
              <ol className="mt-5 space-y-4">
                {airport.arrivalSteps.map((step, idx) => (
                  <li key={step.title} className="flex items-start gap-3.5">
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-brand text-[13px] font-black text-ink">
                      {idx + 1}
                    </span>
                    <div>
                      <p className="text-[15px] font-bold text-plum">{step.title}</p>
                      <p className="mt-1 text-[14px] leading-6 text-slate-600">{step.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <aside className="flex flex-col justify-between rounded-[24px] border border-amber-200/90 bg-[#FFF7EC] p-6 sm:p-7">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full bg-amber-100 px-3 py-1 text-[12px] font-black uppercase tracking-wider text-[#8A4E00]">
                  <AlertCircle size={14} aria-hidden="true" />
                  Good to know at {airport.code}
                </div>
                <ul className="mt-4 space-y-3 text-[14px] leading-6 text-plum">
                  {airport.helpfulTips.map((tip) => (
                    <li key={tip} className="flex items-start gap-2.5">
                      <CheckCircle2
                        size={17}
                        className="mt-1 shrink-0 text-brand-deep"
                        aria-hidden="true"
                      />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 flex items-center gap-2.5 rounded-2xl bg-white/90 px-4 py-3 text-[13px] font-bold text-plum shadow-xs">
                <Clock3 size={17} className="shrink-0 text-brand-deep" aria-hidden="true" />
                <span>
                  {airport.freeWaitMinutes} minutes free waiting starts from actual flight landing time.
                </span>
              </div>
            </aside>
          </div>
        </div>
      </div>
    </section>
  );
}

export function MeetGreetSignPreview() {
  const [signName, setSignName] = useState("Alex Morgan");
  const displayName = signName.trim() || "Your Name Here";

  return (
    <div className="rounded-[26px] border border-slate-200/90 bg-canvas p-5 sm:p-6">
      {/* Tablet-style welcome board preview */}
      <div className="overflow-hidden rounded-[22px] border border-slate-200 bg-white shadow-[0_12px_32px_rgba(33,23,38,.09)]">
        <div className="flex items-center justify-between bg-brand px-5 py-3.5 text-white">
          <WaydidiLogo className="h-6 w-auto text-white" />
          <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
            Meet &amp; Greet
          </span>
        </div>
        <div className="px-6 py-10 text-center">
          <p className="text-[12px] font-black uppercase tracking-[.22em] text-slate-400">
            Welcome to Bangkok
          </p>
          <p className="mt-3 break-words text-[30px] font-black leading-tight tracking-[-.02em] text-plum sm:text-[34px]">
            {displayName}
          </p>
          <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-brand-wash px-3.5 py-1.5 text-[12px] font-bold text-brand-deep">
            <span>BKK Gate 3</span>
            <span aria-hidden="true">·</span>
            <span>DMK T1 Gate 5 / T2 Gate 11</span>
          </div>
        </div>
      </div>

      {/* Live preview input */}
      <label className="mt-4 block text-[13px] font-bold text-plum">
        Preview your sign name
        <input
          type="text"
          maxLength={40}
          value={signName}
          onChange={(e) => setSignName(e.target.value)}
          placeholder="Type a guest or company name"
          className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-[15px] font-normal text-plum outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25"
        />
      </label>
      <p className="mt-2 flex items-center gap-1.5 text-[12.5px] text-slate-500">
        <ArrowRight size={13} className="shrink-0 text-brand-deep" aria-hidden="true" />
        Set your exact sign name in <strong className="text-plum">Special requests</strong> during booking checkout.
      </p>
    </div>
  );
}
