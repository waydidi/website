"use client";

import { Check, LoaderCircle, Mail } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export type SendEmailButtonProps = {
  reference: string;
  variant?: "link" | "pill";
  lastSentAt?: string | null;
  customerEmail?: string | null;
};

export const SEND_EMAIL_COOLDOWN_MS = 15_000;

/** Formats an ISO timestamp (or current time) as HH:MM in Asia/Bangkok with local HH:MM fallback. */
export function formatBangkokTime(iso?: string | null): string {
  const parsed = iso ? new Date(iso) : new Date();
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  try {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Bangkok",
    }).format(date);
  } catch {
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  }
}

/** One-tap confirmation email sender with loading spinner, "Sent · HH:MM" feedback, and 15s cooldown. */
export function SendEmailButton({
  reference,
  variant = "link",
  lastSentAt,
  customerEmail,
}: SendEmailButtonProps) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [sentLabel, setSentLabel] = useState("");
  const [error, setError] = useState("");
  const cooldownRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (cooldownRef.current !== null) window.clearTimeout(cooldownRef.current);
    };
  }, []);

  async function send() {
    if (state !== "idle") return;
    setState("sending");
    setError("");
    const res = await fetch(`/api/admin/bookings/${encodeURIComponent(reference)}/confirmation`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }).catch(() => null);

    if (res?.ok) {
      const data = (await res.json().catch(() => ({}))) as { sentAt?: string } | undefined;
      setSentLabel(formatBangkokTime(data?.sentAt));
      setState("sent");
      if (cooldownRef.current !== null) window.clearTimeout(cooldownRef.current);
      cooldownRef.current = window.setTimeout(() => {
        setState("idle");
        cooldownRef.current = null;
      }, SEND_EMAIL_COOLDOWN_MS);
      return;
    }

    const data = (await res?.json().catch(() => ({}))) as { error?: string } | undefined;
    setError(data?.error ?? "Couldn't send confirmation email. Try again.");
    setState("idle");
  }

  const lastLabel = lastSentAt ? formatBangkokTime(lastSentAt) : null;
  const tooltip = [
    customerEmail ? `Send confirmation to ${customerEmail}` : "Send confirmation email",
    lastLabel ? `Last sent · ${lastLabel}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const disabled = state === "sending" || state === "sent";

  const buttonClass =
    variant === "pill"
      ? `inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-bold transition-colors disabled:cursor-not-allowed ${
          state === "sent"
            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
            : "border-slate-200 bg-white text-slate-700 hover:border-brand hover:text-brand-darker disabled:opacity-60"
        }`
      : `inline-flex items-center gap-1.5 font-semibold underline-offset-4 transition-colors disabled:cursor-not-allowed ${
          state === "sent"
            ? "text-emerald-700 no-underline"
            : "text-brand-darker underline hover:text-brand-strong disabled:opacity-60"
        }`;

  return (
    <span className={`inline-flex flex-col ${variant === "link" ? "items-end" : "items-start"}`}>
      <button
        type="button"
        onClick={send}
        disabled={disabled}
        title={tooltip}
        aria-label={customerEmail ? `Send confirmation email to ${customerEmail}` : `Send confirmation email for ${reference}`}
        className={buttonClass}
      >
        {state === "sending" ? (
          <>
            <LoaderCircle size={13} className="animate-spin shrink-0" aria-hidden="true" />
            <span>Sending…</span>
          </>
        ) : state === "sent" ? (
          <>
            <Check size={13} className="shrink-0 text-emerald-600" aria-hidden="true" />
            <span className="tabular-nums">Sent · {sentLabel}</span>
          </>
        ) : (
          <>
            {variant === "pill" && <Mail size={12} className="shrink-0" aria-hidden="true" />}
            <span>Send email</span>
          </>
        )}
      </button>
      {variant === "link" && state === "idle" && lastLabel && (
        <span className="mt-0.5 text-[11px] font-normal text-slate-500 tabular-nums">
          Last sent · {lastLabel}
        </span>
      )}
      {error && (
        <span role="alert" className="mt-0.5 text-[12px] font-normal text-red-700">
          {error}
        </span>
      )}
    </span>
  );
}
