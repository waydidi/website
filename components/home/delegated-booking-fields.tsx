"use client";

import { Building2, EyeOff, ShieldCheck, UserCheck } from "lucide-react";
import type {
  DelegatedBookingDetails,
  DelegatedFieldErrors,
} from "@/lib/chauffeur-preferences";

const inputClass = (invalid: boolean) =>
  `h-14 w-full rounded-xl px-4 text-base text-ink outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-brand-deep ${
    invalid ? "bg-danger-soft ring-1 ring-red-300" : "bg-[#F4F4F2]"
  }`;

export function DelegatedBookingFields({
  value,
  errors = {},
  onChange,
}: {
  value: DelegatedBookingDetails;
  errors?: DelegatedFieldErrors;
  onChange: (next: DelegatedBookingDetails) => void;
}) {
  const update = <K extends keyof DelegatedBookingDetails>(
    key: K,
    fieldValue: DelegatedBookingDetails[K],
  ) => {
    onChange({ ...value, [key]: fieldValue });
  };

  return (
    <div
      data-component="delegated-booking-fields"
      className="rounded-[22px] border border-[#E6E4DF] bg-white p-5 shadow-sm sm:p-7"
    >
      <div className="flex items-start justify-between gap-3">
        <label className="flex flex-1 cursor-pointer items-start gap-3.5">
          <input
            type="checkbox"
            checked={value.bookedForOther}
            onChange={(event) => {
              const checked = event.target.checked;
              onChange({
                ...value,
                bookedForOther: checked,
                hidePriceFromPassenger: checked ? value.hidePriceFromPassenger : false,
              });
            }}
            data-booking-field="bookedForOther"
            className="mt-1 size-5 shrink-0 rounded accent-brand"
          />
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-2">
              <strong className="text-[16px] font-black tracking-[-.015em] text-ink sm:text-[17px]">
                Booking for someone else (Executive / Guest / Family)
              </strong>
              {value.bookedForOther && (
                <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-bold text-brand-deep">
                  <UserCheck size={12} aria-hidden="true" />
                  Delegated ride
                </span>
              )}
            </span>
            <span className="mt-1 block text-[13px] leading-5 text-slate-600">
              You receive the booking confirmation and tax receipt; our chauffeur coordinates pickup directly with the riding passenger.
            </span>
          </span>
        </label>
      </div>

      {value.bookedForOther && (
        <div className="mt-4 space-y-3.5 rounded-2xl border border-[#ECEAE4] bg-canvas p-4 sm:p-5">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="delegated-passenger-name"
                className="mb-1.5 block text-[13px] font-bold text-ink"
              >
                Passenger full name
              </label>
              <input
                id="delegated-passenger-name"
                data-booking-field="passengerName"
                type="text"
                autoComplete="name"
                maxLength={120}
                value={value.passengerName}
                onChange={(event) => update("passengerName", event.target.value)}
                placeholder="e.g. Dr. Somchai Nattapong"
                aria-invalid={Boolean(errors.passengerName)}
                className={inputClass(Boolean(errors.passengerName))}
              />
              {errors.passengerName && (
                <p role="alert" className="mt-1.5 text-[13px] font-semibold text-danger">
                  {errors.passengerName}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="delegated-passenger-phone"
                className="mb-1.5 block text-[13px] font-bold text-ink"
              >
                Passenger WhatsApp / Phone
              </label>
              <input
                id="delegated-passenger-phone"
                data-booking-field="passengerPhone"
                type="tel"
                inputMode="tel"
                maxLength={30}
                value={value.passengerPhone}
                onChange={(event) => update("passengerPhone", event.target.value)}
                placeholder="+66 81 234 5678"
                aria-invalid={Boolean(errors.passengerPhone)}
                className={inputClass(Boolean(errors.passengerPhone))}
              />
              {errors.passengerPhone && (
                <p role="alert" className="mt-1.5 text-[13px] font-semibold text-danger">
                  {errors.passengerPhone}
                </p>
              )}
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#E6E4DF] bg-white px-4 py-3.5 text-[14px] text-ink transition hover:border-brand/60">
            <input
              type="checkbox"
              checked={value.hidePriceFromPassenger}
              onChange={(event) => update("hidePriceFromPassenger", event.target.checked)}
              data-booking-field="hidePriceFromPassenger"
              className="mt-0.5 size-5 shrink-0 rounded accent-brand"
            />
            <span className="min-w-0">
              <strong className="flex items-center gap-1.5 font-bold text-ink">
                <EyeOff size={15} className="shrink-0 text-brand-deep" aria-hidden="true" />
                Hide fare price on passenger tracking link
              </strong>
              <span className="mt-0.5 block text-[12.5px] leading-5 text-slate-600">
                The passenger sees live chauffeur location, license plate, and pickup gate — never the trip total or corporate billing rate.
              </span>
            </span>
          </label>
        </div>
      )}

      {/* Optional corporate Cost Center / PO reference */}
      <div className="mt-4 border-t border-[#ECEAE4] pt-4">
        <label
          htmlFor="delegated-cost-center"
          className="flex items-center gap-2 text-[13px] font-bold text-ink"
        >
          <Building2 size={15} className="text-brand-deep" aria-hidden="true" />
          Cost Center / PO Reference
          <span className="font-medium text-slate-500">(optional · for monthly corporate VAT billing)</span>
        </label>
        <input
          id="delegated-cost-center"
          data-booking-field="costCenterCode"
          type="text"
          maxLength={40}
          value={value.costCenterCode}
          onChange={(event) => update("costCenterCode", event.target.value.toUpperCase())}
          placeholder="e.g. CC-BKK-401 or PO-2026-089"
          aria-invalid={Boolean(errors.costCenterCode)}
          className={`mt-2 ${inputClass(Boolean(errors.costCenterCode))} uppercase placeholder:normal-case`}
        />
        {errors.costCenterCode ? (
          <p role="alert" className="mt-1.5 text-[13px] font-semibold text-danger">
            {errors.costCenterCode}
          </p>
        ) : (
          <p className="mt-1.5 flex items-center gap-1.5 text-[12px] text-slate-500">
            <ShieldCheck size={13} className="shrink-0 text-success" aria-hidden="true" />
            Appears on your consolidated monthly Thai tax invoice and CSV accounting export.
          </p>
        )}
      </div>
    </div>
  );
}
