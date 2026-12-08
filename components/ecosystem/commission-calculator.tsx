"use client";

import { Calculator, Sparkles, TrendingUp } from "lucide-react";
import { useState } from "react";
import {
  PARTNER_DEFAULT_COMMISSION_PERCENT,
  PARTNER_DEFAULT_DISCOUNT_PERCENT,
} from "@/lib/partner-hub-rules";

type CommissionCalculatorProps = {
  audience?: "hotel" | "villa";
  defaultMonthlyRides?: number;
  defaultAvgFareThb?: number;
};

type TierId = "starter" | "silver" | "gold";

const TIER_RATES: readonly {
  id: TierId;
  name: string;
  threshold: string;
  label: string;
  percent: number;
}[] = [
  {
    id: "starter",
    name: "Starter",
    threshold: "0–9 lifetime rides",
    label: "Starter · 0–9 lifetime rides",
    percent: PARTNER_DEFAULT_COMMISSION_PERCENT,
  },
  {
    id: "silver",
    name: "Silver",
    threshold: "10–29 lifetime rides",
    label: "Silver · 10–29 lifetime rides",
    percent: PARTNER_DEFAULT_COMMISSION_PERCENT + 2,
  },
  {
    id: "gold",
    name: "Gold",
    threshold: "30+ lifetime rides",
    label: "Gold · 30+ lifetime rides",
    percent: PARTNER_DEFAULT_COMMISSION_PERCENT + 4,
  },
];

