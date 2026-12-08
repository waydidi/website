"use client";

import { useEffect, useRef, useState } from "react";

const SECTIONS = [
  { id: "how-it-works", label: "HOW IT WORKS" },
  { id: "vehicles", label: "VEHICLES" },
  { id: "reviews", label: "REVIEWS" },
  { id: "faq", label: "Q&A" },
  { id: "good-to-know", label: "GOOD TO KNOW" },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];

export function TransferSectionNav() {
  const [active, setActive] = useState<SectionId>("how-it-works");
  const [stuck, setStuck] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;

    const sentinel = sentinelRef.current;
    let stuckObserver: IntersectionObserver | null = null;
    if (sentinel) {
      stuckObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          setStuck(!entry.isIntersecting && entry.boundingClientRect.top < 92);
        },
        { rootMargin: "-92px 0px 0px 0px", threshold: 0 },
      );
      stuckObserver.observe(sentinel);
    }

    const elements = SECTIONS.map((s) => document.getElementById(s.id)).filter(
      (el): el is HTMLElement => el !== null,
    );
    if (!elements.length) {
      return () => stuckObserver?.disconnect();
    }

    const visible = new Map<SectionId, number>();
    const sectionObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.id as SectionId;
          if (entry.isIntersecting) visible.set(id, entry.boundingClientRect.top);
          else visible.delete(id);
        }
        if (visible.size > 0) {
          const topmost = [...visible.entries()].sort((a, b) => Math.abs(a[1] - 140) - Math.abs(b[1] - 140))[0];
          if (topmost) setActive(topmost[0]);
        }
      },
      { rootMargin: "-120px 0px -55% 0px", threshold: [0, 0.25, 0.5] },
    );

    elements.forEach((el) => sectionObserver.observe(el));
    return () => {
      stuckObserver?.disconnect();
      sectionObserver.disconnect();
    };
  }, []);

  return (
    <>
      <div ref={sentinelRef} aria-hidden="true" className="hidden h-px lg:block" />
      <nav
        aria-label="Route page sections"
        data-section-nav-stuck={stuck ? "true" : "false"}
        className={`sticky top-[92px] z-20 mb-8 hidden h-[45px] items-center bg-white transition-shadow duration-150 lg:flex ${
          stuck
            ? "rounded-[12px] border border-[#DDE1E6] px-1 shadow-[0_4px_16px_rgba(18,22,25,0.1)]"
            : "border-b border-transparent"
        }`}
      >
        {SECTIONS.map((section) => {
          const isCurrent = active === section.id;
          return (
            <a
              key={section.id}
              href={`#${section.id}`}
              onClick={() => setActive(section.id)}
              aria-current={isCurrent ? "location" : undefined}
              className={`inline-flex h-full items-center border-b-[2.5px] px-3 pt-3 pb-2.5 text-[14px] font-medium uppercase leading-[18.6px] tracking-[-0.1px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep ${
                isCurrent
                  ? "border-brand text-brand-deep"
                  : "border-transparent text-[#171D21] hover:text-brand-deep"
              }`}
            >
              {section.label}
            </a>
          );
        })}
      </nav>
    </>
  );
}
