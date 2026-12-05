"use client";

import { CarFront, Clock3 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef } from "react";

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
  const pillRef = useRef<HTMLSpanElement>(null);
  const transferRef = useRef<HTMLButtonElement>(null);
  const hourlyRef = useRef<HTMLButtonElement>(null);
  const activeTabRef = useRef(activeTab);
  const initializedRef = useRef(false);

  const positionPill = (tab: ServiceTab | null, animate: boolean) => {
    const container = containerRef.current;
    const pill = pillRef.current;
    const target =
      tab === "transfer"
        ? transferRef.current
        : tab === "hourly"
          ? hourlyRef.current
          : null;
    if (!container || !pill) return;
    if (!target) {
      pill.style.opacity = "0";
      return;
    }
    const cRect = container.getBoundingClientRect();
    const tRect = target.getBoundingClientRect();
    if (!animate) {
      pill.style.transition = "none";
    } else {
      pill.style.transition = "";
    }
    pill.style.transform = `translate3d(${tRect.left - cRect.left}px, ${tRect.top - cRect.top}px, 0)`;
    pill.style.width = `${tRect.width}px`;
    pill.style.height = `${tRect.height}px`;
    pill.style.opacity = "1";
    if (!animate) {
      // Force layout flush so the subsequent tab click always animates smoothly from here.
      void pill.offsetWidth;
      pill.style.transition = "";
    }
  };

  useLayoutEffect(() => {
    activeTabRef.current = activeTab;
    positionPill(activeTab, initializedRef.current);
    initializedRef.current = true;
  }, [activeTab, transferLabel, hourlyLabel]);

  useEffect(() => {
    const el = containerRef.current;
    const sync = () => positionPill(activeTabRef.current, false);
    const ro = el ? new ResizeObserver(sync) : null;
    if (el && ro) ro.observe(el);
    document.fonts?.ready.then(sync).catch(() => undefined);
    return () => ro?.disconnect();
  }, []);

  const isTransfer = activeTab === "transfer";
  const isHourly = activeTab === "hourly";

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, current: ServiceTab) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Home" && event.key !== "End") {
      return;
    }
    event.preventDefault();
    const next: ServiceTab =
      event.key === "Home"
        ? "transfer"
        : event.key === "End"
          ? "hourly"
          : current === "transfer"
            ? "hourly"
            : "transfer";
    onSelect(next);
    (next === "transfer" ? transferRef : hourlyRef).current?.focus();
  };

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label="Service type"
      style={{
        ["--tabs-pill-bg" as string]: "var(--brand)",
        ["--tabs-dur" as string]: "500ms",
        ["--tabs-ease" as string]: "cubic-bezier(0.22, 1, 0.36, 1)",
      }}
      className="relative mb-4 inline-grid h-[46px] w-[min(276px,100%)] grid-cols-2 gap-1 rounded-[15px] bg-white p-1 text-[14px] font-medium text-slate-600 shadow-md shadow-orange-950/10 md:mb-7 md:inline-flex md:h-auto md:w-auto md:gap-1.5 md:rounded-[16px] md:p-1.5 md:text-[16px]/[22px] md:font-semibold lg:rounded-[15px] lg:p-1 lg:text-[15px]/[22px]"
    >
      {/* transitions.dev Tabs sliding pill (0.5s smooth cubic-bezier slide) */}
      <span
        ref={pillRef}
        aria-hidden="true"
        className="t-tabs-pill rounded-[12px]! md:rounded-[11px]! lg:rounded-[11px]!"
      />
      <button
        ref={transferRef}
        role="tab"
        type="button"
        tabIndex={isHourly ? -1 : 0}
        aria-selected={isTransfer}
        onClick={() => onSelect("transfer")}
        onKeyDown={(event) => handleKeyDown(event, "transfer")}
        className={`t-tab flex min-w-0 items-center justify-center gap-1.5 rounded-[12px] px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep md:min-h-[42px] md:gap-2.5 md:rounded-[11px] md:px-5 lg:min-h-[38px] lg:gap-2 lg:px-4 ${
          isTransfer ? "font-semibold text-white" : "text-slate-700 hover:text-ink"
        }`}
      >
        <CarFront className="size-[17px] shrink-0 md:size-[18px]" aria-hidden="true" />
        {transferLabel}
      </button>
      <button
        ref={hourlyRef}
        role="tab"
        type="button"
        tabIndex={isHourly ? 0 : -1}
        aria-selected={isHourly}
        onClick={() => onSelect("hourly")}
        onKeyDown={(event) => handleKeyDown(event, "hourly")}
        className={`t-tab flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[12px] px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep md:min-h-[42px] md:gap-2.5 md:rounded-[11px] md:px-5 lg:min-h-[38px] lg:gap-2 lg:px-4 ${
          isHourly ? "font-semibold text-white" : "text-slate-700 hover:text-ink"
        }`}
      >
        <Clock3 className="size-[17px] shrink-0 md:size-[18px]" aria-hidden="true" />
        {hourlyLabel}
      </button>
    </div>
  );
}
