"use client";

import { Building2, CheckCircle2, Eye, EyeOff, Store } from "lucide-react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import Link from "next/link";
import { useState } from "react";
import { useTurnstile } from "@/components/use-turnstile";
import type { PartnerCategory } from "@/lib/partner-hub-rules";

const CATEGORY_OPTIONS: { value: PartnerCategory; label: string; hint: string; Icon: typeof Building2 }[] = [
  { value: "hotel", label: "Hotel", hint: "Hotels, resorts, villas, and hostels", Icon: Building2 },
  { value: "store", label: "Store", hint: "Local shops, tour desks, and retail partners", Icon: Store },
];

type FieldErrors = Partial<
  Record<"businessName" | "contactName" | "email" | "phone" | "address" | "category" | "password" | "agree", string>
>;

/** Partner Hub application form on waydidi.com/partners -> POST /api/partner-hub/apply. */
export function PartnerApplyForm({ initialCategory = "hotel" }: { initialCategory?: PartnerCategory }) {
  const [f, setF] = useState({
    businessName: "",
    contactName: "",
    email: "",
    phone: "",
    address: "",
    password: "",
    category: initialCategory as PartnerCategory,
    agree: false,
    company: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [applicationId, setApplicationId] = useState<string | null>(null);
  const turnstile = useTurnstile("partner-hub-apply");

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const val = e.target instanceof HTMLInputElement && e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setF((prev) => ({ ...prev, [k]: val }));
    if (k in fieldErrors) {
      setFieldErrors((prev) => ({ ...prev, [k]: undefined }));
    }
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setFieldErrors({});
    try {
      const turnstileToken = await turnstile.getToken();
      const response = await fetch("/api/partner-hub/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessName: f.businessName,
          contactName: f.contactName,
          email: f.email,
          phone: f.phone,
          address: f.address,
          category: f.category,
          ...(f.password ? { password: f.password } : {}),
          agree: f.agree,
          turnstileToken,
          company: f.company,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        applicationId?: string;
        error?: string;
        fieldErrors?: FieldErrors;
      };
      if (!response.ok) {
        setError(data.error ?? "Could not submit your application. Please try again.");
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
      } else {
        setApplicationId(data.applicationId ?? "submitted");
      }
    } catch {
      setError("Could not send your application. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (applicationId) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-card bg-white p-7 text-center shadow-[0_6px_24px_rgba(33,23,38,.08)]"
      >
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-success-soft text-success">
          <CheckCircle2 size={28} aria-hidden="true" />
        </span>
        <h3 className="mt-4 text-[22px] font-black tracking-[-.02em] text-plum">Application received</h3>
        <p className="mx-auto mt-2 max-w-md text-[15px] leading-6 text-slate-600">
          Our partnerships team reviews every Hotel and Store application manually and replies within 1 business day.
          Once approved, sign in with <strong className="text-plum">{f.email}</strong> and your Partner Hub password.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/partner/sign-in"
            className="inline-flex min-h-tap items-center justify-center rounded-full bg-brand px-6 text-[15px] font-bold text-ink transition hover:bg-brand-hover"
          >
            Partner sign in
          </Link>
        </div>
      </div>
    );
  }

  const inputCls =
    "min-h-tap w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 text-[16px] text-plum outline-none transition focus:border-brand-deep focus:bg-white focus:ring-2 focus:ring-brand/25";
  const labelCls = "grid gap-1.5 text-[14px] font-bold text-plum";

  return (
    <form
      onSubmit={submit}
      noValidate
      className="grid gap-4 rounded-card bg-white p-5 shadow-[0_6px_24px_rgba(33,23,38,.08)] sm:grid-cols-2 sm:p-8"
    >
      {turnstile.widget}

      <fieldset className="sm:col-span-2">
        <legend className="text-[14px] font-bold text-plum">Business category</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {CATEGORY_OPTIONS.map(({ value, label, hint, Icon }) => {
            const active = f.category === value;
            return (
              <label
                key={value}
                className={`flex min-h-tap cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 transition ${
                  active
                    ? "border-brand bg-brand-wash text-plum"
                    : "border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300"
                }`}
              >
                <input
                  type="radio"
                  name="category"
                  value={value}
                  checked={active}
                  onChange={() => setF((prev) => ({ ...prev, category: value }))}
                  className="sr-only"
                />
                <span
                  className={`grid size-10 shrink-0 place-items-center rounded-full ${
                    active ? "bg-brand text-ink" : "bg-white text-slate-600"
                  }`}
                >
                  <Icon size={20} aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[15px] font-bold text-plum">{label}</span>
                  <span className="block text-[13px] text-slate-600">{hint}</span>
                </span>
              </label>
            );
          })}
        </div>
        {fieldErrors.category && (
          <p role="alert" className="mt-1.5 text-[13px] font-semibold text-danger">
            {fieldErrors.category}
          </p>
        )}
      </fieldset>

      <label className={labelCls}>
        Business name
        <input
          required
          value={f.businessName}
          onChange={set("businessName")}
          maxLength={120}
          className={inputCls}
          placeholder="e.g. Andaman Bay Hotel"
        />
        {fieldErrors.businessName && (
          <span role="alert" className="text-[13px] font-semibold text-danger">
            {fieldErrors.businessName}
          </span>
        )}
      </label>

      <label className={labelCls}>
        Contact name
        <input
          required
          value={f.contactName}
          onChange={set("contactName")}
          maxLength={80}
          className={inputCls}
          placeholder="e.g. Nattapong S."
        />
        {fieldErrors.contactName && (
          <span role="alert" className="text-[13px] font-semibold text-danger">
            {fieldErrors.contactName}
          </span>
        )}
      </label>

      <label className={labelCls}>
        Work email
        <input
          required
          type="email"
          autoComplete="email"
          value={f.email}
          onChange={set("email")}
          maxLength={254}
          className={inputCls}
          placeholder="frontdesk@hotel.com"
        />
        {fieldErrors.email && (
          <span role="alert" className="text-[13px] font-semibold text-danger">
            {fieldErrors.email}
          </span>
        )}
      </label>

      <label className={labelCls}>
        Phone number
        <input
          required
          type="tel"
          autoComplete="tel"
          value={f.phone}
          onChange={set("phone")}
          maxLength={20}
          className={inputCls}
          placeholder="+66 81 234 5678"
        />
        {fieldErrors.phone && (
          <span role="alert" className="text-[13px] font-semibold text-danger">
            {fieldErrors.phone}
          </span>
        )}
      </label>

      <label className={`${labelCls} sm:col-span-2`}>
        Business address
        <textarea
          required
          value={f.address}
          onChange={set("address")}
          maxLength={300}
          rows={2}
          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-[16px] font-normal text-plum outline-none transition focus:border-brand-deep focus:bg-white focus:ring-2 focus:ring-brand/25"
          placeholder="Street address, district, province, Thailand"
        />
        {fieldErrors.address && (
          <span role="alert" className="text-[13px] font-semibold text-danger">
            {fieldErrors.address}
          </span>
        )}
      </label>

      <label className={`${labelCls} sm:col-span-2`}>
        Partner Hub password
        <span className="relative flex items-center">
          <input
            required
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            value={f.password}
            onChange={set("password")}
            minLength={8}
            maxLength={200}
            className={`${inputCls} pr-11`}
            placeholder="At least 8 characters (used to sign in once approved)"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute right-2 grid size-8 place-items-center rounded-md text-slate-500 transition hover:text-plum"
          >
            {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
          </button>
        </span>
        {fieldErrors.password && (
          <span role="alert" className="text-[13px] font-semibold text-danger">
            {fieldErrors.password}
          </span>
        )}
      </label>

      {/* Honeypot for bots: hidden from people */}
      <input
        tabIndex={-1}
        autoComplete="off"
        value={f.company}
        onChange={set("company")}
        aria-hidden="true"
        className="absolute -left-[9999px] h-0 w-0 opacity-0"
        name="company"
      />

      <label className="flex items-start gap-2.5 text-[14px] leading-6 text-slate-700 sm:col-span-2">
        <input
          type="checkbox"
          required
          checked={f.agree}
          onChange={set("agree")}
          className="mt-1 size-4 shrink-0 accent-brand"
        />
        <span>
          I agree to the Waydidi partner terms below: commission is earned on completed rides only, no self-bookings,
          and no paid search ads using the Waydidi name.
        </span>
      </label>
      {fieldErrors.agree && (
        <p role="alert" className="text-[13px] font-semibold text-danger sm:col-span-2">
          {fieldErrors.agree}
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-lg bg-danger-soft px-4 py-3 text-[14px] font-semibold text-danger sm:col-span-2">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-brand px-6 text-[16px] font-bold text-ink transition hover:bg-brand-hover disabled:opacity-60 sm:col-span-2"
      >
        {busy && <FadeArc className="size-[18px] text-current" aria-hidden="true" />}
        {busy ? "Submitting application…" : "Become our partner"}
      </button>
    </form>
  );
}
