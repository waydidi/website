"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

export type DriverFaqItem = {
  q: string;
  a: string;
};

export function DriverFaq({ items }: { items: readonly DriverFaqItem[] }) {
  const [openIndices, setOpenIndices] = useState<Set<number>>(() => new Set());
  const midpoint = Math.ceil(items.length / 2);
  const leftColumn = items.slice(0, midpoint).map((item, idx) => ({ item, index: idx }));
  const rightColumn = items.slice(midpoint).map((item, idx) => ({ item, index: midpoint + idx }));

  function toggle(index: number) {
    setOpenIndices((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  const renderCard = ({ item, index }: { item: DriverFaqItem; index: number }) => {
    const expanded = openIndices.has(index);
    return (
      <li key={item.q} className="rounded-[16px] bg-white">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={`dfaq-${index}`}
          onClick={() => toggle(index)}
          className="flex w-full items-center justify-between gap-4 p-6 text-left text-[16px] font-normal leading-[1.2] tracking-[-0.015em] text-[#171D21]"
        >
          <span className="flex-1">{item.q}</span>
          <ChevronDown
            size={20}
            className={`shrink-0 text-[#C96100] transition-transform duration-200 ${expanded ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
        {expanded && (
          <p
            id={`dfaq-${index}`}
            className="px-6 pb-6 pt-0 text-[15px] leading-[1.35] text-[#4C5258] sm:text-[16px]"
          >
            {item.a}
          </p>
        )}
      </li>
    );
  };

  return (
    <div className="mt-8 grid gap-4 lg:grid-cols-2 lg:items-start">
      <ul className="grid gap-4">{leftColumn.map(renderCard)}</ul>
      <ul className="grid gap-4">{rightColumn.map(renderCard)}</ul>
    </div>
  );
}
