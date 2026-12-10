"use client";

import { useState } from "react";

export type TrendPoint = {
  day: string;
  bookings: number;
  revenue: number;
};

type WindowDays = 14 | 30;
type Metric = "revenue" | "bookings";

const thb = (n: number) => `THB ${n.toLocaleString("en-US")}`;
const formatDay = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

/** Responsive 14d/30d SVG bar chart for admin Bookings & Revenue trend with keyboard + hover readout. */
export function RevenueTrendChart({ trend }: { trend: TrendPoint[] }) {
  const [windowDays, setWindowDays] = useState<WindowDays>(14);
  const [metric, setMetric] = useState<Metric>("revenue");
  const [selected, setSelected] = useState<number | null>(null);

  const data = trend.slice(-windowDays);
  const values = data.map((d) => (metric === "revenue" ? d.revenue : d.bookings));
  const max = Math.max(1, ...values);
  const totalRevenue = data.reduce((sum, d) => sum + d.revenue, 0);
  const totalBookings = data.reduce((sum, d) => sum + d.bookings, 0);

  const safeIndex = selected !== null && selected < data.length ? selected : null;
  const active = safeIndex !== null ? data[safeIndex] : null;

  const W = 600;
  const H = 172;
  const topPad = 10;
  const plotH = H - topPad;
  const count = Math.max(1, data.length);
  const gap = windowDays === 14 ? 8 : 4;
  const bw = Math.max(4, (W - gap * (count - 1)) / count);

  const toggleBtn = (on: boolean) =>
    `rounded-lg px-2.5 py-1 text-[12px] font-bold transition-colors ${
      on ? "bg-brand-tint text-brand-darker" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
    }`;

  return (
    <section
      aria-labelledby="trend-heading"
      className="rounded-2xl border border-slate-200 bg-white p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="trend-heading" className="text-[15px] font-black text-slate-900">
            Bookings &amp; revenue trend
          </h2>
          <p className="mt-0.5 text-[12px] text-slate-500 tabular-nums">
            {active ? (
              <span className="font-semibold text-slate-800">
                {formatDay(active.day)} · {thb(active.revenue)} · {active.bookings}{" "}
                {active.bookings === 1 ? "booking" : "bookings"}
              </span>
            ) : (
              <span>
                Last {windowDays} days · {thb(totalRevenue)} · {totalBookings}{" "}
                {totalBookings === 1 ? "booking" : "bookings"}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="group"
            aria-label="Chart metric"
            className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5"
          >
            <button
              type="button"
              aria-pressed={metric === "revenue"}
              onClick={() => setMetric("revenue")}
              className={toggleBtn(metric === "revenue")}
            >
              Revenue
            </button>
            <button
              type="button"
              aria-pressed={metric === "bookings"}
              onClick={() => setMetric("bookings")}
              className={toggleBtn(metric === "bookings")}
            >
              Bookings
            </button>
          </div>

          <div
            role="group"
            aria-label="Time window"
            className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5"
          >
            <button
              type="button"
              aria-pressed={windowDays === 14}
              onClick={() => {
                setWindowDays(14);
                setSelected(null);
              }}
              className={toggleBtn(windowDays === 14)}
            >
              14d
            </button>
            <button
              type="button"
              aria-pressed={windowDays === 30}
              onClick={() => {
                setWindowDays(30);
                setSelected(null);
              }}
              className={toggleBtn(windowDays === 30)}
            >
              30d
            </button>
          </div>
        </div>
      </div>

      {data.length === 0 ? (
        <p className="mt-6 py-8 text-center text-[13px] text-slate-500">No trend data yet.</p>
      ) : (
        <figure className="mt-3">
          <div className="flex items-baseline justify-between text-[11.5px] font-medium text-slate-500 tabular-nums">
            <span>Peak: {metric === "revenue" ? thb(max) : `${max} ${max === 1 ? "booking" : "bookings"}`}</span>
            <span>Hover or focus a bar for details</span>
          </div>

          <svg
            viewBox={`0 0 ${W} ${H + 2}`}
            className="mt-1.5 block h-44 w-full select-none"
            preserveAspectRatio="none"
            role="img"
            aria-label={`${metric === "revenue" ? "Revenue" : "Bookings"} per day, last ${windowDays} days`}
            onMouseLeave={() => setSelected(null)}
          >
            {/* Subtle horizontal guide lines */}
            {[0.25, 0.5, 0.75].map((ratio) => {
              const y = topPad + plotH * ratio;
              return (
                <line
                  key={ratio}
                  x1="0"
                  x2={W}
                  y1={y}
                  y2={y}
                  stroke="var(--border-hairline, #F1F5F9)"
                  strokeWidth="1"
                />
              );
            })}
            <line x1="0" x2={W} y1={H} y2={H} stroke="var(--border-strong, #E2E8F0)" strokeWidth="1" />

            {data.map((d, i) => {
              const val = metric === "revenue" ? d.revenue : d.bookings;
              const h = val > 0 ? Math.max(4, (val / max) * (plotH - 2)) : 0;
              const x = i * (bw + gap);
              const r = Math.min(4, bw / 2, h);
              const isSelected = safeIndex === i;
              const dimmed = safeIndex !== null && !isSelected;
              const fill =
                metric === "revenue"
                  ? isSelected
                    ? "#C96100"
                    : "#FF8A05"
                  : isSelected
                    ? "#1D4ED8"
                    : "#3B82F6";

              return (
                <g
                  key={d.day}
                  tabIndex={0}
                  role="button"
                  aria-label={`${formatDay(d.day)}: ${thb(d.revenue)}, ${d.bookings} ${d.bookings === 1 ? "booking" : "bookings"}`}
                  className="cursor-pointer outline-none"
                  onMouseEnter={() => setSelected(i)}
                  onClick={() => setSelected(i)}
                  onFocus={() => setSelected(i)}
                  onBlur={() => setSelected((cur) => (cur === i ? null : cur))}
                >
                  <rect
                    x={Math.max(0, x - gap / 2)}
                    y="0"
                    width={bw + gap}
                    height={H}
                    fill={isSelected ? "var(--border-hairline, rgba(255, 138, 5, 0.08))" : "transparent"}
                  />
                  {h > 0 ? (
                    <path
                      d={`M${x},${H} V${H - h + r} Q${x},${H - h} ${x + r},${H - h} H${x + bw - r} Q${x + bw},${H - h} ${x + bw},${H - h + r} V${H} Z`}
                      fill={fill}
                      opacity={dimmed ? 0.45 : 1}
                    />
                  ) : (
                    <rect
                      x={x}
                      y={H - 2}
                      width={bw}
                      height={2}
                      rx={1}
                      fill="var(--border-strong, #E2E8F0)"
                    />
                  )}
                </g>
              );
            })}
          </svg>

          <div className="mt-1.5 flex justify-between text-[11px] font-medium text-slate-500 tabular-nums">
            <span>{formatDay(data[0].day)}</span>
            {data.length > 2 && <span>{formatDay(data[Math.floor(data.length / 2)].day)}</span>}
            <span>{formatDay(data[data.length - 1].day)}</span>
          </div>

          <table className="sr-only">
            <caption>
              {metric === "revenue" ? "Revenue" : "Bookings"} per day (last {windowDays} days)
            </caption>
            <thead>
              <tr>
                <th>Day</th>
                <th>Revenue (THB)</th>
                <th>Bookings</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.day}>
                  <td>{d.day}</td>
                  <td>{d.revenue}</td>
                  <td>{d.bookings}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </figure>
      )}
    </section>
  );
}
