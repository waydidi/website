import { redirect } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminKeyLogin } from "@/components/admin-key-login";
import { NeedsAttentionBar } from "@/components/admin-overview/needs-attention-bar";
import { RevenueTrendChart } from "@/components/admin-overview/revenue-trend-chart";
import { TodayDispatchStrip } from "@/components/admin-overview/today-dispatch-strip";
import { UpcomingRides } from "@/components/admin-overview/upcoming-rides";
import { requireWaydidiAdmin } from "@/lib/admin";
import { adminOverview } from "@/lib/admin-overview";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Dashboard · Waydidi operations",
  robots: { index: false, follow: false },
};

const thb = (n: number) =>
  n < 0 ? `-THB ${Math.abs(n).toLocaleString("en-US")}` : `THB ${n.toLocaleString("en-US")}`;

function Stat({
  label,
  value,
  sub,
  className = "",
  valueClassName = "text-slate-900",
}: {
  label: string;
  value: string;
  sub?: string;
  className?: string;
  valueClassName?: string;
}) {
  return (
    <div className={`rounded-2xl border border-slate-200 bg-white p-4 ${className}`}>
      <p className="text-[13px] font-semibold text-slate-500">{label}</p>
      <p
        className={`mt-1 whitespace-nowrap text-[20px] font-black tracking-[-.02em] tabular-nums xl:text-[21px] ${valueClassName}`}
      >
        {value}
      </p>
      {sub && <p className="mt-0.5 text-[12px] text-slate-500 tabular-nums">{sub}</p>}
    </div>
  );
}

// Admin home: what needs attention now, today's dispatch pipeline, key numbers & trend, and actionable upcoming rides.
export default async function AdminOverviewPage() {
  const access = await requireWaydidiAdmin("/admin");
  if (!access.authorized) return <AdminKeyLogin configured={access.configured} />;
  if (access.user.role !== "owner" && access.user.role !== "operations") {
    redirect(
      access.user.role === "finance"
        ? "/admin/payments"
        : access.user.role === "editor"
          ? "/admin/blog"
          : "/admin/chat",
    );
  }
  const o = await adminOverview();
  const marginTone =
    o.margin.netMargin30 > 0
      ? "text-emerald-700"
      : o.margin.netMargin30 < 0
        ? "text-red-700"
        : "text-slate-900";

  return (
    <main className="min-h-screen bg-[#F6F7F9] px-4 py-6 text-plum sm:px-8">
      <div className="mx-auto grid max-w-[1200px] gap-5">
        {/* 1. Needs attention now */}
        <NeedsAttentionBar alerts={o.alerts} />

        {/* 2. Today's live dispatch pipeline */}
        <TodayDispatchStrip dispatch={o.todayDispatch} />

        {/* 3. KPI stat grid */}
        <section aria-labelledby="numbers-heading">
          <h2 id="numbers-heading" className="sr-only">
            Key numbers
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Stat
              label="Bookings today"
              value={String(o.stats.today.bookings)}
              sub={thb(o.stats.today.revenue)}
            />
            <Stat
              label="Last 7 days"
              value={String(o.stats.week.bookings)}
              sub={`${thb(o.stats.week.revenue)} · ${o.stats.week.cancelled} cancelled`}
            />
            <Stat
              label="Last 30 days"
              value={String(o.stats.month.bookings)}
              sub={`${thb(o.stats.month.revenue)} · avg ${thb(o.stats.month.average)}`}
            />
            <Stat
              label="Cash to collect"
              value={thb(o.cashDue.amount)}
              sub={`${o.cashDue.count} upcoming cash ride${o.cashDue.count === 1 ? "" : "s"}`}
            />
            <Stat
              label="Net margin (30d)"
              value={thb(o.margin.netMargin30)}
              sub={`Cost ${thb(o.margin.driverCost30)} · ${o.margin.costedBookings}/${o.margin.revenueBookings} costed`}
              className="col-span-2 sm:col-span-2 lg:col-span-1"
              valueClassName={marginTone}
            />
          </div>
        </section>

        {/* 4. Trend chart + Actionable upcoming rides */}
        <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-6">
            <RevenueTrendChart trend={o.trend} />
          </div>
          <div className="lg:col-span-6 [&>section]:mt-0">
            <UpcomingRides rides={o.rides} drivers={o.drivers} />
          </div>
        </div>

        {/* 5. Quick links */}
        <nav aria-label="Quick links" className="flex flex-wrap gap-2 pb-6">
          {[
            ["Bookings", "/admin/bookings"],
            ["Fare management", "/admin/pricing"],
            ["Promotions", "/admin/promotions"],
            ["Giveaways", "/admin/gifts"],
            ["Blog", "/admin/blog"],
          ].map(([l, h]) => (
            <Link
              key={h}
              href={h}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-[13px] font-bold text-slate-800 transition-colors hover:border-brand"
            >
              {l}
            </Link>
          ))}
        </nav>
      </div>
    </main>
  );
}
