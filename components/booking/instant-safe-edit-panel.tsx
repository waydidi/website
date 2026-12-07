"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock3,
  FileText,
  MessageCircle,
  PlaneLanding,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import BookingLookup from "@/app/booking/check/booking-lookup";
import { WHATSAPP, WHATSAPP_URL } from "@/lib/contact";

type ActiveSessionBooking = {
  reference: string;
  status: string;
  pickup: string;
  dropoff: string;
  pickupDate: string;
  pickupTime: string;
  flightNumber: string | null;
  pickupNotes: string | null;
  specialRequests: string | null;
  bookingVersion: number;
};

type SelfEditAuditItem = {
  id: string;
  bookingReference: string;
  fieldChanged: "flight_number" | "pickup_notes" | "special_requests" | "pickup_time";
  oldValue: string | null;
  newValue: string | null;
  autoApplied: 1;
  createdAt: string;
};

type ManageMode = "safe-edit" | "full-manage";

const FIELD_LABELS: Record<SelfEditAuditItem["fieldChanged"], string> = {
  flight_number: "Flight number",
  pickup_notes: "Pickup notes",
  special_requests: "Special requests",
  pickup_time: "Pickup time",
};

const TIME_SLOTS: readonly string[] = Array.from(
  { length: 96 },
  (_, index) =>
    `${String(Math.floor(index / 4)).padStart(2, "0")}:${String((index % 4) * 15).padStart(2, "0")}`,
);

