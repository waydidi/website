"use client";

import {
  BatteryCharging,
  Check,
  Droplets,
  Languages,
  Leaf,
  Music,
  Signpost,
  Sparkles,
  Thermometer,
  VolumeX,
} from "lucide-react";
import {
  AC_TEMPERATURE_OPTIONS,
  AMENITY_OPTIONS,
  ATMOSPHERE_OPTIONS,
  countSelectedPreferences,
  formatChauffeurPreferencesThai,
  type AcTemperature,
  type ChauffeurAmenity,
  type ChauffeurPreferences,
  type RideAtmosphere,
} from "@/lib/chauffeur-preferences";

const chipBase =
  "inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-[13.5px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep";

export function ChauffeurPreferencesPanel({
  value,
  pickupSign = "",
  onChange,
}: {
  value: ChauffeurPreferences;
  pickupSign?: string;
  onChange: (next: ChauffeurPreferences) => void;
}) {
  const effectiveSign = value.airportNameSign || pickupSign;
  const effectiveValue: ChauffeurPreferences = {
    ...value,
    airportNameSign: value.airportNameSign,
  };
  const selectedCount = countSelectedPreferences(effectiveValue);
  const thaiSummary = formatChauffeurPreferencesThai(effectiveValue);

  const toggleTemperature = (temp: AcTemperature) => {
    onChange({
      ...value,
      acTemperature: value.acTemperature === temp ? null : temp,
    });
  };

  const toggleAtmosphere = (atmosphere: RideAtmosphere) => {
    onChange({
      ...value,
      atmosphere: value.atmosphere === atmosphere ? null : atmosphere,
    });
  };

  const toggleAmenity = (amenity: ChauffeurAmenity) => {
    const exists = value.amenities.includes(amenity);
    onChange({
      ...value,
      amenities: exists
        ? value.amenities.filter((item) => item !== amenity)
        : [...value.amenities, amenity],
    });
  };

  return (
    <div
      data-component="chauffeur-preferences-panel"
      className="rounded-[22px] border border-[#E6E4DF] bg-white p-5 shadow-sm sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-[19px] font-black tracking-[-.02em] text-ink sm:text-[20px]">
            <Sparkles size={19} className="text-brand-deep" aria-hidden="true" />
            In-Car Chauffeur Preferences
          </h2>
          <p className="mt-1 text-[13px] leading-5 text-slate-600">
            Tailor your cabin setup in advance — auto-translated to Thai on your driver&apos;s LINE dispatch card.
          </p>
        </div>
        {selectedCount > 0 && (
          <span className="inline-flex shrink-0 items-center rounded-full bg-brand-soft px-3 py-1 text-[12px] font-bold text-brand-deep">
            {selectedCount} selected
          </span>
        )}
      </div>

      <div className="mt-5 space-y-5">
        {/* 1. AC Temperature */}
        <div>
          <p className="flex items-center gap-1.5 text-[12.5px] font-black uppercase tracking-[.08em] text-slate-500">
            <Thermometer size={14} className="text-brand-deep" aria-hidden="true" />
            AC Temperature
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="AC Temperature">
            {AC_TEMPERATURE_OPTIONS.map((option) => {
              const active = value.acTemperature === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleTemperature(option.value)}
                  className={`${chipBase} ${
                    active
                      ? "border-brand bg-brand-wash text-ink shadow-xs"
                      : "border-[#E0DDD6] bg-[#F8F7F4] text-slate-700 hover:border-brand/60 hover:bg-white"
                  }`}
                >
                  {active && <Check size={14} className="text-brand-deep" strokeWidth={3} aria-hidden="true" />}
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Ride Atmosphere */}
        <div>
          <p className="text-[12.5px] font-black uppercase tracking-[.08em] text-slate-500">
            Ride Atmosphere
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="Ride Atmosphere">
            {ATMOSPHERE_OPTIONS.map((option) => {
              const active = value.atmosphere === option.value;
              const Icon = option.value === "quiet" ? VolumeX : Music;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleAtmosphere(option.value)}
                  className={`${chipBase} ${
                    active
                      ? "border-brand bg-brand-wash text-ink shadow-xs"
                      : "border-[#E0DDD6] bg-[#F8F7F4] text-slate-700 hover:border-brand/60 hover:bg-white"
                  }`}
                >
                  <Icon
                    size={15}
                    className={active ? "text-brand-deep" : "text-slate-500"}
                    aria-hidden="true"
                  />
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Amenities */}
        <div>
          <p className="text-[12.5px] font-black uppercase tracking-[.08em] text-slate-500">
            Complimentary In-Car Amenities
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="In-Car Amenities">
            {AMENITY_OPTIONS.map((option) => {
              const active = value.amenities.includes(option.value);
              const Icon = option.value === "cold_water" ? Droplets : BatteryCharging;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleAmenity(option.value)}
                  className={`${chipBase} ${
                    active
                      ? "border-brand bg-brand-wash text-ink shadow-xs"
                      : "border-[#E0DDD6] bg-[#F8F7F4] text-slate-700 hover:border-brand/60 hover:bg-white"
                  }`}
                >
                  <Icon
                    size={15}
                    className={active ? "text-brand-deep" : "text-slate-500"}
                    aria-hidden="true"
                  />
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 4. EV / Hybrid Vehicle Preferred Eco Badge Toggle */}
        <div className="pt-0.5">
          <button
            type="button"
            role="switch"
            aria-checked={value.evHybridPreferred}
            onClick={() => onChange({ ...value, evHybridPreferred: !value.evHybridPreferred })}
            data-booking-field="evHybridPreferred"
            className={`flex w-full cursor-pointer items-start justify-between gap-3 rounded-2xl border-2 px-4 py-3.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-success ${
              value.evHybridPreferred
                ? "border-emerald-500 bg-success-soft text-ink shadow-xs"
                : "border-[#E6E4DF] bg-[#F8F7F4] text-ink hover:border-emerald-300 hover:bg-white"
            }`}
          >
            <span className="flex items-start gap-3">
              <span
                className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl ${
                  value.evHybridPreferred
                    ? "bg-emerald-600 text-white"
                    : "bg-white text-emerald-700 ring-1 ring-emerald-200"
                }`}
              >
                <Leaf size={18} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <strong className="text-[14.5px] font-black text-ink">
                    EV / Hybrid Vehicle Preferred
                  </strong>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-success">
                    Eco · ESG
                  </span>
                </span>
                <span className="mt-0.5 block text-[12.5px] leading-5 text-slate-600">
                  Prioritize BYD EV, Camry Hybrid, or Alphard Hybrid dispatch at no extra surcharge where available.
                </span>
              </span>
            </span>
            <span
              aria-hidden="true"
              className={`mt-1 inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition ${
                value.evHybridPreferred ? "bg-emerald-600 justify-end" : "bg-slate-300 justify-start"
              }`}
            >
              <span className="size-5 rounded-full bg-white shadow-xs" />
            </span>
          </button>
        </div>

        {/* 5. Custom Airport Name-Sign Text */}
        <div>
          <label
            htmlFor="chauffeur-airport-sign"
            className="flex items-center gap-1.5 text-[12.5px] font-black uppercase tracking-[.08em] text-slate-500"
          >
            <Signpost size={14} className="text-brand-deep" aria-hidden="true" />
            Custom Airport Name-Sign Text (Optional)
          </label>
          <input
            id="chauffeur-airport-sign"
            data-booking-field="airportNameSign"
            type="text"
            maxLength={80}
            value={value.airportNameSign}
            onChange={(event) => onChange({ ...value, airportNameSign: event.target.value })}
            placeholder={
              effectiveSign
                ? `Default: ${effectiveSign}`
                : "e.g. Khun Ananya · Siam Global Ventures"
            }
            className="mt-2 h-14 w-full rounded-xl bg-[#F4F4F2] px-4 text-base text-ink outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-brand-deep"
          />
          {value.airportNameSign.trim() && (
            <div className="mt-2.5 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-cream px-4 py-2.5">
              <span className="text-[11px] font-black uppercase tracking-[.12em] text-brand-deep">
                Arrival Board
              </span>
              <strong className="truncate text-[15px] font-black tracking-tight text-ink">
                {value.airportNameSign.trim()}
              </strong>
            </div>
          )}
        </div>

        {/* 6. Auto-translated Thai driver brief preview */}
        {thaiSummary && (
          <div
            role="status"
            aria-live="polite"
            data-testid="thai-chauffeur-summary"
            className="rounded-2xl border border-brand/25 bg-brand-wash/70 px-4 py-3.5"
          >
            <p className="flex items-center gap-1.5 text-[11.5px] font-black uppercase tracking-[.1em] text-brand-deep">
              <Languages size={14} aria-hidden="true" />
              Auto-translated Thai brief for your chauffeur
            </p>
            <p className="mt-1.5 text-[14px] font-semibold leading-6 text-ink">
              {thaiSummary}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
