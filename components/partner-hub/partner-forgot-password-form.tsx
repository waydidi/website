"use client";

import { ArrowLeft, ArrowRight, Building2, CheckCircle2, UserRound } from "lucide-react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { WaydidiLogo } from "@/components/waydidi-logo";
import { usePartnerTheme } from "@/components/partner-hub/partner-theme-provider";
import { useTurnstile } from "@/components/use-turnstile";

const DEFAULT_CONFIRMATION =
  "If an approved Partner Hub account matches those details, we've sent a password reset link.";

export function PartnerForgotPasswordForm() {
  const { theme } = usePartnerTheme();
  const isLight = theme === "light";
  const turnstile = useTurnstile("partner-hub-forgot");

  const [account, setAccount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const trimmed = account.trim();
    if (trimmed.length < 3) {
      setError("Enter your work email or partner ID.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const turnstileToken = await turnstile.getToken();
      const response = await fetch("/api/partner-hub/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          account: trimmed,
          ...(turnstileToken ? { turnstileToken } : {}),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (!response.ok || !data.ok) {
        setError(data.error ?? "Could not process your reset request right now. Please try again.");
        return;
      }
      setSubmittedMessage(data.message || DEFAULT_CONFIRMATION);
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
          {submittedMessage ? (
            <div role="status" aria-live="polite" data-forgot-password-sent="true" className="text-center">
              <span className="mx-auto grid size-12 place-items-center rounded-full bg-success-soft text-success">
                <CheckCircle2 size={26} aria-hidden="true" />
              </span>
              <h1 className="mt-4 text-[22px] font-black tracking-[-.02em] text-[var(--ph-text)]">
                Check your inbox
              </h1>
              <p className="mt-2 text-[14px] leading-6 text-[var(--ph-text-muted)]">{submittedMessage}</p>
              <Link
                href="/partner/sign-in"
                className="mt-6 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-[15px] font-bold text-ink transition hover:bg-brand-hover"
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>Back to sign in</span>
              </Link>
            </div>
          ) : (
            <>
              <h1 className="text-[24px] font-black tracking-[-.02em] text-[var(--ph-text)]">
                Reset your password
              </h1>
              <p className="mt-1.5 text-[14px] leading-6 text-[var(--ph-text-muted)]">
                Enter your work email or partner ID and we&apos;ll send a link to set a new password.
              </p>

              <form onSubmit={onSubmit} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="partner-forgot-account" className="block text-[14px] font-bold text-[var(--ph-text)]">
                    Work email or partner ID
                  </label>
                  <div className="mt-1.5 flex min-h-[48px] items-center rounded-xl border border-[var(--ph-border)] bg-[var(--ph-input-bg)] px-3.5 transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/25">
                    <UserRound size={18} className="shrink-0 text-[var(--ph-text-muted)]" aria-hidden="true" />
                    <input
                      id="partner-forgot-account"
                      name="account"
                      type="text"
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      required
                      minLength={3}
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

                {turnstile.widget}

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
                      <span>Sending reset link…</span>
                    </>
                  ) : (
                    <>
                      <span>Send reset link</span>
                      <ArrowRight size={17} aria-hidden="true" />
                    </>
                  )}
                </button>
              </form>

              <div className="mt-6 border-t border-[var(--ph-border)] pt-5 text-center text-[13.5px] text-[var(--ph-text-muted)]">
                <Link
                  href="/partner/sign-in"
                  className="inline-flex items-center gap-1.5 font-bold text-[var(--ph-nav-active-text)] hover:underline"
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Back to sign in</span>
                </Link>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
