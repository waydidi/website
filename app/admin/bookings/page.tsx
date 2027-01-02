import { bookingRouteStopSnapshots } from "@/lib/booking-route-stop-snapshots";
import { SensitiveValue } from "@/components/admin-sensitive/reveal";
import { canSeeFullPii } from "@/lib/sensitive-access-rules";
import { maskTail } from "@/lib/field-crypto";
import { openPii, PII_COLUMNS } from "@/lib/pii";
import { RouteStopsDetails } from "@/components/route-stops-details";
import { and, desc, eq, inArray, isNull, like , isNotNull} from "drizzle-orm";
import {
  CalendarDays,
  FileDown,
  FileText,
  MapPin,
  MapPinned,
  Trash2,
} from "lucide-react";
import {
  bookingLegLocationMeta,
  loadBookingQuotePlaceIds,
  type BookingLocationCoords,
} from "@/lib/booking-location-links";
import { formatBookingLocationDisplay } from "@/lib/place-display-name";
import { getDb } from "@/db";
import { bookingAssignments, bookingCosts, bookings, bookingSources, bookingStorefronts, bookingTaxInvoices, bookingForms, drivers, journeyLegs } from "@/db/schema";
import { EditDriverButton } from "@/components/bookings-admin/edit-driver";
import { BookingDeleteButton } from "@/components/booking-delete-button";
import { CopyTextButton } from "@/components/bookings-admin/copy-text";
import { SendJobButton } from "@/components/bookings-admin/send-job";
import { RoundtripPill } from "@/components/bookings-admin/roundtrip-pill";
import { BookingList } from "@/components/bookings-admin/booking-list";
import { BookingCards } from "@/components/bookings-admin/booking-cards";
import { fullName } from "@/lib/person-name";
import { bookingAddonLabels } from "@/lib/booking-addon-requests";
import { CreateMenu } from "@/components/bookings-admin/create-menu";
import { BookingFilterButton } from "@/components/bookings-admin/filter-button";
import { ViewPicker } from "@/components/bookings-admin/view-picker";
import { FormsTable } from "@/components/bookings-admin/form-requests";
import { requireWaydidiAdmin } from "@/lib/admin";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { rideUrl } from "@/lib/trip-access";
import { legSplits } from "@/lib/leg-prices";
import { assignedDriverUrls } from "@/lib/trip-links";
import Link from "next/link";
import { NotionCalendar } from "@/components/bookings-admin/notion-calendar";
import { AdminKeyLogin } from "@/components/admin-key-login";
import { PaymentReconciliationButton } from "@/components/payment-reconciliation-button";
import { backfillUnifiedPaymentFields } from "@/lib/payment-backfill";
import { editableFrom } from "@/lib/booking-edit";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Bookings · Waydidi operations",
  robots: { index: false, follow: false },
};

function formatMapTitle(hasExactPin: boolean, coords: BookingLocationCoords | null): string {
  if (hasExactPin && coords) {
    return `Open exact pin (${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}) on Google Maps`;
  }
  return "Open address on Google Maps";
}

function LocationMapLink({
  url,
  hasExactPin,
  coords,
}: {
  url: string | null;
  hasExactPin: boolean;
  coords: BookingLocationCoords | null;
}) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      title={formatMapTitle(hasExactPin, coords)}
      className="mt-1 inline-flex max-w-full items-center gap-1 text-[11.5px] font-medium text-slate-500 transition hover:text-brand-darker hover:underline underline-offset-2"
    >
      <MapPin size={12} className="shrink-0 text-brand-darker" aria-hidden="true" />
      <span className="truncate">{hasExactPin ? "View pin" : "Open map"}</span>
    </a>
  );
}

