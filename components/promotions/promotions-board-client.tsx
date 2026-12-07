"use client";

import Link from "next/link";
import { ArrowRight, X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CopyCodeButton } from "@/components/promotions/copy-code-button";
import { PROMOTIONS_SEARCH_EVENT } from "@/components/promotions/promotions-header";
import { promotionDate, promotionTerms } from "@/lib/promotion-content";
import type { PublicMonthlyPromotion } from "@/lib/promotion-pages";

export type PromotionCategoryFilter = "all" | "new_users" | "transfer" | "hourly" | "return";

const CATEGORIES: readonly { id: PromotionCategoryFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "new_users", label: "New users" },
  { id: "transfer", label: "Transfers" },
  { id: "hourly", label: "By the hour" },
  { id: "return", label: "Round trips" },
];

const JUMP_LINKS = [
  { label: "New users", href: "#new-users" },
  { label: "Transfers", href: "#transfers" },
  { label: "By the hour", href: "#hourly" },
  { label: "Round trips", href: "#return" },
  { label: "Featured campaigns", href: "#featured-campaigns" },
  { label: "How to apply", href: "#how-to-apply" },
  { label: "FAQ", href: "#faq" },
] as const;

const CATEGORY_SECTIONS: readonly {
  id: string;
  filter: Exclude<PromotionCategoryFilter, "all">;
  title: string;
  hintPrefix: string;
  hintLinkLabel: string;
  hintHref: string;
}[] = [
  {
    id: "new-users",
    filter: "new_users",
    title: "Promo Codes for New Users",
    hintPrefix: "First time booking with Waydidi? Start on ",
    hintLinkLabel: "Airport transfers",
    hintHref: "/airport-transfer",
  },
  {
    id: "transfers",
    filter: "transfer",
    title: "Private Transfer Promo Codes",
    hintPrefix: "Applies to door-to-door airport & city rides — view ",
    hintLinkLabel: "Thailand destinations",
    hintHref: "/destinations",
  },
  {
    id: "hourly",
    filter: "hourly",
    title: "Hourly Private Driver Promo Codes",
    hintPrefix: "Need flexible stops across the city? Explore ",
    hintLinkLabel: "Hourly private drivers",
    hintHref: "/hourly-driver",
  },
  {
    id: "return",
    filter: "return",
    title: "Round-Trip Transfer Promo Codes",
    hintPrefix: "Save more when booking both legs together on ",
    hintLinkLabel: "Private transfers",
    hintHref: "/a-to-b-transfer",
  },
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
  if (!startsAt && endsAt) return `Until ${promotionDate(endsAt)}`;
  return `${promotionDate(startsAt)} – ${promotionDate(endsAt)}`;
}

function buildConditionBullets(promo: PublicMonthlyPromotion): string[] {
  let offerTerms: string[] = [];
  try {
    const parsed: unknown = JSON.parse(promo.offer_terms_json || "[]");
    if (Array.isArray(parsed)) {
      offerTerms = parsed.filter((item): item is string => typeof item === "string");
    }
  } catch {
    /* optional offer terms */
  }
  return promotionTerms({
    minFare: promo.min_fare,
    perCustomerLimit: promo.per_customer_limit,
    firstBookingOnly: promo.first_booking_only === 1,
    service: promo.service,
    offerTerms,
  });
}