export function ManageBookingHub() {
  const [mode, setMode] = useState<ManageMode>("safe-edit");
  const userSwitchedRef = useRef(false);
  const [sessionBooking, setSessionBooking] = useState<ActiveSessionBooking | null>(null);
  const [recentEdits, setRecentEdits] = useState<SelfEditAuditItem[]>([]);

  function selectMode(next: ManageMode) {
    userSwitchedRef.current = true;
    setMode(next);
  }

  // Form fields
  const [reference, setReference] = useState("");
  const [email, setEmail] = useState("");
  const [flightNumber, setFlightNumber] = useState("");
  const [pickupTime, setPickupTime] = useState("");
  const [pickupNotes, setPickupNotes] = useState("");
  const [specialRequests, setSpecialRequests] = useState("");

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ text: string; redirectToStaff: boolean } | null>(null);
  const [success, setSuccess] = useState<{
    reference: string;
    edits: SelfEditAuditItem[];
    pickupTime: string;
  } | null>(null);

  useEffect(() => {
    let active = true;

    function hydrateSessionBooking(b: ActiveSessionBooking) {
      setSessionBooking(b);
      setReference(b.reference);
      setFlightNumber(b.flightNumber ?? "");
      setPickupTime(b.pickupTime);
      setPickupNotes(b.pickupNotes ?? "");
      setSpecialRequests(b.specialRequests ?? "");
    }

    Promise.all([
      fetch("/api/bookings/manage?probe=1", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null) as Promise<{ booking?: Partial<ActiveSessionBooking> | null } | null>,
      fetch("/api/bookings/manage/safe-edit?probe=1", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null) as Promise<{
        booking?: ActiveSessionBooking | null;
        edits?: SelfEditAuditItem[];
      } | null>,
    ]).then(([manageData, safeEditData]) => {
      if (!active) return;

      if (safeEditData?.booking) {
        hydrateSessionBooking(safeEditData.booking);
        if (Array.isArray(safeEditData.edits)) setRecentEdits(safeEditData.edits);
      } else if (manageData?.booking?.reference) {
        hydrateSessionBooking({
          reference: manageData.booking.reference,
          status: manageData.booking.status ?? "confirmed",
          pickup: manageData.booking.pickup ?? "",
          dropoff: manageData.booking.dropoff ?? "",
          pickupDate: manageData.booking.pickupDate ?? "",
          pickupTime: manageData.booking.pickupTime ?? "",
          flightNumber: manageData.booking.flightNumber ?? null,
          pickupNotes: manageData.booking.pickupNotes ?? null,
          specialRequests: manageData.booking.specialRequests ?? null,
          bookingVersion: manageData.booking.bookingVersion ?? 1,
        });
      }

      // When the traveler already has an active management session, open their full
      // booking dashboard (details, Change date & time, cancel, change history) directly
      // while keeping Instant Safe Update one click away in the top bar.
      if ((manageData?.booking?.reference || safeEditData?.booking?.reference) && !userSwitchedRef.current) {
        setMode("full-manage");
      }
    });

    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);

    const payload: Record<string, string> = {};
    if (!sessionBooking) {
      payload.reference = reference.trim().toUpperCase();
      payload.email = email.trim();
    } else {
      payload.reference = sessionBooking.reference;
    }

    if (flightNumber.trim() !== "" || (sessionBooking && flightNumber !== (sessionBooking.flightNumber ?? ""))) {
      payload.flightNumber = flightNumber.trim();
    }
    if (pickupTime.trim() !== "" && (!sessionBooking || pickupTime !== sessionBooking.pickupTime)) {
      payload.pickupTime = pickupTime.trim();
    }
    if (pickupNotes.trim() !== "" || (sessionBooking && pickupNotes !== (sessionBooking.pickupNotes ?? ""))) {
      payload.pickupNotes = pickupNotes.trim();
    }
    if (
      specialRequests.trim() !== "" ||
      (sessionBooking && specialRequests !== (sessionBooking.specialRequests ?? ""))
    ) {
      payload.specialRequests = specialRequests.trim();
    }

    try {
      const response = await fetch("/api/bookings/manage/safe-edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json()) as {
        ok?: boolean;
        error?: string;
        redirectToStaffChangeRequest?: boolean;
        booking?: {
          reference: string;
          pickupDate: string;
          pickupTime: string;
          flightNumber: string | null;
          pickupNotes: string | null;
          specialRequests: string | null;
          bookingVersion: number;
        };
        edits?: SelfEditAuditItem[];
      };

      if (!response.ok || !result.ok || !result.booking) {
        setError({
          text: result.error ?? "We could not apply your update. Please check your details and try again.",
          redirectToStaff: Boolean(result.redirectToStaffChangeRequest),
        });
        return;
      }

      const appliedEdits = Array.isArray(result.edits) ? result.edits : [];
      setSuccess({
        reference: result.booking.reference,
        edits: appliedEdits,
        pickupTime: result.booking.pickupTime,
      });
      if (appliedEdits.length > 0) {
        setRecentEdits((prev) => [...appliedEdits, ...prev].slice(0, 15));
      }
      if (sessionBooking) {
        setSessionBooking({
          ...sessionBooking,
          pickupTime: result.booking.pickupTime,
          flightNumber: result.booking.flightNumber,
          pickupNotes: result.booking.pickupNotes,
          specialRequests: result.booking.specialRequests,
          bookingVersion: result.booking.bookingVersion,
        });
      }
    } catch {
      setError({
        text: "Your connection was interrupted. Refresh and verify your booking before trying again.",
        redirectToStaff: false,
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (mode === "full-manage") {
    return (
      <div className="flex flex-col overflow-x-clip bg-slate-50">
        <div className="order-2 border-t border-slate-200 bg-white px-4 py-3 sm:px-6 lg:order-1 lg:border-t-0 lg:border-b">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <p className="text-[13.5px] font-bold text-slate-600">
              Only updating your flight number, pickup time (±2h), or notes?
            </p>
            <button
              type="button"
              onClick={() => selectMode("safe-edit")}
              className="inline-flex min-h-tap items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-[13px] font-black text-ink transition hover:bg-brand-hover"
            >
              <Zap size={14} aria-hidden="true" />
              Instant Safe Update (฿0 Fee)
            </button>
          </div>
        </div>
        <div className="order-1 lg:order-2">
          <BookingLookup />
        </div>
      </div>
    );
  }

  return (
    <main className="font-home min-h-[calc(100vh-70px)] bg-canvas px-4 py-6 text-plum sm:px-6 sm:py-10">
      <div className="mx-auto max-w-[980px]">
        {/* Compact Header + Mode Switcher */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-[11px] font-black uppercase tracking-[.15em] text-brand-deep">
              <Zap size={13} aria-hidden="true" />
              Instant Self-Service · ฿0 Fee
            </p>
            <h1 className="mt-2 text-[28px] font-black leading-tight tracking-[-.035em] text-plum sm:text-[36px]">
              Manage your booking
            </h1>
            <p className="mt-1 text-[14.5px] leading-6 text-slate-600">
              Apply safe trip updates immediately with zero fare change, or request a route/date change below.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Booking management mode"
            className="grid grid-cols-2 rounded-2xl border border-slate-200 bg-white p-1 shadow-[0_1px_4px_rgba(33,23,38,.05)] sm:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={true}
              onClick={() => selectMode("safe-edit")}
              className="min-h-tap rounded-xl bg-plum px-4 py-2 text-[13px] font-black text-white"
            >
              Instant Update
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={false}
              onClick={() => selectMode("full-manage")}
              className="min-h-tap rounded-xl px-4 py-2 text-[13px] font-bold text-slate-600 transition hover:text-plum"
            >
              Route / Date / Cancel
            </button>
          </div>
        </div>

        {/* Main Grid: Instant Safe-Edit Form + Rules Sidebar */}
        <div className="mt-6 grid gap-6 lg:grid-cols-[1.35fr_0.85fr]">
          {/* Primary Instant Self-Service Update Card */}
          <section
            aria-labelledby="safe-edit-heading"
            className="rounded-[26px] border border-slate-200/90 bg-white p-5 shadow-[0_6px_24px_rgba(33,23,38,.06)] sm:p-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-deep">
                  <Sparkles size={20} aria-hidden="true" />
                </span>
                <div>
                  <h2 id="safe-edit-heading" className="text-[20px] font-black leading-tight text-plum sm:text-[22px]">
                    Instant Self-Service Update
                  </h2>
                  <p className="text-[13px] font-semibold text-slate-500">
                    Auto-applied to your driver sheet · No staff wait
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-[12px] font-black text-emerald-800">
                ฿0 Fare Change
              </span>
            </div>

            {/* Allowed quick badges */}
            <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[11.5px] font-bold text-plum sm:text-[12.5px]">
              <div className="rounded-xl bg-canvas px-2.5 py-2">
                <PlaneLanding size={15} className="mx-auto mb-1 text-brand-deep" aria-hidden="true" />
                Flight number
              </div>
              <div className="rounded-xl bg-canvas px-2.5 py-2">
                <Clock3 size={15} className="mx-auto mb-1 text-brand-deep" aria-hidden="true" />
                ±2h shift (≥24h)
              </div>
              <div className="rounded-xl bg-canvas px-2.5 py-2">
                <FileText size={15} className="mx-auto mb-1 text-brand-deep" aria-hidden="true" />
                Pickup notes
              </div>
            </div>

            {sessionBooking && (
              <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-[13px] text-emerald-950">
                <p className="font-black">
                  Verified session · Booking {sessionBooking.reference}
                </p>
                <p className="mt-0.5 text-emerald-900">
                  {sessionBooking.pickup} → {sessionBooking.dropoff} · {sessionBooking.pickupDate} at{" "}
                  <strong>{sessionBooking.pickupTime}</strong>
                </p>
              </div>
            )}

            {success && (
              <div
                role="status"
                className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-[13.5px] text-emerald-950"
              >
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 size={19} className="mt-0.5 shrink-0 text-emerald-700" aria-hidden="true" />
                  <div>
                    <p className="font-black">
                      Booking {success.reference} updated immediately (฿0 fare change).
                    </p>
                    <ul className="mt-1.5 space-y-1 text-[13px] font-semibold text-emerald-900">
                      {success.edits.map((item) => (
                        <li key={item.id}>
                          {FIELD_LABELS[item.fieldChanged]}:{" "}
                          <span className="underline">{item.newValue ?? "Cleared"}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className={`mt-4 rounded-2xl border p-4 text-[13.5px] ${
                  error.redirectToStaff
                    ? "border-amber-200 bg-amber-50 text-amber-950"
                    : "border-red-200 bg-red-50 text-red-800"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    size={18}
                    className={`mt-0.5 shrink-0 ${error.redirectToStaff ? "text-amber-700" : "text-red-700"}`}
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-bold leading-6">{error.text}</p>
                    {error.redirectToStaff && (
                      <button
                        type="button"
                        onClick={() => selectMode("full-manage")}
                        className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-plum px-4 py-1.5 text-[12.5px] font-black text-white transition hover:bg-navy"
                      >
                        Switch to Staff Change Request
                        <ArrowRight size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {!sessionBooking && (
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <label className="block text-[13.5px] font-black text-plum">
                    Booking reference
                    <input
                      required
                      value={reference}
                      onChange={(e) => setReference(e.target.value.toUpperCase())}
                      placeholder="e.g. A7K9Q2"
                      maxLength={24}
                      autoComplete="off"
                      className="mt-1.5 min-h-[48px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-[15px] font-bold uppercase text-plum outline-none transition focus:border-brand focus:bg-white"
                    />
                  </label>
                  <label className="block text-[13.5px] font-black text-plum">
                    Booking email
                    <input
                      required
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      maxLength={254}
                      autoComplete="email"
                      className="mt-1.5 min-h-[48px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-[15px] text-plum outline-none transition focus:border-brand focus:bg-white"
                    />
                  </label>
                </div>
              )}

              <div className="grid gap-3.5 sm:grid-cols-2">
                <label className="block text-[13.5px] font-black text-plum">
                  Flight number <span className="font-semibold text-slate-400">(optional)</span>
                  <input
                    value={flightNumber}
                    onChange={(e) => setFlightNumber(e.target.value.toUpperCase())}
                    placeholder="e.g. TG917 or SQ706"
                    maxLength={16}
                    className="mt-1.5 min-h-[48px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-[15px] font-bold uppercase text-plum outline-none transition focus:border-brand focus:bg-white"
                  />
                </label>

                <label className="block text-[13.5px] font-black text-plum">
                  Shift pickup time <span className="font-semibold text-slate-400">(±2h, ≥24h ahead)</span>
                  <select
                    value={pickupTime}
                    onChange={(e) => setPickupTime(e.target.value)}
                    className="mt-1.5 min-h-[48px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-[15px] font-semibold text-plum outline-none transition focus:border-brand focus:bg-white"
                  >
                    <option value="">Keep current pickup time</option>
                    {TIME_SLOTS.map((slot) => (
                      <option key={slot} value={slot}>
                        {slot} (Thailand time)
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block text-[13.5px] font-black text-plum">
                Pickup notes &amp; meeting instructions{" "}
                <span className="font-semibold text-slate-400">(lobby, condo gate, WhatsApp)</span>
                <textarea
                  value={pickupNotes}
                  onChange={(e) => setPickupNotes(e.target.value)}
                  maxLength={400}
                  rows={3}
                  placeholder="e.g. Meet at North Tower lobby entrance; reachable on WhatsApp"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-[15px] text-plum outline-none transition focus:border-brand focus:bg-white"
                />
              </label>

              <label className="block text-[13.5px] font-black text-plum">
                Special requests <span className="font-semibold text-slate-400">(optional)</span>
                <textarea
                  value={specialRequests}
                  onChange={(e) => setSpecialRequests(e.target.value)}
                  maxLength={500}
                  rows={2}
                  placeholder="e.g. Folding stroller in trunk, quiet ride preferred"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-[15px] text-plum outline-none transition focus:border-brand focus:bg-white"
                />
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-[15.5px] font-black text-ink shadow-[0_6px_18px_rgba(255,138,5,.28)] transition hover:bg-brand-hover disabled:opacity-50"
              >
                <Zap size={18} aria-hidden="true" />
                {submitting ? "Applying instant update…" : "Apply Instant Update (฿0 Fee)"}
              </button>
            </form>

            {recentEdits.length > 0 && (
              <div className="mt-6 border-t border-slate-100 pt-5">
                <p className="text-[12px] font-black uppercase tracking-[.14em] text-slate-500">
                  Recent Instant Updates
                </p>
                <ul className="mt-2.5 space-y-2 text-[13px] text-slate-700">
                  {recentEdits.slice(0, 5).map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-canvas px-3.5 py-2.5"
                    >
                      <span>
                        <strong className="text-plum">{FIELD_LABELS[item.fieldChanged]}</strong> →{" "}
                        {item.newValue ?? "Cleared"}
                      </span>
                      <span className="text-[11.5px] font-semibold text-slate-500">
                        {item.createdAt.slice(0, 16).replace("T", " ")} UTC
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Side Column: Policy Clarity + Full Journey Change Escalation */}
          <aside className="space-y-4">
            <div className="rounded-[24px] border border-slate-200/90 bg-white p-5 shadow-[0_2px_10px_rgba(33,23,38,.04)]">
              <div className="flex items-center gap-2.5">
                <ShieldCheck size={20} className="text-brand-deep" aria-hidden="true" />
                <h2 className="text-[17px] font-black text-plum">What updates instantly?</h2>
              </div>
              <ul className="mt-3.5 space-y-2.5 text-[13.5px] leading-6 text-slate-600">
                <li>
                  <strong className="text-plum">Flight number:</strong> Add or correct your flight code anytime before
                  pickup so we track delays automatically.
                </li>
                <li>
                  <strong className="text-plum">Pickup notes &amp; requests:</strong> Update hotel tower, lobby pin, or
                  luggage notes instantly.
                </li>
                <li>
                  <strong className="text-plum">Pickup time (±120 min):</strong> Shift earlier or later by up to 2 hours
                  on the same date when pickup is <strong>at least 24 hours away</strong>.
                </li>
              </ul>
            </div>

            <div className="rounded-[24px] border border-slate-200/90 bg-navy p-5 text-white">
              <div className="flex items-center gap-2.5">
                <CalendarClock size={20} className="text-brand" aria-hidden="true" />
                <h2 className="text-[17px] font-black text-white">Changing route, date, or vehicle?</h2>
              </div>
              <p className="mt-2 text-[13.5px] leading-6 text-white/80">
                Changes that alter your destination, travel date, vehicle class, or shifts within 24 hours require a
                quick fare check and staff approval.
              </p>
              <button
                type="button"
                onClick={() => selectMode("full-manage")}
                className="mt-4 inline-flex min-h-tap w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-[13.5px] font-black text-plum transition hover:bg-brand-wash"
              >
                Open Full Booking Management
                <ArrowRight size={15} aria-hidden="true" />
              </button>
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2.5 inline-flex min-h-tap w-full items-center justify-center gap-2 rounded-full bg-white/12 px-5 py-2.5 text-[13px] font-bold text-white ring-1 ring-white/20 transition hover:bg-white/20"
              >
                <MessageCircle size={15} aria-hidden="true" />
                Urgent &lt;24h Help ({WHATSAPP})
              </a>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
