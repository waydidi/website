"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { Menu, X } from "lucide-react";
import { WaydidiLogo } from "@/components/waydidi-logo";

const PORTAL_TABS = [
  { href: "/account/trips", label: "My trips" },
  { href: "/account/coupons", label: "My coupons" },
  { href: "/account", label: "Account" },
] as const;

function isTabActive(pathname: string, href: string) {
  if (href === "/account/trips") return pathname === "/account/trips" || pathname.startsWith("/account/trips/");
  if (href === "/account/coupons") return pathname === "/account/coupons" || pathname.startsWith("/account/coupons/");
  return (
    pathname === "/account" ||
    (!pathname.startsWith("/account/trips") && !pathname.startsWith("/account/coupons"))
  );
}

export function AccountNav() {
  const pathname = usePathname() ?? "/account";
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMenuOpen(false);
  }, [pathname]);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/account/session", { method: "DELETE" });
    } finally {
      window.location.assign("/");
    }
  }

  return (
    <>
      <header className="sticky top-0 z-40 h-16 w-full border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex h-full w-full max-w-[1040px] items-center justify-between gap-4 px-5">
          <Link
            href="/"
            aria-label="Waydidi home"
            className="inline-flex shrink-0 text-brand transition-opacity hover:opacity-90"
          >
            <WaydidiLogo className="h-[34px] w-[90px] sm:h-[38px] sm:w-[100px]" />
          </Link>

          <nav aria-label="Account" className="hidden items-center gap-1 md:flex">
            {PORTAL_TABS.map((item) => {
              const active = isTabActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-full px-4 py-2 text-[14px] transition ${
                    active
                      ? "bg-brand-tint font-bold text-brand-deep"
                      : "font-semibold text-slate-600 hover:bg-slate-100 hover:text-plum"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-expanded={menuOpen}
            aria-haspopup="dialog"
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full px-3 py-2 text-[15px] font-bold text-plum transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
          >
            <span>Menu</span>
            <Menu size={20} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
      </header>

      <DialogPrimitive.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-[80] bg-black/45 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <DialogPrimitive.Content className="fixed inset-x-0 bottom-0 z-[81] flex max-h-[85dvh] flex-col rounded-t-[24px] bg-white text-plum shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom sm:inset-x-auto sm:left-1/2 sm:w-[460px] sm:-translate-x-1/2">
            <div className="mx-auto mt-3 h-1 w-11 rounded-full bg-slate-300/90" aria-hidden="true" />
            <div className="flex items-center justify-between px-6 pt-4">
              <DialogPrimitive.Title className="text-[24px] font-bold tracking-[-.02em] text-plum">
                Customer
              </DialogPrimitive.Title>
              <DialogPrimitive.Close
                aria-label="Close"
                className="grid size-10 cursor-pointer place-items-center rounded-full bg-brand-tint text-brand-deep transition hover:bg-orange-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
              >
                <X size={19} strokeWidth={2.4} />
              </DialogPrimitive.Close>
            </div>
            <DialogPrimitive.Description className="sr-only">
              Navigate between My trips, My coupons, Account settings, or log out.
            </DialogPrimitive.Description>

            <nav
              aria-label="Customer menu"
              className="mt-4 divide-y divide-slate-200/80 px-6 pb-[max(24px,env(safe-area-inset-bottom))]"
            >
              {PORTAL_TABS.map((item) => {
                const active = isTabActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-[56px] items-center justify-between py-4 text-[17px] font-semibold transition ${
                      active ? "text-brand-deep" : "text-plum hover:text-brand-deep"
                    }`}
                  >
                    <span>{item.label}</span>
                    {active ? <span className="size-2 rounded-full bg-brand" aria-hidden="true" /> : null}
                  </Link>
                );
              })}
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="flex min-h-[56px] w-full cursor-pointer items-center py-4 text-left text-[17px] font-semibold text-plum transition hover:text-brand-deep disabled:opacity-60"
              >
                {loggingOut ? "Logging out…" : "Log out"}
              </button>
            </nav>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
