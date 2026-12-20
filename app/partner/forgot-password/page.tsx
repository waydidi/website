import type { Metadata } from "next";
import { PartnerForgotPasswordForm } from "@/components/partner-hub/partner-forgot-password-form";
import { PartnerThemeProvider } from "@/components/partner-hub/partner-theme-provider";
import { formatBangkokClock, getPartnerThemeForTime } from "@/lib/partner-theme";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Forgot Partner Password · Waydidi",
  robots: { index: false, follow: false },
};

export default function PartnerForgotPasswordPage() {
  const now = new Date();
  const initialTheme = getPartnerThemeForTime(now);
  const initialClock = formatBangkokClock(now);

  return (
    <PartnerThemeProvider initialTheme={initialTheme} initialClock={initialClock}>
      <PartnerForgotPasswordForm />
    </PartnerThemeProvider>
  );
}
