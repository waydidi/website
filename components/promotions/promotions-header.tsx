"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CarFront, ChevronRight, Menu, Search, UserRound, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import { WaydidiLogo } from "@/components/waydidi-logo";

export const PROMOTIONS_SEARCH_EVENT = "waydidi:promo-search";

const PROMO_NAV_LINKS = [
  { label: "Airport transfer", href: "/airport-transfer" },
  { label: "Hourly driver", href: "/hourly-driver" },
  { label: "Destinations", href: "/destinations" },
  { label: "Promotions", href: "/promotions" },
  { label: "Partners", href: "/partners" },
  { label: "Blog", href: "/blog" },
  { label: "Help", href: "/help" },
] as const;

type AccountState = { signedIn: false } | { signedIn: true; name: string | null; email: string };

function useAccountSession() {
  const [account, setAccount] = useState<AccountState | null>(null);
  useEffect(() => {
    let active = true;
    fetch("/api/account/session", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { signedIn: false }))
      .then((data: AccountState) => {
        if (active) setAccount(data);
      })
      .catch(() => {
        if (active) setAccount({ signedIn: false });
      });
    return () => {
      active = false;
    };
  }, []);
  return account;
}

export function PromotionsHeader({
  initialQuery = "",
  liveFilter = false,
}: {
  initialQuery?: string;
  /** When true (on /promotions hub), typing filters promo codes & campaigns live in addition to URL sync. */
  liveFilter?: boolean;
}) {
  const pathname = usePathname() ?? "/promotions";
  const router = useRouter();
  const account = useAccountSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(Boolean(initialQuery));
  const [query, setQuery] = useState(initialQuery);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const accountLabel = account?.signedIn ? account.name || "My account" : "Sign in";
  const accountHref = account?.signedIn ? "/account" : "/account/sign-in";

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setQuery(initialQuery);
    if (initialQuery) setSearchOpen(true);
  }, [initialQuery]);

  useEffect(() => {
    if (!menuOpen) return;
    document.documentElement.setAttribute("data-site-menu-open", "");
    return () => {
      document.documentElement.removeAttribute("data-site-menu-open");
    };
  }, [menuOpen]);

  useEffect(() => {
    if (searchOpen) {
      window.requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [searchOpen]);

  useEffect(() => {
    if (!liveFilter) return;
    const onExternalClear = (event: Event) => {
      const detail = (event as CustomEvent<{ query?: string; source?: string }>).detail;
      if (detail?.source === "board") {
        setQuery(detail.query ?? "");
      }
    };
    window.addEventListener(PROMOTIONS_SEARCH_EVENT, onExternalClear);
    return () => window.removeEventListener(PROMOTIONS_SEARCH_EVENT, onExternalClear);
  }, [liveFilter]);

  function broadcastQuery(next: string) {
    setQuery(next);
    if (liveFilter) {
      window.dispatchEvent(
        new CustomEvent(PROMOTIONS_SEARCH_EVENT, {
          detail: { query: next, source: "header" },
        }),
      );
    }
  }

  function handleSearchSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();
    if (liveFilter) {
      broadcastQuery(trimmed);
      const target = trimmed ? `/promotions?q=${encodeURIComponent(trimmed)}` : "/promotions";
      router.replace(target, { scroll: false });
      return;
    }
    router.push(trimmed ? `/promotions?q=${encodeURIComponent(trimmed)}` : "/promotions");
  }

  return (
    <header
      data-promotions-header="true"
      className="sticky top-0 z-40 w-full border-b border-[#DEE2E4] bg-white text-ink"
    >
      <div className="mx-auto flex h-[72px] w-full max-w-[1160px] items-center justify-between gap-4 px-5 lg:h-[81px]">
        <Link
          href="/"
          aria-label="Waydidi home"
          className="inline-flex shrink-0 text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
        >
          <WaydidiLogo className="h-[38px] w-[100px] sm:h-[42px] sm:w-[112px]" />
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-7 text-[15px] font-medium text-[#3D4245] lg:flex"
        >
          {PROMO_NAV_LINKS.map((item) => {
            const active =
              item.href === "/promotions"
                ? pathname === "/promotions" || pathname.startsWith("/promotions/")
                : pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`rounded-md py-1 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep ${
                  active
                    ? "font-semibold text-brand-deep"
                    : "hover:text-brand-deep"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setSearchOpen((open) => !open)}
            aria-label={searchOpen ? "Close promotion search" : "Search promotions"}
            aria-expanded={searchOpen}
            aria-controls="promotions-header-search"
            className="grid min-h-11 min-w-11 cursor-pointer place-items-center rounded-full text-[#3D4245] transition hover:bg-slate-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
          >
            {searchOpen ? (
              <X size={20} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Search size={20} strokeWidth={2} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-expanded={menuOpen}
            aria-controls="promotions-mobile-menu"
            aria-label="Open navigation menu"
            className="grid min-h-11 min-w-11 cursor-pointer place-items-center rounded-full text-[#3D4245] transition hover:bg-slate-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep lg:hidden"
          >
            <Menu size={22} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </div>

      {searchOpen && (
        <div
          id="promotions-header-search"
          className="border-t border-[#ECEFF1] bg-[#FAFBFC]"
        >
          <form
            onSubmit={handleSearchSubmit}
            role="search"
            aria-label="Search Waydidi promo codes and campaigns"
            className="mx-auto flex w-full max-w-[960px] items-center gap-2 px-4 py-3 sm:px-6"
          >
            <div className="relative flex-1">
              <Search
                size={17}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={query}
                onChange={(e) => broadcastQuery(e.target.value)}
                placeholder="Search promo code, discount, or campaign…"
                aria-label="Search promo code, discount, or campaign"
                className="min-h-11 w-full rounded-full border border-[#DEE2E4] bg-white pl-10 pr-10 text-sm text-ink outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/20"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    broadcastQuery("");
                    if (liveFilter) router.replace("/promotions", { scroll: false });
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-ink"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-brand px-5 text-sm font-bold text-ink transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
            >
              Search
            </button>
          </form>
        </div>
      )}

      <DialogPrimitive.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] duration-[400ms] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 motion-reduce:animate-none lg:hidden" />
          <DialogPrimitive.Content
            data-mobile-menu-sheet="top"
            className="mobile-menu-top-sheet fixed inset-x-0 top-0 z-50 flex h-[100dvh] max-h-[100dvh] w-full flex-col overflow-y-auto bg-white text-plum shadow-2xl outline-none motion-reduce:animate-none lg:hidden"
          >
            <DialogPrimitive.Title className="sr-only">
              Mobile navigation
            </DialogPrimitive.Title>
            <nav
              id="promotions-mobile-menu"
              aria-label="Mobile navigation"
              className="flex min-h-full flex-col"
            >
              <div className="flex items-center justify-between border-b border-slate-200/80 px-5 pb-3.5 pt-[calc(0.9rem+env(safe-area-inset-top))]">
                <Link
                  href="/"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Waydidi home"
                  className="inline-flex shrink-0 text-brand"
                >
                  <WaydidiLogo className="h-[38px] w-[100px] min-[360px]:h-[42px] min-[360px]:w-[112px]" />
                </Link>
                <DialogPrimitive.Close asChild>
                  <button
                    type="button"
                    aria-label="Close navigation menu"
                    className="grid size-11 cursor-pointer place-items-center rounded-full text-plum transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                  >
                    <X size={24} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                </DialogPrimitive.Close>
              </div>

              <div className="flex-1 px-5 py-3">
                <ul className="divide-y divide-slate-100 border-b border-slate-200/80">
                  {PROMO_NAV_LINKS.map((item) => {
                    const active =
                      item.href === "/promotions"
                        ? pathname === "/promotions" || pathname.startsWith("/promotions/")
                        : pathname === item.href;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => setMenuOpen(false)}
                          aria-current={active ? "page" : undefined}
                          className={`flex min-h-[48px] items-center justify-between gap-3 text-[16px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep ${
                            active
                              ? "text-brand-deep"
                              : "text-plum hover:text-brand-deep"
                          }`}
                        >
                          <span>{item.label}</span>
                          <ChevronRight
                            size={17}
                            className={`shrink-0 ${active ? "text-brand-deep" : "text-slate-400"}`}
                            aria-hidden="true"
                          />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="mt-auto space-y-3 border-t border-slate-200/80 bg-canvas/70 px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4">
                <Link
                  href={accountHref}
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex min-h-tap w-full items-center justify-center gap-2 rounded-full bg-brand-tint px-4 py-2.5 text-[15px] font-semibold text-brand-deep transition hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                >
                  <UserRound size={18} aria-hidden="true" />
                  <span>{accountLabel}</span>
                </Link>
                <Link
                  href="/booking/manage"
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-brand px-5 py-2.5 text-[15.5px] font-bold text-ink transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
                >
                  <CarFront size={19} aria-hidden="true" />
                  <span>Check your booking</span>
                </Link>
              </div>
            </nav>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </header>
  );
}
