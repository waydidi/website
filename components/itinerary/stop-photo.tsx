"use client";

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PhotoViewer, type GalleryWords } from "@/components/itinerary/trip-gallery";

const fill = (t: string, v: Record<string, string | number>) =>
  t.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));

/**
 * A place's photos in the timeline: single full-width photo or a horizontally scrollable strip
 * with snap cards. Tapping any photo opens only this place's photos full screen starting at that photo.
 */
export function StopPhoto({
  photos,
  name,
  words,
  className = "aspect-[16/10] w-full object-cover",
}: {
  photos: string[];
  name: string;
  words: GalleryWords;
  className?: string;
}) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const track = useRef<HTMLDivElement>(null);

  const scrollByCard = (dir: -1 | 1) => {
    const el = track.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.round(el.clientWidth * 0.72), behavior: "smooth" });
  };

  return (
    <>
      {photos.length === 1 ? (
        <button
          type="button"
          onClick={() => setOpenIndex(0)}
          className="block w-full cursor-zoom-in overflow-hidden rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photos[0]} alt={name} className={className} loading="lazy" />
        </button>
      ) : (
        <div className="group relative min-w-0">
          <div
            ref={track}
            data-testid="stop-photo-strip"
            className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto scrollbar-none"
          >
            {photos.map((src, i) => (
              <button
                key={src}
                type="button"
                onClick={() => setOpenIndex(i)}
                aria-label={`${name}, ${fill(words.photoOf, { n: i + 1, total: photos.length })}`}
                className="w-[84%] shrink-0 snap-start cursor-zoom-in overflow-hidden rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand sm:w-[70%]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={name} className={className} loading="lazy" />
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => scrollByCard(-1)}
            aria-label={words.prevPhoto}
            className="absolute left-2 top-1/2 hidden size-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-plum opacity-0 shadow transition-opacity hover:bg-white focus-visible:opacity-100 group-hover:opacity-100 sm:grid"
          >
            <ChevronLeft size={20} aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => scrollByCard(1)}
            aria-label={words.nextPhoto}
            className="absolute right-2 top-1/2 hidden size-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-plum opacity-0 shadow transition-opacity hover:bg-white focus-visible:opacity-100 group-hover:opacity-100 sm:grid"
          >
            <ChevronRight size={20} aria-hidden />
          </button>
        </div>
      )}
      <PhotoViewer
        photos={photos.map((src) => ({ src, stop: name }))}
        start={openIndex ?? 0}
        open={openIndex !== null}
        onOpenChange={(next) => {
          if (!next) setOpenIndex(null);
        }}
        words={words}
        title={name}
      />
    </>
  );
}
