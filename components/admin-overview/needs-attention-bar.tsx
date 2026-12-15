import { AlertTriangle, CheckCircle2, ChevronRight } from "lucide-react";
import Link from "next/link";

export type AdminOverviewAlerts = {
  unassignedSoon: number;
  attention: number;
  changeRequests: number;
  operationsAlerts: number;
  ticketsToArrange: number;
  agencyApplications: number;
  driverApplications: number;
};

export type AttentionTone = "critical" | "warning" | "brand" | "neutral";

export type AttentionItem = {
  key: keyof AdminOverviewAlerts;
  label: string;
  count: number;
  href: string;
  tone: AttentionTone;
};

const ALERT_DEFS: {
  key: keyof AdminOverviewAlerts;
  label: string;
  href: string;
  tone: AttentionTone;
}[] = [
  { key: "unassignedSoon", label: "Unassigned <24h", href: "/admin/bookings", tone: "critical" },
  { key: "operationsAlerts", label: "Open ops alerts", href: "/admin/operations", tone: "critical" },
  { key: "attention", label: "Needs attention", href: "/admin/bookings", tone: "warning" },
  { key: "changeRequests", label: "Change requests", href: "/admin/bookings", tone: "warning" },
  { key: "ticketsToArrange", label: "Tickets to arrange", href: "/admin/gifts", tone: "brand" },
  { key: "agencyApplications", label: "New agencies", href: "/admin/agencies", tone: "neutral" },
  { key: "driverApplications", label: "New drivers", href: "/admin/drivers?tab=applications", tone: "neutral" },
];

const PILL_TONE: Record<AttentionTone, string> = {
  critical: "border-red-200 bg-red-50 text-red-700 hover:border-red-300",
  warning: "border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-300",
  brand: "border-orange-200 bg-brand-tint text-brand-darker hover:border-brand",
  neutral: "border-slate-200 bg-white text-slate-700 hover:border-brand",
};

const DOT_TONE: Record<AttentionTone, string> = {
  critical: "bg-red-500",
  warning: "bg-amber-500",
  brand: "bg-brand",
  neutral: "bg-slate-400",
};

/** Returns active (count > 0) attention alerts ordered by operational urgency. */
export function buildAttentionItems(alerts: AdminOverviewAlerts): AttentionItem[] {
  return ALERT_DEFS.flatMap((def) => {
    const count = Number(alerts[def.key]) || 0;
    return count > 0 ? [{ ...def, count }] : [];
  });
}

export function NeedsAttentionBar({ alerts }: { alerts: AdminOverviewAlerts }) {
  const items = buildAttentionItems(alerts);

  if (items.length === 0) {
    return (
      <section
        aria-label="Needs attention status"
        className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] font-semibold text-emerald-700"
      >
        <CheckCircle2 size={16} className="shrink-0" aria-hidden="true" />
        <span>All clear · No urgent items</span>
      </section>
    );
  }

  const total = items.reduce((sum, item) => sum + item.count, 0);

  return (
    <section
      aria-labelledby="attention-heading"
      className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:px-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-1 inline-flex items-center gap-1.5 text-[13px] font-bold text-slate-800">
          <AlertTriangle size={15} className="shrink-0 text-amber-600" aria-hidden="true" />
          <h2 id="attention-heading">Needs attention now</h2>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11.5px] font-bold text-slate-700 tabular-nums">
            {total}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {items.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${PILL_TONE[item.tone]}`}
            >
              <span className={`size-1.5 shrink-0 rounded-full ${DOT_TONE[item.tone]}`} aria-hidden="true" />
              <span className="font-extrabold tabular-nums">{item.count}</span>
              <span>{item.label}</span>
              <ChevronRight size={13} className="shrink-0 opacity-70" aria-hidden="true" />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
