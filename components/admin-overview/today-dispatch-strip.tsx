import { ArrowRight } from "lucide-react";
import Link from "next/link";

export type TodayDispatchCounts = {
  total: number;
  unassigned: number;
  assigned: number;
  enRoute: number;
  onBoard: number;
  completed: number;
};

type DispatchRideLike = {
  pickupDate: string;
  status: string;
  driverId: string | null;
  driverStatus?: string | null;
  legDone?: boolean;
};

/** Derives today's 5-stage live dispatch counts from rides when backend aggregate isn't yet present. */
export function computeTodayDispatchFromRides(
  rides: DispatchRideLike[],
  today: string,
): TodayDispatchCounts {
  const counts: TodayDispatchCounts = {
    total: 0,
    unassigned: 0,
    assigned: 0,
    enRoute: 0,
    onBoard: 0,
    completed: 0,
  };

  for (const r of rides) {
    if (r.pickupDate !== today) continue;
    if (r.status === "cancelled" || r.status === "refunded") continue;

    counts.total += 1;
    if (r.status === "completed" || r.legDone || r.driverStatus === "completed") {
      counts.completed += 1;
    } else if (r.driverStatus === "trip_started" || r.driverStatus === "passenger_picked_up") {
      counts.onBoard += 1;
    } else if (
      r.driverStatus === "going_to_standby" ||
      r.driverStatus === "standby" ||
      r.driverStatus === "passenger_verified"
    ) {
      counts.enRoute += 1;
    } else if (r.driverId) {
      counts.assigned += 1;
    } else {
      counts.unassigned += 1;
    }
  }

  return counts;
}

const STAGES: {
  key: keyof Omit<TodayDispatchCounts, "total">;
  label: string;
  href: string;
  dot: string;
  bar: string;
  activeCard: string;
}[] = [
  {
    key: "unassigned",
    label: "Unassigned",
    href: "/admin/bookings",
    dot: "bg-red-500",
    bar: "bg-red-500",
    activeCard: "border-red-200 bg-red-50",
  },
  {
    key: "assigned",
    label: "Assigned",
    href: "/admin/operations",
    dot: "bg-blue-500",
    bar: "bg-blue-500",
    activeCard: "border-blue-200 bg-blue-50",
  },
  {
    key: "enRoute",
    label: "En Route",
    href: "/admin/operations",
    dot: "bg-amber-500",
    bar: "bg-amber-500",
    activeCard: "border-amber-200 bg-amber-50",
  },
  {
    key: "onBoard",
    label: "On Board",
    href: "/admin/operations",
    dot: "bg-purple-500",
    bar: "bg-purple-500",
    activeCard: "border-slate-200 bg-slate-50",
  },
  {
    key: "completed",
    label: "Completed",
    href: "/admin/operations",
    dot: "bg-emerald-500",
    bar: "bg-emerald-500",
    activeCard: "border-emerald-200 bg-emerald-50",
  },
];

export function TodayDispatchStrip({ dispatch }: { dispatch: TodayDispatchCounts }) {
  return (
    <section
      aria-labelledby="dispatch-strip-heading"
      className="rounded-2xl border border-slate-200 bg-white p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h2 id="dispatch-strip-heading" className="text-[15px] font-black text-slate-900">
            Today&apos;s live dispatch
          </h2>
          <span className="text-[12.5px] font-semibold text-slate-500 tabular-nums">
            {dispatch.total} {dispatch.total === 1 ? "ride" : "rides"} today
          </span>
        </div>
        <div className="flex items-center gap-3 text-[12.5px] font-bold">
          <Link href="/admin/bookings" className="text-slate-600 hover:text-brand-darker hover:underline">
            Bookings
          </Link>
          <Link
            href="/admin/operations"
            className="inline-flex items-center gap-1 text-brand-darker hover:underline"
          >
            Dispatch center
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Compact multi-segment progress bar */}
      <div
        className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-slate-100"
        role="img"
        aria-label={
          dispatch.total > 0
            ? `${dispatch.unassigned} unassigned, ${dispatch.assigned} assigned, ${dispatch.enRoute} en route, ${dispatch.onBoard} on board, ${dispatch.completed} completed`
            : "No rides scheduled for today"
        }
      >
        {dispatch.total > 0 &&
          STAGES.map((stage) => {
            const count = dispatch[stage.key];
            if (count <= 0) return null;
            const pct = (count / dispatch.total) * 100;
            return (
              <span
                key={stage.key}
                style={{ width: `${pct}%` }}
                className={`${stage.bar} h-full first:rounded-l-full last:rounded-r-full`}
              />
            );
          })}
      </div>

      {/* 5-stage horizontal pipeline */}
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {STAGES.map((stage, idx) => {
          const count = dispatch[stage.key];
          const cardTone = count > 0 ? stage.activeCard : "border-slate-200 bg-slate-50";
          return (
            <Link
              key={stage.key}
              href={stage.href}
              className={`group flex flex-col rounded-xl border px-3 py-2.5 transition-colors hover:border-brand ${idx === STAGES.length - 1 ? "col-span-2 sm:col-span-1" : ""} ${cardTone}`}
            >
              <span className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-600">
                <span className={`size-2 shrink-0 rounded-full ${stage.dot}`} aria-hidden="true" />
                <span className="truncate">{stage.label}</span>
              </span>
              <span className="mt-1 text-[22px] font-black leading-tight tracking-[-.02em] text-slate-900 tabular-nums">
                {count}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