function matchesSearchQuery(promo: PublicMonthlyPromotion, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = [
    promo.code,
    promo.title,
    promo.excerpt ?? "",
    formatPromotionDiscount(promo),
    serviceLabel(promo.service),
    promo.first_booking_only === 1 ? "new users first booking" : "",
  ]
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

export function PromotionsBoardClient({
  promotions,
  initialQuery = "",
  featuredCampaignsSlot,
}: {
  promotions: PublicMonthlyPromotion[];
  initialQuery?: string;
  featuredCampaignsSlot?: ReactNode;
}) {
  const [category, setCategory] = useState<PromotionCategoryFilter>("all");
  const [searchQuery, setSearchQuery] = useState(initialQuery);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSearchQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    const onSearch = (event: Event) => {
      const detail = (event as CustomEvent<{ query?: string; source?: string }>).detail;
      if (detail?.source === "header") {
        setSearchQuery(detail.query ?? "");
      }
    };
    window.addEventListener(PROMOTIONS_SEARCH_EVENT, onSearch);
    return () => window.removeEventListener(PROMOTIONS_SEARCH_EVENT, onSearch);
  }, []);

  const searchedPromotions = useMemo(
    () => promotions.filter((promo) => matchesSearchQuery(promo, searchQuery)),
    [promotions, searchQuery],
  );

  const counts = useMemo(() => {
    const map: Record<PromotionCategoryFilter, number> = {
      all: searchedPromotions.length,
      new_users: 0,
      transfer: 0,
      hourly: 0,
      return: 0,
    };
    for (const promo of searchedPromotions) {
      if (promo.first_booking_only === 1) map.new_users += 1;
      if (promo.service === "transfer") map.transfer += 1;
      if (promo.service === "hourly") map.hourly += 1;
      if (promo.service === "return") map.return += 1;
    }
    return map;
  }, [searchedPromotions]);

  const filtered = useMemo(
    () => searchedPromotions.filter((promo) => matchesPromotionCategory(promo, category)),
    [searchedPromotions, category],
  );

  const categoryGroups = useMemo(
    () =>
      CATEGORY_SECTIONS.map((sec) => ({
        ...sec,
        items: searchedPromotions.filter((promo) =>
          matchesPromotionCategory(promo, sec.filter),
        ),
      })).filter((group) => group.items.length > 0),
    [searchedPromotions],
  );

  function clearSearch() {
    setSearchQuery("");
    window.dispatchEvent(
      new CustomEvent(PROMOTIONS_SEARCH_EVENT, {
        detail: { query: "", source: "board" },
      }),
    );
  }

  return (
    <div className="space-y-10">
      {/* Section 3: Recommended Promo Codes Table */}
      <section
        id="recommended-codes"
        aria-labelledby="monthly-promo-board-heading"
        className="scroll-mt-24"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="monthly-promo-board-heading"
            className="text-[16px] font-bold text-[#3D4245]"
          >
            Recommended promo codes for transfers &amp; hourly drivers
          </h2>
          <div className="flex items-center gap-2">
            {searchQuery.trim() && (
              <button
                type="button"
                onClick={clearSearch}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-orange-200 bg-[#FFF9F2] px-3 text-xs font-semibold text-brand-deep hover:bg-orange-100"
              >
                <span>Filter: &ldquo;{searchQuery.trim()}&rdquo;</span>
                <X size={13} aria-hidden="true" />
              </button>
            )}
            <p className="text-xs font-medium tabular-nums text-[#6B7280]">
              {filtered.length} {filtered.length === 1 ? "code" : "codes"}
            </p>
          </div>
        </div>

        {/* Interactive category filter tabs */}
        <div
          role="tablist"
          aria-label="Filter promotion codes by category"
          className="scrollbar-none mt-3.5 flex items-center gap-2 overflow-x-auto py-1"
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
                className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 ${
                  active
                    ? "bg-brand text-ink"
                    : "bg-[#F5F7FA] text-[#3D4245] hover:bg-[#EAEFF5]"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-xs tabular-nums ${
                    active ? "bg-black/10 text-ink" : "bg-white text-slate-600"
                  }`}
                >
                  {counts[tab.id]}
                </span>
              </button>
            );
          })}
        </div>

        {filtered.length === 0 ? (
          <div className="mt-4 rounded-[14px] border border-[#E5E7EB] bg-[#F5F7FA] px-6 py-10 text-center">
            <p className="text-sm text-[#4B5563]">
              {promotions.length === 0
                ? "There are no active promo codes right now. Check back soon for new monthly Waydidi deals."
                : searchQuery.trim()
                  ? `No active promo codes match "${searchQuery.trim()}".`
                  : "No active promo codes in this category right now."}
            </p>
            {(category !== "all" || searchQuery.trim()) && promotions.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCategory("all");
                  if (searchQuery.trim()) clearSearch();
                }}
                className="mt-4 inline-flex min-h-11 cursor-pointer items-center rounded-full bg-brand px-6 text-sm font-bold text-ink transition hover:bg-brand-hover"
              >
                Show all codes
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop LMWN-style rounded Waydidi Orange table */}
            <div className="mt-4 hidden overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-brand text-ink">
                  <tr>
                    <th className="px-4 py-3.5 font-bold">Code</th>
                    <th className="px-4 py-3.5 font-bold">Discount</th>
                    <th className="px-4 py-3.5 font-bold">Minimum fare</th>
                    <th className="px-4 py-3.5 font-bold">Service</th>
                    <th className="px-4 py-3.5 font-bold">Validity</th>
                    <th className="px-4 py-3.5 text-right font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEFF2]">
                  {filtered.map((promo, idx) => (
                    <tr
                      key={promo.id}
                      className={idx % 2 === 1 ? "bg-[#FFF9F2]" : "bg-white"}
                    >
                      <td className="px-4 py-4 align-middle">
                        <span className="block font-mono text-[15px] font-extrabold tracking-wide text-[#21140a]">
                          {promo.code}
                        </span>
                        <span className="mt-0.5 block max-w-[190px] text-xs text-[#6B7280]">
                          {promo.title}
                        </span>
                      </td>
                      <td className="px-4 py-4 align-middle font-bold tabular-nums text-brand-deep">
                        {formatPromotionDiscount(promo)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 align-middle tabular-nums text-[#3D4245]">
                        {formatMinFare(promo.min_fare)}
                      </td>
                      <td className="px-4 py-4 align-middle">
                        <div className="flex flex-wrap gap-1.5">
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-[#3D4245]">
                            {serviceLabel(promo.service)}
                          </span>
                          {promo.first_booking_only === 1 && (
                            <span className="rounded-full bg-[#FFF0DF] px-2.5 py-0.5 text-xs font-semibold text-brand-deep">
                              New users
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 align-middle text-xs tabular-nums text-[#4B5563]">
                        {formatValidity(promo.starts_at, promo.ends_at)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 align-middle">
                        <div className="flex items-center justify-end gap-2">
                          <CopyCodeButton code={promo.code} size="sm" />
                          <Link
                            href={`/?promo=${encodeURIComponent(promo.code)}`}
                            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-brand px-4 text-xs font-bold text-ink transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
                          >
                            Book now
                          </Link>
                          {promo.slug && (
                            <Link
                              href={`/promotions/${promo.slug}`}
                              className="inline-flex min-h-11 shrink-0 items-center px-1.5 text-xs font-semibold text-brand-deep underline underline-offset-4 hover:text-ink"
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

            {/* Mobile stacked cards (zero horizontal overflow on 390px) */}
            <ul className="mt-4 grid gap-3 md:hidden">
              {filtered.map((promo, idx) => (
                <li
                  key={promo.id}
                  className={`overflow-hidden rounded-[14px] border border-[#E5E7EB] ${
                    idx % 2 === 1 ? "bg-[#FFF9F2]" : "bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 bg-brand px-4 py-2.5 text-ink">
                    <span className="font-mono text-sm font-extrabold tracking-wider">
                      {promo.code}
                    </span>
                    <span className="text-right text-xs font-bold tabular-nums">
                      {formatPromotionDiscount(promo)}
                    </span>
                  </div>
                  <div className="p-4">
                    <p className="text-sm font-semibold text-[#3D4245]">{promo.title}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-[#3D4245]">
                        {serviceLabel(promo.service)}
                      </span>
                      {promo.first_booking_only === 1 && (
                        <span className="rounded-full bg-[#FFF0DF] px-2.5 py-0.5 text-xs font-semibold text-brand-deep">
                          New users
                        </span>
                      )}
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-[#ECEFF2] pt-3 text-xs">
                      <div>
                        <dt className="text-[#6B7280]">Minimum fare</dt>
                        <dd className="mt-0.5 font-semibold tabular-nums text-[#3D4245]">
                          {formatMinFare(promo.min_fare)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#6B7280]">Validity</dt>
                        <dd className="mt-0.5 font-semibold tabular-nums text-[#3D4245]">
                          {formatValidity(promo.starts_at, promo.ends_at)}
                        </dd>
                      </div>
                    </dl>
                    <div className="mt-3.5 flex flex-wrap items-center gap-2">
                      <CopyCodeButton code={promo.code} size="sm" className="flex-1" />
                      <Link
                        href={`/?promo=${encodeURIComponent(promo.code)}`}
                        className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-full bg-brand px-4 text-xs font-bold text-ink transition hover:bg-brand-hover"
                      >
                        Book now
                        <ArrowRight size={14} aria-hidden="true" />
                      </Link>
                      {promo.slug && (
                        <Link
                          href={`/promotions/${promo.slug}`}
                          className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-[#E5E7EB] bg-white px-4 text-xs font-semibold text-brand-deep hover:bg-slate-50"
                        >
                          View details
                        </Link>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}

        {/* Section 4: Centered Primary Pill CTA */}
        <div className="mt-7 flex justify-center">
          <Link
            href="/#booking-search"
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-brand px-9 py-3.5 text-[16px] font-bold text-ink shadow-xs transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
          >
            Book a ride with Waydidi
          </Link>
        </div>
      </section>

      {/* Section 5: Hairline-framed Browse codes by category jump strip */}
      <nav
        aria-label="Browse codes by category"
        className="border-y border-[#E5E7EB] py-5"
      >
        <p className="text-[15px] font-bold text-[#3D4245]">
          Browse codes by category
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-[15px]">
          {JUMP_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="font-medium text-brand-deep underline decoration-brand-deep/70 underline-offset-4 transition hover:text-ink"
            >
              {item.label}
            </a>
          ))}
        </div>
      </nav>

      {/* Section 6: Featured Campaigns slot (rendered from server page to keep grid + SSR metadata) */}
      {featuredCampaignsSlot}

      {/* Section 7: Per-Category Promo Tables (LMWN 6px left orange bar + bulleted conditions) */}
      {categoryGroups.map((group) => (
        <section
          key={group.id}
          id={group.id}
          aria-labelledby={`${group.id}-heading`}
          className="scroll-mt-24"
        >
          <h2
            id={`${group.id}-heading`}
            className="border-l-[6px] border-brand pl-[18px] font-home text-[22px] font-bold leading-snug tracking-[-.015em] text-[#3D4245] sm:text-[26px]"
          >
            {group.title}
          </h2>
          <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4B5563]">
            {group.hintPrefix}
            <Link
              href={group.hintHref}
              className="font-medium text-brand-deep underline underline-offset-4 hover:text-ink"
            >
              {group.hintLinkLabel}
            </Link>
            .
          </p>

          {/* Desktop per-category table */}
          <div className="mt-4 hidden overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-brand text-ink">
                <tr>
                  <th className="px-4 py-3.5 font-bold">Code</th>
                  <th className="px-4 py-3.5 font-bold">Discount</th>
                  <th className="px-4 py-3.5 font-bold">Minimum fare</th>
                  <th className="px-4 py-3.5 font-bold">Validity</th>
                  <th className="px-4 py-3.5 font-bold">Conditions &amp; eligibility</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFF2]">
                {group.items.map((promo, idx) => {
                  const bullets = buildConditionBullets(promo);
                  return (
                    <tr
                      key={promo.id}
                      className={idx % 2 === 1 ? "bg-[#FFF9F2]" : "bg-white"}
                    >
                      <td className="px-4 py-4 align-top">
                        <span className="block font-mono text-[15px] font-extrabold tracking-wide text-[#21140a]">
                          {promo.code}
                        </span>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <CopyCodeButton code={promo.code} size="sm" />
                          <Link
                            href={`/?promo=${encodeURIComponent(promo.code)}`}
                            className="inline-flex min-h-9 items-center rounded-full bg-brand px-3.5 text-xs font-bold text-ink transition hover:bg-brand-hover"
                          >
                            Book now
                          </Link>
                        </div>
                      </td>
                      <td className="px-4 py-4 align-top font-bold tabular-nums text-brand-deep">
                        {formatPromotionDiscount(promo)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 align-top tabular-nums text-[#3D4245]">
                        {formatMinFare(promo.min_fare)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 align-top text-xs tabular-nums text-[#4B5563]">
                        {formatValidity(promo.starts_at, promo.ends_at)}
                      </td>
                      <td className="px-4 py-4 align-top">
                        <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-[#4B5563]">
                          {bullets.map((line, i) => (
                            <li key={i}>{line}</li>
                          ))}
                        </ul>
                        {promo.slug && (
                          <Link
                            href={`/promotions/${promo.slug}`}
                            className="mt-2 inline-block text-xs font-semibold text-brand-deep underline underline-offset-4 hover:text-ink"
                          >
                            View campaign details
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile per-category cards */}
          <ul className="mt-4 grid gap-3 md:hidden">
            {group.items.map((promo, idx) => {
              const bullets = buildConditionBullets(promo);
              return (
                <li
                  key={promo.id}
                  className={`overflow-hidden rounded-[14px] border border-[#E5E7EB] ${
                    idx % 2 === 1 ? "bg-[#FFF9F2]" : "bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 bg-brand px-4 py-2.5 text-ink">
                    <span className="font-mono text-sm font-extrabold tracking-wider">
                      {promo.code}
                    </span>
                    <span className="text-right text-xs font-bold tabular-nums">
                      {formatPromotionDiscount(promo)}
                    </span>
                  </div>
                  <div className="p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#4B5563]">
                      <span>Min: <strong className="text-[#3D4245]">{formatMinFare(promo.min_fare)}</strong></span>
                      <span className="tabular-nums">{formatValidity(promo.starts_at, promo.ends_at)}</span>
                    </div>
                    <ul className="mt-2.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-[#4B5563]">
                      {bullets.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                    <div className="mt-3.5 flex flex-wrap items-center gap-2">
                      <CopyCodeButton code={promo.code} size="sm" className="flex-1" />
                      <Link
                        href={`/?promo=${encodeURIComponent(promo.code)}`}
                        className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-brand px-4 text-xs font-bold text-ink transition hover:bg-brand-hover"
                      >
                        Book now
                      </Link>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
