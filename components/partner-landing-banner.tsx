"use client";

import { Check, Copy, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";

export type ActivePartnerInfo = {
  kind: "affiliate" | "partner_hub";
  slug: string;
  name: string;
  code: string;
  discountPercent: number;
  autoApplyDiscount: boolean;
};

type ActivePartnerResponse = {
  active?: boolean;
  partner?: ActivePartnerInfo | null;
};

export function PartnerLandingBanner({
  hasStorefront,
  onPartnerLoaded,
  variant = "bar",
}: {
  hasStorefront: boolean;
  onPartnerLoaded?: (partner: ActivePartnerInfo | null) => void;
  variant?: "bar" | "hero-pill";
}) {
  const [partner, setPartner] = useState<ActivePartnerInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (hasStorefront) {
      onPartnerLoaded?.(null);
      return;
    }

    const controller = new AbortController();
    fetch("/api/affiliates/active", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((res) => (res.ok ? (res.json() as Promise<ActivePartnerResponse>) : null))
      .then((data) => {
        if (controller.signal.aborted) return;
        const resolved = data?.active && data.partner ? data.partner : null;
        setPartner(resolved);
        onPartnerLoaded?.(resolved);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setPartner(null);
          onPartnerLoaded?.(null);
        }
      });

    return () => controller.abort();
  }, [hasStorefront, onPartnerLoaded]);

  if (hasStorefront || !partner || dismissed) {
    return null;
  }

  function handleCopyCode() {
    if (!partner?.code) return;
    void navigator.clipboard.writeText(partner.code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  }

  const isHeroPill = variant === "hero-pill";

  return (
    <div
      role="region"
      aria-label="Partner referral attribution"
      data-partner-landing-banner="true"
      className={
        isHeroPill
          ? "relative z-20 mx-auto w-full max-w-[1200px] px-5 pt-[76px] sm:pt-[84px]"
          : "relative z-30 border-b border-brand/30 bg-[#1B1522] text-white"
      }
    >
      <div
        className={
          isHeroPill
            ? "flex min-h-[44px] items-center justify-between gap-3 rounded-2xl border border-brand/45 bg-[#1B1522]/88 px-4 py-2 text-[13px] text-white shadow-[0_8px_24px_rgba(0,0,0,0.32)] backdrop-blur-md"
            : "mx-auto flex min-h-[44px] max-w-[1200px] items-center justify-between gap-3 px-4 py-2 text-[13px] sm:px-5"
        }
      >
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-ink">
            <Sparkles size={11} aria-hidden="true" />
            Partner
          </span>
          <p className="min-w-0 leading-snug text-white/95">
            {partner.autoApplyDiscount && partner.discountPercent > 0 ? (
              <>
                Referred by <strong className="font-bold text-white">{partner.name}</strong> ·{" "}
                <strong className="font-bold text-[#FFB85C]">{partner.discountPercent}% off</strong> applied
                automatically at checkout
              </>
            ) : partner.discountPercent > 0 ? (
              <>
                Referred by <strong className="font-bold text-white">{partner.name}</strong> · Use code{" "}
                <code className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[12px] font-bold text-[#FFB85C]">
                  {partner.code}
                </code>{" "}
                for {partner.discountPercent}% off
              </>
            ) : (
              <>
                Referred by <strong className="font-bold text-white">{partner.name}</strong> · Official Waydidi
                partner
              </>
            )}
          </p>
          {!partner.autoApplyDiscount && partner.discountPercent > 0 && partner.code && (
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-brand px-2.5 py-0.5 text-[11.5px] font-bold text-ink transition hover:bg-brand-hover"
            >
              {copied ? (
                <>
                  <Check size={12} aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy size={12} aria-hidden="true" />
                  Copy code
                </>
              )}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss partner banner"
          className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full text-white/75 transition hover:bg-white/15 hover:text-white"
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
