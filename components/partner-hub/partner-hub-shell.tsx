"use client";

import {
  Building2,
  CalendarClock,
  History,
  Link2,
  Menu,
  Moon,
  Settings,
  Store,
  Sun,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { PartnerSignOutButton } from "@/components/partner-hub/partner-sign-out-button";
import { WaydidiLogo } from "@/components/waydidi-logo";
import type { PartnerMeDto } from "@/lib/partner-hub";
import { usePartnerTheme } from "./partner-theme-provider";

const NAV_ITEMS = [
  { href: "/partner/hub/bookings", label: "My bookings", mobileLabel: "Bookings", Icon: CalendarClock },
  { href: "/partner/hub/commission", label: "Commission", mobileLabel: "Earned", Icon: Wallet },
  { href: "/partner/hub/tools", label: "Tools & Kit", mobileLabel: "Tools", Icon: Link2 },
  { href: "/partner/hub/history", label: "History", mobileLabel: "History", Icon: History },
  { href: "/partner/hub/settings", label: "Setting", mobileLabel: "Settings", Icon: Settings },
] as const;

export function PartnerHubShell({
  partner,
  children,
}: {
  partner: PartnerMeDto;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "/partner/hub/bookings";
  const { theme, bkkClock } = usePartnerTheme();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const CategoryIcon = partner.category === "hotel" ? Building2 : Store;
  const categoryLabel = partner.category === "hotel" ? "Hotel" : "Store";
  const isLight = theme === "light";

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between gap-6">
      <div>
        <div className="flex items-center justify-between gap-2 px-1">
          <Link href="/partner/hub/bookings" className="inline-flex items-center gap-2.5">
            <WaydidiLogo className={`h-7 w-auto ${isLight ? "text-brand-deep" : "text-brand"}`} />
            <span className="rounded-full bg-[var(--ph-badge-bg)] px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-[var(--ph-badge-text)]">
              Partner Hub
            </span>
          </Link>
        </div>

        {/* Partner summary card */}
        <div className="mt-5 rounded-2xl border border-[var(--ph-border)] bg-[var(--ph-surface-subtle)] p-3.5">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand text-ink">
              <CategoryIcon size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[14px] font-bold text-[var(--ph-text)]">{partner.businessName}</p>
              <p className="text-[12px] text-[var(--ph-text-muted)]">
                {categoryLabel} · {partner.commissionPercent}% commission
              </p>
            </div>
          </div>
          <div className="mt-2.5 flex items-center justify-between rounded-lg bg-[var(--ph-surface)] px-2.5 py-1.5 text-[12px]">
            <span className="text-[var(--ph-text-muted)]">Code</span>
            <code className="font-mono font-bold text-[var(--ph-nav-active-text)]">{partner.referralCode}</code>
          </div>
        </div>

        {/* Primary sidebar tabs */}
        <nav aria-label="Partner Hub navigation" className="mt-5 grid gap-1.5">
          {NAV_ITEMS.map(({ href, label, Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setDrawerOpen(false)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-tap items-center gap-3 rounded-xl px-3.5 text-[15px] font-bold transition ${
                  active
                    ? "bg-[var(--ph-nav-active-bg)] text-[var(--ph-nav-active-text)]"
                    : "text-[var(--ph-text-muted)] hover:bg-[var(--ph-surface-subtle)] hover:text-[var(--ph-text)]"
                }`}
              >
                <Icon size={19} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Footer metadata: fixed automatic theme schedule (read-only, no toggle) */}
      <div className="space-y-2.5 border-t border-[var(--ph-border)] pt-4">
        <div
          aria-label="Automatic theme schedule"
          className="flex items-center justify-between gap-2 rounded-xl border border-[var(--ph-border)] bg-[var(--ph-surface-subtle)] px-3 py-2.5 text-[12px]"
        >
          <span className="inline-flex items-center gap-2 font-bold text-[var(--ph-text)]">
            {isLight ? (
              <Sun size={15} className="text-brand-deep" aria-hidden="true" />
            ) : (
              <Moon size={15} className="text-brand" aria-hidden="true" />
            )}
            {isLight ? "Light mode" : "Dark mode"}
          </span>
          <span className="tabular-nums text-[var(--ph-text-muted)]">
            {bkkClock} ICT
          </span>
        </div>
        <p className="px-1 text-[11px] leading-4 text-[var(--ph-text-muted)]">
          Auto schedule (Bangkok): 06:01–18:00 Light · 18:01–06:00 Dark
        </p>
        <PartnerSignOutButton />
      </div>
    </div>
  );

  return (
    <div className="mx-auto flex min-h-dvh max-w-[1440px] flex-col lg:flex-row">
      {/* Desktop persistent left sidebar */}
      <aside className="hidden w-72 shrink-0 border-r border-[var(--ph-border)] bg-[var(--ph-sidebar)] p-5 lg:block">
        <div className="sticky top-5 h-[calc(100dvh-2.5rem)]">{sidebarContent}</div>
      </aside>

      {/* Mobile sticky top bar */}
      <header className="sticky top-0 z-40 flex min-h-[60px] items-center justify-between gap-3 border-b border-[var(--ph-border)] bg-[var(--ph-sidebar)] px-4 lg:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open Partner Hub menu"
            className="grid size-tap place-items-center rounded-xl text-[var(--ph-text)] hover:bg-[var(--ph-surface-subtle)]"
          >
            <Menu size={22} aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <p className="truncate text-[15px] font-black text-[var(--ph-text)]">{partner.businessName}</p>
            <p className="text-[11px] font-semibold text-[var(--ph-text-muted)]">
              Partner Hub · {categoryLabel}
            </p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--ph-border)] bg-[var(--ph-surface-subtle)] px-2.5 py-1 text-[11px] font-bold text-[var(--ph-text)]">
          {isLight ? (
            <Sun size={13} className="text-brand-deep" aria-hidden="true" />
          ) : (
            <Moon size={13} className="text-brand" aria-hidden="true" />
          )}
          <span className="tabular-nums">{bkkClock}</span>
        </span>
      </header>

      {/* Mobile slide-over sidebar drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Partner Hub menu">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
          />
          <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-[var(--ph-border)] bg-[var(--ph-sidebar)] p-5 shadow-xl">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close Partner Hub menu"
              className="absolute right-3 top-3 grid size-tap place-items-center rounded-full text-[var(--ph-text-muted)] hover:bg-[var(--ph-surface-subtle)]"
            >
              <X size={20} aria-hidden="true" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main workspace content */}
      <main className="min-w-0 flex-1 px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-12 lg:pt-8">
        <div className="mx-auto max-w-[1040px]">{children}</div>
      </main>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Partner Hub mobile tabs"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-[var(--ph-border)] bg-[var(--ph-sidebar)] pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {NAV_ITEMS.map(({ href, label, mobileLabel, Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              aria-label={label}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 text-[10.5px] font-bold transition ${
                active ? "text-[var(--ph-nav-active-text)]" : "text-[var(--ph-text-muted)]"
              }`}
            >
              <Icon size={18} aria-hidden="true" />
              <span className="truncate">{mobileLabel}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
