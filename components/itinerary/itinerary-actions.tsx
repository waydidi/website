"use client";

import Link from "next/link";
import { CheckCircle2, Clock, CreditCard, Info, LoaderCircle, MapPin, MessageSquare, ShieldCheck } from "lucide-react";
import { useRef, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { fill, tripWords, type TripWords } from "@/lib/trip-i18n";
import { bindFunnelCheckout, observeBookingFunnelStage, tourFunnelId, useBookingFunnel } from "@/lib/booking-funnel-client";

const input = "h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-[16px] outline-none focus:border-brand";

/**
 * Accept and pay, or ask for changes, on the customer's itinerary page. On mobile, a bar fixed to the bottom of the
 * screen shows the price with "Ask for a change" and "Book & Pay Now"; on desktop (`lg:`), this renders inside the
 * sticky booking card on the right column with the price summary above the actions.
 */
export function ItineraryActions({
  token,
  total,
  name,
  email,
  phone,
  words,
  pickup,
  schedule,
  refundHours,
}: {
  token: string;
  total: number;
  name: string;
  email: string;
  phone: string;
  words?: TripWords;
  pickup?: string;
  schedule?: string;
  refundHours?: number;
}) {
  const w = words ?? tripWords("en");
  const amount = `THB ${total.toLocaleString("en-US")}`;
  const [mode, setMode] = useState<"idle" | "accept" | "change" | "sent">("idle");
  useBookingFunnel(mode === "accept" ? "details" : "vehicle", "tour", mode !== "sent", token);
  const [f, setF] = useState({ name, email, phone, agree: false, message: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const open = (next: "accept" | "change") => {
    setMode(next);
    setError("");
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      window.requestAnimationFrame(() => box.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
    }
  };
  async function post(body: Record<string, unknown>) {
    setBusy(true); setError("");
    const res = await fetch(`/api/itinerary/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const data = (await res?.json().catch(() => ({}))) as { error?: string; checkoutUrl?: string; reference?: string };
    setBusy(false);
    if (!res?.ok) { setError(data.error ?? w.genericError); return null; }
    return data;
  }

  const totalInfoSheet = (
    <Sheet>
      <SheetTrigger className="flex items-center gap-1.5 text-[14px] text-slate-500 hover:text-plum" aria-label={`${w.totalLabel}: ${w.totalFor}`}>{w.totalLabel}<Info size={16} aria-hidden /></SheetTrigger>
      <SheetContent side="bottom" className="font-home rounded-t-[20px] pb-[max(1rem,env(safe-area-inset-bottom))]">
        <SheetHeader><SheetTitle className="text-[18px] font-semibold tracking-[-.02em] text-plum">{w.totalFor}</SheetTitle><SheetDescription className="text-[15px] text-slate-600">{w.totalInfo}</SheetDescription></SheetHeader>
      </SheetContent>
    </Sheet>
  );

  const desktopHeader = (
    <div className="hidden lg:block">
      <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-3.5">
        {totalInfoSheet}
        <span className="text-[26px] font-semibold tracking-[-.02em] text-plum tabular-nums">{amount}</span>
      </div>
      {(pickup || schedule || refundHours != null) && (
        <ul className="grid gap-2 border-b border-slate-100 py-3.5 text-[14px] text-slate-600">
          {pickup && <li className="flex items-center gap-2.5"><MapPin size={16} aria-hidden className="shrink-0 text-emerald-600" /><span className="truncate">{pickup}</span></li>}
          {schedule && <li className="flex items-center gap-2.5"><Clock size={16} aria-hidden className="shrink-0 text-emerald-600" /><span>{schedule}</span></li>}
          {refundHours != null && <li className="flex items-center gap-2.5"><ShieldCheck size={16} aria-hidden className="shrink-0 text-emerald-600" /><span>{fill(w.freeCancelNotice, { hours: refundHours })}</span></li>}
        </ul>
      )}
    </div>
  );

  if (mode === "sent") {
    return (
      <div ref={box} className="grid scroll-mt-[131px] gap-3">
        {desktopHeader}
        <div className="rounded-2xl bg-emerald-50 p-5 text-emerald-900">
          <p className="flex items-center gap-2 font-bold"><CheckCircle2 size={18} />{w.gotMessage}</p>
          <p className="mt-1 text-[15px]">{w.gotMessageText}</p>
        </div>
      </div>
    );
  }

  return <div ref={box} className="grid scroll-mt-[131px] gap-3">
    {desktopHeader}
    {mode === "idle" && <div className="grid gap-2.5 lg:pt-1">
      <button type="button" onClick={() => open("accept")} className="flex h-14 items-center justify-center gap-2 rounded-full bg-[#FE8B05] text-[17px] font-bold text-ink hover:bg-brand-strong lg:h-12 lg:rounded-xl lg:text-[16px]"><CreditCard size={19} /><span className="lg:hidden">{fill(w.acceptPay, { amount })}</span><span className="hidden lg:inline">{w.bookNow}</span></button>
      <button type="button" onClick={() => open("change")} className="flex h-12 items-center justify-center gap-2 rounded-full border border-slate-300 bg-white font-semibold text-plum hover:border-brand hover:bg-canvas lg:rounded-xl"><MessageSquare size={17} />{w.askChange}</button>
    </div>}
    {mode === "accept" && <form onSubmit={async (e) => { e.preventDefault(); const funnelId = tourFunnelId(token); void observeBookingFunnelStage("payment", "tour", true, () => true, token).catch(() => undefined); const r = await post({ action: "accept", name: f.name, email: f.email, phone: f.phone, agree: f.agree, funnelId }); if (r?.checkoutUrl) { await bindFunnelCheckout(funnelId, r.reference).catch(() => undefined); window.location.href = r.checkoutUrl; } }} className="grid gap-3 lg:pt-1">
      <p className="font-bold">{w.yourDetails}</p>
      <input required maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={w.fullName} autoComplete="name" className={input} aria-label={w.fullName} />
      <input required maxLength={254} type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder={w.email} autoComplete="email" className={input} aria-label={w.email} />
      <input required type="tel" minLength={5} maxLength={40} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder={w.phone} autoComplete="tel" className={input} aria-label={w.phone} />
      <label className="flex items-start gap-2 text-[14px] text-slate-700"><input required type="checkbox" checked={f.agree} onChange={(e) => setF({ ...f, agree: e.target.checked })} className="mt-1 size-4 accent-brand" /><span>{w.acceptTerms.split(/(\{terms\}|\{policy\})/).map((part, i) => part === "{terms}" ? <Link key={i} href="/terms" target="_blank" className="underline">{w.terms}</Link> : part === "{policy}" ? <Link key={i} href="/refund-policy" target="_blank" className="underline">{w.policy}</Link> : part)}</span></label>
      <button type="submit" disabled={busy} className="flex h-14 items-center justify-center gap-2 rounded-full bg-[#FE8B05] text-[17px] font-bold text-ink disabled:opacity-60 lg:h-12 lg:rounded-xl lg:text-[16px]">{busy ? <LoaderCircle size={18} className="animate-spin" /> : <CreditCard size={19} />}{fill(w.paySecure, { amount })}</button>
      <button type="button" onClick={() => setMode("idle")} className="text-[14px] font-semibold text-slate-500">{w.back}</button>
    </form>}
    {mode === "change" && <form onSubmit={async (e) => { e.preventDefault(); if (await post({ action: "change", message: f.message })) setMode("sent"); }} className="grid gap-3 lg:pt-1">
      <p className="font-bold">{w.changeQ}</p>
      <textarea required minLength={3} maxLength={1500} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} placeholder={w.changePlaceholder} className="min-h-28 w-full rounded-xl border border-slate-300 bg-white p-3 text-[16px] outline-none focus:border-brand" aria-label="Your request" />
      <button type="submit" disabled={busy} className="flex h-12 items-center justify-center gap-2 rounded-full bg-plum font-bold text-white disabled:opacity-60 lg:rounded-xl">{busy && <LoaderCircle size={17} className="animate-spin" />}{w.sendRequest}</button>
      <button type="button" onClick={() => setMode("idle")} className="text-[14px] font-semibold text-slate-500">{w.back}</button>
    </form>}
    {error && <p role="alert" className="text-[14px] font-semibold text-red-600">{error}</p>}
    {mode === "idle" && <div data-testid="booking-bar" className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white px-4 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-6px_18px_rgba(0,0,0,.07)] lg:hidden">
      <div className="mx-auto max-w-[880px]">
        <p className="flex items-center justify-between gap-3">
          {totalInfoSheet}
          <span className="text-[22px] font-semibold tracking-[-.02em] text-plum">{amount}</span>
        </p>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <button type="button" onClick={() => open("change")} className="h-12 rounded-xl border border-slate-300 bg-white px-2 text-[16px] font-bold leading-tight text-plum hover:bg-canvas">{w.askChange}</button>
          <button type="button" onClick={() => open("accept")} className="h-12 rounded-xl bg-[#FE8B05] px-2 text-[16px] font-bold text-ink hover:bg-brand-hover">{w.bookNow}</button>
        </div>
      </div>
    </div>}
  </div>;
}
