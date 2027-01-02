"use client";

import { Luggage, MapPin, Users, X } from "lucide-react";
import { useState } from "react";
import { Modal, ModalTitle } from "@/components/ui/modal";

type Leg = {
  reference: string;
  title: string;
  date: string;
  time: string;
  from: string;
  to: string;
  fromRaw?: string | null;
  toRaw?: string | null;
  fromMapUrl?: string | null;
  toMapUrl?: string | null;
  fromHasExactPin?: boolean;
  toHasExactPin?: boolean;
  passengers: number;
  luggage: number;
  vehicle: string;
};

function legLocationValue(address: string, mapUrl?: string | null, hasExactPin?: boolean, raw?: string | null) {
  const title = raw ?? address;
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

// "18/10/2026 — 09:00 am", same as the Upcoming rides details.
const dateTime = (date: string, time: string) => { const [y, m, d] = date.split("-"); const [h = 0, min = 0] = time.split(":").map(Number); return `${d}/${m}/${y} — ${String(h % 12 || 12).padStart(2, "0")}:${String(min).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
const vehicleName = (v: string) => { const t = v.replace(/_/g, " "); return t.charAt(0).toUpperCase() + t.slice(1); };

/** A green "First trip" / "Second trip" pill (which journey of the round trip the row shows) in the
 * bookings list; opens the other journey (the second trip, or the finished first trip once the row
 * shows the second). */
export function RoundtripPill({ leg, label }: { leg: Leg; label: "First trip" | "Second trip" }) {
  const [open, setOpen] = useState(false);
  const rows: [string, React.ReactNode][] = [
    ["Passengers & luggage", <span key="pl" className="inline-flex items-center gap-3"><span className="inline-flex items-center gap-1"><Users size={15} aria-hidden="true" />{leg.passengers}</span><span className="inline-flex items-center gap-1"><Luggage size={15} aria-hidden="true" />{leg.luggage}</span></span>],
    ["Vehicle", vehicleName(leg.vehicle)],
    ["Date", dateTime(leg.date, leg.time).split(" — ")[0]],
          ["Time", dateTime(leg.date, leg.time).split(" — ")[1]],
    ["From", legLocationValue(leg.from, leg.fromMapUrl, leg.fromHasExactPin, leg.fromRaw)],
    ["To", legLocationValue(leg.to, leg.toMapUrl, leg.toHasExactPin, leg.toRaw)],
  ];
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label={`${label}: see the ${leg.title.toLowerCase()} for ${leg.reference}`} className="mt-1 inline-flex rounded-full bg-line-green px-2.5 py-0.5 text-[12px] font-bold text-white hover:brightness-95">{label}</button>
    {open && <Modal open onClose={() => setOpen(false)} sheet overlayClassName="bg-black/40" className="max-w-md rounded-t-3xl p-5 sm:rounded-3xl">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div><ModalTitle className="text-[18px] font-black">{leg.title}</ModalTitle><p className="font-mono text-[12.5px] text-slate-500">{leg.reference}</p></div>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-full p-1.5 hover:bg-slate-100"><X size={18} /></button>
      </div>
      <dl className="grid gap-2 rounded-2xl bg-slate-50 p-4 text-[13.5px]">
        {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>)}
      </dl>
    </Modal>}
  </>;
}
