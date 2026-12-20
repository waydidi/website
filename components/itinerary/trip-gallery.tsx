"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Images, X } from "lucide-react";
import { Dialog } from "radix-ui";
import type { TripPhoto } from "@/lib/trip-photos";

export type GalleryWords = { galleryLabel: string; galleryButton: string; photoOf: string; prevPhoto: string; nextPhoto: string; closeLabel: string };
const fill = (t: string, v: Record<string, string | number>) => t.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));
const SLIDE_MS = 5000; // matches the 5 s zoom and loading-bar animations in app/globals.css

/**
 * The trip's photos at the top of the page, like a story: each one zooms in for 5 seconds while its loading bar fills,
 * then the next fades in and starts zooming (the one leaving keeps its zoom as it fades, so the motion never stops). Tapping the left or right half, swiping or the arrows change photo; "Gallery" opens them full screen. With
 * reduced motion the photos neither zoom nor change by themselves.
 */
export function TripGallery({ photos, words }: { photos: TripPhoto[]; words: GalleryWords }) {
  // index: the photo shown; prev: the one fading out; cycle: counts changes, so each new turn restarts its zoom and bar.
  const [shown, setShown] = useState({ index: 0, prev: -1, cycle: 0 });
  const { index, prev, cycle } = shown;
  const [still, setStill] = useState(false);
  const [viewing, setViewing] = useState(false);
  const touch = useRef<number | null>(null);
  const count = photos.length;
  const go = (i: number) => setShown((s) => ({ index: ((i % count) + count) % count, prev: s.index, cycle: s.cycle + 1 }));
  useEffect(() => { setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches); }, []); // eslint-disable-line react-hooks/set-state-in-effect
  useEffect(() => {
    if (still || viewing || count < 2) return; // paused while the full-screen gallery is open
    const timer = setTimeout(() => setShown((s) => ({ index: (s.index + 1) % count, prev: s.index, cycle: s.cycle + 1 })), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [index, still, viewing, count]);
  if (!count) return null;
  return <section aria-roledescription="carousel" aria-label={words.galleryLabel} className="relative aspect-[4/3] w-full overflow-hidden bg-slate-900 sm:aspect-[2/1] lg:aspect-auto lg:h-[400px] xl:h-[420px]"
    onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
    onTouchEnd={(e) => { const start = touch.current; touch.current = null; if (start == null) return; const dx = e.changedTouches[0].clientX - start; if (Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1)); }}>
    {photos.map((p, i) => <figure key={p.src} aria-roledescription="slide" aria-label={fill(words.photoOf, { n: i + 1, total: count })} aria-hidden={i !== index}
      className={`absolute inset-0 transition-opacity duration-700 ${i === index ? "opacity-100" : "opacity-0"}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={p.src} alt={p.stop} loading={i === 0 ? "eager" : "lazy"}
        className={`h-full w-full object-cover ${(i === index || i === prev) && !still && count > 1 ? "animate-[trip-photo-zoom_5s_linear_forwards]" : ""}`}
        key={i === index ? `${p.src}-${cycle}` : i === prev ? `${p.src}-${cycle - 1}` : p.src} />
    </figure>)}
    <span aria-hidden className="pointer-events-none hidden lg:block lg:absolute lg:inset-x-0 lg:bottom-0 lg:h-32 lg:bg-gradient-to-t lg:from-black/55 lg:via-black/15 lg:to-transparent" />
    {/* Tap the left half for the previous photo, the right half for the next (the arrows below serve keyboards). */}
    {count > 1 && <>
      <button type="button" tabIndex={-1} aria-hidden onClick={() => go(index - 1)} className="absolute inset-y-0 left-0 w-1/2 cursor-w-resize" />
      <button type="button" tabIndex={-1} aria-hidden onClick={() => go(index + 1)} className="absolute inset-y-0 right-0 w-1/2 cursor-e-resize" />
    </>}
    <div className="pointer-events-none absolute inset-0 mx-auto max-w-[1200px]">
      <button type="button" onClick={() => setViewing(true)} className="pointer-events-auto absolute bottom-14 right-3 inline-flex min-h-tap items-center gap-2 rounded-xl bg-black/60 px-4 text-[16px] font-semibold text-white backdrop-blur-sm transition-colors hover:bg-black/75 lg:bottom-11 lg:right-6">
        <Images size={19} aria-hidden />
        {words.galleryButton}
        {count > 1 && <span aria-hidden className="hidden text-[13px] font-medium tabular-nums text-white/80 lg:inline">· {index + 1}/{count}</span>}
      </button>
      {count > 1 && <>
        <button type="button" onClick={() => go(index - 1)} aria-label={words.prevPhoto} className="pointer-events-auto absolute left-3 top-1/2 hidden size-tap -translate-y-1/2 place-items-center rounded-full bg-white/90 text-plum shadow transition-colors hover:bg-white sm:grid lg:left-6"><ChevronLeft size={22} /></button>
        <button type="button" onClick={() => go(index + 1)} aria-label={words.nextPhoto} className="pointer-events-auto absolute right-3 top-1/2 hidden size-tap -translate-y-1/2 place-items-center rounded-full bg-white/90 text-plum shadow transition-colors hover:bg-white sm:grid lg:right-6"><ChevronRight size={22} /></button>
      </>}
    </div>
    <PhotoViewer photos={photos} start={index} open={viewing} onOpenChange={setViewing} words={words} />
    {count > 1 && <>
      <div aria-hidden className="pointer-events-none absolute inset-x-3 bottom-8 flex gap-1.5 lg:inset-x-0 lg:bottom-5 lg:mx-auto lg:max-w-[1200px] lg:px-6">
        {photos.map((p, i) => <span key={p.src} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/40">
          <span key={i === index ? cycle : "bar"} className={`block h-full rounded-full bg-white ${i < index || (still && i === index) ? "w-full" : i === index ? "w-0 animate-[trip-photo-progress_5s_linear_forwards]" : "w-0"}`} />
        </span>)}
      </div>
      <p className="sr-only" aria-live="polite">{fill(words.photoOf, { n: index + 1, total: count })}</p>
    </>}
  </section>;
}

/** Photos whole, full screen on black, swiped left and right (arrows and arrow keys on a computer): the whole trip from
 * "Gallery", or one place's own photos from its picture in the timeline. */
export function PhotoViewer({ photos, start, open, onOpenChange, words, title }: { photos: TripPhoto[]; start: number; open: boolean; onOpenChange: (open: boolean) => void; words: GalleryWords; title?: string }) {
  const strip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(start);
  const show = (i: number, smooth = true) => { const el = strip.current; if (el) el.scrollTo({ left: Math.max(0, Math.min(photos.length - 1, i)) * el.clientWidth, behavior: smooth ? "smooth" : "instant" }); };
  const onScroll = () => { const el = strip.current; if (el && el.clientWidth) setAt(Math.round(el.scrollLeft / el.clientWidth)); };
  return <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <Dialog.Portal>
      <Dialog.Content aria-describedby={undefined} className="font-home fixed inset-0 z-[60] flex flex-col bg-black text-white outline-none"
        onOpenAutoFocus={() => { setAt(start); requestAnimationFrame(() => show(start, false)); }}
        onKeyDown={(e) => { if (e.key === "ArrowRight") show(at + 1); if (e.key === "ArrowLeft") show(at - 1); }}>
        <Dialog.Title className="sr-only">{title ?? words.galleryLabel}</Dialog.Title>
        <div className="flex items-center justify-between px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <p aria-live="polite" className="text-[15px] font-semibold tabular-nums text-white/85">{at + 1} / {photos.length}</p>
          <Dialog.Close aria-label={words.closeLabel} className="grid size-tap place-items-center rounded-full text-white hover:bg-white/10"><X size={26} /></Dialog.Close>
        </div>
        <div ref={strip} onScroll={onScroll} className="flex flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {photos.map((p, i) => <figure key={p.src} aria-roledescription="slide" aria-label={fill(words.photoOf, { n: i + 1, total: photos.length })} className="flex h-full w-full shrink-0 snap-center items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.src} alt={p.stop} loading={Math.abs(i - start) <= 1 ? "eager" : "lazy"} className="max-h-full max-w-full object-contain" />
          </figure>)}
        </div>
        {photos.length > 1 && <>
          <button type="button" onClick={() => show(at - 1)} disabled={at === 0} aria-label={words.prevPhoto} className="absolute left-3 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-0 sm:grid"><ChevronLeft size={26} /></button>
          <button type="button" onClick={() => show(at + 1)} disabled={at === photos.length - 1} aria-label={words.nextPhoto} className="absolute right-3 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-0 sm:grid"><ChevronRight size={26} /></button>
        </>}
        <div className="h-[max(1rem,env(safe-area-inset-bottom))]" />
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
