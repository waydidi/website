import type { Metadata } from "next";
import Link from "next/link";
import { AccountShell, PageTitle } from "@/components/account/account-shell";
import { NeedHelpCard } from "@/components/account/need-help-card";
import { TripCard } from "@/components/account/trip-card";
import { customerBookings, driverStatuses, requireCustomer } from "@/lib/customer-auth";
import { tripBucket, type TripBucket } from "@/lib/customer-account";

export const metadata: Metadata = { title: "My trips · Waydidi", robots: { index: false, follow: false } };

const tabs: { id: TripBucket; label: string }[] = [
  { id: "upcoming", label: "Upcoming" },
  { id: "completed", label: "Completed" },
  { id: "cancelled", label: "Cancelled" },
];

export default async function TripsPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string }> }) {
  const customer = await requireCustomer("/account/trips");
  const params = await searchParams;
  const tab = tabs.find((t) => t.id === params.tab)?.id ?? "upcoming";
  const query = (params.q ?? "").trim().toUpperCase().slice(0, 20);
  const all = (await customerBookings(customer)).map((trip) => ({
    trip,
    bucket: tripBucket(trip.status, trip.pickupDate, trip.pickupTime),
  }));

  if (all.length === 0 && !query) {
    return (
      <AccountShell name={customer.name} email={customer.email}>
        <div className="space-y-8">
          <div className="px-4 pb-8 pt-14 text-center sm:pb-10 sm:pt-20">
            <h1 className="text-[28px] font-bold tracking-[-.025em] text-plum sm:text-[32px]">No trips yet</h1>
            <p className="mt-2.5 text-[15px] text-slate-500">Your booked trips will appear here</p>
          </div>
          <NeedHelpCard />
        </div>
      </AccountShell>
    );
  }

  const counts = Object.fromEntries(tabs.map((t) => [t.id, all.filter((x) => x.bucket === t.id).length]));
  let list = all.filter(
    (x) =>
      x.bucket === tab &&
      (!query ||
        x.trip.reference.includes(query) ||
        x.trip.pickup.toUpperCase().includes(query) ||
        x.trip.dropoff.toUpperCase().includes(query)),
  );
  if (tab === "upcoming") list = list.reverse();
  const statuses = tab === "upcoming" ? await driverStatuses(list.map((x) => x.trip.reference)) : new Map<string, string>();

  return (
    <AccountShell name={customer.name} email={customer.email}>
      <PageTitle title="My trips" subtitle="Every booking made with your email, including ones made as a guest." />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <nav className="inline-flex rounded-full border border-slate-200/75 bg-white p-1" aria-label="Trip status">
          {tabs.map((t) => (
            <Link
              key={t.id}
              href={`/account/trips?tab=${t.id}`}
              aria-current={t.id === tab ? "page" : undefined}
              className={`rounded-full px-4 py-2 text-sm font-bold transition ${
                t.id === tab ? "bg-brand text-ink" : "text-slate-600 hover:text-plum"
              }`}
            >
              {t.label} <span className="opacity-70">{counts[t.id]}</span>
            </Link>
          ))}
        </nav>
        <form className="flex gap-2" role="search">
          <input type="hidden" name="tab" value={tab} />
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Reference or place"
            aria-label="Search trips"
            className="w-full rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-brand sm:w-52"
          />
          <button className="cursor-pointer rounded-full bg-plum px-4 text-sm font-bold text-white transition hover:opacity-90">
            Search
          </button>
        </form>
      </div>
      <div className="mt-5 grid gap-3">
        {list.length ? (
          list.map(({ trip, bucket }) => (
            <TripCard key={trip.reference} trip={trip} bucket={bucket} driverStatus={statuses.get(trip.reference)} />
          ))
        ) : (
          <div className="rounded-2xl border border-slate-200/75 bg-white p-8 text-center text-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            {query ? "No trips match your search." : `No ${tab} trips.`}
            {tab === "upcoming" && !query ? (
              <div>
                <Link
                  href="/#booking-search"
                  className="mt-4 inline-flex rounded-full bg-brand px-6 py-3 font-black text-ink transition hover:bg-brand-hover"
                >
                  Book a ride
                </Link>
              </div>
            ) : null}
          </div>
        )}
      </div>
      <div className="mt-6">
        <NeedHelpCard />
      </div>
    </AccountShell>
  );
}
