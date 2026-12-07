"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Flag,
  Luggage,
  MessageCircle,
  Minus,
  Plus,
  Sparkles,
  Users,
} from "lucide-react";
import { WHATSAPP_URL } from "@/lib/contact";
import { recommendGolfVehicle } from "@/lib/seo-landing-data";

const GOLF_PRESETS = [
  { label: "Solo + 1 Bag", golfers: 1, golfBags: 1, suitcases: 1 },
  { label: "Duo + Suitcases", golfers: 2, golfBags: 2, suitcases: 2 },
  { label: "VIP Trio (Alphard)", golfers: 3, golfBags: 3, suitcases: 2 },
  { label: "Foursome (4+4)", golfers: 4, golfBags: 4, suitcases: 4 },
  { label: "8-Golfer Airport Trip", golfers: 8, golfBags: 8, suitcases: 6 },
] as const;

export function GolfVehicleRecommender() {
  const [golfers, setGolfers] = useState<number>(4);
  const [golfBags, setGolfBags] = useState<number>(4);
  const [suitcases, setSuitcases] = useState<number>(2);

  const rec = useMemo(
    () => recommendGolfVehicle({ golfers, golfBags, suitcases }),
    [golfers, golfBags, suitcases],
  );

  const cargoUnits = golfBags * 1.5 + suitcases;
  const loadPercent = Math.min(100, Math.round((cargoUnits / 15) * 100));

  return (
    <section
      id="vehicle-recommender"
      aria-label="Interactive Golf-Bag and Suitcase Vehicle Recommender"
      className="py-12 sm:py-16"
    >
      <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-[28px] border border-slate-200/90 bg-white shadow-[0_10px_34px_rgba(33,23,38,.08)]">
          <div className="grid lg:grid-cols-[1.05fr_1fr]">
            {/* Left controls */}
            <div className="p-6 sm:p-8 lg:p-10">
              <p className="inline-flex items-center gap-1.5 text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                <Sparkles size={14} aria-hidden="true" />
                Golf-Bag &amp; Suitcase Recommender
              </p>
              <h2 className="mt-1.5 text-[25px] font-black leading-[1.14] tracking-[-.025em] text-plum sm:text-[31px]">
                Dial in your foursome &amp; hard travel cases
              </h2>
              <p className="mt-2 text-[14.5px] leading-6 text-slate-600">
                Flight golf travel covers take ~1.5× the space of a 28-inch suitcase. Enter your exact
                group size and gear to match the right Waydidi vehicle immediately.
              </p>

              {/* Quick presets */}
              <div className="mt-5 flex flex-wrap gap-2">
                {GOLF_PRESETS.map((preset) => {
                  const isActive =
                    golfers === preset.golfers &&
                    golfBags === preset.golfBags &&
                    suitcases === preset.suitcases;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setGolfers(preset.golfers);
                        setGolfBags(preset.golfBags);
                        setSuitcases(preset.suitcases);
                      }}
                      className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[12.5px] font-bold transition ${
                        isActive
                          ? "bg-navy text-white"
                          : "border border-slate-200 bg-canvas text-plum hover:border-brand hover:bg-brand-wash"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {/* 3 Tactile Steppers */}
              <div className="mt-6 space-y-3.5">
                <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-canvas/70 px-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-brand-deep shadow-xs">
                      <Users size={18} aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-[14.5px] font-extrabold text-plum">Golfers</p>
                      <p className="text-[12px] text-slate-500">1 to 8 players</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      aria-label="Decrease golfers"
                      onClick={() => setGolfers((n) => Math.max(1, n - 1))}
                      className="grid size-11 cursor-pointer place-items-center rounded-full border border-slate-300 bg-white text-plum transition hover:border-brand hover:bg-brand-wash"
                    >
                      <Minus size={16} aria-hidden="true" />
                    </button>
                    <span
                      className="w-7 text-center text-[18px] font-black text-plum"
                      data-testid="golf-golfers-value"
                    >
                      {golfers}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase golfers"
                      onClick={() => setGolfers((n) => Math.min(8, n + 1))}
                      className="grid size-11 cursor-pointer place-items-center rounded-full border border-slate-300 bg-white text-plum transition hover:border-brand hover:bg-brand-wash"
                    >
                      <Plus size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-canvas/70 px-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-brand-deep shadow-xs">
                      <Flag size={18} aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-[14.5px] font-extrabold text-plum">Golf Bags</p>
                      <p className="text-[12px] text-slate-500">Cart, stand or hard travel case (1–8)</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      aria-label="Decrease golf bags"
                      onClick={() => setGolfBags((n) => Math.max(1, n - 1))}
                      className="grid size-11 cursor-pointer place-items-center rounded-full border border-slate-300 bg-white text-plum transition hover:border-brand hover:bg-brand-wash"
                    >
                      <Minus size={16} aria-hidden="true" />
                    </button>
                    <span
                      className="w-7 text-center text-[18px] font-black text-plum"
                      data-testid="golf-bags-value"
                    >
                      {golfBags}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase golf bags"
                      onClick={() => setGolfBags((n) => Math.min(8, n + 1))}
                      className="grid size-11 cursor-pointer place-items-center rounded-full border border-slate-300 bg-white text-plum transition hover:border-brand hover:bg-brand-wash"
                    >
                      <Plus size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-canvas/70 px-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-brand-deep shadow-xs">
                      <Luggage size={18} aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-[14.5px] font-extrabold text-plum">28&quot; Suitcases</p>
                      <p className="text-[12px] text-slate-500">Set to 0 for course-only tee-time runs</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      aria-label="Decrease suitcases"
                      onClick={() => setSuitcases((n) => Math.max(0, n - 1))}
                      className="grid size-11 cursor-pointer place-items-center rounded-full border border-slate-300 bg-white text-plum transition hover:border-brand hover:bg-brand-wash"
                    >
                      <Minus size={16} aria-hidden="true" />
                    </button>
                    <span
                      className="w-7 text-center text-[18px] font-black text-plum"
                      data-testid="golf-suitcases-value"
                    >
                      {suitcases}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase suitcases"
                      onClick={() => setSuitcases((n) => Math.min(8, n + 1))}
                      className="grid size-11 cursor-pointer place-items-center rounded-full border border-slate-300 bg-white text-plum transition hover:border-brand hover:bg-brand-wash"
                    >
                      <Plus size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Live Recommendation Output */}
            <div className="flex flex-col justify-between bg-navy p-6 text-white sm:p-8 lg:p-10">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[12px] font-black uppercase tracking-wider ${
                      rec.needsTwoVehicles
                        ? "bg-amber-400/20 text-amber-200 ring-1 ring-amber-300/40"
                        : "bg-emerald-400/20 text-emerald-200 ring-1 ring-emerald-300/40"
                    }`}
                  >
                    {rec.needsTwoVehicles ? (
                      <AlertTriangle size={14} aria-hidden="true" />
                    ) : (
                      <CheckCircle2 size={14} aria-hidden="true" />
                    )}
                    {rec.needsTwoVehicles ? "Two Vehicles Recommended" : "Guaranteed Gear Fit"}
                  </span>
                  <span className="text-[12.5px] font-bold text-white/75">
                    From ฿{rec.primaryVehicle.startingFareThb.toLocaleString("en-US")}
                  </span>
                </div>

                {/* Vehicle Visual */}
                <div className="mt-5 flex h-[170px] items-center justify-center rounded-2xl bg-white/10 p-4 ring-1 ring-white/15">
                  <Image
                    src={rec.primaryVehicle.image}
                    alt={rec.headline}
                    width={320}
                    height={180}
                    unoptimized
                    className="h-auto max-h-[148px] w-auto object-contain drop-shadow-[0_12px_18px_rgba(0,0,0,.35)]"
                  />
                </div>

                <h3
                  className="mt-5 text-[23px] font-black leading-[1.16] tracking-[-.02em] text-white sm:text-[26px]"
                  data-testid="golf-recommended-headline"
                >
                  {rec.headline}
                </h3>
                <p className="mt-1.5 text-[13px] font-bold text-brand-soft">{rec.cargoBreakdown}</p>
                <p className="mt-3 text-[14.5px] leading-6 text-white/85">{rec.fitExplanation}</p>

                {/* Cargo load gauge */}
                <div className="mt-4">
                  <div className="flex items-center justify-between text-[12px] font-semibold text-white/75">
                    <span>Estimated luggage bay volume</span>
                    <span>
                      {cargoUnits.toFixed(1)} units {rec.needsTwoVehicles ? "(split across 2 vans)" : ""}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/15">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        rec.needsTwoVehicles ? "bg-amber-400" : "bg-brand"
                      }`}
                      style={{ width: `${loadPercent}%` }}
                    />
                  </div>
                </div>

                {rec.vipUpgrade ? (
                  <div className="mt-4 rounded-xl border border-white/15 bg-white/8 px-4 py-3 text-[13px] text-white/90">
                    <span className="font-extrabold text-brand-soft">VIP Upgrade available: </span>
                    Upgrade to <strong>{rec.vipUpgrade.title}</strong> for power-reclining ottoman
                    captain seats on Bangkok → Hua Hin or Pattaya highway transfers.
                  </div>
                ) : null}
              </div>

              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
                <Link
                  href={rec.bookHref}
                  className="inline-flex min-h-[50px] flex-1 items-center justify-center gap-2 rounded-full bg-brand px-6 text-[15px] font-black text-ink transition hover:bg-brand-hover"
                >
                  Book Now
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
                {rec.needsTwoVehicles ? (
                  <a
                    href={WHATSAPP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-full bg-[#16A34A] px-5 text-[14px] font-bold text-white transition hover:bg-[#15803D]"
                  >
                    <MessageCircle size={17} aria-hidden="true" />
                    Coordinate 2 Vans
                  </a>
                ) : (
                  <Link
                    href="/fleet"
                    className="inline-flex min-h-[50px] items-center justify-center rounded-full bg-white/12 px-5 text-[14px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20"
                  >
                    Compare all 6 classes
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