export default async function BookingAdminPage({ searchParams }: { searchParams: Promise<{ view?: string; type?: string; mode?: string; form?: string; open?: string }> }) {
  const access = await requireWaydidiAdmin("/admin/bookings");
  if (!access.authorized) {
    return <AdminKeyLogin configured={access.configured} />;
  }
  const q = await searchParams;
  const requestHeaders = await headers();
  const view = q.form || q.view === "forms" ? "forms" : q.view === "bin" ? "bin" : "active";
  const type = q.type === "hourly" ? "hourly" : q.type === "tour" ? "tour" : "transfer";
  const mode = q.mode === "calendar" ? "calendar" : q.mode === "board" ? "board" : q.mode === "cards" || q.open ? "cards" : "list";
  await backfillUnifiedPaymentFields();

  const allRows = await getDb()
    .select()
    .from(bookings)
    .orderBy(desc(bookings.createdAt))
    .limit(100);
  // Tax invoice requests (the table may not exist yet before its migration runs).
  const taxRows = await getDb().select().from(bookingTaxInvoices).limit(500).catch(() => []);
  // Tax IDs are encrypted at rest once PII_ENCRYPTION_KEY is set; staff see them masked, owner and finance can Show.
  const taxByBooking = new Map(await Promise.all(taxRows.map(async (tax) => {
    const plain = await openPii(tax.taxId, PII_COLUMNS.taxInvoiceTaxId).catch(() => null);
    return [tax.bookingReference, { masked: plain === null ? "unreadable" : maskTail(plain) }] as const;
  })));
  const canRevealPii = canSeeFullPii(access.user.role);
  const formsReceived = (await getDb().select({ token: bookingForms.token }).from(bookingForms).where(eq(bookingForms.status, "submitted")).catch(() => [])).length;
  // The bin is read on its own so older binned bookings still show.
  const binRows = await getDb().select().from(bookings).where(and(eq(bookings.status, "binned"),isNotNull(bookings.purgeAfter))).orderBy(desc(bookings.binnedAt)).limit(200);
  const routeStopSnapshots = await bookingRouteStopSnapshots([...allRows, ...binRows].map(row => row.reference));
  const activeRows = allRows.filter((row) => row.status !== "binned");
  const quotePlaceIds = await loadBookingQuotePlaceIds([...activeRows, ...binRows].map((r) => r.fareQuoteId));
  const legMaps = (row: (typeof activeRows)[number], leg: "outbound" | "return") => {
    const meta = bookingLegLocationMeta(row, leg, row.fareQuoteId ? quotePlaceIds.get(row.fareQuoteId) : null);
    return row.serviceType === "hourly"
      ? { ...meta, toMapUrl: null, toHasExactPin: false, toCoords: null }
      : meta;
  };
  const legDisplay = (row: (typeof activeRows)[number], side: { from: string; to: string }) => {
    const from = formatBookingLocationDisplay({ address: side.from, pricingArea: row.pricingArea });
    const to =
      row.serviceType === "hourly"
        ? { primary: side.to, secondary: null, isGenericFallback: false }
        : formatBookingLocationDisplay({ address: side.to, pricingArea: row.pricingArea });
    return { from, to };
  };
  const [driverRows, assignmentRows, doneLegs] = await Promise.all([
    getDb().select({ id: drivers.id, name: drivers.fullName, phone: drivers.phone, email: drivers.email, area: drivers.baseLocation, vehicle: drivers.vehicle, plate: drivers.carPlate, vehicleType: drivers.vehicleType, photoKey: drivers.photoKey, status: drivers.status }).from(drivers),
    getDb().select({ ref: bookingAssignments.bookingReference, leg: bookingAssignments.leg, driverId: bookingAssignments.driverId, status: bookingAssignments.currentStatus }).from(bookingAssignments).where(isNull(bookingAssignments.revokedAt)),
    // Trips already completed (driver's Drop confirmed, or all three evidence photos in).
    getDb().select({ ref: journeyLegs.bookingReference, leg: journeyLegs.leg }).from(journeyLegs).where(inArray(journeyLegs.status, ["completed", "no_show"])).catch(() => []),
  ]);
  const firstTripDone = new Set(doneLegs.filter((l) => l.leg === "outbound").map((l) => l.ref));
  const secondTripDone = new Set(doneLegs.filter((l) => l.leg === "return").map((l) => l.ref));
  const driverOptions = driverRows.filter((d) => d.status === "active").map((d) => ({ id: d.id, name: d.name, phone: d.phone, email: d.email, area: d.area ?? "", vehicle: d.vehicle, plate: d.plate, vehicleType: d.vehicleType, hasPhoto: Boolean(d.photoKey) }));
  const assigned = new Map(assignmentRows.map((a) => [a.ref, a.driverId]));
  const legAssignment = (leg: string) => new Map(assignmentRows.filter((a) => a.leg === leg).map((a) => [a.ref, a]));
  const outboundLeg = legAssignment("outbound"), returnLeg = legAssignment("return");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
  // A round trip shows its outbound journey until that is done (the driver completed it, all three
  // evidence photos are in, or its day has passed), then the return journey. The Roundtrip pill opens the other journey.
  const journey = (row: (typeof rows)[number]) => {
    const roundtrip = Boolean(row.returnDate && row.returnTime);
    const outbound = { leg: "outbound" as const, title: "First trip", date: row.pickupDate, time: row.pickupTime, from: row.pickup, to: row.serviceType === "hourly" ? `${row.bookedHours ?? ""} hours${row.pricingArea ? ` · ${row.pricingArea}` : ""}` : row.dropoff, assignment: outboundLeg.get(row.reference) };
    if (!roundtrip) return { roundtrip, shown: outbound, other: null };
    const back = { leg: "return" as const, title: "Second trip", date: row.returnDate!, time: row.returnTime!, from: row.returnPickup || row.dropoff, to: row.returnDropoff || row.pickup, assignment: returnLeg.get(row.reference) };
    const onReturn = outbound.assignment?.status === "completed" || firstTripDone.has(row.reference) || row.pickupDate < today;
    return onReturn ? { roundtrip, shown: back, other: outbound } : { roundtrip, shown: outbound, other: back };
  };
  // Phone cards: the nearest upcoming ride first (by the date the card shows, so a round trip counts its
  // second trip once the first is done); rides already past come after, the most recent first.
  const nearestFirst = (a: { pickupDate: string; pickupTime: string }, b: { pickupDate: string; pickupTime: string }) => {
    const pastA = a.pickupDate < today, pastB = b.pickupDate < today;
    if (pastA !== pastB) return pastA ? 1 : -1;
    const order = `${a.pickupDate} ${a.pickupTime}`.localeCompare(`${b.pickupDate} ${b.pickupTime}`);
    return pastA ? -order : order;
  };
  const rows = (view === "bin" ? binRows : activeRows).filter((row) => (row.serviceType ?? "transfer") === type);
  // Bookings where the storefront collects cash at the counter.
  const refs = rows.map((r) => r.reference).slice(0, 100);
  const storeLinks = refs.length ? await getDb().select({ ref: bookingStorefronts.bookingReference, cash: bookingStorefronts.cashAtStore }).from(bookingStorefronts).where(inArray(bookingStorefronts.bookingReference, refs)).catch(() => []) : [];
  const cashAtStore = new Set(storeLinks.filter((l) => l.cash).map((l) => l.ref));
  // Bookings sent by an affiliate partner (link or code): shown as "via name".
  const partnerSources = refs.length ? await getDb().select({ ref: bookingSources.bookingReference, source: bookingSources.source }).from(bookingSources).where(and(inArray(bookingSources.bookingReference, refs), like(bookingSources.source, "aff:%"))).catch(() => []) : [];
  const viaPartner = new Map(partnerSources.map((p) => [p.ref, p.source.slice(4)]));
  // Customer trip status page links for bookings that have a driver.
  const origin = (() => { const h = requestHeaders.get("host"); return h ? `${h.startsWith("localhost") ? "http" : "https"}://${h}` : ""; })();
  // Each customer ride link is signed once, however many places show it.
  const rideLinks = new Map(await Promise.all(rows.filter((r) => assigned.has(r.reference) || r.status === "confirmed").map(async (r) => [r.reference, await rideUrl(origin, r).catch(() => null)] as const)));
  const tripLinks = new Map([...rideLinks].filter(([ref, url]) => assigned.has(ref) && url));
  // The phone cards show every confirmed booking's customer status link (in the card details).
  const cardRideLinks = rideLinks;
  // …the driver cost set in Telegram ("Set cost")…
  const cardRefs = activeRows.map((r) => r.reference), costRows: { ref: string; cost: number }[] = [];
  for (let i = 0; i < cardRefs.length; i += 90) costRows.push(...await getDb().select({ ref: bookingCosts.bookingReference, cost: bookingCosts.totalDriverCost }).from(bookingCosts).where(inArray(bookingCosts.bookingReference, cardRefs.slice(i, i + 90))).catch(() => []));
  const driverCosts = new Map(costRows.map((c) => [c.ref, c.cost]));
  // …and the assigned driver's job link for the leg the card shows.
  const cardDriverLinks = await assignedDriverUrls(rows.filter((r) => r.status === "confirmed").flatMap((r) => (r.returnDate && r.returnTime ? (["outbound", "return"] as const) : ([journey(r).shown.leg] as const)).map((leg) => ({ reference: r.reference, leg }))));
  // Round trips the customer pays in two parts: the price to collect for each trip.
  const splits = await legSplits(activeRows.filter((r) => r.returnDate && r.returnTime).map((r) => r.reference)).catch(() => new Map());
  const confirmed = activeRows.filter((row) => row.status === "confirmed").length;
  const pending = activeRows.filter((row) => row.status === "pending_payment").length;
  const emailIssues = activeRows.filter(
    (row) => row.status === "confirmed" && row.emailStatus !== "sent",
  ).length;
  const pendingRefunds = activeRows.filter((row) => row.refundStatus === "awaiting_approval").length;

  // Bin & restore | Forms as icons, at the bottom right of the page.
  const extraLinks = <div className="flex items-center gap-0.5 text-slate-900">
    <Link href={view === "bin" ? `/admin/bookings?type=${type}` : `/admin/bookings?type=${type}&view=bin`} aria-current={view === "bin" ? "page" : undefined} aria-label={`Bin & restore${binRows.length > 0 ? ` (${binRows.length})` : ""}`} title="Bin & restore" className={`grid size-9 place-items-center rounded-full hover:bg-slate-200/60 ${view === "bin" ? "bg-slate-200/80" : ""}`}><Trash2 size={22} aria-hidden="true" /></Link>
    <span aria-hidden="true" className="text-[20px] leading-none text-slate-300">|</span>
    <Link href={view === "forms" ? `/admin/bookings?type=${type}` : `/admin/bookings?type=${type}&view=forms`} aria-current={view === "forms" ? "page" : undefined} aria-label={`Forms${formsReceived > 0 ? ` (${formsReceived} new)` : ""}`} title="Forms" className={`relative grid size-9 place-items-center rounded-full hover:bg-slate-200/60 ${view === "forms" ? "bg-slate-200/80" : ""}`}><FileText size={22} aria-hidden="true" />{formsReceived > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-[#D32F2F] px-1 text-center text-[11px] font-bold leading-[18px] text-white">{formsReceived}</span>}</Link>
  </div>;
  return (
    <main className="px-4 py-6 pb-28 text-slate-900 sm:px-8">
      <section className="mx-auto max-w-[1500px]" aria-label="Bookings workspace">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[12px] text-slate-500">
          <Link href="/admin" className="hover:text-[#FF8A05]">Dashboard</Link><span aria-hidden="true">&rsaquo;</span><span aria-current="page">Bookings</span>
        </nav>
        <header className="mt-5 flex items-start justify-between gap-3">
          <div className="min-w-0"><h1 className="text-[24px] font-semibold tracking-tight">{view === "bin" ? "Bin & restore" : view === "forms" ? "Booking forms" : "Bookings"}</h1>
            <p className="mt-1 text-[13px] text-slate-500">{view === "bin" ? "Archived after 30 days in the bin. Financial documents and policy records are retained." : "Latest 100 bookings"}</p>
          </div>
          <CreateMenu service={type} waiting={formsReceived} />
        </header>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-[12px]">
          <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-emerald-800">{confirmed} confirmed</span>
          <span className="rounded-md bg-amber-50 px-2.5 py-1 text-amber-900">{pending} pending</span>
          {pendingRefunds > 0 && <span className="rounded-md bg-orange-50 px-2.5 py-1 text-orange-800">{pendingRefunds} refund approvals</span>}
          {emailIssues > 0 && <span className="rounded-md bg-red-50 px-2.5 py-1 text-red-800">{emailIssues} email issues</span>}
          <PaymentReconciliationButton auto={pending > 0} />
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Service" className="inline-flex max-w-full flex-wrap gap-1 rounded-[10px] border border-slate-200 bg-white p-1">
            {([["transfer", "Transfer"], ["hourly", "By the hour"], ["tour", "Tour"]] as const).map(([id, label]) => <Link key={id} role="tab" aria-selected={type === id} href={`/admin/bookings?type=${id}&mode=${mode}${view !== "active" ? `&view=${view}` : ""}`} className={`rounded-md px-3 py-2 text-[13px] ${type === id ? "bg-[#FF8A05] font-medium text-white" : "text-slate-600 hover:bg-slate-50"}`}>{label}</Link>)}
          </div>
          {(mode !== "list" || view === "forms") && <div className="flex items-center gap-2">{mode === "cards" && <BookingFilterButton />}<ViewPicker mode={mode} type={type} /></div>}
        </div>
        {view === "forms" ? <FormsTable service={type} openForm={q.form} /> : (mode === "calendar" || mode === "board") && view !== "bin" ? <NotionCalendar serviceType={type} view={mode === "board" ? "board" : "calendar"} /> : <>
        {/* Phones: a row of swipeable booking cards for each service, under its own headline. The bin keeps the table. */}
        {mode === "cards" && view !== "bin" && <div>{([["transfer", "Transfer"], ["hourly", "By the hour"], ["tour", "Tour"]] as const).map(([service, title]) => {
          const list = activeRows.filter((row) => (row.serviceType ?? "transfer") === service);
          return <section key={service} aria-labelledby={`phone-${service}`} className="mt-6">
            <h2 id={`phone-${service}`} className="mb-3 text-[20px] font-black tracking-[-.02em]">{title}</h2>
            {list.length ? <BookingCards label={`${title} bookings`} drivers={driverOptions} openRef={q.open?.toUpperCase()} rides={list.flatMap((row) => {
              const { roundtrip, shown, other } = journey(row), split = splits.get(row.reference) ?? null, finished = ["completed", "no_show"].includes(row.status);
              // The journey shown for the booking, and (round trip) its other journey, which the Completed filter lists as its own card once it is done.
              const ride = (side: typeof shown, primary: boolean) => { const driverId = side.assignment?.driverId ?? null, done = finished || ["completed", "no_show"].includes(side.assignment?.status ?? "") || (side.leg === "return" ? secondTripDone : firstTripDone).has(row.reference), maps = legMaps(row, side.leg), display = legDisplay(row, side); return {
                routeStopsJson: side.leg === "outbound" ? routeStopSnapshots.get(row.reference) ?? null : null,
                reference: row.reference, pickupDate: side.date, pickupTime: side.time, pickup: display.from.primary, dropoff: display.to.primary, pickupRaw: display.from.secondary, dropoffRaw: display.to.secondary,
                fromMapUrl: maps.fromMapUrl, toMapUrl: maps.toMapUrl, fromHasExactPin: maps.fromHasExactPin, toHasExactPin: maps.toHasExactPin,
                roundtrip, leg: side.leg, primary, legDone: done,
                name: fullName(row.customerName, row.customerSurname), vehicle: row.vehicle, passengers: row.passengers, luggage: row.luggage,
                total: split ? (side.leg === "return" ? split.second : split.first) : row.total, bookingTotal: row.total, split, paymentStatus: row.paymentStatus, status: row.status,
                driver: driverOptions.find((o) => o.id === driverId)?.name ?? null, driverId, driverStatus: side.assignment?.status ?? null,
                rideUrl: cardRideLinks.get(row.reference) ?? null, cost: primary ? driverCosts.get(row.reference) ?? null : undefined,
                edit: editableFrom(row, side.leg), driverUrl: cardDriverLinks.get(`${row.reference}:${side.leg}`) ?? null,
              }; };
              return other ? [ride(shown, true), ride(other, false)] : [ride(shown, true)];
            }).sort(nearestFirst)} /> : <p className="rounded-2xl border border-dashed border-slate-200 p-5 text-center text-[14px] text-slate-500">No {title.toLowerCase()} bookings yet.</p>}
          </section>;
        })}
        </div>}
        {(mode !== "cards" || view === "bin") && <BookingList viewPicker={<ViewPicker mode={mode} type={type} />} empty={view === "bin" ? "The bin is empty." : `No ${type} bookings yet.`} rows={rows.map((row) => {

                  const paid = row.paymentStatus === "paid";
                  const cash = !paid && row.paymentMethod === "cash";
                  const tax = taxByBooking.get(row.reference);
                  const { shown, other } = journey(row);
                  const shownMaps = legMaps(row, shown.leg);
                  const otherMaps = other ? legMaps(row, other.leg) : null;
                  const shownDisplay = legDisplay(row, shown);
                  const otherDisplay = other ? legDisplay(row, other) : null;
                  const driverId = (other ? shown.assignment?.driverId : assigned.get(row.reference)) ?? null;
                  return { reference: row.reference, pickupDate: shown.date, driverId, paymentStatus: row.paymentStatus, status: row.status,
                    legDone: ["completed", "no_show"].includes(row.status) || (shown.leg === "return" ? secondTripDone : firstTripDone).has(row.reference) || shown.assignment?.status === "completed",
                    search: [row.reference, row.customerName, row.customerPhone, shownDisplay.from.primary, shown.from, shownDisplay.to.primary, shown.to, driverOptions.find((driver) => driver.id === driverId)?.name].filter(Boolean).join(" "),
                    content: <tr key={row.reference} className="align-middle hover:bg-orange-50/40">
                    <td className="whitespace-nowrap px-4 py-4"><p className="text-slate-900">{new Date(`${shown.date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</p><p className="text-[12px] text-slate-500">{shown.time}</p>{other && otherDisplay && <RoundtripPill label={shown.leg === "return" ? "Second trip" : "First trip"} leg={{ reference: row.reference, title: other.title, date: other.date, time: other.time, from: otherDisplay.from.primary, to: otherDisplay.to.primary, fromRaw: otherDisplay.from.secondary, toRaw: otherDisplay.to.secondary, fromMapUrl: otherMaps?.fromMapUrl ?? null, toMapUrl: otherMaps?.toMapUrl ?? null, fromHasExactPin: otherMaps?.fromHasExactPin ?? false, toHasExactPin: otherMaps?.toHasExactPin ?? false, passengers: row.passengers, luggage: row.luggage, vehicle: row.vehicle }} />}</td>
                    <td className="px-4 py-4"><p className="font-medium text-slate-900">{row.customerName}</p><p className="text-[12px] text-slate-500">{row.customerPhone}</p>{tax && <p className="mt-1 text-[12px] font-medium text-amber-700">Tax invoice requested{tax.masked === "unreadable" ? " · tax ID encrypted (key missing)" : <> · Tax ID <SensitiveValue masked={tax.masked} kind="tax_invoice" id={row.reference} canReveal={canRevealPii} /></>}</p>}</td>
                    <td className="max-w-[180px] px-4 py-4"><p className="line-clamp-2 text-slate-900" title={shownDisplay.from.secondary ? `${shownDisplay.from.primary} — ${shownDisplay.from.secondary}` : shownDisplay.from.primary}>{shownDisplay.from.primary}</p><LocationMapLink url={shownMaps.fromMapUrl} hasExactPin={shownMaps.fromHasExactPin} coords={shownMaps.fromCoords} /></td>
                    <td className="max-w-[180px] px-4 py-4"><p className="line-clamp-2 text-slate-900" title={shownDisplay.to.secondary ? `${shownDisplay.to.primary} — ${shownDisplay.to.secondary}` : shownDisplay.to.primary}>{shownDisplay.to.primary}</p><LocationMapLink url={shownMaps.toMapUrl} hasExactPin={shownMaps.toHasExactPin} coords={shownMaps.toCoords} />{shown.leg === "outbound" && <RouteStopsDetails routeStopsJson={routeStopSnapshots.get(row.reference)} />}</td>
                    <td className="px-4 py-4"><p className="text-slate-900">{row.vehicle.replaceAll("_", " ")}</p>{bookingAddonLabels(row).length > 0 && <div className="mt-1.5 flex flex-wrap gap-1">{bookingAddonLabels(row).map((l) => <span key={l} className="whitespace-nowrap rounded-full bg-brand-tint px-2 py-0.5 text-[11px] font-semibold text-[#B85D00]">+ {l}</span>)}</div>}</td>
                    <td className="px-4 py-4"><span className="font-semibold text-slate-900">{row.reference}</span>{viaPartner.has(row.reference) && <span className="ml-1.5 rounded-full bg-violet-50 px-2 py-0.5 text-[11.5px] font-semibold text-violet-700">via {viaPartner.get(row.reference)}</span>}{row.status !== "confirmed" && <p className="mt-0.5 text-[12px] capitalize text-slate-500">{row.status.replaceAll("_", " ")}</p>}</td>
                    <td className="whitespace-nowrap px-4 py-4">
                      {paid ? <span className="inline-flex rounded-full bg-line-green px-2.5 py-0.5 text-[13px] font-medium text-white">Paid</span>
                        : cash && cashAtStore.has(row.reference) ? <span className="inline-flex rounded-full bg-[#F59E0B] px-2.5 py-0.5 text-[13px] font-medium text-white">Cash at store</span>
                        : cash ? <span className="inline-flex rounded-full bg-[#E53935] px-2.5 py-0.5 text-[13px] font-medium text-white">Pay in cash</span>
                        : row.paymentMethod === "transfer" ? <span className="inline-flex rounded-full bg-warning-soft px-2.5 py-0.5 text-[13px] font-medium text-warning">Waiting for payment</span>
                        : <span className="inline-flex rounded-full bg-slate-200 px-2.5 py-0.5 text-[13px] font-medium text-slate-700">{row.paymentStatus.replaceAll("_", " ")}</span>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-4">{(() => { const d = driverOptions.find((o) => o.id === (other ? shown.assignment?.driverId : assigned.get(row.reference))); return d ? <span className="flex items-center gap-2"><span className="text-slate-900">{d.name}</span>{tripLinks.get(row.reference) && <CopyTextButton icon="link" text={tripLinks.get(row.reference)!} label={`Copy trip status link for ${row.reference}`} />}</span> : <span className="text-slate-400">Not assigned</span>; })()}</td>
                    <td className="px-4 py-4">{view === "bin" ? <BookingDeleteButton reference={row.reference} binned purgeAfter={row.purgeAfter} /> : <div className="flex items-center gap-1">{(row.status === "confirmed" || row.status === "completed") && <a href={`/api/admin/bookings/${encodeURIComponent(row.reference)}/confirmation`} download aria-label={`Download confirmation PDF for ${row.reference}`} title="Download confirmation PDF" className="grid size-9 place-items-center rounded-full border border-slate-200 text-slate-600 transition hover:border-orange-200 hover:bg-orange-50 hover:text-brand-darker"><FileDown size={16} aria-hidden="true" /></a>}{row.status === "confirmed" && <SendJobButton reference={row.reference} />}<EditDriverButton reference={row.reference} drivers={driverOptions} current={assigned.get(row.reference) ?? null} canAssign={row.status === "confirmed"} trip={row.status === "cancelled" ? undefined : { pickupDate: row.pickupDate, pickupTime: row.pickupTime, returnDate: row.returnDate ?? null, returnTime: row.returnTime ?? null, vehicle: row.vehicle, passengers: row.passengers, luggage: row.luggage }} /><BookingDeleteButton reference={row.reference} /></div>}</td>
                  </tr> };
                })} />}
        </>}
        <footer className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 text-[12px] text-slate-500"><Link href="/admin/calendar" className="inline-flex items-center gap-1.5 hover:text-[#FF8A05]"><CalendarDays size={15} />Calendar</Link><Link href="/admin/pricing" className="inline-flex items-center gap-1.5 hover:text-[#FF8A05]"><MapPinned size={15} />Pricing areas</Link></div>{extraLinks}
        </footer>
      </section>
    </main>
  );
}
