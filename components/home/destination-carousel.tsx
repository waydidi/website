"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

export function DestinationCarousel({
  ariaLabel,
  children,
}: {
  ariaLabel: string;
  children: ReactNode;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);

  const syncScrollState = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScroll - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    syncScrollState();
    el.addEventListener("scroll", syncScrollState, { passive: true });
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncScrollState) : null;
    observer?.observe(el);
    window.addEventListener("resize", syncScrollState);
    return () => {
      el.removeEventListener("scroll", syncScrollState);
      observer?.disconnect();
      window.removeEventListener("resize", syncScrollState);
    };
  }, [syncScrollState]);

  const scrollTrack = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const step = Math.max(360, Math.round(el.clientWidth * 0.72));
    el.scrollBy({ left: direction * step, behavior: reduced ? "auto" : "smooth" });
  };

  return (
    <div className="relative mt-4 sm:mt-5">
      <div
        ref={trackRef}
        role="region"
        aria-label={ariaLabel}
        tabIndex={0}
        data-destination-track="true"
        className="home-destination-track -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain scroll-pl-4 px-4 pb-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand sm:-mx-5 sm:gap-3.5 sm:scroll-pl-5 sm:px-5 lg:mx-0 lg:gap-4 lg:scroll-pl-0 lg:px-0"
        style={{ scrollbarWidth: "none" }}
      >
        {children}
      </div>

      <button
        type="button"
        aria-label="Scroll destinations left"
        data-destination-scroll="prev"
        onClick={() => scrollTrack(-1)}
        disabled={!canScrollLeft}
        className={`absolute left-2 top-1/2 z-10 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full border border-black/10 bg-white/95 text-ink shadow-[0_4px_14px_rgba(21,22,28,0.14)] backdrop-blur-xs transition duration-200 hover:bg-white hover:shadow-[0_6px_18px_rgba(21,22,28,0.18)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand lg:inline-flex xl:-left-5 ${
          canScrollLeft ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <ChevronLeft aria-hidden="true" className="size-5" />
      </button>

      <button
        type="button"
        aria-label="Scroll destinations right"
        data-destination-scroll="next"
        onClick={() => scrollTrack(1)}
        disabled={!canScrollRight}
        className={`absolute right-2 top-1/2 z-10 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full border border-black/10 bg-white/95 text-ink shadow-[0_4px_14px_rgba(21,22,28,0.14)] backdrop-blur-xs transition duration-200 hover:bg-white hover:shadow-[0_6px_18px_rgba(21,22,28,0.18)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand lg:inline-flex xl:-right-5 ${
          canScrollRight ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <ChevronRight aria-hidden="true" className="size-5" />
      </button>
    </div>
  );
}
