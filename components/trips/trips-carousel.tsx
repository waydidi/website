"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

type TripsCarouselProps = {
  label: string;
  children: ReactNode;
  trackClassName?: string;
  controlsTopClassName?: string;
  itemCount: number;
};

/**
 * Horizontal snap-scroll carousel with floating circular Prev/Next controls
 * that auto-hide at track bounds and never introduce horizontal page overflow.
 */
export function TripsCarousel({
  label,
  children,
  trackClassName = "flex gap-4 sm:gap-6 overflow-x-auto scrollbar-none snap-x snap-mandatory scroll-smooth",
  controlsTopClassName = "top-1/2 -translate-y-1/2",
  itemCount,
}: TripsCarouselProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const syncBounds = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    setCanPrev(el.scrollLeft > 4);
    setCanNext(maxScroll - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const frame = window.requestAnimationFrame(syncBounds);

    const onScroll = () => syncBounds();
    el.addEventListener("scroll", onScroll, { passive: true });

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(syncBounds);
      observer.observe(el);
    }
    window.addEventListener("resize", syncBounds, { passive: true });

    return () => {
      window.cancelAnimationFrame(frame);
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", syncBounds);
      observer?.disconnect();
    };
  }, [syncBounds, itemCount]);

  const scrollByPage = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(240, Math.round(el.clientWidth * 0.82));
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({
      left: direction * step,
      behavior: prefersReduced ? "auto" : "smooth",
    });
  };

  return (
    <div className="relative" role="region" aria-roledescription="carousel" aria-label={label}>
      <div ref={trackRef} className={trackClassName}>
        {children}
      </div>

      {canPrev && (
        <button
          type="button"
          onClick={() => scrollByPage(-1)}
          aria-label={`Previous ${label}`}
          className={`absolute left-1.5 z-10 grid size-11 cursor-pointer place-items-center rounded-full border border-black/[0.08] bg-white text-plum shadow-[0_0_32px_rgba(0,0,0,0.06),0_4px_8px_rgba(0,0,0,0.16)] transition hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep sm:left-0 sm:-translate-x-1/3 sm:size-12 ${controlsTopClassName}`}
        >
          <ChevronLeft size={20} strokeWidth={2.2} aria-hidden="true" />
        </button>
      )}

      {canNext && (
        <button
          type="button"
          onClick={() => scrollByPage(1)}
          aria-label={`Next ${label}`}
          className={`absolute right-1.5 z-10 grid size-11 cursor-pointer place-items-center rounded-full border border-black/[0.08] bg-white text-plum shadow-[0_0_32px_rgba(0,0,0,0.06),0_4px_8px_rgba(0,0,0,0.16)] transition hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep sm:right-0 sm:translate-x-1/3 sm:size-12 ${controlsTopClassName}`}
        >
          <ChevronRight size={20} strokeWidth={2.2} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
