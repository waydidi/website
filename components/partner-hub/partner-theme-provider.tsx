"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  formatBangkokClock,
  getPartnerThemeForTime,
  msUntilNextThemeBoundary,
  type PartnerTheme,
} from "@/lib/partner-theme";

type PartnerThemeContextValue = {
  theme: PartnerTheme;
  bkkClock: string;
};

const PartnerThemeContext = createContext<PartnerThemeContextValue>({
  theme: "light",
  bkkClock: "12:00",
});

export function usePartnerTheme() {
  return useContext(PartnerThemeContext);
}

/**
 * Fixed automatic Light/Dark theme provider for Partner Hub.
 * Asia/Bangkok (UTC+7):
 *   06:01–18:00 -> Light
 *   18:01–06:00 -> Dark
 * Zero-flash SSR via `initialTheme`, automatic boundary timer + visibilitychange/focus re-sync.
 * Intentionally exposes NO manual toggle.
 */
export function PartnerThemeProvider({
  initialTheme,
  initialClock,
  children,
}: {
  initialTheme: PartnerTheme;
  initialClock: string;
  children: ReactNode;
}) {
  const [theme, setTheme] = useState<PartnerTheme>(initialTheme);
  const [bkkClock, setBkkClock] = useState<string>(initialClock);

  useEffect(() => {
    let boundaryTimer: number | null = null;
    let clockTimer: number | null = null;

    const syncNow = () => {
      const now = new Date();
      setTheme(getPartnerThemeForTime(now));
      setBkkClock(formatBangkokClock(now));
    };

    const scheduleBoundary = () => {
      if (boundaryTimer !== null) window.clearTimeout(boundaryTimer);
      const delay = msUntilNextThemeBoundary(new Date()) + 50;
      boundaryTimer = window.setTimeout(() => {
        syncNow();
        scheduleBoundary();
      }, delay);
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        syncNow();
        scheduleBoundary();
      }
    };

    syncNow();
    scheduleBoundary();
    clockTimer = window.setInterval(() => {
      setBkkClock(formatBangkokClock(new Date()));
    }, 30_000);

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);

    return () => {
      if (boundaryTimer !== null) window.clearTimeout(boundaryTimer);
      if (clockTimer !== null) window.clearInterval(clockTimer);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
    };
  }, []);

  return (
    <PartnerThemeContext.Provider value={{ theme, bkkClock }}>
      <div
        data-partner-theme={theme}
        className="partner-hub-theme font-home min-h-dvh bg-[var(--ph-bg)] text-[var(--ph-text)] transition-colors duration-300"
      >
        {children}
      </div>
    </PartnerThemeContext.Provider>
  );
}
