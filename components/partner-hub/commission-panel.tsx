"use client";

import {
  AlertCircle,
  BadgePercent,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  Hourglass,
  MapPin,
  RefreshCw,
  Search,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import { AnalyticsPanel } from "@/components/partner/analytics-panel";
import { PartnerListSkeleton, SkeletonReveal } from "@/components/ui/skeleton-reveal";
import type { PartnerCommissionEntryDto } from "@/lib/partner-hub";
import type {
  PartnerCommissionFilter,
  PartnerCommissionPayoutStatus,
} from "@/lib/partner-hub-rules";
import { VEHICLES } from "@/lib/vehicles";

type CommissionResponse = {
  items: PartnerCommissionEntryDto[];
  total: number;
  limit: number;
  offset: number;
  summary: {
    totalEarnedMinor: number;
    paidOutMinor: number;
    awaitingPayoutMinor: number;
    pendingMinor: number;
    earnedCount: number;
    paidCount: number;
    awaitingPayoutCount: number;
    pendingCount: number;
    cancelledCount: number;
    commissionPercent: number;
    discountPercent: number;
    referralCode: string;
  };
};

const FILTERS: { value: PartnerCommissionFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "awaiting_payout", label: "Awaiting payout" },
  { value: "paid", label: "Paid" },
  { value: "pending", label: "Pending" },
  { value: "cancelled", label: "Cancelled" },
];

const thb = (amount: number) => `฿${amount.toLocaleString("en-US")}`;

