"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Eye, RefreshCw, Send, Star, X } from "lucide-react";

type FunnelCounts = {
  sent: number;
  reviewed: number;
  avgRating: number | null;
  lowRatings: number;
  guestCodeRedemptions: number;
  memberReferralRedemptions: number;
  attributedRevenueThb: number;
};

type Readiness = {
  emailConfigured: boolean;
  reviewSecretConfigured: boolean;
  googleReviewConfigured: boolean;
  telegramConfigured: boolean;
};

type RecentFollowup = {
  bookingReference: string;
  routeSummary?: string | null;
  pickup?: string | null;
  dropoff?: string | null;
  pickupDate?: string | null;
  status: string;
  sentAt: string | null;
  reviewRating: number | null;
  referralCode: string | null;
  referralKind: "member_friend" | "guest_share" | null;
  redemptionsCount?: number;
  lastError?: string | null;
};

type PostTripLoopState = {
  enabled: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
  readiness: Readiness;
  stats: {
    last30d: FunnelCounts;
    allTime: FunnelCounts;
  };
  recent: RecentFollowup[];
};

type PreviewPayload = {
  bookingReference: string;
  subject: string;
  reviewPath: string;
  referralCodePreview: string | null;
  htmlPreview: string;
};

// The card always renders so the owner sees either the live control or why it is unavailable.
type Load =
  | { kind: "loading" }
  | { kind: "ready"; state: PostTripLoopState }
  | { kind: "owner_only" }
  | { kind: "failed" };

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Bangkok",
  });

const STATUS_BADGE: Record<string, { label: string; tone: string }> = {
  sent: { label: "Sent", tone: "border-emerald-300 bg-emerald-50 text-emerald-700" },
  pending: { label: "Pending", tone: "border-amber-300 bg-amber-50 text-amber-800" },
  sending: { label: "Sending", tone: "border-sky-300 bg-sky-50 text-sky-700" },
  skipped_reviewed: { label: "Reviewed", tone: "border-emerald-200 bg-emerald-50/70 text-emerald-700" },
  skipped_ineligible: { label: "Skipped", tone: "border-slate-300 bg-slate-50 text-slate-600" },
  failed_retryable: { label: "Retrying", tone: "border-amber-300 bg-amber-50 text-amber-800" },
  failed: { label: "Failed", tone: "border-red-300 bg-red-50 text-red-700" },
  outcome_unknown: { label: "Unknown", tone: "border-red-300 bg-red-50 text-red-700" },
};

function statusChip(status: string) {
  return STATUS_BADGE[status] ?? {
    label: status.replaceAll("_", " "),
    tone: "border-slate-300 bg-slate-50 text-slate-600",
  };
}

function rowRoute(row: RecentFollowup): string {
  if (row.routeSummary) return row.routeSummary;
  const parts = [row.pickup, row.dropoff].filter(Boolean);
  return parts.length ? parts.join(" → ") : "—";
}

function canSendNow(status: string): boolean {
  return status !== "sent" && status !== "skipped_reviewed" && status !== "outcome_unknown";
}

