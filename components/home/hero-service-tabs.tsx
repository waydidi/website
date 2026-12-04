"use client";

import { CarFront, Clock3 } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

type ServiceTab = "transfer" | "hourly";

export function HeroServiceTabs({
  activeTab,
  transferLabel,
  hourlyLabel,
  onSelect,
}: {
  activeTab: ServiceTab | null;
  transferLabel: string;
  hourlyLabel: string;
  onSelect: (tab: ServiceTab) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const transferRef = useRef<HTMLButtonElement>(null);
  const hourlyRef = useRef<HTMLButtonElement>(null);
  const animatedRef = useRef(false);
  const [pill, setPill] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    opacity: number;
    animate: boolean;
  }>({ x: 0, y: 0, width: 0, height: 0, opacity: 0, animate: false });

  const measure = useCallback((shouldAnimate: boolean) => {
    const container = containerRef.current;
    const target =
      activeTab === "transfer"
        ? transferRef.current
        : activeTab === "hourly"
          ? hourlyRef.current
          : null;
    if (!container || !target) {
      setPill((prev) => ({ ...prev, opacity: 0, animate: shouldAnimate }));
      return;
    }
    const cRect = container.getBoundingClientRect();
    const tRect = target.getBoundingClientRect();
    setPill({
      x: tRect.left - cRect.left,
      y: tRect.top - cRect.top,
      width: tRect.width,
      height: tRect.height,
      opacity: 1,
      animate: shouldAnimate,
    });
  }, [activeTab]);

  useLayoutEffect(() => {
    measure(animatedRef.current);
    animatedRef.current = true;
  }, [measure, transferLabel, hourlyLabel]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => measure(false));
    ro.observe(el);
    document.fonts?.ready.then(() => measure(false)).catch(() => undefined);
    return () => ro.disconnect();
  }, [measure]);

  const isTransfer = activeTab === "transfer";
  const isHourly = activeTab === "hourly";
  const pillReady = pill.width > 0;

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label="Service type"
      style={{ ["--tabs-pill-bg" as string]: "var(--brand)" }}
      className="relative mb-4 inline-grid h-[46px] w-[min(276px,100%)] grid-cols-2 gap-1 rounded-[15px] bg-white p-1 text-[14px] font-medium text-slate-500 shadow-md shadow-orange-950/10 md:mb-7 md:inline-flex md:h-auto md:w-auto md:gap-1.5 md:rounded-[16px] md:p-1.5 md:text-[16px]/[22px] md:font-semibold lg:rounded-[15px] lg:p-1 lg:text-[15px]/[22px]"
    >
      {/* transitions.dev Tabs sliding pill */}
      <span
        aria-hidden="true"
        className="t-tabs-pill rounded-[12px]! md:rounded-[11px]! lg:rounded-[11px]!"
        style={{
          transform: `translate(${pill.x}px, ${pill.y}px)`,
          width: pill.width,
          height: pill.height,
          opacity: pill.opacity,
          transition: pill.animate ? undefined : "none",
        }}
      />
      <button
        ref={transferRef}
        role="tab"
        type="button"
        aria-selected={isTransfer}
        onClick={() => onSelect("transfer")}
        className={`t-tab flex min-w-0 items-center justify-center gap-1.5 rounded-[12px] px-3 md:min-h-[42px] md:gap-2.5 md:rounded-[11px] md:px-5 lg:min-h-[38px] lg:gap-2 lg:px-4 ${
          isTransfer ? `${pillReady ? "" : "bg-brand "}text-white` : "text-slate-600 hover:text-slate-900"
        }`}
      >
        <CarFront className="size-[17px] shrink-0 md:size-[18px]" aria-hidden="true" />
        {transferLabel}
      </button>
      <button
        ref={hourlyRef}
        role="tab"
        type="button"
        aria-selected={isHourly}
        onClick={() => onSelect("hourly")}
        className={`t-tab flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[12px] px-3 md:min-h-[42px] md:gap-2.5 md:rounded-[11px] md:px-5 lg:min-h-[38px] lg:gap-2 lg:px-4 ${
          isHourly ? `${pillReady ? "" : "bg-brand "}text-white` : "text-slate-600 hover:text-slate-900"
        }`}
      >
        <Clock3 className="size-[17px] shrink-0 md:size-[18px]" aria-hidden="true" />
        {hourlyLabel}
      </button>
    </div>
  );
}
