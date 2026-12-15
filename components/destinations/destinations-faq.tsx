"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";

export type DestinationFaqItem = {
  q: string;
  a: string;
};

export function DestinationsFaq({
  items,
}: {
  items: readonly DestinationFaqItem[];
}) {
  const [openIndices, setOpenIndices] = useState<number[]>([]);

  const toggle = (index: number) => {
    setOpenIndices((prev) =>
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index],
    );
  };

  const indexed = items.map((item, index) => ({ item, index }));
  const leftColumn = indexed.filter(({ index }) => index % 2 === 0);
  const rightColumn = indexed.filter(({ index }) => index % 2 === 1);

  const renderCard = ({ item, index }: { item: DestinationFaqItem; index: number }) => {
    const isOpen = openIndices.includes(index);
    const panelId = `destinations-faq-panel-${index}`;
    return (
      <div
        key={item.q}
        data-faq-card={index}
        className="rounded-[16px] bg-white shadow-[0_1px_2px_rgba(23,29,33,0.04)]"
      >
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={() => toggle(index)}
          className="flex w-full items-center justify-between gap-4 rounded-[16px] p-6 text-left text-[16px] font-normal leading-[18.4px] text-[#171D21] transition-colors hover:text-[#C96100] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A05]"
        >
          <span>{item.q}</span>
          <ChevronDown
            size={20}
            aria-hidden="true"
            className={`shrink-0 text-[#C96100] transition-transform duration-200 ${
              isOpen ? "rotate-180" : ""
            }`}
          />
        </button>
        {isOpen ? (
          <div
            id={panelId}
            className="px-6 pb-6 text-[15px] leading-[21.28px] text-[#4C5258] sm:text-[16px]"
          >
            {item.a}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <section
      aria-labelledby="destinations-faq-heading"
      className="bg-[#FFF3E6] py-16 sm:py-20"
      data-destinations-band="faq"
    >
      <div className="mx-auto max-w-[1200px] px-5">
        <h2
          id="destinations-faq-heading"
          className="text-[22px] font-medium leading-[25.3px] tracking-[-0.25px] text-[#171D21]"
        >
          Frequently Asked Questions
        </h2>
        <p className="mt-2 text-[15px] leading-[21px] text-[#4C5258] sm:text-[16px] sm:leading-[21.28px]">
          If you have any questions, here are the answers.
        </p>

        <div
          data-faq-columns="2"
          className="mt-8 grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start"
        >
          <div className="flex flex-col gap-4">
            {leftColumn.map(renderCard)}
          </div>
          <div className="flex flex-col gap-4">
            {rightColumn.map(renderCard)}
          </div>
        </div>

        <div className="mt-10 flex justify-center">
          <Link
            href="/faq"
            className="inline-flex h-11 items-center justify-center rounded-full bg-brand px-7 text-[15px] font-semibold text-ink transition-colors hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171D21] focus-visible:ring-offset-2"
          >
            See all FAQs
          </Link>
        </div>
      </div>
    </section>
  );
}