export function PostTripLoopCard({ id = "post-trip-loop" }: { id?: string }) {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [windowKey, setWindowKey] = useState<"last30d" | "allTime">("last30d");
  const [busyToggle, setBusyToggle] = useState(false);
  const [busyRef, setBusyRef] = useState<string | null>(null);
  const [manualRef, setManualRef] = useState("");
  const [feedback, setFeedback] = useState<{ tone: "info" | "error" | "success"; text: string } | null>(null);
  const [preview, setPreview] = useState<PreviewPayload | null>(null);

  const refresh = useCallback(async () => {
    setLoad((prev) => (prev.kind === "ready" ? prev : { kind: "loading" }));
    try {
      const res = await fetch("/api/admin/settings/post-trip-followup", { cache: "no-store" });
      if (res.status === 403 || res.status === 401) {
        setLoad({ kind: "owner_only" });
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as PostTripLoopState;
      setLoad({ kind: "ready", state: data });
    } catch {
      setLoad({ kind: "failed" });
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    if (!preview) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPreview(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [preview]);

  async function toggleEnabled(state: PostTripLoopState) {
    const nextOn = !state.enabled;
    if (
      nextOn &&
      !window.confirm(
        "Auto-send review & referral emails 2 hours after completed rides (last 72h lookback max)?",
      )
    ) {
      return;
    }
    setBusyToggle(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/settings/post-trip-followup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle", on: nextOn }),
      });
      if (res.status === 403 || res.status === 401) {
        setLoad({ kind: "owner_only" });
        return;
      }
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setFeedback({
          tone: "error",
          text: json.error ?? "Couldn't update the post-trip review loop setting. Please try again.",
        });
        return;
      }
      setFeedback({
        tone: "success",
        text: nextOn
          ? "Auto post-trip review & referral loop is ON. Eligible completed rides will email 2 hours after completion."
          : "Auto post-trip review & referral loop is OFF. No automated emails will be sent.",
      });
      await refresh();
    } catch {
      setFeedback({
        tone: "error",
        text: "Couldn't reach the server. Check your connection and try again.",
      });
    } finally {
      setBusyToggle(false);
    }
  }

  async function handlePreview(reference: string) {
    const cleanRef = reference.trim().toUpperCase();
    if (!cleanRef) {
      setFeedback({ tone: "error", text: "Enter a booking reference to preview." });
      return;
    }
    setBusyRef(`preview:${cleanRef}`);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/settings/post-trip-followup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "preview", bookingReference: cleanRef }),
      });
      if (res.status === 403 || res.status === 401) {
        setLoad({ kind: "owner_only" });
        return;
      }
      const json = (await res.json().catch(() => ({}))) as Partial<PreviewPayload> & {
        error?: string;
      };
      if (!res.ok || !json.htmlPreview || !json.subject) {
        setFeedback({
          tone: "error",
          text: json.error ?? `Couldn't generate preview for ${cleanRef}.`,
        });
        return;
      }
      setPreview({
        bookingReference: cleanRef,
        subject: json.subject,
        reviewPath: json.reviewPath ?? "",
        referralCodePreview: json.referralCodePreview ?? null,
        htmlPreview: json.htmlPreview,
      });
    } catch {
      setFeedback({ tone: "error", text: `Network error previewing ${cleanRef}.` });
    } finally {
      setBusyRef(null);
    }
  }

  async function handleSendNow(reference: string) {
    const cleanRef = reference.trim().toUpperCase();
    if (!cleanRef) {
      setFeedback({ tone: "error", text: "Enter a booking reference to send." });
      return;
    }
    if (!window.confirm(`Send the post-trip review & referral email for ${cleanRef} now?`)) {
      return;
    }
    setBusyRef(`send:${cleanRef}`);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/settings/post-trip-followup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send_now", bookingReference: cleanRef }),
      });
      if (res.status === 403 || res.status === 401) {
        setLoad({ kind: "owner_only" });
        return;
      }
      const json = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!res.ok) {
        setFeedback({
          tone: "error",
          text: json.error ?? `Couldn't send follow-up email for ${cleanRef}.`,
        });
        return;
      }
      setFeedback({
        tone: "success",
        text: json.message ?? `Post-trip review email sent for ${cleanRef}.`,
      });
      setManualRef("");
      await refresh();
    } catch {
      setFeedback({ tone: "error", text: `Network error sending follow-up for ${cleanRef}.` });
    } finally {
      setBusyRef(null);
    }
  }

  const state = load.kind === "ready" ? load.state : null;
  const counts = state ? state.stats[windowKey] : null;
  const reviewRate =
    counts && counts.sent > 0 ? Math.round((counts.reviewed / counts.sent) * 100) : null;
  const totalRedemptions = counts
    ? counts.guestCodeRedemptions + counts.memberReferralRedemptions
    : 0;
  const missingRequired = Boolean(
    state && (!state.readiness.emailConfigured || !state.readiness.reviewSecretConfigured),
  );

  return (
    <section
      id={id}
      className="scroll-mt-6 rounded-2xl border border-slate-200 bg-white p-5"
      aria-busy={load.kind === "loading"}
    >
      {/* Header & Owner Kill Switch */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[16px] font-bold text-ink">
              Auto post-trip review &amp; referral loop
            </h2>
            {state && (
              <span
                className={`rounded-md px-2 py-0.5 text-[12px] font-semibold ${
                  state.enabled
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                {state.enabled ? "On" : "Off"}
              </span>
            )}
          </div>
          <p className="mt-1 text-[14px] text-slate-600">
            Emails riders 2 hours after a completed trip with a signed review link and personal ฿100 share/repeat code (max 72h lookback). 4–5★ riders see Google/TripAdvisor + code; 1–3★ riders route to WhatsApp recovery + Telegram alert.
          </p>
          {state?.updatedAt && (
            <p className="mt-1 text-[12px] text-slate-500">
              Last changed {when(state.updatedAt)}
              {state.updatedBy ? ` by ${state.updatedBy}` : ""}
            </p>
          )}
        </div>

        {state && (
          <button
            type="button"
            role="switch"
            aria-checked={state.enabled}
            aria-label="Auto post-trip review and referral loop"
            disabled={busyToggle}
            onClick={() => void toggleEnabled(state)}
            className={`relative mt-0.5 h-7 w-12 shrink-0 cursor-pointer rounded-full transition ${
              state.enabled ? "bg-brand" : "bg-slate-300"
            } disabled:cursor-not-allowed disabled:opacity-60`}
          >
            <span
              className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition ${
                state.enabled ? "left-[22px]" : "left-0.5"
              }`}
            />
          </button>
        )}
      </div>

      {/* Loading / Owner-Only / Error States (Card Never Disappears) */}
      {load.kind === "loading" && (
        <p className="mt-3 text-[13px] text-slate-500">Loading…</p>
      )}
      {load.kind === "owner_only" && (
        <p className="mt-3 text-[13px] font-semibold text-slate-700">
          Only the owner can view or change the post-trip review &amp; referral loop.
        </p>
      )}
      {load.kind === "failed" && (
        <p role="alert" className="mt-3 text-[13px] font-semibold text-red-700">
          Couldn&apos;t load the post-trip review &amp; referral loop.{" "}
          <button
            type="button"
            onClick={() => void refresh()}
            className="cursor-pointer underline"
          >
            Try again
          </button>
        </p>
      )}

      {feedback && (
        <p
          role={feedback.tone === "error" ? "alert" : "status"}
          className={`mt-3 rounded-xl border px-3.5 py-2.5 text-[13px] font-semibold ${
            feedback.tone === "error"
              ? "border-red-200 bg-red-50 text-red-700"
              : feedback.tone === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-slate-200 bg-slate-50 text-slate-700"
          }`}
        >
          {feedback.text}
        </p>
      )}

      {state && counts && (
        <div className="mt-5 space-y-5">
          {/* Readiness Badges */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ["Email (Resend)", state.readiness.emailConfigured, true],
                  ["Review secret", state.readiness.reviewSecretConfigured, true],
                  ["Google Review URL", state.readiness.googleReviewConfigured, false],
                  ["Telegram alerts", state.readiness.telegramConfigured, false],
                ] as const
              ).map(([label, ok, required]) => (
                <span
                  key={label}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[12px] font-medium ${
                    ok
                      ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                      : required
                        ? "border-red-300 bg-red-50 text-red-700"
                        : "border-amber-300 bg-amber-50 text-amber-800"
                  }`}
                >
                  <span
                    className={`size-1.5 rounded-full ${
                      ok ? "bg-emerald-500" : required ? "bg-red-500" : "bg-amber-500"
                    }`}
                    aria-hidden="true"
                  />
                  {label}: {ok ? "Ready" : required ? "Missing" : "Optional"}
                </span>
              ))}
            </div>

            {missingRequired && (
              <p className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] font-medium text-amber-900">
                <AlertTriangle size={15} className="shrink-0 text-amber-700" aria-hidden="true" />
                <span>
                  Automated sending stays safely paused until both Resend email and a review signing secret are configured.
                </span>
              </p>
            )}
          </div>

          {/* Funnel KPIs Strip (30d / All-Time) */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13px] font-bold uppercase tracking-wide text-slate-600">
                Funnel performance
              </p>
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[12px] font-semibold">
                <button
                  type="button"
                  onClick={() => setWindowKey("last30d")}
                  className={`cursor-pointer rounded-md px-2.5 py-1 transition ${
                    windowKey === "last30d"
                      ? "bg-ink text-white"
                      : "text-slate-600 hover:text-ink"
                  }`}
                >
                  Last 30 days
                </button>
                <button
                  type="button"
                  onClick={() => setWindowKey("allTime")}
                  className={`cursor-pointer rounded-md px-2.5 py-1 transition ${
                    windowKey === "allTime"
                      ? "bg-ink text-white"
                      : "text-slate-600 hover:text-ink"
                  }`}
                >
                  All time
                </button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200/80 bg-white p-3">
                <p className="text-[12px] font-medium text-slate-500">Emails sent</p>
                <p className="mt-1 text-[22px] font-bold tabular-nums text-ink">
                  {counts.sent.toLocaleString("en-US")}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-white p-3">
                <p className="text-[12px] font-medium text-slate-500">Reviews</p>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <p className="text-[22px] font-bold tabular-nums text-ink">
                    {counts.reviewed.toLocaleString("en-US")}
                  </p>
                  {reviewRate !== null && (
                    <span className="text-[12px] font-semibold text-emerald-700">
                      ({reviewRate}%)
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[11.5px] text-slate-500">
                  {counts.avgRating !== null ? `Avg ${counts.avgRating.toFixed(1)}★` : "No ratings yet"}
                  {counts.lowRatings > 0 ? ` · ${counts.lowRatings} low (1–3★)` : ""}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-white p-3">
                <p className="text-[12px] font-medium text-slate-500">Code redemptions</p>
                <p className="mt-1 text-[22px] font-bold tabular-nums text-ink">
                  {totalRedemptions.toLocaleString("en-US")}
                </p>
                <p className="mt-0.5 text-[11.5px] text-slate-500">
                  {counts.guestCodeRedemptions} guest · {counts.memberReferralRedemptions} member
                </p>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-white p-3">
                <p className="text-[12px] font-medium text-slate-500">Attributed revenue</p>
                <p className="mt-1 text-[22px] font-bold tabular-nums text-ink">
                  ฿{counts.attributedRevenueThb.toLocaleString("en-US")}
                </p>
              </div>
            </div>
          </div>

          {/* Manual Preview / Send-Now Bar */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label htmlFor="post-trip-manual-ref" className="sr-only">
              Booking reference for preview or manual send
            </label>
            <input
              id="post-trip-manual-ref"
              type="text"
              value={manualRef}
              onChange={(e) => setManualRef(e.target.value.toUpperCase())}
              placeholder="Booking ref (e.g. WD-123456)"
              className="min-h-tap flex-1 rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-[13.5px] text-ink placeholder:font-sans placeholder:text-slate-400 focus:border-brand focus:outline-none"
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!manualRef.trim() || busyRef !== null}
                onClick={() => void handlePreview(manualRef)}
                className="inline-flex min-h-tap cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-[13px] font-semibold text-ink transition hover:border-brand disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Eye size={14} aria-hidden="true" />
                <span>Preview</span>
              </button>
              <button
                type="button"
                disabled={!manualRef.trim() || busyRef !== null}
                onClick={() => void handleSendNow(manualRef)}
                className="inline-flex min-h-tap cursor-pointer items-center gap-1.5 rounded-xl bg-ink px-3.5 text-[13px] font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send size={14} aria-hidden="true" />
                <span>Send now</span>
              </button>
              <button
                type="button"
                onClick={() => void refresh()}
                aria-label="Refresh post-trip loop"
                className="inline-flex min-h-tap cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-slate-600 transition hover:border-brand hover:text-ink"
              >
                <RefreshCw size={14} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Compact Recent 20 Follow-Ups Table */}
          <div>
            <h3 className="text-[13px] font-bold uppercase tracking-wide text-slate-600">
              Recent follow-ups ({state.recent.length})
            </h3>
            {state.recent.length === 0 ? (
              <p className="mt-2 rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center text-[13px] text-slate-500">
                No post-trip follow-ups recorded yet. Completed rides appear here automatically.
              </p>
            ) : (
              <div className="mt-2 overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11.5px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="px-3 py-2.5">Booking</th>
                      <th className="px-3 py-2.5">Route</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Rating</th>
                      <th className="px-3 py-2.5">Code</th>
                      <th className="px-3 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {state.recent.map((row) => {
                      const chip = statusChip(row.status);
                      const isRowBusy =
                        busyRef === `preview:${row.bookingReference}` ||
                        busyRef === `send:${row.bookingReference}`;
                      return (
                        <tr key={row.bookingReference} className="hover:bg-slate-50/70">
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[12.5px] font-semibold text-ink">
                            {row.bookingReference}
                            {row.pickupDate && (
                              <span className="block font-sans text-[11px] font-normal text-slate-500">
                                {row.pickupDate}
                              </span>
                            )}
                          </td>
                          <td className="max-w-[200px] truncate px-3 py-2.5 text-slate-700" title={rowRoute(row)}>
                            {rowRoute(row)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11.5px] font-semibold ${chip.tone}`}
                            >
                              {chip.label}
                            </span>
                            {row.sentAt && (
                              <span className="block text-[11px] text-slate-500">
                                {when(row.sentAt)}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            {row.reviewRating !== null ? (
                              <span
                                className={`inline-flex items-center gap-1 font-semibold tabular-nums ${
                                  row.reviewRating <= 3 ? "text-red-700" : "text-emerald-700"
                                }`}
                              >
                                <Star size={12} className="fill-current" aria-hidden="true" />
                                {row.reviewRating}/5
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            {row.referralCode ? (
                              <div>
                                <span className="font-mono text-[12px] font-semibold text-ink">
                                  {row.referralCode}
                                </span>
                                <span className="block text-[11px] text-slate-500">
                                  {row.referralKind === "member_friend" ? "Member" : "Guest"}
                                  {typeof row.redemptionsCount === "number" && row.redemptionsCount > 0
                                    ? ` · ${row.redemptionsCount} used`
                                    : ""}
                                </span>
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isRowBusy || busyRef !== null}
                                onClick={() => void handlePreview(row.bookingReference)}
                                className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[12px] font-semibold text-slate-700 hover:border-brand hover:text-ink disabled:opacity-50"
                              >
                                Preview
                              </button>
                              {canSendNow(row.status) && (
                                <button
                                  type="button"
                                  disabled={isRowBusy || busyRef !== null}
                                  onClick={() => void handleSendNow(row.bookingReference)}
                                  className="cursor-pointer rounded-lg bg-ink px-2.5 py-1 text-[12px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                                >
                                  Send now
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sandboxed Email Preview Modal */}
      {preview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="post-trip-preview-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreview(null);
          }}
        >
          <div className="flex max-h-[88dvh] w-full max-w-[680px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div className="min-w-0">
                <h3 id="post-trip-preview-title" className="text-[16px] font-bold text-ink">
                  Email preview · {preview.bookingReference}
                </h3>
                <p className="mt-0.5 truncate text-[13px] text-slate-600">
                  Subject: <strong className="font-semibold text-ink">{preview.subject}</strong>
                </p>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-slate-500">
                  {preview.reviewPath && (
                    <span className="truncate font-mono">Link: {preview.reviewPath}</span>
                  )}
                  {preview.referralCodePreview && (
                    <span className="font-mono font-semibold text-brand-darker">
                      Code: {preview.referralCodePreview}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreview(null)}
                aria-label="Close email preview"
                className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-ink"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 p-3">
              <iframe
                sandbox=""
                srcDoc={preview.htmlPreview}
                title={`Post-trip email preview for ${preview.bookingReference}`}
                className="h-[520px] max-h-[65dvh] w-full rounded-xl border border-slate-200 bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
