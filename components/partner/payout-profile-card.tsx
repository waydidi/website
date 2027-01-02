"use client";

import { Building2, CheckCircle2, CreditCard, Globe, ShieldCheck, Wallet } from "lucide-react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import { useEffect, useState, type FormEvent } from "react";

export type PayoutMethod = "promptpay" | "thai_bank" | "wise";
export type WhtEntityType = "thai_individual" | "thai_company" | "foreign_no_wht";

export type PayoutProfileDto = {
  configured: boolean;
  method: PayoutMethod;
  accountName: string;
  bankName: string | null;
  accountNumberMasked: string;
  whtEntityType: WhtEntityType;
  defaultWhtBps: number;
  taxIdMasked: string | null;
  minPayoutThb: number;
  updatedAt: string | null;
};

const THAI_BANKS = [
  { code: "KBANK", label: "Kasikornbank (KBANK)" },
  { code: "SCB", label: "Siam Commercial Bank (SCB)" },
  { code: "BBL", label: "Bangkok Bank (BBL)" },
  { code: "KTB", label: "Krungthai Bank (KTB)" },
  { code: "BAY", label: "Krungsri (BAY)" },
  { code: "TTB", label: "ttb (TMBThanachart)" },
  { code: "GSB", label: "Government Savings Bank (GSB)" },
  { code: "OTHER", label: "Other Thai bank" },
] as const;

const KNOWN_BANK_CODES = new Set<string>(THAI_BANKS.filter((b) => b.code !== "OTHER").map((b) => b.code));

const METHOD_OPTIONS: readonly {
  id: PayoutMethod;
  label: string;
  sublabel: string;
  Icon: typeof Wallet;
}[] = [
  { id: "promptpay", label: "PromptPay", sublabel: "Thai mobile or Tax ID", Icon: Wallet },
  { id: "thai_bank", label: "Thai Bank Transfer", sublabel: "Local THB bank account", Icon: Building2 },
  { id: "wise", label: "Wise", sublabel: "International transfer", Icon: Globe },
];

const WHT_ENTITY_OPTIONS: readonly {
  id: WhtEntityType;
  label: string;
  badge: string;
  shortSummary: string;
}[] = [
  {
    id: "thai_individual",
    label: "Thai Individual",
    badge: "3% WHT · PND.3",
    shortSummary: "Thai Individual 3% WHT",
  },
  {
    id: "thai_company",
    label: "Thai Company",
    badge: "3% WHT · PND.53",
    shortSummary: "Thai Company 3% WHT",
  },
  {
    id: "foreign_no_wht",
    label: "Foreign / Non-Thai",
    badge: "0% WHT",
    shortSummary: "Foreign 0% WHT",
  },
];

const THRESHOLD_PRESETS = [1000, 2000, 5000] as const;

function methodSummaryLabel(method: PayoutMethod, bankName: string | null): string {
  if (method === "thai_bank") return bankName?.trim() ? `Thai Bank (${bankName.trim()})` : "Thai Bank";
  if (method === "wise") return "Wise";
  return "PromptPay";
}

function entitySummaryLabel(entity: WhtEntityType, bps: number): string {
  const found = WHT_ENTITY_OPTIONS.find((e) => e.id === entity);
  if (found) return found.shortSummary;
  return `${bps / 100}% WHT`;
}

