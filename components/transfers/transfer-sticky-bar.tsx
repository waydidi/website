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
      aria-label={`Private transfer ${routeSummary}`}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center"
    >
      <div className="pointer-events-auto flex h-[80px] w-full max-w-[1176px] items-center justify-between gap-2 rounded-t-[16px] bg-white px-6 py-4 shadow-[0_4px_16px_rgba(18,22,25,0.25)]">
        <div className="min-w-0">
          <p className="truncate text-[20px] font-medium leading-[23px] tracking-[-0.25px] text-[#171D21]">
            Private transfer
          </p>
          <p className="truncate text-[12px] leading-[16px] tabular-nums text-[#697077]">
            {durationText}
            {minPriceThb !== null ? ` · From ฿${minPriceThb.toLocaleString("en-US")}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={scrollToTransferBookingCard}
          className="inline-flex h-12 shrink-0 cursor-pointer items-center justify-center rounded-full bg-brand px-5 text-[18px] font-medium leading-[24px] tracking-[-0.1px] text-white transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
        >
          View options
        </button>
      </div>
    </div>
  );
}
