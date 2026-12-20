"use client";

import Image from "next/image";
import { ArrowLeft, X } from "lucide-react";
import { FormEvent, useState } from "react";
import { useTurnstile } from "@/components/use-turnstile";
import {
  destinationCityPhoto,
  formatAccountGateDestination,
} from "@/lib/destination-city-photo";

function GoogleGIcon() {
  return (
    <svg viewBox="0 0 48 48" className="size-5 shrink-0" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

function safeCurrentNextPath(): string {
  if (typeof window === "undefined") return "/";
  const candidate = `${window.location.pathname}${window.location.search}`;
  return candidate.startsWith("/") &&
    !candidate.startsWith("//") &&
    !candidate.startsWith("/\\")
    ? candidate
    : "/";
}

type EmailMode = "login" | "signup" | null;

export function AccountGateStep({
  serviceType,
  pickup,
  dropoff,
  bookedHours,
  onBeforeGoogleOAuth,
  onSignedIn,
  onChangeDestination,
}: {
  serviceType: "transfer" | "hourly";
  pickup: string;
  dropoff: string;
  bookedHours: number;
  onBeforeGoogleOAuth: () => void;
  onSignedIn: () => Promise<void> | void;
  onChangeDestination: () => void;
}) {
  const [emailMode, setEmailMode] = useState<EmailMode>(null);
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const turnstile = useTurnstile("sign_in", { visible: true });

  const destinationSummary = formatAccountGateDestination({
    serviceType,
    pickup,
    dropoff,
    bookedHours,
  });
  const photoSource = destinationCityPhoto(
    serviceType === "hourly" ? dropoff.trim() || pickup : dropoff || pickup,
  );

  function toggleEmailMode(mode: Exclude<EmailMode, null>) {
    setError("");
    setNotice("");
    if (emailMode === mode) {
      setEmailMode(null);
      setStep("email");
      return;
    }
    setEmailMode(mode);
    setStep("email");
  }

  function handleGoogleContinue() {
    onBeforeGoogleOAuth();
    const nextParam = encodeURIComponent(safeCurrentNextPath());
    window.location.assign(`/api/account/oauth/google/start?next=${nextParam}`);
  }

  async function postJson(path: string, body: object) {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    return {
      ok: response.ok,
      error: data.error ?? "Something went wrong. Please try again.",
    };
  }

  async function requestCode(event?: FormEvent) {
    event?.preventDefault();
    if (!email.trim()) {
      setError("Please enter your email address.");
      return;
    }
    setSubmitting(true);
    setError("");
    setNotice("");
    const result = await postJson("/api/account/code", {
      email: email.trim(),
      turnstileToken: await turnstile.getToken(),
    });
    setSubmitting(false);
    if (!result.ok) {
      if (step === "code" && /not a bot/i.test(result.error)) {
        setStep("email");
        setError(
          "Please wait for the check below to show Success!, then press Continue.",
        );
        return;
      }
      setError(result.error);
      return;
    }
    setStep("code");
    setCode("");
    setNotice(`We sent a 6-digit code to ${email.trim()}.`);
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault();
    if (code.length !== 6) {
      setError("Please enter the 6-digit code from your email.");
      return;
    }
    setSubmitting(true);
    setError("");
    const result = await postJson("/api/account/verify", {
      email: email.trim(),
      code,
      ...(emailMode === "signup" && firstName.trim()
        ? { name: firstName.trim() }
        : {}),
    });
    if (!result.ok) {
      setSubmitting(false);
      setError(result.error);
      return;
    }
    await onSignedIn();
    setSubmitting(false);
  }

  return (
    <section
      data-testid="account-gate-step"
      aria-labelledby="account-gate-heading"
      className="min-h-[calc(100dvh-69px)] bg-white px-5 pb-12 pt-8 sm:pt-12"
    >
      <div className="mx-auto w-full max-w-[480px]">
        <p className="flex items-center gap-2.5 text-[13px] font-semibold uppercase tracking-[0.08em]">
          <span className="text-[#4F46E5]">1</span>
          <span className="text-[#64748B]">YOUR ACCOUNT</span>
        </p>

        <h1
          id="account-gate-heading"
          className="mt-3 text-[23px] font-bold leading-[1.18] tracking-[-0.025em] text-[#111827] sm:text-[28px]"
        >
          Log in to complete your booking
        </h1>

        <p className="mt-2.5 text-[15px] leading-[1.52] text-[#64748B] sm:text-[15.5px]">
          Your selection is saved. Log in or create an account to enter traveler
          details and pay.
        </p>

        <div className="mt-5">
          <span className="inline-block rounded-full bg-[#ECFDF5] px-3.5 py-1.5 text-[12.5px] font-medium leading-snug text-[#047857] sm:px-4 sm:py-2 sm:text-[13.5px]">
            New here? 10% off (up to ฿300) on your first booking
          </span>
        </div>

        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            onClick={handleGoogleContinue}
            data-testid="account-gate-google"
            className="flex h-[52px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-[12px] border border-[#D1D5DB] bg-white px-4 text-[15.5px] font-semibold text-[#111827] transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4635E8] focus-visible:ring-offset-2"
          >
            <GoogleGIcon />
            <span>Continue with Google</span>
          </button>

          <button
            type="button"
            onClick={() => toggleEmailMode("login")}
            aria-expanded={emailMode === "login"}
            data-testid="account-gate-email-login"
            className="flex h-[52px] w-full cursor-pointer items-center justify-center rounded-[12px] bg-[#4635E8] px-4 text-[15.5px] font-semibold text-white transition-colors hover:bg-[#3A2AD0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4635E8] focus-visible:ring-offset-2"
          >
            Log in with email
          </button>

          <button
            type="button"
            onClick={() => toggleEmailMode("signup")}
            aria-expanded={emailMode === "signup"}
            data-testid="account-gate-create-account"
            className="flex h-[52px] w-full cursor-pointer items-center justify-center rounded-[12px] border border-[#D1D5DB] bg-white px-4 text-[15.5px] font-semibold text-[#111827] transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4635E8] focus-visible:ring-offset-2"
          >
            Create an account
          </button>
        </div>

        {emailMode !== null && (
          <div
            data-testid="account-gate-email-panel"
            className="mt-4 rounded-[16px] border border-[#E5E7EB] bg-[#F9FAFB] p-4 sm:p-5"
          >
            <div className={step === "email" ? "" : "hidden"}>
              <p className="text-[15px] font-semibold text-[#111827]">
                {emailMode === "signup"
                  ? "Create your account with email"
                  : "Log in with your email"}
              </p>
              <p className="mt-1 text-[13.5px] text-[#64748B]">
                Enter your email and we&apos;ll send a 6-digit verification
                code. No password needed.
              </p>

              {error ? (
                <p
                  role="alert"
                  className="mt-3 rounded-lg bg-red-50 px-3.5 py-2.5 text-[13.5px] text-red-700"
                >
                  {error}
                </p>
              ) : null}

              <form onSubmit={requestCode} noValidate className="mt-4 grid gap-3">
                {emailMode === "signup" && (
                  <div>
                    <label
                      htmlFor="account-gate-name"
                      className="block text-[12px] font-semibold uppercase tracking-[0.06em] text-[#64748B]"
                    >
                      First name (optional)
                    </label>
                    <input
                      id="account-gate-name"
                      type="text"
                      maxLength={80}
                      autoComplete="given-name"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="First name"
                      className="mt-1 h-12 w-full rounded-[10px] border border-[#D1D5DB] bg-white px-4 text-[15px] text-[#111827] outline-none transition placeholder:text-slate-400 focus:border-[#4635E8] focus:ring-2 focus:ring-[#4635E8]/20"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="account-gate-email"
                    className="block text-[12px] font-semibold uppercase tracking-[0.06em] text-[#64748B]"
                  >
                    Email address
                  </label>
                  <input
                    id="account-gate-email"
                    type="email"
                    autoComplete="email"
                    inputMode="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1 h-12 w-full rounded-[10px] border border-[#D1D5DB] bg-white px-4 text-[15px] text-[#111827] outline-none transition placeholder:text-slate-400 focus:border-[#4635E8] focus:ring-2 focus:ring-[#4635E8]/20"
                  />
                </div>

                <div className="w-full">{turnstile.widget}</div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex h-12 w-full cursor-pointer items-center justify-center rounded-[12px] bg-[#4635E8] px-4 text-[15px] font-semibold text-white transition-colors hover:bg-[#3A2AD0] disabled:opacity-60"
                >
                  {submitting
                    ? "Sending code…"
                    : emailMode === "signup"
                      ? "Create account & send code"
                      : "Send 6-digit code"}
                </button>
              </form>
            </div>

            {step === "code" && (
              <form onSubmit={verifyCode} noValidate>
                <button
                  type="button"
                  onClick={() => {
                    setStep("email");
                    setError("");
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 text-[13.5px] font-medium text-[#64748B] hover:text-[#111827]"
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Change email</span>
                </button>

                <p className="mt-3 text-[15px] font-semibold text-[#111827]">
                  Enter your 6-digit code
                </p>
                <p role="status" className="mt-1 text-[13.5px] text-[#64748B]">
                  {notice} It expires in 10 minutes.
                </p>

                {error ? (
                  <p
                    role="alert"
                    className="mt-3 rounded-lg bg-red-50 px-3.5 py-2.5 text-[13.5px] text-red-700"
                  >
                    {error}
                  </p>
                ) : null}

                <label htmlFor="account-gate-code" className="sr-only">
                  6-digit verification code
                </label>
                <input
                  id="account-gate-code"
                  type="text"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  autoFocus
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="••••••"
                  className="mt-4 h-12 w-full rounded-[10px] border border-[#D1D5DB] bg-white px-4 text-center text-[20px] font-semibold tracking-[0.45em] text-[#111827] outline-none transition placeholder:text-slate-400 focus:border-[#4635E8] focus:ring-2 focus:ring-[#4635E8]/20"
                />

                <button
                  type="submit"
                  disabled={submitting || code.length !== 6}
                  className="mt-3 flex h-12 w-full cursor-pointer items-center justify-center rounded-[12px] bg-[#4635E8] px-4 text-[15px] font-semibold text-white transition-colors hover:bg-[#3A2AD0] disabled:opacity-60"
                >
                  {submitting ? "Verifying…" : "Verify & continue"}
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void requestCode()}
                  className="mt-3 w-full cursor-pointer text-[13.5px] font-medium text-[#4635E8] hover:underline"
                >
                  Send a new code
                </button>
              </form>
            )}
          </div>
        )}

        <p className="mt-5 text-[14px] leading-[1.55] text-[#64748B]">
          We need an account to send your voucher and let you manage the
          booking. Prices and availability are confirmed after you log in.
        </p>

        <div
          data-testid="account-gate-destination-card"
          className="mt-7 rounded-[16px] border border-[#E5E7EB] bg-white p-5"
        >
          <p className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-[#6B7280]">
            YOUR DESTINATION
          </p>

          <div className="mt-4 flex items-center gap-4">
            <div className="relative size-[68px] shrink-0 overflow-hidden rounded-[12px] bg-slate-100">
              <Image
                src={photoSource}
                alt={destinationSummary}
                fill
                unoptimized
                sizes="68px"
                className="object-cover"
              />
            </div>

            <p
              data-testid="account-gate-destination-text"
              className="min-w-0 flex-1 text-[16px] font-semibold leading-[1.35] text-[#111827]"
            >
              {destinationSummary}
            </p>

            <button
              type="button"
              onClick={onChangeDestination}
              aria-label="Change destination"
              data-testid="account-gate-change-destination"
              className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-[#9CA3AF] transition-colors hover:bg-slate-100 hover:text-[#4B5563] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4338CA]"
            >
              <X size={20} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
