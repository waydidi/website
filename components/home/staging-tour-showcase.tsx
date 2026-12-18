"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Clock, Heart, MapPin } from "lucide-react";
import { useSyncExternalStore } from "react";
import { STAGING_TOUR_GROUPS } from "@/lib/staging-novatrip-tours";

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

function toggleSavedTour(tourId: string) {
  const current = getSavedToursSnapshot();
  const next = current.includes(tourId)
    ? current.filter((id) => id !== tourId)
    : [...current, tourId];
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

export function StagingTourShowcase() {
  const savedIds = useSyncExternalStore(
    subscribeSavedTours,
    getSavedToursSnapshot,
    getServerSnapshot,
  );

  return (
    <section
      aria-labelledby="staging-tour-showcase-heading"
      data-testid="staging-tour-showcase"
      className="font-home bg-canvas px-5 py-16 text-ink md:py-24 [--tour-accent:var(--brand-deep)]"
    >
      <div className="mx-auto max-w-[1280px]">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-6 md:mb-10">
          <div>
            <p className="mb-3 text-[12px] font-semibold uppercase tracking-[0.2em] text-[var(--tour-accent)]">
              EXPLORE &amp; EXPERIENCE
            </p>
            <h2
              id="staging-tour-showcase-heading"
              className="font-home text-[34px] font-semibold leading-[1.08] tracking-[-0.03em] text-ink md:text-[40px]"
            >
              Find Your{" "}
              <span className="text-[var(--tour-accent)]">Perfect</span> Tour
            </h2>
          </div>

          <p className="max-w-[340px] text-[13px] leading-[1.6] text-[#5B616E]">
            Browse tours by what inspires you — from island escapes to cultural
            journeys, all in one place.
          </p>

          <Link
            href="/destinations"
            className="group inline-flex items-center gap-2 border-b border-ink/25 pb-1 text-[14px] font-semibold text-ink transition-colors hover:border-[var(--tour-accent)] hover:text-[var(--tour-accent)]"
          >
            <span>View All Tours</span>
            <ArrowRight
              size={17}
              aria-hidden="true"
              className="transition-transform duration-200 motion-safe:group-hover:translate-x-0.5"
            />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-9 md:grid-cols-2 md:gap-5 lg:grid-cols-3 lg:gap-8">
          {STAGING_TOUR_GROUPS.map((group) => (
            <div key={group.id} className="min-w-0">
              <Link
                href={group.href}
                className="group relative block aspect-[1.85/1] overflow-hidden rounded-[14px] bg-slate-200 lg:aspect-[1.8/1]"
              >
                <Image
                  src={group.bannerImage}
                  alt={group.title}
                  fill
                  unoptimized
                  sizes="(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 33vw"
                  className="object-cover transition-transform duration-500 motion-safe:group-hover:scale-[1.04]"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,transparent_24%,rgba(16,34,60,0.28)_58%,rgba(16,34,60,0.78)_100%)]"
                />
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4 md:p-5">
                  <div className="min-w-0">
                    <h3 className="text-[22px] font-semibold leading-[1.18] tracking-[-0.02em] text-white drop-shadow-[0_1px_2px_rgba(16,34,60,0.4)] lg:text-[23px]">
                      {group.title}
                    </h3>
                    <p className="mt-1 text-[12px] font-medium text-white/90 drop-shadow-[0_1px_2px_rgba(16,34,60,0.4)]">
                      {group.subtitle}
                    </p>
                  </div>
                  <span
                    aria-hidden="true"
                    className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[var(--tour-accent)] shadow-sm transition-transform duration-200 motion-safe:group-hover:translate-x-0.5 md:size-[43px]"
                  >
                    <ArrowRight size={18} />
                  </span>
                </div>
              </Link>

              <div className="mt-5 flex flex-col gap-3.5 md:mt-6 md:gap-4">
                {group.tours.map((tour) => {
                  const isSaved = savedIds.includes(tour.id);
                  return (
                    <article
                      key={tour.id}
                      className="flex items-stretch gap-2.5 rounded-[10px] border border-slate-200/80 bg-white p-2 shadow-[0_3px_17px_rgba(21,22,28,0.04)] transition-shadow hover:shadow-[0_5px_20px_rgba(21,22,28,0.09)] sm:gap-3"
                    >
                      <Link
                        href={tour.href}
                        className="group flex min-w-0 flex-1 items-stretch gap-3"
                      >
                        <div className="relative aspect-[4/3] w-[104px] shrink-0 self-start overflow-hidden rounded-[7px] bg-slate-100 sm:w-[124px]">
                          <Image
                            src={tour.image}
                            alt={tour.title}
                            fill
                            unoptimized
                            sizes="128px"
                            className="object-cover transition-transform duration-300 motion-safe:group-hover:scale-[1.03]"
                          />
                        </div>

                        <div className="flex min-w-0 flex-1 flex-col gap-1 py-0.5">
                          <h4 className="line-clamp-2 text-[14px] font-medium leading-[1.35] text-ink transition-colors group-hover:text-[var(--tour-accent)]">
                            {tour.title}
                          </h4>

                          <div className="flex items-center justify-between gap-2 text-[12px] text-[#5B616E]">
                            <span className="inline-flex min-w-0 items-center gap-1">
                              <MapPin
                                size={12}
                                aria-hidden="true"
                                className="shrink-0 text-[#868C9B]"
                              />
                              <span className="truncate">{tour.location}</span>
                            </span>
                            <span className="inline-flex shrink-0 items-center gap-1">
                              <Clock
                                size={12}
                                aria-hidden="true"
                                className="shrink-0 text-[#868C9B]"
                              />
                              <span>{tour.duration}</span>
                            </span>
                          </div>

                          <p className="mt-auto pt-1 text-[12px] text-[#5B616E]">
                            <span>From </span>
                            <span className="whitespace-nowrap text-[15px] font-semibold tabular-nums text-[var(--tour-accent)]">
                              {tour.priceThb} THB
                            </span>
                          </p>
                        </div>
                      </Link>

                      <div className="flex shrink-0 flex-col items-center justify-between py-0.5">
                        <button
                          type="button"
                          onClick={() => toggleSavedTour(tour.id)}
                          aria-label={`Save ${tour.title}`}
                          aria-pressed={isSaved}
                          className={`flex size-7 cursor-pointer items-center justify-center rounded-full transition-colors ${
                            isSaved
                              ? "text-[var(--tour-accent)]"
                              : "text-[#7C8292] hover:bg-slate-100 hover:text-[var(--tour-accent)]"
                          }`}
                        >
                          <Heart
                            size={15}
                            aria-hidden="true"
                            className={isSaved ? "fill-current" : ""}
                          />
                        </button>

                        <Link
                          href={tour.href}
                          aria-label={`View ${tour.title}`}
                          className="group flex size-7 items-center justify-center rounded-full text-[#7C8292] transition-colors hover:bg-slate-100 hover:text-[var(--tour-accent)]"
                        >
                          <ArrowUpRight
                            size={15}
                            aria-hidden="true"
                            className="transition-transform duration-200 motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:translate-x-0.5"
                          />
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
