"use client";

import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Luggage,
  MapPin,
  RefreshCw,
  Search,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import { PartnerListSkeleton, SkeletonReveal } from "@/components/ui/skeleton-reveal";
import type { PartnerBookingDto } from "@/lib/partner-hub";
import type { PartnerBookingFilter } from "@/lib/partner-hub-rules";
import { VEHICLES } from "@/lib/vehicles";

type BookingsResponse = {
  items: PartnerBookingDto[];
  total: number;
  limit: number;
  offset: number;
  summary: {
    upcomingCount: number;
    todayCount: number;
    pendingCount: number;
    completedCount: number;
    cancelledCount: number;
  };
};

const FILTERS: { value: PartnerBookingFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "upcoming", label: "Upcoming" },
  { value: "confirmed", label: "Confirmed" },
  { value: "pending", label: "Pending" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

const thb = (amount: number) => `฿${amount.toLocaleString("en-US")}`;
const minorToThb = (minor: number) => `฿${Math.round(minor / 100).toLocaleString("en-US")}`;
const vehicleLabel = (id: string) => VEHICLES[id as keyof typeof VEHICLES]?.name ?? id;

function StatusBadge({ status }: { status: string }) {
  if (status === "completed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-[12px] font-bold text-success">
        <CheckCircle2 size={13} aria-hidden="true" />
        Completed
      </span>
    );
  }
  if (status === "confirmed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-[12px] font-bold text-success">
        <CheckCircle2 size={13} aria-hidden="true" />
        Confirmed
      </span>
    );
  }
  if (status === "cancelled" || status === "no_show" || status === "binned") {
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

export function PartnerBookingsPanel() {
  const [status, setStatus] = useState<PartnerBookingFilter>("all");
  const [query, setQuery] = useState("");
  const [data, setData] = useState<BookingsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<PartnerBookingDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ status, limit: "50", offset: "0" });
      if (query.trim()) params.set("q", query.trim());
      const res = await fetch(`/api/partner-hub/bookings?${params.toString()}`, { cache: "no-store" });
      const body = (await res.json().catch(() => ({}))) as BookingsResponse & { error?: string };
      if (!res.ok) {
        setError(body.error ?? "Could not load bookings.");
      } else {
        setData(body);
      }
    } catch {
      setError("Network error while loading bookings.");
    } finally {
      setLoading(false);
    }
  }, [status, query]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadBookings();
    }, 180);
    return () => window.clearTimeout(t);
  }, [loadBookings]);

  async function openDetail(booking: PartnerBookingDto) {
    setSelected(booking);
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/partner-hub/bookings/${encodeURIComponent(booking.reference)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const body = (await res.json()) as { booking?: PartnerBookingDto };
        if (body.booking) setSelected(body.booking);
      }
    } catch {
      // Keep list projection if detail refresh fails.
    } finally {
      setDetailLoading(false);
    }
  }

  const summary = data?.summary ?? {
    upcomingCount: 0,
    todayCount: 0,
    pendingCount: 0,
    completedCount: 0,
    cancelledCount: 0,
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-black tracking-[-.03em] text-[var(--ph-text)] sm:text-[32px]">
            My bookings
          </h1>
          <p className="mt-1 text-[14px] text-[var(--ph-text-muted)]">
            Track upcoming pickups, active rides, and commission status for your guests.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadBookings()}
          className="inline-flex min-h-tap items-center gap-2 rounded-full border border-[var(--ph-border)] bg-[var(--ph-surface)] px-4 text-[14px] font-bold text-[var(--ph-text)] transition hover:border-brand"
        >
          {loading ? <FadeArc className="size-[15px]" aria-hidden="true" /> : <RefreshCw size={15} aria-hidden="true" />}
          Refresh
        </button>
      </header>

      {/* Summary metric row */}
      <section aria-label="Booking summary" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Upcoming", value: summary.upcomingCount },
          { label: "Today", value: summary.todayCount },
          { label: "Pending", value: summary.pendingCount },
          { label: "Completed", value: summary.completedCount },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] p-4 shadow-[var(--ph-shadow)]"
          >
            <p className="text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">{item.label}</p>
            <p className="mt-1 text-[26px] font-black tabular-nums text-[var(--ph-text)]">{item.value}</p>
          </div>
        ))}
      </section>

      {/* Search & Filter Controls */}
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
            aria-label="Search bookings"
            className="min-h-tap w-full rounded-full border border-[var(--ph-border)] bg-[var(--ph-surface)] pl-10 pr-4 text-[16px] text-[var(--ph-text)] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25"
          />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter bookings by status">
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

      {/* Error state */}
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
            onClick={() => void loadBookings()}
            className="min-h-tap rounded-full bg-white px-4 text-[13px] font-bold text-danger shadow-xs"
          >
            Try again
          </button>
        </div>
      )}

      {/* Results / Empty wrapped in GPU-composited SkeletonReveal for zero layout jump */}
      <SkeletonReveal
        loading={loading && !data}
        skeleton={<PartnerListSkeleton rows={3} />}
        loadingLabel="Loading bookings…"
        readyLabel="Bookings loaded"
      >
        <div>
          {/* Empty state */}
          {!loading && !error && data && data.items.length === 0 && (
            <div className="rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] px-6 py-12 text-center shadow-[var(--ph-shadow)]">
              <span className="mx-auto grid size-12 place-items-center rounded-full bg-[var(--ph-surface-subtle)] text-[var(--ph-text-muted)]">
                <CalendarClock size={24} aria-hidden="true" />
              </span>
              <h2 className="mt-4 text-[18px] font-bold text-[var(--ph-text)]">No bookings found</h2>
              <p className="mx-auto mt-1 max-w-md text-[14px] text-[var(--ph-text-muted)]">
                {query || status !== "all"
                  ? "Try clearing your search or switching the status filter."
                  : "Share your partner referral code with guests to see their bookings appear here."}
              </p>
            </div>
          )}

          {/* Results: Desktop table + Mobile stacked cards */}
          {data && data.items.length > 0 && (
        <>
          <div className="hidden overflow-hidden rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] shadow-[var(--ph-shadow)] md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[14px]">
                <thead className="border-b border-[var(--ph-border)] bg-[var(--ph-surface-subtle)] text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">
                  <tr>
                    <th className="px-5 py-3.5">Reference</th>
                    <th className="px-5 py-3.5">Pickup</th>
                    <th className="px-5 py-3.5">Guest</th>
                    <th className="px-5 py-3.5">Route</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Fare</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ph-border)]">
                  {data.items.map((b) => (
                    <tr
                      key={b.reference}
                      onClick={() => void openDetail(b)}
                      className="cursor-pointer transition hover:bg-[var(--ph-surface-subtle)]"
                    >
                      <td className="px-5 py-3.5 font-mono text-[13px] font-bold text-[var(--ph-text)]">
                        {b.reference}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <span className="block font-semibold text-[var(--ph-text)]">{b.pickupDate}</span>
                        <span className="text-[12px] text-[var(--ph-text-muted)]">{b.pickupTime}</span>
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="block font-semibold text-[var(--ph-text)]">{b.customerName}</span>
                        {b.customerContactMasked && (
                          <span className="text-[12px] text-[var(--ph-text-muted)]">{b.customerContactMasked}</span>
                        )}
                      </td>
                      <td className="max-w-[260px] px-5 py-3.5">
                        <span className="line-clamp-2 text-[var(--ph-text)]">
                          {b.pickupLocation} → {b.dropoffLocation}
                        </span>
                        <span className="text-[12px] text-[var(--ph-text-muted)]">{vehicleLabel(b.vehicleType)}</span>
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={b.status} />
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        <span className="block font-bold tabular-nums text-[var(--ph-text)]">{thb(b.totalThb)}</span>
                        <span className="text-[12px] text-[var(--ph-text-muted)]">
                          Comm. {minorToThb(b.commissionMinor)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <ul className="grid gap-3 md:hidden">
            {data.items.map((b) => (
              <li key={b.reference}>
                <button
                  type="button"
                  onClick={() => void openDetail(b)}
                  className="w-full rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] p-4 text-left shadow-[var(--ph-shadow)] transition hover:border-brand"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[13px] font-bold text-[var(--ph-text)]">{b.reference}</span>
                    <StatusBadge status={b.status} />
                  </div>
                  <p className="mt-2 text-[15px] font-bold text-[var(--ph-text)]">{b.customerName}</p>
                  <p className="mt-1 line-clamp-2 text-[13px] text-[var(--ph-text-muted)]">
                    {b.pickupLocation} → {b.dropoffLocation}
                  </p>
                  <div className="mt-3 flex items-center justify-between border-t border-[var(--ph-border)] pt-2.5 text-[13px]">
                    <span className="text-[var(--ph-text-muted)]">
                      {b.pickupDate} · {b.pickupTime}
                    </span>
                    <span className="font-bold tabular-nums text-[var(--ph-text)]">{thb(b.totalThb)}</span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
        </div>
      </SkeletonReveal>

      {/* Booking detail modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Booking ${selected.reference}`}
        >
          <button
            type="button"
            aria-label="Close booking details"
            onClick={() => setSelected(null)}
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
          />
          <div className="relative z-10 w-full max-w-lg rounded-t-3xl border border-[var(--ph-border)] bg-[var(--ph-surface)] p-6 shadow-2xl sm:rounded-card">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-[13px] font-bold text-[var(--ph-nav-active-text)]">{selected.reference}</p>
                <h2 className="mt-1 text-[20px] font-black text-[var(--ph-text)]">{selected.customerName}</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close booking details"
                className="grid size-tap place-items-center rounded-full bg-[var(--ph-surface-subtle)] text-[var(--ph-text)]"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <StatusBadge status={selected.status} />
              <span className="rounded-full bg-[var(--ph-surface-subtle)] px-3 py-1 text-[12px] font-semibold text-[var(--ph-text-muted)]">
                {vehicleLabel(selected.vehicleType)}
              </span>
              {detailLoading && (
                <span className="text-[12px] text-[var(--ph-text-muted)]">Refreshing…</span>
              )}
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
                  <dt className="text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">Pickup time</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--ph-text)]">
                    {selected.pickupDate} · {selected.pickupTime}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">Contact</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--ph-text)]">
                    {selected.customerContactMasked ?? "Private"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">Group</dt>
                  <dd className="mt-0.5 inline-flex items-center gap-3 font-semibold text-[var(--ph-text)]">
                    <span className="inline-flex items-center gap-1">
                      <Users size={14} aria-hidden="true" /> {selected.passengerCount}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Luggage size={14} aria-hidden="true" /> {selected.luggageCount}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-bold uppercase tracking-wider text-[var(--ph-text-muted)]">
                    Fare &amp; commission
                  </dt>
                  <dd className="mt-0.5 font-bold tabular-nums text-[var(--ph-text)]">
                    {thb(selected.totalThb)} · {minorToThb(selected.commissionMinor)} ({selected.commissionState})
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
