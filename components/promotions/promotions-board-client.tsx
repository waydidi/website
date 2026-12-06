"use client";

import Link from "next/link";
import { ArrowRight, Tag } from "lucide-react";
import { useMemo, useState } from "react";
import { CopyCodeButton } from "@/components/promotions/copy-code-button";
import { promotionDate } from "@/lib/promotion-content";
import type { PublicMonthlyPromotion } from "@/lib/promotion-pages";

export type PromotionCategoryFilter = "all" | "new_users" | "transfer" | "hourly" | "return";

const CATEGORIES: readonly { id: PromotionCategoryFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "new_users", label: "New users" },
  { id: "transfer", label: "Transfers" },
  { id: "hourly", label: "By the hour" },
  { id: "return", label: "Round trips" },
];

export function matchesPromotionCategory(
  promo: Pick<PublicMonthlyPromotion, "first_booking_only" | "service">,
  category: PromotionCategoryFilter,
): boolean {
  if (category === "all") return true;
  if (category === "new_users") return promo.first_booking_only === 1;
  return promo.service === category;
}

export function formatPromotionDiscount(
  promo: Pick<PublicMonthlyPromotion, "discount_type" | "discount_value" | "max_discount">,
): string {
  if (promo.discount_type === "percent") {
    return `${promo.discount_value}% off${
      promo.max_discount ? ` · up to THB ${promo.max_discount.toLocaleString("en-US")}` : ""
    }`;
  }
  return `THB ${promo.discount_value.toLocaleString("en-US")} off`;
}

function formatMinFare(minFare: number): string {
  return minFare > 0 ? `THB ${minFare.toLocaleString("en-US")}` : "No minimum";
}

function serviceLabel(service: string): string {
  if (service === "transfer") return "Transfers";
  if (service === "hourly") return "By the hour";
  if (service === "return") return "Round trips";
  return "All rides";
}

function formatValidity(startsAt: string | null, endsAt: string | null): string {
  if (!startsAt && !endsAt) return "Ongoing";
  return `${promotionDate(startsAt)} – ${promotionDate(endsAt)}`;
}

