"use client";

import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Clock,
  Compass,
  Heart,
  MapPin,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useMemo, useState, useSyncExternalStore } from "react";
import type { CatalogCategory, CatalogTripItem } from "@/lib/all-trips";

const STORAGE_KEY = "waydidi_staging_saved_tours";
const EMPTY_SAVED: readonly string[] = [];

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined = undefined;
let cachedIds: readonly string[] = EMPTY_SAVED;

function emitSavedChange() {
  for (const listener of listeners) {
    listener();
  }
}

function getSavedToursSnapshot(): readonly string[] {
  if (typeof window === "undefined") return EMPTY_SAVED;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedIds;
    cachedRaw = raw;
    if (!raw) {
      cachedIds = EMPTY_SAVED;
      return cachedIds;
    }
    const parsed: unknown = JSON.parse(raw);
    cachedIds = Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : EMPTY_SAVED;
    return cachedIds;
  } catch {
    return cachedIds;
  }
}

function getServerSnapshot(): readonly string[] {
  return EMPTY_SAVED;
}

function subscribeSavedTours(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === "undefined") {
    return () => {
      listeners.delete(listener);
    };
  }
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === STORAGE_KEY) {
      cachedRaw = undefined;
      listener();
    }
  };
  window.addEventListener("storage", handleStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", handleStorage);
  };
}

function toggleSavedTour(saveKey: string) {
  const current = getSavedToursSnapshot();
  const next = current.includes(saveKey)
    ? current.filter((id) => id !== saveKey)
    : [...current, saveKey];
  const nextRaw = JSON.stringify(next);
  cachedRaw = nextRaw;
  cachedIds = next;
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, nextRaw);
    }
  } catch {
    // Keep in-memory toggle working if storage is unavailable.
  }
  emitSavedChange();
}

type SortOption = "recommended" | "price-asc" | "price-desc";

