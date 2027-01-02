"use client";

import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
} from "lucide-react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { WaydidiLogo } from "@/components/waydidi-logo";
import { usePartnerTheme } from "@/components/partner-hub/partner-theme-provider";

type ResetFieldErrors = Partial<Record<"token" | "newPassword", string>>;

export function PartnerResetPasswordForm({ token }: { token: string }) {
  const { theme } = usePartnerTheme();
  const isLight = theme === "light";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ResetFieldErrors>({});
  const [tokenInvalid, setTokenInvalid] = useState(false);
  const [updated, setUpdated] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !token) return;

    setError("");
    setFieldErrors({});
    setTokenInvalid(false);

    if (newPassword.length < 8) {
      setFieldErrors({ newPassword: "Password must be at least 8 characters." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match. Please enter the same password in both fields.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/partner-hub/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        fieldErrors?: ResetFieldErrors;
      };
      if (!response.ok || !data.ok) {
        const message = data.error ?? "Could not update your password. Please try again.";
        setError(message);
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
        if (response.status === 400 && (!data.fieldErrors || Boolean(data.fieldErrors.token) || /invalid|expired/i.test(message))) {
          setTokenInvalid(true);
        }
        return;
      }
      setUpdated(true);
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
          {!token ? (
            <div role="alert" data-reset-token-missing="true" className="text-center">
              <span className="mx-auto grid size-12 place-items-center rounded-full bg-danger-soft text-danger">
                <AlertCircle size={26} aria-hidden="true" />
              </span>
              <h1 className="mt-4 text-[22px] font-black tracking-[-.02em] text-[var(--ph-text)]">
                Reset link incomplete
              </h1>
              <p className="mt-2 text-[14px] leading-6 text-[var(--ph-text-muted)]">
                This password reset link is missing a valid token or has expired. Request a fresh link to continue.
              </p>
              <Link
                href="/partner/forgot-password"
                className="mt-6 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-[15px] font-bold text-ink transition hover:bg-brand-hover"
              >
                <span>Request a new reset link</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <div className="mt-5">
                <Link
                  href="/partner/sign-in"
                  className="inline-flex items-center gap-1.5 text-[13.5px] font-bold text-[var(--ph-nav-active-text)] hover:underline"
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Back to sign in</span>
                </Link>
              </div>
            </div>
          ) : updated ? (
            <div role="status" aria-live="polite" data-reset-password-success="true" className="text-center">
              <span className="mx-auto grid size-12 place-items-center rounded-full bg-success-soft text-success">
                <CheckCircle2 size={26} aria-hidden="true" />
              </span>
              <h1 className="mt-4 text-[22px] font-black tracking-[-.02em] text-[var(--ph-text)]">
                Password updated
              </h1>
              <p className="mt-2 text-[14px] leading-6 text-[var(--ph-text-muted)]">
                Your password has been updated. All previous sessions have been signed out.
              </p>
              <Link
                href="/partner/sign-in"
                className="mt-6 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-[15px] font-bold text-ink transition hover:bg-brand-hover"
              >
                <span>Sign in with new password</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <>
              <h1 className="text-[24px] font-black tracking-[-.02em] text-[var(--ph-text)]">
                Choose a new password
              </h1>
              <p className="mt-1.5 text-[14px] leading-6 text-[var(--ph-text-muted)]">
                Set a new password for your Partner Hub account. Updating your password signs out older sessions.
              </p>

              <form onSubmit={onSubmit} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="partner-new-password" className="block text-[14px] font-bold text-[var(--ph-text)]">
                    New password
                  </label>
                  <div className="mt-1.5 flex min-h-[48px] items-center rounded-xl border border-[var(--ph-border)] bg-[var(--ph-input-bg)] px-3.5 transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/25">
                    <KeyRound size={18} className="shrink-0 text-[var(--ph-text-muted)]" aria-hidden="true" />
                    <input
                      id="partner-new-password"
                      name="newPassword"
                      type={showNewPassword ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      maxLength={200}
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        if (error) setError("");
                        if (fieldErrors.newPassword) setFieldErrors((prev) => ({ ...prev, newPassword: undefined }));
                      }}
                      disabled={busy}
                      placeholder="Minimum 8 characters"
                      className="min-w-0 flex-1 bg-transparent px-2.5 py-2.5 text-[16px] text-[var(--ph-text)] placeholder:text-[var(--ph-text-muted)]/70 outline-none disabled:cursor-not-allowed"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                      className="grid size-8 shrink-0 place-items-center rounded-lg text-[var(--ph-text-muted)] transition hover:text-[var(--ph-text)]"
                    >
                      {showNewPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                    </button>
                  </div>
                  <p className="mt-1 text-[12px] text-[var(--ph-text-muted)]">Minimum 8 characters.</p>
                  {fieldErrors.newPassword && (
                    <p role="alert" className="mt-1 text-[12.5px] font-semibold text-danger">
                      {fieldErrors.newPassword}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="partner-confirm-password" className="block text-[14px] font-bold text-[var(--ph-text)]">
                    Confirm new password
                  </label>
                  <div className="mt-1.5 flex min-h-[48px] items-center rounded-xl border border-[var(--ph-border)] bg-[var(--ph-input-bg)] px-3.5 transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/25">
                    <KeyRound size={18} className="shrink-0 text-[var(--ph-text-muted)]" aria-hidden="true" />
                    <input
                      id="partner-confirm-password"
                      name="confirmPassword"
                      type={showConfirmPassword ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      maxLength={200}
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (error) setError("");
                      }}
                      disabled={busy}
                      placeholder="Re-enter your new password"
                      className="min-w-0 flex-1 bg-transparent px-2.5 py-2.5 text-[16px] text-[var(--ph-text)] placeholder:text-[var(--ph-text-muted)]/70 outline-none disabled:cursor-not-allowed"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                      className="grid size-8 shrink-0 place-items-center rounded-lg text-[var(--ph-text-muted)] transition hover:text-[var(--ph-text)]"
                    >
                      {showConfirmPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-xl bg-danger-soft px-4 py-3 text-[13.5px] font-semibold leading-5 text-danger"
                  >
                    <p>{error}</p>
                    {tokenInvalid && (
                      <p className="mt-2">
                        <Link href="/partner/forgot-password" className="underline underline-offset-2">
                          Request a new reset link
                        </Link>
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="mt-1 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-[16px] font-bold text-ink transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busy ? (
                    <>
                      <FadeArc className="size-[18px] text-current" aria-hidden="true" />
                      <span>Updating password…</span>
                    </>
                  ) : (
                    <>
                      <span>Update password</span>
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
