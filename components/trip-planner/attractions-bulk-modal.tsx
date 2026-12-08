"use client";

import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Globe,
  LoaderCircle,
  MapPin,
  Search,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BulkCatalogItem, BulkChunkResponse, BulkOverview } from "@/lib/attractions-bulk";
import {
  MAX_BULK_CHUNK,
  MAX_CUSTOM_PARSE,
  parseCustomPlaceNames,
  type BulkChunkSummary,
  type BulkItemOutcome,
  type BulkItemResult,
  type MissingField,
} from "@/lib/attractions-bulk-rules";
import { PLACE_AREAS, PLACE_TYPE_LABEL, type PlaceArea } from "@/lib/place-taxonomy";
import { Modal, ModalTitle } from "@/components/ui/modal";
import { api, areaCls, btnPrimary, btnQuiet, inputCls, selectCls } from "./ui";

export type BulkModalTab = "starter" | "custom" | "backfill";

type BulkRunState = {
  kind: BulkModalTab;
  running: boolean;
  stopping: boolean;
  total: number;
  processed: number;
  currentChunk: number;
  totalChunks: number;
  summary: BulkChunkSummary;
  results: BulkItemResult[];
  error: string | null;
  stoppedEarly: boolean;
};

const EMPTY_SUMMARY: BulkChunkSummary = {
  added: 0,
  updated: 0,
  skipped: 0,
  notFound: 0,
  failed: 0,
};

const MISSING_LABEL: Record<MissingField, string> = {
  location: "No map pin",
  hours: "No hours",
  address: "No address",
  googlePlaceId: "No Place ID",
  area: "No area",
};

const FILLED_LABEL: Record<string, string> = {
  location: "map pin",
  hours: "opening hours",
  address: "address",
  googlePlaceId: "Place ID",
  area: "area",
  category: "category",
};

