"use client";
/* eslint-disable @next/next/no-img-element -- local pre-optimized .webp gallery assets (Cloudflare Worker has no Next Image optimizer binding) */

import { Check, ChevronLeft, ChevronRight, Images, Share, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import type { TransferRouteGalleryPhoto } from "@/lib/transfer-routes";

export function TransferPhotoGallery({
  title,
  photos,
  distanceKm,
  durationText,
  minPriceThb,
}: {
  title: string;
  photos: TransferRouteGalleryPhoto[];
  distanceKm: number;
  durationText: string;
  minPriceThb: number | null;
}) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [mobileSlide, setMobileSlide] = useState(0);
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);
  const railRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") {
        setLightboxIndex((i) => (i === null ? null : (i + 1) % photos.length));
      } else if (event.key === "ArrowLeft") {
        setLightboxIndex((i) => (i === null ? null : (i - 1 + photos.length) % photos.length));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxIndex, photos.length]);

  const handleShare = async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    if (!url) return;
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title, url });
        return;
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard unavailable in restricted contexts.
    }
  };

  const handleCarouselScroll = () => {
    const rail = railRef.current;
    if (!rail || rail.clientWidth <= 0) return;
    const idx = Math.round(rail.scrollLeft / rail.clientWidth);
    setMobileSlide(Math.max(0, Math.min(photos.length - 1, idx)));
  };

  const primary = photos[0];
  const secondary = photos[1] ?? primary;
  const topRight = photos[2] ?? primary;
  const bottomRight = photos[3] ?? secondary;
  const activePhoto = lightboxIndex !== null ? photos[lightboxIndex] : null;

  return (
    <div className="flex flex-col">
      {/* Single semantic H1: below photo on mobile, above Bento gallery on desktop */}
      <div className="order-2 flex items-start justify-between gap-4 lg:order-1 lg:mt-6">
        <div className="min-w-0">
          <h1 className="font-home text-[22px] font-medium leading-[25.3px] tracking-[-0.25px] text-[#171D21] lg:text-[28px] lg:leading-[30.8px]">
            {title}
          </h1>
          <p className="mt-1.5 text-[14px] leading-[18.6px] tabular-nums text-[#171D21] lg:hidden">
            {distanceKm} km · {durationText} · One way
            {minPriceThb !== null ? ` · From ฿${minPriceThb.toLocaleString("en-US")} per vehicle` : ""}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleShare()}
          className="hidden h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full bg-[#F2F4F8] px-5 text-[18px] font-medium tracking-[-0.1px] text-[#171D21] transition hover:bg-[#E7EBF2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 lg:inline-flex"
        >
          {copied ? (
            <>
              <Check size={17} className="text-success" aria-hidden="true" />
              <span>Link copied</span>
            </>
          ) : (
            <>
              <Share size={17} aria-hidden="true" />
              <span>Share</span>
            </>
          )}
        </button>
      </div>

      {/* Photo Gallery: full-bleed swipe carousel on mobile, 4-photo Bento grid on desktop */}
      <div className="order-1 lg:order-2">
        {/* Mobile swipeable carousel */}
        <div className="relative -mx-4 mb-3 overflow-hidden sm:mx-0 sm:mt-4 sm:mb-6 sm:rounded-[8px] lg:hidden">
          <div
            ref={railRef}
            onScroll={handleCarouselScroll}
            className="scrollbar-none flex h-[210px] w-full snap-x snap-mandatory overflow-x-auto bg-[#F2F4F8] sm:h-[300px]"
          >
            {photos.map((photo, index) => (
              <button
                key={photo.src}
                type="button"
                onClick={() => setLightboxIndex(index)}
                aria-label={`View photo ${index + 1} of ${photos.length}: ${photo.alt}`}
                className="relative h-full w-full shrink-0 snap-center overflow-hidden border-0 p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
              >
                <img
                  src={photo.src}
                  alt={photo.alt}
                  loading={index === 0 ? "eager" : "lazy"}
                  className="h-full w-full object-cover"
                />
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void handleShare()}
            aria-label={copied ? "Link copied" : "Share this route"}
            className="absolute right-3 top-3 z-10 grid size-8 cursor-pointer place-items-center rounded-full bg-[#F2F4F8] text-[#171D21] transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
          >
            {copied ? <Check size={16} className="text-success" aria-hidden="true" /> : <Share size={16} aria-hidden="true" />}
          </button>

          {copied && (
            <span
              role="status"
              aria-live="polite"
              className="absolute right-13 top-3 z-10 rounded-full bg-[#171D21]/85 px-3 py-1.5 text-[12px] font-medium text-white"
            >
              Link copied
            </span>
          )}

          <button
            type="button"
            onClick={() => setLightboxIndex(mobileSlide)}
            aria-label={`Show all ${photos.length} photos`}
            className="absolute bottom-4 right-4 z-10 inline-flex h-8 cursor-pointer items-center rounded-full bg-[#171D21]/75 px-2.5 text-[14px] font-normal tracking-[0.25px] tabular-nums text-white backdrop-blur-xs"
          >
            {mobileSlide + 1} / {photos.length}
          </button>
        </div>

        {/* Desktop 4-photo Bento grid (4-track: 1 col tall, 2 col hero, 1 col stacked pair) */}
        <div className="my-6 hidden h-[420px] grid-cols-4 grid-rows-2 gap-4 lg:grid">
          <button
            type="button"
            onClick={() => setLightboxIndex(1)}
            aria-label={`Open photo: ${secondary.alt}`}
            className="group relative col-span-1 row-span-2 h-full w-full cursor-pointer overflow-hidden rounded-[8px] border-0 bg-[#F2F4F8] p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
          >
            <img
              src={secondary.src}
              alt={secondary.alt}
              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02] motion-reduce:transition-none"
            />
          </button>

          <button
            type="button"
            onClick={() => setLightboxIndex(0)}
            aria-label={`Open photo: ${primary.alt}`}
            className="group relative col-span-2 row-span-2 h-full w-full cursor-pointer overflow-hidden rounded-[8px] border-0 bg-[#F2F4F8] p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
          >
            <img
              src={primary.src}
              alt={primary.alt}
              fetchPriority="high"
              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02] motion-reduce:transition-none"
            />
          </button>

          <button
            type="button"
            onClick={() => setLightboxIndex(2)}
            aria-label={`Open photo: ${topRight.alt}`}
            className="group relative col-span-1 row-span-1 h-full w-full cursor-pointer overflow-hidden rounded-[8px] border-0 bg-[#F2F4F8] p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
          >
            <img
              src={topRight.src}
              alt={topRight.alt}
              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02] motion-reduce:transition-none"
            />
          </button>

          <div className="relative col-span-1 row-span-1 h-full w-full overflow-hidden rounded-[8px] bg-[#F2F4F8]">
            <button
              type="button"
              onClick={() => setLightboxIndex(3)}
              aria-label={`Open photo: ${bottomRight.alt}`}
              className="group block h-full w-full cursor-pointer border-0 p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-deep"
            >
              <img
                src={bottomRight.src}
                alt={bottomRight.alt}
                className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02] motion-reduce:transition-none"
              />
            </button>
            <button
              type="button"
              onClick={() => setLightboxIndex(0)}
              className="absolute bottom-4 right-4 z-10 inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#171D21]/80 px-4 text-[14px] font-medium text-white backdrop-blur-xs transition hover:bg-[#171D21] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Images size={15} aria-hidden="true" />
              <span>Show all {photos.length} photos</span>
            </button>
          </div>
        </div>
      </div>

      {/* Accessible Lightbox Modal */}
      <DialogPrimitive.Root
        open={lightboxIndex !== null}
        onOpenChange={(open) => {
          if (!open) setLightboxIndex(null);
        }}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-[90] bg-black/85 backdrop-blur-xs" />
          <DialogPrimitive.Content className="font-home fixed inset-0 z-[91] flex flex-col items-center justify-center p-4 outline-none sm:p-8">
            <DialogPrimitive.Title className="sr-only">{title} photo gallery</DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">
              Photo {lightboxIndex !== null ? lightboxIndex + 1 : 1} of {photos.length}
            </DialogPrimitive.Description>

            <div className="flex w-full max-w-[960px] items-center justify-between pb-3 text-white">
              <span className="text-[14px] font-medium tabular-nums text-white/90">
                {lightboxIndex !== null ? lightboxIndex + 1 : 1} / {photos.length}
              </span>
              <DialogPrimitive.Close
                aria-label="Close photo gallery"
                className="grid size-10 cursor-pointer place-items-center rounded-full bg-white/15 text-white transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <X size={20} aria-hidden="true" />
              </DialogPrimitive.Close>
            </div>

            {activePhoto && (
              <div className="relative flex w-full max-w-[960px] items-center justify-center">
                <button
                  type="button"
                  onClick={() =>
                    setLightboxIndex((i) => (i === null ? 0 : (i - 1 + photos.length) % photos.length))
                  }
                  aria-label="Previous photo"
                  className="absolute left-2 z-10 grid size-11 cursor-pointer place-items-center rounded-full bg-black/60 text-white transition hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:left-4"
                >
                  <ChevronLeft size={22} aria-hidden="true" />
                </button>

                <img
                  src={activePhoto.src}
                  alt={activePhoto.alt}
                  className="max-h-[74dvh] w-full rounded-[12px] object-contain"
                />

                <button
                  type="button"
                  onClick={() => setLightboxIndex((i) => (i === null ? 0 : (i + 1) % photos.length))}
                  aria-label="Next photo"
                  className="absolute right-2 z-10 grid size-11 cursor-pointer place-items-center rounded-full bg-black/60 text-white transition hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:right-4"
                >
                  <ChevronRight size={22} aria-hidden="true" />
                </button>
              </div>
            )}

            {activePhoto && (
              <p className="mt-3 max-w-[720px] text-center text-[15px] font-medium text-white/95">
                {activePhoto.alt}
              </p>
            )}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </div>
  );
}
