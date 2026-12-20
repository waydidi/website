"use client";

import {
  CalendarCheck,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  MessageCircle,
  MessageSquare,
  ShieldCheck,
} from "lucide-react";
import { useRef, useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import { FULL_REFUND_HOURS } from "@/lib/refund-policy";

const input =
  "h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-[16px] text-plum outline-none focus:border-brand";

export type StagingTourActionsProps = {
  tourTitle: string;
  priceThb: string;
  priceUnit: "per person" | "per boat";
  departingFrom: string;
  duration: string;
  startTime: string;
  returnTime: string;
};

export function StagingTourActions({
  tourTitle,
  priceThb,
  priceUnit,
  departingFrom,
  duration,
  startTime,
  returnTime,
}: StagingTourActionsProps) {
  const amount = `THB ${priceThb}`;
  const [mode, setMode] = useState<"idle" | "book" | "change" | "sent">("idle");
  const [sentKind, setSentKind] = useState<"book" | "change">("book");
  const [whatsappHref, setWhatsappHref] = useState("");
  const [form, setForm] = useState({
    date: "",
    travellers: "2",
    hotel: "",
    name: "",
    phone: "",
    message: "",
  });
  const box = useRef<HTMLDivElement>(null);

  const open = (next: "book" | "change") => {
    setMode(next);
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      window.requestAnimationFrame(() =>
        box.current?.scrollIntoView({ behavior: "smooth", block: "center" }),
      );
    }
  };

  function openWhatsApp(text: string, kind: "book" | "change") {
    const url = `${WHATSAPP_URL}?text=${encodeURIComponent(text)}`;
    setWhatsappHref(url);
    setSentKind(kind);
    setMode("sent");
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function handleBookSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const lines = [
      `Hi Waydidi! I'd like to book this tour:`,
      `Tour: ${tourTitle}`,
      `Price: ${amount} (${priceUnit})`,
      `Schedule: ${duration} (${startTime} – ${returnTime})`,
      `Preferred date: ${form.date}`,
      `Travellers: ${form.travellers}`,
      `Pickup hotel: ${form.hotel.trim()}`,
      `Name: ${form.name.trim()}`,
      `Phone / WhatsApp: ${form.phone.trim()}`,
    ];
    openWhatsApp(lines.join("\n"), "book");
  }

  function handleChangeSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const lines = [
      `Hi Waydidi! I'd like to customize this tour:`,
      `Tour: ${tourTitle}`,
      `Listed price: ${amount} (${priceUnit})`,
      `Departing from: ${departingFrom}`,
      `Request: ${form.message.trim()}`,
    ];
    openWhatsApp(lines.join("\n"), "change");
  }

  const priceInfoSheet = (
    <Sheet>
      <SheetTrigger
        className="flex items-center gap-1.5 text-[14px] text-slate-500 hover:text-plum"
        aria-label="From: Pricing and cancellation info"
      >
        From
        <Info size={16} aria-hidden />
      </SheetTrigger>
      <SheetContent
        side="bottom"
        className="font-home rounded-t-[20px] pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        <SheetHeader>
          <SheetTitle className="text-[18px] font-semibold tracking-[-.02em] text-plum">
            Pricing &amp; cancellation
          </SheetTitle>
          <SheetDescription className="text-[15px] text-slate-600">
            Starts from {amount} ({priceUnit}) with pickup from {departingFrom}. Free cancellation
            up to {FULL_REFUND_HOURS} hours before pickup. Final availability and pickup timing are
            confirmed directly with our team on WhatsApp.
          </SheetDescription>
        </SheetHeader>
      </SheetContent>
    </Sheet>
  );

  return (
    <div ref={box} className="grid scroll-mt-[131px] gap-3">
      {/* Desktop sticky sidebar price header & quick summary */}
      <div className="hidden lg:block">
        <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-3.5">
          {priceInfoSheet}
          <span className="flex items-baseline gap-1.5">
            <span className="text-[26px] font-semibold tracking-[-.02em] text-plum tabular-nums">
              {amount}
            </span>
            <span className="text-[13px] text-slate-500">{priceUnit}</span>
          </span>
        </div>
        <ul className="grid gap-2 border-b border-slate-100 py-3.5 text-[14px] text-slate-600">
          <li className="flex items-center gap-2.5">
            <MapPin size={16} aria-hidden className="shrink-0 text-emerald-600" />
            <span className="truncate">{departingFrom}</span>
          </li>
          <li className="flex items-center gap-2.5">
            <Clock size={16} aria-hidden className="shrink-0 text-emerald-600" />
            <span>
              {duration} · {startTime} – {returnTime}
            </span>
          </li>
          <li className="flex items-center gap-2.5">
            <ShieldCheck size={16} aria-hidden className="shrink-0 text-emerald-600" />
            <span>Free cancellation up to {FULL_REFUND_HOURS}h before</span>
          </li>
        </ul>
      </div>

      {mode === "idle" && (
        <div className="grid gap-2.5 lg:pt-1">
          <button
            type="button"
            onClick={() => open("book")}
            className="flex h-14 items-center justify-center gap-2 rounded-full bg-[#FE8B05] text-[17px] font-bold text-ink transition-colors hover:bg-brand-hover lg:h-12 lg:rounded-xl lg:text-[16px]"
          >
            <CalendarCheck size={19} aria-hidden />
            Book now
          </button>
          <button
            type="button"
            onClick={() => open("change")}
            className="flex h-12 items-center justify-center gap-2 rounded-full border border-slate-300 bg-white font-semibold text-plum transition-colors hover:border-brand hover:bg-canvas lg:rounded-xl"
          >
            <MessageSquare size={17} aria-hidden />
            Ask for a change
          </button>
        </div>
      )}

      {mode === "book" && (
        <form onSubmit={handleBookSubmit} className="grid gap-3 lg:pt-1">
          <p className="text-[17px] font-bold tracking-[-.02em]">Your booking details</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <label className="grid gap-1 text-[13px] font-semibold text-slate-700">
              <span>Preferred date</span>
              <input
                required
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className={input}
                aria-label="Preferred date"
              />
            </label>
            <label className="grid gap-1 text-[13px] font-semibold text-slate-700">
              <span>Travellers</span>
              <input
                required
                type="number"
                min={1}
                max={30}
                value={form.travellers}
                onChange={(e) => setForm({ ...form, travellers: e.target.value })}
                className={input}
                aria-label="Travellers"
              />
            </label>
          </div>
          <label className="grid gap-1 text-[13px] font-semibold text-slate-700">
            <span>Pickup hotel</span>
            <input
              required
              maxLength={140}
              value={form.hotel}
              onChange={(e) => setForm({ ...form, hotel: e.target.value })}
              placeholder={`e.g. Hotel name (${departingFrom})`}
              className={input}
              aria-label="Pickup hotel"
            />
          </label>
          <label className="grid gap-1 text-[13px] font-semibold text-slate-700">
            <span>Full name</span>
            <input
              required
              maxLength={100}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Full name"
              autoComplete="name"
              className={input}
              aria-label="Full name"
            />
          </label>
          <label className="grid gap-1 text-[13px] font-semibold text-slate-700">
            <span>Phone / WhatsApp</span>
            <input
              required
              type="tel"
              minLength={5}
              maxLength={40}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="Phone / WhatsApp number"
              autoComplete="tel"
              className={input}
              aria-label="Phone / WhatsApp"
            />
          </label>
          <button
            type="submit"
            className="mt-1 flex h-14 items-center justify-center gap-2 rounded-full bg-[#FE8B05] text-[17px] font-bold text-ink transition-colors hover:bg-brand-hover lg:h-12 lg:rounded-xl lg:text-[15px]"
          >
            <MessageCircle size={19} aria-hidden />
            Continue on WhatsApp · {amount}
          </button>
          <button
            type="button"
            onClick={() => setMode("idle")}
            className="text-[14px] font-semibold text-slate-500 hover:text-plum"
          >
            Back
          </button>
        </form>
      )}

      {mode === "change" && (
        <form onSubmit={handleChangeSubmit} className="grid gap-3 lg:pt-1">
          <p className="text-[17px] font-bold tracking-[-.02em]">What would you like to change?</p>
          <textarea
            required
            minLength={3}
            maxLength={1500}
            value={form.message}
            onChange={(e) => setForm({ ...form, message: e.target.value })}
            placeholder="e.g. Custom stops, private vehicle upgrade, later pickup time, or dietary notes"
            className="min-h-28 w-full rounded-xl border border-slate-300 bg-white p-3 text-[16px] text-plum outline-none focus:border-brand"
            aria-label="Custom tour request"
          />
          <button
            type="submit"
            className="flex h-12 items-center justify-center gap-2 rounded-full bg-plum font-bold text-white hover:opacity-95 lg:rounded-xl"
          >
            <MessageCircle size={17} aria-hidden />
            Send request on WhatsApp
          </button>
          <button
            type="button"
            onClick={() => setMode("idle")}
            className="text-[14px] font-semibold text-slate-500 hover:text-plum"
          >
            Back
          </button>
        </form>
      )}

      {mode === "sent" && (
        <div
          data-testid="tour-whatsapp-confirmation"
          className="rounded-2xl bg-emerald-50 p-5 text-emerald-900"
        >
          <p className="flex items-center gap-2 text-[17px] font-bold">
            <CheckCircle2 size={19} aria-hidden />
            {sentKind === "book"
              ? "Your WhatsApp booking message is ready"
              : "Your customization request is ready"}
          </p>
          <p className="mt-1.5 text-[15px] leading-6">
            If WhatsApp did not open automatically, tap the button below to send your pre-filled
            details to our team at {WHATSAPP}.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-emerald-600 px-5 text-[15px] font-bold text-white hover:bg-emerald-700"
            >
              <MessageCircle size={18} aria-hidden />
              Open WhatsApp
            </a>
            <button
              type="button"
              onClick={() => setMode("idle")}
              className="inline-flex h-12 items-center justify-center rounded-full border border-emerald-300 bg-white px-4 text-[14px] font-semibold text-emerald-900 hover:bg-emerald-100/60"
            >
              Back to tour options
            </button>
          </div>
        </div>
      )}

      {mode === "idle" && (
        <div
          data-testid="booking-bar"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white px-4 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-6px_18px_rgba(0,0,0,.07)] lg:hidden"
        >
          <div className="mx-auto max-w-[880px]">
            <div className="flex items-center justify-between gap-3">
              {priceInfoSheet}
              <span className="flex items-baseline gap-1.5">
                <span className="text-[22px] font-semibold tracking-[-.02em] text-plum">
                  {amount}
                </span>
                <span className="text-[13px] text-slate-500">{priceUnit}</span>
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => open("change")}
                className="h-12 rounded-xl border border-slate-300 bg-white px-2 text-[16px] font-bold leading-tight text-plum hover:bg-canvas"
              >
                Ask for a change
              </button>
              <button
                type="button"
                onClick={() => open("book")}
                className="h-12 rounded-xl bg-[#FE8B05] px-2 text-[16px] font-bold text-ink hover:bg-brand-hover"
              >
                Book now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
