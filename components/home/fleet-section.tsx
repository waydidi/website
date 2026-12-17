"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { CLIENT_VEHICLE_CAPACITY, type ClientVehicleId } from "@/lib/vehicle-catalog";

const FLEET: readonly { id: ClientVehicleId; name: string; models: string }[] = [
  { id: "economy_sedan", name: "Economy", models: "Toyota Corolla Altis or similar" },
  { id: "comfort_sedan", name: "Comfort", models: "Toyota Camry or similar" },
  { id: "comfort_bmw", name: "Comfort BMW", models: "BMW 3 Series or similar" },
  { id: "comfort_suv", name: "SUV", models: "Toyota Fortuner or similar" },
  { id: "premium_minivan", name: "Minivan", models: "Toyota Commuter or similar" },
  { id: "luxury_minivan", name: "Premium Minivan", models: "Toyota Alphard or similar" },
];

function PersonIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="17"
      height="17"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-[#A8ABB8]"
    >
      <circle cx="12" cy="8" r="3.75" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M5 19.5c0-3.25 3.134-5.5 7-5.5s7 2.25 7 5.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SuitcaseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="17"
      height="17"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-[#A8ABB8]"
    >
      <rect x="6" y="6.25" width="12" height="13.5" rx="2.75" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M9.5 6.25V4.5A1.5 1.5 0 0 1 11 3h2a1.5 1.5 0 0 1 1.5 1.5v1.75"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path d="M10.25 10.25v5.5M13.75 10.25v5.5" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
      <path d="M8.75 19.75v1.25M15.25 19.75v1.25" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

function ChevronIcon({ direction }: { direction: "left" | "right" }) {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" aria-hidden="true">
      <path
        d={direction === "left" ? "M12.25 4.75L7 10l5.25 5.25" : "M7.75 4.75L13 10l-5.25 5.25"}
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function scrollBehavior(): ScrollBehavior {
  if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return "auto";
  }
  return "smooth";
}

// Homepage vehicle showcase in 3:4 portrait cards scaled +10% (200/227/249px).
export function FleetSection() {
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(true);

  const trackRef = useRef<HTMLUListElement | null>(null);
  const cardRefs = useRef<Partial<Record<ClientVehicleId, HTMLLIElement | null>>>({});
  const rafRef = useRef<number | null>(null);

  const updateScrollBounds = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    setCanScrollPrev(track.scrollLeft > 4);
    setCanScrollNext(track.scrollLeft < maxScroll - 4);
  }, []);

  const stepCarousel = useCallback((delta: -1 | 1) => {
    const track = trackRef.current;
    if (!track) return;
    const padLeft = Number.parseFloat(window.getComputedStyle(track).paddingLeft) || 0;
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    const current = track.scrollLeft;

    let targetLeft = delta === 1 ? maxScroll : 0;
    if (delta === 1) {
      const next = FLEET.find((car) => {
        const card = cardRefs.current[car.id];
        return card ? card.offsetLeft - padLeft > current + 8 : false;
      });
      if (next) {
        const card = cardRefs.current[next.id];
        if (card) targetLeft = Math.min(card.offsetLeft - padLeft, maxScroll);
      }
    } else {
      for (let i = FLEET.length - 1; i >= 0; i--) {
        const card = cardRefs.current[FLEET[i].id];
        if (card && card.offsetLeft - padLeft < current - 8) {
          targetLeft = Math.max(0, card.offsetLeft - padLeft);
          break;
        }
      }
    }

    track.scrollTo({ left: targetLeft, behavior: scrollBehavior() });
  }, []);

  const handleTrackScroll = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      updateScrollBounds();
    });
  }, [updateScrollBounds]);

  useEffect(() => {
    updateScrollBounds();
    const onResize = () => updateScrollBounds();
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      window.removeEventListener("resize", onResize);
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, [updateScrollBounds]);

  return (
    <section
      aria-labelledby="fleet-heading"
      className="font-home overflow-x-clip bg-[#F7F8FA] py-10 sm:py-14"
    >
      <div className="mx-auto max-w-[1180px] px-5 lg:px-0">
        <h2
          id="fleet-heading"
          className="text-[26px] font-semibold leading-[1.15] tracking-[-.02em] text-[#15161C] sm:text-[30px]"
        >
          Our fleets
        </h2>
      </div>

      <div className="relative mx-auto mt-6 max-w-[1180px]">
        <button
          type="button"
          aria-label="Previous vehicle class"
          disabled={!canScrollPrev}
          onClick={() => stepCarousel(-1)}
          className="hidden lg:flex absolute left-3 top-[calc(50%-6px)] z-20 h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-[#E6E6EC] bg-white/95 text-plum shadow-[0_4px_14px_rgba(33,23,38,0.08)] backdrop-blur-xs transition hover:border-plum/25 hover:bg-white disabled:pointer-events-none disabled:opacity-0"
        >
          <ChevronIcon direction="left" />
        </button>

        <ul
          ref={trackRef}
          tabIndex={0}
          aria-label="Waydidi vehicle classes"
          onScroll={handleTrackScroll}
          className="scrollbar-none flex snap-x snap-mandatory gap-3.5 overflow-x-auto scroll-pl-5 px-5 pb-3 lg:scroll-pl-0 lg:gap-4 lg:px-0"
        >
          {FLEET.map((car) => {
            const v = CLIENT_VEHICLE_CAPACITY[car.id];
            return (
              <li
                key={car.id}
                ref={(el) => {
                  cardRefs.current[car.id] = el;
                }}
                data-vehicle-id={car.id}
                className="flex aspect-[3/4] w-[200px] shrink-0 snap-start flex-col overflow-hidden rounded-[16px] border border-[#E8E9EE] bg-white shadow-[0_1px_2px_rgba(21,22,28,0.04)] transition-[border-color,box-shadow] duration-200 hover:border-[#D9DBE4] hover:shadow-[0_6px_18px_rgba(21,22,28,0.07)] sm:w-[227px] lg:w-[249px]"
              >
                <div className="relative min-h-0 flex-1 w-full">
                  <div className="absolute inset-x-3 bottom-1.5 top-3.5 flex items-center justify-center sm:inset-x-3.5 sm:top-4 lg:inset-x-4 lg:top-4.5">
                    <Image
                      src={`/vehicle-${car.id.replace(/_/g, "-")}.webp`}
                      alt={car.name}
                      width={420}
                      height={220}
                      unoptimized
                      loading="eager"
                      className="relative z-10 h-full w-full select-none object-contain"
                    />
                  </div>
                </div>

                <div className="flex shrink-0 flex-col px-4 pb-4 pt-1 sm:px-4.5 sm:pb-4.5 lg:px-5 lg:pb-5">
                  <h3 className="truncate text-[16px] font-bold leading-[1.2] tracking-[-.015em] text-plum sm:text-[17px] lg:text-[18.5px]">
                    {car.name}
                  </h3>

                  <div className="mt-2 flex items-center gap-3.5 text-[13.5px] font-medium tabular-nums text-plum sm:text-[14px] lg:text-[15px]">
                    <span className="inline-flex items-center gap-1">
                      <PersonIcon />
                      <span className="sr-only">Passengers:</span>
                      <span>{v.passengers}</span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <SuitcaseIcon />
                      <span className="sr-only">Bags:</span>
                      <span>{v.bags}</span>
                    </span>
                  </div>

                  <div
                    aria-hidden="true"
                    className="my-2.5 border-t border-[#E8E8EC] sm:my-3"
                  />

                  <p className="min-h-[35px] text-[12.5px] leading-[1.35] text-[#666775] sm:min-h-[37px] sm:text-[13px] lg:min-h-[39px] lg:text-[14px]">
                    {car.models}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>

        <button
          type="button"
          aria-label="Next vehicle class"
          disabled={!canScrollNext}
          onClick={() => stepCarousel(1)}
          className="hidden lg:flex absolute right-3 top-[calc(50%-6px)] z-20 h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-[#E6E6EC] bg-white/95 text-plum shadow-[0_4px_14px_rgba(33,23,38,0.08)] backdrop-blur-xs transition hover:border-plum/25 hover:bg-white disabled:pointer-events-none disabled:opacity-0"
        >
          <ChevronIcon direction="right" />
        </button>
      </div>
    </section>
  );
}