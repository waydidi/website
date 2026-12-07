"use client";

import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Mic,
  Paperclip,
  Plane,
  ReceiptText,
  XCircle,
} from "lucide-react";

export type WhatsAppMediaCategory =
  | "flight_ticket"
  | "payment_slip"
  | "voice_note"
  | "general_image"
  | "document"
  | "unsupported";

export type WhatsAppMediaExtracted = {
  flightNumber?: string | null;
  airport?: string | null;
  arrivalDate?: string | null;
  arrivalTime?: string | null;
  passengers?: number | null;
  destination?: string | null;
  amountThb?: number | null;
  bankReference?: string | null;
  slipStatus?: string | null;
  bookingReference?: string | null;
  transcript?: string | null;
  summary?: string | null;
};

export type WhatsAppMediaItem = {
  media_id: string;
  kind: string;
  mime_type: string | null;
  media_category: WhatsAppMediaCategory | null;
  status: "received" | "processed" | "failed" | "skipped" | null;
  has_file: boolean;
  preview_url: string | null;
  slip_id: string | null;
  slip_review_url: string | null;
  extracted: WhatsAppMediaExtracted | null;
};

const SAFE_RASTER_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export function safeMediaUrl(url: string | null | undefined): string | null {
  const trimmed = url?.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") return trimmed;
  } catch {
    return null;
  }
  return null;
}

export function isImageMedia(item: WhatsAppMediaItem): boolean {
  if (!item.has_file || !safeMediaUrl(item.preview_url)) return false;
  const normalizedMime = item.mime_type?.split(";")[0]?.trim().toLowerCase() ?? "";
  return SAFE_RASTER_IMAGE_MIMES.has(normalizedMime);
}

export type SlipStatusMeta = {
  label: "Approved" | "Rejected" | "Needs review";
  tone: "emerald" | "danger" | "amber";
  isPaid: boolean;
};

export function slipStatusBadgeMeta(slipStatus: string | null | undefined): SlipStatusMeta {
  const normalized = slipStatus?.trim().toLowerCase();
  if (normalized === "approved") {
    return { label: "Approved", tone: "emerald", isPaid: true };
  }
  if (normalized === "rejected") {
    return { label: "Rejected", tone: "danger", isPaid: false };
  }
  return { label: "Needs review", tone: "amber", isPaid: false };
}

export function resolveSlipReviewUrl(item: WhatsAppMediaItem): string {
  return safeMediaUrl(item.slip_review_url) ?? "/admin/payments";
}

const SLIP_CARD_CLASS: Record<SlipStatusMeta["tone"], string> = {
  emerald: "border-emerald-200 bg-emerald-50/75",
  amber: "border-amber-200 bg-amber-50/75",
  danger: "border-red-200 bg-red-50/75",
};

const SLIP_PILL_CLASS: Record<SlipStatusMeta["tone"], string> = {
  emerald: "border-emerald-300 bg-emerald-100 text-emerald-900",
  amber: "border-amber-300 bg-amber-100 text-amber-950",
  danger: "border-red-300 bg-red-100 text-red-800",
};

