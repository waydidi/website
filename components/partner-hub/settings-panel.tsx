"use client";

import { Building2, CheckCircle2, LoaderCircle, Store } from "lucide-react";
import { useEffect, useState } from "react";
import type { PartnerMeDto } from "@/lib/partner-hub";
import type { PartnerCategory } from "@/lib/partner-hub-rules";

type SettingsState = {
  address: string;
  phone: string;
  category: PartnerCategory;
  updatedAt: string;
};

type FieldErrors = Partial<Record<"address" | "phone" | "category", string>>;

const CATEGORIES: { value: PartnerCategory; label: string; hint: string; Icon: typeof Building2 }[] = [
  { value: "hotel", label: "Hotel", hint: "Hotels, resorts, villas, and hostels", Icon: Building2 },
  { value: "store", label: "Store", hint: "Local shops, tour desks, and retail stores", Icon: Store },
];

export function PartnerSettingsPanel({ initialPartner }: { initialPartner: PartnerMeDto }) {
  const [form, setForm] = useState<SettingsState>({
    address: initialPartner.address,
    phone: initialPartner.phone,
    category: initialPartner.category,
    updatedAt: initialPartner.updatedAt,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [savedNotice, setSavedNotice] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/partner-hub/settings", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SettingsState | null) => {
        if (!active || !data) return;
        setForm({
          address: data.address,
          phone: data.phone,
          category: data.category,
          updatedAt: data.updatedAt,
        });
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setFieldErrors({});
    setSavedNotice("");
    try {
      // Strictly send ONLY the allowlisted mutable fields: address, phone, category.
      const res = await fetch("/api/partner-hub/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address: form.address,
          phone: form.phone,
          category: form.category,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<SettingsState> & {
        error?: string;
        fieldErrors?: FieldErrors;
      };
      if (!res.ok) {
        setError(data.error ?? "Could not save settings. Please check your details and try again.");
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
      } else {
        setForm({
          address: data.address ?? form.address,
          phone: data.phone ?? form.phone,
          category: (data.category as PartnerCategory) ?? form.category,
          updatedAt: data.updatedAt ?? new Date().toISOString(),
        });
        setSavedNotice("Settings saved.");
      }
    } catch {
      setError("Network error while saving settings. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-[28px] font-black tracking-[-.03em] text-[var(--ph-text)] sm:text-[32px]">Setting</h1>
        <p className="mt-1 text-[14px] text-[var(--ph-text-muted)]">
          Manage your partner business address, phone number, and category.
        </p>
      </header>

      <form
        onSubmit={onSubmit}
        noValidate
        aria-busy={loading || saving}
        className="space-y-5 rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] p-5 shadow-[var(--ph-shadow)] sm:p-7"
      >
        {/* Address */}
        <label className="grid gap-1.5 text-[14px] font-bold text-[var(--ph-text)]">
          Address
          <textarea
            required
            rows={3}
            maxLength={300}
            value={form.address}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, address: e.target.value }));
              setFieldErrors((prev) => ({ ...prev, address: undefined }));
              setSavedNotice("");
            }}
            className="w-full rounded-xl border border-[var(--ph-border)] bg-[var(--ph-input-bg)] px-3.5 py-3 text-[16px] font-normal text-[var(--ph-text)] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25"
            placeholder="Street address, district, province, Thailand"
          />
          {fieldErrors.address && (
            <span role="alert" className="text-[13px] font-semibold text-danger">
              {fieldErrors.address}
            </span>
          )}
        </label>

        {/* Phone number */}
        <label className="grid gap-1.5 text-[14px] font-bold text-[var(--ph-text)]">
          Phone number
          <input
            required
            type="tel"
            autoComplete="tel"
            maxLength={20}
            value={form.phone}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, phone: e.target.value }));
              setFieldErrors((prev) => ({ ...prev, phone: undefined }));
              setSavedNotice("");
            }}
            className="min-h-tap w-full rounded-xl border border-[var(--ph-border)] bg-[var(--ph-input-bg)] px-3.5 text-[16px] font-normal text-[var(--ph-text)] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25"
            placeholder="+66 81 234 5678"
          />
          {fieldErrors.phone && (
            <span role="alert" className="text-[13px] font-semibold text-danger">
              {fieldErrors.phone}
            </span>
          )}
        </label>

        {/* Category: Hotel | Store */}
        <fieldset>
          <legend className="text-[14px] font-bold text-[var(--ph-text)]">Category</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {CATEGORIES.map(({ value, label, hint, Icon }) => {
              const active = form.category === value;
              return (
                <label
                  key={value}
                  className={`flex min-h-tap cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 transition ${
                    active
                      ? "border-brand bg-[var(--ph-nav-active-bg)]"
                      : "border-[var(--ph-border)] bg-[var(--ph-input-bg)] hover:border-brand/50"
                  }`}
                >
                  <input
                    type="radio"
                    name="category"
                    value={value}
                    checked={active}
                    onChange={() => {
                      setForm((prev) => ({ ...prev, category: value }));
                      setFieldErrors((prev) => ({ ...prev, category: undefined }));
                      setSavedNotice("");
                    }}
                    className="sr-only"
                  />
                  <span
                    className={`grid size-10 shrink-0 place-items-center rounded-full ${
                      active ? "bg-brand text-ink" : "bg-[var(--ph-surface)] text-[var(--ph-text-muted)]"
                    }`}
                  >
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-bold text-[var(--ph-text)]">{label}</span>
                    <span className="block text-[12.5px] text-[var(--ph-text-muted)]">{hint}</span>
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

        {error && (
          <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[14px] font-semibold text-danger">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-7 text-[15px] font-bold text-ink transition hover:bg-brand-hover disabled:opacity-60"
          >
            {saving && <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />}
            {saving ? "Saving…" : "Save changes"}
          </button>

          <span role="status" aria-live="polite" className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-success">
            {savedNotice && (
              <>
                <CheckCircle2 size={16} aria-hidden="true" />
                {savedNotice}
              </>
            )}
          </span>
        </div>
      </form>

      {/* Read-only account details */}
      <section className="rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] p-5 shadow-[var(--ph-shadow)] sm:p-6">
        <h2 className="text-[16px] font-bold text-[var(--ph-text)]">Account details (managed by Waydidi)</h2>
        <dl className="mt-4 grid gap-4 text-[14px] sm:grid-cols-2">
          <div>
            <dt className="text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">Business name</dt>
            <dd className="mt-1 font-semibold text-[var(--ph-text)]">{initialPartner.businessName}</dd>
          </div>
          <div>
            <dt className="text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">Email</dt>
            <dd className="mt-1 font-semibold text-[var(--ph-text)]">{initialPartner.email}</dd>
          </div>
          <div>
            <dt className="text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">Referral code</dt>
            <dd className="mt-1 font-mono font-bold text-[var(--ph-nav-active-text)]">{initialPartner.referralCode}</dd>
          </div>
          <div>
            <dt className="text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">Commission &amp; guest discount</dt>
            <dd className="mt-1 font-semibold text-[var(--ph-text)]">
              {initialPartner.commissionPercent}% commission · {initialPartner.discountPercent}% guest discount
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
