"use client";

import Link from "next/link";
import { CarFront, ChevronDown, ChevronRight, Menu, UserRound, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { NavDropdown, navItems } from "@/components/home/nav";
import { useI18n } from "@/components/i18n-provider";
import { LocalePicker } from "@/components/locale-picker";
import { StorefrontCobrandLockup } from "@/components/storefront-cobrand-lockup";
import type { MessageKey } from "@/lib/i18n";
import type { PublicStorefrontBranding } from "@/lib/storefront";

type MobileNavItem =
  | {
      type: "accordion";
      id: string;
      labelKey: MessageKey;
      links: readonly { labelKey: MessageKey; href: string }[];
    }
  | {
      type: "link";
      labelKey: MessageKey;
      href: string;
    };

const MOBILE_NAV_ITEMS: readonly MobileNavItem[] = [
  {
    type: "accordion",
    id: "our-services",
    labelKey: "nav.ourServices",
    links: [
      { labelKey: "nav.mobileAirportTransfers", href: "/airport-transfer" },
      { labelKey: "nav.mobileCityToCity", href: "/a-to-b-transfer" },
      { labelKey: "nav.mobileHourlyRates", href: "/hourly-driver" },
      { labelKey: "nav.dayTrips", href: "/trips" },
    ],
  },
  {
    type: "link",
    labelKey: "nav.mobileOurDestinations",
    href: "/destinations",
  },
  {
    type: "accordion",
    id: "for-business",
    labelKey: "nav.forBusiness",
    links: [
      { labelKey: "nav.partners", href: "/partners" },
      { labelKey: "nav.travelAgents", href: "/agencies" },
      { labelKey: "nav.becomeDriver", href: "/drivers" },
    ],
  },
];

type AccountState = { signedIn: false } | { signedIn: true; name: string | null; email: string };

// Signed-in state is fetched after load so every page can stay static.
function useAccount() {
  const [account, setAccount] = useState<AccountState | null>(null);
  useEffect(() => {
    let active = true;
    fetch("/api/account/session", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : { signedIn: false }))
      .then((data: AccountState) => { if (active) setAccount(data); })
      .catch(() => { if (active) setAccount({ signedIn: false }); });
    return () => { active = false; };
  }, []);
  return account;
}

function useActiveStorefront(
  initial?: PublicStorefrontBranding | null,
): PublicStorefrontBranding | null {
  const [hydrated, setHydrated] = useState<PublicStorefrontBranding | null>(null);
  useEffect(() => {
    if (initial !== undefined) return;
    let active = true;
    fetch("/api/storefronts/active", { cache: "no-store" })
      .then((response) =>
        response.ok
          ? (response.json() as Promise<{
              active?: boolean;
              store?: PublicStorefrontBranding | null;
            }>)
          : { active: false, store: null },
      )
      .then((data) => {
        if (active) setHydrated(data.active && data.store ? data.store : null);
      })
      .catch(() => {
        if (active) setHydrated(null);
      });
    return () => {
      active = false;
    };
  }, [initial]);
  return initial !== undefined ? initial : hydrated;
}

/**
 * Site-wide header. `overlay` floats it (fixed) over an orange hero and only
 * paints the background once the page scrolls; otherwise it is sticky and
 * always orange. Labels are translated on pages wrapped in I18nProvider and
 * fall back to English elsewhere.
 */
