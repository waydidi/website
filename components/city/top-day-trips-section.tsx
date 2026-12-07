"use client";

import Link from "next/link";
import { ArrowRight, ChevronDown, ChevronUp } from "lucide-react";
import { useRef, useState } from "react";
import { RouteDestinationPhotoCard } from "@/components/home/route-destination-photo-card";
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
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  if (!items.length) return null;

  const filtered =
    citySlug && cityTab && selectedTab === cityTab
      ? dayTripsForCity(items, citySlug)
      : filterDayTripsByRegion(items, selectedTab as ShowcaseRegion);

  const visible = showAll ? filtered : filtered.slice(0, INITIAL_COUNT);
  const hasMore = filtered.length > INITIAL_COUNT;
  const scopePrefix = citySlug ? `top-day-trips-${citySlug}` : "top-day-trips";
  const slugifyTab = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const activeTabId = `${scopePrefix}-tab-${slugifyTab(selectedTab)}`;
  const panelId = `${scopePrefix}-panel`;

  const scrollTabsRight = () => {
    railRef.current?.scrollBy({ left: 180, behavior: "smooth" });
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const count = tabs.length;
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % count;
    else if (event.key === "ArrowLeft") next = (index - 1 + count) % count;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = count - 1;
    else return;

    event.preventDefault();
    setSelectedTab(tabs[next]);
    setShowAll(false);
    tabRefs.current[next]?.focus();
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
          className="scrollbar-none flex flex-1 items-center gap-2 overflow-x-auto py-1 pr-7 [mask-image:linear-gradient(to_right,black_calc(100%-28px),transparent)] md:pr-0 md:[mask-image:none]"
        >
          {tabs.map((tab, index) => {
            const active = tab === selectedTab;
            const tabId = `${scopePrefix}-tab-${slugifyTab(tab)}`;
            return (
              <button
                key={tab}
                id={tabId}
                ref={(el) => {
                  tabRefs.current[index] = el;
                }}
                type="button"
                role="tab"
                tabIndex={active ? 0 : -1}
                aria-selected={active}
                aria-controls={panelId}
                onClick={() => {
                  setSelectedTab(tab);
                  setShowAll(false);
                }}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className={`min-h-tap shrink-0 cursor-pointer rounded-full px-4 text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 ${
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
          className="flex size-tap shrink-0 cursor-pointer items-center justify-center rounded-full bg-ink text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 md:hidden"
        >
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>

      <div id={panelId} role="tabpanel" aria-labelledby={activeTabId}>
        <ul className="mt-6 grid grid-cols-2 gap-x-3.5 gap-y-7 sm:gap-x-5 lg:grid-cols-4">
          {visible.map((trip) => (
            <li key={trip.slug} className="flex flex-col">
              <RouteDestinationPhotoCard
                href={trip.href}
                originPhoto={trip.originPhoto}
                destinationPhoto={trip.destinationPhoto}
                destinationName={trip.destinationName}
              >
                <h3 className="text-[16px] font-semibold leading-snug text-ink group-hover:text-brand-deep sm:text-[17px]">
                  {trip.title}
                </h3>
                <p className="mt-1 text-[13px] leading-5 tabular-nums text-slate-600 sm:text-[14px]">
                  {trip.durationText} · {trip.groupLabel}
                </p>
                <p
                  className={`mt-1 text-[14px] tabular-nums underline underline-offset-4 ${
                    trip.priceThb
                      ? "font-medium text-ink decoration-slate-400 group-hover:text-brand-deep group-hover:decoration-brand-deep"
                      : "font-semibold text-brand decoration-brand/70 group-hover:text-brand-hover group-hover:decoration-brand-hover"
                  }`}
                >
                  {trip.priceThb
                    ? `From ฿${trip.priceThb.toLocaleString("en-US")}`
                    : "Check price"}
                </p>
              </RouteDestinationPhotoCard>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[12px] text-slate-600">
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
      </div>

      {hasMore ? (
        <div className="mt-8 flex justify-center">
          <button
            type="button"
            onClick={() => setShowAll((current) => !current)}
            className="inline-flex min-h-tap cursor-pointer items-center gap-2 rounded-full bg-[#F2F4F8] px-6 text-[15px] font-semibold text-brand-deep transition-colors hover:bg-[#E7EBF2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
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
