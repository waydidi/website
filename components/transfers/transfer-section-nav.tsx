"use client";

import { useEffect, useState } from "react";

const SECTIONS = [
  { id: "how-it-works", label: "HOW IT WORKS" },
  { id: "vehicles", label: "VEHICLES" },
  { id: "reviews", label: "REVIEWS" },
  { id: "good-to-know", label: "GOOD TO KNOW" },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];

export function TransferSectionNav() {
  const [active, setActive] = useState<SectionId>("how-it-works");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const elements = SECTIONS.map((s) => document.getElementById(s.id)).filter(
      (el): el is HTMLElement => el !== null,
    );
    if (!elements.length) return;

    const visible = new Map<SectionId, number>();
    const observer = new IntersectionObserver(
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

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <nav
      aria-label="Route page sections"
      className="sticky top-[88px] z-20 mb-6 hidden items-center gap-6 rounded-2xl border border-[#EAECEF] bg-white/95 px-5 backdrop-blur-xs shadow-[0_2px_12px_rgba(33,20,10,0.05)] lg:flex"
    >
      {SECTIONS.map((section) => {
        const isCurrent = active === section.id;
        return (
          <a
            key={section.id}
            href={`#${section.id}`}
            onClick={() => setActive(section.id)}
            aria-current={isCurrent ? "location" : undefined}
            className={`relative py-3.5 text-[12.5px] font-semibold tracking-[.06em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep ${
              isCurrent ? "text-ink" : "text-slate-500 hover:text-ink"
            }`}
          >
            {section.label}
            <span
              aria-hidden="true"
              className={`absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-brand transition-opacity duration-200 ${
                isCurrent ? "opacity-100" : "opacity-0"
              }`}
            />
          </a>
        );
      })}
    </nav>
  );
}
