"use client";

import { LogOut } from "lucide-react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import { useState } from "react";

export function PartnerSignOutButton({
  label = "Sign out",
  variant = "sidebar",
}: {
  label?: string;
  variant?: "sidebar" | "pill";
}) {
  const [busy, setBusy] = useState(false);

  async function handleSignOut() {
    if (busy) return;
    setBusy(true);
    try {
      await fetch("/api/partner-hub/auth/sign-out", { method: "POST" });
    } catch {
      // Redirect even if network hiccups so user can sign in cleanly.
    } finally {
      window.location.assign("/partner/sign-in");
    }
  }

  if (variant === "pill") {
    return (
      <button
        type="button"
        onClick={handleSignOut}
        disabled={busy}
        className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full border border-[var(--ph-border)] px-5 text-[14px] font-bold text-[var(--ph-text)] transition hover:bg-[var(--ph-surface-subtle)] disabled:opacity-60"
      >
        {busy ? <FadeArc className="size-[15px]" aria-hidden="true" /> : <LogOut size={15} aria-hidden="true" />}
        <span>{busy ? "Signing out…" : label}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleSignOut}
      disabled={busy}
      className="flex min-h-tap w-full items-center justify-between rounded-xl px-3 text-[13px] font-semibold text-[var(--ph-text-muted)] transition hover:bg-[var(--ph-surface-subtle)] hover:text-[var(--ph-text)] disabled:opacity-60"
    >
      <span>{busy ? "Signing out…" : label}</span>
      {busy ? <FadeArc className="size-3.5" aria-hidden="true" /> : <LogOut size={14} aria-hidden="true" />}
    </button>
  );
}
