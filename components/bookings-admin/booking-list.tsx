"use client";

import { Fragment, useState, type ReactNode } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { BookingFilterButton } from "@/components/bookings-admin/filter-button";
import { useBookingFilter } from "@/lib/booking-filter-store";
import { bangkokToday, matchesFilter } from "@/lib/booking-filter";

export type BookingListRow = {
  reference: string; pickupDate: string; driverId: string | null;
  paymentStatus: string; status: string; legDone: boolean; search: string; content: ReactNode;
};

const dateLabel = (value: string) => value.split("-").reverse().join("/");
const tool = "inline-flex min-h-[46px] items-center justify-center gap-2 rounded-[10px] border border-slate-200 bg-white px-4 py-2 text-[14px] text-slate-800 hover:border-[#FF8A05]";

// Server-rendered booking cells retain their existing actions. Only the visible list is filtered here.
export function BookingList({ rows, empty, viewPicker }: { rows: BookingListRow[]; empty: string; viewPicker: ReactNode }) {
  const filter = useBookingFilter();
  const [search, setSearch] = useState("");
  const [range, setRange] = useState({ from: "", to: "" });
  const [draft, setDraft] = useState(range);
  const [dateOpen, setDateOpen] = useState(false);
  const [page, setPage] = useState(1);
  const invalid = Boolean(draft.from && draft.to && draft.from > draft.to);
  const query = search.trim().toLocaleLowerCase();
  const filtered = rows.filter((row) => matchesFilter(row, filter, bangkokToday())
    && (!query || row.search.toLocaleLowerCase().includes(query))
    && (!range.from || row.pickupDate >= range.from) && (!range.to || row.pickupDate <= range.to));
  const pages = Math.max(1, Math.ceil(filtered.length / 20));
  const current = Math.min(page, pages);
  const visible = filtered.slice((current - 1) * 20, current * 20);
  return <section aria-label="Booking list">
    <div className="my-5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
        <BookingFilterButton />
        <label className="flex min-h-[46px] min-w-0 flex-1 items-center gap-2 rounded-[10px] border border-[#FF8A05] bg-white px-3 sm:w-[300px]">
          <Search size={18} aria-hidden="true" className="shrink-0 text-slate-500" />
          <input type="search" aria-label="Search bookings" placeholder="Reference, customer or route" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} className="w-full min-w-0 bg-transparent text-[14px] text-slate-900 outline-none" />
        </label>
      </div>
      <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
        <Popover open={dateOpen} onOpenChange={(open) => { if (open) setDraft(range); setDateOpen(open); }}>
          <PopoverTrigger asChild><button type="button" aria-label="Pickup date range" className={tool}><CalendarDays size={18} aria-hidden="true" /><span>{range.from || range.to ? `${range.from ? dateLabel(range.from) : "Any date"} – ${range.to ? dateLabel(range.to) : "Any date"}` : "All dates"}</span><ChevronDown size={16} aria-hidden="true" /></button></PopoverTrigger>
          <PopoverContent align="end" className="w-[min(360px,calc(100vw-32px))] rounded-xl border-slate-200 bg-white p-4 text-slate-900" aria-label="Pickup date range">
            <h2 className="font-semibold">Pickup date range</h2>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="text-sm">From<input type="date" aria-label="From date" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-slate-200 px-2" /></label>
              <label className="text-sm">To<input type="date" aria-label="To date" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-slate-200 px-2" /></label>
            </div>
            {invalid && <p role="alert" className="mt-2 text-sm text-red-700">The end date must be on or after the start date.</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className={tool} onClick={() => { setDraft({ from: "", to: "" }); setRange({ from: "", to: "" }); setPage(1); setDateOpen(false); }}>Clear</button>
              <button type="button" disabled={invalid} className="rounded-[10px] bg-[#FF8A05] px-4 text-sm font-medium text-white disabled:opacity-50" onClick={() => { setRange(draft); setPage(1); setDateOpen(false); }}>Apply</button>
            </div>
          </PopoverContent>
        </Popover>
        {viewPicker}
      </div>
    </div>
    <div className="overflow-hidden rounded-[15px] border border-slate-200 bg-white">
      <div className="overflow-x-auto" role="region" aria-label="Bookings table" tabIndex={0}>
        <table className="w-full min-w-[1080px] text-left text-[13px]">
          <thead className="border-b border-slate-200 bg-[#FAFAFA] text-slate-600"><tr>{["Date & time", "Customer name", "From", "To", "Vehicle", "Reference ID", "Payment", "Driver", "Actions"].map((label) => <th key={label} scope="col" className="h-14 whitespace-nowrap px-4 font-medium">{label}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">{visible.map((row) => <Fragment key={row.reference}>{row.content}</Fragment>)}{!visible.length && <tr><td colSpan={9} className="px-5 py-16 text-center text-slate-500">{rows.length ? "No bookings match these filters." : empty}</td></tr>}</tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-4 text-[12px] text-slate-500">
        <p role="status">{filtered.length ? `${(current - 1) * 20 + 1}–${Math.min(current * 20, filtered.length)}` : "0"} of {filtered.length} bookings · latest loaded records</p>
        <div className="flex items-center gap-3"><button type="button" aria-label="Previous page" disabled={current === 1} onClick={() => setPage(current - 1)} className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"><ChevronLeft size={16} /></button><span>Page {current} of {pages}</span><button type="button" aria-label="Next page" disabled={current === pages} onClick={() => setPage(current + 1)} className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"><ChevronRight size={16} /></button></div>
      </div>
    </div>
  </section>;
}
