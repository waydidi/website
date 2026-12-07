"use client";

import {
  ArrowRight,
  Banknote,
  CreditCard,
  Lock,
  Minus,
  Plane,
  Plus,
} from "lucide-react";
import { useState, type FormEvent } from "react";

export type QuotePaymentMethod = "stripe" | "cash";

export type QuoteCheckoutPayload = {
  action: "checkout";
  paymentMethod: QuotePaymentMethod;
  leadName: string;
  leadEmail: string;
  leadPhone: string;
  flightNumber: string;
  passengers: number;
  luggage: number;
};

export function buildQuoteCheckoutPayload(input: {
  paymentMethod: QuotePaymentMethod;
  leadName: string;
  leadEmail: string;
  leadPhone: string;
  flightNumber?: string;
  passengers: number;
  luggage: number;
}): QuoteCheckoutPayload {
  return {
    action: "checkout",
    paymentMethod: input.paymentMethod,
    leadName: input.leadName.trim(),
    leadEmail: input.leadEmail.trim(),
    leadPhone: input.leadPhone.trim(),
    flightNumber: (input.flightNumber ?? "").trim().toUpperCase(),
    passengers: Math.max(1, Math.round(input.passengers)),
    luggage: Math.max(0, Math.round(input.luggage)),
  };
}