export function PayoutProfileCard({
  endpoint,
  theme = "light",
}: {
  endpoint: string;
  theme?: "light" | "partner-hub";
}) {
  const isHub = theme === "partner-hub";

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<PayoutProfileDto | null>(null);
  const [method, setMethod] = useState<PayoutMethod>("promptpay");
  const [accountName, setAccountName] = useState("");
  const [bankSelect, setBankSelect] = useState("KBANK");
  const [customBankName, setCustomBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [whtEntityType, setWhtEntityType] = useState<WhtEntityType>("thai_individual");
  const [taxId, setTaxId] = useState("");
  const [minPayoutThb, setMinPayoutThb] = useState<number>(1000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    fetch(endpoint, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; profile?: PayoutProfileDto } | null) => {
        if (!active) return;
        const p = data?.profile;
        if (p) {
          setProfile(p);
          setMethod(p.method);
          setAccountName(p.accountName || "");
          if (p.bankName) {
            if (KNOWN_BANK_CODES.has(p.bankName.toUpperCase())) {
              setBankSelect(p.bankName.toUpperCase());
              setCustomBankName("");
            } else {
              setBankSelect("OTHER");
              setCustomBankName(p.bankName);
            }
          }
          setWhtEntityType(p.whtEntityType);
          setMinPayoutThb(p.minPayoutThb || 1000);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [endpoint]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    setNotice("");

    const cleanName = accountName.trim();
    const cleanAccount = accountNumber.trim();
    const cleanTaxId = taxId.trim();
    const resolvedBankName =
      method === "thai_bank"
        ? bankSelect === "OTHER"
          ? customBankName.trim()
          : bankSelect
        : undefined;

    if (!cleanName) {
      setError("Enter the account holder or company name.");
      return;
    }
    if (method === "thai_bank" && !resolvedBankName) {
      setError("Choose or enter your Thai bank name.");
      return;
    }
    if (!profile?.configured && !cleanAccount) {
      setError(
        method === "wise"
          ? "Enter your Wise email or account details."
          : method === "thai_bank"
            ? "Enter your bank account number."
            : "Enter your PromptPay number.",
      );
      return;
    }
    if (cleanTaxId && whtEntityType !== "foreign_no_wht" && !/^\d{13}$/.test(cleanTaxId.replace(/[\s-]/g, ""))) {
      setError("Thai Tax ID should be 13 digits (or leave blank if unchanged).");
      return;
    }

    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        method,
        accountName: cleanName,
        whtEntityType,
        minPayoutThb,
      };
      if (resolvedBankName) payload.bankName = resolvedBankName;
      if (cleanAccount) payload.accountNumber = cleanAccount;
      if (cleanTaxId) payload.taxId = cleanTaxId.replace(/[\s-]/g, "");

      const res = await fetch(endpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const out = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        profile?: PayoutProfileDto;
        error?: string;
      };
      if (!res.ok || out.ok === false) {
        throw new Error(out.error ?? "Could not save payout details. Please try again.");
      }
      if (out.profile) {
        setProfile(out.profile);
        setMethod(out.profile.method);
        setAccountName(out.profile.accountName || cleanName);
        setWhtEntityType(out.profile.whtEntityType);
        setMinPayoutThb(out.profile.minPayoutThb || minPayoutThb);
      }
      setAccountNumber("");
      setTaxId("");
      setNotice("Payout & tax profile saved securely.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save payout details.");
    } finally {
      setBusy(false);
    }
  }

  const cardClass = isHub
    ? "min-w-0 rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] p-5 shadow-[var(--ph-shadow)] sm:p-7"
    : "min-w-0 rounded-2xl bg-white p-4 shadow-[0_2px_12px_rgba(33,23,38,.06)] sm:p-5";
  const headingClass = isHub ? "text-[17px] font-bold text-[var(--ph-text)]" : "text-[18px] font-bold text-plum";
  const mutedClass = isHub ? "text-[var(--ph-text-muted)]" : "text-slate-600";
  const labelClass = isHub
    ? "grid gap-1.5 text-[13.5px] font-bold text-[var(--ph-text)]"
    : "grid gap-1.5 text-[13.5px] font-semibold text-plum";
  const inputClass = isHub
    ? "min-h-tap w-full rounded-xl border border-[var(--ph-border)] bg-[var(--ph-input-bg)] px-3.5 text-[15px] font-normal text-[var(--ph-text)] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25"
    : "h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-[15px] font-normal text-plum outline-none transition focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/25";
  const unselectedBtnClass = isHub
    ? "border-[var(--ph-border)] bg-[var(--ph-surface-subtle)] text-[var(--ph-text)] hover:border-brand"
    : "border-slate-200 bg-slate-50 text-plum hover:border-slate-300 hover:bg-white";
  const dividerClass = isHub ? "border-[var(--ph-border)]" : "border-slate-100";

  const accountLabel =
    method === "wise"
      ? "Wise email or account"
      : method === "thai_bank"
        ? "Bank account number"
        : "PromptPay number (Thai mobile or 13-digit ID)";
  const accountPlaceholder = profile?.configured && profile.accountNumberMasked
    ? `Saved: ${profile.accountNumberMasked} (leave blank to keep)`
    : method === "wise"
      ? "e.g. payouts@yourhotel.com"
      : method === "thai_bank"
        ? "e.g. 012-3-45678-9"
        : "e.g. 081-234-5678";

  const taxPlaceholder = profile?.taxIdMasked
    ? `Saved: ${profile.taxIdMasked} (leave blank to keep)`
    : whtEntityType === "foreign_no_wht"
      ? "Optional for foreign entities"
      : "13-digit Thai Tax ID / National ID";

  return (
    <section aria-label="Payout and tax profile" data-payout-profile-card="true" className={cardClass}>
      <div className={`flex flex-wrap items-start justify-between gap-3 border-b pb-4 ${dividerClass}`}>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <CreditCard
              size={18}
              className={`shrink-0 ${isHub ? "text-[var(--ph-nav-active-text)]" : "text-brand-deep"}`}
              aria-hidden="true"
            />
            <h2 className={headingClass}>Payout &amp; tax details</h2>
          </div>
          <p className={`mt-1 text-[13.5px] leading-snug ${mutedClass}`}>
            Set where Waydidi sends your monthly commissions and your Thai Withholding Tax (WHT) status.
          </p>
        </div>

        {profile?.configured ? (
          <span
            data-payout-profile-summary="true"
            className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-3 py-1 text-[12px] font-bold text-emerald-700 [[data-partner-theme=dark]_&]:border-emerald-400/40 [[data-partner-theme=dark]_&]:bg-emerald-500/20 [[data-partner-theme=dark]_&]:text-emerald-200"
          >
            <ShieldCheck size={14} className="shrink-0" aria-hidden="true" />
            <span>
              {methodSummaryLabel(profile.method, profile.bankName)} · {profile.accountNumberMasked} ·{" "}
              {entitySummaryLabel(profile.whtEntityType, profile.defaultWhtBps)}
            </span>
          </span>
        ) : !loading ? (
          <span className="inline-flex items-center rounded-full border border-amber-500/35 bg-amber-500/12 px-3 py-1 text-[12px] font-bold text-amber-800 [[data-partner-theme=dark]_&]:border-amber-400/40 [[data-partner-theme=dark]_&]:bg-amber-500/20 [[data-partner-theme=dark]_&]:text-amber-200">
            Not configured yet
          </span>
        ) : null}
      </div>

      {loading ? (
        <div className={`flex items-center gap-2 py-6 text-[14px] ${mutedClass}`}>
          <FadeArc className="size-4" aria-hidden="true" />
          <span>Loading saved payout profile…</span>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {/* Payout method selector */}
          <fieldset>
            <legend className={`text-[13.5px] font-bold ${isHub ? "text-[var(--ph-text)]" : "text-plum"}`}>
              Payout method
            </legend>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {METHOD_OPTIONS.map(({ id, label, sublabel, Icon }) => {
                const active = method === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setMethod(id);
                      setError("");
                    }}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3.5 py-3 text-left transition ${
                      active ? "border-brand bg-brand text-ink shadow-xs" : unselectedBtnClass
                    }`}
                  >
                    <Icon size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block text-[13.5px] font-bold leading-tight">{label}</span>
                      <span
                        className={`mt-0.5 block text-[11.5px] leading-snug ${
                          active ? "font-medium text-ink/80" : mutedClass
                        }`}
                      >
                        {sublabel}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Account holder + Bank selector + Account number */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <label className={`${labelClass} ${method === "thai_bank" ? "" : "sm:col-span-2"}`}>
              Account holder name
              <input
                type="text"
                required
                maxLength={140}
                value={accountName}
                onChange={(e) => {
                  setAccountName(e.target.value);
                  setError("");
                }}
                placeholder="Name matching your bank / PromptPay / Wise account"
                className={inputClass}
              />
            </label>

            {method === "thai_bank" && (
              <label className={labelClass}>
                Thai bank
                <select
                  value={bankSelect}
                  onChange={(e) => setBankSelect(e.target.value)}
                  className={inputClass}
                >
                  {THAI_BANKS.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {method === "thai_bank" && bankSelect === "OTHER" && (
              <label className={`${labelClass} sm:col-span-2`}>
                Bank name
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={customBankName}
                  onChange={(e) => setCustomBankName(e.target.value)}
                  placeholder="Enter your bank name"
                  className={inputClass}
                />
              </label>
            )}

            <label className={`${labelClass} sm:col-span-2`}>
              {accountLabel}
              <input
                type="text"
                required={!profile?.configured}
                maxLength={120}
                value={accountNumber}
                onChange={(e) => {
                  setAccountNumber(e.target.value);
                  setError("");
                }}
                placeholder={accountPlaceholder}
                className={inputClass}
              />
              {profile?.configured && (
                <span className={`text-[12px] font-normal ${mutedClass}`}>
                  Stored encrypted. Leave blank to keep your saved account on file.
                </span>
              )}
            </label>
          </div>

          {/* WHT Entity Selector */}
          <fieldset>
            <legend className={`text-[13.5px] font-bold ${isHub ? "text-[var(--ph-text)]" : "text-plum"}`}>
              Tax &amp; Withholding Tax (WHT) entity
            </legend>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {WHT_ENTITY_OPTIONS.map((opt) => {
                const active = whtEntityType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setWhtEntityType(opt.id);
                      setError("");
                    }}
                    className={`cursor-pointer rounded-xl border px-3 py-2.5 text-left transition ${
                      active ? "border-brand bg-brand text-ink shadow-xs" : unselectedBtnClass
                    }`}
                  >
                    <span className="block text-[13px] font-bold">{opt.label}</span>
                    <span
                      className={`mt-0.5 block text-[11.5px] ${
                        active ? "font-semibold text-ink/85" : mutedClass
                      }`}
                    >
                      {opt.badge}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Thai Tax ID + Min payout threshold */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className={labelClass}>
              <span>
                Thai Tax ID{" "}
                <span className={`font-normal ${mutedClass}`}>
                  {whtEntityType === "foreign_no_wht" ? "(optional)" : "(13 digits for WHT cert)"}
                </span>
              </span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={20}
                value={taxId}
                onChange={(e) => {
                  setTaxId(e.target.value);
                  setError("");
                }}
                placeholder={taxPlaceholder}
                className={inputClass}
              />
            </label>

            <fieldset className="grid content-start gap-1.5">
              <legend className={`text-[13.5px] font-bold ${isHub ? "text-[var(--ph-text)]" : "text-plum"}`}>
                Minimum payout threshold
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {THRESHOLD_PRESETS.map((amount) => {
                  const active = minPayoutThb === amount;
                  return (
                    <button
                      key={amount}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setMinPayoutThb(amount)}
                      className={`h-11 cursor-pointer rounded-xl border text-[13.5px] font-bold transition ${
                        active ? "border-brand bg-brand text-ink shadow-xs" : unselectedBtnClass
                      }`}
                    >
                      ฿{amount.toLocaleString("en-US")}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-red-300/60 bg-red-50 px-3.5 py-2.5 text-[13px] font-semibold text-red-700 [[data-partner-theme=dark]_&]:border-red-400/40 [[data-partner-theme=dark]_&]:bg-red-950/60 [[data-partner-theme=dark]_&]:text-red-200"
            >
              {error}
            </p>
          )}

          <div className={`flex flex-wrap items-center gap-3 border-t pt-4 ${dividerClass}`}>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-tap cursor-pointer items-center justify-center gap-2 rounded-full bg-brand px-6 text-[14.5px] font-bold text-ink transition hover:bg-brand-hover disabled:opacity-60"
            >
              {busy && <FadeArc className="size-[15px] text-current" aria-hidden="true" />}
              <span>{busy ? "Saving…" : profile?.configured ? "Update payout details" : "Save payout details"}</span>
            </button>

            {notice && (
              <span
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-emerald-700 [[data-partner-theme=dark]_&]:text-emerald-300"
              >
                <CheckCircle2 size={15} aria-hidden="true" />
                {notice}
              </span>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