function formatMinorThb(minor: number): string {
  const safe = Number.isFinite(minor) && minor > 0 ? minor : 0;
  const baht = safe / 100;
  if (safe % 100 === 0) {
    return `฿${baht.toLocaleString("en-US")}`;
  }
  return `฿${baht.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatSettledDate(iso: string | null): string | null {
  if (!iso) return null;
  return iso.slice(0, 10);
}

function attributionLabel(via: string): string {
  if (via === "portal") return "Partner portal";
  if (via === "qr") return "QR code";
  if (via === "code") return "Referral code";
  if (via === "admin") return "Admin";
  return via;
}

const vehicleLabel = (id: string) => VEHICLES[id as keyof typeof VEHICLES]?.name ?? id;

function PayoutStatusBadge({ status }: { status: PartnerCommissionPayoutStatus }) {
  if (status === "paid") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-[12px] font-bold text-success">
        <CheckCircle2 size={13} aria-hidden="true" />
        Paid
      </span>
    );
  }
  if (status === "awaiting_payout") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ph-badge-bg)] px-2.5 py-1 text-[12px] font-bold text-[var(--ph-badge-text)]">
        <Hourglass size={13} aria-hidden="true" />
        Awaiting payout
      </span>
    );
  }
  if (status === "cancelled") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2.5 py-1 text-[12px] font-bold text-danger">
        <XCircle size={13} aria-hidden="true" />
        Cancelled
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-1 text-[12px] font-bold text-warning">
      <Clock3 size={13} aria-hidden="true" />
      Pending
    </span>
  );
}

export function PartnerCommissionPanel() {
  const [status, setStatus] = useState<PartnerCommissionFilter>("all");
  const [query, setQuery] = useState("");
  const [data, setData] = useState<CommissionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<PartnerCommissionEntryDto | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const loadCommissions = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ status, limit: "50", offset: "0" });
      if (query.trim()) params.set("q", query.trim());
      const res = await fetch(`/api/partner-hub/commission?${params.toString()}`, {
        cache: "no-store",
      });
      const body = (await res.json().catch(() => ({}))) as CommissionResponse & { error?: string };
      if (!res.ok) {
        setError(body.error ?? "Could not load commission ledger.");
      } else {
        setData(body);
      }
    } catch {
      setError("Network error while loading commission ledger.");
    } finally {
      setLoading(false);
    }
  }, [status, query]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadCommissions();
    }, 180);
    return () => window.clearTimeout(t);
  }, [loadCommissions]);

  async function copyReferralCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  }

  const summary = data?.summary ?? {
    totalEarnedMinor: 0,
    paidOutMinor: 0,
    awaitingPayoutMinor: 0,
    pendingMinor: 0,
    earnedCount: 0,
    paidCount: 0,
    awaitingPayoutCount: 0,
    pendingCount: 0,
    cancelledCount: 0,
    commissionPercent: 8,
    discountPercent: 5,
    referralCode: "",
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-black tracking-[-.03em] text-[var(--ph-text)] sm:text-[32px]">
            Commission
          </h1>
          <p className="mt-1 text-[14px] text-[var(--ph-text-muted)]">
            Track earned commissions, upcoming payouts, and settlement history for completed rides.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadCommissions()}
          className="inline-flex min-h-tap items-center gap-2 rounded-full border border-[var(--ph-border)] bg-[var(--ph-surface)] px-4 text-[14px] font-bold text-[var(--ph-text)] transition hover:border-brand"
        >
          {loading ? <FadeArc className="size-[15px]" aria-hidden="true" /> : <RefreshCw size={15} aria-hidden="true" />}
          Refresh
        </button>
      </header>

      {/* Commission KPI cards */}
      <section aria-label="Commission summary" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          {
            label: "Total earned",
            value: formatMinorThb(summary.totalEarnedMinor),
            note: `${summary.earnedCount} completed ${summary.earnedCount === 1 ? "ride" : "rides"}`,
          },
          {
            label: "Awaiting payout",
            value: formatMinorThb(summary.awaitingPayoutMinor),
            note: `${summary.awaitingPayoutCount} ready to settle`,
          },
          {
            label: "Paid out",
            value: formatMinorThb(summary.paidOutMinor),
            note: `${summary.paidCount} settled`,
          },
          {
            label: "Pending",
            value: formatMinorThb(summary.pendingMinor),
            note: `${summary.pendingCount} upcoming`,
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] p-4 shadow-[var(--ph-shadow)]"
          >
            <p className="text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">
              {item.label}
            </p>
            <p className="mt-1 text-[24px] font-black tabular-nums text-[var(--ph-text)] sm:text-[26px]">
              {item.value}
            </p>
            <p className="mt-0.5 text-[12px] text-[var(--ph-text-muted)]">{item.note}</p>
          </div>
        ))}
      </section>

      {/* Active partner rate & referral code strip */}
      <section
        aria-label="Partner commission terms"
        className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] p-4 shadow-[var(--ph-shadow)]"
      >
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--ph-badge-bg)] text-[var(--ph-badge-text)]">
            <BadgePercent size={20} aria-hidden="true" />
          </span>
          <div>
            <p className="text-[15px] font-bold text-[var(--ph-text)]">
              {summary.commissionPercent}% commission on every completed transfer
            </p>
            <p className="text-[13px] text-[var(--ph-text-muted)]">
              Guests receive {summary.discountPercent}% off when booking with your referral code. Commissions become payable once a ride is completed.
            </p>
          </div>
        </div>
        {summary.referralCode && (
          <div className="flex items-center gap-2 rounded-full border border-[var(--ph-border)] bg-[var(--ph-surface-subtle)] py-1 pl-3.5 pr-1.5">
            <span className="text-[12px] font-semibold text-[var(--ph-text-muted)]">Code</span>
            <code className="font-mono text-[13px] font-bold text-[var(--ph-nav-active-text)]">
              {summary.referralCode}
            </code>
            <button
              type="button"
              onClick={() => void copyReferralCode(summary.referralCode)}
              aria-label={`Copy referral code ${summary.referralCode}`}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-[var(--ph-surface)] px-3 text-[12px] font-bold text-[var(--ph-text)] transition hover:border-brand"
            >
              {copiedCode ? (
                <>
                  <Check size={13} aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy size={13} aria-hidden="true" />
                  Copy
                </>
              )}
            </button>
          </div>
        )}
      </section>

      {/* Performance Analytics & Monthly Statement CSV */}
      <AnalyticsPanel
        analyticsEndpoint="/api/partner-hub/analytics"
        statementEndpoint="/api/partner-hub/statement"
        theme="partner-hub"
      />

      {/* Search & Status Filter Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search
            size={17}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ph-text-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search reference, guest, or route…"
            aria-label="Search commission ledger"
            className="min-h-tap w-full rounded-full border border-[var(--ph-border)] bg-[var(--ph-surface)] pl-10 pr-4 text-[16px] text-[var(--ph-text)] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25"
          />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter commissions by status">
          {FILTERS.map((f) => {
            const active = status === f.value;
            return (
              <button
                key={f.value}
                type="button"
                aria-pressed={active}
                onClick={() => setStatus(f.value)}
                className={`min-h-tap rounded-full px-3.5 text-[13px] font-bold transition ${
                  active
                    ? "bg-brand text-ink"
                    : "border border-[var(--ph-border)] bg-[var(--ph-surface)] text-[var(--ph-text-muted)] hover:text-[var(--ph-text)]"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Error alert */}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-danger-soft px-4 py-3.5 text-[14px] font-semibold text-danger"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle size={18} aria-hidden="true" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => void loadCommissions()}
            className="min-h-tap rounded-full bg-white px-4 text-[13px] font-bold text-danger shadow-xs"
          >
            Try again
          </button>
        </div>
      )}

      {/* Commission ledger */}
      <SkeletonReveal
        loading={loading && !data}
        skeleton={<PartnerListSkeleton rows={4} />}
        loadingLabel="Loading commission ledger…"
        readyLabel="Commission ledger loaded"
      >
        <div>
          {!loading && !error && data && data.items.length === 0 && (
            <div className="rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] px-6 py-12 text-center shadow-[var(--ph-shadow)]">
              <span className="mx-auto grid size-12 place-items-center rounded-full bg-[var(--ph-surface-subtle)] text-[var(--ph-text-muted)]">
                <Wallet size={24} aria-hidden="true" />
              </span>
              <h2 className="mt-4 text-[18px] font-bold text-[var(--ph-text)]">No commission entries yet</h2>
              <p className="mx-auto mt-1 max-w-md text-[14px] text-[var(--ph-text-muted)]">
                {query || status !== "all"
                  ? "Try clearing your search or switching the status filter."
                  : "Commission earnings will appear here automatically as guests book transfers with your partner code."}
              </p>
            </div>
          )}

          {data && data.items.length > 0 && (
            <>
              {/* Desktop ledger table */}
              <div className="hidden overflow-hidden rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] shadow-[var(--ph-shadow)] md:block">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[14px]">
                    <thead className="border-b border-[var(--ph-border)] bg-[var(--ph-surface-subtle)] text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">
                      <tr>
                        <th className="px-5 py-3.5">Reference</th>
                        <th className="px-5 py-3.5">Pickup</th>
                        <th className="px-5 py-3.5">Guest &amp; route</th>
                        <th className="px-5 py-3.5 text-right">Booking fare</th>
                        <th className="px-5 py-3.5 text-right">Commission</th>
                        <th className="px-5 py-3.5">Payout status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--ph-border)]">
                      {data.items.map((item) => {
                        const settledDate = formatSettledDate(item.settledAt);
                        return (
                          <tr
                            key={item.reference}
                            onClick={() => setSelected(item)}
                            className="cursor-pointer transition hover:bg-[var(--ph-surface-subtle)]"
                          >
                            <td className="px-5 py-3.5">
                              <span className="block font-mono text-[13px] font-bold text-[var(--ph-text)]">
                                {item.reference}
                              </span>
                              <span className="text-[11px] font-semibold text-[var(--ph-text-muted)]">
                                {attributionLabel(item.attributionVia)}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5">
                              <span className="block font-semibold text-[var(--ph-text)]">{item.pickupDate}</span>
                              <span className="text-[12px] text-[var(--ph-text-muted)]">{item.pickupTime}</span>
                            </td>
                            <td className="max-w-[280px] px-5 py-3.5">
                              <span className="block font-semibold text-[var(--ph-text)]">{item.customerName}</span>
                              <span className="line-clamp-1 text-[12px] text-[var(--ph-text-muted)]">
                                {item.pickupLocation} → {item.dropoffLocation}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5 text-right font-semibold tabular-nums text-[var(--ph-text-muted)]">
                              {thb(item.totalThb)}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5 text-right">
                              <span
                                className={`font-black tabular-nums ${
                                  item.payoutStatus === "cancelled"
                                    ? "text-[var(--ph-text-muted)] line-through"
                                    : "text-[var(--ph-text)]"
                                }`}
                              >
                                {formatMinorThb(item.commissionMinor)}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5">
                              <PayoutStatusBadge status={item.payoutStatus} />
                              {settledDate && (
                                <span className="mt-1 block text-[11px] text-[var(--ph-text-muted)]">
                                  Settled {settledDate}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile stacked commission cards */}
              <ul className="grid gap-3 md:hidden">
                {data.items.map((item) => {
                  const settledDate = formatSettledDate(item.settledAt);
                  return (
                    <li key={item.reference}>
                      <button
                        type="button"
                        onClick={() => setSelected(item)}
                        className="w-full rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] p-4 text-left shadow-[var(--ph-shadow)] transition hover:border-brand"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[13px] font-bold text-[var(--ph-text)]">
                            {item.reference}
                          </span>
                          <PayoutStatusBadge status={item.payoutStatus} />
                        </div>
                        <p className="mt-2 text-[15px] font-bold text-[var(--ph-text)]">{item.customerName}</p>
                        <p className="mt-0.5 line-clamp-2 text-[13px] text-[var(--ph-text-muted)]">
                          {item.pickupLocation} → {item.dropoffLocation}
                        </p>
                        <div className="mt-3 flex items-end justify-between border-t border-[var(--ph-border)] pt-2.5 text-[13px]">
                          <div>
                            <span className="block text-[var(--ph-text-muted)]">
                              {item.pickupDate} · {item.pickupTime}
                            </span>
                            <span className="text-[12px] text-[var(--ph-text-muted)]">
                              Fare {thb(item.totalThb)}
                              {settledDate ? ` · Settled ${settledDate}` : ""}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="block text-[11px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">
                              Commission
                            </span>
                            <span
                              className={`text-[16px] font-black tabular-nums ${
                                item.payoutStatus === "cancelled"
                                  ? "text-[var(--ph-text-muted)] line-through"
                                  : "text-[var(--ph-text)]"
                              }`}
                            >
                              {formatMinorThb(item.commissionMinor)}
                            </span>
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </SkeletonReveal>

      {/* Commission entry detail modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Commission details for ${selected.reference}`}
        >
          <button
            type="button"
            aria-label="Close commission details"
            onClick={() => setSelected(null)}
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
          />
          <div className="relative z-10 w-full max-w-lg rounded-t-3xl border border-[var(--ph-border)] bg-[var(--ph-surface)] p-6 shadow-2xl sm:rounded-card">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-[13px] font-bold text-[var(--ph-nav-active-text)]">
                  {selected.reference}
                </p>
                <h2 className="mt-1 text-[20px] font-black text-[var(--ph-text)]">{selected.customerName}</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close commission details"
                className="grid size-tap place-items-center rounded-full bg-[var(--ph-surface-subtle)] text-[var(--ph-text)]"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <PayoutStatusBadge status={selected.payoutStatus} />
              <span className="rounded-full bg-[var(--ph-surface-subtle)] px-3 py-1 text-[12px] font-semibold text-[var(--ph-text-muted)]">
                {vehicleLabel(selected.vehicleType)}
              </span>
              <span className="rounded-full bg-[var(--ph-surface-subtle)] px-3 py-1 text-[12px] font-semibold text-[var(--ph-text-muted)]">
                {attributionLabel(selected.attributionVia)}
              </span>
            </div>

            <dl className="mt-5 grid gap-3.5 text-[14px]">
              <div className="rounded-xl bg-[var(--ph-surface-subtle)] p-3.5">
                <dt className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">
                  <MapPin size={14} aria-hidden="true" />
                  Route
                </dt>
                <dd className="mt-1 font-semibold text-[var(--ph-text)]">
                  {selected.pickupLocation} → {selected.dropoffLocation}
                </dd>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <dt className="text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">
                    Pickup
                  </dt>
                  <dd className="mt-0.5 font-semibold text-[var(--ph-text)]">
                    {selected.pickupDate} · {selected.pickupTime}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">
                    Guest contact
                  </dt>
                  <dd className="mt-0.5 font-semibold text-[var(--ph-text)]">
                    {selected.customerContactMasked ?? "Private"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">
                    Booking fare
                  </dt>
                  <dd className="mt-0.5 font-bold tabular-nums text-[var(--ph-text)]">
                    {thb(selected.totalThb)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">
                    Commission ({summary.commissionPercent}%)
                  </dt>
                  <dd className="mt-0.5 font-black tabular-nums text-[var(--ph-text)]">
                    {formatMinorThb(selected.commissionMinor)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">
                    Ride status
                  </dt>
                  <dd className="mt-0.5 font-semibold capitalize text-[var(--ph-text)]">
                    {selected.bookingStatus.replace(/_/g, " ")}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">
                    Settlement
                  </dt>
                  <dd className="mt-0.5 font-semibold text-[var(--ph-text)]">
                    {formatSettledDate(selected.settledAt) ??
                      (selected.payoutStatus === "awaiting_payout"
                        ? "Next payout cycle"
                        : selected.payoutStatus === "cancelled"
                          ? "Not applicable"
                          : "After ride completes")}
                  </dd>
                </div>
              </div>
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}
