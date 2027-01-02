"use client";

import { useState } from "react";
import {
  Building2,
  CheckCircle2,
  MessageCircle,
  ShieldCheck,
} from "lucide-react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import { WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import type {
  CorporateBillingCycle,
  MonthlyRidesEstimate,
} from "@/lib/modules/corporate";

type FieldErrors = Partial<
  Record<
    | "companyName"
    | "taxId"
    | "contactName"
    | "contactEmail"
    | "contactPhone"
    | "monthlyRidesEstimate"
    | "billingCycle",
    string
  >
>;

type CreatedInquiry = {
  id: string;
  companyName: string;
  taxId: string;
  billingCycle: CorporateBillingCycle;
  status: string;
};

const RIDE_VOLUME_OPTIONS: ReadonlyArray<{
  value: MonthlyRidesEstimate;
  label: string;
  hint: string;
}> = [
  { value: "10-25", label: "10 – 25 rides / mo", hint: "Boutique firms & regional offices" },
  { value: "25-60", label: "25 – 60 rides / mo", hint: "Consulting, legal & embassies" },
  { value: "60-150", label: "60 – 150 rides / mo", hint: "Regional HQs & financial institutions" },
  { value: "150+", label: "150+ rides / mo", hint: "Enterprise & multi-site Thailand teams" },
];

const BILLING_CYCLE_OPTIONS: ReadonlyArray<{
  value: CorporateBillingCycle;
  label: string;
}> = [
  { value: "monthly_net_30", label: "Consolidated Monthly Thai VAT Invoice (Net 30)" },
  { value: "monthly_net_15", label: "Consolidated Monthly Thai VAT Invoice (Net 15)" },
  { value: "biweekly", label: "Bi-weekly Consolidated Statement" },
  { value: "per_ride_card", label: "Corporate Card per Ride + Monthly Tax Summary" },
];

const inputClass =
  "min-h-tap w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-[15.5px] text-plum outline-none transition focus:border-brand-deep focus:bg-white focus:ring-2 focus:ring-brand/25";

