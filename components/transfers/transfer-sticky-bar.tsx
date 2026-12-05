"use client";

import { useEffect, useState } from "react";

export function scrollToTransferBookingCard() {
  const isDesktop = typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;
  const target = document.getElementById(isDesktop ? "transfer-booking-desktop" : "transfer-booking-mobile");
  if (!target) return;
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  const focusable = target.querySelector<HTMLElement>('button[type="submit"], input');
  if (focusable) {
    window.setTimeout(() => focusable.focus({ preventScroll: true }), 350);
  }
}

export function TransferStickyBar({
  routeSummary,
  durationText,
  minPriceThb,
}: {
  routeSummary: string;
  durationText: string;
  minPriceThb: number | null;
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") return;

    let cardVisible = true;
    let footerVisible = false;
    let modalOpen = false;

    const sync = () => {
      modalOpen = Boolean(document.querySelector('[role="dialog"], [role="alertdialog"]'));
      setVisible(!cardVisible && !footerVisible && !modalOpen);
    };

    const getActiveCard = () => {
      const desktop = window.matchMedia("(min-width: 1024px)").matches;
      return document.querySelector<HTMLElement>(
        `[data-transfer-booking-card="${desktop ? "desktop" : "mobile"}"]`,
      );
    };

    let cardObserver: IntersectionObserver | null = null;
    const attachCardObserver = () => {
      cardObserver?.disconnect();
      const card = getActiveCard();
      if (!card) {
        cardVisible = false;
        sync();
        return;
      }
      cardObserver = new IntersectionObserver(
        (entries) => {
          cardVisible = entries.some((entry) => entry.isIntersecting);
          sync();
        },
        { threshold: 0.05 },
      );
      cardObserver.observe(card);
    };

    attachCardObserver();

    const footer = document.querySelector<HTMLElement>("footer#support, footer");
    const footerObserver = footer
      ? new IntersectionObserver(
          (entries) => {
            footerVisible = entries.some((entry) => entry.isIntersecting);
            sync();
          },
          { threshold: 0.05 },
        )
      : null;
    if (footer && footerObserver) footerObserver.observe(footer);

    const mq = window.matchMedia("(min-width: 1024px)");
    const onMqChange = () => attachCardObserver();
    mq.addEventListener("change", onMqChange);

    const domObserver = new MutationObserver(sync);
    domObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["role"] });

    return () => {
      cardObserver?.disconnect();
      footerObserver?.disconnect();
      mq.removeEventListener("change", onMqChange);
      domObserver.disconnect();
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      data-transfer-sticky-bar="visible"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[#EAECEF] bg-white/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-6px_20px_rgba(33,20,10,0.08)] backdrop-blur-xs"
    >
      <div className="mx-auto flex max-w-[1160px] items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="truncate text-[15px] font-bold leading-tight text-ink">
            Private transfer
          </p>
          <p className="mt-0.5 truncate text-[12.5px] tabular-nums text-slate-600">
            {routeSummary} · {durationText}
            {minPriceThb !== null ? ` · From ฿${minPriceThb.toLocaleString("en-US")}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={scrollToTransferBookingCard}
          className="min-h-tap shrink-0 cursor-pointer rounded-full bg-brand px-6 text-[14px] font-bold text-white shadow-sm transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
        >
          View options
        </button>
      </div>
    </div>
  );
}
