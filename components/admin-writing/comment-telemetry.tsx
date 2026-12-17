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

export type PsychologyTheoryKey =
  | "autonomy_contrast"
  | "loss_aversion"
  | "cognitive_ease"
  | "sensory_future_pacing"
  | "local_authority"
  | "value_anchoring";

export type PsychologyTheoryBucketKey = PsychologyTheoryKey | "untagged";

export type MoodKey = "excited" | "stressed" | "family" | "price" | "unsure";

export type PsychologyConfig = {
  enabledTheories: PsychologyTheoryKey[];
  moodPins: Partial<Record<MoodKey, PsychologyTheoryKey | null>>;
  winnerWeighting: {
    enabled: boolean;
    minPostedPerGroup: number;
    minPostedGlobal: number;
    explorationRatePct: number;
  };
};

export type WeightingStatus = {
  enabled: boolean;
  activeScope: "group" | "global" | "cold_start";
  globalPosted: number;
  minPostedGlobal: number;
  minPostedPerGroup: number;
  activeGroupCount: number;
  explorationRatePct: number;
  effectiveWeights: Record<PsychologyTheoryKey, number>;
  topWinnerTheory: PsychologyTheoryKey | null;
};

export type CommentTelemetry = {
  totals: TelemetryBucket;
  byArchetype: Record<ArchetypeKey, TelemetryBucket>;
  byHasPrice: {
    withPrice: TelemetryBucket;
    withoutPrice: TelemetryBucket;
  };
  byTheory: Record<PsychologyTheoryBucketKey, TelemetryBucket>;
  weightingStatus: WeightingStatus;
};

type ArchetypeMeta = {
  key: ArchetypeKey;
  label: string;
  subtitle: string;
};

export type PsychologyTheoryMeta = {
  key: PsychologyTheoryKey;
  label: string;
  subtitle: string;
};

type PsychologyTheoryBucketMeta = {
  key: PsychologyTheoryBucketKey;
  label: string;
  subtitle: string;
};

const NAMED_ARCHETYPES: readonly ArchetypeMeta[] = [
  { key: "quick_punch", label: "Quick Punch", subtitle: "Short direct answer with clear hook" },
  { key: "insider_tip", label: "Insider Tip", subtitle: "Local timing, route, or pier advice" },
  { key: "itinerary", label: "Itinerary", subtitle: "Structured multi-stop route breakdown" },
  { key: "empathetic_relief", label: "Empathetic Relief", subtitle: "Calm reassurance for stressed travelers" },
];

const UNTAGGED_ARCHETYPE_META: ArchetypeMeta = {
  key: "untagged",
  label: "Untagged",
  subtitle: "Drafts created before archetype tagging",
};

export const PSYCHOLOGY_THEORIES: readonly PsychologyTheoryMeta[] = [
  {
    key: "autonomy_contrast",
    label: "Autonomy & Honest Contrast",
    subtitle: "Reactance reduction · honest DIY vs. private car contrast",
  },
  {
    key: "loss_aversion",
    label: "Loss Aversion & Certainty",
    subtitle: "Risk removal · eliminates queues, delays & hassle",
  },
  {
    key: "cognitive_ease",
    label: "Cognitive Ease",
    subtitle: "Paradox-of-choice reduction · 1–2 clearest local paths",
  },
  {
    key: "sensory_future_pacing",
    label: "Sensory Future Pacing",
    subtitle: "Pain-to-pleasure contrast · vivid comfort picture",
  },
  {
    key: "local_authority",
    label: "Local Authority & Specificity",
    subtitle: "Cialdini authority · micro-specific road/pier details",
  },
  {
    key: "value_anchoring",
    label: "Per-Person Value Anchoring",
    subtitle: "Price framing · live D1 per-car split for groups",
  },
];

const UNTAGGED_THEORY_META: PsychologyTheoryBucketMeta = {
  key: "untagged",
  label: "Untagged",
  subtitle: "Drafts created before psychology theory tagging",
};

