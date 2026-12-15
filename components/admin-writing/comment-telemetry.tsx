"use client";

export type TelemetryBucket = {
  drafted: number;
  posted: number;
  followups: number;
  followupRatePct: number;
  avgWords: number;
  priceGuardHits: number;
};

export type ArchetypeKey = "quick_punch" | "insider_tip" | "itinerary" | "empathetic_relief" | "untagged";

export type CommentTelemetry = {
  totals: TelemetryBucket;
  byArchetype: Record<ArchetypeKey, TelemetryBucket>;
  byHasPrice: {
    withPrice: TelemetryBucket;
    withoutPrice: TelemetryBucket;
  };
};

type ArchetypeMeta = {
  key: ArchetypeKey;
  label: string;
  subtitle: string;
};

const NAMED_ARCHETYPES: readonly ArchetypeMeta[] = [
  { key: "quick_punch", label: "Quick Punch", subtitle: "Short direct answer with clear hook" },
  { key: "insider_tip", label: "Insider Tip", subtitle: "Local timing, route, or pier advice" },
  { key: "itinerary", label: "Itinerary", subtitle: "Structured multi-stop route breakdown" },
  { key: "empathetic_relief", label: "Empathetic Relief", subtitle: "Calm reassurance for stressed travelers" },
];

const UNTAGGED_META: ArchetypeMeta = {
  key: "untagged",
  label: "Untagged",
  subtitle: "Drafts created before archetype tagging",
};

const ZERO_BUCKET: TelemetryBucket = {
  drafted: 0,
  posted: 0,
  followups: 0,
  followupRatePct: 0,
  avgWords: 0,
  priceGuardHits: 0,
};

function safeBucket(bucket?: Partial<TelemetryBucket> | null): TelemetryBucket {
  if (!bucket) return ZERO_BUCKET;
  return {
    drafted: Number.isFinite(bucket.drafted) ? Number(bucket.drafted) : 0,
    posted: Number.isFinite(bucket.posted) ? Number(bucket.posted) : 0,
    followups: Number.isFinite(bucket.followups) ? Number(bucket.followups) : 0,
    followupRatePct: Number.isFinite(bucket.followupRatePct) ? Number(bucket.followupRatePct) : 0,
    avgWords: Number.isFinite(bucket.avgWords) ? Number(bucket.avgWords) : 0,
    priceGuardHits: Number.isFinite(bucket.priceGuardHits) ? Number(bucket.priceGuardHits) : 0,
  };
}

export function normalizeTelemetry(telemetry?: Partial<CommentTelemetry> | null): CommentTelemetry {
  const byArch = telemetry?.byArchetype;
  const byPrice = telemetry?.byHasPrice;
  return {
    totals: safeBucket(telemetry?.totals),
    byArchetype: {
      quick_punch: safeBucket(byArch?.quick_punch),
      insider_tip: safeBucket(byArch?.insider_tip),
      itinerary: safeBucket(byArch?.itinerary),
      empathetic_relief: safeBucket(byArch?.empathetic_relief),
      untagged: safeBucket(byArch?.untagged),
    },
    byHasPrice: {
      withPrice: safeBucket(byPrice?.withPrice),
      withoutPrice: safeBucket(byPrice?.withoutPrice),
    },
  };
}

export function findTopConverter(byArchetype: Record<ArchetypeKey, TelemetryBucket>): ArchetypeKey | null {
  let bestKey: ArchetypeKey | null = null;
  let bestBucket: TelemetryBucket | null = null;

  for (const meta of NAMED_ARCHETYPES) {
    const bucket = byArchetype[meta.key];
    if (!bucket || bucket.posted < 3 || bucket.followupRatePct <= 0) continue;
    if (
      !bestBucket ||
      bucket.followupRatePct > bestBucket.followupRatePct ||
      (bucket.followupRatePct === bestBucket.followupRatePct && bucket.followups > bestBucket.followups) ||
      (bucket.followupRatePct === bestBucket.followupRatePct &&
        bucket.followups === bestBucket.followups &&
        bucket.posted > bestBucket.posted)
    ) {
      bestKey = meta.key;
      bestBucket = bucket;
    }
  }

  return bestKey;
}

