import type { Metadata } from "next";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import { PartnerHubShell } from "@/components/partner-hub/partner-hub-shell";
import { PartnerThemeProvider } from "@/components/partner-hub/partner-theme-provider";
import { requirePartnerForPage } from "@/lib/partner-hub";
import { formatBangkokClock, getPartnerThemeForTime } from "@/lib/partner-theme";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Partner Hub · Waydidi",
  robots: { index: false, follow: false },
};

export default async function PartnerHubLayout({ children }: { children: ReactNode }) {
  const { customer, partner, isApproved } = await requirePartnerForPage("/partner/hub");
  const now = new Date();
  const initialTheme = getPartnerThemeForTime(now);
  const initialClock = formatBangkokClock(now);

  if (!partner || !isApproved) {
    const statusText =
      partner?.status === "pending"
        ? "Your partner application is still under review. We'll email you as soon as it's approved."
        : partner?.status === "paused"
          ? "Your Partner Hub account is currently paused. Please contact Waydidi support."
          : "This account isn't linked to an approved Waydidi Partner Hub profile yet.";

    return (
      <PartnerThemeProvider initialTheme={initialTheme} initialClock={initialClock}>
        <main className="grid min-h-dvh place-items-center px-4 py-12">
          <div className="w-full max-w-md rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] p-7 text-center shadow-[var(--ph-shadow)]">
            <span className="mx-auto grid size-12 place-items-center rounded-full bg-warning-soft text-warning">
              <ShieldAlert size={24} aria-hidden="true" />
            </span>
            <h1 className="mt-4 text-[24px] font-black tracking-[-.02em] text-[var(--ph-text)]">
              Partner Hub access required
            </h1>
            <p className="mt-2 text-[14px] leading-6 text-[var(--ph-text-muted)]">
              Signed in as <strong className="text-[var(--ph-text)]">{customer.email}</strong>. {statusText}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/partners#apply"
                className="inline-flex min-h-tap items-center justify-center rounded-full bg-brand px-6 text-[14px] font-bold text-ink transition hover:bg-brand-hover"
              >
                Become our partner
              </Link>
              <Link
                href="/account"
                className="inline-flex min-h-tap items-center justify-center rounded-full border border-[var(--ph-border)] px-5 text-[14px] font-bold text-[var(--ph-text)]"
              >
                Switch account
              </Link>
            </div>
          </div>
        </main>
      </PartnerThemeProvider>
    );
  }

  return (
    <PartnerThemeProvider initialTheme={initialTheme} initialClock={initialClock}>
      <PartnerHubShell partner={partner}>{children}</PartnerHubShell>
    </PartnerThemeProvider>
  );
}