const THEORY_KEY_SET = new Set<string>(PSYCHOLOGY_THEORIES.map((t) => t.key));
const THEORY_BY_KEY: Record<PsychologyTheoryKey, PsychologyTheoryMeta> = Object.fromEntries(
  PSYCHOLOGY_THEORIES.map((t) => [t.key, t]),
) as Record<PsychologyTheoryKey, PsychologyTheoryMeta>;

export const DEFAULT_PSYCHOLOGY_CONFIG: PsychologyConfig = {
  enabledTheories: PSYCHOLOGY_THEORIES.map((t) => t.key),
  moodPins: {},
  winnerWeighting: {
    enabled: true,
    minPostedPerGroup: 20,
    minPostedGlobal: 100,
    explorationRatePct: 20,
  },
};

const ZERO_BUCKET: TelemetryBucket = {
  drafted: 0,
  posted: 0,
  followups: 0,
  followupRatePct: 0,
  avgWords: 0,
  priceGuardHits: 0,
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function clampPct(n: number): number {
  return Math.max(0, Math.min(100, n));
}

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

export function isPsychologyTheoryKey(value: unknown): value is PsychologyTheoryKey {
  return typeof value === "string" && THEORY_KEY_SET.has(value);
}

export function normalizePsychologyConfig(config?: Partial<PsychologyConfig> | null): PsychologyConfig {
  const rawEnabled = Array.isArray(config?.enabledTheories)
    ? config.enabledTheories.filter(isPsychologyTheoryKey)
    : [];
  const enabledSet = new Set<PsychologyTheoryKey>(
    rawEnabled.length > 0 ? rawEnabled : DEFAULT_PSYCHOLOGY_CONFIG.enabledTheories,
  );
  const enabledTheories = PSYCHOLOGY_THEORIES.map((t) => t.key).filter((key) => enabledSet.has(key));

  const moodPins: Partial<Record<MoodKey, PsychologyTheoryKey | null>> = {};
  const rawPins = config?.moodPins;
  if (rawPins && typeof rawPins === "object") {
    for (const mood of ["excited", "stressed", "family", "price", "unsure"] as const) {
      const candidate = rawPins[mood];
      if (isPsychologyTheoryKey(candidate) && enabledSet.has(candidate)) {
        moodPins[mood] = candidate;
      }
    }
  }

  const rawWeighting = config?.winnerWeighting;
  return {
    enabledTheories,
    moodPins,
    winnerWeighting: {
      enabled: typeof rawWeighting?.enabled === "boolean" ? rawWeighting.enabled : true,
      minPostedPerGroup: clampInt(rawWeighting?.minPostedPerGroup, 5, 500, 20),
      minPostedGlobal: clampInt(rawWeighting?.minPostedGlobal, 10, 2000, 100),
      explorationRatePct: clampInt(rawWeighting?.explorationRatePct, 10, 50, 20),
    },
  };
}

function normalizeWeightingStatus(status?: Partial<WeightingStatus> | null): WeightingStatus {
  const equalWeight = Math.round((100 / PSYCHOLOGY_THEORIES.length) * 10) / 10;
  const rawWeights = status?.effectiveWeights;
  const effectiveWeights = Object.fromEntries(
    PSYCHOLOGY_THEORIES.map((t) => {
      const raw = rawWeights?.[t.key];
      const val =
        rawWeights && typeof rawWeights === "object"
          ? Number.isFinite(raw)
            ? clampPct(Number(raw))
            : 0
          : equalWeight;
      return [t.key, val];
    }),
  ) as Record<PsychologyTheoryKey, number>;

  const scope =
    status?.activeScope === "group" || status?.activeScope === "global" || status?.activeScope === "cold_start"
      ? status.activeScope
      : "cold_start";

  return {
    enabled: typeof status?.enabled === "boolean" ? status.enabled : true,
    activeScope: scope,
    globalPosted: Number.isFinite(status?.globalPosted) ? Math.max(0, Number(status?.globalPosted)) : 0,
    minPostedGlobal: clampInt(status?.minPostedGlobal, 10, 2000, 100),
    minPostedPerGroup: clampInt(status?.minPostedPerGroup, 5, 500, 20),
    activeGroupCount: Number.isFinite(status?.activeGroupCount) ? Math.max(0, Number(status?.activeGroupCount)) : 0,
    explorationRatePct: clampInt(status?.explorationRatePct, 10, 50, 20),
    effectiveWeights,
    topWinnerTheory: isPsychologyTheoryKey(status?.topWinnerTheory) ? status.topWinnerTheory : null,
  };
}

export function normalizeTelemetry(telemetry?: Partial<CommentTelemetry> | null): CommentTelemetry {
  const byArch = telemetry?.byArchetype;
  const byPrice = telemetry?.byHasPrice;
  const byTheory = telemetry?.byTheory;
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
    byTheory: {
      autonomy_contrast: safeBucket(byTheory?.autonomy_contrast),
      loss_aversion: safeBucket(byTheory?.loss_aversion),
      cognitive_ease: safeBucket(byTheory?.cognitive_ease),
      sensory_future_pacing: safeBucket(byTheory?.sensory_future_pacing),
      local_authority: safeBucket(byTheory?.local_authority),
      value_anchoring: safeBucket(byTheory?.value_anchoring),
      untagged: safeBucket(byTheory?.untagged),
    },
    weightingStatus: normalizeWeightingStatus(telemetry?.weightingStatus),
  };
}