export function WhatsAppMediaCard({ item }: { item: WhatsAppMediaItem }) {
  const safePreviewUrl = safeMediaUrl(item.preview_url);
  const showThumb = isImageMedia(item) && Boolean(safePreviewUrl);
  const ex = item.extracted;

  return (
    <div
      data-whatsapp-media-card={item.media_category ?? item.kind}
      className="mt-1.5 w-full max-w-[360px] space-y-2"
    >
      {showThumb && safePreviewUrl && (
        <a
          href={safePreviewUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="group block overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs transition hover:border-brand"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={safePreviewUrl}
            alt={ex?.summary || `${item.media_category ?? item.kind} attachment`}
            loading="lazy"
            className="max-h-48 w-full object-cover"
          />
          <span className="flex items-center justify-between gap-2 border-t border-slate-100 px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-600 group-hover:text-slate-900">
            <span className="truncate">{item.mime_type ?? "Image attachment"}</span>
            <span className="inline-flex shrink-0 items-center gap-1 text-brand-deep">
              Open <ExternalLink size={11} aria-hidden="true" />
            </span>
          </span>
        </a>
      )}

      {item.media_category === "flight_ticket" && (
        <div
          data-media-flight-card="true"
          className="rounded-xl border border-sky-200 bg-sky-50/80 p-3 text-[12.5px] text-slate-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1.5 font-bold text-sky-950">
              <Plane size={14} className="shrink-0 text-sky-700" aria-hidden="true" />
              <span>Flight ticket</span>
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {ex?.flightNumber && (
                <span className="rounded-md bg-sky-900 px-2 py-0.5 font-mono text-[11.5px] font-bold text-white">
                  {ex.flightNumber}
                </span>
              )}
              {ex?.airport && (
                <span className="rounded-full border border-sky-300 bg-white px-2 py-0.5 text-[11px] font-bold text-sky-900">
                  {ex.airport}
                </span>
              )}
            </div>
          </div>

          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[12px]">
            {(ex?.arrivalDate || ex?.arrivalTime) && (
              <div>
                <dt className="text-[11px] text-slate-500">Arrival</dt>
                <dd className="font-semibold text-slate-900">
                  {[ex.arrivalDate, ex.arrivalTime].filter(Boolean).join(" · ")}
                </dd>
              </div>
            )}
            {typeof ex?.passengers === "number" && (
              <div>
                <dt className="text-[11px] text-slate-500">Passengers</dt>
                <dd className="font-semibold text-slate-900">
                  {ex.passengers} {ex.passengers === 1 ? "person" : "people"}
                </dd>
              </div>
            )}
            {ex?.destination && (
              <div className="col-span-2">
                <dt className="text-[11px] text-slate-500">Destination</dt>
                <dd className="font-semibold text-slate-900">{ex.destination}</dd>
              </div>
            )}
            {!ex?.flightNumber && !ex?.arrivalDate && !ex?.destination && ex?.summary && (
              <div className="col-span-2 text-slate-700">{ex.summary}</div>
            )}
          </dl>

          <p className="mt-2 border-t border-sky-200/80 pt-1.5 text-[11px] font-medium text-sky-900/80">
            AI extracted from attachment — verify before confirming
          </p>
        </div>
      )}

      {item.media_category === "payment_slip" && (() => {
        const slipMeta = slipStatusBadgeMeta(ex?.slipStatus);
        const reviewHref = resolveSlipReviewUrl(item);
        return (
          <div
            data-media-slip-card="true"
            data-slip-status={slipMeta.label.toLowerCase().replaceAll(" ", "_")}
            className={`rounded-xl border p-3 text-[12.5px] text-slate-900 ${SLIP_CARD_CLASS[slipMeta.tone]}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                <ReceiptText size={14} className="shrink-0" aria-hidden="true" />
                <span>Payment slip</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${SLIP_PILL_CLASS[slipMeta.tone]}`}
              >
                {slipMeta.tone === "emerald" ? (
                  <CheckCircle2 size={11} aria-hidden="true" />
                ) : slipMeta.tone === "danger" ? (
                  <XCircle size={11} aria-hidden="true" />
                ) : (
                  <Clock size={11} aria-hidden="true" />
                )}
                <span>{slipMeta.label}</span>
              </span>
            </div>

            <dl className="mt-2 space-y-1 text-[12px]">
              {typeof ex?.amountThb === "number" && (
                <div className="flex items-baseline justify-between gap-2">
                  <dt className="text-slate-600">Amount</dt>
                  <dd className="font-bold text-slate-950">
                    THB {ex.amountThb.toLocaleString("en-US")}
                  </dd>
                </div>
              )}
              {ex?.bankReference && (
                <div className="flex items-baseline justify-between gap-2">
                  <dt className="shrink-0 text-slate-600">Bank ref</dt>
                  <dd className="truncate font-mono text-[11.5px] font-semibold text-slate-900">
                    {ex.bankReference}
                  </dd>
                </div>
              )}
              {ex?.bookingReference && (
                <div className="flex items-baseline justify-between gap-2">
                  <dt className="shrink-0 text-slate-600">Booking ref</dt>
                  <dd className="font-mono text-[11.5px] font-bold text-slate-900">
                    {ex.bookingReference}
                  </dd>
                </div>
              )}
            </dl>

            <div className="mt-2.5 border-t border-black/10 pt-2">
              <a
                href={reviewHref}
                className="inline-flex items-center gap-1 text-[12px] font-bold text-slate-900 underline decoration-slate-400 underline-offset-2 hover:text-brand-deep"
              >
                <span>Open Slip Review Queue →</span>
                <ArrowUpRight size={12} aria-hidden="true" />
              </a>
            </div>
          </div>
        );
      })()}

      {item.media_category === "voice_note" && (
        <div
          data-media-voice-card="true"
          className="rounded-xl border border-slate-200 bg-white p-2.5 text-[12.5px] text-slate-800 shadow-2xs"
        >
          <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-slate-600">
            <Mic size={13} className="shrink-0 text-brand-deep" aria-hidden="true" />
            <span>
              {ex?.transcript?.trim()
                ? "Voice note transcript"
                : "Voice note · not transcribed"}
            </span>
          </div>
          {ex?.transcript?.trim() && (
            <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-snug text-slate-900">
              &ldquo;{ex.transcript.trim()}&rdquo;
            </p>
          )}
        </div>
      )}

      {item.media_category !== "flight_ticket" &&
        item.media_category !== "payment_slip" &&
        item.media_category !== "voice_note" &&
        (!showThumb || Boolean(ex?.summary)) && (
          <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] text-slate-700">
            {item.media_category === "document" ? (
              <FileText size={14} className="mt-0.5 shrink-0 text-slate-500" aria-hidden="true" />
            ) : (
              <Paperclip size={14} className="mt-0.5 shrink-0 text-slate-500" aria-hidden="true" />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-slate-900">
                {ex?.summary?.trim() || `${item.kind || "Attachment"}`}
              </p>
              {item.mime_type && (
                <p className="text-[11px] text-slate-500">{item.mime_type}</p>
              )}
              {item.has_file && safePreviewUrl && !showThumb && (
                <a
                  href={safePreviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-center gap-1 font-semibold text-brand-deep underline"
                >
                  Open attachment <ExternalLink size={11} aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        )}
    </div>
  );
}
