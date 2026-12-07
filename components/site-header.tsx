"use client";

import Link from "next/link";
import { CarFront, ChevronRight, Menu, UserRound, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { NavDropdown, navItems } from "@/components/home/nav";
import { useI18n } from "@/components/i18n-provider";
import { LocalePicker } from "@/components/locale-picker";
import { StorefrontCobrandLockup } from "@/components/storefront-cobrand-lockup";
import type { PublicStorefrontBranding } from "@/lib/storefront";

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
  storefront,
}: {
  overlay?: boolean;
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
  const pathname = usePathname();
  const closeMenu = () => setMenuOpen(false);

  // Close the menu after navigating.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMenuOpen(false);
  }, [pathname]);

  // Let floating buttons (the chat driver) step aside while the menu is open.
  useEffect(() => {
    if (!menuOpen) return;
    document.documentElement.setAttribute("data-site-menu-open", "");
    return () => {
      document.documentElement.removeAttribute("data-site-menu-open");
    };
  }, [menuOpen]);

  const solid = !overlay || scrolled || menuOpen;
  // Once the page scrolls, the bar turns translucent white with AA-compliant brand-deep text.
  const light = scrolled && !menuOpen;

  return (
    <header
      className={`z-40 w-full transition-[background-color,color,box-shadow] duration-300 ${overlay ? "fixed inset-x-0 top-0 h-[63px] sm:h-[69px]" : "sticky top-0 h-[70px] sm:h-[76px]"} ${light ? "bg-white/95 text-brand-deep backdrop-blur-md shadow-[0_1px_0_rgba(21,22,28,0.06),0_4px_16px_rgba(21,22,28,0.06)]" : solid ? "bg-brand text-ink" : "bg-transparent text-white"}`}
    >
      {/* Content sits in a 1160px column (1200px with its side padding), like the hero below it. */}
      <div className="mx-auto flex h-full w-full max-w-[1200px] items-center justify-between gap-2 px-5">
      <StorefrontCobrandLockup
        storefront={activeStorefront}
        light={light}
        homeHref={activeStorefront ? `/s/${activeStorefront.slug}` : "/"}
        ariaLabel={t("nav.home")}
      />
      <nav className="hidden items-center gap-6 text-[14px] font-medium xl:flex">
        {navItems.map((item) => item.type === "menu" ? (
          <NavDropdown key={item.labelKey} label={t(item.labelKey)} links={item.links.map((link) => ({ href: link.href, label: t(link.labelKey) }))} />
        ) : (
          <Link
            key={item.href}
            href={item.href}
            className="rounded-full px-1 py-1 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current"
          >
            {t(item.labelKey)}
          </Link>
        ))}
        <LocalePicker className="text-[14px]" />
        <Link
          href={accountHref}
          className={`flex items-center gap-2 rounded-full px-1 py-1 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current ${account ? "" : "invisible"}`}
        >
          <UserRound size={16} />
          <span className="max-w-[110px] truncate">{accountLabel}</span>
        </Link>
      </nav>
      <div className="flex shrink-0 items-center xl:hidden">
        {/* Phones and tablets: a "Menu" button; Sign in / My account is inside the menu. */}
        <button
          type="button"
          onClick={() => setMenuOpen((open) => !open)}
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          aria-label={menuOpen ? t("nav.closeMenu") : t("nav.openMenu")}
          className={`relative flex h-10 cursor-pointer items-center gap-2 rounded-full px-1 text-[16px] font-medium transition-colors duration-300 before:absolute before:-inset-1 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current ${light ? "text-ink" : solid ? "text-ink" : "text-white"}`}
        >
          <span>{t("nav.menu")}</span>
          {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        </button>
      </div>
      </div>
      <DialogPrimitive.Root open={menuOpen} onOpenChange={setMenuOpen}>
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

              {/* Navigation sections */}
              <div className="flex-1 px-5 py-3">
                <ul className="space-y-1">
                  {navItems.map((item) => item.type === "menu" ? (
                    <li key={item.labelKey} className="pt-2.5 first:pt-1">
                      <p className="pb-1 text-[11.5px] font-bold uppercase tracking-[.12em] text-slate-500">
                        {t(item.labelKey)}
                      </p>
                      <ul className="divide-y divide-slate-100 border-b border-slate-200/80">
                        {item.links.map((link) => (
                          <li key={link.href}>
                            <Link
                              href={link.href}
                              onClick={closeMenu}
                              className="flex min-h-[46px] items-center justify-between gap-3 text-[16px] font-semibold text-plum transition hover:text-brand-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                            >
                              <span>{t(link.labelKey)}</span>
                              <ChevronRight size={17} className="shrink-0 text-slate-400" aria-hidden="true" />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ) : (
                    <li key={item.href} className="border-b border-slate-200/80">
                      <Link
                        href={item.href}
                        onClick={closeMenu}
                        className="flex min-h-[48px] items-center justify-between gap-3 text-[16.5px] font-bold text-plum transition hover:text-brand-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                      >
                        <span>{t(item.labelKey)}</span>
                        <ChevronRight size={17} className="shrink-0 text-brand-deep/75" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Bottom dock: LocalePicker, Sign in, and Check your booking CTA */}
              <div className="mt-auto space-y-3 border-t border-slate-200/80 bg-canvas/70 px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-plum"><LocalePicker /></div>
                  <Link
                    href={accountHref}
                    onClick={closeMenu}
                    className="inline-flex min-h-tap items-center gap-2 rounded-full bg-brand-tint px-4 py-2 text-[15px] font-semibold text-brand-deep transition hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                  >
                    <UserRound size={18} aria-hidden="true" /> {account?.signedIn ? t("nav.myAccount") : t("nav.signIn")}
                  </Link>
                </div>
                <Link
                  href="/booking/manage"
                  onClick={closeMenu}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-brand px-5 py-2.5 text-[15.5px] font-bold text-ink transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
                >
                  <CarFront size={19} aria-hidden="true" /> {t("nav.checkBooking")}
                </Link>
              </div>
            </nav>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </header>
  );
}
