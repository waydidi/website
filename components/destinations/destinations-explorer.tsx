"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

export type DestinationCardItem = {
  id: string;
  name: string;
  href: string;
  image: string;
  popular?: boolean;
};

export type DestinationRegionSection = {
  id: string;
  name: string;
  places: DestinationCardItem[];
};

export type DayTripCityItem = {
  citySlug: string;
  cityName: string;
  image: string;
  tripCount: number;
  minPriceThb: number | null;
  href: string;
};

export type TravelGuideLinkItem = {
  slug: string;
  title: string;
  categories: { key: string; label: string }[];
};

function CarouselArrows({
  label,
  canPrev,
  canNext,
  onPrev,
  onNext,
}: {
  label: string;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <div className="hidden items-center gap-2 lg:inline-flex">
      <button
        type="button"
        onClick={onPrev}
        disabled={!canPrev}
        aria-label={`Previous ${label}`}
        className="inline-flex size-8 items-center justify-center rounded-full bg-[#F2F4F8] text-[#C96100] transition-colors hover:bg-[#E5E9F0] disabled:cursor-not-allowed disabled:text-[#D1D5DB] disabled:hover:bg-[#F2F4F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A05]"
      >
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onNext}
        disabled={!canNext}
        aria-label={`Next ${label}`}
        className="inline-flex size-8 items-center justify-center rounded-full bg-[#F2F4F8] text-[#C96100] transition-colors hover:bg-[#E5E9F0] disabled:cursor-not-allowed disabled:text-[#D1D5DB] disabled:hover:bg-[#F2F4F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A05]"
      >
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

function useHorizontalTrack(itemCount: number) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(itemCount > 4);

  const sync = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, [sync, itemCount]);

  const scrollByCards = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const distance = Math.max(294, Math.floor(el.clientWidth * 0.78));
    el.scrollBy({ left: direction * distance, behavior: "smooth" });
  };

  return { trackRef, canPrev, canNext, sync, scrollByCards };
}

