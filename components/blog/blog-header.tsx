"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CarFront, ChevronRight, Menu, Search, UserRound, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import { WaydidiLogo } from "@/components/waydidi-logo";

const BLOG_NAV_LINKS = [
  { label: "Airport transfer", href: "/airport-transfer" },
  { label: "Hourly driver", href: "/hourly-driver" },
  { label: "Destinations", href: "/destinations" },
  { label: "Promotions", href: "/promotions" },
  { label: "Blog", href: "/blog" },
  { label: "Help", href: "/help" },
] as const;

type AccountState =
  | { signedIn: false }
  | { signedIn: true; name: string | null; email: string };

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

export function BlogHeader({
  isIndex = false,
}: {
  /** When true (on /blog), tapping mobile search focuses the inline hero search input. */
  isIndex?: boolean;
}) {
  const pathname = usePathname() ?? "/blog";
  const router = useRouter();
  const account = useAccountSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);

  const accountLabel = account?.signedIn ? account.name || "My account" : "Sign in";
  const accountHref = account?.signedIn ? "/account" : "/account/sign-in";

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

  function handleMobileSearchClick() {
    if (isIndex) {
      const target = document.getElementById("blog-search-input");
      if (target instanceof HTMLInputElement) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        target.focus({ preventScroll: true });
        return;
      }
    }
    setSearchOpen((open) => !open);
  }

  function handleSearchSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();
    setSearchOpen(false);
    router.push(trimmed ? `/blog?q=${encodeURIComponent(trimmed)}` : "/blog");
  }

  return (
    <header
      data-blog-header="true"
      className="sticky top-0 z-40 w-full border-b border-[#E5E7EB] bg-white/95 text-ink backdrop-blur-md"
    >
      <div className="mx-auto flex h-[64px] w-full max-w-[1180px] items-center justify-between gap-4 px-4 sm:px-6 lg:h-[76px] lg:px-8">
        <Link
          href="/"
          aria-label="Waydidi home"
          className="inline-flex shrink-0 text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
        >
          <WaydidiLogo className="h-[34px] w-[90px] sm:h-[38px] sm:w-[100px]" />
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-7 text-[14.5px] font-medium text-[#374151] lg:flex"
        >
          {BLOG_NAV_LINKS.map((item) => {
            const active =
              item.href === "/blog"
                ? pathname === "/blog" || pathname.startsWith("/blog/")
                : pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`rounded-md py-1 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep ${
                  active ? "font-semibold text-brand-deep" : "hover:text-brand-deep"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden shrink-0 items-center gap-4 lg:flex">
          <Link
            href="/booking/manage"
            className="rounded-md px-1 py-1 text-[13.5px] font-semibold text-[#374151] transition hover:text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
          >
            Check booking
          </Link>
          <Link
            href="/#booking-search"
            className="inline-flex h-10 items-center justify-center rounded-full bg-brand px-4 text-[13.5px] font-bold text-ink transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
          >
            Book a ride
          </Link>
        </div>

        <div className="flex shrink-0 items-center gap-1 lg:hidden">
          <button
            type="button"
            onClick={handleMobileSearchClick}
            aria-label={searchOpen ? "Close guide search" : "Search travel guides"}
            aria-expanded={!isIndex ? searchOpen : undefined}
            aria-controls={!isIndex ? "blog-header-search" : "blog-search-input"}
            className="grid size-11 cursor-pointer place-items-center rounded-full text-[#374151] transition hover:bg-slate-100 hover:text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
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
            aria-controls="blog-mobile-menu"
            aria-label="Open navigation menu"
            className="grid size-11 cursor-pointer place-items-center rounded-full text-[#374151] transition hover:bg-slate-100 hover:text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
          >
            <Menu size={22} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </div>

      {!isIndex && searchOpen && (
        <div
          id="blog-header-search"
          className="border-t border-[#E5E7EB] bg-[#F8F9FB] lg:hidden"
        >
          <form
            onSubmit={handleSearchSubmit}
            role="search"
            aria-label="Search Waydidi travel guides"
            className="mx-auto flex w-full max-w-[740px] items-center gap-2 px-4 py-3"
          >
            <div className="relative flex-1">
              <Search
                size={17}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9CA3AF]"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Thailand guides, routes, tips…"
                aria-label="Search travel guides"
                className="h-11 w-full rounded-full border border-[#E5E7EB] bg-white pl-10 pr-9 text-[16px] text-[#111827] outline-none transition placeholder:text-[#9CA3AF] focus:border-brand focus:ring-2 focus:ring-brand/20"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-[#6B7280] hover:bg-slate-100"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-brand px-4 text-[14px] font-bold text-ink transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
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
              id="blog-mobile-menu"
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
                  <WaydidiLogo className="h-[36px] w-[96px] min-[360px]:h-[40px] min-[360px]:w-[106px]" />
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
                  {BLOG_NAV_LINKS.map((item) => {
                    const active =
                      item.href === "/blog"
                        ? pathname === "/blog" || pathname.startsWith("/blog/")
                        : pathname === item.href;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => setMenuOpen(false)}
                          aria-current={active ? "page" : undefined}
                          className={`flex min-h-[48px] items-center justify-between gap-3 text-[16px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep ${
                            active ? "text-brand-deep" : "text-plum hover:text-brand-deep"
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

              <div className="mt-auto space-y-2.5 border-t border-slate-200/80 bg-[#F8F9FB] px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4">
                <div className="grid grid-cols-2 gap-2.5">
                  <Link
                    href={accountHref}
                    onClick={() => setMenuOpen(false)}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-[#E5E7EB] bg-white px-4 py-2 text-[14.5px] font-semibold text-[#111827] transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                  >
                    <UserRound size={17} aria-hidden="true" />
                    <span className="truncate">{accountLabel}</span>
                  </Link>
                  <Link
                    href="/booking/manage"
                    onClick={() => setMenuOpen(false)}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#FFF2E2] px-4 py-2 text-[14.5px] font-semibold text-brand-deep transition hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                  >
                    <CarFront size={17} aria-hidden="true" />
                    <span className="truncate">Check booking</span>
                  </Link>
                </div>
                <Link
                  href="/#booking-search"
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-5 py-2.5 text-[15.5px] font-bold text-ink transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
                >
                  <span>Book a ride</span>
                </Link>
              </div>
            </nav>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </header>
  );
}