export function SiteHeader({
  overlay = false,
  surface = "brand",
  storefront,
}: {
  overlay?: boolean;
  surface?: "brand" | "light";
  storefront?: PublicStorefrontBranding | null;
}) {
  const [scrolled, setScrolled] = useState(false);
  const account = useAccount();
  const activeStorefront = useActiveStorefront(storefront);
  const { t } = useI18n();
  const accountLabel = account?.signedIn ? account.name || t("nav.myAccount") : t("nav.signIn");
  const accountHref = account?.signedIn ? "/account" : "/account/sign-in";

  useEffect(() => {
    let frame = 0;
    const update = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        setScrolled(window.scrollY > 18);
      });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      window.removeEventListener("scroll", update);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const [menuOpen, setMenuOpen] = useState(false);
  const [expandedSection, setExpandedSection] = useState<string | null>(null);
  const pathname = usePathname();
  const handleMenuOpenChange = (open: boolean) => {
    setMenuOpen(open);
    if (!open) setExpandedSection(null);
  };
  const closeMenu = () => handleMenuOpenChange(false);

  // Close the menu after navigating.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMenuOpen(false);
    setExpandedSection(null);
  }, [pathname]);

  // Let floating buttons (the chat driver) step aside while the menu is open.
  useEffect(() => {
    if (!menuOpen) return;
    document.documentElement.setAttribute("data-site-menu-open", "");
    return () => {
      document.documentElement.removeAttribute("data-site-menu-open");
    };
  }, [menuOpen]);

  const isLightSurface = surface === "light";
  const solid = !overlay || scrolled || menuOpen;
  // Once the page scrolls (or on the light transfer header), paint a white bar with AA-compliant contrast.
  const light = isLightSurface || (scrolled && !menuOpen);
  const scrolledOnBrand = !isLightSurface && light;

  return (
    <header
      data-header-surface={surface}
      className={`z-40 w-full transition-[background-color,color,box-shadow] duration-300 ${overlay ? "fixed inset-x-0 top-0 h-[63px] sm:h-[69px]" : "sticky top-0 h-[70px] sm:h-[76px]"} ${isLightSurface ? `border-b border-[#DDE1E6] bg-white text-[#171D21]${scrolled && !menuOpen ? " shadow-[0_4px_16px_rgba(21,22,28,0.06)]" : ""}` : light ? "bg-white/95 text-brand-deep backdrop-blur-md shadow-[0_1px_0_rgba(21,22,28,0.06),0_4px_16px_rgba(21,22,28,0.06)]" : solid ? "bg-brand text-ink" : "bg-transparent text-white"}`}
    >
      {/* Content sits in a 1160px column (1200px with its side padding), like the hero below it. */}
      <div className="mx-auto flex h-full w-full max-w-[1200px] items-center justify-between gap-2 px-5">
      <StorefrontCobrandLockup
        storefront={activeStorefront}
        light={light}
        homeHref={activeStorefront ? `/s/${activeStorefront.slug}` : "/"}
        ariaLabel={t("nav.home")}
      />
      <nav className={`hidden items-center text-[15.33px] font-medium xl:flex ${isLightSurface ? "gap-7 text-[#171D21]" : scrolledOnBrand ? "gap-6 text-black" : "gap-6"}`}>
        {navItems.map((item) => item.type === "menu" ? (
          <NavDropdown
            key={item.labelKey}
            label={t(item.labelKey)}
            links={item.links.map((link) => ({ href: link.href, label: t(link.labelKey) }))}
            light={isLightSurface}
          />
        ) : (
          <Link
            key={item.href}
            href={item.href}
            className={
              isLightSurface
                ? "rounded-full px-1 py-1 text-[#171D21] transition hover:text-brand-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                : "rounded-full px-1 py-1 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current"
            }
          >
            {t(item.labelKey)}
          </Link>
        ))}
        <LocalePicker variant={isLightSurface ? "split" : "compact"} className="text-[15.33px]" />
        {isLightSurface ? (
          <Link
            href={accountHref}
            data-header-signin="pill"
            className={`flex items-center gap-2 rounded-full bg-[#FFF3E6] px-4 py-2 text-[15.33px] font-semibold text-[#A64F00] transition hover:bg-[#FFE6CC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep ${account ? "" : "invisible"}`}
          >
            <CarFront size={16} aria-hidden="true" />
            <span className="max-w-[110px] truncate">{accountLabel}</span>
          </Link>
        ) : (
          <Link
            href={accountHref}
            className={`flex items-center gap-2 rounded-full px-1 py-1 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current ${account ? "" : "invisible"}`}
          >
            <UserRound size={16} />
            <span className="max-w-[110px] truncate">{accountLabel}</span>
          </Link>
        )}
      </nav>
      <div className="flex shrink-0 items-center xl:hidden">
        {/* Phones and tablets: a "Menu" button; Sign in / My account is inside the menu. */}
        <button
          type="button"
          onClick={() => handleMenuOpenChange(!menuOpen)}
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          aria-label={menuOpen ? t("nav.closeMenu") : t("nav.openMenu")}
          className={`relative flex h-10 cursor-pointer items-center gap-2 rounded-full px-1 text-[16px] font-medium transition-colors duration-300 before:absolute before:-inset-1 before:content-[''] focus-visible:outline-none focus-visible:ring-2 ${isLightSurface ? "text-[#171D21] focus-visible:ring-brand-deep" : `focus-visible:ring-current ${light ? "text-ink" : solid ? "text-ink" : "text-white"}`}`}
        >
          <span>{t("nav.menu")}</span>
          {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        </button>
      </div>
      </div>
      <DialogPrimitive.Root open={menuOpen} onOpenChange={handleMenuOpenChange}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 duration-[400ms] motion-reduce:animate-none xl:hidden" />
          <DialogPrimitive.Content
            data-mobile-menu-sheet="top"
            className="mobile-menu-top-sheet fixed inset-x-0 top-0 z-50 flex h-[100dvh] max-h-[100dvh] w-full flex-col overflow-y-auto bg-white text-plum shadow-2xl outline-none motion-reduce:animate-none xl:hidden"
          >
            <DialogPrimitive.Title className="sr-only">
              {t("nav.mobileNav")}
            </DialogPrimitive.Title>
            <nav
              id="mobile-menu"
              aria-label={t("nav.mobileNav")}
              className="flex min-h-full flex-col"
            >
              {/* Top bar inside sheet: brand logo (or Waydidi | Store logo) left, clean X close right */}
              <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 px-5 pb-3.5 pt-[calc(0.9rem+env(safe-area-inset-top))]">
                <StorefrontCobrandLockup
                  storefront={activeStorefront}
                  light
                  homeHref={activeStorefront ? `/s/${activeStorefront.slug}` : "/"}
                  ariaLabel={t("nav.home")}
                  onClick={closeMenu}
                  logoClassName={
                    activeStorefront
                      ? "h-[34px] w-[90px] min-[360px]:h-[38px] min-[360px]:w-[100px]"
                      : "h-[38px] w-[100px] min-[360px]:h-[44px] min-[360px]:w-[116px]"
                  }
                />
                <DialogPrimitive.Close asChild>
                  <button
                    type="button"
                    aria-label={t("nav.closeMenu")}
                    className="grid size-11 cursor-pointer place-items-center rounded-full text-plum transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                  >
                    <X size={24} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                </DialogPrimitive.Close>
              </div>

              {/* Navigation sections (accordion main tabs collapsed by default) */}
              <div className="flex-1 px-5 py-2">
                <ul className="divide-y divide-slate-200/80 border-b border-slate-200/80">
                  {MOBILE_NAV_ITEMS.map((item) => {
                    if (item.type === "link") {
                      return (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            onClick={closeMenu}
                            className="flex min-h-[54px] w-full items-center justify-between gap-3 py-3 text-[17px] font-bold tracking-[-.01em] text-plum transition hover:text-brand-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                          >
                            <span>{t(item.labelKey)}</span>
                            <ChevronRight size={18} strokeWidth={2.2} className="shrink-0 text-slate-400" aria-hidden="true" />
                          </Link>
                        </li>
                      );
                    }
                    const isOpen = expandedSection === item.id;
                    const panelId = `mobile-nav-${item.id}`;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => setExpandedSection((cur) => (cur === item.id ? null : item.id))}
                          aria-expanded={isOpen}
                          aria-controls={panelId}
                          className="flex min-h-[54px] w-full cursor-pointer items-center justify-between gap-3 py-3 text-left text-[17px] font-bold tracking-[-.01em] text-plum transition hover:text-brand-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                        >
                          <span>{t(item.labelKey)}</span>
                          <ChevronDown
                            size={19}
                            strokeWidth={2.2}
                            aria-hidden="true"
                            className={`shrink-0 transition-transform duration-200 ${isOpen ? "rotate-180 text-brand-deep" : "text-slate-500"}`}
                          />
                        </button>
                        {isOpen && (
                          <ul
                            id={panelId}
                            className="mb-3 ml-1 space-y-0.5 border-l-2 border-brand/35 pl-4"
                          >
                            {item.links.map((link) => (
                              <li key={link.href}>
                                <Link
                                  href={link.href}
                                  onClick={closeMenu}
                                  className="flex min-h-[44px] items-center justify-between gap-3 rounded-lg pr-1 text-[15.5px] font-medium text-plum/90 transition hover:text-brand-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                                >
                                  <span>{t(link.labelKey)}</span>
                                  <ChevronRight size={16} className="shrink-0 text-slate-400" aria-hidden="true" />
                                </Link>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Bottom dock: LocalePicker left + flex-1 Waydidi gradient Sign in pill */}
              <div className="mt-auto border-t border-slate-200/80 bg-canvas/70 px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4">
                <div data-mobile-menu-footer-row="true" className="flex items-center gap-3">
                  <div className="shrink-0 text-plum">
                    <LocalePicker />
                  </div>
                  <Link
                    href={accountHref}
                    onClick={closeMenu}
                    data-mobile-menu-signin="gradient"
                    className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full border border-[#E67900]/40 bg-[linear-gradient(100deg,#FFA43B_0%,#FF8A05_48%,#E67400_100%)] px-5 py-2.5 text-[15.5px] font-bold text-ink shadow-[0_6px_16px_rgba(233,125,0,0.26),inset_0_1px_0_rgba(255,255,255,0.42)] transition duration-200 hover:brightness-[1.03] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
                  >
                    <UserRound size={18} strokeWidth={2.2} aria-hidden="true" />
                    <span className="truncate">{accountLabel}</span>
                  </Link>
                </div>
              </div>
            </nav>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </header>
  );
}
