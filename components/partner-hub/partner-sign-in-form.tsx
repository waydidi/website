"use client";

import { ArrowRight, Building2, Eye, EyeOff, KeyRound, UserRound } from "lucide-react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { WaydidiLogo } from "@/components/waydidi-logo";
import { usePartnerTheme } from "@/components/partner-hub/partner-theme-provider";

export function PartnerSignInForm({ nextPath }: { nextPath: string }) {
  const { theme } = usePartnerTheme();
  const isLight = theme === "light";

  const [account, setAccount] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/partner-hub/auth/sign-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          account,
          password,
          remember,
          next: nextPath,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        redirectTo?: string;
        error?: string;
      };

      if (!response.ok || !data.ok) {
        setError(data.error ?? "The partner account or password is incorrect.");
        setPassword("");
        return;
      }

      window.location.assign(data.redirectTo || "/partner/hub/bookings");
    } catch {
      setError("Could not reach Waydidi right now. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center px-4 py-10 sm:px-6">
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-x-0 top-0 h-64 ${
          isLight
            ? "bg-gradient-to-b from-brand/14 via-brand/5 to-transparent"
            : "bg-gradient-to-b from-brand/18 via-brand/5 to-transparent"
        }`}
      />

      <div className="relative z-10 w-full max-w-[420px]">
        <div className="mb-6 flex flex-col items-center text-center">
          <Link href="/partners" className="inline-flex items-center gap-2.5">
            <WaydidiLogo className={`h-9 w-auto ${isLight ? "text-brand-deep" : "text-brand"}`} />
          </Link>
          <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--ph-badge-bg)] px-3 py-1 text-[11px] font-black uppercase tracking-wider text-[var(--ph-badge-text)]">
            <Building2 size={13} aria-hidden="true" />
            Business Partner Hub
          </span>
        </div>

        <section className="rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] p-6 shadow-[var(--ph-shadow)] sm:p-8">
          <h1 className="text-[24px] font-black tracking-[-.02em] text-[var(--ph-text)]">
            Partner sign in
          </h1>
          <p className="mt-1.5 text-[14px] leading-6 text-[var(--ph-text-muted)]">
            Sign in with your Waydidi business partner account and password.
          </p>

          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="partner-account" className="block text-[14px] font-bold text-[var(--ph-text)]">
                Account
              </label>
              <div className="mt-1.5 flex min-h-[48px] items-center rounded-xl border border-[var(--ph-border)] bg-[var(--ph-input-bg)] px-3.5 transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/25">
                <UserRound size={18} className="shrink-0 text-[var(--ph-text-muted)]" aria-hidden="true" />
                <input
                  id="partner-account"
                  name="account"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  maxLength={254}
                  value={account}
                  onChange={(e) => {
                    setAccount(e.target.value);
                    if (error) setError("");
                  }}
                  disabled={busy}
                  placeholder="Work email or partner ID"
                  className="min-w-0 flex-1 bg-transparent px-2.5 py-2.5 text-[16px] text-[var(--ph-text)] placeholder:text-[var(--ph-text-muted)]/70 outline-none disabled:cursor-not-allowed"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="partner-password" className="block text-[14px] font-bold text-[var(--ph-text)]">
                  Password
                </label>
                <Link
                  href="/partner/forgot-password"
                  className="text-[13px] font-bold text-[var(--ph-nav-active-text)] hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="mt-1.5 flex min-h-[48px] items-center rounded-xl border border-[var(--ph-border)] bg-[var(--ph-input-bg)] px-3.5 transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/25">
                <KeyRound size={18} className="shrink-0 text-[var(--ph-text-muted)]" aria-hidden="true" />
                <input
                  id="partner-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  maxLength={200}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError("");
                  }}
                  disabled={busy}
                  placeholder="Enter your password"
                  className="min-w-0 flex-1 bg-transparent px-2.5 py-2.5 text-[16px] text-[var(--ph-text)] placeholder:text-[var(--ph-text-muted)]/70 outline-none disabled:cursor-not-allowed"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="grid size-8 shrink-0 place-items-center rounded-lg text-[var(--ph-text-muted)] transition hover:text-[var(--ph-text)]"
                >
                  {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                </button>
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 pt-0.5 text-[14px] font-semibold text-[var(--ph-text-muted)]">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                disabled={busy}
                className="size-4 accent-brand"
              />
              <span>Stay signed in for 30 days</span>
            </label>

            {error && (
              <p
                role="alert"
                className="rounded-xl bg-danger-soft px-4 py-3 text-[13.5px] font-semibold leading-5 text-danger"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="mt-1 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-[16px] font-bold text-ink transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? (
                <>
                  <FadeArc className="size-[18px] text-current" aria-hidden="true" />
                  <span>Signing in…</span>
                </>
              ) : (
                <>
                  <span>Sign in</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          <div className="mt-6 border-t border-[var(--ph-border)] pt-5 text-center text-[13.5px] text-[var(--ph-text-muted)]">
            <p>
              Not a business partner yet?{" "}
              <Link href="/partners#apply" className="font-bold text-[var(--ph-nav-active-text)] hover:underline">
                Become our partner
              </Link>
            </p>
            <p className="mt-2 text-[12.5px]">
              Booking a personal trip?{" "}
              <Link href="/account/sign-in" className="font-semibold text-[var(--ph-text)] hover:underline">
                Customer sign in
              </Link>
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