export function CommissionCalculator({
  audience = "hotel",
  defaultMonthlyRides = 40,
  defaultAvgFareThb = 1850,
}: CommissionCalculatorProps) {
  const [selectedTierId, setSelectedTierId] = useState<TierId>("starter");
  const [monthlyRides, setMonthlyRides] = useState(defaultMonthlyRides);
  const [avgFareThb, setAvgFareThb] = useState(defaultAvgFareThb);

  const activeTier = TIER_RATES.find((t) => t.id === selectedTierId) ?? TIER_RATES[0];

  const guestDiscountPerRide = Math.round((avgFareThb * PARTNER_DEFAULT_DISCOUNT_PERCENT) / 100);
  const netFarePerRide = avgFareThb - guestDiscountPerRide;
  const commissionPerRide = Math.round((netFarePerRide * activeTier.percent) / 100);
  const monthlyCommission = commissionPerRide * monthlyRides;
  const annualCommission = monthlyCommission * 12;
  const annualGuestSavings = guestDiscountPerRide * monthlyRides * 12;

  return (
    <div className="rounded-[28px] border border-[#E2E6EE] bg-white p-5 shadow-[0_8px_28px_rgba(15,23,42,0.05)] sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-xl">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-[12px] font-bold uppercase tracking-wider text-brand-deep">
            <Calculator size={14} aria-hidden="true" />
            Commission estimator
          </p>
          <h2 className="mt-3 text-[24px] font-bold leading-[1.2] tracking-[-.02em] text-[#15161C] sm:text-[30px]">
            {audience === "hotel"
              ? "Estimate your property’s annual transfer revenue"
              : "See how much your villa portfolio can earn"}
          </h2>
          <p className="mt-2 text-[14.5px] leading-6 text-[#4B5563]">
            Guests save {PARTNER_DEFAULT_DISCOUNT_PERCENT}% with your partner code, while your{" "}
            {audience === "hotel" ? "front desk" : "hosting business"} earns {activeTier.percent}% on every completed
            ride at the {activeTier.name} tier. Tiers unlock permanently from lifetime completed rides.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3.5 py-1.5 text-[13px] font-bold text-emerald-800">
          <TrendingUp size={15} aria-hidden="true" />
          {activeTier.label} · {activeTier.percent}%
        </span>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-5 rounded-[20px] bg-[#F4F6FA] p-5">
          <fieldset>
            <legend className="text-[14px] font-bold text-[#15161C]">
              Partner tier (based on lifetime completed rides)
            </legend>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {TIER_RATES.map((tier) => {
                const selected = tier.id === activeTier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setSelectedTierId(tier.id)}
                    className={`cursor-pointer rounded-xl border px-3 py-2.5 text-left transition ${
                      selected
                        ? "border-brand bg-brand text-ink shadow-xs"
                        : "border-slate-200 bg-white text-[#15161C] hover:border-slate-300"
                    }`}
                  >
                    <span className="flex items-baseline justify-between gap-1 text-[13.5px] font-bold">
                      <span>{tier.name}</span>
                      <span>{tier.percent}%</span>
                    </span>
                    <span
                      className={`mt-0.5 block text-[11.5px] ${
                        selected ? "font-medium text-ink/85" : "text-slate-600"
                      }`}
                    >
                      {tier.threshold}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="calc-rides" className="text-[14px] font-bold text-[#15161C]">
                Expected completed guest transfers per month
              </label>
              <span className="rounded-lg bg-white px-3 py-1 text-[15px] font-extrabold text-brand-deep shadow-xs">
                {monthlyRides} rides
              </span>
            </div>
            <input
              id="calc-rides"
              type="range"
              min={5}
              max={200}
              step={5}
              value={monthlyRides}
              onChange={(e) => setMonthlyRides(Number(e.target.value))}
              className="mt-3 h-2 w-full cursor-pointer accent-brand"
            />
            <div className="mt-1 flex justify-between text-[11.5px] text-[#5B616E]">
              <span>5 / mo (Boutique)</span>
              <span>60 / mo (Resort)</span>
              <span>200 / mo (Group)</span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="calc-fare" className="text-[14px] font-bold text-[#15161C]">
                Average transfer value (THB)
              </label>
              <span className="rounded-lg bg-white px-3 py-1 text-[15px] font-extrabold text-[#15161C] shadow-xs">
                ฿{avgFareThb.toLocaleString("en-US")}
              </span>
            </div>
            <input
              id="calc-fare"
              type="range"
              min={1000}
              max={5500}
              step={150}
              value={avgFareThb}
              onChange={(e) => setAvgFareThb(Number(e.target.value))}
              className="mt-3 h-2 w-full cursor-pointer accent-brand"
            />
            <div className="mt-1 flex justify-between text-[11.5px] text-[#5B616E]">
              <span>฿1,000 (Airport sedan)</span>
              <span>฿2,500 (Intercity SUV)</span>
              <span>฿5,500 (VIP Alphard)</span>
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col justify-between rounded-[20px] bg-[#15161C] p-5 text-white sm:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-semibold uppercase tracking-wider text-white/75">
                Projected annual commission
              </span>
              <Sparkles size={16} className="text-brand" aria-hidden="true" />
            </div>
            <p className="mt-2 text-[36px] font-extrabold leading-none tracking-[-.03em] text-brand sm:text-[42px]">
              ฿{annualCommission.toLocaleString("en-US")}
            </p>
            <p className="mt-2 text-[13px] text-white/80">
              Approx. <strong className="text-white">฿{monthlyCommission.toLocaleString("en-US")}</strong> per month at{" "}
              {activeTier.name} ({activeTier.percent}%)
            </p>
          </div>

          <div className="rounded-[20px] border border-[#E5E9F0] bg-[#FFF8EF] p-4">
            <p className="text-[12px] font-bold uppercase tracking-wider text-brand-deep">Per completed ride</p>
            <p className="mt-1.5 text-[24px] font-extrabold text-[#15161C]">
              ฿{commissionPerRide.toLocaleString("en-US")}
            </p>
            <p className="mt-1 text-[12px] text-[#5B616E]">Paid monthly to Thai bank or invoice credit</p>
          </div>

          <div className="rounded-[20px] border border-[#E5E9F0] bg-[#ECFDF5] p-4">
            <p className="text-[12px] font-bold uppercase tracking-wider text-emerald-800">Annual guest savings</p>
            <p className="mt-1.5 text-[24px] font-extrabold text-[#15161C]">
              ฿{annualGuestSavings.toLocaleString("en-US")}
            </p>
            <p className="mt-1 text-[12px] text-[#4B5563]">
              Built-in {PARTNER_DEFAULT_DISCOUNT_PERCENT}% partner guest discount
            </p>
          </div>
        </div>
      </div>

      <p className="mt-4 text-[12.5px] text-[#5B616E]">
        Illustrative estimate based on Waydidi lifetime cumulative completed-ride tiers (Starter: 0–9 lifetime rides ·{" "}
        {PARTNER_DEFAULT_COMMISSION_PERCENT}%, Silver: 10–29 lifetime rides · {PARTNER_DEFAULT_COMMISSION_PERCENT + 2}%,
        Gold: 30+ lifetime rides · {PARTNER_DEFAULT_COMMISSION_PERCENT + 4}%). Commission is calculated on completed
        rides after guest discount; cancelled or refunded rides earn ฿0.
      </p>
    </div>
  );
}
