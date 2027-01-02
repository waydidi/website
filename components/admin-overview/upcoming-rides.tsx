"use client";

import { RouteStopsDetails } from "@/components/route-stops-details";
import { useCloseOutside } from "@/lib/use-close-outside";
import { ArrowRight, ImagePlus, LoaderCircle, Luggage, MapPin, Plane, Users, X } from "lucide-react";
import { Modal, ModalTitle } from "@/components/ui/modal";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DriverPicker, type PickerDriver } from "@/components/bookings-admin/driver-picker";
import { includesKohChangFerry } from "@/lib/booking-form";
import { paymentPill } from "@/lib/payment-pill";
import { shrinkFormImages } from "@/lib/shrink-image";
import { LegPriceSheet } from "@/components/bookings-admin/leg-price-sheet";
import { ResendCardButton } from "@/components/bookings-admin/resend-card";
import { SendEmailButton } from "@/components/bookings-admin/send-email-button";
import { EvidenceSheet } from "@/components/drivers/evidence-sheet";
import type { EditableBooking } from "@/components/bookings-admin/booking-edit";
import { CopyTextButton } from "@/components/bookings-admin/copy-text";

export type UpcomingRide = { routeStopsJson?: string | null; reference: string; pickupDate: string; pickupTime: string; pickup: string; dropoff: string; pickupRaw?: string | null; dropoffRaw?: string | null; fromMapUrl?: string | null; toMapUrl?: string | null; fromHasExactPin?: boolean; toHasExactPin?: boolean; name: string; vehicle: string; passengers: number; luggage: number; total?: number; paymentStatus?: string; status: string; driver: string | null; driverId: string | null; driverStatus?: string | null; flightNumber?: string | null; flightStatus?: string | null; customerEmail?: string | null; emailStatus?: string | null; lastEmailSentAt?: string | null; roundtrip?: boolean; leg?: "outbound" | "return"; /** Round trip: false for the booking's other journey, listed only by the Completed filter. */ primary?: boolean; /** This journey is done (its Drop is confirmed). */ legDone?: boolean; /** Round trip paid in two parts: the price to collect for each trip; `total` is then this trip's part. */ split?: { first: number; second: number } | null; /** The booking's whole price. */ bookingTotal?: number; /** The customer's ride-status page. */ rideUrl?: string | null; /** The assigned driver's job page. */ driverUrl?: string | null; /** Driver cost set in Telegram ("Set cost"); null until then. */ cost?: number | null; /** What "Edit" on the card changes (booking cards). */ edit?: EditableBooking };