export function PromotionsBoardClient({
  promotions,
}: {
  promotions: PublicMonthlyPromotion[];
}) {
  const [category, setCategory] = useState<PromotionCategoryFilter>("all");

  const counts = useMemo(() => {
    const map: Record<PromotionCategoryFilter, number> = {
      all: promotions.length,
      new_users: 0,
      transfer: 0,
      hourly: 0,
      return: 0,
    };
    for (const promo of promotions) {
      if (promo.first_booking_only === 1) map.new_users += 1;
      if (promo.service === "transfer") map.transfer += 1;
      if (promo.service === "hourly") map.hourly += 1;
      if (promo.service === "return") map.return += 1;
    }
    return map;
  }, [promotions]);

  const filtered = useMemo(
    () => promotions.filter((promo) => matchesPromotionCategory(promo, category)),
    [promotions, category],
  );

  return (
    <section
      aria-labelledby="monthly-promo-board-heading"
      className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 md:py-12"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[.12em] text-brand-deep">
            <Tag size={14} aria-hidden="true" />
            Monthly code board
          </p>
          <h2
            id="monthly-promo-board-heading"
            className="mt-1 font-home text-2xl font-bold tracking-[-.02em] text-ink sm:text-[28px]"
          >
            Active promo codes you can copy now
          </h2>
        </div>
        <p className="text-sm tabular-nums text-slate-600">
          {filtered.length} {filtered.length === 1 ? "code" : "codes"} available
        </p>
      </div>

      {/* Category filter pills */}
      <div
        role="tablist"
        aria-label="Filter promotion codes by category"
        className="scrollbar-none mt-5 flex items-center gap-2 overflow-x-auto py-1"
      >
        {CATEGORIES.map((tab) => {
          const active = tab.id === category;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setCategory(tab.id)}
              className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 ${
                active
                  ? "bg-ink text-white"
                  : "bg-[#F2F4F8] text-ink hover:bg-[#E7EBF2]"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-xs tabular-nums ${
                  active ? "bg-white/20 text-white" : "bg-white text-slate-600"
                }`}
              >
                {counts[tab.id]}
              </span>
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 px-6 py-10 text-center">
          <p className="text-sm text-slate-600">
            {promotions.length === 0
              ? "There are no active promo codes right now. Check back soon for new monthly deals."
              : "No active promo codes in this category right now."}
          </p>
          {promotions.length > 0 && category !== "all" && (
            <button
              type="button"
              onClick={() => setCategory("all")}
              className="mt-4 inline-flex min-h-11 cursor-pointer items-center rounded-full bg-ink px-5 text-sm font-semibold text-white transition hover:opacity-90"
            >
              Show all codes
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop quick-copy summary table */}
          <div className="mt-6 hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-5 py-4">Code</th>
                  <th className="px-4 py-4">Discount</th>
                  <th className="px-4 py-4">Minimum fare</th>
                  <th className="px-4 py-4">Eligibility &amp; service</th>
                  <th className="px-4 py-4">Validity</th>
                  <th className="px-5 py-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((promo) => (
                  <tr key={promo.id} className="transition-colors hover:bg-orange-50/30">
                    <td className="px-5 py-4 align-middle">
                      <span className="inline-block rounded-lg border border-dashed border-orange-400 bg-orange-50 px-2.5 py-1 font-mono text-sm font-bold tracking-wider text-ink">
                        {promo.code}
                      </span>
                      <span className="mt-1.5 block max-w-[240px] text-xs font-medium text-slate-600">
                        {promo.title}
                      </span>
                    </td>
                    <td className="px-4 py-4 align-middle font-bold tabular-nums text-brand-deep">
                      {formatPromotionDiscount(promo)}
                    </td>
                    <td className="px-4 py-4 align-middle whitespace-nowrap tabular-nums text-slate-700">
                      {formatMinFare(promo.min_fare)}
                    </td>
                    <td className="px-4 py-4 align-middle">
                      <div className="flex flex-wrap gap-1.5">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                          {serviceLabel(promo.service)}
                        </span>
                        {promo.first_booking_only === 1 && (
                          <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-brand-deep">
                            New users
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-4 align-middle whitespace-nowrap text-xs tabular-nums text-slate-600">
                      {formatValidity(promo.starts_at, promo.ends_at)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 align-middle">
                      <div className="flex items-center justify-end gap-2">
                        <CopyCodeButton code={promo.code} size="sm" />
                        <Link
                          href={`/?promo=${encodeURIComponent(promo.code)}`}
                          className="inline-flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-brand px-4 text-xs font-bold text-white transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
                        >
                          Book now
                        </Link>
                        {promo.slug && (
                          <Link
                            href={`/promotions/${promo.slug}`}
                            className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap px-2 text-xs font-semibold text-brand-deep underline underline-offset-4 hover:text-ink"
                          >
                            Details
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile stacked quick-copy cards */}
          <ul className="mt-5 grid gap-3.5 md:hidden">
            {filtered.map((promo) => (
              <li
                key={promo.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="inline-block rounded-lg border border-dashed border-orange-400 bg-orange-50 px-2.5 py-1 font-mono text-sm font-bold tracking-wider text-ink">
                    {promo.code}
                  </span>
                  <span className="text-right text-sm font-bold tabular-nums text-brand-deep">
                    {formatPromotionDiscount(promo)}
                  </span>
                </div>
                <p className="mt-2.5 text-sm font-semibold text-ink">{promo.title}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                    {serviceLabel(promo.service)}
                  </span>
                  {promo.first_booking_only === 1 && (
                    <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-brand-deep">
                      New users
                    </span>
                  )}
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs">
                  <div>
                    <dt className="text-slate-500">Minimum fare</dt>
                    <dd className="mt-0.5 font-medium tabular-nums text-ink">
                      {formatMinFare(promo.min_fare)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Validity</dt>
                    <dd className="mt-0.5 font-medium tabular-nums text-ink">
                      {formatValidity(promo.starts_at, promo.ends_at)}
                    </dd>
                  </div>
                </dl>
                <div className="mt-3.5 flex flex-wrap items-center gap-2">
                  <CopyCodeButton code={promo.code} size="sm" className="flex-1" />
                  <Link
                    href={`/?promo=${encodeURIComponent(promo.code)}`}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-full bg-brand px-4 text-xs font-bold text-white transition hover:bg-brand-hover"
                  >
                    Book now
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                  {promo.slug && (
                    <Link
                      href={`/promotions/${promo.slug}`}
                      className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-slate-200 px-4 text-xs font-semibold text-brand-deep hover:bg-slate-50"
                    >
                      View details
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
