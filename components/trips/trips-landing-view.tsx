"use client";
/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  CalendarCheck2,
  CarFront,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TripsCarousel } from "@/components/trips/trips-carousel";
import { TripsHeroSearch } from "@/components/trips/trips-hero-search";
import type {
  TripsExperienceCard,
  TripsLandingData,
  TripsWhyBookPillar,
} from "@/lib/trips-landing";

function sanitizeQueryParam(raw: string | null): string {
  if (!raw) return "";
  return raw.replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, 80);
}

function matchesSearchTokens(fields: readonly (string | null | undefined)[], tokens: readonly string[]): boolean {
  if (tokens.length === 0) return true;
  const haystack = fields.filter(Boolean).join(" ").toLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

function WhyBookBadge({ id }: { id: TripsWhyBookPillar["id"] }) {
  const Icon =
    id === "private-cars"
      ? CarFront
      : id === "clear-fares"
        ? BadgeCheck
        : CalendarCheck2;
  return (
    <div
      className="relative grid size-[72px] shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-deep ring-1 ring-brand/20 lg:size-[88px]"
      aria-hidden="true"
    >
      <span className="absolute right-2 top-2 size-2 rounded-full bg-brand" />
      <Icon size={32} strokeWidth={1.9} className="lg:size-9" />
    </div>
  );
}

function TripExperienceCard({ card }: { card: TripsExperienceCard }) {
  const hasRealPrice = typeof card.fromPriceThb === "number" && card.fromPriceThb > 0;
  return (
    <Link
      href={card.href}
      className="group flex h-full min-h-[380px] flex-col overflow-hidden rounded-[12px] border border-black/[0.10] bg-white transition hover:border-black/20 hover:shadow-[0_6px_20px_rgba(21,22,28,0.08)] sm:min-h-[389px]"
    >
      <div className="relative aspect-[3/2] w-full overflow-hidden bg-canvas">
        <img
          src={card.image}
          alt={card.title}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
        />
        {card.isOriginal && (
          <>
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/60 via-black/25 to-transparent"
              aria-hidden="true"
            />
            <span className="absolute left-3 top-2.5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-white drop-shadow-xs">
              <span className="inline-block size-2 rounded-full bg-brand" aria-hidden="true" />
              Waydidi Private Original
            </span>
            <span
              className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-brand"
              aria-hidden="true"
            />
          </>
        )}
        {!card.isOriginal && card.badge && (
          <span className="absolute left-2.5 top-2.5 rounded-[4px] bg-brand-soft px-2 py-1 text-[12px] font-semibold leading-[14.4px] text-brand-deep shadow-xs">
            {card.badge}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <p className="mb-1 text-[10px] font-semibold uppercase leading-[12px] tracking-[0.05em] text-[#5B616E]">
          {card.eyebrow}
        </p>
        <h3 className="mb-1.5 line-clamp-3 text-[18px] font-semibold leading-[23.4px] text-plum transition-colors group-hover:text-brand-deep">
          {card.title}
        </h3>
        <p className="line-clamp-2 text-[14px] font-normal leading-[21px] text-[#4B5563]">
          {card.meta}
        </p>

        <div className="mt-auto flex items-baseline justify-between gap-2 pt-3">
          <span className="text-[13px] font-semibold text-[#5B616E]">{card.proofLabel}</span>
          {hasRealPrice ? (
            <span className="whitespace-nowrap">
              <span className="text-[13px] font-normal text-[#5B616E]">From </span>
              <span className="text-[18px] font-bold leading-[24px] text-plum">
                ฿{Math.round(card.fromPriceThb!).toLocaleString("en-US")}
              </span>
            </span>
          ) : (
            <span className="whitespace-nowrap text-[14px] font-semibold text-brand-deep">
              Check price →
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

export function TripsLandingView({ data }: { data: TripsLandingData }) {
  const [draftQuery, setDraftQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [adults, setAdults] = useState(2);
  const [childrenCount, setChildrenCount] = useState(0);

  const mobileWhyRef = useRef<HTMLDivElement | null>(null);
  const [activeWhyIndex, setActiveWhyIndex] = useState(0);

  const syncUrlQuery = useCallback((nextQuery: string) => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (nextQuery) {
      url.searchParams.set("q", nextQuery);
    } else {
      url.searchParams.delete("q");
    }
    const relative = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(null, "", relative);
  }, []);

  // Hydrate initial ?q= client-side so app/trips/page.tsx stays edge-cache-safe.
  useEffect(() => {
    const hydrateFromLocation = () => {
      const params = new URLSearchParams(window.location.search);
      const initial = sanitizeQueryParam(params.get("q"));
      setDraftQuery(initial);
      setActiveQuery(initial);
    };
    hydrateFromLocation();
    window.addEventListener("popstate", hydrateFromLocation);
    return () => window.removeEventListener("popstate", hydrateFromLocation);
  }, []);

  const handleSubmitSearch = useCallback(
    (rawValue: string) => {
      const cleaned = sanitizeQueryParam(rawValue);
      setDraftQuery(cleaned);
      setActiveQuery(cleaned);
      syncUrlQuery(cleaned);
    },
    [syncUrlQuery],
  );

  const handleClearFilter = useCallback(() => {
    setDraftQuery("");
    setActiveQuery("");
    syncUrlQuery("");
  }, [syncUrlQuery]);

  const queryTokens = useMemo(
    () =>
      activeQuery
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean),
    [activeQuery],
  );

  const filteredDestinations = useMemo(
    () =>
      data.destinations.filter((d) =>
        matchesSearchTokens([d.name, d.region, d.slug], queryTokens),
      ),
    [data.destinations, queryTokens],
  );

  const filteredAttractions = useMemo(
    () =>
      data.attractions.filter((a) =>
        matchesSearchTokens([a.name, a.subtitle, a.area, a.slug], queryTokens),
      ),
    [data.attractions, queryTokens],
  );

  const filteredGuidebook = useMemo(
    () =>
      data.guidebookTrips.filter((c) =>
        matchesSearchTokens([c.title, c.eyebrow, c.meta, c.city, c.slug], queryTokens),
      ),
    [data.guidebookTrips, queryTokens],
  );

  const filteredAdventures = useMemo(
    () =>
      data.adventureTrips.filter((c) =>
        matchesSearchTokens([c.title, c.eyebrow, c.meta, c.city, c.slug], queryTokens),
      ),
    [data.adventureTrips, queryTokens],
  );

  const totalMatches =
    filteredDestinations.length +
    filteredAttractions.length +
    filteredGuidebook.length +
    filteredAdventures.length;

  const isFiltering = activeQuery.length > 0;
  const fallbackBookingHref = `/?rebook=again&pickup=Bangkok&dropoff=${encodeURIComponent(
    activeQuery || "Thailand",
  )}#booking-search`;

  // Sync mobile "Why book with Waydidi?" pagination dots with horizontal scroll position.
  useEffect(() => {
    const el = mobileWhyRef.current;
    if (!el) return;
    const onScroll = () => {
      const cardWidth = el.firstElementChild?.getBoundingClientRect().width ?? 0;
      if (cardWidth <= 0) return;
      const idx = Math.round(el.scrollLeft / (cardWidth + 16));
      setActiveWhyIndex(Math.max(0, Math.min(data.whyBook.length - 1, idx)));
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [data.whyBook.length]);

  const scrollToWhyCard = (index: number) => {
    const el = mobileWhyRef.current;
    if (!el) return;
    const target = el.children[index] as HTMLElement | undefined;
    if (!target) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({
      left: Math.max(0, target.offsetLeft - 16),
      behavior: prefersReduced ? "auto" : "smooth",
    });
    setActiveWhyIndex(index);
  };

  return (
    <>
      {/* Section 1: Full-Bleed Visual Hero + Pill Search Bar */}
      <TripsHeroSearch
        searchIndex={data.searchIndex}
        query={draftQuery}
        onQueryChange={setDraftQuery}
        onSubmitSearch={handleSubmitSearch}
        selectedDate={selectedDate}
        onDateChange={setSelectedDate}
        adults={adults}
        childrenCount={childrenCount}
        onTravelersChange={(nextAdults, nextChildren) => {
          setAdults(nextAdults);
          setChildrenCount(nextChildren);
        }}
      />

      {/* Active search filter banner + custom-route fallback CTA */}
      {isFiltering && (
        <section
          aria-live="polite"
          data-trips-filter-banner="true"
          className="mx-auto max-w-[1200px] px-4 pt-6 sm:px-5"
        >
          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-black/[0.10] bg-brand-soft/65 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
            <div className="min-w-0">
              <p className="text-[14.5px] font-bold text-plum">
                {totalMatches > 0
                  ? `Showing ${totalMatches} matching Thailand trips & stops for "${activeQuery}"`
                  : `No curated cards matched "${activeQuery}" yet`}
              </p>
              <p className="mt-0.5 text-[13px] text-[#5B616E]">
                {selectedDate ? `Date: ${selectedDate} · ` : ""}
                {adults + childrenCount}{" "}
                {adults + childrenCount === 1 ? "traveler" : "travelers"} · Or book any custom
                door-to-door Thailand route directly.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href={fallbackBookingHref}
                className="inline-flex min-h-tap items-center gap-1.5 rounded-full bg-brand px-4 text-[13.5px] font-bold text-ink transition hover:bg-brand-hover"
              >
                <span>Quote custom route</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={handleClearFilter}
                className="inline-flex min-h-tap cursor-pointer items-center gap-1.5 rounded-full border border-black/15 bg-white px-4 text-[13.5px] font-semibold text-plum transition hover:bg-canvas"
              >
                <X size={15} aria-hidden="true" />
                <span>Clear filter</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Section 2: Top destinations in Thailand (6-up desktop 1:1 / 134x134 mobile) */}
      {(!isFiltering || filteredDestinations.length > 0) && (
        <section
          aria-labelledby="trips-top-destinations-heading"
          data-trips-section="top-destinations"
          className="mx-auto max-w-[1200px] px-4 pt-10 sm:px-5 sm:pt-12"
        >
          <h2
            id="trips-top-destinations-heading"
            className="mb-4 text-[21px] font-bold leading-[27.3px] text-plum"
          >
            Top destinations in Thailand
          </h2>
          <TripsCarousel
            label="Top destinations in Thailand"
            itemCount={filteredDestinations.length}
            controlsTopClassName="top-[67px] -translate-y-1/2 sm:top-[82px] lg:top-[89px]"
          >
            {filteredDestinations.map((dest) => (
              <Link
                key={dest.slug}
                href={dest.href}
                className="group w-[134px] shrink-0 snap-start sm:w-[164px] lg:w-[calc((100%-120px)/6)]"
              >
                <div className="aspect-square w-full overflow-hidden rounded-[8px] bg-canvas">
                  <img
                    src={dest.image}
                    alt={dest.name}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04] motion-reduce:transition-none"
                  />
                </div>
                <p className="mt-2 truncate text-[16px] font-semibold leading-[20.8px] text-plum transition-colors group-hover:text-brand-deep">
                  {dest.name}
                </p>
              </Link>
            ))}
          </TripsCarousel>
        </section>
      )}

      {/* Section 3: Attractions you can't miss (4-up desktop 16:10 / 208x130 mobile) */}
      {(!isFiltering || filteredAttractions.length > 0) && (
        <section
          aria-labelledby="trips-attractions-heading"
          data-trips-section="attractions"
          className="mx-auto max-w-[1200px] px-4 pt-11 sm:px-5 sm:pt-12"
        >
          <h2
            id="trips-attractions-heading"
            className="mb-4 text-[21px] font-bold leading-[27.3px] text-plum"
          >
            Attractions you can&apos;t miss
          </h2>
          <TripsCarousel
            label="Attractions you can't miss"
            itemCount={filteredAttractions.length}
            controlsTopClassName="top-[65px] -translate-y-1/2 sm:top-[78px] lg:top-[89px]"
          >
            {filteredAttractions.map((item) => (
              <Link
                key={`${item.source}:${item.slug}`}
                href={item.href}
                className="group w-[208px] shrink-0 snap-start sm:w-[248px] lg:w-[calc((100%-72px)/4)]"
              >
                <div className="aspect-[16/10] w-full overflow-hidden rounded-[8px] bg-canvas">
                  <img
                    src={item.image}
                    alt={item.name}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04] motion-reduce:transition-none"
                  />
                </div>
                <p className="mt-2 line-clamp-1 text-[16px] font-semibold leading-[20.8px] text-plum transition-colors group-hover:text-brand-deep">
                  {item.name}
                </p>
                <p className="mt-0.5 line-clamp-1 text-[14px] font-normal leading-[21px] text-[#5B616E]">
                  {item.subtitle}
                </p>
              </Link>
            ))}
          </TripsCarousel>
        </section>
      )}

      {/* Section 4: Go beyond the guidebook (4-up desktop 3:2 bordered cards + Waydidi Originals bar) */}
      {(!isFiltering || filteredGuidebook.length > 0) && (
        <section
          aria-labelledby="trips-guidebook-heading"
          data-trips-section="guidebook"
          className="mx-auto max-w-[1200px] px-4 pt-11 sm:px-5 sm:pt-12"
        >
          <h2
            id="trips-guidebook-heading"
            className="mb-4 text-[21px] font-bold leading-[27.3px] text-plum"
          >
            Go beyond the guidebook
          </h2>
          <TripsCarousel
            label="Go beyond the guidebook"
            itemCount={filteredGuidebook.length}
            trackClassName="flex gap-4 sm:gap-6 overflow-x-auto scrollbar-none snap-x snap-mandatory scroll-smooth pb-1"
            controlsTopClassName="top-1/2 -translate-y-1/2"
          >
            {filteredGuidebook.map((card) => (
              <div
                key={card.id}
                className="w-[262px] shrink-0 snap-start sm:w-[274px] lg:w-[calc((100%-72px)/4)]"
              >
                <TripExperienceCard card={card} />
              </div>
            ))}
          </TripsCarousel>
        </section>
      )}

      {/* Section 5: Adventures to plan your trip around (4-up desktop 3:2 bordered cards + soft pill badges) */}
      {(!isFiltering || filteredAdventures.length > 0) && (
        <section
          aria-labelledby="trips-adventures-heading"
          data-trips-section="adventures"
          className="mx-auto max-w-[1200px] px-4 pt-11 sm:px-5 sm:pt-12"
        >
          <h2
            id="trips-adventures-heading"
            className="mb-4 text-[21px] font-bold leading-[27.3px] text-plum"
          >
            Adventures to plan your trip around
          </h2>
          <TripsCarousel
            label="Adventures to plan your trip around"
            itemCount={filteredAdventures.length}
            trackClassName="flex gap-4 sm:gap-6 overflow-x-auto scrollbar-none snap-x snap-mandatory scroll-smooth pb-1"
            controlsTopClassName="top-1/2 -translate-y-1/2"
          >
            {filteredAdventures.map((card) => (
              <div
                key={card.id}
                className="w-[262px] shrink-0 snap-start sm:w-[274px] lg:w-[calc((100%-72px)/4)]"
              >
                <TripExperienceCard card={card} />
              </div>
            ))}
          </TripsCarousel>
        </section>
      )}

      {/* Section 6: Why book with Waydidi? (3-col desktop grid; mobile swipe cards + 3 dots) */}
      <section
        aria-labelledby="trips-why-book-heading"
        data-trips-section="why-book"
        className="mx-auto max-w-[1200px] px-4 pt-12 sm:px-5 sm:pt-14"
      >
        <h2
          id="trips-why-book-heading"
          className="mb-4 text-[21px] font-bold leading-[27.3px] text-plum"
        >
          Why book with Waydidi?
        </h2>

        {/* Desktop 3-column bordered cards */}
        <div className="hidden lg:grid lg:grid-cols-3 lg:gap-6">
          {data.whyBook.map((pillar) => (
            <article
              key={pillar.id}
              className="flex min-h-[212px] flex-col items-center rounded-[16px] border border-black/[0.14] bg-white px-6 py-7 text-center"
            >
              <WhyBookBadge id={pillar.id} />
              <h3 className="mt-4 text-[16px] font-semibold leading-[24px] text-plum">
                {pillar.title}
              </h3>
              <p className="mt-1.5 max-w-[310px] text-[14px] font-normal leading-[21px] text-[#5B616E]">
                {pillar.description}
              </p>
            </article>
          ))}
        </div>

        {/* Mobile / tablet horizontal snap-scroll cards + 3 pagination dots */}
        <div className="lg:hidden">
          <div
            ref={mobileWhyRef}
            className="flex gap-4 overflow-x-auto scrollbar-none snap-x snap-mandatory scroll-smooth pb-1"
          >
            {data.whyBook.map((pillar) => (
              <article
                key={pillar.id}
                className="flex w-[88%] max-w-[343px] shrink-0 snap-center items-center justify-between gap-4 rounded-[16px] border border-black/[0.14] bg-white p-4 text-left"
              >
                <div className="min-w-0 flex-1">
                  <h3 className="text-[16px] font-semibold leading-[22px] text-plum">
                    {pillar.title}
                  </h3>
                  <p className="mt-1.5 text-[14px] font-normal leading-[20px] text-[#5B616E]">
                    {pillar.description}
                  </p>
                </div>
                <WhyBookBadge id={pillar.id} />
              </article>
            ))}
          </div>

          <div
            className="mt-3 flex items-center justify-center gap-2"
            aria-label="Why book highlights pagination"
          >
            {data.whyBook.map((pillar, idx) => {
              const isActive = idx === activeWhyIndex;
              return (
                <button
                  key={pillar.id}
                  type="button"
                  onClick={() => scrollToWhyCard(idx)}
                  aria-label={`View highlight ${idx + 1}: ${pillar.title}`}
                  aria-current={isActive ? "step" : undefined}
                  className="grid size-6 cursor-pointer place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                >
                  <span
                    className={`block rounded-full transition-all ${
                      isActive ? "size-2 bg-plum" : "size-1.5 bg-slate-300"
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 7: Split Non-Tabbed Bottom Directory (3 visible sections, ZERO tabs, ZERO countries) */}
      <div
        data-trips-section="directory"
        className="mx-auto max-w-[1200px] space-y-10 px-4 pb-6 pt-12 sm:px-5 sm:pt-14"
      >
        {/* 7A: Top attractions in Thailand */}
        <section aria-labelledby="trips-dir-attractions-heading">
          <h2
            id="trips-dir-attractions-heading"
            className="mb-5 border-b border-black/[0.10] pb-3 text-[18px] font-bold leading-[24px] text-plum"
          >
            Top attractions in Thailand
          </h2>
          <ul className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
            {data.directory.attractions.map((item) => (
              <li key={`${item.name}:${item.href}`} className="min-w-0">
                <Link href={item.href} className="group block min-w-0">
                  <span className="block truncate text-[14px] font-semibold leading-[21px] text-plum group-hover:text-brand-deep group-hover:underline">
                    {item.name}
                  </span>
                  <span className="block truncate text-[14px] font-normal leading-[21px] text-[#5B616E]">
                    {item.meta}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* 7B: Top destinations in Thailand */}
        <section aria-labelledby="trips-dir-destinations-heading">
          <h2
            id="trips-dir-destinations-heading"
            className="mb-5 border-b border-black/[0.10] pb-3 text-[18px] font-bold leading-[24px] text-plum"
          >
            Top destinations in Thailand
          </h2>
          <ul className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
            {data.directory.destinations.map((item) => (
              <li key={`${item.name}:${item.href}`} className="min-w-0">
                <Link href={item.href} className="group block min-w-0">
                  <span className="block truncate text-[14px] font-semibold leading-[21px] text-plum group-hover:text-brand-deep group-hover:underline">
                    {item.name}
                  </span>
                  <span className="block truncate text-[14px] font-normal leading-[21px] text-[#5B616E]">
                    {item.meta}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* 7C: Top attraction categories (inline flex-wrap numbered list) */}
        <section aria-labelledby="trips-dir-categories-heading">
          <h2
            id="trips-dir-categories-heading"
            className="mb-5 border-b border-black/[0.10] pb-3 text-[18px] font-bold leading-[24px] text-plum"
          >
            Top attraction categories
          </h2>
          <ol className="flex flex-wrap gap-x-6 gap-y-2.5">
            {data.directory.categories.map((cat, idx) => {
              const isInPageQuery = cat.href.startsWith("/trips?q=");
              return (
                <li key={`${cat.label}:${cat.href}`}>
                  <Link
                    href={cat.href}
                    onClick={
                      isInPageQuery
                        ? (event) => {
                            event.preventDefault();
                            const q = new URL(cat.href, "https://waydidi.com").searchParams.get("q");
                            handleSubmitSearch(q ?? "");
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }
                        : undefined
                    }
                    className="text-[14px] font-semibold leading-[21px] text-plum transition-colors hover:text-brand-deep hover:underline"
                  >
                    {idx + 1}. {cat.label}
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </>
  );
}