export function CorporatePortalForm() {
  const [form, setForm] = useState({
    companyName: "",
    taxId: "",
    contactName: "",
    contactEmail: "",
    contactPhone: "",
    monthlyRidesEstimate: "25-60" as MonthlyRidesEstimate,
    billingCycle: "monthly_net_30" as CorporateBillingCycle,
    hp: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitted, setSubmitted] = useState<CreatedInquiry | null>(null);

  const updateField =
    <K extends keyof typeof form>(key: K) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const value = event.target.value;
      setForm((prev) => ({ ...prev, [key]: value }));
      if (key in fieldErrors) {
        setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
      }
    };

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFieldErrors({});

    try {
      const response = await fetch("/api/corporate/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        inquiry?: CreatedInquiry;
        error?: string;
        fieldErrors?: FieldErrors;
      };

      if (!response.ok || !data.ok || !data.inquiry) {
        setError(data.error ?? "Could not submit your corporate application. Please check the fields below.");
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
        return;
      }

      setSubmitted(data.inquiry);
    } catch {
      setError("Network connection interrupted. Please try submitting again.");
    } finally {
      setBusy(false);
    }
  }

  if (submitted) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-[26px] border border-emerald-200 bg-white p-7 text-center shadow-[0_8px_28px_rgba(33,23,38,.08)] sm:p-10"
      >
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-success-soft text-success">
          <CheckCircle2 size={30} aria-hidden="true" />
        </span>
        <p className="mt-4 text-[12px] font-black uppercase tracking-[.16em] text-success">
          Corporate onboarding received
        </p>
        <h3 className="mt-2 text-[24px] font-black tracking-[-.025em] text-plum">
          Welcome to Waydidi for Business
        </h3>
        <p className="mx-auto mt-2.5 max-w-lg text-[15px] leading-6 text-slate-600">
          Your corporate account application for <strong className="text-plum">{submitted.companyName}</strong>{" "}
          (Tax ID <span className="font-mono font-semibold text-plum">{submitted.taxId}</span>) is now with our
          Bangkok corporate desk. A dedicated account manager will reply within 1 business day with your Net 30
          agreement and Executive Assistant booking setup.
        </p>
        <div className="mx-auto mt-5 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-canvas px-4 py-2 text-[13.5px] font-bold text-plum">
          <span>Reference ID:</span>
          <code className="font-mono text-brand-deep">{submitted.id}</code>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <a
            href={WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-tap items-center gap-2 rounded-full bg-[#16A34A] px-6 text-[14.5px] font-bold text-white transition hover:bg-[#15803D]"
          >
            <MessageCircle size={18} aria-hidden="true" />
            Fast-track via WhatsApp ({WHATSAPP})
          </a>
          <button
            type="button"
            onClick={() => {
              setSubmitted(null);
              setForm({
                companyName: "",
                taxId: "",
                contactName: "",
                contactEmail: "",
                contactPhone: "",
                monthlyRidesEstimate: "25-60",
                billingCycle: "monthly_net_30",
                hp: "",
              });
            }}
            className="inline-flex min-h-tap items-center rounded-full border border-slate-200 bg-white px-5 text-[14px] font-bold text-plum transition hover:bg-canvas"
          >
            Submit another entity
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="relative grid gap-4 rounded-[26px] border border-[#E6E4DF] bg-white p-5 shadow-[0_8px_28px_rgba(33,23,38,.07)] sm:grid-cols-2 sm:p-8"
    >
      <div className="sm:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand-deep">
              <Building2 size={20} aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-[18px] font-black tracking-[-.02em] text-plum">
                Corporate Account Application
              </h3>
              <p className="text-[13px] text-slate-600">
                No setup fees or minimum monthly spend commitments.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-[12px] font-bold text-success">
            <ShieldCheck size={14} aria-hidden="true" />
            Thai VAT ภ.พ. 20 Ready
          </span>
        </div>
      </div>

      <label className="grid gap-1.5 text-[14px] font-bold text-plum">
        Legal company / organization name
        <input
          required
          type="text"
          autoComplete="organization"
          maxLength={160}
          value={form.companyName}
          onChange={updateField("companyName")}
          placeholder="e.g. Siam Regional Holdings Co., Ltd."
          aria-invalid={Boolean(fieldErrors.companyName)}
          className={inputClass}
        />
        {fieldErrors.companyName && (
          <span role="alert" className="text-[13px] font-semibold text-danger">
            {fieldErrors.companyName}
          </span>
        )}
      </label>

      <label className="grid gap-1.5 text-[14px] font-bold text-plum">
        Thai 13-digit Tax ID (เลขประจำตัวผู้เสียภาษี)
        <input
          required
          type="text"
          inputMode="numeric"
          maxLength={17}
          value={form.taxId}
          onChange={updateField("taxId")}
          placeholder="0105561234567"
          aria-invalid={Boolean(fieldErrors.taxId)}
          className={`${inputClass} font-mono`}
        />
        {fieldErrors.taxId && (
          <span role="alert" className="text-[13px] font-semibold text-danger">
            {fieldErrors.taxId}
          </span>
        )}
      </label>

      <label className="grid gap-1.5 text-[14px] font-bold text-plum">
        Primary contact full name
        <input
          required
          type="text"
          autoComplete="name"
          maxLength={100}
          value={form.contactName}
          onChange={updateField("contactName")}
          placeholder="e.g. Pimchanok Rattanakul (EA / Office Manager)"
          aria-invalid={Boolean(fieldErrors.contactName)}
          className={inputClass}
        />
        {fieldErrors.contactName && (
          <span role="alert" className="text-[13px] font-semibold text-danger">
            {fieldErrors.contactName}
          </span>
        )}
      </label>

      <label className="grid gap-1.5 text-[14px] font-bold text-plum">
        Corporate email
        <input
          required
          type="email"
          autoComplete="email"
          maxLength={254}
          value={form.contactEmail}
          onChange={updateField("contactEmail")}
          placeholder="travel@company.co.th"
          aria-invalid={Boolean(fieldErrors.contactEmail)}
          className={inputClass}
        />
        {fieldErrors.contactEmail && (
          <span role="alert" className="text-[13px] font-semibold text-danger">
            {fieldErrors.contactEmail}
          </span>
        )}
      </label>

      <label className="grid gap-1.5 text-[14px] font-bold text-plum">
        Direct phone / WhatsApp
        <input
          required
          type="tel"
          autoComplete="tel"
          maxLength={30}
          value={form.contactPhone}
          onChange={updateField("contactPhone")}
          placeholder="+66 2 123 4567 or +66 81 234 5678"
          aria-invalid={Boolean(fieldErrors.contactPhone)}
          className={inputClass}
        />
        {fieldErrors.contactPhone && (
          <span role="alert" className="text-[13px] font-semibold text-danger">
            {fieldErrors.contactPhone}
          </span>
        )}
      </label>

      <label className="grid gap-1.5 text-[14px] font-bold text-plum">
        Preferred billing cycle
        <select
          value={form.billingCycle}
          onChange={updateField("billingCycle")}
          className={inputClass}
        >
          {BILLING_CYCLE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <fieldset className="sm:col-span-2">
        <legend className="text-[14px] font-bold text-plum">Estimated monthly rides</legend>
        <div className="mt-2 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {RIDE_VOLUME_OPTIONS.map((option) => {
            const active = form.monthlyRidesEstimate === option.value;
            return (
              <label
                key={option.value}
                className={`flex cursor-pointer flex-col rounded-xl border-2 px-3.5 py-3 transition ${
                  active
                    ? "border-brand bg-brand-wash text-plum"
                    : "border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300"
                }`}
              >
                <input
                  type="radio"
                  name="monthlyRidesEstimate"
                  value={option.value}
                  checked={active}
                  onChange={() =>
                    setForm((prev) => ({
                      ...prev,
                      monthlyRidesEstimate: option.value,
                    }))
                  }
                  className="sr-only"
                />
                <span className="text-[14.5px] font-black text-plum">{option.label}</span>
                <span className="mt-0.5 text-[12px] leading-4 text-slate-600">{option.hint}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {/* Honeypot field hidden from human users */}
      <input
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        name="hp"
        value={form.hp}
        onChange={updateField("hp")}
        className="pointer-events-none absolute -left-[9999px] h-0 w-0 opacity-0"
      />

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-danger-soft px-4 py-3 text-[14px] font-semibold text-danger sm:col-span-2"
        >
          {error}
        </p>
      )}

      <div className="flex flex-col gap-3 pt-1 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[12.5px] leading-5 text-slate-500">
          Reviewed directly by Waydidi&apos;s Bangkok Corporate Desk · Onboarding completed within 24 hours.
        </p>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex min-h-[52px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full bg-brand px-8 text-[15.5px] font-black text-ink shadow-[0_6px_20px_rgba(255,138,5,0.28)] transition hover:bg-brand-hover disabled:opacity-60"
        >
          {busy && <FadeArc className="size-[18px] text-current" aria-hidden="true" />}
          {busy ? "Submitting inquiry…" : "Request Corporate Account"}
        </button>
      </div>
    </form>
  );
}
