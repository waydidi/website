"use client";

import Link from "next/link";
import { ArrowRight, ChevronDown, ChevronUp } from "lucide-react";
import { useRef, useState } from "react";
import { SplitRoutePhoto } from "@/components/split-route-photo";
import {
  SHOWCASE_REGIONS,
  filterTransfersByRegion,
  type PopularTransferItem,
  type ShowcaseRegion,
} from "@/lib/popular-showcase";

const INITIAL_COUNT = 4;

export function PopularTransferRoutes({ items }: { items: PopularTransferItem[] }) {
  const [region, setRegion] = useState<ShowcaseRegion>("Popular");
  const [showAll, setShowAll] = useState(false);
  const railRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  if (!items.length) return null;

  const filtered = filterTransfersByRegion(items, region);
  const visible = showAll ? filtered : filtered.slice(0, INITIAL_COUNT);
  const hasMore = filtered.length > INITIAL_COUNT;
  const activeTabId = `popular-transfer-tab-${region.toLowerCase().replace(/\s+/g, "-")}`;
  const panelId = "popular-transfer-routes-panel";

  const scrollTabsRight = () => {
    railRef.current?.scrollBy({ left: 180, behavior: "smooth" });
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const count = SHOWCASE_REGIONS.length;
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % count;
    else if (event.key === "ArrowLeft") next = (index - 1 + count) % count;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = count - 1;
    else return;

    event.preventDefault();
    setRegion(SHOWCASE_REGIONS[next]);
    setShowAll(false);
    tabRefs.current[next]?.focus();
  };

  return (
    <section
      aria-labelledby="popular-transfer-routes-heading"
      className="mx-auto max-w-[1200px] px-4 py-10 sm:px-5 md:py-14"
    >
      <h2
        id="popular-transfer-routes-heading"
        className="font-home text-[26px] font-semibold leading-tight tracking-[-.02em] text-ink sm:text-[32px]"
      >
        Most popular private transfer routes
      </h2>

      <div className="relative mt-5 flex items-center gap-2">
        <div
          ref={railRef}
          role="tablist"
          aria-label="Filter private transfer routes by region"
          className="scrollbar-none flex flex-1 items-center gap-2 overflow-x-auto py-1 pr-7 [mask-image:linear-gradient(to_right,black_calc(100%-28px),transparent)] md:pr-0 md:[mask-image:none]"
        >
          {SHOWCASE_REGIONS.map((tab, index) => {
            const active = tab === region;
            const tabId = `popular-transfer-tab-${tab.toLowerCase().replace(/\s+/g, "-")}`;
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
                  setRegion(tab);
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
          aria-label="Scroll transfer regions right"
          className="flex size-tap shrink-0 cursor-pointer items-center justify-center rounded-full bg-ink text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 md:hidden"
        >
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>

      <div id={panelId} role="tabpanel" aria-labelledby={activeTabId}>
        <ul className="mt-6 grid grid-cols-2 gap-x-3.5 gap-y-7 sm:gap-x-5 lg:grid-cols-4">
          {visible.map((route) => (
            <li key={route.slug} className="flex flex-col">
              <SplitRoutePhoto
                originPhoto={route.originPhoto}
                destinationPhoto={route.destinationPhoto}
                originName={route.originName}
                destinationName={route.destinationName}
              />
              <Link
                href={route.href}
                className="group mt-3 block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
              >
                <h3 className="text-[16px] font-semibold leading-snug text-ink group-hover:text-brand-deep sm:text-[17px]">
                  {route.title}
                </h3>
                <p className="mt-1 text-[13px] leading-5 tabular-nums text-slate-600 sm:text-[14px]">
                  {route.durationText} · {route.distanceText}
                </p>
                <p className="mt-1 text-[14px] font-medium tabular-nums text-ink underline decoration-slate-400 underline-offset-4 group-hover:text-brand-deep group-hover:decoration-brand-deep">
                  {route.priceMinor
                    ? `From ฿${Math.round(route.priceMinor / 100).toLocaleString("en-US")}`
                    : "Get a price"}
                </p>
              </Link>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[12px] text-slate-600">
                <Link
                  href={`/destinations/${route.originSlug}`}
                  className="hover:text-ink hover:underline"
                >
                  {route.originName} guide
                </Link>
                <span aria-hidden="true">·</span>
                <Link
                  href={`/destinations/${route.destinationSlug}`}
                  className="hover:text-ink hover:underline"
                >
                  {route.destinationName} guide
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
            {showAll ? "Show fewer routes" : "See more routes"}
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
