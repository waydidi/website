"use client";

import Link from "next/link";
import { type MouseEventHandler, useEffect } from "react";
import { WaydidiLogo } from "@/components/waydidi-logo";
import type { PublicStorefrontBranding } from "@/lib/storefront";

const STOREFRONT_LOGO_PREFIX = "/api/storefront-logos/";
const STOREFRONT_LOGO_NAME_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

export function isSafeStorefrontLogoUrl(url: string | null | undefined): url is string {
  return (
    typeof url === "string" &&
    url.startsWith(STOREFRONT_LOGO_PREFIX) &&
    STOREFRONT_LOGO_NAME_RE.test(url.slice(STOREFRONT_LOGO_PREFIX.length))
  );
}

export function storeSource(slug: string): string {
  return `store:${slug}`;
}

export function StorefrontCobrandLockup({
  storefront,
  light = false,
  homeHref = "/",
  ariaLabel = "Waydidi home",
  onClick,
  logoClassName,
}: {
  storefront?: PublicStorefrontBranding | null;
  light?: boolean;
  homeHref?: string;
  ariaLabel?: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  logoClassName?: string;
}) {
  const defaultLogoClass = storefront
    ? "h-[34px] w-[90px] min-[360px]:h-[38px] min-[360px]:w-[100px] sm:h-[43px] sm:w-[112px]"
    : "h-[38px] w-[100px] min-[360px]:h-[50px] min-[360px]:w-[132px] sm:h-[43px] sm:w-[112px]";

  const logo = (
    <Link
      href={homeHref}
      onClick={onClick}
      className={`inline-flex shrink-0 transition-colors duration-300 ${light ? "text-brand" : "text-white"}`}
      aria-label={ariaLabel}
    >
      {/* Explicit widths (logo is 810:308): Safari collapses a width-less
          mask span to 0px when its container is allowed to shrink. */}
      <WaydidiLogo className={logoClassName ?? defaultLogoClass} />
    </Link>
  );

  if (!storefront) return logo;

  const safeLogo = isSafeStorefrontLogoUrl(storefront.logoUrl) ? storefront.logoUrl : null;

  return (
    <div
      data-cobrand-store={storefront.slug}
      className="flex min-w-0 items-center"
    >
      {logo}
      <span
        aria-hidden="true"
        className={`mx-2.5 h-6 w-px shrink-0 sm:mx-3 ${
          light ? "bg-slate-300" : "bg-white/50"
        }`}
      />
      {safeLogo ? (
        // eslint-disable-next-line @next/next/no-img-element -- served directly from /api/storefront-logos/[name]
        <img
          src={safeLogo}
          alt={storefront.name}
          className="h-7 max-w-[104px] shrink-0 rounded-sm object-contain sm:h-8 sm:max-w-[132px]"
        />
      ) : (
        <span
          className={`inline-flex max-w-[126px] shrink-0 items-center truncate rounded-full border px-2.5 py-0.5 text-[12px] font-bold tracking-tight sm:max-w-[168px] sm:text-[13px] ${
            light
              ? "border-brand/30 bg-brand-soft text-brand-deep"
              : "border-white/35 bg-white/15 text-white backdrop-blur-xs"
          }`}
        >
          {storefront.name}
        </span>
      )}
    </div>
  );
}

/**
 * Fires once per browser session on /s/[slug] to guarantee the 30-day HttpOnly
 * `wd_store` cookie and daily QR scan counter are recorded without duplicating
 * scans on page reload.
 */
export function StorefrontSessionActivator({ slug }: { slug: string }) {
  useEffect(() => {
    if (!slug) return;
    const key = `wd_store_scanned_${slug}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // storage blocked — still notify server once on mount
    }
    void fetch(`/api/storefronts/${encodeURIComponent(slug)}/scan`, {
      method: "POST",
      credentials: "same-origin",
    }).catch(() => undefined);
  }, [slug]);

  return null;
}
