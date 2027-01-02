"use client";

import {
  BarChart3,
  Download,
  FileSpreadsheet,
  TrendingUp,
} from "lucide-react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

export type AnalyticsRange = "7d" | "30d" | "90d" | "all";

export type AnalyticsKpis = {
  clicks: number;
  bookings: number;
  completedBookings: number;
  conversionRatePct: number;
  epcThb: number;
  aovThb: number;
  grossSalesThb: number;
  commissionThb: number;
};

export type AnalyticsSeriesPoint = {
  day: string;
  clicks: number;
  bookings: number;
  commissionThb: number;
};

export type AnalyticsSubIdRow = {
  subId: string;
  clicks: number;
  bookings: number;
  conversionRatePct: number;
  commissionThb: number;
};

export type PartnerAnalyticsResponse = {
  ok?: boolean;
  range?: AnalyticsRange;
  kpis?: Partial<AnalyticsKpis>;
  series?: AnalyticsSeriesPoint[];
  subIds?: AnalyticsSubIdRow[];
};

const RANGES: readonly { id: AnalyticsRange; label: string }[] = [
  { id: "7d", label: "7d" },
  { id: "30d", label: "30d" },
  { id: "90d", label: "90d" },
  { id: "all", label: "All" },
];

const EMPTY_KPIS: AnalyticsKpis = {
  clicks: 0,
  bookings: 0,
  completedBookings: 0,
  conversionRatePct: 0,
  epcThb: 0,
  aovThb: 0,
  grossSalesThb: 0,
  commissionThb: 0,
};

