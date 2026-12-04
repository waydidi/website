"use client";

import Link from "next/link";
import { CarFront, ChevronRight, Menu, UserRound, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { NavDropdown, navItems } from "@/components/home/nav";
import { useI18n } from "@/components/i18n-provider";
import { LocalePicker } from "@/components/locale-picker";
import { WaydidiLogo } from "@/components/waydidi-logo";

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

/**
 * Site-wide header. `overlay` floats it (fixed) over an orange hero and only
 * paints the background once the page scrolls; otherwise it is sticky and
 * always orange. Labels are translated on pages wrapped in I18nProvider and
 * fall back to English elsewhere.
 */
export function SiteHeader({ overlay = false }: { overlay?: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const account = useAccount();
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
      <div className="mx-auto flex h-full w-full max-w-[1200px] items-center justify-between px-5">
      <Link href="/" className={`inline-flex shrink-0 transition-colors duration-300 ${light ? "text-brand" : "text-white"}`} aria-label={t("nav.home")}>
        {/* Explicit widths (logo is 810:308): Safari collapses a width-less
            mask span to 0px when its container is allowed to shrink. */}
        <WaydidiLogo className="h-[38px] w-[100px] min-[360px]:h-[50px] min-[360px]:w-[132px] sm:h-[43px] sm:w-[112px]" />
      </Link>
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
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 duration-200 motion-reduce:animate-none xl:hidden" />
          <DialogPrimitive.Content className="fixed inset-y-0 right-0 z-50 flex w-[82vw] max-w-[340px] flex-col overflow-y-auto bg-white text-plum shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-right data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right duration-300 motion-reduce:animate-none xl:hidden">
            <DialogPrimitive.Title className="sr-only">
              {t("nav.mobileNav")}
            </DialogPrimitive.Title>
            <nav
              id="mobile-menu"
              aria-label={t("nav.mobileNav")}
              className="flex min-h-full flex-col"
            >
              <div className="flex justify-end px-5 pt-[calc(1rem+env(safe-area-inset-top))]">
                <DialogPrimitive.Close asChild>
                  <button
                    type="button"
                    className="inline-flex min-h-tap cursor-pointer items-center gap-1 rounded-full px-3 text-[17px] font-semibold text-brand-deep transition hover:bg-brand-tint/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                  >
                    Hide <ChevronRight size={22} strokeWidth={2.25} aria-hidden="true" />
                  </button>
                </DialogPrimitive.Close>
              </div>
              <div className="px-5 pt-3 text-plum"><LocalePicker /></div>
              <ul className="px-5 pt-5">
                {navItems.map((item) => item.type === "menu" ? (
                  <li key={item.labelKey} className="mb-4">
                    <p className="text-[15px] font-medium text-slate-600">{t(item.labelKey)}</p>
                    <ul className="mt-2 border-l-[1.5px] border-slate-200 pl-5">
                      {item.links.map((link) => (
                        <li key={link.href}>
                          <Link
                            href={link.href}
                            onClick={closeMenu}
                            className="flex min-h-tap items-center text-[17px] font-semibold text-brand-deep hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                          >
                            {t(link.labelKey)}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </li>
                ) : (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={closeMenu}
                      className="flex min-h-tap items-center text-[17px] font-semibold text-brand-deep hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                    >
                      {t(item.labelKey)}
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mt-auto grid justify-items-start gap-3 px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-8">
                <Link
                  href={accountHref}
                  onClick={closeMenu}
                  className="inline-flex min-h-tap items-center gap-2 rounded-full bg-brand-tint px-5 py-2.5 text-[16px] font-semibold text-brand-deep transition hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                >
                  <UserRound size={20} aria-hidden="true" /> {account?.signedIn ? t("nav.myAccount") : t("nav.signIn")}
                </Link>
                <Link
                  href="/booking/manage"
                  onClick={closeMenu}
                  className="inline-flex min-h-tap items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-[16px] font-bold text-ink transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
                >
                  <CarFront size={20} aria-hidden="true" /> {t("nav.checkBooking")}
                </Link>
              </div>
            </nav>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </header>
  );
}
