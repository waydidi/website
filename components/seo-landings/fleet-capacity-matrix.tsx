"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Baby,
  Briefcase,
  Check,
  CheckCircle2,
  Flag,
  Luggage,
  Minus,
  Plus,
  Sparkles,
  Users,
} from "lucide-react";
import { FLEET_CLASSES, type FleetClassSpec } from "@/lib/seo-landing-data";

type CategoryFilter = "all" | FleetClassSpec["categories"][number];

const FILTER_PILLS: readonly { id: CategoryFilter; label: string }[] = [
  { id: "all", label: "All 5 classes" },
  { id: "couple", label: "Couples & Solo" },
  { id: "family", label: "Families" },
  { id: "business", label: "Business & VIP" },
  { id: "group", label: "Groups (5–10)" },
  { id: "golf", label: "Golf Groups" },
];

const QUICK_PRESETS = [
  { label: "Couple · 2 bags", passengers: 2, suitcases: 2, golfBags: 0 },
  { label: "Family · 4 pax · 4 bags", passengers: 4, suitcases: 4, golfBags: 0 },
  { label: "Group · 7 pax · 6 bags", passengers: 7, suitcases: 6, golfBags: 0 },
  { label: "Golf Foursome · 4 bags", passengers: 4, suitcases: 2, golfBags: 4 },
] as const;

function fitsRequirements(
  vehicle: FleetClassSpec,
  passengers: number,
  suitcases: number,
  golfBags: number,
): boolean {
  if (vehicle.passengers < passengers) return false;
  if (vehicle.golfBags < golfBags) return false;
  if (vehicle.largeSuitcases28 < suitcases) return false;
  // Account for combined suitcase + golf bag bay space when both are present
  if (golfBags > 0 && suitcases > 0) {
    const combinedUnits = golfBags * 1.5 + suitcases;
    const maxUnits =
      vehicle.id === "premium_minivan"
        ? 15
        : vehicle.id === "luxury_minivan"
          ? 7.5
          : vehicle.id === "comfort_suv"
            ? 5.5
            : 2.5;
    if (combinedUnits > maxUnits) return false;
  }
  return true;
}

