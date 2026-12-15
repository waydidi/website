"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTurnstile } from "@/components/use-turnstile";
import { WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import { Check, CheckCircle2, Copy, MessageCircle } from "lucide-react";

const field = "mt-1.5 h-12 w-full min-w-0 rounded-xl border border-transparent bg-[#F2F4F8] px-4 text-[16px] text-[#171D21] outline-none transition focus:border-[#171D21] focus:bg-white";
const label = "block text-[13px] font-medium text-[#171D21]";

export const DRIVER_DOCUMENT_CHECKLIST = [
  "Valid Thai public (commercial) driving licence",
  "Thai ID card or passport",
  "Vehicle registration book (Blue book / Green book)",
  "Insurance covering paying passengers",
] as const;

export function buildDriverWhatsAppUrl({
  reference,
  fullName,
  city,
}: {
  reference?: string | null;
  fullName: string;
  city: string;
}) {
  const lines = [
    "Hi Waydidi team, I just submitted my driver application and would like to send my documents.",
    reference ? `Reference: ${reference}` : null,
    fullName ? `Name: ${fullName}` : null,
    city ? `City: ${city}` : null,
  ].filter(Boolean);
  return `${WHATSAPP_URL}?text=${encodeURIComponent(lines.join("\n"))}`;
}

type SubmittedApplication = {
  fullName: string;
  email: string;
  city: string;
  reference: string | null;
  applicantEmailSent?: boolean;
};

type DriverApplyResponse = {
  ok?: boolean;
  id?: string;
  reference?: string;
  error?: string;
  notifications?: {
    telegram?: boolean;
    applicantEmail?: boolean;
    opsEmail?: boolean;
  };
};

// Driver onboarding application form.
export function DriverForm() {
  const [type, setType] = useState<"individual" | "fleet">("individual");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [submitted, setSubmitted] = useState<SubmittedApplication | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const turnstile = useTurnstile("driver_apply");

  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  async function copyReference(reference: string) {
    try {
      await navigator.clipboard?.writeText(reference);
      setCopied(true);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function resetForm() {
    if (copyTimer.current) clearTimeout(copyTimer.current);
    setCopied(false);
    setSubmitted(null);
    setError("");
    setDone(false);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = Object.fromEntries(new FormData(event.currentTarget).entries());
    const data = { ...formData, applicantType: type };
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/drivers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...data, turnstileToken: await turnstile.getToken() }) });
      const body = (await res.json().catch(() => ({}))) as DriverApplyResponse;
      if (!res.ok) { setError(body.error ?? "Something went wrong. Please try again."); return; }
      const reference = typeof body.reference === "string" && body.reference.trim() ? body.reference.trim() : null;
      setSubmitted({
        fullName: String(formData.fullName ?? "").trim(),
        email: String(formData.email ?? "").trim(),
        city: String(formData.city ?? "").trim(),
        reference,
        applicantEmailSent: body.notifications?.applicantEmail,
      });
      setCopied(false);
      setDone(true);
    } catch {
      setError("We couldn't send your application. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    const whatsappHref = buildDriverWhatsAppUrl({
      reference: submitted?.reference,
      fullName: submitted?.fullName ?? "",
      city: submitted?.city ?? "",
    });
    const showEmailSent = submitted?.applicantEmailSent !== false && Boolean(submitted?.email);

    return <div className="rounded-[24px] border border-[#DDE1E6] bg-white p-6 text-[#171D21] shadow-[0_1px_4px_rgba(18,22,25,0.1)] sm:p-8">
      <div className="text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-[#E8F7EE] text-[#0E9F6E]">
          <CheckCircle2 size={32} aria-hidden="true" />
        </span>
        <h3 className="mt-4 text-[22px] font-medium tracking-[-0.015em] sm:text-[26px]">Application received</h3>
        {submitted?.reference && (
          <div className="mt-4 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-[#DDE1E6] bg-[#F2F4F8] py-1.5 pl-4 pr-1.5">
            <span className="text-[13px] font-medium text-[#171D21]">
              Reference: <span className="font-mono font-semibold tracking-wide">{submitted.reference}</span>
            </span>
            <button
              type="button"
              onClick={() => copyReference(submitted.reference!)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[12px] font-medium text-[#171D21] shadow-xs transition hover:bg-[#171D21] hover:text-white"
            >
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              {copied ? "Copied!" : "Copy"}
            </button>
          </div>
        )}
        <p className="mx-auto mt-3 max-w-[520px] text-[15px] leading-6 text-[#4C5258]">
          {showEmailSent
            ? <>We&apos;ve sent a confirmation email to <span className="font-semibold text-[#171D21]">{submitted?.email}</span>.</>
            : "Our operations team has received your application."}
        </p>
      </div>

      <div className="mt-6 rounded-2xl border border-[#DDE1E6] bg-[#F2F4F8] p-5 text-left">
        <p className="text-[15px] font-semibold text-[#171D21]">Step 2: Prepare your documents</p>
        <p className="mt-1 text-[13px] leading-5 text-[#4C5258]">
          Send clear photos of these four documents on WhatsApp so our operations team can verify your account faster:
        </p>
        <ol className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {DRIVER_DOCUMENT_CHECKLIST.map((item, idx) => (
            <li key={item} className="flex items-start gap-2.5 rounded-xl bg-white p-3 text-[14px] leading-5 text-[#171D21]">
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[#FFF3E6] text-[11px] font-bold text-[#C96100]">
                {idx + 1}
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ol>
      </div>

      <div className="mt-6 flex flex-col items-center gap-3">
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#D96800] px-7 text-[15px] font-semibold text-white transition hover:bg-[#C25A00] sm:w-auto"
        >
          <MessageCircle size={18} aria-hidden="true" />
          Send documents on WhatsApp
        </a>
        <p className="text-[12px] text-[#697077]">WhatsApp {WHATSAPP}</p>
        <button
          type="button"
          onClick={resetForm}
          className="mt-1 text-[13px] font-medium text-[#4C5258] underline underline-offset-4 hover:text-[#171D21]"
        >
          Submit another application
        </button>
      </div>
    </div>;
  }

  const tab = (value: "individual" | "fleet", text: string) => (
    <button
      type="button"
      onClick={() => setType(value)}
      aria-pressed={type === value}
      className={`h-10 flex-1 rounded-full text-[14px] transition ${type === value ? "bg-white font-medium text-[#171D21] shadow-xs" : "text-[#4C5258] hover:text-[#171D21]"}`}
    >
      {text}
    </button>
  );

  return <form onSubmit={submit} className="grid gap-4 rounded-[24px] border border-[#DDE1E6] bg-white p-6 shadow-[0_1px_4px_rgba(18,22,25,0.1)] sm:grid-cols-2 sm:p-8" noValidate>
    <div className="sm:col-span-2">
      <p className="text-[14px] font-medium text-[#171D21]">Are you registering as an individual driver or as a fleet owner with multiple drivers?</p>
      <div className="mt-2.5 flex rounded-full bg-[#F2F4F8] p-1">{tab("individual", "Individual driver")}{tab("fleet", "Fleet owner")}</div>
    </div>
    <label className={label}>{type === "fleet" ? "Your name" : "Full name"}<input name="fullName" required autoComplete="name" className={field} /></label>
    <label className={label}>Email address<input name="email" type="email" required autoComplete="email" className={field} /></label>
    <label className={label}>Phone / LINE / WhatsApp<input name="phone" type="tel" required autoComplete="tel" placeholder="+66" className={field} /></label>
    <label className={label}>City where you operate<input name="city" required placeholder="e.g. Bangkok, Pattaya, Phuket" className={field} /></label>
    <label className={label}>{type === "fleet" ? "Main vehicle type" : "Your vehicle"}
      <select name="vehicle" defaultValue="sedan" className={field}><option value="sedan">Sedan</option><option value="suv">SUV</option><option value="van">Van / minivan</option><option value="none">I don&apos;t have a vehicle yet</option></select>
    </label>
    {type === "fleet"
      ? <label className={label}>Number of vehicles<input name="fleetSize" inputMode="numeric" className={field} /></label>
      : <label className={label}>Vehicle year <span className="font-normal text-[#697077]">(optional)</span><input name="vehicleYear" inputMode="numeric" maxLength={4} placeholder="2021" className={field} /></label>}
    <label className={`${label} sm:col-span-2`}>Languages you speak <span className="font-normal text-[#697077]">(optional)</span><input name="languages" placeholder="Thai, English…" className={field} /></label>
    <label className={`${label} sm:col-span-2`}>Anything else? <span className="font-normal text-[#697077]">(optional)</span><textarea name="message" rows={3} className={`${field} h-auto py-3`} placeholder="Years of driving experience, airports you know well…" /></label>
    <input name="company" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
    {error && <p className="rounded-xl bg-red-50 p-3 text-[14px] font-semibold text-red-700 sm:col-span-2" role="alert">{error}</p>}
    <div className="sm:col-span-2">
      <button type="submit" disabled={busy} className="h-12 w-full rounded-full bg-[#D96800] text-[16px] font-medium text-white transition hover:bg-[#C25A00] disabled:opacity-60 sm:w-auto sm:px-10">{busy ? "Sending…" : "Apply to drive"}</button>
      <p className="mt-3 text-[12px] leading-5 text-[#697077]">
        By applying, you confirm that you have read Waydidi&apos;s{" "}
        <Link href="/terms" className="text-[#171D21] underline underline-offset-2">Terms of Service</Link>{" "}
        and{" "}
        <Link href="/drivers/privacy-policy" className="text-[#171D21] underline underline-offset-2">Driver Privacy Policy</Link>.
      </p>
    </div>
    {turnstile.widget}
  </form>;
}
