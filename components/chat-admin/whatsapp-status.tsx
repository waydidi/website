"use client";

import {
  AlertTriangle,
  Ban,
  Check,
  CheckCheck,
  Clock,
  PauseCircle,
  ShieldAlert,
  Smartphone,
} from "lucide-react";

export type WhatsAppDeliveryStatus =
  | "sent"
  | "delivered"
  | "read"
  | "failed"
  | "outside_window"
  | "suppressed_opt_out"
  | "suppressed_circuit_breaker";

export type BotPauseReason =
  | "coexistence_app_reply"
  | "human_handover"
  | "opted_out"
  | "circuit_breaker"
  | "burst_cap"
  | "manual";

export type WindowCountdownState = "open" | "expiring" | "closed" | "unknown";

export type WindowCountdownResult = {
  state: WindowCountdownState;
  label: string;
};

const EXPIRING_SOON_MS = 3 * 60 * 60 * 1000;

export function formatWindowCountdown(
  expiresAt: string | null | undefined,
  nowMs: number = Date.now(),
  windowOpen?: boolean,
): WindowCountdownResult {
  if (expiresAt) {
    const expMs = Date.parse(expiresAt);
    if (Number.isFinite(expMs)) {
      const diffMs = expMs - nowMs;
      if (diffMs <= 0 || windowOpen === false) {
        return { state: "closed", label: "24h window closed" };
      }
      const totalMinutes = Math.max(1, Math.floor(diffMs / 60_000));
      const hours = Math.floor(totalMinutes / 60);
      const minutes = totalMinutes % 60;
      const remaining =
        hours > 0 ? (minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`) : `${minutes}m`;

      if (diffMs < EXPIRING_SOON_MS) {
        return { state: "expiring", label: `Closing soon · ${remaining} left` };
      }
      return { state: "open", label: `24h window open · ${remaining} left` };
    }
  }

  if (windowOpen === false) {
    return { state: "closed", label: "24h window closed" };
  }
  if (windowOpen === true) {
    return { state: "open", label: "24h window open" };
  }
  return { state: "unknown", label: "24h window status pending" };
}

export type DeliveryBadgeMeta = {
  label: string;
  description: string;
  tone: "neutral" | "info" | "warning" | "danger";
  icon: "check" | "double-check" | "alert" | "clock" | "ban" | "shield";
};

export function deliveryBadgeMeta(
  status: string | null | undefined,
  errorCode?: string | null,
): DeliveryBadgeMeta | null {
  switch (status) {
    case "sent":
      return {
        label: "Sent",
        description: "Sent to WhatsApp Cloud API",
        tone: "neutral",
        icon: "check",
      };
    case "delivered":
      return {
        label: "Delivered",
        description: "Delivered to the customer's WhatsApp",
        tone: "neutral",
        icon: "double-check",
      };
    case "read":
      return {
        label: "Read",
        description: "Read by the customer on WhatsApp",
        tone: "info",
        icon: "double-check",
      };
    case "failed": {
      const code = errorCode?.trim();
      return {
        label: code ? `Failed (${code})` : "Failed",
        description: code
          ? `WhatsApp delivery failed with Meta error ${code}`
          : "WhatsApp delivery failed",
        tone: "danger",
        icon: "alert",
      };
    }
    case "outside_window":
      return {
        label: "Not sent · 24h window closed",
        description:
          "Not delivered because the 24-hour customer service window closed before sending",
        tone: "warning",
        icon: "clock",
      };
    case "suppressed_opt_out":
      return {
        label: "Not sent · Customer opted out",
        description: "Suppressed because the customer opted out via STOP",
        tone: "danger",
        icon: "ban",
      };
    case "suppressed_circuit_breaker":
      return {
        label: "Paused · Meta rate protection",
        description: "Held by Meta quality and rate-limit protection",
        tone: "warning",
        icon: "shield",
      };
    default:
      return null;
  }
}

export type PauseReasonMeta = {
  label: string;
  shortLabel: string;
  tone: "brand" | "amber" | "danger" | "neutral";
};

export function pauseReasonMeta(reason: string | null | undefined): PauseReasonMeta | null {
  switch (reason) {
    case "coexistence_app_reply":
      return {
        label: "Replied from WhatsApp App · AI paused",
        shortLabel: "WhatsApp App reply",
        tone: "brand",
      };
    case "human_handover":
      return {
        label: "Human handover · AI paused",
        shortLabel: "Human handover",
        tone: "neutral",
      };
    case "opted_out":
      return {
        label: "Customer sent STOP · AI paused",
        shortLabel: "Opted out (STOP)",
        tone: "danger",
      };
    case "circuit_breaker":
      return {
        label: "Meta quality protection · AI paused",
        shortLabel: "Meta protection",
        tone: "amber",
      };
    case "burst_cap":
      return {
        label: "Bot burst cap reached · AI paused",
        shortLabel: "Burst cap",
        tone: "amber",
      };
    case "manual":
      return {
        label: "Manually paused",
        shortLabel: "Manually paused",
        tone: "neutral",
      };
    default:
      return null;
  }
}

function DeliveryIcon({ icon }: { icon: DeliveryBadgeMeta["icon"] }) {
  switch (icon) {
    case "check":
      return <Check size={12} strokeWidth={2.5} aria-hidden="true" />;
    case "double-check":
      return <CheckCheck size={13} strokeWidth={2.3} aria-hidden="true" />;
    case "alert":
      return <AlertTriangle size={12} strokeWidth={2.3} aria-hidden="true" />;
    case "clock":
      return <Clock size={12} strokeWidth={2.3} aria-hidden="true" />;
    case "ban":
      return <Ban size={12} strokeWidth={2.3} aria-hidden="true" />;
    case "shield":
      return <ShieldAlert size={12} strokeWidth={2.3} aria-hidden="true" />;
  }
}

const DELIVERY_TONE_CLASS: Record<DeliveryBadgeMeta["tone"], string> = {
  neutral: "text-slate-600",
  info: "text-sky-700",
  warning: "border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-900",
  danger: "border border-red-200 bg-red-50 px-2 py-0.5 text-red-700",
};

export function WhatsAppDeliveryBadge({
  status,
  errorCode,
}: {
  status?: string | null;
  errorCode?: string | null;
}) {
  const meta = deliveryBadgeMeta(status, errorCode);
  if (!meta) return null;

  return (
    <span
      data-delivery-status={status ?? undefined}
      title={meta.description}
      aria-label={meta.description}
      className={`inline-flex items-center gap-1 rounded-full text-[11px] font-semibold leading-tight ${DELIVERY_TONE_CLASS[meta.tone]}`}
    >
      <DeliveryIcon icon={meta.icon} />
      <span>{meta.label}</span>
    </span>
  );
}

const PAUSE_TONE_CLASS: Record<PauseReasonMeta["tone"], string> = {
  brand: "border-[#FFD8AE] bg-[#FFF2E2] text-brand-deep",
  amber: "border-amber-200 bg-amber-50 text-amber-900",
  danger: "border-red-200 bg-red-50 text-red-700",
  neutral: "border-slate-200 bg-slate-100 text-slate-700",
};

export function WhatsAppPauseBadge({ reason }: { reason?: string | null }) {
  const meta = pauseReasonMeta(reason);
  if (!meta) return null;

  const Icon =
    reason === "coexistence_app_reply"
      ? Smartphone
      : reason === "opted_out"
        ? Ban
        : reason === "circuit_breaker" || reason === "burst_cap"
          ? ShieldAlert
          : PauseCircle;

  return (
    <span
      data-bot-pause-reason={reason ?? undefined}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11.5px] font-semibold leading-snug ${PAUSE_TONE_CLASS[meta.tone]}`}
    >
      <Icon size={13} className="shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

const WINDOW_BANNER_CLASS: Record<WindowCountdownState, string> = {
  open: "border-emerald-200 bg-emerald-50 text-emerald-900",
  expiring: "border-amber-200 bg-amber-50 text-amber-900",
  closed: "border-red-200 bg-red-50 text-red-800",
  unknown: "border-slate-200 bg-slate-50 text-slate-700",
};

export function WhatsAppWindowBanner({
  expiresAt,
  windowOpen,
  nowMs,
}: {
  expiresAt?: string | null;
  windowOpen?: boolean;
  nowMs?: number;
}) {
  const countdown = formatWindowCountdown(expiresAt, nowMs, windowOpen);

  return (
    <div
      data-whatsapp-window-state={countdown.state}
      className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-t px-3.5 py-1.5 text-[12px] font-semibold sm:py-2 sm:text-[12.5px] ${WINDOW_BANNER_CLASS[countdown.state]}`}
    >
      <span className="inline-flex items-center gap-1.5">
        {countdown.state === "closed" ? (
          <AlertTriangle size={14} className="shrink-0" aria-hidden="true" />
        ) : (
          <Clock size={14} className="shrink-0" aria-hidden="true" />
        )}
        <span>{countdown.label}</span>
      </span>
      <span className="hidden text-[11.5px] font-medium opacity-85 sm:inline">
        {countdown.state === "closed"
          ? "Meta blocks free-form messages after 24h."
          : countdown.state === "expiring"
            ? "Reply soon before Meta requires a template."
            : countdown.state === "open"
              ? "Free-form WhatsApp replies allowed."
              : "Waiting for latest customer message timestamp."}
      </span>
    </div>
  );
}
