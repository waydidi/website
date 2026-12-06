"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { AnimatedSearchInput } from "@/components/admin/animated-search-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import type { listPromotions } from "@/lib/promo-admin";
import { promotionDate } from "@/lib/promotion-content";

type Row = Awaited<ReturnType<typeof listPromotions>>[number];
type Redemption = {
  id: string;
  booking_reference: string;
  discount: number;
  created_at: string;
  status: string;
  counts_as_used: number;
};

export function PromotionsAdmin({ promotions }: { promotions: Row[] }) {
  const [search, setSearch] = useState("");
  const [viewing, setViewing] = useState<Row | null>(null);
  const [rows, setRows] = useState<Redemption[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const term = search.trim().toLowerCase();
  const filtered = promotions.filter((p) =>
    `${p.title} ${p.code} ${promotionDate(p.startsAt)} ${promotionDate(p.endsAt)} ${p.uses}`
      .toLowerCase()
      .includes(term),
  );

  async function usages(promotion: Row, before?: string) {
    setViewing(promotion);
    setBusy(true);
    setError("");
    if (!before) {
      setRows([]);
      setNext(null);
    }
    try {
      const response = await fetch(
        `/api/admin/promotions/${encodeURIComponent(promotion.id)}/redemptions${
          before ? `?before=${encodeURIComponent(before)}` : ""
        }`,
        { cache: "no-store" },
      );
      if (!response.ok) throw new Error("Couldn't load the usage log.");
      const result: { rows: Redemption[]; next: string | null } = await response.json();
      setRows((old) => (before ? [...old, ...result.rows] : result.rows));
      setNext(result.next);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Couldn't load the usage log.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <label className="flex min-h-12 w-full max-w-xl items-center gap-2 rounded-[10px] border border-orange-400 bg-white px-3">
          <Search size={18} className="shrink-0 text-slate-500" aria-hidden="true" />
          <AnimatedSearchInput
            text="Search promotions by Campaign name, Valid date, and Quantity used...."
            aria-label="Search promotions"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </label>
        <Link
          href="/admin/promotions/new"
          className="inline-flex min-h-12 items-center gap-2 rounded-[10px] bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-hover"
        >
          <Plus size={18} aria-hidden="true" />
          Add Promotion
        </Link>
      </div>

      <p className="my-4 text-sm tabular-nums text-slate-500">
        {promotions.length} promotions · {filtered.length} shown
      </p>

      <div className="overflow-x-auto rounded-[15px] border border-slate-200 bg-white">
        <table className="w-full min-w-[700px] text-left text-sm">
          <thead className="h-14 border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              {["Campaign name", "Valid date", "Quantity used", "Status", "Actions"].map(
                (name) => (
                  <th key={name} className="px-4 font-medium">
                    {name}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((p) => (
              <tr key={p.id} className="hover:bg-orange-50/30">
                <td className="px-4 py-5">
                  <Link
                    href={`/admin/promotions/${p.id}`}
                    className="font-semibold hover:text-brand-deep"
                  >
                    {p.title}
                  </Link>
                  <span className="mt-1 block font-mono text-xs text-slate-500">{p.code}</span>
                </td>
                <td className="whitespace-nowrap px-4 py-5 tabular-nums">
                  {promotionDate(p.startsAt)} to {promotionDate(p.endsAt)}
                </td>
                <td className="px-4 py-5">
                  <button
                    type="button"
                    onClick={() => void usages(p)}
                    className="cursor-pointer font-semibold tabular-nums text-brand-deep underline underline-offset-4"
                    aria-label={`Usage log for ${p.title}`}
                  >
                    {p.uses}
                    {p.maxUses !== null ? ` / ${p.maxUses}` : ""}
                  </button>
                </td>
                <td className="px-4 py-5 capitalize">{p.status}</td>
                <td className="px-4 py-5">
                  <Link
                    href={`/admin/promotions/${p.id}`}
                    className="inline-flex min-h-10 items-center rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium hover:bg-slate-50"
                  >
                    Edit
                  </Link>
                </td>
              </tr>
            ))}
            {!filtered.length && (
              <tr>
                <td colSpan={5} className="py-16 text-center text-slate-500">
                  {promotions.length
                    ? "No promotions match this search."
                    : "No promotions yet. Add your first campaign."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Dialog
        open={viewing !== null}
        onOpenChange={(open) => {
          if (!open) setViewing(null);
        }}
      >
        <DialogContent
          showCloseButton={false}
          aria-label="Promotion usage log"
          className="max-h-[85dvh] overflow-auto rounded-2xl bg-white p-6 text-slate-900 sm:max-w-2xl"
        >
          <header className="flex items-start justify-between gap-3">
            <div>
              <DialogTitle className="text-xl font-semibold">{viewing?.title}</DialogTitle>
              <DialogDescription className="mt-1 text-sm text-slate-500">
                Promotion usage log · cancelled and expired attempts do not count as used.
              </DialogDescription>
            </div>
            <button
              type="button"
              aria-label="Close usage log"
              onClick={() => setViewing(null)}
              className="rounded-full p-2 hover:bg-slate-100"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </header>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[450px] text-left text-sm">
              <thead>
                <tr>
                  {["Booking reference", "Date", "Discount", "Status"].map((title) => (
                    <th key={title} className="border-b py-3 font-medium">
                      {title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="border-b py-3 font-mono text-xs">
                      <Link
                        href={`/admin/bookings?open=${encodeURIComponent(row.booking_reference)}`}
                        className="text-brand-deep underline"
                      >
                        {row.booking_reference}
                      </Link>
                    </td>
                    <td className="border-b py-3 tabular-nums">
                      {promotionDate(row.created_at)}
                    </td>
                    <td className="border-b py-3 tabular-nums">
                      THB {row.discount.toLocaleString("en-US")}
                    </td>
                    <td className="border-b py-3">
                      <span
                        className={row.counts_as_used ? "text-emerald-700" : "text-slate-500"}
                      >
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {!rows.length && !busy && !error && (
            <p className="py-8 text-center text-sm text-slate-500">
              This promotion has not been used.
            </p>
          )}
          {error && (
            <p role="alert" className="mt-4 text-sm text-red-700">
              {error}
            </p>
          )}
          {busy && (
            <p role="status" className="mt-4 text-sm text-slate-600">
              Loading usage…
            </p>
          )}
          {next && viewing && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void usages(viewing, next)}
              className="mt-4 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
            >
              Load more
            </button>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