export function QuoteAccept({
  token,
  accepted,
  amountThb,
  stripeEnabled = true,
  isAirportPickup = false,
  maxPassengers = 10,
  maxLuggage = 10,
  initialName = "",
  initialEmail = "",
  initialPhone = "",
}: {
  token: string;
  accepted: boolean;
  amountThb?: number;
  stripeEnabled?: boolean;
  isAirportPickup?: boolean;
  maxPassengers?: number;
  maxLuggage?: number;
  initialName?: string;
  initialEmail?: string;
  initialPhone?: string;
}) {
  const [leadName, setLeadName] = useState(initialName);
  const [leadEmail, setLeadEmail] = useState(initialEmail);
  const [leadPhone, setLeadPhone] = useState(initialPhone);
  const [flightNumber, setFlightNumber] = useState("");
  const [passengers, setPassengers] = useState(Math.min(2, Math.max(1, maxPassengers)));
  const [luggage, setLuggage] = useState(Math.min(2, Math.max(0, maxLuggage)));
  const [paymentMethod, setPaymentMethod] = useState<QuotePaymentMethod>(
    stripeEnabled ? "stripe" : "cash",
  );
  const [busy, setBusy] = useState<"checkout" | "legacy" | null>(null);
  const [error, setError] = useState("");

  async function handleCheckout(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const payload = buildQuoteCheckoutPayload({
      paymentMethod,
      leadName,
      leadEmail,
      leadPhone,
      flightNumber,
      passengers,
      luggage,
    });
    if (!payload.leadName || !payload.leadEmail || !payload.leadPhone) {
      setError("Please fill in your full name, email, and WhatsApp or phone number.");
      return;
    }

    setBusy("checkout");
    setError("");
    try {
      const res = await fetch(`/api/quotes/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const out = (await res.json().catch(() => ({}))) as {
        url?: string;
        path?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(out.error || "Could not complete checkout. Please try again.");
      }
      const nextUrl = out.url || out.path;
      if (!nextUrl) {
        throw new Error("Checkout link unavailable. Please try again or use the full booking form.");
      }
      window.location.assign(nextUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Please try again.");
      setBusy(null);
    }
  }

  async function openLegacyForm() {
    if (busy) return;
    setBusy("legacy");
    setError("");
    try {
      const res = await fetch(`/api/quotes/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const out = (await res.json().catch(() => ({}))) as { path?: string; error?: string };
      if (!res.ok || !out.path) {
        throw new Error(out.error || "Could not open booking form.");
      }
      window.location.assign(out.path);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Please try again.");
      setBusy(null);
    }
  }

  const formattedTotal =
    typeof amountThb === "number" && Number.isFinite(amountThb)
      ? `THB ${amountThb.toLocaleString("en-US")}`
      : "";

  const ctaLabel =
    busy === "checkout"
      ? paymentMethod === "stripe"
        ? "Opening secure checkout…"
        : "Confirming your ride…"
      : paymentMethod === "stripe"
        ? formattedTotal
          ? `Confirm & Pay ${formattedTotal}`
          : "Confirm & Pay Online"
        : "Confirm Ride (Pay Cash)";

  return (
    <form onSubmit={handleCheckout} className="space-y-4" data-quote-checkout-form="true">
      <div>
        <h2 className="text-[15px] font-bold text-ink">Passenger &amp; checkout details</h2>
        <p className="mt-0.5 text-[12.5px] text-slate-500">
          {accepted
            ? "Finish your passenger details below to lock in this ride."
            : "1-tap confirmation — takes under 30 seconds."}
        </p>
      </div>

      {/* Compact mobile-first inputs (16px avoids iOS WhatsApp webview zoom) */}
      <div className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-[12.5px] font-semibold text-slate-700">
            Lead passenger full name
          </span>
          <input
            type="text"
            required
            autoComplete="name"
            disabled={busy !== null}
            value={leadName}
            onChange={(e) => setLeadName(e.target.value)}
            placeholder="e.g. Sarah Chen"
            className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-[16px] text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25 sm:text-[14.5px]"
          />
        </label>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-[12.5px] font-semibold text-slate-700">
              Email <span className="font-normal text-slate-500">(receipt &amp; voucher)</span>
            </span>
            <input
              type="email"
              required
              autoComplete="email"
              disabled={busy !== null}
              value={leadEmail}
              onChange={(e) => setLeadEmail(e.target.value)}
              placeholder="name@example.com"
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-[16px] text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25 sm:text-[14.5px]"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[12.5px] font-semibold text-slate-700">
              Phone / WhatsApp
            </span>
            <input
              type="tel"
              required
              autoComplete="tel"
              disabled={busy !== null}
              value={leadPhone}
              onChange={(e) => setLeadPhone(e.target.value)}
              placeholder="+66 81 234 5678"
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-[16px] text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25 sm:text-[14.5px]"
            />
          </label>
        </div>

        {/* Optional flight number */}
        <label className="block">
          <span className="mb-1 flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-700">
            <Plane size={13} className="text-slate-400" aria-hidden="true" />
            <span>
              Flight number{" "}
              <span className="font-normal text-slate-500">
                {isAirportPickup ? "(optional · for live flight tracking)" : "(optional)"}
              </span>
            </span>
          </span>
          <input
            type="text"
            disabled={busy !== null}
            value={flightNumber}
            onChange={(e) => setFlightNumber(e.target.value)}
            placeholder="e.g. TG 911 or EK 384"
            className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-[16px] uppercase text-ink outline-none transition placeholder:normal-case focus:border-brand focus:ring-2 focus:ring-brand/25 sm:text-[14.5px]"
          />
        </label>

        {/* Passengers & Bags steppers */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <span className="block text-[12px] font-semibold text-slate-700">Passengers</span>
              <span className="block text-[11px] text-slate-500">Max {maxPassengers}</span>
            </div>
            <div className="flex items-center justify-between gap-2 sm:justify-end">
              <button
                type="button"
                aria-label="Decrease passengers"
                disabled={busy !== null || passengers <= 1}
                onClick={() => setPassengers((n) => Math.max(1, n - 1))}
                className="grid size-8 shrink-0 place-items-center rounded-full border border-slate-300 bg-white text-ink transition hover:bg-slate-100 disabled:opacity-40"
              >
                <Minus size={14} />
              </button>
              <span className="w-6 text-center text-[14px] font-bold text-ink">{passengers}</span>
              <button
                type="button"
                aria-label="Increase passengers"
                disabled={busy !== null || passengers >= maxPassengers}
                onClick={() => setPassengers((n) => Math.min(maxPassengers, n + 1))}
                className="grid size-8 shrink-0 place-items-center rounded-full border border-slate-300 bg-white text-ink transition hover:bg-slate-100 disabled:opacity-40"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <span className="block text-[12px] font-semibold text-slate-700">Bags</span>
              <span className="block text-[11px] text-slate-500">Max {maxLuggage}</span>
            </div>
            <div className="flex items-center justify-between gap-2 sm:justify-end">
              <button
                type="button"
                aria-label="Decrease bags"
                disabled={busy !== null || luggage <= 0}
                onClick={() => setLuggage((n) => Math.max(0, n - 1))}
                className="grid size-8 shrink-0 place-items-center rounded-full border border-slate-300 bg-white text-ink transition hover:bg-slate-100 disabled:opacity-40"
              >
                <Minus size={14} />
              </button>
              <span className="w-6 text-center text-[14px] font-bold text-ink">{luggage}</span>
              <button
                type="button"
                aria-label="Increase bags"
                disabled={busy !== null || luggage >= maxLuggage}
                onClick={() => setLuggage((n) => Math.min(maxLuggage, n + 1))}
                className="grid size-8 shrink-0 place-items-center rounded-full border border-slate-300 bg-white text-ink transition hover:bg-slate-100 disabled:opacity-40"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Payment method selector */}
      <fieldset className="space-y-2">
        <legend className="text-[12.5px] font-bold text-slate-700">Choose how to pay</legend>

        {stripeEnabled && (
          <label
            data-payment-option="stripe"
            className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition ${
              paymentMethod === "stripe"
                ? "border-brand bg-orange-50/60 ring-1 ring-brand"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <input
              type="radio"
              name="paymentMethod"
              value="stripe"
              checked={paymentMethod === "stripe"}
              disabled={busy !== null}
              onChange={() => setPaymentMethod("stripe")}
              className="mt-1 size-4 shrink-0 accent-brand"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <CreditCard size={15} className="shrink-0 text-brand-deep" aria-hidden="true" />
                <span className="text-[14px] font-bold text-ink">Pay online now</span>
              </div>
              <p className="mt-0.5 text-[12px] text-slate-600">
                Card, Apple Pay, Google Pay, or PromptPay via Stripe
              </p>
            </div>
          </label>
        )}

        <label
          data-payment-option="cash"
          className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition ${
            paymentMethod === "cash"
              ? "border-brand bg-orange-50/60 ring-1 ring-brand"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <input
            type="radio"
            name="paymentMethod"
            value="cash"
            checked={paymentMethod === "cash"}
            disabled={busy !== null}
            onChange={() => setPaymentMethod("cash")}
            className="mt-1 size-4 shrink-0 accent-brand"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Banknote size={15} className="shrink-0 text-emerald-700" aria-hidden="true" />
              <span className="text-[14px] font-bold text-ink">Pay cash to driver</span>
            </div>
            <p className="mt-0.5 text-[12px] text-slate-600">
              Zero prepayment — confirm now and pay THB in cash after your ride
            </p>
          </div>
        </label>
      </fieldset>

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-[13px] font-medium text-red-700">
          {error}
        </p>
      )}

      {/* Primary WCAG AAA CTA */}
      <button
        type="submit"
        disabled={busy !== null}
        data-quote-primary-cta="true"
        className="flex h-13 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-brand px-6 text-[16px] font-bold text-ink shadow-xs transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
      >
        {paymentMethod === "stripe" && <Lock size={16} aria-hidden="true" />}
        <span>{ctaLabel}</span>
        <ArrowRight size={17} aria-hidden="true" />
      </button>

      {/* Quiet secondary escape hatch to legacy full booking form */}
      <div className="pt-1 text-center">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void openLegacyForm()}
          data-quote-legacy-link="true"
          className="cursor-pointer text-[13px] font-medium text-slate-600 underline decoration-slate-300 underline-offset-4 transition hover:text-ink disabled:opacity-50"
        >
          {busy === "legacy"
            ? "Opening full booking form…"
            : "Need extras like child seats or ferry tickets? Use the full booking form →"}
        </button>
      </div>
    </form>
  );
}
