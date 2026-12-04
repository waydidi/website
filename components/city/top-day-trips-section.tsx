"use client";

import Link from "next/link";
import { ArrowRight, ChevronDown, ChevronUp } from "lucide-react";
import { useRef, useState } from "react";
import { SplitRoutePhoto } from "@/components/split-route-photo";
import {
  SHOWCASE_REGIONS,
  dayTripsForCity,
  filterDayTripsByRegion,
  type ShowcaseRegion,
  type SightseeingDayTripItem,
} from "@/lib/popular-showcase";

const INITIAL_COUNT = 4;

export function TopDayTripsSection({
  items,
  citySlug,
  cityName,
}: {
  items: SightseeingDayTripItem[];
  citySlug?: string;
  cityName?: string;
}) {
  const cityTab = cityName ? `From ${cityName}` : null;
  const tabs: readonly string[] = cityTab
    ? [cityTab, ...SHOWCASE_REGIONS]
    : SHOWCASE_REGIONS;

  const [selectedTab, setSelectedTab] = useState<string>(cityTab ?? "Popular");
  const [showAll, setShowAll] = useState(false);
  const railRef = useRef<HTMLDivElement>(null);

  if (!items.length) return null;

  const filtered =
    citySlug && cityTab && selectedTab === cityTab
      ? dayTripsForCity(items, citySlug)
      : filterDayTripsByRegion(items, selectedTab as ShowcaseRegion);

  const visible = showAll ? filtered : filtered.slice(0, INITIAL_COUNT);
  const hasMore = filtered.length > INITIAL_COUNT;

  const scrollTabsRight = () => {
    railRef.current?.scrollBy({ left: 180, behavior: "smooth" });
  };

  return (
    <section
      aria-labelledby={citySlug ? `top-day-trips-${citySlug}` : "top-day-trips-heading"}
      className="mx-auto max-w-[1200px] px-4 py-10 sm:px-5 md:py-14"
    >
      <h2
        id={citySlug ? `top-day-trips-${citySlug}` : "top-day-trips-heading"}
        className="font-home text-[26px] font-semibold leading-tight tracking-[-.02em] text-ink sm:text-[32px]"
      >
        Top sightseeing day trips
      </h2>

      <div className="relative mt-5 flex items-center gap-2">
        <div
          ref={railRef}
          role="tablist"
          aria-label="Filter sightseeing day trips"
          className="no-scrollbar flex flex-1 items-center gap-2 overflow-x-auto py-1"
        >
          {tabs.map((tab) => {
            const active = tab === selectedTab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSelectedTab(tab);
                  setShowAll(false);
                }}
                className={`min-h-[40px] shrink-0 cursor-pointer rounded-full px-4 text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 ${
                  active
                    ? "bg-ink text-white"
                    : "bg-[#F2F4F8] text-ink hover:bg-[#E7EBF2]"
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={scrollTabsRight}
          aria-label="Scroll day trip regions right"
          className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-ink text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 md:hidden"
        >
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>

      <ul className="mt-6 grid grid-cols-2 gap-x-3.5 gap-y-7 sm:gap-x-5 lg:grid-cols-4">
        {visible.map((trip) => (
          <li key={trip.slug} className="flex flex-col">
            <SplitRoutePhoto
              originPhoto={trip.originPhoto}
              destinationPhoto={trip.destinationPhoto}
              originName={trip.originName}
              destinationName={trip.destinationName}
            />
            <Link
              href={trip.href}
              className="group mt-3 block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
            >
              <h3 className="text-[16px] font-semibold leading-snug text-ink group-hover:text-brand-deep sm:text-[17px]">
                {trip.title}
              </h3>
              <p className="mt-1 text-[13px] leading-5 text-slate-600 sm:text-[14px]">
                {trip.durationText} · {trip.groupLabel}
              </p>
              <p className="mt-1 text-[14px] font-medium text-ink underline decoration-slate-400 underline-offset-4 group-hover:text-brand-deep group-hover:decoration-brand-deep">
                {trip.priceThb
                  ? `From ฿${trip.priceThb.toLocaleString("en-US")}`
                  : "Get a price"}
              </p>
            </Link>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[12px] text-slate-500">
              <Link
                href={`/destinations/${trip.originSlug}`}
                className="hover:text-ink hover:underline"
              >
                {trip.originName}
              </Link>
              <span aria-hidden="true">→</span>
              <Link
                href={`/destinations/${trip.destinationSlug}`}
                className="hover:text-ink hover:underline"
              >
                {trip.destinationName}
              </Link>
            </div>
          </li>
        ))}
      </ul>

      {hasMore ? (
        <div className="mt-8 flex justify-center">
          <button
            type="button"
            onClick={() => setShowAll((current) => !current)}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-[#F2F4F8] px-6 text-[15px] font-semibold text-brand-deep transition-colors hover:bg-[#E7EBF2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
          >
            {showAll ? "Show fewer day trips" : "See more day trips"}
            {showAll ? (
              <ChevronUp size={18} aria-hidden="true" />
            ) : (
              <ChevronDown size={18} aria-hidden="true" />
            )}
          </button>
        </div>
      ) : null}
    </section>
  );
}
