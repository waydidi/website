import type { Metadata } from "next";
import { env } from "cloudflare:workers";
import { BindLineClient } from "@/components/driver/bind-line-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Connect Driver LINE Account | Waydidi",
  robots: { index: false, follow: false },
};

export default function DriverBindLinePage() {
  const runtimeEnv = env as unknown as Record<string, string | undefined>;
  const liffId =
    runtimeEnv.NEXT_PUBLIC_LINE_DRIVER_LIFF_ID ||
    runtimeEnv.LINE_DRIVER_LIFF_ID ||
    runtimeEnv.NEXT_PUBLIC_LIFF_ID ||
    runtimeEnv.LINE_LIFF_ID ||
    process.env.NEXT_PUBLIC_LINE_DRIVER_LIFF_ID ||
    process.env.NEXT_PUBLIC_LIFF_ID ||
    "";

  return (
    <div lang="th">
      <BindLineClient liffId={liffId} />
    </div>
  );
}