export function FleetCapacityMatrix() {
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [passengers, setPassengers] = useState<number>(2);
  const [suitcases, setSuitcases] = useState<number>(2);
  const [golfBags, setGolfBags] = useState<number>(0);

  const visibleVehicles = useMemo(() => {
    if (category === "all") return FLEET_CLASSES;
    return FLEET_CLASSES.filter((v) => v.categories.includes(category));
  }, [category]);

  const matchingCount = useMemo(
    () => FLEET_CLASSES.filter((v) => fitsRequirements(v, passengers, suitcases, golfBags)).length,
    [passengers, suitcases, golfBags],
  );

  return (
    <div className="space-y-16">
      {/* Interactive Trip-Fit Filter Bar */}
      <section aria-label="Interactive fleet filter and capacity checker" className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="rounded-[26px] border border-slate-200/90 bg-white p-5 shadow-[0_6px_26px_rgba(33,23,38,.06)] sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="inline-flex items-center gap-1.5 text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                  <Sparkles size={14} aria-hidden="true" />
                  Interactive Fit Checker
                </p>
                <h2 className="mt-1 text-[23px] font-black tracking-[-.025em] text-plum sm:text-[28px]">
                  Check which vehicles fit your passengers &amp; luggage
                </h2>
              </div>
              <span className="inline-flex items-center gap-2 rounded-full bg-brand-wash px-3.5 py-1.5 text-[13px] font-bold text-brand-deep ring-1 ring-brand/25">
                <CheckCircle2 size={15} aria-hidden="true" />
                {matchingCount > 0
                  ? `${matchingCount} of ${FLEET_CLASSES.length} classes fit your group`
                  : "Needs 2 vehicles — contact WhatsApp"}
              </span>
            </div>

            {/* Category filter pills */}
            <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Filter fleet by travel style">
              {FILTER_PILLS.map((pill) => {
                const active = category === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setCategory(pill.id)}
                    aria-pressed={active}
                    className={`min-h-[40px] cursor-pointer rounded-full px-4 text-[13.5px] font-bold transition ${
                      active
                        ? "bg-navy text-white shadow-sm"
                        : "border border-slate-200 bg-canvas text-plum hover:border-brand hover:bg-brand-wash"
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            {/* Live steppers */}
            <div className="mt-5 grid gap-3.5 sm:grid-cols-3">
              <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-canvas/70 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <Users size={18} className="text-brand-deep" aria-hidden="true" />
                  <div>
                    <p className="text-[13px] font-bold text-plum">Passengers</p>
                    <p className="text-[11.5px] text-slate-500">1–10 guests</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease passengers"
                    onClick={() => setPassengers((n) => Math.max(1, n - 1))}
                    className="grid size-9 cursor-pointer place-items-center rounded-full border border-slate-300 bg-white text-plum transition hover:border-brand hover:bg-brand-wash"
                  >
                    <Minus size={15} aria-hidden="true" />
                  </button>
                  <span className="w-6 text-center text-[16px] font-black text-plum" data-testid="fleet-pax-count">
                    {passengers}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase passengers"
                    onClick={() => setPassengers((n) => Math.min(10, n + 1))}
                    className="grid size-9 cursor-pointer place-items-center rounded-full border border-slate-300 bg-white text-plum transition hover:border-brand hover:bg-brand-wash"
                  >
                    <Plus size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-canvas/70 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <Luggage size={18} className="text-brand-deep" aria-hidden="true" />
                  <div>
                    <p className="text-[13px] font-bold text-plum">28&quot; Suitcases</p>
                    <p className="text-[11.5px] text-slate-500">Checked bags</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease suitcases"
                    onClick={() => setSuitcases((n) => Math.max(0, n - 1))}
                    className="grid size-9 cursor-pointer place-items-center rounded-full border border-slate-300 bg-white text-plum transition hover:border-brand hover:bg-brand-wash"
                  >
                    <Minus size={15} aria-hidden="true" />
                  </button>
                  <span className="w-6 text-center text-[16px] font-black text-plum" data-testid="fleet-bag-count">
                    {suitcases}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase suitcases"
                    onClick={() => setSuitcases((n) => Math.min(8, n + 1))}
                    className="grid size-9 cursor-pointer place-items-center rounded-full border border-slate-300 bg-white text-plum transition hover:border-brand hover:bg-brand-wash"
                  >
                    <Plus size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-canvas/70 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <Flag size={18} className="text-brand-deep" aria-hidden="true" />
                  <div>
                    <p className="text-[13px] font-bold text-plum">Golf Bags</p>
                    <p className="text-[11.5px] text-slate-500">Hard travel cases</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease golf bags"
                    onClick={() => setGolfBags((n) => Math.max(0, n - 1))}
                    className="grid size-9 cursor-pointer place-items-center rounded-full border border-slate-300 bg-white text-plum transition hover:border-brand hover:bg-brand-wash"
                  >
                    <Minus size={15} aria-hidden="true" />
                  </button>
                  <span className="w-6 text-center text-[16px] font-black text-plum" data-testid="fleet-golf-count">
                    {golfBags}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase golf bags"
                    onClick={() => setGolfBags((n) => Math.min(6, n + 1))}
                    className="grid size-9 cursor-pointer place-items-center rounded-full border border-slate-300 bg-white text-plum transition hover:border-brand hover:bg-brand-wash"
                  >
                    <Plus size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            {/* Quick scenario presets */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-[12px] font-bold uppercase tracking-wider text-slate-500">
                Try preset:
              </span>
              {QUICK_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setCategory("all");
                    setPassengers(preset.passengers);
                    setSuitcases(preset.suitcases);
                    setGolfBags(preset.golfBags);
                  }}
                  className="cursor-pointer rounded-full border border-slate-200 bg-white px-3 py-1 text-[12.5px] font-semibold text-slate-700 transition hover:border-brand hover:bg-brand-wash hover:text-brand-deep"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Showcase Vehicle Cards */}
          <div className="mt-9 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {visibleVehicles.map((vehicle) => {
              const fits = fitsRequirements(vehicle, passengers, suitcases, golfBags);
              return (
                <article
                  key={vehicle.id}
                  className={`flex flex-col overflow-hidden rounded-[24px] border bg-white transition ${
                    fits
                      ? "border-slate-200/90 shadow-[0_6px_24px_rgba(33,23,38,.06)] hover:border-brand/70"
                      : "border-slate-200/70 opacity-75"
                  }`}
                >
                  <div className="relative bg-gradient-to-b from-[#f7f8fa] to-[#eff1f5] px-5 pb-4 pt-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-white px-3 py-1 text-[11.5px] font-extrabold uppercase tracking-wider text-plum shadow-[0_1px_3px_rgba(0,0,0,.06)]">
                        {vehicle.tier}
                      </span>
                      {fits ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11.5px] font-extrabold text-emerald-800 ring-1 ring-emerald-200">
                          <Check size={13} aria-hidden="true" />
                          Fits your trip
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-200/90 px-2.5 py-1 text-[11.5px] font-bold text-slate-600">
                          Too small
                        </span>
                      )}
                    </div>

                    <div className="mt-3 flex h-[156px] items-center justify-center">
                      <Image
                        src={vehicle.image}
                        alt={`${vehicle.title} — ${vehicle.models}`}
                        width={320}
                        height={180}
                        unoptimized
                        className="h-auto max-h-[146px] w-auto object-contain drop-shadow-[0_10px_14px_rgba(15,41,77,.12)]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="text-[20px] font-black tracking-[-.02em] text-plum">
                        {vehicle.title}
                      </h3>
                      <p className="shrink-0 text-[13px] font-bold text-slate-500">
                        from{" "}
                        <span className="text-[16px] font-black text-brand-deep">
                          ฿{vehicle.startingFareThb.toLocaleString("en-US")}
                        </span>
                      </p>
                    </div>
                    <p className="mt-0.5 text-[13px] font-semibold text-slate-500">
                      {vehicle.models}
                    </p>
                    <p className="mt-2.5 text-[14px] leading-6 text-slate-600">{vehicle.tagline}</p>

                    {/* Key capacity chips */}
                    <dl className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-canvas p-3 text-center">
                      <div>
                        <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                          Guests
                        </dt>
                        <dd className="mt-0.5 text-[15px] font-black text-plum">
                          Up to {vehicle.passengers}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                          28&quot; Bags
                        </dt>
                        <dd className="mt-0.5 text-[15px] font-black text-plum">
                          {vehicle.largeSuitcases28}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                          Golf Bags
                        </dt>
                        <dd className="mt-0.5 text-[15px] font-black text-plum">
                          {vehicle.golfBags > 0 ? vehicle.golfBags : "—"}
                        </dd>
                      </div>
                    </dl>

                    <ul className="mt-4 space-y-2 text-[13.5px] leading-5 text-slate-700">
                      {vehicle.highlights.map((hl) => (
                        <li key={hl} className="flex items-start gap-2">
                          <Check
                            size={15}
                            className="mt-0.5 shrink-0 text-brand-deep"
                            aria-hidden="true"
                          />
                          <span>{hl}</span>
                        </li>
                      ))}
                    </ul>

                    {/* Best-for Thailand route badges */}
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {vehicle.bestForRoutes.map((route) => (
                        <span
                          key={route}
                          className="rounded-full bg-brand-wash px-2.5 py-1 text-[11.5px] font-bold text-brand-deep"
                        >
                          {route}
                        </span>
                      ))}
                    </div>

                    <div className="mt-auto pt-5">
                      <Link
                        href={vehicle.bookHref}
                        className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-[14.5px] font-black text-ink transition hover:bg-brand-hover"
                      >
                        Book {vehicle.title.split(" (")[0]}
                        <ArrowRight size={16} aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Full-Width Capacity & Luggage Fit Comparison Matrix */}
      <section id="capacity-matrix" className="bg-canvas py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              Side-by-Side Specs
            </p>
            <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[36px]">
              Capacity &amp; Luggage Fit Comparison Matrix
            </h2>
            <p className="mt-2.5 text-[15px] leading-7 text-slate-600">
              Exact interior limits verified on full-size 28-inch checked suitcases, cabin carry-ons,
              folded strollers, and hard-case golf travel bags—so you never get surprised at the
              airport curb.
            </p>
          </div>

          <div className="mt-8 overflow-hidden rounded-[24px] border border-slate-200/90 bg-white shadow-[0_6px_26px_rgba(33,23,38,.05)]">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-navy text-[12px] font-extrabold uppercase tracking-wider text-white">
                    <th scope="col" className="px-5 py-4">Vehicle Class</th>
                    <th scope="col" className="px-4 py-4">
                      <span className="inline-flex items-center gap-1.5">
                        <Users size={14} aria-hidden="true" /> Pax
                      </span>
                    </th>
                    <th scope="col" className="px-4 py-4">
                      <span className="inline-flex items-center gap-1.5">
                        <Luggage size={14} aria-hidden="true" /> 28&quot; Bags
                      </span>
                    </th>
                    <th scope="col" className="px-4 py-4">
                      <span className="inline-flex items-center gap-1.5">
                        <Briefcase size={14} aria-hidden="true" /> Carry-On
                      </span>
                    </th>
                    <th scope="col" className="px-4 py-4">
                      <span className="inline-flex items-center gap-1.5">
                        <Baby size={14} aria-hidden="true" /> Strollers
                      </span>
                    </th>
                    <th scope="col" className="px-4 py-4">
                      <span className="inline-flex items-center gap-1.5">
                        <Flag size={14} aria-hidden="true" /> Golf Bags
                      </span>
                    </th>
                    <th scope="col" className="px-4 py-4">Best For Thailand Routes</th>
                    <th scope="col" className="px-5 py-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 text-[14px]">
                  {FLEET_CLASSES.map((v) => {
                    const fits = fitsRequirements(v, passengers, suitcases, golfBags);
                    return (
                      <tr
                        key={v.id}
                        className={`transition ${
                          fits ? "bg-white hover:bg-brand-wash/40" : "bg-slate-50/80 text-slate-500"
                        }`}
                      >
                        <th scope="row" className="px-5 py-4 font-normal">
                          <div className="flex items-center gap-3.5">
                            <Image
                              src={v.image}
                              alt={v.title}
                              width={64}
                              height={44}
                              unoptimized
                              className="h-11 w-16 shrink-0 rounded-lg bg-canvas object-contain p-1"
                            />
                            <div>
                              <p className="font-extrabold text-plum">{v.title}</p>
                              <p className="text-[12px] text-slate-500">{v.models}</p>
                            </div>
                          </div>
                        </th>
                        <td className="px-4 py-4 font-black text-plum">{v.passengers}</td>
                        <td className="px-4 py-4 font-black text-plum">{v.largeSuitcases28}</td>
                        <td className="px-4 py-4 font-bold text-slate-700">{v.carryOns}</td>
                        <td className="px-4 py-4 font-bold text-slate-700">{v.strollers}</td>
                        <td className="px-4 py-4 font-bold text-slate-700">
                          {v.golfBags > 0 ? v.golfBags : "Not ideal"}
                        </td>
                        <td className="px-4 py-4 text-[13px] text-slate-600">
                          {v.bestForRoutes.slice(0, 2).join(" · ")}
                        </td>
                        <td className="px-5 py-4 text-right">
                          <Link
                            href={v.bookHref}
                            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 text-[13px] font-black transition ${
                              fits
                                ? "bg-brand text-ink hover:bg-brand-hover"
                                : "border border-slate-300 bg-white text-slate-700 hover:border-brand"
                            }`}
                          >
                            Book
                            <ArrowRight size={14} aria-hidden="true" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