function findTopBucketKey<K extends string>(
  keys: readonly K[],
  buckets: Record<K, TelemetryBucket>,
): K | null {
  let bestKey: K | null = null;
  let bestBucket: TelemetryBucket | null = null;

  for (const key of keys) {
    const bucket = buckets[key];
    if (!bucket || bucket.posted < 3 || bucket.followupRatePct <= 0) continue;
    if (
      !bestBucket ||
      bucket.followupRatePct > bestBucket.followupRatePct ||
      (bucket.followupRatePct === bestBucket.followupRatePct && bucket.followups > bestBucket.followups) ||
      (bucket.followupRatePct === bestBucket.followupRatePct &&
        bucket.followups === bestBucket.followups &&
        bucket.posted > bestBucket.posted)
    ) {
      bestKey = key;
      bestBucket = bucket;
    }
  }

  return bestKey;
}

export function findTopConverter(byArchetype: Record<ArchetypeKey, TelemetryBucket>): ArchetypeKey | null {
  return findTopBucketKey(
    NAMED_ARCHETYPES.map((m) => m.key),
    byArchetype,
  );
}

export function findTopTheoryConverter(
  byTheory: Record<PsychologyTheoryBucketKey, TelemetryBucket>,
): PsychologyTheoryKey | null {
  return findTopBucketKey(
    PSYCHOLOGY_THEORIES.map((t) => t.key),
    byTheory,
  );
}