function rideLocationValue(address: string, mapUrl?: string | null, hasExactPin?: boolean, rawAddress?: string | null) {
  const title = rawAddress ?? address;
  if (!mapUrl) return <span title={title}>{address}</span>;
  return (
    <span className="flex flex-col items-end gap-0.5">
      <span title={title}>{address}</span>
      <a
        href={mapUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={hasExactPin ? "Open exact pin on Google Maps" : "Open address on Google Maps"}
        className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand-darker hover:underline underline-offset-2"
      >
        <MapPin size={12} className="shrink-0" aria-hidden="true" />
        {hasExactPin ? "View pin" : "Open map"}
      </a>
    </span>
  );
}

/** Formats a flight status string into a compact label and color class for RideCard. */
export function flightBadgeMeta(status?: string | null): { label: string | null; className: string } {
  const raw = status?.trim() ?? "";
  if (!raw) return { label: null, className: "border-slate-200 bg-slate-50 text-slate-700" };
  const norm = raw.toLowerCase().replace(/[\s-]+/g, "_");
  const label = raw.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
  if (norm.includes("cancel") || norm.includes("divert")) {
    return { label, className: "border-red-200 bg-red-50 text-red-700" };
  }
  if (norm.includes("delay")) {
    return { label, className: "border-amber-200 bg-amber-50 text-amber-800" };
  }
  if (norm.includes("land") || norm.includes("on_time") || norm.includes("arriv") || norm.includes("sched") || norm.includes("active")) {
    return { label, className: "border-emerald-200 bg-emerald-50 text-emerald-700" };
  }
  return { label, className: "border-slate-200 bg-slate-50 text-slate-700" };
}

// The badge follows the driver's trip status once a driver is assigned.
const STATUS: Record<string, [string, string]> = {
  assigned: ["Assigned", "bg-emerald-50 text-emerald-700"],
  going_to_standby: ["On the way", "bg-blue-50 text-blue-700"],
  standby: ["Standing by", "bg-amber-50 text-amber-800"],
  passenger_verified: ["Passenger verified", "bg-cyan-50 text-cyan-800"],
  trip_started: ["Customer on the way", "bg-purple-50 text-purple-700"],
  passenger_picked_up: ["Customer on the way", "bg-purple-50 text-purple-700"],
  completed: ["Completed", "bg-emerald-100 text-emerald-800"],
  no_show: ["No-show", "bg-red-50 text-red-700"],
};
const badge = (r: UpcomingRide): [string, string] => !r.driverId ? ["Not assigned", "bg-red-50 text-red-700"] : STATUS[r.driverStatus ?? "assigned"] ?? STATUS.assigned;

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// Formatted by hand so the server and browser render the same text.
const day = (d: string) => { const [y, m, n] = d.split("-").map(Number); const w = new Date(Date.UTC(y, m - 1, n)).getUTCDay(); return `${DAYS[w]} ${n} ${MONTHS[m - 1]}`; };

// "27/09/2026 — 01:15 am", same as the form answers panel.
const dateTime = (date: string, time: string) => { const [y, m, d] = date.split("-"); const [h = 0, min = 0] = time.split(":").map(Number); return `${d}/${m}/${y} — ${String(h % 12 || 12).padStart(2, "0")}:${String(min).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
const payment = paymentPill;
const vehicleName = (v: string) => { const t = v.replace(/_/g, " "); return t.charAt(0).toUpperCase() + t.slice(1); };

/** The Price row with a "!" on the left that opens what the price includes (Koh Chang car ferry tickets when the ride starts or ends there). */
function PriceRow({ r }: { r: UpcomingRide }) {
  const [open, setOpen] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const box = useCloseOutside<HTMLDivElement>(open, () => setOpen(false));
  const ferry = includesKohChangFerry(r.pickup, r.dropoff);
  const items = ["Private vehicle with driver", "Fuel and driver costs", ...(ferry ? [`Koh Chang car ferry tickets for all ${r.passengers} ${r.passengers === 1 ? "passenger" : "passengers"}`] : [])];
  return <div ref={box} className="relative flex justify-between gap-3">
    <dt className="shrink-0 text-slate-500">
      Price
    </dt>
    <dd className="flex items-center justify-end gap-1.5 text-right font-semibold"><button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label="What's included" className="grid size-[18px] place-items-center rounded-full bg-brand text-[11px] font-black leading-none text-white hover:bg-brand-strong">!</button>{r.roundtrip && r.status === "confirmed" && r.bookingTotal ? <button type="button" onClick={() => setSplitting(true)} aria-label={r.split ? `Price ${r.total?.toLocaleString("en-US")} baht, change the split` : "Split the price into two payments"} className="font-semibold underline decoration-dotted underline-offset-4">{`THB ${(r.total ?? 0).toLocaleString("en-US")}`}</button> : r.total ? `THB ${r.total.toLocaleString("en-US")}` : "Not set"}</dd>
    {splitting && r.bookingTotal ? <LegPriceSheet reference={r.reference} total={r.bookingTotal} split={r.split ?? null} onClose={() => setSplitting(false)} /> : null}
    {open && <div role="dialog" aria-label="What's included" className="absolute right-0 top-[calc(100%+6px)] z-20 w-[260px] rounded-xl border border-slate-200 bg-white p-3 text-[13px] shadow-lg">
      <p className="mb-1.5 font-bold">What&apos;s included</p>
      <ul className="grid gap-1">{items.map((i) => <li key={i} className={`flex gap-1.5 ${i.startsWith("Koh Chang") ? "font-semibold text-[#2F7A6B]" : "text-slate-700"}`}><span aria-hidden>✓</span>{i}</li>)}</ul>
    </div>}
  </div>;
}

/** One ride: journey details above (with a details panel), driver picker left and assignment status right. */
export function RideCard({ r, drivers, open, onToggle, onAddDriver, actions, noAssign = false }: { r: UpcomingRide; drivers: PickerDriver[]; open: boolean; onToggle: () => void; onAddDriver: () => void; /** Shown in the top-right corner (e.g. delete). */ actions?: React.ReactNode; /** Hide the driver picker and assignment status (Overview). */ noAssign?: boolean }) {
  const [evidence, setEvidence] = useState(false);
  return <div className="grid gap-3">
    {evidence && <EvidenceSheet reference={r.reference} leg={r.leg} onClose={() => setEvidence(false)} />}
    <div className="min-w-0">
      <div className="flex items-start justify-between gap-2">
      <p className="flex flex-wrap items-center gap-y-1 text-[12px] font-semibold text-slate-500"><span>{day(r.pickupDate)} · {r.pickupTime} · <span className="font-mono">{r.reference}</span></span>{r.roundtrip && <span className="ml-1.5 rounded-full bg-line-green px-2 py-0.5 text-[10.5px] font-bold text-white">{r.leg === "return" ? "Second trip" : "First trip"}</span>}{r.status === "pending_payment" && <span className="ml-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-bold text-amber-800">Awaiting payment</span>}{r.flightNumber && (() => { const flight = flightBadgeMeta(r.flightStatus); return <span className={`ml-1.5 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${flight.className}`}><Plane size={11} className="shrink-0" aria-hidden="true" /><span className="font-mono">{r.flightNumber}</span>{flight.label && <span>· {flight.label}</span>}</span>; })()}</p>
      {actions && <div className="-mr-2 -mt-2 shrink-0">{actions}</div>}
      </div>
      <p className="mt-1 truncate text-[15px] font-black">{r.name}</p>
      <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[14px] font-semibold text-slate-700"><span className="truncate" title={r.pickupRaw ?? r.pickup}>{r.pickup}</span><ArrowRight size={14} className="shrink-0 text-slate-400" aria-hidden="true" /><span className="truncate" title={r.dropoffRaw ?? r.dropoff}>{r.dropoff}</span></p>
      <div className="mt-1.5 flex items-center gap-4 text-[13px] text-slate-600">
        <span className="inline-flex items-center gap-1.5" aria-label={`${r.passengers} passengers`}><Users size={16} className="shrink-0 text-slate-500" aria-hidden="true" />{r.passengers}</span>
        <span className="inline-flex items-center gap-1.5" aria-label={`${r.luggage} bags`}><Luggage size={16} className="shrink-0 text-slate-500" aria-hidden="true" />{r.luggage}</span>
        <span className="truncate">{r.vehicle.replace(/_/g, " ")}</span>
        <button type="button" aria-expanded={open} onClick={onToggle} className="ml-auto shrink-0 font-semibold text-brand-darker underline underline-offset-4">{open ? "Hide details" : "See details"}</button>
      </div>
      {open && <dl className="mt-3 grid gap-2 rounded-2xl bg-slate-50 p-4 text-[13.5px]">
        {([
          ["Passengers & luggage", <span key="pl" className="inline-flex items-center gap-3"><span className="inline-flex items-center gap-1"><Users size={15} aria-hidden="true" />{r.passengers}</span><span className="inline-flex items-center gap-1"><Luggage size={15} aria-hidden="true" />{r.luggage}</span></span>],
          ["Vehicle", vehicleName(r.vehicle)],
          ["Date", dateTime(r.pickupDate, r.pickupTime).split(" — ")[0]],
          ["Time", dateTime(r.pickupDate, r.pickupTime).split(" — ")[1]],
          ["From", rideLocationValue(r.pickup, r.fromMapUrl, r.fromHasExactPin, r.pickupRaw)],
          ["To", rideLocationValue(r.dropoff, r.toMapUrl, r.toHasExactPin, r.dropoffRaw)],
          ["Price", null],
          ...(r.cost !== undefined ? [["Cost", r.cost != null ? `THB ${r.cost.toLocaleString("en-US")}` : <span key="cost" className="font-normal text-slate-400">Not set</span>] as [string, React.ReactNode]] : []),
          ["Payment", <span key="pay" className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold ${payment(r.paymentStatus)[1]}`}>{payment(r.paymentStatus)[0]}</span>],
          ...(r.rideUrl ? [["Customer link", <CopyTextButton key="ride" icon="link" text={r.rideUrl} label={`Copy customer link for ${r.reference}`} />] as [string, React.ReactNode]] : []),
          ...(r.driverUrl ? [["Driver link", <CopyTextButton key="drv" icon="link" text={r.driverUrl} label={`Copy driver link for ${r.reference}`} />] as [string, React.ReactNode]] : []),
          ...(r.status === "confirmed" ? [["Telegram", <ResendCardButton key="tg" reference={r.reference} />] as [string, React.ReactNode]] : []),
          ...(r.status === "confirmed" || r.status === "completed" ? [["Send email", <SendEmailButton key="email" reference={r.reference} variant="link" lastSentAt={r.lastEmailSentAt} customerEmail={r.customerEmail} />] as [string, React.ReactNode]] : []),
          ["Evidence", <button key="ev" type="button" onClick={() => setEvidence(true)} className="font-semibold text-brand-darker underline underline-offset-4">See</button>],
          // Built from the booking's current details each time, so an edited booking downloads as a new PDF with the same reference.
          ...(r.status === "confirmed" || r.status === "completed"
            ? [["PDF", <a key="pdf" href={`/api/admin/bookings/${encodeURIComponent(r.reference)}/confirmation`} download className="font-semibold text-brand-darker underline underline-offset-4">Download</a>] as [string, React.ReactNode]]
            : []),
        ] as [string, React.ReactNode][]).map(([k, v]) => k === "Price" ? <PriceRow key={k} r={r} /> : <div key={k} className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>)}
      </dl>}
      {open && r.leg !== "return" && <RouteStopsDetails routeStopsJson={r.routeStopsJson} />}
    </div>
    {!noAssign ? <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <DriverPicker reference={r.reference} leg={r.leg} drivers={drivers} current={r.driverId} canAssign={r.status === "confirmed"} onAddDriver={onAddDriver} />
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {r.status === "confirmed" && <SendEmailButton reference={r.reference} variant="pill" lastSentAt={r.lastEmailSentAt} customerEmail={r.customerEmail} />}
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-bold ${badge(r)[1]}`}>{badge(r)[0]}</span>
      </div>
    </div> : r.status === "confirmed" ? <div className="flex items-center justify-end">
      <SendEmailButton reference={r.reference} variant="pill" lastSentAt={r.lastEmailSentAt} customerEmail={r.customerEmail} />
    </div> : null}
  </div>;
}

// Upcoming rides: actionable dispatch cards with direct driver assignment and 1-tap email.
export function UpcomingRides({ rides, drivers }: { rides: UpcomingRide[]; drivers: PickerDriver[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [addFor, setAddFor] = useState<{ reference: string; leg?: "outbound" | "return" } | null>(null);
  // 3 rides at first; each "Show more" adds 2 (or the 1 that is left).
  const [shown, setShown] = useState(3);
  const left = rides.length - shown;
  // Scrolling down to the "Show more" row loads the next rides, as if it were tapped. Only a scroll by
  // the user triggers it (not the page opening with the row already in view); the button still works.
  const more = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (left <= 0) return;
    let last = 0;
    const onScroll = () => {
      const row = more.current;
      if (!row || Date.now() - last < 400) return;
      const { top } = row.getBoundingClientRect();
      if (top < window.innerHeight - 24 && top > 0) { last = Date.now(); setShown((n) => Math.min(rides.length, n + 2)); }
    };
    // Captured, so it also hears scrolling inside the admin layout's own scroll area.
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, [left, rides.length]);
  return <section aria-labelledby="upcoming-heading" className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white">
    <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
      <h2 id="upcoming-heading" className="text-[15px] font-black">Upcoming rides</h2>
      <Link href="/admin/bookings" className="text-[13px] font-bold text-brand-darker hover:underline">See all →</Link>
    </div>
    {rides.length === 0 ? <p className="p-4 text-[14px] text-slate-500">No upcoming rides.</p> : <ul className="divide-y divide-slate-100">
      {rides.slice(0, shown).map((r) => {
        const key = `${r.reference}:${r.leg ?? "outbound"}`;
        return <li key={key} className="px-4 py-3"><RideCard r={r} drivers={drivers} open={open === key} onToggle={() => setOpen(open === key ? null : key)} onAddDriver={() => setAddFor({ reference: r.reference, leg: r.leg })} /></li>;
      })}
    </ul>}
    {left > 0 && <div ref={more} className="flex justify-center border-t border-slate-100 py-2.5">
      <button type="button" onClick={() => setShown((n) => n + Math.min(2, left))} className="rounded-full px-4 py-1.5 text-[13.5px] font-bold text-brand-darker hover:bg-brand-wash">Show more ({left} more {left === 1 ? "ride" : "rides"})</button>
    </div>}
    {addFor && <AddDriverDialog reference={addFor.reference} leg={addFor.leg} onClose={() => setAddFor(null)} />}
  </section>;
}

function ImageField({ name, label, optional }: { name: string; label: string; optional?: boolean }) {
  const [preview, setPreview] = useState("");
  return <label className="grid gap-1 text-[13px] font-semibold">{label}
    <span className="relative flex h-28 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-300 bg-slate-50 text-slate-500 hover:border-brand">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {preview ? <img src={preview} alt="" className="h-full w-full object-cover" /> : <span className="flex flex-col items-center gap-1 text-[12px] font-medium"><ImagePlus size={20} />Upload image</span>}
      <input type="file" name={name} accept="image/jpeg,image/png,image/webp" required={!optional} className="absolute inset-0 opacity-0" onChange={(e) => { const f = e.target.files?.[0]; setPreview(f ? URL.createObjectURL(f) : ""); }} />
    </span>
  </label>;
}

// Temporary (outsourced) driver: saved as a driver, then assigned to this ride.
export function AddDriverDialog({ reference, leg = "outbound", onClose, onDone }: { reference: string; leg?: "outbound" | "return"; onClose: () => void; onDone?: (driverUrl?: string) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = "h-10 rounded-lg border border-slate-200 px-3 text-[14px] font-normal outline-none focus:border-brand";

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const form = new FormData(e.currentTarget);
      form.set("driverType", "outsource");
      await shrinkFormImages(form);
      const res = await fetch("/api/admin/drivers", { method: "POST", body: form });
      const out = await res.json().catch(() => ({})) as { error?: string; driver?: { id: string } };
      if (!res.ok || !out.driver) throw new Error(out.error ?? (res.status === 413 ? "The photos are too large. Use smaller photos." : `The driver could not be saved (error ${res.status}). Please try again.`));
      const assign = await fetch("/api/admin/operations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "assign", bookingReference: reference, leg, driverId: out.driver.id }) });
      const a = await assign.json().catch(() => ({})) as { error?: string; driverUrl?: string };
      if (!assign.ok) throw new Error(a.error ?? "Driver saved, but could not be assigned.");
      onClose();
      if (onDone) onDone(a.driverUrl); else router.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Something went wrong."); }
    finally { setBusy(false); }
  }

  return <Modal open onClose={onClose} locked={busy} sheet overlayClassName="bg-black/40" asChild>
    <form onSubmit={submit} className="max-h-[92vh] max-w-lg overflow-y-auto rounded-t-2xl p-5 sm:rounded-2xl">
      <div className="flex items-start justify-between gap-3">
        <div><ModalTitle className="text-[18px] font-black">Add driver</ModalTitle><p className="text-[12.5px] text-slate-500">Temporary outsourced driver for {reference}</p></div>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1.5 hover:bg-slate-100"><X size={18} /></button>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-[13px] font-semibold">Driver name<input name="fullName" required minLength={2} maxLength={100} className={input} /></label>
        <label className="grid gap-1 text-[13px] font-semibold">Phone number<input name="phone" type="tel" required pattern="[+0-9() .\-]{7,30}" className={input} /></label>
        <label className="grid gap-1 text-[13px] font-semibold">Car plate<input name="carPlate" required minLength={2} maxLength={30} className={`${input} uppercase`} /></label>
        <label className="grid gap-1 text-[13px] font-semibold">Vehicle<input name="vehicle" required minLength={2} maxLength={150} placeholder="e.g. Toyota Fortuner, white" className={input} /></label>
        <label className="grid gap-1 text-[13px] font-semibold">Vehicle type<select name="vehicleType" required defaultValue="" className={input}><option value="" disabled>Choose</option><option value="sedan">Sedan</option><option value="suv">SUV</option><option value="minivan">Minivan</option></select></label>
        <ImageField name="profilePhoto" label="Profile photo (optional)" optional />
        <ImageField name="idImage" label="Driving License/Thai ID" />
        <ImageField name="carImage" label="Car picture" />
      </div>
      {error && <p role="alert" className="mt-3 text-[13px] font-semibold text-red-600">{error}</p>}
      <button type="submit" disabled={busy} className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand text-[14px] font-bold text-white disabled:opacity-60">{busy && <LoaderCircle size={16} className="animate-spin" />}Save & assign driver</button>
    </form>
  </Modal>;
}
