"use client";

import { MapPin } from "lucide-react";
import { useState } from "react";

type Region = {
  id: string;
  label: string;
  routes: { from: string; to: string; tag: string }[];
};

const REGIONS: Region[] = [
  {
    id: "bangkok",
    label: "Bangkok & Central",
    routes: [
      { from: "Suvarnabhumi (BKK)", to: "Bangkok City Hotels", tag: "Airport" },
      { from: "Don Mueang (DMK)", to: "Sukhumvit / Silom", tag: "Airport" },
      { from: "Bangkok", to: "Pattaya & Jomtien", tag: "City-to-city" },
      { from: "Bangkok", to: "Hua Hin & Cha-am", tag: "City-to-city" },
      { from: "Bangkok", to: "Ayutthaya Day Trip", tag: "Day trip" },
      { from: "Bangkok", to: "Kanchanaburi", tag: "Day trip" },
    ],
  },
  {
    id: "phuket",
    label: "Phuket & Andaman",
    routes: [
      { from: "Phuket Airport (HKT)", to: "Patong / Kata / Karon", tag: "Airport" },
      { from: "Phuket Airport (HKT)", to: "Bang Tao / Laguna", tag: "Airport" },
      { from: "Phuket", to: "Khao Lak (Phang-Nga)", tag: "City-to-city" },
      { from: "Phuket", to: "Krabi / Ao Nang", tag: "City-to-city" },
      { from: "Phuket", to: "Rassada Pier", tag: "Pier transfer" },
      { from: "Phuket", to: "Hourly Island Driver", tag: "Hourly" },
    ],
  },
  {
    id: "islands",
    label: "Krabi & Islands",
    routes: [
      { from: "Krabi Airport (KBV)", to: "Ao Nang / Railay Pier", tag: "Airport" },
      { from: "Krabi", to: "Koh Lanta", tag: "Island" },
      { from: "Bangkok / BKK", to: "Koh Chang (Ao Thammachat Pier)", tag: "Island" },
      { from: "Bangkok / BKK", to: "Koh Kood (Laem Sok Pier)", tag: "Island" },
      { from: "Trat Airport", to: "Koh Chang Hotels", tag: "Airport" },
      { from: "Surat Thani", to: "Donsak Pier (Koh Samui)", tag: "Pier transfer" },
    ],
  },
  {
    id: "north",
    label: "Chiang Mai & North",
    routes: [
      { from: "Chiang Mai Airport (CNX)", to: "Old City & Nimman", tag: "Airport" },
      { from: "Chiang Mai", to: "Chiang Rai", tag: "City-to-city" },
      { from: "Chiang Mai", to: "Pai", tag: "City-to-city" },
      { from: "Chiang Mai", to: "Doi Inthanon Day Trip", tag: "Day trip" },
      { from: "Chiang Mai", to: "Hourly Private Driver", tag: "Hourly" },
      { from: "Chiang Rai", to: "Golden Triangle", tag: "Day trip" },
    ],
  },
];

export function ThailandRoutesTabs() {
  const [activeId, setActiveId] = useState(REGIONS[0].id);
  const current = REGIONS.find((r) => r.id === activeId) ?? REGIONS[0];

  return (
    <div>
      <div role="tablist" aria-label="Thailand regions" className="flex flex-wrap gap-2">
        {REGIONS.map((region) => {
          const active = region.id === current.id;
          return (
            <button
              key={region.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveId(region.id)}
              className={`min-h-tap rounded-full px-4 text-[14px] font-bold transition ${
                active
                  ? "bg-brand text-ink shadow-xs"
                  : "bg-white text-plum ring-1 ring-slate-200 hover:bg-brand-wash"
              }`}
            >
              {region.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {current.routes.map((route) => (
          <div
            key={`${route.from}-${route.to}`}
            className="flex items-start justify-between gap-3 rounded-2xl bg-white p-4 shadow-[0_1px_4px_rgba(33,23,38,.05)]"
          >
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[15px] font-bold text-plum">
                <MapPin size={15} className="shrink-0 text-brand-deep" aria-hidden="true" />
                <span className="truncate">{route.from}</span>
              </p>
              <p className="mt-0.5 pl-5 text-[14px] text-slate-600">→ {route.to}</p>
            </div>
            <span className="shrink-0 rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-brand-deep">
              {route.tag}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
