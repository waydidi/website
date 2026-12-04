import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PartnerSignInForm } from "@/components/partner-hub/partner-sign-in-form";
import { PartnerThemeProvider } from "@/components/partner-hub/partner-theme-provider";
import { currentPartnerSession } from "@/lib/partner-hub-auth";
import { safePartnerNextPath } from "@/lib/partner-hub-auth-rules";
import { formatBangkokClock, getPartnerThemeForTime } from "@/lib/partner-theme";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Business Partner Sign In · Waydidi",
  robots: { index: false, follow: false },
};

export default async function PartnerSignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const nextPath = safePartnerNextPath(next);

  const session = await currentPartnerSession();
  if (session && session.partner.status === "approved") {
    redirect(nextPath);
  }

  const now = new Date();
  const initialTheme = getPartnerThemeForTime(now);
  const initialClock = formatBangkokClock(now);

  return (
    <PartnerThemeProvider initialTheme={initialTheme} initialClock={initialClock}>
      <PartnerSignInForm nextPath={nextPath} />
    </PartnerThemeProvider>
  );
}