function fmtInt(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

function fmtOneDec(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function postedRatePct(bucket: TelemetryBucket): number {
  if (bucket.drafted <= 0) return 0;
  return clampPct((bucket.posted / bucket.drafted) * 100);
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

function WeightingStatusCard({ status }: { status: WeightingStatus }) {
  let badgeText: string;
  let badgeClass: string;
  if (!status.enabled) {
    badgeText = "Paused";
    badgeClass = "bg-slate-200 text-slate-700";
  } else if (status.activeScope === "group") {
    badgeText = "Active (Per-Group)";
    badgeClass = "bg-emerald-100 text-emerald-800";
  } else if (status.activeScope === "global") {
    badgeText = "Active (Global)";
    badgeClass = "bg-emerald-100 text-emerald-800";
  } else {
    badgeText = `Warming Up (${fmtInt(status.globalPosted)} / ${fmtInt(status.minPostedGlobal)} posted)`;
    badgeClass = "bg-amber-100 text-amber-800";
  }

  const isActive = status.enabled && status.activeScope !== "cold_start";
  const topWinnerMeta = status.topWinnerTheory ? THEORY_BY_KEY[status.topWinnerTheory] : null;

  return (
    <div
      className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
      data-testid="telemetry-weighting-status"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[14px] font-bold text-slate-900">Phase 3: Winner Weighting Live Status</h3>
          <p className="mt-0.5 text-[12px] text-slate-500">
            Automatically shifts selection toward top-converting theories while keeping an exploration reserve.
          </p>
        </div>
        <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${badgeClass}`}>
          {badgeText}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
        <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700">
          Exploration Reserve:{" "}
          <strong className="tabular-nums text-slate-900">{fmtOneDec(status.explorationRatePct)}%</strong>
        </span>
        {status.activeGroupCount > 0 && (
          <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700">
            Active Groups:{" "}
            <strong className="tabular-nums text-slate-900">{fmtInt(status.activeGroupCount)}</strong>
          </span>
        )}
        {isActive && topWinnerMeta && (
          <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-800">
            Current leader: <strong>{topWinnerMeta.label}</strong>
          </span>
        )}
      </div>

      <div className="mt-3.5 border-t border-slate-200/80 pt-3">
        <p className="text-[12px] font-semibold text-slate-600">Live Selection Weights</p>
        <div className="mt-2 grid grid-cols-1 gap-x-5 gap-y-2.5 sm:grid-cols-2">
          {PSYCHOLOGY_THEORIES.map((theory) => {
            const weight = clampPct(status.effectiveWeights[theory.key] ?? 0);
            const isLeader = isActive && status.topWinnerTheory === theory.key;
            const barClass = !status.enabled
              ? "bg-slate-400"
              : isLeader
                ? "bg-emerald-500"
                : weight > 0
                  ? "bg-brand"
                  : "bg-slate-300";

            return (
              <div key={theory.key} className="min-w-0">
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="truncate font-medium text-slate-700">{theory.label}</span>
                  <span className="shrink-0 font-semibold tabular-nums text-slate-900">
                    {fmtOneDec(weight)}%
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                  <div className={`h-full rounded-full transition-all ${barClass}`} style={{ width: `${weight}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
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
  const { totals, byArchetype, byHasPrice, byTheory, weightingStatus } = safe;
  const hasData = totals.drafted > 0;
  const topConverter = hasData ? findTopConverter(byArchetype) : null;
  const topTheoryConverter = hasData ? findTopTheoryConverter(byTheory) : null;

  const visibleArchetypes: ArchetypeMeta[] =
    byArchetype.untagged.drafted > 0
      ? [...NAMED_ARCHETYPES, UNTAGGED_ARCHETYPE_META]
      : [...NAMED_ARCHETYPES];

  const visibleTheories: PsychologyTheoryBucketMeta[] =
    byTheory.untagged.drafted > 0 ? [...PSYCHOLOGY_THEORIES, UNTAGGED_THEORY_META] : [...PSYCHOLOGY_THEORIES];

  const canComparePrice = byHasPrice.withPrice.posted > 0 && byHasPrice.withoutPrice.posted > 0;
  const priceDeltaPts =
    Math.round((byHasPrice.withPrice.followupRatePct - byHasPrice.withoutPrice.followupRatePct) * 10) / 10;

  return (
    <section
      className={boxClassName}
      aria-labelledby="comment-telemetry-heading"
      data-testid="comment-telemetry-section"
    >
      <div>
        <h2 id="comment-telemetry-heading" className="text-[16px] font-bold text-slate-900">
          Comment Conversion Telemetry
        </h2>
        <p className="mt-1 text-[13px] text-slate-500">
          Aggregate Facebook Leads reply performance by psychology theory, comment archetype, and live D1 pricing.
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

          {/* 2. By Psychology Theory Breakdown + Visual Follow-up % Comparison Bars */}
          <div data-testid="telemetry-by-theory">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-[14px] font-bold text-slate-900">By Psychology Theory</h3>
              <p className="text-[12px] text-slate-500">Top converter badge appears once a theory reaches 3+ posted</p>
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-hidden rounded-xl border border-slate-200 md:block">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11.5px] font-semibold text-slate-500">
                    <th className="px-3.5 py-2.5">Psychology Theory</th>
                    <th className="px-2.5 py-2.5 text-right">Drafted</th>
                    <th className="px-2.5 py-2.5 text-right">Posted</th>
                    <th className="px-2.5 py-2.5 text-right">Posted %</th>
                    <th className="px-2.5 py-2.5 text-right">Follow-ups</th>
                    <th className="w-[152px] px-3 py-2.5 text-right">Follow-up %</th>
                    <th className="px-3.5 py-2.5 text-right">Avg Words</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleTheories.map((meta) => {
                    const row = byTheory[meta.key];
                    const isTop = topTheoryConverter === meta.key;
                    const postedPct = postedRatePct(row);
                    const followupPct = clampPct(row.followupRatePct);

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
                        <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-600">
                          {fmtOneDec(postedPct)}%
                        </td>
                        <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-700">
                          {fmtInt(row.followups)}
                        </td>
                        <td className="px-3 py-2.5 align-middle">
                          <div className="flex items-center justify-end gap-2">
                            <div
                              className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-slate-200"
                              aria-hidden="true"
                            >
                              <div
                                className={`h-full rounded-full transition-all ${
                                  isTop ? "bg-emerald-500" : followupPct > 0 ? "bg-brand" : "bg-slate-300"
                                }`}
                                style={{ width: `${followupPct}%` }}
                              />
                            </div>
                            <span className="w-11 text-right font-semibold tabular-nums text-slate-900">
                              {fmtOneDec(row.followupRatePct)}%
                            </span>
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums text-slate-700">
                          {fmtOneDec(row.avgWords)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile stacked cards (zero horizontal overflow at 390px) */}
            <ul className="grid gap-2.5 md:hidden">
              {visibleTheories.map((meta) => {
                const row = byTheory[meta.key];
                const isTop = topTheoryConverter === meta.key;
                const postedPct = postedRatePct(row);
                const followupPct = clampPct(row.followupRatePct);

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
                    <div className="mt-2.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                        <div
                          className={`h-full rounded-full transition-all ${
                            isTop ? "bg-emerald-500" : followupPct > 0 ? "bg-brand" : "bg-slate-300"
                          }`}
                          style={{ width: `${followupPct}%` }}
                        />
                      </div>
                      <span className="text-[12px] font-semibold tabular-nums text-slate-900">
                        {fmtOneDec(row.followupRatePct)}%
                      </span>
                    </div>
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
                        <dt className="text-slate-500">Posted %</dt>
                        <dd className="font-semibold tabular-nums text-slate-900">{fmtOneDec(postedPct)}%</dd>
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
                    </dl>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* 3. Phase 3: Winner Weighting Live Status */}
          <WeightingStatusCard status={weightingStatus} />

          {/* 4. By Comment Archetype Breakdown */}
          <div>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-[14px] font-bold text-slate-900">By Comment Archetype</h3>
              <p className="text-[12px] text-slate-500">
                Top converter badge appears once an archetype reaches 3+ posted
              </p>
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
                        <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-700">
                          {fmtInt(row.followups)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-semibold tabular-nums text-slate-900">
                          {fmtOneDec(row.followupRatePct)}%
                        </td>
                        <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-700">
                          {fmtOneDec(row.avgWords)}
                        </td>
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

          {/* 5. Live D1 Price vs. No Price Comparison */}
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
