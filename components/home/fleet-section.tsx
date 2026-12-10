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
      width="20"
      height="20"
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
      width="20"
      height="20"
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

// Homepage vehicle class showcase: interactive category pills synced with a snap-scroll card carousel.
export function FleetSection() {
  const [activeId, setActiveId] = useState<ClientVehicleId>(FLEET[0].id);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(true);

  const trackRef = useRef<HTMLUListElement | null>(null);
  const pillsRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Partial<Record<ClientVehicleId, HTMLLIElement | null>>>({});
  const pillRefs = useRef<Partial<Record<ClientVehicleId, HTMLButtonElement | null>>>({});
  const lockSyncUntilRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  const centerPillInBar = useCallback((id: ClientVehicleId) => {
    const bar = pillsRef.current;
    const pill = pillRefs.current[id];
    if (!bar || !pill) return;
    if (bar.scrollWidth <= bar.clientWidth + 1) return;
    const targetLeft = pill.offsetLeft - (bar.clientWidth - pill.offsetWidth) / 2;
    const clamped = Math.max(0, Math.min(targetLeft, bar.scrollWidth - bar.clientWidth));
    bar.scrollTo({ left: clamped, behavior: scrollBehavior() });
  }, []);

  const updateScrollBounds = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    setCanScrollPrev(track.scrollLeft > 4);
    setCanScrollNext(track.scrollLeft < maxScroll - 4);
  }, []);

  const scrollToVehicle = useCallback(
    (id: ClientVehicleId) => {
      setActiveId(id);
      centerPillInBar(id);

      const track = trackRef.current;
      const card = cardRefs.current[id];
      if (!track || !card) return;

      const styles = window.getComputedStyle(track);
      const padLeft = Number.parseFloat(styles.paddingLeft) || 0;
      const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
      const targetLeft = Math.max(0, Math.min(card.offsetLeft - padLeft, maxScroll));

      lockSyncUntilRef.current = Date.now() + 500;
      track.scrollTo({ left: targetLeft, behavior: scrollBehavior() });
    },
    [centerPillInBar],
  );

  const stepCarousel = useCallback(
    (delta: -1 | 1) => {
      const track = trackRef.current;
      if (!track) return;
      const padLeft = Number.parseFloat(window.getComputedStyle(track).paddingLeft) || 0;
      const current = track.scrollLeft;
      if (delta === 1) {
        const next = FLEET.find((car) => {
          const card = cardRefs.current[car.id];
          return card ? card.offsetLeft - padLeft > current + 8 : false;
        });
        scrollToVehicle((next ?? FLEET[FLEET.length - 1]).id);
        return;
      }
      for (let i = FLEET.length - 1; i >= 0; i--) {
        const card = cardRefs.current[FLEET[i].id];
        if (card && card.offsetLeft - padLeft < current - 8) {
          scrollToVehicle(FLEET[i].id);
          return;
        }
      }
      scrollToVehicle(FLEET[0].id);
    },
    [scrollToVehicle],
  );

  const handleTrackScroll = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      updateScrollBounds();

      if (Date.now() < lockSyncUntilRef.current) return;
      const track = trackRef.current;
      if (!track) return;

      const styles = window.getComputedStyle(track);
      const padLeft = Number.parseFloat(styles.paddingLeft) || 0;
      const isCompact = track.clientWidth < 768;
      const anchor = isCompact
        ? track.scrollLeft + track.clientWidth / 2
        : track.scrollLeft + padLeft + 8;

      let closestId: ClientVehicleId = FLEET[0].id;
      let closestDist = Number.POSITIVE_INFINITY;

      for (const car of FLEET) {
        const card = cardRefs.current[car.id];
        if (!card) continue;
        const cardPoint = isCompact ? card.offsetLeft + card.offsetWidth / 2 : card.offsetLeft;
        const dist = Math.abs(cardPoint - anchor);
        if (dist < closestDist) {
          closestDist = dist;
          closestId = car.id;
        }
      }

      setActiveId((prev) => {
        if (prev !== closestId) {
          centerPillInBar(closestId);
          return closestId;
        }
        return prev;
      });
    });
  }, [centerPillInBar, updateScrollBounds]);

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
      className="font-home overflow-x-clip bg-white py-12 sm:py-16"
    >
      <div className="mx-auto max-w-[1160px]">
        <div className="mx-auto max-w-[640px] px-5 text-center">
          <h2
            id="fleet-heading"
            className="text-[30px] font-bold leading-[1.12] tracking-[-.03em] text-plum sm:text-[38px]"
          >
            Maximum comfort and safety for your trip
          </h2>
          <div
            aria-hidden="true"
            className="mx-auto mt-4 h-[3px] w-12 rounded-full bg-brand"
          />
          <p className="mt-4 text-[16px] leading-relaxed text-grey-text sm:text-[17px]">
            Licensed vehicles, professional drivers
          </p>
        </div>

        <div
          ref={pillsRef}
          role="group"
          aria-label="Vehicle classes"
          className="scrollbar-none mt-7 flex items-center gap-1.5 overflow-x-auto px-5 pb-1 sm:mt-8 md:justify-center md:gap-2"
        >
          {FLEET.map((car) => {
            const isActive = activeId === car.id;
            return (
              <button
                key={car.id}
                ref={(el) => {
                  pillRefs.current[car.id] = el;
                }}
                type="button"
                aria-pressed={isActive}
                onClick={() => scrollToVehicle(car.id)}
                className={`shrink-0 cursor-pointer whitespace-nowrap rounded-[10px] px-4 py-2 text-[15px] font-semibold leading-none transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-deep ${
                  isActive
                    ? "bg-plum text-white shadow-[0_2px_8px_rgba(33,23,38,0.16)]"
                    : "bg-transparent text-grey-text hover:bg-[#F5F5F7] hover:text-plum"
                }`}
              >
                {car.name}
              </button>
            );
          })}
        </div>

        <div className="relative mt-6 sm:mt-7 md:px-5">
          <button
            type="button"
            aria-label="Previous vehicle class"
            disabled={!canScrollPrev}
            onClick={() => stepCarousel(-1)}
            className="hidden md:flex absolute left-1.5 top-[calc(50%-10px)] z-20 h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-[#E6E6EC] bg-white/95 text-plum shadow-[0_4px_14px_rgba(33,23,38,0.08)] backdrop-blur-xs transition hover:border-plum/25 hover:bg-white disabled:pointer-events-none disabled:opacity-0"
          >
            <ChevronIcon direction="left" />
          </button>

          <ul
            ref={trackRef}
            tabIndex={0}
            aria-label="Waydidi vehicle classes"
            onScroll={handleTrackScroll}
            className="scrollbar-none flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-pl-5 px-5 pb-5 pt-1 md:scroll-pl-0 md:px-0 lg:gap-5"
          >
            {FLEET.map((car) => {
              const v = CLIENT_VEHICLE_CAPACITY[car.id];
              const isActive = activeId === car.id;
              return (
                <li
                  key={car.id}
                  ref={(el) => {
                    cardRefs.current[car.id] = el;
                  }}
                  data-vehicle-id={car.id}
                  data-active={isActive ? "true" : "false"}
                  className={`flex w-[82vw] max-w-[332px] shrink-0 snap-start flex-col rounded-[20px] border bg-[#F7F8FA] px-6 pb-6 pt-5 transition-[border-color,box-shadow] duration-200 sm:w-[328px] lg:w-[calc((100%-2.5rem)/3)] lg:max-w-none ${
                    isActive
                      ? "border-[#DFDFE6] shadow-[0_6px_22px_rgba(33,23,38,0.06)]"
                      : "border-[#EFEFF2] hover:border-[#E2E2E8]"
                  }`}
                >
                  <div className="relative flex h-[176px] items-center justify-center sm:h-[188px]">
                    <Image
                      src={`/vehicle-${car.id.replace(/_/g, "-")}.webp`}
                      alt={car.name}
                      width={360}
                      height={190}
                      unoptimized
                      className="relative z-10 max-h-[144px] w-auto max-w-[92%] select-none object-contain sm:max-h-[154px]"
                    />
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-3">
                    <h3 className="text-[20px] font-bold leading-tight tracking-[-.015em] text-plum sm:text-[21px]">
                      {car.name}
                    </h3>
                    <div className="flex shrink-0 items-center gap-4 text-[15px] font-medium tabular-nums text-plum">
                      <span className="inline-flex items-center gap-1.5">
                        <PersonIcon />
                        <span className="sr-only">Passengers:</span>
                        <span>{v.passengers}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <SuitcaseIcon />
                        <span className="sr-only">Bags:</span>
                        <span>{v.bags}</span>
                      </span>
                    </div>
                  </div>

                  <div
                    aria-hidden="true"
                    className="my-4 border-t border-[#E8E8EC]"
                  />

                  <p className="min-h-[42px] text-[14.5px] leading-[1.45] text-[#666775]">
                    {car.models}
                  </p>
                </li>
              );
            })}
          </ul>

          <button
            type="button"
            aria-label="Next vehicle class"
            disabled={!canScrollNext}
            onClick={() => stepCarousel(1)}
            className="hidden md:flex absolute right-1.5 top-[calc(50%-10px)] z-20 h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-[#E6E6EC] bg-white/95 text-plum shadow-[0_4px_14px_rgba(33,23,38,0.08)] backdrop-blur-xs transition hover:border-plum/25 hover:bg-white disabled:pointer-events-none disabled:opacity-0"
          >
            <ChevronIcon direction="right" />
          </button>
        </div>
      </div>
    </section>
  );
}