export function AllTripsCatalog({
  trips,
  categories,
  initialCategory = "all",
  initialDestination = "all",
  initialQuery = "",
}: {
  trips: readonly CatalogTripItem[];
  categories: readonly CatalogCategory[];
  initialCategory?: string;
  initialDestination?: string;
  initialQuery?: string;
}) {
  const validInitialCategory = categories.some((c) => c.id === initialCategory)
    ? initialCategory
    : "all";

  const destinations = useMemo(() => {
    const counts = new Map<string, number>();
    for (const trip of trips) {
      counts.set(trip.destination, (counts.get(trip.destination) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [trips]);

  const validInitialDestination = destinations.some(
    (d) => d.name.toLowerCase() === initialDestination.toLowerCase(),
  )
    ? (destinations.find(
        (d) => d.name.toLowerCase() === initialDestination.toLowerCase(),
      )?.name ?? "all")
    : "all";

  const [selectedCategory, setSelectedCategory] = useState<string>(
    validInitialCategory,
  );
  const [selectedDestination, setSelectedDestination] = useState<string>(
    validInitialDestination,
  );
  const [query, setQuery] = useState<string>(initialQuery);
  const [sortBy, setSortBy] = useState<SortOption>("recommended");

  const savedIds = useSyncExternalStore(
    subscribeSavedTours,
    getSavedToursSnapshot,
    getServerSnapshot,
  );

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const trip of trips) {
      map.set(trip.categoryId, (map.get(trip.categoryId) ?? 0) + 1);
    }
    return map;
  }, [trips]);

  const filteredTrips = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const matches = trips.filter((trip) => {
      if (selectedCategory !== "all" && trip.categoryId !== selectedCategory) {
        return false;
      }
      if (
        selectedDestination !== "all" &&
        trip.destination !== selectedDestination
      ) {
        return false;
      }
      if (normalizedQuery) {
        const haystack = [
          trip.title,
          trip.locationLabel,
          trip.destination,
          trip.categoryLabel,
          trip.highlight,
          ...trip.highlights,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(normalizedQuery)) return false;
      }
      return true;
    });

    if (sortBy === "recommended") return matches;
    return [...matches].sort((a, b) => {
      if (a.priceAmount == null && b.priceAmount == null) return 0;
      if (a.priceAmount == null) return 1;
      if (b.priceAmount == null) return -1;
      return sortBy === "price-asc"
        ? a.priceAmount - b.priceAmount
        : b.priceAmount - a.priceAmount;
    });
  }, [trips, selectedCategory, selectedDestination, query, sortBy]);

  const hasActiveFilters =
    selectedCategory !== "all" ||
    selectedDestination !== "all" ||
    query.trim().length > 0 ||
    sortBy !== "recommended";

  const resetFilters = () => {
    setSelectedCategory("all");
    setSelectedDestination("all");
    setQuery("");
    setSortBy("recommended");
  };

  return (
    <section
      id="trips-catalog"
      aria-label="All trips catalog"
      data-testid="all-trips-catalog"
      className="scroll-mt-[72px] bg-canvas pb-20 pt-8 sm:pt-10 lg:pb-24"
    >
      <div className="mx-auto max-w-[1200px] px-5 lg:px-6">
        {/* Filter & search controls panel */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_6px_24px_rgba(15,23,42,0.05)] sm:p-6">
          {/* Category pills */}
          <div
            role="group"
            aria-label="Filter by trip category"
            className="flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              aria-pressed={selectedCategory === "all"}
              data-testid="category-pill-all"
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-[14px] font-semibold transition-colors ${
                selectedCategory === "all"
                  ? "bg-plum text-white shadow-xs"
                  : "bg-slate-100 text-slate-700 hover:bg-brand-soft hover:text-brand-deep"
              }`}
            >
              <span>All Trips</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
                  selectedCategory === "all"
                    ? "bg-white/20 text-white"
                    : "bg-white text-slate-600"
                }`}
              >
                {trips.length}
              </span>
            </button>

            {categories.map((cat) => {
              const active = selectedCategory === cat.id;
              const count = categoryCounts.get(cat.id) ?? 0;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  aria-pressed={active}
                  data-testid={`category-pill-${cat.id}`}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-[14px] font-semibold transition-colors ${
                    active
                      ? "bg-plum text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:bg-brand-soft hover:text-brand-deep"
                  }`}
                >
                  <span>{cat.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-white text-slate-600"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search + Sort row */}
          <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
            <div className="relative">
              <Search
                size={18}
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                id="all-trips-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by trip, city, island, or highlight..."
                aria-label="Search trips"
                data-testid="all-trips-search"
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-10 text-[15px] text-plum placeholder:text-slate-400 transition-colors focus:border-brand-deep focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/25"
              />
              {query.length > 0 && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 grid size-7 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-slate-500 transition-colors hover:bg-slate-200/80 hover:text-plum"
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </div>

            <label className="relative flex items-center">
              <SlidersHorizontal
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 text-slate-500"
              />
              <span className="sr-only">Sort trips</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort trips"
                data-testid="all-trips-sort"
                className="h-11 w-full cursor-pointer appearance-none rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-8 text-[14px] font-semibold text-plum transition-colors focus:border-brand-deep focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/25"
              >
                <option value="recommended">Recommended</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
              </select>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-3 text-[11px] text-slate-500"
              >
                ▾
              </span>
            </label>
          </div>

          {/* Destination chips */}
          {destinations.length > 1 && (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
              <span className="mr-1 inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                <MapPin size={13} aria-hidden="true" />
                Destinations
              </span>
              <button
                type="button"
                onClick={() => setSelectedDestination("all")}
                aria-pressed={selectedDestination === "all"}
                data-testid="destination-chip-all"
                className={`cursor-pointer rounded-lg border px-3 py-1.5 text-[13px] font-semibold transition-colors ${
                  selectedDestination === "all"
                    ? "border-brand-deep bg-brand-soft text-brand-deep"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-plum"
                }`}
              >
                All Destinations
              </button>
              {destinations.map((dest) => {
                const active = selectedDestination === dest.name;
                return (
                  <button
                    key={dest.name}
                    type="button"
                    onClick={() => setSelectedDestination(dest.name)}
                    aria-pressed={active}
                    data-testid={`destination-chip-${dest.name.toLowerCase().replace(/\s+/g, "-")}`}
                    className={`cursor-pointer rounded-lg border px-3 py-1.5 text-[13px] font-semibold transition-colors ${
                      active
                        ? "border-brand-deep bg-brand-soft text-brand-deep"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-plum"
                    }`}
                  >
                    {dest.name}{" "}
                    <span className="text-[12px] font-medium opacity-70">
                      ({dest.count})
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Results status bar */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <p
            data-testid="all-trips-count"
            className="text-[14px] font-medium text-slate-600"
          >
            Showing{" "}
            <span className="font-semibold text-plum">
              {filteredTrips.length}
            </span>{" "}
            of{" "}
            <span className="font-semibold text-plum">{trips.length}</span>{" "}
            {trips.length === 1 ? "trip" : "trips"}
          </p>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="cursor-pointer text-[14px] font-semibold text-brand-deep underline-offset-4 hover:underline"
            >
              Reset filters
            </button>
          )}
        </div>

        {/* Trip cards grid or empty state */}
        {filteredTrips.length === 0 ? (
          <div
            data-testid="all-trips-empty"
            className="mt-6 rounded-2xl border border-slate-200/80 bg-white px-6 py-14 text-center shadow-[0_2px_10px_rgba(15,23,42,0.04)]"
          >
            <p className="text-[20px] font-semibold tracking-[-0.02em] text-plum">
              No trips match your filters
            </p>
            <p className="mx-auto mt-2 max-w-md text-[15px] text-slate-600">
              Try a different destination, clear your search keywords, or browse
              all available day trips across Thailand.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-6 inline-flex h-11 cursor-pointer items-center justify-center rounded-full bg-brand px-6 text-[15px] font-semibold text-ink shadow-xs transition-colors hover:bg-brand-hover"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div
            data-testid="all-trips-grid"
            className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
          >
            {filteredTrips.map((trip) => {
              const isSaved =
                trip.saveKey != null && savedIds.includes(trip.saveKey);
              return (
                <article
                  key={trip.id}
                  data-testid="trip-catalog-card"
                  data-trip-slug={trip.slug}
                  className="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_3px_14px_rgba(15,23,42,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(15,23,42,0.09)]"
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100">
                    <Link
                      href={trip.href}
                      className="block h-full w-full focus-visible:outline-none"
                      tabIndex={-1}
                      aria-hidden="true"
                    >
                      <Image
                        src={trip.image}
                        alt={trip.title}
                        fill
                        unoptimized
                        sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw"
                        className="object-cover transition-transform duration-500 motion-safe:group-hover:scale-[1.04]"
                      />
                    </Link>

                    <span className="pointer-events-none absolute left-3 top-3 inline-flex max-w-[calc(100%-64px)] items-center truncate rounded-full bg-slate-950/75 px-3 py-1 text-[12px] font-semibold text-white backdrop-blur-sm">
                      {trip.categoryLabel}
                    </span>

                    {trip.saveKey != null && (
                      <button
                        type="button"
                        onClick={() => toggleSavedTour(trip.saveKey!)}
                        aria-label={`Save ${trip.title}`}
                        aria-pressed={isSaved}
                        className={`absolute right-3 top-3 z-10 grid size-9 cursor-pointer place-items-center rounded-full border border-white/25 backdrop-blur-md transition-colors ${
                          isSaved
                            ? "bg-white text-brand-deep shadow-sm"
                            : "bg-slate-950/50 text-white hover:bg-white hover:text-brand-deep"
                        }`}
                      >
                        <Heart
                          size={16}
                          aria-hidden="true"
                          className={isSaved ? "fill-current" : ""}
                        />
                      </button>
                    )}
                  </div>

                  <Link
                    href={trip.href}
                    className="flex flex-1 flex-col p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-deep"
                  >
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-medium text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <MapPin
                          size={13}
                          aria-hidden="true"
                          className="shrink-0 text-brand-text"
                        />
                        <span>{trip.destination}</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock
                          size={13}
                          aria-hidden="true"
                          className="shrink-0 text-slate-400"
                        />
                        <span>
                          {trip.durationHours
                            ? `${trip.durationHours} hrs`
                            : trip.duration}
                        </span>
                      </span>
                      {trip.stopsCount != null && (
                        <span className="inline-flex items-center gap-1">
                          <Compass
                            size={13}
                            aria-hidden="true"
                            className="shrink-0 text-slate-400"
                          />
                          <span>
                            {trip.stopsCount}{" "}
                            {trip.stopsCount === 1 ? "stop" : "stops"}
                          </span>
                        </span>
                      )}
                    </div>

                    <h2 className="mt-2.5 line-clamp-2 text-[18px] font-semibold leading-[1.3] tracking-[-0.015em] text-plum transition-colors group-hover:text-brand-deep">
                      {trip.title}
                    </h2>

                    <p className="mt-2 line-clamp-2 text-[14px] leading-[1.55] text-slate-600">
                      {trip.highlight}
                    </p>

                    <div className="mt-auto flex items-end justify-between gap-3 border-t border-slate-100 pt-4">
                      <div>
                        {trip.priceThb ? (
                          <>
                            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                              From
                            </p>
                            <p className="mt-0.5 flex items-baseline gap-1.5">
                              <span className="text-[20px] font-semibold tabular-nums leading-none tracking-[-0.02em] text-brand-deep">
                                THB {trip.priceThb}
                              </span>
                              <span className="text-[12px] text-slate-500">
                                {trip.priceUnit}
                              </span>
                            </p>
                          </>
                        ) : (
                          <p className="text-[14px] font-semibold text-brand-deep">
                            View itinerary
                          </p>
                        )}
                      </div>

                      <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-plum transition-colors group-hover:text-brand-deep">
                        <span>Explore</span>
                        <ArrowRight
                          size={15}
                          aria-hidden="true"
                          className="transition-transform duration-200 motion-safe:group-hover:translate-x-0.5"
                        />
                      </span>
                    </div>
                  </Link>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
