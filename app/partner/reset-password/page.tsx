import type { Metadata } from "next";
import { PartnerResetPasswordForm } from "@/components/partner-hub/partner-reset-password-form";
import { PartnerThemeProvider } from "@/components/partner-hub/partner-theme-provider";
import { formatBangkokClock, getPartnerThemeForTime } from "@/lib/partner-theme";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Choose New Partner Password · Waydidi",
  robots: { index: false, follow: false },
};

export default async function PartnerResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  const cleanToken = typeof token === "string" ? token.trim() : "";

  const now = new Date();
  const initialTheme = getPartnerThemeForTime(now);
  const initialClock = formatBangkokClock(now);

  return (
    <PartnerThemeProvider initialTheme={initialTheme} initialClock={initialClock}>
      <PartnerResetPasswordForm token={cleanToken} />
    </PartnerThemeProvider>
  );
}