function fmtInt(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

function fmtOneDec(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function clampPct(n: number): number {
  return Math.max(0, Math.min(100, n));
}

function PriceCompareCard({
  title,
  subtitle,
  bucket,
  accentBarClass,
}: {
  title: string;
  subtitle: string;
  bucket: TelemetryBucket;
  accentBarClass: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="text-[14px] font-bold text-slate-900">{title}</h4>
          <p className="text-[12px] text-slate-500">{subtitle}</p>
        </div>
        <div className="text-right">
          <p className="text-[20px] font-bold leading-none tabular-nums text-slate-900">
            {fmtOneDec(bucket.followupRatePct)}%
          </p>
          <p className="mt-1 text-[11px] font-medium text-slate-500">Follow-up rate</p>
        </div>
      </div>

      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
        <div
          className={`h-full rounded-full transition-all ${accentBarClass}`}
          style={{ width: `${clampPct(bucket.followupRatePct)}%` }}
        />
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-200/80 pt-3 text-[12px]">
        <div>
          <dt className="text-slate-500">Posted</dt>
          <dd className="mt-0.5 font-semibold tabular-nums text-slate-900">{fmtInt(bucket.posted)}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Follow-ups</dt>
          <dd className="mt-0.5 font-semibold tabular-nums text-slate-900">{fmtInt(bucket.followups)}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Avg words</dt>
          <dd className="mt-0.5 font-semibold tabular-nums text-slate-900">{fmtOneDec(bucket.avgWords)}</dd>
        </div>
      </dl>
    </div>
  );
}

export function CommentTelemetrySection({
  telemetry,
  boxClassName = "rounded-2xl border border-slate-200 bg-white p-5",
}: {
  telemetry?: Partial<CommentTelemetry> | null;
  boxClassName?: string;
}) {
  const safe = normalizeTelemetry(telemetry);
  const { totals, byArchetype, byHasPrice } = safe;
  const hasData = totals.drafted > 0;
  const topConverter = hasData ? findTopConverter(byArchetype) : null;

  const visibleArchetypes: ArchetypeMeta[] =
    byArchetype.untagged.drafted > 0 ? [...NAMED_ARCHETYPES, UNTAGGED_META] : [...NAMED_ARCHETYPES];

  const canComparePrice = byHasPrice.withPrice.posted > 0 && byHasPrice.withoutPrice.posted > 0;
  const priceDeltaPts = Math.round((byHasPrice.withPrice.followupRatePct - byHasPrice.withoutPrice.followupRatePct) * 10) / 10;

  return (
    <section className={boxClassName} aria-labelledby="comment-telemetry-heading" data-testid="comment-telemetry-section">
      <div>
        <h2 id="comment-telemetry-heading" className="text-[16px] font-bold text-slate-900">
          Comment Conversion Telemetry
        </h2>
        <p className="mt-1 text-[13px] text-slate-500">
          Aggregate Facebook Leads reply performance by comment archetype and live D1 pricing.
        </p>
      </div>

      {!hasData ? (
        <div
          className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-[13.5px] text-slate-600"
          data-testid="telemetry-empty-state"
        >
          No comment telemetry yet. Numbers populate automatically as Facebook Leads comments are drafted and posted.
        </div>
      ) : (
        <div className="mt-4 grid gap-5">
          {/* 1. Top KPI Strip: 2-col mobile / 4-col desktop */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="telemetry-kpi-strip">
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
              <p className="text-[12px] font-semibold text-slate-500">Drafted</p>
              <p className="mt-1 text-[22px] font-bold leading-tight tabular-nums text-slate-900">
                {fmtInt(totals.drafted)}
              </p>
              <p className="mt-1 text-[11.5px] text-slate-500">Comments tracked</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
              <p className="text-[12px] font-semibold text-slate-500">Posted</p>
              <p className="mt-1 text-[22px] font-bold leading-tight tabular-nums text-slate-900">
                {fmtInt(totals.posted)}
              </p>
              <p className="mt-1 text-[11.5px] text-slate-500">Published to groups</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
              <p className="text-[12px] font-semibold text-slate-500">Follow-up Rate</p>
              <p className="mt-1 text-[22px] font-bold leading-tight tabular-nums text-slate-900">
                {fmtOneDec(totals.followupRatePct)}%
              </p>
              <p className="mt-1 text-[11.5px] tabular-nums text-slate-500">
                {fmtInt(totals.followups)} / {fmtInt(totals.posted)} posted
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
              <p className="text-[12px] font-semibold text-slate-500">Avg Length</p>
              <p className="mt-1 text-[22px] font-bold leading-tight tabular-nums text-slate-900">
                {fmtOneDec(totals.avgWords)}{" "}
                <span className="text-[13px] font-semibold text-slate-500">words</span>
              </p>
              <p className="mt-1.5">
                <span
                  className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    totals.priceGuardHits === 0
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {totals.priceGuardHits === 0
                    ? "0 unverified blocked"
                    : `${fmtInt(totals.priceGuardHits)} price guard hits`}
                </span>
              </p>
            </div>
          </div>

          {/* 2. By Comment Archetype Breakdown */}
          <div>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-[14px] font-bold text-slate-900">By Comment Archetype</h3>
              <p className="text-[12px] text-slate-500">Top converter badge appears once an archetype reaches 3+ posted</p>
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-hidden rounded-xl border border-slate-200 md:block">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11.5px] font-semibold text-slate-500">
                    <th className="px-3.5 py-2.5">Archetype</th>
                    <th className="px-2.5 py-2.5 text-right">Drafted</th>
                    <th className="px-2.5 py-2.5 text-right">Posted</th>
                    <th className="px-2.5 py-2.5 text-right">Follow-ups</th>
                    <th className="px-2.5 py-2.5 text-right">Follow-up %</th>
                    <th className="px-2.5 py-2.5 text-right">Avg Words</th>
                    <th className="px-3.5 py-2.5 text-right">Price Guard Hits</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleArchetypes.map((meta) => {
                    const row = byArchetype[meta.key];
                    const isTop = topConverter === meta.key;
                    return (
                      <tr key={meta.key} className={isTop ? "bg-emerald-50/40" : "bg-white"}>
                        <td className="px-3.5 py-2.5 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-slate-900">{meta.label}</span>
                            {isTop && (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                                Top converter
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[12px] text-slate-500">{meta.subtitle}</p>
                        </td>
                        <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-700">{fmtInt(row.drafted)}</td>
                        <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-700">{fmtInt(row.posted)}</td>
                        <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-700">{fmtInt(row.followups)}</td>
                        <td className="px-2.5 py-2.5 text-right font-semibold tabular-nums text-slate-900">
                          {fmtOneDec(row.followupRatePct)}%
                        </td>
                        <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-700">{fmtOneDec(row.avgWords)}</td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums">
                          <span
                            className={
                              row.priceGuardHits > 0
                                ? "inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11.5px] font-semibold text-amber-800"
                                : "text-slate-500"
                            }
                          >
                            {fmtInt(row.priceGuardHits)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile stacked cards (zero horizontal overflow at 390px) */}
            <ul className="grid gap-2.5 md:hidden">
              {visibleArchetypes.map((meta) => {
                const row = byArchetype[meta.key];
                const isTop = topConverter === meta.key;
                return (
                  <li
                    key={meta.key}
                    className={`rounded-xl border p-3.5 ${
                      isTop ? "border-emerald-200 bg-emerald-50/40" : "border-slate-200 bg-white"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[14px] font-semibold text-slate-900">{meta.label}</span>
                      {isTop && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                          Top converter
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[12px] text-slate-500">{meta.subtitle}</p>
                    <dl className="mt-2.5 grid grid-cols-3 gap-x-2 gap-y-2 border-t border-slate-100 pt-2.5 text-[12px]">
                      <div>
                        <dt className="text-slate-500">Drafted</dt>
                        <dd className="font-semibold tabular-nums text-slate-900">{fmtInt(row.drafted)}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Posted</dt>
                        <dd className="font-semibold tabular-nums text-slate-900">{fmtInt(row.posted)}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Follow-ups</dt>
                        <dd className="font-semibold tabular-nums text-slate-900">{fmtInt(row.followups)}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Follow-up %</dt>
                        <dd className="font-semibold tabular-nums text-slate-900">
                          {fmtOneDec(row.followupRatePct)}%
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Avg words</dt>
                        <dd className="font-semibold tabular-nums text-slate-900">{fmtOneDec(row.avgWords)}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Price guard</dt>
                        <dd
                          className={`font-semibold tabular-nums ${
                            row.priceGuardHits > 0 ? "text-amber-800" : "text-slate-700"
                          }`}
                        >
                          {fmtInt(row.priceGuardHits)}
                        </dd>
                      </div>
                    </dl>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* 3. Live D1 Price vs. No Price Comparison */}
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[14px] font-bold text-slate-900">Live D1 Price vs. No Price</h3>
              {canComparePrice && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${
                    priceDeltaPts > 0
                      ? "bg-emerald-100 text-emerald-800"
                      : priceDeltaPts < 0
                        ? "bg-amber-100 text-amber-800"
                        : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {priceDeltaPts > 0
                    ? `+${fmtOneDec(priceDeltaPts)} pts with live price`
                    : priceDeltaPts < 0
                      ? `${fmtOneDec(priceDeltaPts)} pts with live price`
                      : "Same follow-up rate"}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="telemetry-price-comparison">
              <PriceCompareCard
                title="With Live Price"
                subtitle="Included verified live D1 route quote"
                bucket={byHasPrice.withPrice}
                accentBarClass="bg-brand"
              />
              <PriceCompareCard
                title="Without Price"
                subtitle="Helpful advice without a price quote"
                bucket={byHasPrice.withoutPrice}
                accentBarClass="bg-slate-500"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