const OUTCOME_STYLE: Record<BulkItemOutcome, { label: string; cls: string }> = {
  added: { label: "Added", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  updated: { label: "Updated", cls: "bg-sky-50 text-sky-700 border-sky-200" },
  skipped: { label: "Skipped", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  not_found: { label: "Not found", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  failed: { label: "Failed", cls: "bg-red-50 text-red-700 border-red-200" },
};

function chunkArray<T>(items: readonly T[], size = MAX_BULK_CHUNK): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function formatFilled(filled?: readonly string[]): string {
  if (!filled?.length) return "";
  return `Filled: ${filled.map((f) => FILLED_LABEL[f] ?? f).join(", ")}`;
}

export function AttractionsBulkModal({
  initialTab,
  onClose,
  onChanged,
}: {
  initialTab: BulkModalTab;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
}) {
  const [tab, setTab] = useState<BulkModalTab>(initialTab);
  const [overview, setOverview] = useState<BulkOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  // Tab 1: Starter catalog state
  const [activeCity, setActiveCity] = useState<"ALL" | PlaceArea>("ALL");
  const [starterQuery, setStarterQuery] = useState("");
  const [popularOnly, setPopularOnly] = useState(false);
  const [notImportedOnly, setNotImportedOnly] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [starterEnrich, setStarterEnrich] = useState(true);

  // Tab 2: Custom paste state
  const [customArea, setCustomArea] = useState<PlaceArea>(PLACE_AREAS[0]);
  const [customText, setCustomText] = useState("");
  const [customEnrich, setCustomEnrich] = useState(true);

  // Tab 3: Backfill state
  const [backfillArea, setBackfillArea] = useState("");
  const [selectedBackfillIds, setSelectedBackfillIds] = useState<Set<string>>(() => new Set());

  // Shared chunked job runner state
  const [run, setRun] = useState<BulkRunState | null>(null);
  const stopRef = useRef(false);
  const mapsInitRef = useRef(false);
  const backfillInitRef = useRef(false);

  const applyOverview = useCallback((data: BulkOverview) => {
    setOverview(data);
    if (!mapsInitRef.current) {
      mapsInitRef.current = true;
      setStarterEnrich(data.mapsConfigured);
      setCustomEnrich(data.mapsConfigured);
    }
    if (!backfillInitRef.current) {
      backfillInitRef.current = true;
      setSelectedBackfillIds(new Set(data.missingSummary.ids));
    } else {
      const validIds = new Set(data.missingSummary.ids);
      setSelectedBackfillIds((prev) => new Set([...prev].filter((id) => validIds.has(id))));
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      applyOverview(await api<BulkOverview>("/api/admin/attractions/bulk", "GET"));
    } catch (e) {
      setLoadError((e as Error).message || "Could not load bulk attractions overview.");
    } finally {
      setLoading(false);
    }
  }, [applyOverview]);

  useEffect(() => {
    let active = true;
    api<BulkOverview>("/api/admin/attractions/bulk", "GET")
      .then((data) => {
        if (active) applyOverview(data);
      })
      .catch((e: unknown) => {
        if (active) setLoadError(e instanceof Error ? e.message : "Could not load bulk attractions overview.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyOverview]);

  const running = Boolean(run?.running);

  // Catalog derived data
  const allCatalogItems = useMemo<BulkCatalogItem[]>(
    () => (overview ? overview.catalog.flatMap((c) => c.items) : []),
    [overview],
  );
  const totalCatalogPlaces = allCatalogItems.length;
  const totalCatalogImported = useMemo(
    () => (overview ? overview.catalog.reduce((sum, c) => sum + c.importedCount, 0) : 0),
    [overview],
  );

  const visibleCatalogItems = useMemo(() => {
    const q = starterQuery.trim().toLowerCase();
    return allCatalogItems.filter((item) => {
      if (activeCity !== "ALL" && item.area !== activeCity) return false;
      if (popularOnly && !item.popular) return false;
      if (notImportedOnly && item.imported) return false;
      if (!q) return true;
      const catLabel = PLACE_TYPE_LABEL[item.category] ?? item.category;
      return `${item.name} ${item.area} ${item.neighbourhood ?? ""} ${catLabel} ${item.shortLine}`
        .toLowerCase()
        .includes(q);
    });
  }, [allCatalogItems, activeCity, popularOnly, notImportedOnly, starterQuery]);

  // Custom paste parsed names
  const parsedCustomNames = useMemo(() => parseCustomPlaceNames(customText), [customText]);

  // Backfill derived data
  const backfillAreas = useMemo(() => {
    if (!overview) return [];
    return Object.entries(overview.missingSummary.byArea).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [overview]);

  const visibleBackfillItems = useMemo(() => {
    if (!overview) return [];
    if (!backfillArea) return overview.missingSummary.items;
    return overview.missingSummary.items.filter((i) => (i.area.trim() || "Unassigned") === backfillArea);
  }, [overview, backfillArea]);

  const missingLocationVisibleCount = useMemo(
    () => visibleBackfillItems.filter((i) => i.missing.includes("location")).length,
    [visibleBackfillItems],
  );

  // Starter quick-select actions
  function toggleStarterKey(key: string) {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function selectPopularRemaining() {
    const keys = allCatalogItems
      .filter((i) => i.popular && !i.imported && (activeCity === "ALL" || i.area === activeCity))
      .map((i) => i.key);
    setSelectedKeys(new Set(keys));
  }

  function selectRemainingInCity() {
    if (activeCity === "ALL") return;
    const keys = allCatalogItems.filter((i) => i.area === activeCity && !i.imported).map((i) => i.key);
    setSelectedKeys(new Set(keys));
  }

  function selectAllRemaining() {
    const keys = allCatalogItems.filter((i) => !i.imported).map((i) => i.key);
    setSelectedKeys(new Set(keys));
  }

  // Backfill quick-select actions
  function toggleBackfillId(id: string) {
    setSelectedBackfillIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectVisibleBackfillAll() {
    setSelectedBackfillIds(new Set(visibleBackfillItems.map((i) => i.id)));
  }

  function selectVisibleBackfillNoLocation() {
    setSelectedBackfillIds(
      new Set(visibleBackfillItems.filter((i) => i.missing.includes("location")).map((i) => i.id)),
    );
  }

  // Sequential chunked execution (max MAX_BULK_CHUNK = 8 items per request)
  async function executeChunked<T>(
    kind: BulkModalTab,
    items: readonly T[],
    buildBody: (chunk: T[]) => Record<string, unknown>,
    onComplete?: (completedKeysOrIds: Set<string>, hadChanges: boolean) => void,
  ) {
    if (!items.length || running) return;
    const chunks = chunkArray(items, MAX_BULK_CHUNK);
    stopRef.current = false;

    const total = items.length;
    const totalChunks = chunks.length;
    let processed = 0;
    let stoppedEarly = false;
    let runError: string | null = null;
    const accSummary: BulkChunkSummary = { ...EMPTY_SUMMARY };
    const accResults: BulkItemResult[] = [];
    const succeededInputs = new Set<string>();

    setRun({
      kind,
      running: true,
      stopping: false,
      total,
      processed: 0,
      currentChunk: 1,
      totalChunks,
      summary: { ...EMPTY_SUMMARY },
      results: [],
      error: null,
      stoppedEarly: false,
    });

    for (let idx = 0; idx < chunks.length; idx++) {
      if (stopRef.current) {
        stoppedEarly = true;
        break;
      }
      setRun((prev) => (prev ? { ...prev, currentChunk: idx + 1 } : prev));
      const chunk = chunks[idx];
      try {
        const res = await api<BulkChunkResponse>("/api/admin/attractions/bulk", "POST", buildBody(chunk));
        processed += chunk.length;
        accSummary.added += res.summary.added;
        accSummary.updated += res.summary.updated;
        accSummary.skipped += res.summary.skipped;
        accSummary.notFound += res.summary.notFound;
        accSummary.failed += res.summary.failed;
        accResults.push(...res.results);
        for (const r of res.results) {
          if (r.outcome === "added" || r.outcome === "updated" || r.outcome === "skipped") {
            succeededInputs.add(r.input);
          }
        }
        setRun((prev) =>
          prev
            ? {
                ...prev,
                processed,
                summary: { ...accSummary },
                results: [...accResults],
              }
            : prev,
        );
      } catch (e) {
        runError = (e as Error).message || "A batch failed to process.";
        break;
      }
    }

    const hadChanges = accSummary.added > 0 || accSummary.updated > 0;
    setRun({
      kind,
      running: false,
      stopping: false,
      total,
      processed,
      currentChunk: totalChunks,
      totalChunks,
      summary: { ...accSummary },
      results: accResults,
      error: runError,
      stoppedEarly,
    });

    onComplete?.(succeededInputs, hadChanges);

    if (hadChanges) {
      await Promise.allSettled([Promise.resolve(onChanged()), loadOverview()]);
    } else if (overview) {
      await loadOverview();
    }
  }

  function handleStop() {
    stopRef.current = true;
    setRun((prev) => (prev ? { ...prev, stopping: true } : prev));
  }

  async function runStarterImport() {
    const keys = [...selectedKeys];
    await executeChunked(
      "starter",
      keys,
      (chunk) => ({ action: "import_starter", keys: chunk, enrichWithGoogle: starterEnrich }),
      (done) => {
        setSelectedKeys((prev) => new Set([...prev].filter((k) => !done.has(k))));
      },
    );
  }

  async function runCustomImport() {
    if (!customArea || !parsedCustomNames.length) return;
    await executeChunked(
      "custom",
      parsedCustomNames,
      (chunk) => ({ action: "import_custom", area: customArea, names: chunk, enrichWithGoogle: customEnrich }),
      (_done, hadChanges) => {
        if (hadChanges) setCustomText("");
      },
    );
  }

  async function runBackfill() {
    const ids = [...selectedBackfillIds];
    if (!ids.length || !overview?.mapsConfigured) return;
    await executeChunked(
      "backfill",
      ids,
      (chunk) => ({ action: "backfill", ids: chunk }),
      (done) => {
        setSelectedBackfillIds((prev) => new Set([...prev].filter((id) => !done.has(id))));
      },
    );
  }

  const mapsConfigured = overview?.mapsConfigured ?? false;
  const missingSummary = overview?.missingSummary;
  const showRunPanel = Boolean(run && (run.running || run.kind === tab));
  const progressPct = run && run.total > 0 ? Math.min(100, Math.round((run.processed / run.total) * 100)) : 0;

  return (
    <Modal
      open
      onClose={onClose}
      locked={running}
      sheet
      overlayClassName="z-50 bg-plum/50 items-end sm:items-center p-0 sm:p-4"
      className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-6">
        <div className="min-w-0">
          <ModalTitle className="text-[20px] font-bold leading-snug text-slate-900 sm:text-[22px]">
            Bulk import &amp; fix locations
          </ModalTitle>
          <p className="mt-0.5 text-[13px] text-slate-500">
            Import curated Thailand stops, paste your own list, or backfill missing map pins and hours in safe batches of {MAX_BULK_CHUNK}.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={running}
          aria-label="Close bulk modal"
          className="shrink-0 rounded-full p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40"
        >
          <X size={20} />
        </button>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Bulk attractions tools"
        className="flex gap-1 overflow-x-auto border-b border-slate-100 bg-slate-50/70 px-3 py-2 sm:px-6"
      >
        {(
          [
            {
              id: "starter" as const,
              label: "Thailand starter pack",
              shortLabel: "Starter",
              badge: totalCatalogPlaces > 0 ? `${totalCatalogPlaces}` : null,
              icon: Globe,
            },
            {
              id: "custom" as const,
              label: "Paste custom list",
              shortLabel: "Paste",
              badge: parsedCustomNames.length > 0 ? `${parsedCustomNames.length}` : null,
              icon: ClipboardList,
            },
            {
              id: "backfill" as const,
              label: "Fix missing locations & hours",
              shortLabel: "Backfill",
              badge: missingSummary && missingSummary.needsBackfillCount > 0 ? `${missingSummary.needsBackfillCount}` : null,
              icon: MapPin,
            },
          ] as const
        ).map((t, index, list) => {
          const active = tab === t.id;
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`bulk-tab-${t.id}`}
              aria-selected={active}
              aria-controls={`bulk-panel-${t.id}`}
              tabIndex={active ? 0 : -1}
              disabled={running && !active}
              onClick={() => setTab(t.id)}
              onKeyDown={(e) => {
                if (running) return;
                if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                  e.preventDefault();
                  const delta = e.key === "ArrowRight" ? 1 : -1;
                  const next = list[(index + delta + list.length) % list.length];
                  setTab(next.id);
                  document.getElementById(`bulk-tab-${next.id}`)?.focus();
                }
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[12px] font-semibold sm:px-3.5 sm:py-2 sm:text-[14px] ${
                active
                  ? "border-slate-200 bg-white text-slate-900 shadow-sm"
                  : "border-transparent text-slate-600 hover:bg-white/70 hover:text-slate-900 disabled:opacity-45"
              }`}
            >
              <Icon size={15} className={active ? "text-brand" : "text-slate-400"} />
              <span className="hidden sm:inline">{t.label}</span>
              <span className="sm:hidden">{t.shortLabel}</span>
              {t.badge && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none ${
                    t.id === "backfill"
                      ? "bg-amber-100 text-amber-800"
                      : active
                        ? "bg-orange-50 text-brand-darker"
                        : "bg-slate-200/80 text-slate-600"
                  }`}
                >
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
        {loading && !overview ? (
          <div className="grid place-items-center gap-2 py-14 text-slate-500">
            <LoaderCircle size={24} className="animate-spin text-brand" />
            <p className="text-[14px]">Loading 14-city catalog and location audit…</p>
          </div>
        ) : loadError && !overview ? (
          <div className="grid place-items-center gap-3 rounded-2xl border border-red-200 bg-red-50/70 p-6 text-center">
            <p role="alert" className="text-[14px] font-semibold text-red-700">
              {loadError}
            </p>
            <button type="button" onClick={() => void loadOverview()} className={btnQuiet}>
              Try again
            </button>
          </div>
        ) : overview ? (
          <div className="grid gap-4">
            {/* SHARED LIVE PROGRESS & PER-ITEM RESULT LOG (pinned above tab body so live progress is immediately visible) */}
            {showRunPanel && run && (
              <section
                aria-live="polite"
                className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50/90 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[13px] font-semibold text-slate-900">
                    {run.running ? (
                      <>
                        <LoaderCircle size={15} className="animate-spin text-brand" />
                        <span>
                          Processing {run.processed} of {run.total} (batch {run.currentChunk}/{run.totalChunks})…
                        </span>
                      </>
                    ) : run.stoppedEarly ? (
                      <span>
                        Stopped after {run.processed} of {run.total} items
                      </span>
                    ) : (
                      <>
                        <CheckCircle2 size={15} className="text-emerald-600" />
                        <span>
                          Completed {run.processed} of {run.total} item{run.total === 1 ? "" : "s"}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[12px] font-semibold text-slate-600">{progressPct}%</span>
                    {run.running ? (
                      <button
                        type="button"
                        disabled={run.stopping}
                        onClick={handleStop}
                        className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-white px-3 py-1 text-[12px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Square size={11} className="fill-current" />
                        {run.stopping ? "Stopping…" : "Stop"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setRun(null)}
                        className="rounded-full px-2.5 py-1 text-[12px] font-semibold text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
                      >
                        Clear log
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress bar */}
                <div
                  role="progressbar"
                  aria-label="Bulk operation progress"
                  aria-valuenow={run.processed}
                  aria-valuemin={0}
                  aria-valuemax={run.total}
                  className="h-2 w-full overflow-hidden rounded-full bg-slate-200"
                >
                  <div
                    className="h-full rounded-full bg-brand transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                {/* Live counters */}
                <div className="flex flex-wrap gap-1.5 text-[12px]">
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700">
                    Added: {run.summary.added}
                  </span>
                  <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 font-semibold text-sky-700">
                    Updated: {run.summary.updated}
                  </span>
                  <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 font-semibold text-slate-600">
                    Skipped: {run.summary.skipped}
                  </span>
                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800">
                    Not found: {run.summary.notFound}
                  </span>
                  <span className="rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 font-semibold text-red-700">
                    Failed: {run.summary.failed}
                  </span>
                </div>

                {run.error && (
                  <p role="alert" className="text-[13px] font-semibold text-red-600">
                    {run.error}
                  </p>
                )}

                {/* Per-item result log */}
                {run.results.length > 0 && (
                  <ul className="max-h-40 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white text-[12px]">
                    {run.results.map((r, idx) => {
                      const badge = OUTCOME_STYLE[r.outcome];
                      const filledText = formatFilled(r.filled);
                      return (
                        <li key={`${r.input}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                          <div className="min-w-0 flex-1">
                            <span className="font-semibold text-slate-900">{r.name}</span>
                            {r.area && <span className="ml-1.5 text-slate-500">· {r.area}</span>}
                            {(filledText || r.reason) && (
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                {[filledText, r.reason].filter(Boolean).join(" · ")}
                              </p>
                            )}
                          </div>
                          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}

            {/* TAB 1: THAILAND STARTER PACK */}
            {tab === "starter" && (
              <div role="tabpanel" id="bulk-panel-starter" aria-labelledby="bulk-tab-starter" className="grid gap-4">
                {/* City selector pills */}
                <div className="grid gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[13px] font-semibold text-slate-700">
                      Choose a city ({overview.areas.length} cities · {totalCatalogImported}/{totalCatalogPlaces} in library)
                    </p>
                    <span className="text-[12px] text-slate-500">{selectedKeys.size} selected</span>
                  </div>
                  <div className="flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
                    <button
                      type="button"
                      onClick={() => setActiveCity("ALL")}
                      className={`shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition ${
                        activeCity === "ALL"
                          ? "border-brand bg-orange-50 text-brand-darker"
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      All {overview.areas.length} cities{" "}
                      <span className="font-normal opacity-80">
                        ({totalCatalogImported}/{totalCatalogPlaces})
                      </span>
                    </button>
                    {overview.catalog.map((city) => {
                      const active = activeCity === city.area;
                      const allDone = city.total > 0 && city.importedCount === city.total;
                      return (
                        <button
                          key={city.area}
                          type="button"
                          onClick={() => setActiveCity(city.area)}
                          className={`shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition ${
                            active
                              ? "border-brand bg-orange-50 text-brand-darker"
                              : allDone
                                ? "border-emerald-200 bg-emerald-50/60 text-emerald-800 hover:border-emerald-300"
                                : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                          }`}
                        >
                          {city.area}{" "}
                          <span className="font-normal opacity-80">
                            ({city.importedCount}/{city.total})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Search + filters + quick-select controls */}
                <div className="grid gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="relative min-w-[200px] flex-1">
                      <Search size={15} className="absolute left-3 top-3.5 text-slate-400" />
                      <input
                        value={starterQuery}
                        onChange={(e) => setStarterQuery(e.target.value)}
                        placeholder="Filter places, neighbourhoods or categories"
                        aria-label="Filter starter catalog places"
                        className={`${inputCls} pl-9`}
                      />
                    </label>
                    <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={popularOnly}
                        onChange={(e) => setPopularOnly(e.target.checked)}
                        className="size-4 accent-brand"
                      />
                      Popular only
                    </label>
                    <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={notImportedOnly}
                        onChange={(e) => setNotImportedOnly(e.target.checked)}
                        className="size-4 accent-brand"
                      />
                      Not imported yet
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={running}
                      onClick={selectPopularRemaining}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1 text-[12px] font-semibold text-slate-700 hover:border-brand hover:text-brand-darker disabled:opacity-50"
                    >
                      <Sparkles size={13} className="text-brand" />
                      Select all top stops (popular)
                    </button>
                    <button
                      type="button"
                      disabled={running || activeCity === "ALL"}
                      onClick={selectRemainingInCity}
                      title={activeCity === "ALL" ? "Pick a city above first" : `Select remaining places in ${activeCity}`}
                      className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[12px] font-semibold text-slate-700 hover:border-brand hover:text-brand-darker disabled:opacity-45"
                    >
                      {activeCity === "ALL" ? "Select remaining in city" : `Select remaining in ${activeCity}`}
                    </button>
                    <button
                      type="button"
                      disabled={running}
                      onClick={selectAllRemaining}
                      className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[12px] font-semibold text-slate-700 hover:border-brand hover:text-brand-darker disabled:opacity-50"
                    >
                      Select all remaining (14 cities)
                    </button>
                    {selectedKeys.size > 0 && (
                      <button
                        type="button"
                        disabled={running}
                        onClick={() => setSelectedKeys(new Set())}
                        className="rounded-full px-2.5 py-1 text-[12px] font-semibold text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 disabled:opacity-50"
                      >
                        Clear selection
                      </button>
                    )}
                  </div>
                </div>

                {/* Checklist */}
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-3.5 py-2 text-[12px] text-slate-500">
                    <span>
                      Showing {visibleCatalogItems.length} place{visibleCatalogItems.length === 1 ? "" : "s"}
                      {activeCity !== "ALL" ? ` in ${activeCity}` : ""}
                    </span>
                    <span className="font-semibold text-slate-700">{selectedKeys.size} selected</span>
                  </div>
                  {visibleCatalogItems.length === 0 ? (
                    <p className="px-4 py-8 text-center text-[13px] text-slate-500">
                      No places match your current filter. Try clearing the search or toggles.
                    </p>
                  ) : (
                    <ul className="max-h-[300px] divide-y divide-slate-100 overflow-y-auto">
                      {visibleCatalogItems.map((item) => {
                        const checked = selectedKeys.has(item.key);
                        const statusBadge = !item.imported
                          ? { label: "New", cls: "bg-slate-100 text-slate-700" }
                          : item.needsBackfill
                            ? { label: "Needs pin", cls: "bg-amber-100 text-amber-800" }
                            : { label: "Already in library", cls: "bg-emerald-50 text-emerald-700" };
                        return (
                          <li key={item.key}>
                            <label
                              className={`flex cursor-pointer items-start gap-3 px-3.5 py-2.5 transition hover:bg-slate-50 ${
                                checked ? "bg-orange-50/40" : ""
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={running}
                                onChange={() => toggleStarterKey(item.key)}
                                className="mt-1 size-4 shrink-0 accent-brand"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[14px] font-semibold text-slate-900">{item.name}</span>
                                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                    {item.area}
                                  </span>
                                  <span className="text-[12px] text-slate-500">
                                    {PLACE_TYPE_LABEL[item.category] ?? item.category} · {item.durationMin}m
                                  </span>
                                  {item.popular && (
                                    <span className="rounded-full bg-orange-100/80 px-2 py-0.5 text-[11px] font-semibold text-brand-darker">
                                      Popular
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 line-clamp-1 text-[12px] text-slate-500">
                                  {item.neighbourhood ? `${item.neighbourhood} · ` : ""}
                                  {item.shortLine}
                                </p>
                              </div>
                              <span
                                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusBadge.cls}`}
                              >
                                {statusBadge.label}
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                {/* Google Maps option + notice */}
                <div className="grid gap-2">
                  <label className="flex cursor-pointer items-start gap-2.5 text-[13px] font-medium text-slate-800">
                    <input
                      type="checkbox"
                      checked={starterEnrich}
                      disabled={running || !mapsConfigured}
                      onChange={(e) => setStarterEnrich(e.target.checked)}
                      className="mt-0.5 size-4 shrink-0 accent-brand"
                    />
                    <span>
                      Auto-fill real Google Maps pin &amp; opening hours
                      <span className="block text-[12px] font-normal text-slate-500">
                        Looks up verified coordinates, address, Google Place ID, and hours while preserving any staff edits.
                      </span>
                    </span>
                  </label>
                  {!mapsConfigured && (
                    <p
                      role="status"
                      className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900"
                    >
                      <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-600" />
                      <span>
                        Google Maps lookup is not connected on this server yet. Selected places can still be imported as unverified drafts and backfilled later.
                      </span>
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: PASTE CUSTOM LIST */}
            {tab === "custom" && (
              <div role="tabpanel" id="bulk-panel-custom" aria-labelledby="bulk-tab-custom" className="grid gap-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-[13px] font-semibold text-slate-800">
                    City / Area
                    <select
                      value={customArea}
                      disabled={running}
                      onChange={(e) => setCustomArea(e.target.value as PlaceArea)}
                      className={selectCls}
                    >
                      {PLACE_AREAS.map((area) => (
                        <option key={area} value={area}>
                          {area}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="flex items-end">
                    <p className="text-[12px] text-slate-500">
                      Every pasted place is saved under <strong>{customArea}</strong> as an unverified draft. Existing matches in {customArea} are deduplicated automatically.
                    </p>
                  </div>
                </div>

                <label className="grid gap-1 text-[13px] font-semibold text-slate-800">
                  Paste place names
                  <textarea
                    value={customText}
                    disabled={running}
                    onChange={(e) => setCustomText(e.target.value)}
                    rows={6}
                    placeholder={"1. Big Buddha Phuket\n2. Wat Chalong\n- Promthep Cape, Karon Viewpoint"}
                    className={`${areaCls} min-h-[140px] font-normal`}
                  />
                  <span className="text-[12px] font-normal text-slate-500">
                    One per line, or comma / semicolon separated. Numbered lists and bullet symbols are cleaned automatically (up to {MAX_CUSTOM_PARSE} places).
                  </span>
                </label>

                {/* Live parsed chips */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[13px] font-semibold text-slate-800">
                      Parsed {parsedCustomNames.length} unique place{parsedCustomNames.length === 1 ? "" : "s"}
                    </p>
                    {customText.trim() && (
                      <button
                        type="button"
                        disabled={running}
                        onClick={() => setCustomText("")}
                        className="text-[12px] font-semibold text-slate-500 hover:text-slate-800 disabled:opacity-50"
                      >
                        Clear text
                      </button>
                    )}
                  </div>
                  {parsedCustomNames.length > 0 ? (
                    <div className="mt-2 flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                      {parsedCustomNames.map((name) => (
                        <span
                          key={name}
                          className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[12px] font-medium text-slate-700"
                        >
                          {name}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-1 text-[12px] text-slate-500">
                      Paste place names above to preview the cleaned list before importing.
                    </p>
                  )}
                </div>

                {/* Google Maps option + notice */}
                <div className="grid gap-2">
                  <label className="flex cursor-pointer items-start gap-2.5 text-[13px] font-medium text-slate-800">
                    <input
                      type="checkbox"
                      checked={customEnrich}
                      disabled={running || !mapsConfigured}
                      onChange={(e) => setCustomEnrich(e.target.checked)}
                      className="mt-0.5 size-4 shrink-0 accent-brand"
                    />
                    <span>
                      Auto-fill Google Maps pin &amp; opening hours
                      <span className="block text-[12px] font-normal text-slate-500">
                        Automatically finds coordinates, address, opening hours, and category for each pasted place.
                      </span>
                    </span>
                  </label>
                  {!mapsConfigured && (
                    <p
                      role="status"
                      className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900"
                    >
                      <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-600" />
                      <span>
                        Google Maps lookup is not connected on this server yet. Pasted places will be created as drafts without coordinates so you can backfill them later.
                      </span>
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: FIX MISSING LOCATIONS & HOURS (BACKFILL) */}
            {tab === "backfill" && missingSummary && (
              <div role="tabpanel" id="bulk-panel-backfill" aria-labelledby="bulk-tab-backfill" className="grid gap-4">
                {/* Summary cards */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Places to fix</p>
                    <p className="mt-1 text-[22px] font-bold leading-none text-slate-900">
                      {missingSummary.needsBackfillCount}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">of {missingSummary.totalActive} active</p>
                  </div>
                  <div
                    className={`rounded-2xl border p-3 ${
                      missingSummary.missingLocationCount > 0
                        ? "border-amber-200 bg-amber-50/70"
                        : "border-slate-200 bg-slate-50/70"
                    }`}
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      Missing map location
                    </p>
                    <p
                      className={`mt-1 text-[22px] font-bold leading-none ${
                        missingSummary.missingLocationCount > 0 ? "text-amber-800" : "text-slate-900"
                      }`}
                    >
                      {missingSummary.missingLocationCount}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">Needed for drive times</p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Missing opening hours
                    </p>
                    <p className="mt-1 text-[22px] font-bold leading-none text-slate-900">
                      {missingSummary.missingHoursCount}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">Open &amp; close times</p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Missing address / area
                    </p>
                    <p className="mt-1 text-[22px] font-bold leading-none text-slate-900">
                      {missingSummary.missingAddressCount}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {missingSummary.missingAreaCount} missing area
                    </p>
                  </div>
                </div>

                {!mapsConfigured && (
                  <p
                    role="alert"
                    className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-[13px] font-medium text-amber-900"
                  >
                    <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" />
                    <span>
                      Google Maps is not configured on this server, so automatic backfill is unavailable right now. Connect the server Google Maps key to fill missing pins and hours in one click.
                    </span>
                  </p>
                )}

                {missingSummary.needsBackfillCount === 0 ? (
                  <div className="flex flex-col items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 px-4 py-10 text-center">
                    <CheckCircle2 size={26} className="text-emerald-600" />
                    <p className="text-[15px] font-semibold text-emerald-900">
                      All active attractions have complete location &amp; hours data
                    </p>
                    <p className="text-[13px] text-emerald-800/80">
                      Nothing needs backfilling right now.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Area filter & selection controls */}
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={backfillArea}
                        onChange={(e) => setBackfillArea(e.target.value)}
                        aria-label="Filter backfill by area"
                        className={selectCls}
                      >
                        <option value="">All areas ({missingSummary.needsBackfillCount})</option>
                        {backfillAreas.map(([areaName, count]) => (
                          <option key={areaName} value={areaName}>
                            {areaName} ({count})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={running}
                        onClick={selectVisibleBackfillAll}
                        className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-slate-700 hover:border-brand hover:text-brand-darker disabled:opacity-50"
                      >
                        Select all ({visibleBackfillItems.length})
                      </button>
                      {missingLocationVisibleCount > 0 && (
                        <button
                          type="button"
                          disabled={running}
                          onClick={selectVisibleBackfillNoLocation}
                          className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-[12px] font-semibold text-amber-800 hover:border-amber-300 disabled:opacity-50"
                        >
                          Missing location only ({missingLocationVisibleCount})
                        </button>
                      )}
                      {selectedBackfillIds.size > 0 && (
                        <button
                          type="button"
                          disabled={running}
                          onClick={() => setSelectedBackfillIds(new Set())}
                          className="rounded-full px-2.5 py-1.5 text-[12px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
                        >
                          Clear
                        </button>
                      )}
                    </div>

                    {/* Selectable rows */}
                    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                      <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-3.5 py-2 text-[12px] text-slate-500">
                        <span>Only empty fields are filled; existing staff edits are never overwritten.</span>
                        <span className="shrink-0 font-semibold text-slate-700">{selectedBackfillIds.size} selected</span>
                      </div>
                      <ul className="max-h-[280px] divide-y divide-slate-100 overflow-y-auto">
                        {visibleBackfillItems.map((item) => {
                          const checked = selectedBackfillIds.has(item.id);
                          return (
                            <li key={item.id}>
                              <label
                                className={`flex cursor-pointer items-start gap-3 px-3.5 py-2.5 transition hover:bg-slate-50 ${
                                  checked ? "bg-orange-50/40" : ""
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={running}
                                  onChange={() => toggleBackfillId(item.id)}
                                  className="mt-1 size-4 shrink-0 accent-brand"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-[14px] font-semibold text-slate-900">{item.name}</span>
                                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                      {item.area || "No area"}
                                    </span>
                                  </div>
                                  <div className="mt-1 flex flex-wrap gap-1">
                                    {item.missing.map((field) => (
                                      <span
                                        key={field}
                                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                          field === "location"
                                            ? "bg-red-50 text-red-700"
                                            : "bg-amber-50 text-amber-800"
                                        }`}
                                      >
                                        {MISSING_LABEL[field]}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        ) : null}
      </div>

      {/* Footer action bar */}
      <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-white px-4 py-3 sm:px-6">
        <button type="button" onClick={onClose} disabled={running} className={`${btnQuiet} shrink-0 px-3.5 text-[13px] sm:px-4 sm:text-[14px]`}>
          Close
        </button>

        {tab === "starter" && (
          <button
            type="button"
            disabled={running || !overview || selectedKeys.size === 0}
            onClick={() => void runStarterImport()}
            className={`${btnPrimary} px-3.5 text-[13px] sm:px-4 sm:text-[15px]`}
          >
            {running && <LoaderCircle size={16} className="animate-spin" />}
            Import {selectedKeys.size} selected place{selectedKeys.size === 1 ? "" : "s"}
          </button>
        )}

        {tab === "custom" && (
          <button
            type="button"
            disabled={running || !overview || parsedCustomNames.length === 0 || !customArea}
            onClick={() => void runCustomImport()}
            className={`${btnPrimary} px-3.5 text-[13px] sm:px-4 sm:text-[15px]`}
          >
            {running && <LoaderCircle size={16} className="animate-spin" />}
            Import {parsedCustomNames.length} pasted place{parsedCustomNames.length === 1 ? "" : "s"}
          </button>
        )}

        {tab === "backfill" && (
          <button
            type="button"
            disabled={running || !overview || !mapsConfigured || selectedBackfillIds.size === 0}
            onClick={() => void runBackfill()}
            className={`${btnPrimary} h-auto min-h-10 px-3 py-2 text-[12.5px] leading-tight sm:px-4 sm:text-[15px]`}
          >
            {running && <LoaderCircle size={16} className="animate-spin" />}
            Backfill {selectedBackfillIds.size} place{selectedBackfillIds.size === 1 ? "" : "s"} from Google Maps
          </button>
        )}
      </div>
    </Modal>
  );
}
