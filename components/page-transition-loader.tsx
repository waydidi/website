"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FadeArc } from "@/components/loading-ui/fade-arc";

export function WaydidiBirdLoader({
  fullscreen = false,
  size = 48,
  label = "Loading…",
}: {
  fullscreen?: boolean;
  size?: number;
  label?: string;
}) {
  const spinner = (
    <div className="flex flex-col items-center justify-center gap-3">
      <FadeArc
        className="text-brand"
        style={{ width: size, height: size }}
        aria-hidden={fullscreen ? true : undefined}
        aria-label={fullscreen ? undefined : label}
      />
    </div>
  );

  if (!fullscreen) return spinner;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-white/85 backdrop-blur-[3px] transition-opacity duration-200"
    >
      <div className="waydidi-progress-bar fixed inset-x-0 top-0 h-[3px]" aria-hidden="true" />
      {spinner}
    </div>
  );
}

export const PAGE_LOADING_EVENT = "waydidi:page-loading";

export function triggerPageLoading(durationMs = 380) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(PAGE_LOADING_EVENT, { detail: { active: true, durationMs } }),
  );
}

/**
 * Global page-transition loading indicator showing the Waydidi Orange FadeArc
 * spinner with the top orange progress sweep on route & step changes.
 */
export function PageTransitionLoader() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams?.toString() ?? ""}`;

  const [visible, setVisible] = useState(false);
  const startedAtRef = useRef(0);
  const hideTimerRef = useRef<number | null>(null);
  const safetyTimerRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  };

  const show = (safetyMs = 4000) => {
    clearTimers();
    startedAtRef.current = Date.now();
    setVisible(true);
    safetyTimerRef.current = window.setTimeout(() => {
      setVisible(false);
      safetyTimerRef.current = null;
    }, safetyMs);
  };

  const hideSmoothly = () => {
    clearTimers();
    const elapsed = Date.now() - startedAtRef.current;
    const minDisplayMs = 260;
    const remaining = Math.max(0, minDisplayMs - elapsed);
    if (remaining === 0) {
      setVisible(false);
    } else {
      hideTimerRef.current = window.setTimeout(() => {
        setVisible(false);
        hideTimerRef.current = null;
      }, remaining);
    }
  };

  // Hide once the new App Router route commits.
  useEffect(() => {
    if (!visible) return;
    hideSmoothly();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  // Listen for same-origin link clicks, programmatic transitions, and browser restore.
  useEffect(() => {
    const onDocumentClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(target instanceof HTMLAnchorElement)) return;
      if (target.target && target.target !== "_self") return;
      if (target.hasAttribute("download")) return;

      const rawHref = target.getAttribute("href") ?? "";
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:")) {
        return;
      }

      let nextUrl: URL;
      try {
        nextUrl = new URL(target.href, window.location.href);
      } catch {
        return;
      }
      if (nextUrl.origin !== window.location.origin) return;
      if (nextUrl.pathname === window.location.pathname && nextUrl.search === window.location.search) {
        return;
      }
      show(4000);
    };

    const onCustomLoading = (event: Event) => {
      const detail = (event as CustomEvent<{ active?: boolean; durationMs?: number }>).detail;
      if (detail?.active === false) {
        hideSmoothly();
      } else {
        const ms = typeof detail?.durationMs === "number" ? detail.durationMs : 420;
        show(ms);
      }
    };

    const onPageShow = () => {
      clearTimers();
      setVisible(false);
    };

    document.addEventListener("click", onDocumentClick, true);
    window.addEventListener(PAGE_LOADING_EVENT, onCustomLoading);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      clearTimers();
      document.removeEventListener("click", onDocumentClick, true);
      window.removeEventListener(PAGE_LOADING_EVENT, onCustomLoading);
      window.removeEventListener("pageshow", onPageShow);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!visible) return null;
  return <WaydidiBirdLoader fullscreen />;
}