function DestinationPhotoCard({
  item,
  inDesktopCarousel,
  showPopularBadge,
}: {
  item: DestinationCardItem;
  inDesktopCarousel?: boolean;
  showPopularBadge?: boolean;
}) {
  return (
    <Link
      href={item.href}
      data-destination-card={item.id}
      className={`group block shrink-0 snap-start rounded-[20px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A05] focus-visible:ring-offset-2 ${
        inDesktopCarousel
          ? "w-[164px] lg:w-[278px]"
          : "w-[164px] lg:w-full"
      }`}
    >
      <div className="relative aspect-[278/264] w-full overflow-hidden rounded-[20px] bg-[#F2F4F8]">
        {/* eslint-disable-next-line @next/next/no-img-element -- static local /destinations/*.webp assets */}
        <img
          src={item.image}
          alt={`${item.name}, Thailand`}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
        />
        {showPopularBadge && item.popular ? (
          <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-white px-2.5 py-1 text-[12px] font-normal leading-[14px] text-[#171D21] shadow-[0_1px_3px_rgba(23,29,33,0.12)]">
            Popular
          </span>
        ) : null}
      </div>
      <p className="mt-2.5 text-[15px] font-medium leading-[18.4px] text-[#171D21] transition-colors group-hover:text-[#C96100] sm:text-[16px]">
        {item.name}
      </p>
    </Link>
  );
}

function RegionRow({
  region,
  isFiltered,
}: {
  region: DestinationRegionSection;
  isFiltered: boolean;
}) {
  const needsDesktopCarousel = region.places.length > 4;
  const { trackRef, canPrev, canNext, sync, scrollByCards } = useHorizontalTrack(
    region.places.length,
  );

  return (
    <div data-region-row={region.id}>
      <div className="mb-4 flex items-center justify-between gap-4">
        <h3
          className={`text-[20px] font-medium leading-[23px] tracking-[-0.25px] text-[#171D21] sm:text-[22px] sm:leading-[25.3px] ${
            isFiltered ? "underline decoration-[#171D21]/60 underline-offset-4" : ""
          }`}
        >
          {region.name}
        </h3>
        {needsDesktopCarousel ? (
          <CarouselArrows
            label={`${region.name} destinations`}
            canPrev={canPrev}
            canNext={canNext}
            onPrev={() => scrollByCards(-1)}
            onNext={() => scrollByCards(1)}
          />
        ) : null}
      </div>

      <div
        ref={trackRef}
        onScroll={sync}
        className={`flex gap-4 overflow-x-auto pb-1 scrollbar-none snap-x snap-mandatory ${
          needsDesktopCarousel
            ? "lg:scroll-smooth"
            : "lg:grid lg:grid-cols-4 lg:overflow-visible lg:pb-0"
        }`}
      >
        {region.places.map((place) => (
          <DestinationPhotoCard
            key={place.id}
            item={place}
            inDesktopCarousel={needsDesktopCarousel}
            showPopularBadge
          />
        ))}
      </div>
    </div>
  );
}

export function DestinationsExplorer({
  regions,
  popularCities,
}: {
  regions: DestinationRegionSection[];
  popularCities: DestinationCardItem[];
}) {
  const [activeRegionId, setActiveRegionId] = useState<string | null>(null);

  const activeRegion = activeRegionId
    ? regions.find((r) => r.id === activeRegionId) ?? null
    : null;

  const visibleRegions = activeRegion ? [activeRegion] : regions;
  const remainingRegions = activeRegion
    ? regions.filter((r) => r.id !== activeRegion.id)
    : regions;

  return (
    <div className="bg-[#F2F4F8]">
      <div className="rounded-t-[32px] bg-white pt-10 pb-16 sm:pt-12 sm:pb-20">
        {/* Band 3: Explore every destination across Thailand + interactive region filter pills */}
        <section
          aria-labelledby="explore-regions-heading"
          className="mx-auto max-w-[1200px] px-5"
          data-destinations-band="explore-regions"
        >
          <h2
            id="explore-regions-heading"
            className="text-[22px] font-medium leading-[25.3px] tracking-[-0.25px] text-[#171D21] sm:text-[28px] sm:leading-[30.8px]"
          >
            Explore every destination across Thailand
          </h2>
          <p className="mt-2.5 max-w-[760px] text-[15px] leading-[21px] text-[#4C5258] sm:text-[16px] sm:leading-[21.28px]">
            Travel safely and comfortably with verified local drivers, optional sightseeing stops,
            and flexible door-to-door private transfers and day trips.
          </p>

          <div
            role="group"
            aria-label="Filter destinations by region"
            data-region-pills="true"
            className="mt-6 flex flex-wrap items-center gap-2"
          >
            {activeRegion ? (
              <button
                type="button"
                aria-pressed={true}
                aria-label={`Clear ${activeRegion.name} filter`}
                data-region-pill={activeRegion.id}
                data-region-pill-active="true"
                onClick={() => setActiveRegionId(null)}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#171D21] px-3.5 text-[14px] font-medium leading-[14px] text-white transition-colors hover:bg-[#2B333A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A05] focus-visible:ring-offset-2"
              >
                <span>{activeRegion.name}</span>
                <X size={14} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                aria-pressed={true}
                data-region-pill="popular"
                data-region-pill-active="true"
                onClick={() => setActiveRegionId(null)}
                className="inline-flex h-8 items-center rounded-full bg-[#171D21] px-3.5 text-[14px] font-medium leading-[14px] text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A05] focus-visible:ring-offset-2"
              >
                Popular
              </button>
            )}

            {remainingRegions.map((region) => (
              <button
                key={region.id}
                type="button"
                aria-pressed={false}
                data-region-pill={region.id}
                onClick={() => setActiveRegionId(region.id)}
                className="inline-flex h-8 items-center rounded-full bg-[#F2F4F8] px-3.5 text-[14px] font-normal leading-[14px] text-[#171D21] transition-colors hover:bg-[#E5E9F0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A05] focus-visible:ring-offset-2"
              >
                {region.name}
              </button>
            ))}
          </div>

          <div className="mt-8 space-y-10">
            {visibleRegions.map((region) => (
              <RegionRow
                key={region.id}
                region={region}
                isFiltered={Boolean(activeRegion)}
              />
            ))}
          </div>
        </section>

        {/* Band 4: The most popular cities & airports for private transfers (12-card static grid) */}
        <section
          aria-labelledby="popular-cities-heading"
          className="mx-auto mt-16 max-w-[1200px] px-5 sm:mt-20"
          data-destinations-band="popular-cities"
        >
          <h2
            id="popular-cities-heading"
            className="text-[22px] font-medium leading-[25.3px] tracking-[-0.25px] text-[#171D21] sm:text-[28px] sm:leading-[30.8px]"
          >
            The most popular cities &amp; airports for private transfers
          </h2>

          <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-4 lg:gap-x-4 lg:gap-y-8">
            {popularCities.map((city) => (
              <Link
                key={city.id}
                href={city.href}
                data-popular-city-card={city.id}
                className="group block rounded-[20px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A05] focus-visible:ring-offset-2"
              >
                <div className="relative aspect-[278/264] w-full overflow-hidden rounded-[20px] bg-[#F2F4F8]">
                  {/* eslint-disable-next-line @next/next/no-img-element -- static local /destinations/*.webp assets */}
                  <img
                    src={city.image}
                    alt={`${city.name}, Thailand`}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                  />
                </div>
                <p className="mt-2.5 text-[15px] font-medium leading-[18.4px] text-[#171D21] transition-colors group-hover:text-[#C96100] sm:text-[16px]">
                  {city.name}
                </p>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export function DayTripsCarousel({ items }: { items: DayTripCityItem[] }) {
  const needsDesktopCarousel = items.length > 4;
  const { trackRef, canPrev, canNext, sync, scrollByCards } = useHorizontalTrack(
    items.length,
  );

  if (!items.length) return null;

  return (
    <section
      aria-labelledby="popular-day-trips-heading"
      className="bg-[#F2F4F8] py-16"
      data-destinations-band="day-trips"
    >
      <div className="mx-auto max-w-[1200px] px-5">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2
              id="popular-day-trips-heading"
              className="text-[22px] font-medium leading-[25.3px] tracking-[-0.25px] text-[#171D21] sm:text-[28px] sm:leading-[30.8px]"
            >
              Popular cities for day trips
            </h2>
            <p className="mt-2 text-[15px] leading-[21px] text-[#4C5258] sm:text-[16px] sm:leading-[21.28px]">
              Pick a starting city. Every day trip departs and returns there.
            </p>
          </div>
          {needsDesktopCarousel ? (
            <CarouselArrows
              label="day trip cities"
              canPrev={canPrev}
              canNext={canNext}
              onPrev={() => scrollByCards(-1)}
              onNext={() => scrollByCards(1)}
            />
          ) : null}
        </div>

        <div
          ref={trackRef}
          onScroll={sync}
          className={`mt-6 flex gap-4 overflow-x-auto pb-1 scrollbar-none snap-x snap-mandatory ${
            needsDesktopCarousel
              ? "lg:scroll-smooth"
              : "lg:grid lg:grid-cols-4 lg:overflow-visible lg:pb-0"
          }`}
        >
          {items.map((city) => (
            <Link
              key={city.citySlug}
              href={city.href}
              className={`group block shrink-0 snap-start rounded-[20px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A05] focus-visible:ring-offset-2 ${
                needsDesktopCarousel
                  ? "w-[281px] lg:w-[278px]"
                  : "w-[281px] lg:w-full"
              }`}
            >
              <div className="relative aspect-[278/264] w-full overflow-hidden rounded-[20px] bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element -- static local /destinations/*.webp assets */}
                <img
                  src={city.image}
                  alt={`${city.cityName} day trips`}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                />
              </div>
              <p className="mt-2.5 text-[16px] font-medium leading-[18.4px] text-[#171D21] transition-colors group-hover:text-[#C96100]">
                {city.cityName}
              </p>
              <p className="mt-1 text-[14px] leading-[18px] text-[#697077]">
                {city.tripCount} {city.tripCount === 1 ? "day trip" : "day trips"}
              </p>
              {city.minPriceThb !== null ? (
                <p className="mt-0.5 text-[14px] font-medium leading-[18px] text-[#171D21]">
                  From ฿{city.minPriceThb.toLocaleString("en-US")}
                </p>
              ) : null}
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

export function TravelGuidesExplorer({
  guides,
}: {
  guides: TravelGuideLinkItem[];
}) {
  const [activeCategory, setActiveCategory] = useState<string>("all");

  if (!guides.length) return null;

  const categoryMap = new Map<string, string>();
  for (const guide of guides) {
    for (const cat of guide.categories) {
      if (!categoryMap.has(cat.key)) {
        categoryMap.set(cat.key, cat.label);
      }
    }
  }
  const categories = [...categoryMap.entries()]
    .slice(0, 5)
    .map(([key, label]) => ({ key, label }));

  const filtered =
    activeCategory === "all"
      ? guides
      : guides.filter((g) => g.categories.some((c) => c.key === activeCategory));

  return (
    <section
      aria-labelledby="travel-guides-heading"
      className="bg-white py-16 sm:py-20"
      data-destinations-band="travel-guides"
    >
      <div className="mx-auto max-w-[1200px] px-5">
        <h2
          id="travel-guides-heading"
          className="text-[20px] font-medium leading-[23px] tracking-[-0.25px] text-[#171D21]"
        >
          Travel guides &amp; collections
        </h2>
        <p className="mt-2 text-[15px] leading-[21px] text-[#4C5258] sm:text-[16px]">
          Route tips, airport arrival steps, and Thailand travel guides from our local team.
        </p>

        {categories.length > 0 ? (
          <div
            role="group"
            aria-label="Filter travel guides by topic"
            data-guide-pills="true"
            className="mt-5 flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              aria-pressed={activeCategory === "all"}
              onClick={() => setActiveCategory("all")}
              className={`inline-flex h-8 items-center rounded-full px-3.5 text-[14px] leading-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A05] focus-visible:ring-offset-2 ${
                activeCategory === "all"
                  ? "bg-[#171D21] font-medium text-white"
                  : "bg-[#F2F4F8] font-normal text-[#171D21] hover:bg-[#E5E9F0]"
              }`}
            >
              All guides
            </button>
            {categories.map((cat) => {
              const active = activeCategory === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setActiveCategory(cat.key)}
                  className={`inline-flex h-8 items-center rounded-full px-3.5 text-[14px] leading-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A05] focus-visible:ring-offset-2 ${
                    active
                      ? "bg-[#171D21] font-medium text-white"
                      : "bg-[#F2F4F8] font-normal text-[#171D21] hover:bg-[#E5E9F0]"
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        ) : null}

        <ul className="mt-6 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
          {filtered.map((guide) => (
            <li key={guide.slug}>
              <Link
                href={`/blog/${guide.slug}`}
                className="block text-[14px] leading-[18.62px] text-[#4C5258] transition-colors hover:text-[#171D21] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A05]"
              >
                {guide.title}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
