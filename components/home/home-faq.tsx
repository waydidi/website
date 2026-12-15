"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import type { MessageKey } from "@/lib/i18n";


// Default homepage booking FAQ items; the text lives in messages/*.json (faq.booking.<n>.q / .a).
const BOOKING_FAQ_COUNT = 5;

export function HomeFaq() {
  const { t } = useI18n();
  const [open, setOpen] = useState<string | null>(null);
  const items = Array.from({ length: BOOKING_FAQ_COUNT }, (_, i) => ({
    q: t(`faq.booking.${i + 1}.q` as MessageKey),
    a: t(`faq.booking.${i + 1}.a` as MessageKey),
  }));

  return <section aria-labelledby="home-faq-heading" className="font-home bg-white py-10 sm:py-14">
    <h2 id="home-faq-heading" className="mx-auto max-w-[760px] px-5 text-center text-[28px] font-bold leading-[1.1] tracking-[-.03em] text-charcoal">{t("faq.title")}</h2>
    <ul className="mx-auto mt-6 max-w-[760px] px-5">
      {items.map((item, i) => {
        const id = `booking-${i}`;
        const expanded = open === id;
        return <li key={id} className="border-b border-[#E6E6E6] last:border-b-0">
          <button type="button" aria-expanded={expanded} aria-controls={`${id}-a`} onClick={() => setOpen(expanded ? null : id)} className="flex w-full items-center gap-4 py-5 text-left">
            <span className="flex-1 text-[15px] font-semibold leading-6 text-charcoal">{item.q}</span>
            <span className={`grid size-6 shrink-0 place-items-center rounded-full border-[1.5px] border-[#BDBDBD] text-[#9A9A9A] transition ${expanded ? "rotate-45" : ""}`}><Plus size={14} strokeWidth={2.2} aria-hidden="true" /></span>
          </button>
          {expanded && <p id={`${id}-a`} className="-mt-2 pb-5 pr-10 text-[14px] leading-6 text-[#4A4A4A]">{item.a}</p>}
        </li>;
      })}
    </ul>
  </section>;
}
