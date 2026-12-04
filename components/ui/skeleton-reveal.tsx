"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/**
 * Transitions.dev "Skeleton loader and reveal" React wrapper.
 * Pairs with `.t-skel` CSS tokens in `app/globals.css`.
 *
 * - While `loading` is true: displays the pulsing skeleton layer with `aria-busy="true"`.
 * - When `loading` flips to false: adds `.is-revealed` to cross-fade on GPU compositor layers (`opacity` + `transform`) into `children`.
 * - On each new `cycleKey` or `loading` restart: applies `.is-resetting` for one frame to
 *   snap back cleanly to the pulsing skeleton without animating the reverse.
 */
export function SkeletonReveal({
  loading,
  cycleKey = 0,
  skeleton,
  children,
  className = "",
  loadingLabel = "Loading live prices…",
  readyLabel = "Live prices loaded",
}: {
  loading: boolean;
  cycleKey?: number | string;
  skeleton: ReactNode;
  children: ReactNode;
  className?: string;
  loadingLabel?: string;
  readyLabel?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const skelRef = useRef<HTMLDivElement>(null);
  const prevCycleRef = useRef<number | string>(cycleKey);
  const prevLoadingRef = useRef<boolean>(loading);

  useIsomorphicLayoutEffect(() => {
    const wrap = wrapRef.current;
    const skel = skelRef.current;
    if (!wrap || !skel) return;

    const restarted = loading && (!prevLoadingRef.current || prevCycleRef.current !== cycleKey);
    prevLoadingRef.current = loading;
    prevCycleRef.current = cycleKey;

    if (restarted) {
      // Snap-back: disable transitions for one frame so revealed -> skeleton is instant.
      wrap.classList.add("is-resetting");
      wrap.classList.remove("is-revealed");
      skel.classList.remove("is-pulsing");
      void skel.offsetWidth;
      wrap.classList.remove("is-resetting");
      skel.classList.add("is-pulsing");
      return;
    }

    if (loading) {
      wrap.classList.remove("is-revealed");
      skel.classList.add("is-pulsing");
    } else {
      wrap.classList.add("is-revealed");
      skel.classList.remove("is-pulsing");
    }
  }, [loading, cycleKey]);

  return (
    <div
      ref={wrapRef}
      aria-busy={loading}
      data-state={loading ? "loading" : "revealed"}
      className={`t-skel${!loading ? " is-revealed" : ""}${className ? ` ${className}` : ""}`}
    >
      <span className="sr-only" role="status" aria-live="polite">
        {loading ? loadingLabel : readyLabel}
      </span>

      <div ref={skelRef} className={`t-skel-skeleton${loading ? " is-pulsing" : ""}`} aria-hidden="true">
        {skeleton}
      </div>

      <div className="t-skel-content" aria-hidden={loading || undefined}>
        {children}
      </div>
    </div>
  );
}

/** Vehicle results skeleton cards mirroring BookingResultsMap's compact card geometry. */
export function VehicleResultsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-2.5">
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="w-full rounded-xl border-[1.5px] border-[#E3E5E8] bg-white px-3.5 py-3 sm:px-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="h-4 w-32 rounded-md bg-slate-200" />
              <div className="h-3 w-44 rounded-md bg-slate-100" />
            </div>
            <div className="shrink-0 space-y-1.5 text-right">
              <div className="ml-auto h-5 w-20 rounded-md bg-slate-200" />
              <div className="ml-auto h-3 w-14 rounded-md bg-slate-100" />
            </div>
          </div>
          <div className="mt-3 grid grid-cols-[96px_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[112px_minmax(0,1fr)]">
            <div className="h-[46px] rounded-lg bg-slate-100 sm:h-[52px]" />
            <div className="space-y-1.5">
              <div className="h-3 w-36 rounded-md bg-slate-100" />
              <div className="h-3 w-28 rounded-md bg-slate-100" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Partner Hub skeleton cards styled with `--ph-*` theme tokens for light & dark mode. */
export function PartnerListSkeleton({
  rows = 3,
  tall = false,
}: {
  rows?: number;
  tall?: boolean;
}) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className={`rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] p-5 shadow-[var(--ph-shadow)] ${tall ? "space-y-4" : "space-y-3"}`}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-4 w-36 rounded-md bg-[var(--ph-surface-subtle)]" />
              <div className="h-3.5 w-60 max-w-full rounded-md bg-[var(--ph-surface-subtle)]" />
            </div>
            <div className="h-6 w-20 shrink-0 rounded-full bg-[var(--ph-surface-subtle)]" />
          </div>
          {tall ? (
            <div className="space-y-2 rounded-xl border border-[var(--ph-border)] bg-[var(--ph-surface-subtle)]/60 p-3.5">
              <div className="h-3.5 w-2/3 rounded-md bg-[var(--ph-surface-subtle)]" />
              <div className="h-3 w-1/2 rounded-md bg-[var(--ph-surface-subtle)]" />
            </div>
          ) : (
            <div className="flex items-center justify-between border-t border-[var(--ph-border)] pt-3">
              <div className="h-3 w-32 rounded-md bg-[var(--ph-surface-subtle)]" />
              <div className="h-4 w-16 rounded-md bg-[var(--ph-surface-subtle)]" />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
