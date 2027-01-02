"use client";

import { AlertCircle, CheckCircle2, History, RefreshCw, Search, UserRound, XCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import { PartnerListSkeleton, SkeletonReveal } from "@/components/ui/skeleton-reveal";
import type { PartnerCustomerHistoryDto } from "@/lib/partner-hub";

type HistoryResponse = {
  customers: PartnerCustomerHistoryDto[];
  total: number;
  limit: number;
  offset: number;
  summary: {
    totalCustomers: number;
    completedCount: number;
    cancelledCount: number;
  };
};

const thb = (amount: number) => `฿${amount.toLocaleString("en-US")}`;

export function PartnerHistoryPanel() {
  const [query, setQuery] = useState("");
  const [data, setData] = useState<HistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ limit: "50", offset: "0" });
      if (query.trim()) params.set("q", query.trim());
      const res = await fetch(`/api/partner-hub/history?${params.toString()}`, { cache: "no-store" });
      const body = (await res.json().catch(() => ({}))) as HistoryResponse & { error?: string };
      if (!res.ok) {
        setError(body.error ?? "Could not load customer history.");
      } else {
        setData(body);
      }
    } catch {
      setError("Network error while loading customer history.");
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadHistory();
    }, 180);
    return () => window.clearTimeout(t);
  }, [loadHistory]);

  const summary = data?.summary ?? { totalCustomers: 0, completedCount: 0, cancelledCount: 0 };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-black tracking-[-.03em] text-[var(--ph-text)] sm:text-[32px]">History</h1>
          <p className="mt-1 text-[14px] text-[var(--ph-text-muted)]">
            Past transfer history of your customers, with privacy-safe masked contact details.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadHistory()}
          className="inline-flex min-h-tap items-center gap-2 rounded-full border border-[var(--ph-border)] bg-[var(--ph-surface)] px-4 text-[14px] font-bold text-[var(--ph-text)] transition hover:border-brand"
        >
          {loading ? <FadeArc className="size-[15px]" aria-hidden="true" /> : <RefreshCw size={15} aria-hidden="true" />}
          Refresh
        </button>
      </header>

      {/* Summary metrics */}
      <section aria-label="Customer history summary" className="grid grid-cols-3 gap-3">
        {[
          { label: "Customers", value: summary.totalCustomers },
          { label: "Completed rides", value: summary.completedCount },
          { label: "Cancelled", value: summary.cancelledCount },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] p-4 shadow-[var(--ph-shadow)]"
          >
            <p className="text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">{item.label}</p>
            <p className="mt-1 text-[24px] font-black tabular-nums text-[var(--ph-text)] sm:text-[26px]">
              {item.value}
            </p>
          </div>
        ))}
      </section>

      {/* Search */}
      <div className="relative max-w-md">
        <Search
          size={17}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ph-text-muted)]"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search customer name, booking ref, or route…"
          aria-label="Search customer history"
          className="min-h-tap w-full rounded-full border border-[var(--ph-border)] bg-[var(--ph-surface)] pl-10 pr-4 text-[16px] text-[var(--ph-text)] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25"
        />
      </div>

      {/* Error */}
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
            onClick={() => void loadHistory()}
            className="min-h-tap rounded-full bg-white px-4 text-[13px] font-bold text-danger shadow-xs"
          >
            Try again
          </button>
        </div>
      )}

      {/* Customer history wrapped in GPU-composited SkeletonReveal for zero layout jump */}
      <SkeletonReveal
        loading={loading && !data}
        skeleton={<PartnerListSkeleton rows={3} tall />}
        loadingLabel="Loading customer history…"
        readyLabel="Customer history loaded"
      >
        <div>
          {/* Empty */}
          {!loading && !error && data && data.customers.length === 0 && (
            <div className="rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] px-6 py-12 text-center shadow-[var(--ph-shadow)]">
              <span className="mx-auto grid size-12 place-items-center rounded-full bg-[var(--ph-surface-subtle)] text-[var(--ph-text-muted)]">
                <History size={24} aria-hidden="true" />
              </span>
              <h2 className="mt-4 text-[18px] font-bold text-[var(--ph-text)]">No customer history yet</h2>
              <p className="mx-auto mt-1 max-w-md text-[14px] text-[var(--ph-text-muted)]">
                {query
                  ? "No customers match that search."
                  : "Once your referred guests complete transfers, their history will appear here."}
              </p>
            </div>
          )}

          {/* Customer history cards */}
          {data && data.customers.length > 0 && (
        <ul className="grid gap-4">
          {data.customers.map((customer) => (
            <li
              key={customer.customerKey}
              className="rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] p-5 shadow-[var(--ph-shadow)]"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--ph-surface-subtle)] text-[var(--ph-text-muted)]">
                    <UserRound size={19} aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-[17px] font-bold text-[var(--ph-text)]">{customer.customerName}</h2>
                    <p className="text-[13px] text-[var(--ph-text-muted)]">
                      {[customer.maskedPhone, customer.maskedEmail].filter(Boolean).join(" · ") || "Private contact"}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-[16px] font-black tabular-nums text-[var(--ph-text)]">
                    {thb(customer.totalSpendThb)}
                  </p>
                  <p className="text-[12px] text-[var(--ph-text-muted)]">
                    {customer.totalBookings} {customer.totalBookings === 1 ? "ride" : "rides"} · Last{" "}
                    {customer.lastPickupDate}
                  </p>
                </div>
              </div>

              {customer.recentBookings.length > 0 && (
                <ul className="mt-4 divide-y divide-[var(--ph-border)] rounded-xl border border-[var(--ph-border)] bg-[var(--ph-surface-subtle)] px-3.5">
                  {customer.recentBookings.map((ride) => {
                    const isCancelled =
                      ride.status === "cancelled" || ride.status === "no_show" || ride.status === "binned";
                    return (
                      <li key={ride.reference} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[13px]">
                        <div className="min-w-0 flex-1">
                          <span className="font-mono text-[12px] font-bold text-[var(--ph-nav-active-text)]">
                            {ride.reference}
                          </span>
                          <span className="mx-2 text-[var(--ph-text-muted)]">·</span>
                          <span className="font-semibold text-[var(--ph-text)]">
                            {ride.pickupLocation} → {ride.dropoffLocation}
                          </span>
                          <span className="block text-[12px] text-[var(--ph-text-muted)]">
                            {ride.pickupDate} {ride.pickupTime}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                              isCancelled ? "bg-danger-soft text-danger" : "bg-success-soft text-success"
                            }`}
                          >
                            {isCancelled ? (
                              <XCircle size={12} aria-hidden="true" />
                            ) : (
                              <CheckCircle2 size={12} aria-hidden="true" />
                            )}
                            {ride.status}
                          </span>
                          <span className="font-bold tabular-nums text-[var(--ph-text)]">{thb(ride.totalThb)}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
        </div>
      </SkeletonReveal>
    </div>
  );
}
