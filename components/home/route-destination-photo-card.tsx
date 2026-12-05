"use client";
/* eslint-disable @next/next/no-img-element -- local optimized .webp assets rendered with non-squishing 100cqw split physics */

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

export const HOLD_DELAY_MS = 220;
export const SCROLL_SLOP_PX = 10;

export function exceededHoldScrollSlop(
  start: { x: number; y: number },
  current: { x: number; y: number },
  slopPx = SCROLL_SLOP_PX,
) {
  return Math.hypot(current.x - start.x, current.y - start.y) > slopPx;
}

export function RouteDestinationPhoto({
  originPhoto,
  destinationPhoto,
  destinationName,
  isSplit,
  aspectClass = "aspect-square",
}: {
  originPhoto: string;
  destinationPhoto: string;
  destinationName: string;
  isSplit: boolean;
  aspectClass?: string;
}) {
  return (
    <div
      data-split-state={isSplit ? "split" : "destination"}
      className={`@container relative flex ${aspectClass} w-full overflow-hidden rounded-[18px] bg-brand-tint select-none [-webkit-touch-callout:none]`}
    >
      <div
        style={{ width: isSplit ? "50%" : "0%" }}
        className="relative h-full shrink-0 overflow-hidden transition-[width] duration-300 ease-out motion-reduce:transition-none"
      >
        <img
          src={originPhoto}
          alt=""
          aria-hidden="true"
          draggable={false}
          loading="lazy"
          className="pointer-events-none absolute inset-y-0 left-0 h-full w-[100cqw] max-w-none object-cover"
        />
      </div>

      <span
        aria-hidden="true"
        style={{ left: isSplit ? "50%" : "0%" }}
        className={`pointer-events-none absolute inset-y-0 z-10 w-[3px] -translate-x-1/2 bg-white transition-[left,opacity] duration-300 ease-out motion-reduce:transition-none ${
          isSplit ? "opacity-100" : "opacity-0"
        }`}
      />

      <div
        style={{ width: isSplit ? "50%" : "100%" }}
        className="relative h-full shrink-0 overflow-hidden transition-[width] duration-300 ease-out motion-reduce:transition-none"
      >
        <img
          src={destinationPhoto}
          alt={destinationName}
          draggable={false}
          loading="lazy"
          className="pointer-events-none absolute inset-y-0 right-0 h-full w-[100cqw] max-w-none object-cover"
        />
      </div>
    </div>
  );
}

/**
 * Full-card link for homepage popular transfer routes:
 * - Default: 100% destination photo with zero city-name overlays.
 * - Hover (mouse), keyboard `:focus-visible`, or mobile press-and-hold (220ms):
 *   smooth 300ms 50/50 split preview showing origin (left) + destination (right).
 * - Quick tap (<220ms) or click navigates cleanly to `/transfers/[slug]`;
 *   vertical scroll cancels the hold immediately so page scrolling is never blocked.
 */
export function RouteDestinationPhotoCard({
  href,
  originPhoto,
  destinationPhoto,
  destinationName,
  children,
}: {
  href: string;
  originPhoto: string;
  destinationPhoto: string;
  destinationName: string;
  children: ReactNode;
}) {
  const [isSplit, setIsSplit] = useState(false);
  const timerRef = useRef<number | null>(null);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const touchActiveRef = useRef(false);
  const holdTriggeredRef = useRef(false);

  const clearHoldTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => clearHoldTimer, []);

  return (
    <Link
      href={href}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setIsSplit(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") setIsSplit(false);
      }}
      onFocus={(event) => {
        if (event.currentTarget.matches(":focus-visible")) setIsSplit(true);
      }}
      onBlur={() => setIsSplit(false)}
      onPointerDown={(event) => {
        if (event.pointerType === "mouse") return;
        clearHoldTimer();
        startPointRef.current = { x: event.clientX, y: event.clientY };
        touchActiveRef.current = true;
        holdTriggeredRef.current = false;
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          holdTriggeredRef.current = true;
          setIsSplit(true);
        }, HOLD_DELAY_MS);
      }}
      onPointerMove={(event) => {
        if (event.pointerType === "mouse" || !touchActiveRef.current || !startPointRef.current) {
          return;
        }
        if (
          exceededHoldScrollSlop(startPointRef.current, {
            x: event.clientX,
            y: event.clientY,
          })
        ) {
          clearHoldTimer();
          touchActiveRef.current = false;
          setIsSplit(false);
        }
      }}
      onPointerUp={(event) => {
        if (event.pointerType === "mouse") return;
        clearHoldTimer();
        touchActiveRef.current = false;
        startPointRef.current = null;
        setIsSplit(false);
      }}
      onPointerCancel={(event) => {
        if (event.pointerType === "mouse") return;
        clearHoldTimer();
        touchActiveRef.current = false;
        holdTriggeredRef.current = false;
        startPointRef.current = null;
        setIsSplit(false);
      }}
      onClick={(event) => {
        if (holdTriggeredRef.current) {
          event.preventDefault();
          holdTriggeredRef.current = false;
        }
      }}
      onContextMenu={(event) => {
        if (touchActiveRef.current || holdTriggeredRef.current) {
          event.preventDefault();
        }
      }}
      className="group block rounded-[18px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
    >
      <RouteDestinationPhoto
        originPhoto={originPhoto}
        destinationPhoto={destinationPhoto}
        destinationName={destinationName}
        isSplit={isSplit}
      />
      <div className="mt-3">{children}</div>
    </Link>
  );
}
