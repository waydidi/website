"use client";

import { CheckCircle2, Sparkles } from "lucide-react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import { useState } from "react";
import { useTurnstile } from "@/components/use-turnstile";

const PLATFORMS = [
  "YouTube",
  "TikTok",
  "Instagram",
  "Travel Blog / SEO",
  "Newsletter / Multi-platform",
] as const;

const REACH_TIERS = [
  "5K – 25K followers / monthly views",
  "25K – 100K followers / monthly views",
  "100K – 500K followers / monthly views",
  "500K+ followers / monthly views",
] as const;

/** Creator onboarding form on /creators -> POST /api/partners/apply (kind = "creator"). */
export function CreatorApplyForm() {
  const turnstile = useTurnstile("partner_apply");
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    platform: PLATFORMS[0] as string,
    website: "",
    reach: REACH_TIERS[1] as string,
    wanted: "",
    pitch: "",
    agree: false,
    company: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const set =
    (field: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      const value =
        e.target instanceof HTMLInputElement && e.target.type === "checkbox"
          ? e.target.checked
          : e.target.value;
      setForm((prev) => ({ ...prev, [field]: value }));
    };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const turnstileToken = await turnstile.getToken();
      const response = await fetch("/api/partners/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          email: form.email,
          phone: form.phone,
          kind: "creator",
          website: form.website,
          audience: `${form.platform} · ${form.reach}`,
          wanted: form.wanted.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20),
          pitch: form.pitch,
          agree: form.agree,
          company: form.company,
          turnstileToken,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok) {
        setError(data.error ?? "We could not submit your creator application. Please check your details.");
      } else {
        setSubmitted(true);
      }
    } catch {
      setError("Network error while sending your application. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (submitted) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-[24px] border border-emerald-200 bg-white p-7 text-center shadow-[0_8px_28px_rgba(15,23,42,0.06)] sm:p-9"
      >
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-success-soft text-success">
          <CheckCircle2 size={28} aria-hidden="true" />
        </span>
        <h3 className="mt-4 text-[22px] font-bold tracking-[-.02em] text-[#15161C]">
          Creator application received
        </h3>
        <p className="mx-auto mt-2.5 max-w-md text-[15px] leading-6 text-[#4B5563]">
          Thank you, <strong className="text-[#15161C]">{form.name}</strong>. Our Thailand partnerships desk reviews
          creator channels within 2 working days and will email <strong className="text-[#15161C]">{form.email}</strong>{" "}
          with your tracking link, custom audience promo code, and ride collaboration details.
        </p>
      </div>
    );
  }

  const inputCls =
    "min-h-[44px] w-full rounded-xl border border-[#DCE1EA] bg-[#F8FAFC] px-3.5 text-[15px] text-[#15161C] outline-none transition focus:border-brand-deep focus:bg-white focus:ring-2 focus:ring-brand/20";
  const labelCls = "grid gap-1.5 text-[13.5px] font-bold text-[#15161C]";

  return (
    <form
      onSubmit={handleSubmit}
      className="relative grid gap-4 overflow-hidden rounded-[24px] border border-[#E2E6EE] bg-white p-5 shadow-[0_8px_28px_rgba(15,23,42,0.06)] sm:grid-cols-2 sm:p-8"
    >
      <div className="sm:col-span-2">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-[11.5px] font-bold uppercase tracking-wider text-brand-deep">
          <Sparkles size={13} aria-hidden="true" />
          Waydidi Creator Application
        </p>
      </div>

      <label className={labelCls}>
        Creator or channel name
        <input
          required
          minLength={2}
          maxLength={80}
          value={form.name}
          onChange={set("name")}
          placeholder="e.g. Alex Roams Thailand"
          className={inputCls}
        />
      </label>

      <label className={labelCls}>
        Email address
        <input
          required
          type="email"
          maxLength={254}
          value={form.email}
          onChange={set("email")}
          placeholder="collab@yourchannel.com"
          className={inputCls}
        />
      </label>

      <label className={labelCls}>
        Primary platform
        <select value={form.platform} onChange={set("platform")} className={inputCls}>
          {PLATFORMS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </label>

      <label className={labelCls}>
        Audience size
        <select value={form.reach} onChange={set("reach")} className={inputCls}>
          {REACH_TIERS.map((tier) => (
            <option key={tier} value={tier}>
              {tier}
            </option>
          ))}
        </select>
      </label>

      <label className={labelCls}>
        Channel, profile, or blog URL
        <input
          required
          type="url"
          maxLength={300}
          value={form.website}
          onChange={set("website")}
          placeholder="https://youtube.com/@yourchannel"
          className={inputCls}
        />
      </label>

      <label className={labelCls}>
        Preferred audience promo code
        <input
          maxLength={20}
          value={form.wanted}
          onChange={set("wanted")}
          placeholder="e.g. ALEXTHAI5"
          className={`${inputCls} uppercase`}
        />
      </label>

      <label className={labelCls}>
        WhatsApp or LINE (optional, for trip coordination)
        <input
          type="tel"
          maxLength={40}
          value={form.phone}
          onChange={set("phone")}
          placeholder="+66 81 234 5678"
          className={inputCls}
        />
      </label>

      <label className={`${labelCls} sm:col-span-2`}>
        Upcoming Thailand itinerary &amp; content idea
        <textarea
          rows={3}
          maxLength={1000}
          value={form.pitch}
          onChange={set("pitch")}
          placeholder="Tell us which Thai destinations you are filming (e.g. BKK → Pattaya, Phuket villas, Koh Samui, Chiang Mai) and how you plan to feature Waydidi."
          className="w-full rounded-xl border border-[#DCE1EA] bg-[#F8FAFC] px-3.5 py-3 text-[15px] font-normal text-[#15161C] outline-none transition focus:border-brand-deep focus:bg-white focus:ring-2 focus:ring-brand/20"
        />
      </label>

      {/* Honeypot */}
      <input
        tabIndex={-1}
        autoComplete="off"
        name="company"
        value={form.company}
        onChange={set("company")}
        aria-hidden="true"
        className="absolute -left-[9999px] h-0 w-0 opacity-0"
      />

      <label className="flex items-start gap-2.5 text-[13.5px] leading-5 text-[#4B5563] sm:col-span-2">
        <input
          type="checkbox"
          required
          checked={form.agree}
          onChange={set("agree")}
          className="mt-0.5 size-4 shrink-0 accent-brand"
        />
        <span>
          I agree to the Waydidi creator affiliate terms: commission applies on completed rides referred via my link or
          promo code, with no brand-keyword paid search ads or self-bookings.
        </span>
      </label>

      {turnstile.widget}

      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[13.5px] font-semibold text-danger sm:col-span-2">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="flex min-h-[50px] items-center justify-center gap-2 rounded-full bg-brand px-6 text-[15.5px] font-bold text-ink shadow-[0_6px_18px_rgba(255,138,5,0.28)] transition hover:bg-brand-hover disabled:opacity-60 sm:col-span-2"
      >
        {busy && <FadeArc className="size-[18px] text-current" aria-hidden="true" />}
        {busy ? "Submitting application…" : "Apply to Waydidi Creators"}
      </button>
    </form>
  );
}
