"use client";

import {
  BadgeCheck,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Gift,
  SearchCheck,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import { useState } from "react";
import { SUPPORT_EMAIL, WHATSAPP_URL } from "@/lib/contact";

export type GiftCardDenominationOption = {
  amountThb: 1000 | 2500 | 5000 | 10000;
  label: string;
  tagline: string;
  idealFor: string;
};

type CreatedGiftCard = {
  id: string;
  code: string;
  amountMinor: number;
  remainingMinor: number;
  amountThb: number;
  remainingThb: number;
  currency: string;
  recipientName: string;
  status: string;
  expiresAt: string;
  createdAt: string;
};

type BalanceLookupResult = {
  valid: boolean;
  redeemable: boolean;
  status: "active" | "pending_payment" | "redeemed" | "void" | "expired" | "invalid";
  codeMasked?: string;
  currency?: string;
  amountThb?: number;
  remainingThb?: number;
  expiresAt?: string;
  message: string;
};

type GiftCardStudioProps = {
  denominations: readonly GiftCardDenominationOption[];
};

const STATUS_STYLE: Record<
  BalanceLookupResult["status"],
  { label: string; badgeCls: string }
> = {
  active: { label: "Active & Redeemable", badgeCls: "bg-emerald-100 text-emerald-800" },
  pending_payment: { label: "Awaiting Payment Confirmation", badgeCls: "bg-amber-100 text-amber-900" },
  redeemed: { label: "Fully Redeemed", badgeCls: "bg-slate-200 text-slate-700" },
  expired: { label: "Expired", badgeCls: "bg-red-100 text-red-800" },
  void: { label: "Voided", badgeCls: "bg-red-100 text-red-800" },
  invalid: { label: "Code Not Found", badgeCls: "bg-red-100 text-red-800" },
};

export function GiftCardStudio({ denominations }: GiftCardStudioProps) {
  const [selectedThb, setSelectedThb] = useState<1000 | 2500 | 5000 | 10000>(2500);
  const [purchaserName, setPurchaserName] = useState("");
  const [purchaserEmail, setPurchaserEmail] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [personalMessage, setPersonalMessage] = useState("");
  const [honeypot, setHoneypot] = useState("");

  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [createdCard, setCreatedCard] = useState<CreatedGiftCard | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Balance & status checker
  const [lookupCode, setLookupCode] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [lookupResult, setLookupResult] = useState<BalanceLookupResult | null>(null);

  const selectedOption =
    denominations.find((d) => d.amountThb === selectedThb) ?? denominations[1] ?? denominations[0];

  async function handlePurchase(e: React.FormEvent) {
    e.preventDefault();
    setCreateBusy(true);
    setCreateError("");
    setFieldErrors({});
    try {
      const response = await fetch("/api/gift-cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          denominationThb: selectedThb,
          purchaserName,
          purchaserEmail,
          recipientName,
          recipientEmail,
          personalMessage,
          company: honeypot,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        giftCard?: CreatedGiftCard;
        error?: string;
        fieldErrors?: Record<string, string>;
      };
      if (!response.ok || !data.giftCard) {
        setCreateError(data.error ?? "Could not create your gift card reservation. Please check the form.");
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
      } else {
        setCreatedCard(data.giftCard);
        setLookupCode(data.giftCard.code);
      }
    } catch {
      setCreateError("Network error while reserving your gift card. Please try again.");
    } finally {
      setCreateBusy(false);
    }
  }

  async function handleValidate(e: React.FormEvent) {
    e.preventDefault();
    setLookupBusy(true);
    setLookupError("");
    setLookupResult(null);
    try {
      const response = await fetch("/api/gift-cards/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: lookupCode }),
      });
      const data = (await response.json().catch(() => ({}))) as Partial<BalanceLookupResult> & {
        error?: string;
      };
      if (!response.ok && !data.status) {
        setLookupError(data.error ?? "Please enter a valid Waydidi gift card code.");
      } else if (data.status) {
        setLookupResult(data as BalanceLookupResult);
      } else {
        setLookupError(data.error ?? "Unable to check balance right now.");
      }
    } catch {
      setLookupError("Network error while checking balance. Please try again.");
    } finally {
      setLookupBusy(false);
    }
  }

  async function copyVoucherCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2400);
    } catch {
      setCopiedCode(false);
    }
  }

  const inputCls =
    "min-h-[44px] w-full rounded-xl border border-[#DCE1EA] bg-[#F8FAFC] px-3.5 text-[15px] text-[#15161C] outline-none transition focus:border-brand-deep focus:bg-white focus:ring-2 focus:ring-brand/20";

  return (
    <div className="space-y-10">
      {/* Main Studio Grid: Live Gold-and-Orange Card Preview + Purchase Form */}
      <div className="grid items-start gap-8 lg:grid-cols-[0.95fr_1.05fr]">
        {/* Left: Live Visual Gold & Orange Digital Gift Card Preview */}
        <div className="min-w-0 space-y-5 lg:sticky lg:top-24">
          <div className="relative overflow-hidden rounded-[26px] border border-[#E5A74F]/45 bg-[linear-gradient(135deg,#1C130C_0%,#4A2608_38%,#C96400_74%,#FF9924_100%)] p-6 text-white shadow-[0_24px_60px_rgba(146,64,14,0.28)] sm:p-7">
            {/* Subtle metallic gold curve motif */}
            <svg
              aria-hidden="true"
              viewBox="0 0 420 260"
              fill="none"
              className="pointer-events-none absolute -right-8 -top-6 h-full w-full opacity-25"
            >
              <path
                d="M40 240 C130 190, 210 70, 390 42"
                stroke="url(#giftGold)"
                strokeWidth="3.5"
                strokeDasharray="8 8"
                strokeLinecap="round"
              />
              <circle cx="390" cy="42" r="8" fill="#FFE09E" />
              <circle cx="40" cy="240" r="6" fill="#FFBE55" />
              <defs>
                <linearGradient id="giftGold" x1="40" y1="240" x2="390" y2="42" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#FFBA52" />
                  <stop offset="1" stopColor="#FFF0C4" />
                </linearGradient>
              </defs>
            </svg>

            <div className="relative z-10 flex items-start justify-between gap-4">
              <div>
                <p className="inline-flex items-center gap-1.5 rounded-full border border-[#FFE1A8]/35 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-[#FFE8B6]">
                  <Sparkles size={12} aria-hidden="true" />
                  Waydidi Ride Gift Card
                </p>
                <p className="mt-3 text-[13px] font-medium text-white/75">Thailand Private Transfers &amp; Chauffeur</p>
              </div>
              <div className="text-right">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#FFE8B6]/80">
                  Value
                </span>
                <span className="text-[32px] font-black leading-none tracking-[-.03em] text-[#FFF4DC] sm:text-[36px]">
                  {selectedOption.label}
                </span>
              </div>
            </div>

            <div className="relative z-10 mt-7 rounded-2xl border border-white/15 bg-black/25 p-4 backdrop-blur-xs">
              <div className="flex items-center justify-between gap-3 text-[12px] text-[#FFE8B6]/85">
                <span>For: {recipientName.trim() || "Your lucky traveler"}</span>
                <span>From: {purchaserName.trim() || "You"}</span>
              </div>
              <p className="mt-2 min-h-[42px] text-[13.5px] leading-5 text-white/95 italic">
                &ldquo;
                {personalMessage.trim() ||
                  "Enjoy a smooth private airport pickup and comfortable rides anywhere across Thailand."}
                &rdquo;
              </p>
            </div>

            <div className="relative z-10 mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-4">
              <div>
                <span className="block text-[10.5px] uppercase tracking-[0.12em] text-white/65">Voucher code</span>
                <span className="font-mono text-[14px] font-bold tracking-[0.1em] text-[#FFE8B6]">
                  {createdCard ? createdCard.code : "WDG-XXXX-XXXX-XXXX"}
                </span>
              </div>
              <span className="rounded-full bg-[#FFE8B6] px-3 py-1 text-[11.5px] font-extrabold text-[#21140A]">
                Valid 12 months · THB
              </span>
            </div>
          </div>

          <div className="rounded-[20px] border border-[#E5E9F0] bg-white p-5">
            <p className="text-[13.5px] font-bold text-[#15161C]">Selected credit: {selectedOption.label}</p>
            <p className="mt-1 text-[13.5px] leading-5 text-[#4B5563]">
              <strong className="text-brand-deep">{selectedOption.tagline}:</strong> {selectedOption.idealFor}.
            </p>
            <ul className="mt-3.5 space-y-1.5 text-[13px] text-[#4B5563]">
              <li className="flex items-center gap-2">
                <ShieldCheck size={15} className="shrink-0 text-emerald-600" aria-hidden="true" />
                Works on airport pickups, intercity transfers, and hourly drivers
              </li>
              <li className="flex items-center gap-2">
                <BadgeCheck size={15} className="shrink-0 text-emerald-600" aria-hidden="true" />
                Zero hidden booking fees · Valid across all 77 Thai provinces
              </li>
            </ul>
          </div>
        </div>

        {/* Right: Denomination Selector + Checkout Creation Form */}
        <div className="relative min-w-0 overflow-hidden rounded-[26px] border border-[#E2E6EE] bg-white p-5 shadow-[0_8px_28px_rgba(15,23,42,0.05)] sm:p-7">
          {createdCard ? (
            <div role="status" aria-live="polite" className="space-y-5">
              <div className="flex items-start gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-success-soft text-success">
                  <CheckCircle2 size={24} aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-[22px] font-bold tracking-[-.02em] text-[#15161C]">
                    Gift card reserved!
                  </h2>
                  <p className="mt-1 text-[14.5px] leading-6 text-[#4B5563]">
                    Your digital voucher for <strong className="text-[#15161C]">{createdCard.recipientName}</strong> (
                    <strong className="text-[#15161C]">฿{createdCard.amountThb.toLocaleString("en-US")}</strong>) is
                    reserved with status <strong className="text-brand-deep">Pending payment</strong>.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-[#F3D5B5] bg-[#FFF8EF] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[11.5px] font-bold uppercase tracking-wider text-brand-deep">
                      Reserved Voucher Code
                    </p>
                    <p className="mt-1 font-mono text-[20px] font-extrabold tracking-[0.06em] text-[#15161C]">
                      {createdCard.code}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyVoucherCode(createdCard.code)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-brand px-4 text-[13.5px] font-bold text-ink transition hover:bg-brand-hover"
                  >
                    {copiedCode ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                    {copiedCode ? "Copied code" : "Copy code"}
                  </button>
                </div>
                <p className="mt-3 text-[13px] leading-5 text-[#5B616E]">
                  Valid until <strong>{createdCard.expiresAt.slice(0, 10)}</strong> once payment is confirmed.
                </p>
              </div>

              <div className="rounded-2xl bg-[#F4F6FA] p-4 text-[13.5px] leading-6 text-[#4B5563]">
                <p className="font-bold text-[#15161C]">Complete payment &amp; activate immediately:</p>
                <p className="mt-1">
                  Send your reserved code <code className="font-mono font-bold text-[#15161C]">{createdCard.code}</code>{" "}
                  on{" "}
                  <a
                    href={`${WHATSAPP_URL}?text=${encodeURIComponent(`Hi Waydidi, I would like to pay and activate Gift Card ${createdCard.code} (฿${createdCard.amountThb})`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-brand-deep underline"
                  >
                    WhatsApp
                  </a>{" "}
                  or email{" "}
                  <a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Gift Card Payment ${createdCard.code}`)}`} className="font-bold text-brand-deep underline">
                    {SUPPORT_EMAIL}
                  </a>{" "}
                  to receive your secure payment link, bank transfer details, or Thai PromptPay QR. Once paid, we activate the voucher
                  and deliver the branded card email to the recipient.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setCreatedCard(null);
                  setRecipientName("");
                  setRecipientEmail("");
                  setPersonalMessage("");
                }}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#DCE1EA] bg-white px-6 text-[14px] font-bold text-[#15161C] transition hover:bg-[#F4F6FA]"
              >
                Create another gift card
              </button>
            </div>
          ) : (
            <form onSubmit={handlePurchase} noValidate className="space-y-5">
              <div>
                <p className="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wider text-brand-deep">
                  <Gift size={14} aria-hidden="true" />
                  Step 1 · Choose amount (THB)
                </p>
                <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {denominations.map((item) => {
                    const active = item.amountThb === selectedThb;
                    return (
                      <button
                        key={item.amountThb}
                        type="button"
                        onClick={() => setSelectedThb(item.amountThb)}
                        aria-pressed={active}
                        className={`flex flex-col items-start rounded-2xl border-2 p-3 text-left transition ${
                          active
                            ? "border-brand bg-brand-wash text-[#15161C]"
                            : "border-[#E5E9F0] bg-[#F8FAFC] text-[#4B5563] hover:border-[#CBD5E1]"
                        }`}
                      >
                        <span className="text-[18px] font-extrabold text-[#15161C]">{item.label}</span>
                        <span className="mt-0.5 text-[11px] leading-4 text-[#5B616E]">{item.tagline}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-[#EEF1F6] pt-5">
                <p className="text-[12px] font-bold uppercase tracking-wider text-brand-deep">
                  Step 2 · Recipient &amp; sender details
                </p>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <label className="grid gap-1.5 text-[13.5px] font-bold text-[#15161C]">
                    Your name
                    <input
                      required
                      maxLength={80}
                      value={purchaserName}
                      onChange={(e) => setPurchaserName(e.target.value)}
                      placeholder="e.g. Sarah Jenkins"
                      className={inputCls}
                    />
                    {fieldErrors.purchaserName && (
                      <span role="alert" className="text-[12.5px] font-semibold text-danger">
                        {fieldErrors.purchaserName}
                      </span>
                    )}
                  </label>

                  <label className="grid gap-1.5 text-[13.5px] font-bold text-[#15161C]">
                    Your email (for receipt)
                    <input
                      required
                      type="email"
                      maxLength={254}
                      value={purchaserEmail}
                      onChange={(e) => setPurchaserEmail(e.target.value)}
                      placeholder="sarah@example.com"
                      className={inputCls}
                    />
                    {fieldErrors.purchaserEmail && (
                      <span role="alert" className="text-[12.5px] font-semibold text-danger">
                        {fieldErrors.purchaserEmail}
                      </span>
                    )}
                  </label>

                  <label className="grid gap-1.5 text-[13.5px] font-bold text-[#15161C]">
                    Recipient name
                    <input
                      required
                      maxLength={80}
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      placeholder="e.g. Daniel &amp; Maya"
                      className={inputCls}
                    />
                    {fieldErrors.recipientName && (
                      <span role="alert" className="text-[12.5px] font-semibold text-danger">
                        {fieldErrors.recipientName}
                      </span>
                    )}
                  </label>

                  <label className="grid gap-1.5 text-[13.5px] font-bold text-[#15161C]">
                    Recipient email
                    <input
                      required
                      type="email"
                      maxLength={254}
                      value={recipientEmail}
                      onChange={(e) => setRecipientEmail(e.target.value)}
                      placeholder="recipient@example.com"
                      className={inputCls}
                    />
                    {fieldErrors.recipientEmail && (
                      <span role="alert" className="text-[12.5px] font-semibold text-danger">
                        {fieldErrors.recipientEmail}
                      </span>
                    )}
                  </label>

                  <label className="grid gap-1.5 text-[13.5px] font-bold text-[#15161C] sm:col-span-2">
                    Personal message (optional, max 280 characters)
                    <textarea
                      rows={3}
                      maxLength={280}
                      value={personalMessage}
                      onChange={(e) => setPersonalMessage(e.target.value)}
                      placeholder="Happy honeymoon in Phuket! Enjoy a private ride from the airport straight to your resort."
                      className="w-full rounded-xl border border-[#DCE1EA] bg-[#F8FAFC] px-3.5 py-2.5 text-[15px] font-normal text-[#15161C] outline-none transition focus:border-brand-deep focus:bg-white focus:ring-2 focus:ring-brand/20"
                    />
                    {fieldErrors.personalMessage && (
                      <span role="alert" className="text-[12.5px] font-semibold text-danger">
                        {fieldErrors.personalMessage}
                      </span>
                    )}
                  </label>
                </div>
              </div>

              {/* Honeypot */}
              <input
                tabIndex={-1}
                autoComplete="off"
                name="company"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
                aria-hidden="true"
                className="absolute -left-[9999px] h-0 w-0 opacity-0"
              />

              {createError && (
                <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[13.5px] font-semibold text-danger">
                  {createError}
                </p>
              )}

              <button
                type="submit"
                disabled={createBusy}
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-[16px] font-bold text-ink shadow-[0_8px_22px_rgba(255,138,5,0.3)] transition hover:bg-brand-hover disabled:opacity-60"
              >
                {createBusy && <FadeArc className="size-[18px] text-current" aria-hidden="true" />}
                {createBusy ? "Reserving gift card…" : `Reserve ${selectedOption.label} Gift Card`}
              </button>

              <p className="text-center text-[12.5px] text-[#5B616E]">
                Server-verified THB pricing · Instant unique <code className="font-mono">WDG-XXXX-XXXX-XXXX</code> code
              </p>
            </form>
          )}
        </div>
      </div>

      {/* Balance & Status Lookup + Corporate Bulk Callout */}
      <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <section
          id="check-balance"
          aria-labelledby="balance-heading"
          className="min-w-0 rounded-[26px] border border-[#E2E6EE] bg-white p-5 shadow-[0_6px_22px_rgba(15,23,42,0.04)] sm:p-7"
        >
          <p className="inline-flex items-center gap-1.5 rounded-full bg-[#F4F6FA] px-3 py-1 text-[12px] font-bold uppercase tracking-wider text-[#15161C]">
            <SearchCheck size={14} className="text-brand-deep" aria-hidden="true" />
            Balance &amp; Status Lookup
          </p>
          <h2 id="balance-heading" className="mt-3 text-[22px] font-bold tracking-[-.02em] text-[#15161C] sm:text-[26px]">
            Already have a Waydidi Gift Card?
          </h2>
          <p className="mt-1.5 text-[14px] leading-6 text-[#4B5563]">
            Enter your 15-character voucher code to verify redemption status, remaining THB balance, and expiry date.
            For your privacy, sender and recipient details are never displayed here.
          </p>

          <form onSubmit={handleValidate} className="mt-4 flex flex-col gap-3 sm:flex-row">
            <label className="sr-only" htmlFor="gift-card-code-input">
              Gift card code
            </label>
            <input
              id="gift-card-code-input"
              required
              maxLength={32}
              value={lookupCode}
              onChange={(e) => setLookupCode(e.target.value.toUpperCase())}
              placeholder="WDG-XXXX-XXXX-XXXX"
              className="min-h-[46px] flex-1 rounded-xl border border-[#DCE1EA] bg-[#F8FAFC] px-4 font-mono text-[15px] font-bold uppercase tracking-wider text-[#15161C] outline-none transition focus:border-brand-deep focus:bg-white"
            />
            <button
              type="submit"
              disabled={lookupBusy}
              className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#15161C] px-6 text-[14.5px] font-bold text-white transition hover:bg-[#2A2D39] disabled:opacity-60"
            >
              {lookupBusy && <FadeArc className="size-4" aria-hidden="true" />}
              {lookupBusy ? "Checking…" : "Check balance"}
            </button>
          </form>

          {lookupError && (
            <p role="alert" className="mt-3 rounded-xl bg-danger-soft px-4 py-3 text-[13.5px] font-semibold text-danger">
              {lookupError}
            </p>
          )}

          {lookupResult && (
            <div
              role="status"
              aria-live="polite"
              className="mt-4 rounded-2xl border border-[#E5E9F0] bg-[#F8FAFC] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`rounded-full px-3 py-1 text-[12px] font-bold ${
                    STATUS_STYLE[lookupResult.status].badgeCls
                  }`}
                >
                  {STATUS_STYLE[lookupResult.status].label}
                </span>
                {lookupResult.codeMasked && (
                  <span className="font-mono text-[13px] font-bold text-[#5B616E]">
                    {lookupResult.codeMasked}
                  </span>
                )}
              </div>

              <p className="mt-2.5 text-[14px] text-[#4B5563]">{lookupResult.message}</p>

              {typeof lookupResult.remainingThb === "number" && typeof lookupResult.amountThb === "number" && (
                <dl className="mt-3 grid grid-cols-3 gap-3 border-t border-[#E5E9F0] pt-3 text-[13px]">
                  <div>
                    <dt className="text-[#5B616E]">Remaining</dt>
                    <dd className="mt-0.5 text-[17px] font-extrabold text-[#15161C]">
                      ฿{lookupResult.remainingThb.toLocaleString("en-US")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#5B616E]">Original value</dt>
                    <dd className="mt-0.5 text-[15px] font-bold text-[#4B5563]">
                      ฿{lookupResult.amountThb.toLocaleString("en-US")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#5B616E]">Valid until</dt>
                    <dd className="mt-0.5 text-[15px] font-bold text-[#4B5563]">
                      {lookupResult.expiresAt?.slice(0, 10) ?? "—"}
                    </dd>
                  </div>
                </dl>
              )}
            </div>
          )}
        </section>

        {/* Corporate Bulk Vouchers */}
        <section
          aria-labelledby="bulk-vouchers-heading"
          className="flex min-w-0 flex-col justify-between rounded-[26px] bg-[#15161C] p-6 text-white sm:p-7"
        >
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/20 px-3 py-1 text-[12px] font-bold uppercase tracking-wider text-[#FFB55A]">
              <Building2 size={14} aria-hidden="true" />
              Corporate &amp; Events Bulk Vouchers
            </span>
            <h2 id="bulk-vouchers-heading" className="mt-3 text-[22px] font-bold leading-snug tracking-[-.02em]">
              Ordering 10+ vouchers for weddings, MICE, or executive incentives?
            </h2>
            <p className="mt-2.5 text-[14px] leading-6 text-white/75">
              We issue custom-branded Thai tax-invoiced voucher batches for destination weddings in Phuket &amp; Samui,
              Bangkok corporate summits, VIP client gifts, and employee travel stipends.
            </p>
            <ul className="mt-4 space-y-2 text-[13.5px] text-white/85">
              <li>• Official Thai VAT tax invoice &amp; bank transfer settlement</li>
              <li>• Co-branded PDF vouchers or CSV batch delivery</li>
              <li>• Custom THB denominations &amp; flexible 12-month validity</li>
            </ul>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Corporate Bulk Ride Gift Vouchers Inquiry")}`}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-brand px-5 text-[14px] font-bold text-ink transition hover:bg-brand-hover"
            >
              Request bulk quote
            </a>
            <a
              href={`${WHATSAPP_URL}?text=${encodeURIComponent("Hi Waydidi, I would like to inquire about corporate bulk ride gift vouchers.")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-white/20 px-5 text-[14px] font-semibold text-white transition hover:bg-white/10"
            >
              WhatsApp sales desk
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