const thbInt = (n: number) => `฿${Math.round(Number.isFinite(n) ? n : 0).toLocaleString("en-US")}`;
const thbDec = (n: number) =>
  `฿${(Number.isFinite(n) ? n : 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

function recentBangkokMonths(count = 6): { value: string; label: string }[] {
  const bkkNow = new Date(Date.now() + 7 * 3_600_000);
  const baseYear = bkkNow.getUTCFullYear();
  const baseMonth = bkkNow.getUTCMonth();
  return Array.from({ length: count }, (_, idx) => {
    const d = new Date(Date.UTC(baseYear, baseMonth - idx, 1));
    const value = d.toISOString().slice(0, 7);
    const label = d.toLocaleDateString("en-GB", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
    return { value, label };
  });
}

const subscribeNoop = () => () => {};

function shortDay(day: string): string {
  return day.length >= 10 ? day.slice(5, 10) : day;
}

export function AnalyticsPanel({
  analyticsEndpoint,
  statementEndpoint,
  theme = "light",
}: {
  analyticsEndpoint: string;
  statementEndpoint: string;
  theme?: "light" | "partner-hub";
}) {
  const isHub = theme === "partner-hub";
  const isHydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const months = useMemo(() => (isHydrated ? recentBangkokMonths(6) : []), [isHydrated]);

  const [range, setRange] = useState<AnalyticsRange>("30d");
  const [selectedMonthOverride, setSelectedMonthOverride] = useState<string>("");
  const selectedMonth = selectedMonthOverride || months[0]?.value || "";
  const [loadedKey, setLoadedKey] = useState<string>("");
  const [kpis, setKpis] = useState<AnalyticsKpis>(EMPTY_KPIS);
  const [series, setSeries] = useState<AnalyticsSeriesPoint[]>([]);
  const [subIds, setSubIds] = useState<AnalyticsSubIdRow[]>([]);
  const [activeDay, setActiveDay] = useState<string | null>(null);

  const requestKey = `${analyticsEndpoint}|${range}`;
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    const controller = new AbortController();

    const sep = analyticsEndpoint.includes("?") ? "&" : "?";
    fetch(`${analyticsEndpoint}${sep}range=${encodeURIComponent(range)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((res) => (res.ok ? (res.json() as Promise<PartnerAnalyticsResponse>) : null))
      .then((data) => {
        if (controller.signal.aborted) return;
        if (!data) {
          setKpis(EMPTY_KPIS);
          setSeries([]);
          setSubIds([]);
          return;
        }
        setKpis({
          clicks: Number(data.kpis?.clicks ?? 0),
          bookings: Number(data.kpis?.bookings ?? 0),
          completedBookings: Number(data.kpis?.completedBookings ?? 0),
          conversionRatePct: Number(data.kpis?.conversionRatePct ?? 0),
          epcThb: Number(data.kpis?.epcThb ?? 0),
          aovThb: Number(data.kpis?.aovThb ?? 0),
          grossSalesThb: Number(data.kpis?.grossSalesThb ?? 0),
          commissionThb: Number(data.kpis?.commissionThb ?? 0),
        });
        setSeries(Array.isArray(data.series) ? data.series : []);
        setSubIds(Array.isArray(data.subIds) ? data.subIds : []);
        setActiveDay(null);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setKpis(EMPTY_KPIS);
          setSeries([]);
          setSubIds([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadedKey(requestKey);
      });

    return () => controller.abort();
  }, [analyticsEndpoint, range, requestKey]);

  const cardClass = isHub
    ? "min-w-0 rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] p-5 shadow-[var(--ph-shadow)] sm:p-6"
    : "min-w-0 rounded-2xl bg-white p-4 shadow-[0_2px_12px_rgba(33,23,38,.06)] sm:p-5";
  const subtleClass = isHub
    ? "border border-[var(--ph-border)] bg-[var(--ph-surface-subtle)]"
    : "border border-slate-100 bg-slate-50";
  const headingClass = isHub ? "text-[17px] font-bold text-[var(--ph-text)]" : "text-[18px] font-bold text-plum";
  const textClass = isHub ? "text-[var(--ph-text)]" : "text-plum";
  const mutedClass = isHub ? "text-[var(--ph-text-muted)]" : "text-slate-600";
  const borderClass = isHub ? "border-[var(--ph-border)]" : "border-slate-200";
  const accentTextClass = isHub ? "text-[var(--ph-nav-active-text)]" : "text-brand-darker";
  const emeraldTextClass = isHub
    ? "text-emerald-700 [[data-partner-theme=dark]_&]:text-emerald-300"
    : "text-[#1E6A5C]";

  // Chart math (pure SVG, zero dependencies)
  const chartPoints = series.slice(-31);
  const maxClicks = Math.max(1, ...chartPoints.map((p) => p.clicks));
  const maxBookings = Math.max(1, ...chartPoints.map((p) => p.bookings));
  const svgW = 640;
  const svgH = 176;
  const padL = 34;
  const padR = 12;
  const padT = 14;
  const padB = 26;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const stepX = chartPoints.length > 0 ? plotW / chartPoints.length : plotW;
  const clickBarW = Math.max(4, Math.min(18, stepX * 0.56));
  const bookingBarW = Math.max(3, Math.min(10, clickBarW * 0.52));

  const inspectedPoint =
    (activeDay ? chartPoints.find((p) => p.day === activeDay) : null) ??
    (chartPoints.length > 0 ? chartPoints[chartPoints.length - 1] : null);

  const statementHref = `${statementEndpoint}${statementEndpoint.includes("?") ? "&" : "?"}month=${encodeURIComponent(selectedMonth)}`;

  return (
    <section aria-label="Performance analytics" data-partner-analytics="true" className={cardClass}>
      {/* Header + Range selector */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <TrendingUp size={18} className={`shrink-0 ${accentTextClass}`} aria-hidden="true" />
            <h2 className={headingClass}>Performance analytics</h2>
            {loading && <FadeArc className="size-[15px]" aria-hidden="true" />}
          </div>
          <p className={`mt-1 text-[13.5px] ${mutedClass}`}>
            Track click-to-booking conversion, earnings per click, campaign funnel, and monthly statements.
          </p>
        </div>

        <div
          role="group"
          aria-label="Analytics date range"
          className={`inline-flex shrink-0 rounded-full p-1 ${
            isHub ? "border border-[var(--ph-border)] bg-[var(--ph-surface-subtle)]" : "bg-slate-100"
          }`}
        >
          {RANGES.map((r) => {
            const active = range === r.id;
            return (
              <button
                key={r.id}
                type="button"
                aria-pressed={active}
                onClick={() => setRange(r.id)}
                className={`cursor-pointer rounded-full px-3 py-1 text-[12.5px] font-bold transition ${
                  active
                    ? "bg-brand text-ink shadow-2xs"
                    : isHub
                      ? "text-[var(--ph-text-muted)] hover:text-[var(--ph-text)]"
                      : "text-slate-600 hover:text-plum"
                }`}
              >
                {r.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 5-Metric KPI Strip */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5" data-analytics-kpis="true">
        {[
          {
            label: "Clicks",
            value: kpis.clicks.toLocaleString("en-US"),
            sub: "Tracked visits",
            tone: textClass,
          },
          {
            label: "Bookings",
            value: kpis.bookings.toLocaleString("en-US"),
            sub: `${kpis.completedBookings} completed`,
            tone: textClass,
          },
          {
            label: "CR%",
            value: `${kpis.conversionRatePct.toFixed(1)}%`,
            sub: "Click to book",
            tone: emeraldTextClass,
          },
          {
            label: "EPC",
            value: thbDec(kpis.epcThb),
            sub: "Per click",
            tone: accentTextClass,
          },
          {
            label: "AOV",
            value: thbInt(kpis.aovThb),
            sub: "Avg booking",
            tone: textClass,
          },
        ].map((metric) => (
          <div key={metric.label} className={`rounded-xl p-3 ${subtleClass}`}>
            <p className={`text-[11.5px] font-bold uppercase tracking-wider ${mutedClass}`}>{metric.label}</p>
            <p className={`mt-1 text-[20px] font-black leading-tight tabular-nums ${metric.tone}`}>
              {metric.value}
            </p>
            <p className={`mt-0.5 text-[11.5px] ${mutedClass}`}>{metric.sub}</p>
          </div>
        ))}
      </div>

      {/* Pure-SVG Daily Activity Chart */}
      <div className={`mt-4 rounded-xl p-3.5 sm:p-4 ${subtleClass}`} data-analytics-chart="true">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <div className="flex flex-wrap items-center gap-3">
            <span className={`inline-flex items-center gap-1.5 font-semibold ${textClass}`}>
              <span className="inline-block size-2.5 rounded-xs bg-brand/55" aria-hidden="true" />
              Clicks
            </span>
            <span className={`inline-flex items-center gap-1.5 font-semibold ${textClass}`}>
              <span className="inline-block size-2.5 rounded-xs bg-emerald-600" aria-hidden="true" />
              Bookings
            </span>
          </div>
          {inspectedPoint && (
            <p className={`font-medium tabular-nums ${mutedClass}`} data-chart-readout="true">
              <strong className={textClass}>{inspectedPoint.day}</strong> · {inspectedPoint.clicks} clicks ·{" "}
              {inspectedPoint.bookings} {inspectedPoint.bookings === 1 ? "booking" : "bookings"} ·{" "}
              <strong className={emeraldTextClass}>{thbInt(inspectedPoint.commissionThb)}</strong>
            </p>
          )}
        </div>

        {chartPoints.length === 0 ? (
          <div
            className={`flex flex-col items-center justify-center rounded-lg border border-dashed py-8 text-center text-[13px] ${borderClass} ${mutedClass}`}
          >
            <BarChart3 size={20} className="mb-1.5 opacity-70" aria-hidden="true" />
            <p>No daily clicks or bookings in this date range yet.</p>
          </div>
        ) : (
          <div className="w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              role="img"
              aria-label={`Daily clicks and bookings chart for ${range}`}
              className="h-[168px] w-full select-none sm:h-[184px]"
            >
              {/* Horizontal gridlines */}
              {[0, 0.5, 1].map((ratio) => {
                const y = padT + plotH * (1 - ratio);
                const tickVal = Math.round(maxClicks * ratio);
                return (
                  <g key={ratio}>
                    <line
                      x1={padL}
                      x2={svgW - padR}
                      y1={y}
                      y2={y}
                      stroke="currentColor"
                      strokeOpacity={isHub ? 0.14 : 0.1}
                      strokeDasharray={ratio === 0 ? undefined : "3 3"}
                    />
                    <text
                      x={padL - 6}
                      y={y + 3.5}
                      textAnchor="end"
                      fontSize="10"
                      fill="currentColor"
                      fillOpacity={0.62}
                    >
                      {tickVal}
                    </text>
                  </g>
                );
              })}

              {/* Bars */}
              {chartPoints.map((pt, idx) => {
                const cx = padL + idx * stepX + stepX / 2;
                const clickH = pt.clicks > 0 ? Math.max(3, (pt.clicks / maxClicks) * plotH) : 0;
                const bookH = pt.bookings > 0 ? Math.max(5, (pt.bookings / maxBookings) * (plotH * 0.85)) : 0;
                const isSelected = activeDay === pt.day;
                return (
                  <g
                    key={pt.day}
                    tabIndex={0}
                    role="button"
                    aria-label={`${pt.day}: ${pt.clicks} clicks, ${pt.bookings} bookings, ${thbInt(pt.commissionThb)} commission`}
                    onMouseEnter={() => setActiveDay(pt.day)}
                    onFocus={() => setActiveDay(pt.day)}
                    onClick={() => setActiveDay(pt.day)}
                    className="cursor-pointer outline-none"
                  >
                    <rect
                      x={padL + idx * stepX}
                      y={padT}
                      width={stepX}
                      height={plotH}
                      fill={isSelected ? "#FF8A05" : "transparent"}
                      fillOpacity={isSelected ? 0.08 : 0}
                    />
                    {clickH > 0 && (
                      <rect
                        x={cx - clickBarW / 2}
                        y={padT + plotH - clickH}
                        width={clickBarW}
                        height={clickH}
                        rx={3}
                        fill="#FF8A05"
                        fillOpacity={isSelected ? 0.85 : 0.45}
                      />
                    )}
                    {bookH > 0 && (
                      <rect
                        x={cx - bookingBarW / 2}
                        y={padT + plotH - bookH}
                        width={bookingBarW}
                        height={bookH}
                        rx={2.5}
                        fill="#059669"
                        fillOpacity={isSelected ? 1 : 0.92}
                      />
                    )}
                  </g>
                );
              })}

              {/* X-axis sparse labels */}
              {chartPoints.map((pt, idx) => {
                const show =
                  chartPoints.length <= 7 ||
                  idx === 0 ||
                  idx === chartPoints.length - 1 ||
                  idx === Math.floor(chartPoints.length / 2);
                if (!show) return null;
                const cx = padL + idx * stepX + stepX / 2;
                return (
                  <text
                    key={`lbl-${pt.day}`}
                    x={cx}
                    y={svgH - 6}
                    textAnchor={idx === 0 ? "start" : idx === chartPoints.length - 1 ? "end" : "middle"}
                    fontSize="10"
                    fill="currentColor"
                    fillOpacity={0.65}
                  >
                    {shortDay(pt.day)}
                  </text>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      {/* SubID Conversion Funnel Table */}
      {subIds.length > 0 && (
        <div className="mt-4" data-analytics-subid-funnel="true">
          <h3 className={`text-[14px] font-bold ${textClass}`}>SubID conversion funnel</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[460px] text-left text-[13px]">
              <thead className={`border-b text-[11.5px] ${borderClass} ${mutedClass}`}>
                <tr>
                  <th className="py-2 pr-3">SubID</th>
                  <th className="px-2 py-2 text-right">Clicks</th>
                  <th className="px-2 py-2 text-right">Bookings</th>
                  <th className="px-2 py-2 text-right">CR%</th>
                  <th className="py-2 pl-2 text-right">Commission</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isHub ? "divide-[var(--ph-border)]" : "divide-slate-100"}`}>
                {subIds.map((row) => (
                  <tr key={row.subId}>
                    <td className={`py-2.5 pr-3 font-mono text-[12.5px] font-bold ${textClass}`}>
                      {row.subId}
                    </td>
                    <td className={`px-2 py-2.5 text-right tabular-nums ${textClass}`}>
                      {row.clicks.toLocaleString("en-US")}
                    </td>
                    <td className={`px-2 py-2.5 text-right tabular-nums ${textClass}`}>
                      {row.bookings.toLocaleString("en-US")}
                    </td>
                    <td className={`px-2 py-2.5 text-right font-semibold tabular-nums ${mutedClass}`}>
                      {row.conversionRatePct.toFixed(1)}%
                    </td>
                    <td className={`py-2.5 pl-2 text-right font-bold tabular-nums ${emeraldTextClass}`}>
                      {thbInt(row.commissionThb)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Monthly Earnings Statement CSV Download */}
      <div
        data-analytics-statement-bar="true"
        className={`mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4 ${borderClass}`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`grid size-9 shrink-0 place-items-center rounded-xl ${
              isHub ? "bg-[var(--ph-badge-bg)] text-[var(--ph-badge-text)]" : "bg-brand-tint text-brand-darker"
            }`}
          >
            <FileSpreadsheet size={17} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className={`text-[13.5px] font-bold ${textClass}`}>Monthly earnings statement</p>
            <p className={`text-[12px] ${mutedClass}`}>
              CSV breakdown of completed rides, commissions, and WHT for accounting.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor={`statement-month-${theme}`}>
            Statement month
          </label>
          <select
            id={`statement-month-${theme}`}
            value={selectedMonth}
            disabled={months.length === 0}
            onChange={(e) => setSelectedMonthOverride(e.target.value)}
            className={`h-10 rounded-xl border px-3 text-[13px] font-semibold outline-none transition focus:border-brand ${
              isHub
                ? "border-[var(--ph-border)] bg-[var(--ph-input-bg)] text-[var(--ph-text)]"
                : "border-slate-200 bg-slate-50 text-plum focus:bg-white"
            }`}
          >
            {months.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
          <a
            href={statementHref}
            download={`waydidi-statement-${selectedMonth}.csv`}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-brand px-4 text-[13px] font-bold text-ink transition hover:bg-brand-hover"
          >
            <Download size={14} aria-hidden="true" />
            Download CSV
          </a>
        </div>
      </div>
    </section>
  );
}
