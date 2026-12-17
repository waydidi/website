"use client";

import { useState } from "react";
import {
  isPsychologyTheoryKey,
  normalizePsychologyConfig,
  PSYCHOLOGY_THEORIES,
  type MoodKey,
  type PsychologyConfig,
  type PsychologyTheoryKey,
  type WeightingStatus,
} from "@/components/admin-writing/comment-telemetry";

export type MoodOption = {
  key: MoodKey;
  label: string;
};

export const MOOD_OPTIONS: readonly MoodOption[] = [
  { key: "excited", label: "Excited" },
  { key: "stressed", label: "Stressed" },
  { key: "family", label: "Family" },
  { key: "price", label: "Price-sensitive" },
  { key: "unsure", label: "Unsure" },
];

export function toggleTheoryInConfig(
  config: PsychologyConfig,
  key: PsychologyTheoryKey,
): PsychologyConfig {
  const safe = normalizePsychologyConfig(config);
  const currentlyEnabled = safe.enabledTheories.includes(key);

  if (currentlyEnabled) {
    if (safe.enabledTheories.length <= 1) return safe;
    const nextEnabled = safe.enabledTheories.filter((k) => k !== key);
    const nextPins: Partial<Record<MoodKey, PsychologyTheoryKey | null>> = {};
    for (const mood of MOOD_OPTIONS) {
      const pinned = safe.moodPins[mood.key];
      if (pinned && pinned !== key) nextPins[mood.key] = pinned;
    }
    return {
      ...safe,
      enabledTheories: nextEnabled,
      moodPins: nextPins,
    };
  }

  const nextSet = new Set<PsychologyTheoryKey>([...safe.enabledTheories, key]);
  return {
    ...safe,
    enabledTheories: PSYCHOLOGY_THEORIES.map((t) => t.key).filter((k) => nextSet.has(k)),
  };
}

export function setMoodPinInConfig(
  config: PsychologyConfig,
  mood: MoodKey,
  theory: PsychologyTheoryKey | null,
): PsychologyConfig {
  const safe = normalizePsychologyConfig(config);
  const nextPins: Partial<Record<MoodKey, PsychologyTheoryKey | null>> = { ...safe.moodPins };
  if (theory && safe.enabledTheories.includes(theory)) {
    nextPins[mood] = theory;
  } else {
    delete nextPins[mood];
  }
  return { ...safe, moodPins: nextPins };
}

function configKey(config: PsychologyConfig): string {
  return JSON.stringify(normalizePsychologyConfig(config));
}

const fieldClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13.5px] text-slate-900 outline-none focus:border-brand";

export function PsychologyControls({
  config,
  boxClassName = "rounded-2xl border border-slate-200 bg-white p-5",
  onSaved,
}: {
  config?: Partial<PsychologyConfig> | null;
  boxClassName?: string;
  onSaved?: (result: { psychologyConfig: PsychologyConfig; weightingStatus?: WeightingStatus }) => void;
}) {
  const incomingNormalized = normalizePsychologyConfig(config);
  const incomingKey = configKey(incomingNormalized);

  const [prevIncomingKey, setPrevIncomingKey] = useState(incomingKey);
  const [savedConfig, setSavedConfig] = useState<PsychologyConfig>(incomingNormalized);
  const [draft, setDraft] = useState<PsychologyConfig>(incomingNormalized);
  const [explorationInput, setExplorationInput] = useState(
    String(incomingNormalized.winnerWeighting.explorationRatePct),
  );
  const [minGroupInput, setMinGroupInput] = useState(String(incomingNormalized.winnerWeighting.minPostedPerGroup));
  const [minGlobalInput, setMinGlobalInput] = useState(String(incomingNormalized.winnerWeighting.minPostedGlobal));
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  if (incomingKey !== prevIncomingKey) {
    setPrevIncomingKey(incomingKey);
    setSavedConfig(incomingNormalized);
    setDraft(incomingNormalized);
    setExplorationInput(String(incomingNormalized.winnerWeighting.explorationRatePct));
    setMinGroupInput(String(incomingNormalized.winnerWeighting.minPostedPerGroup));
    setMinGlobalInput(String(incomingNormalized.winnerWeighting.minPostedGlobal));
  }

  const sanitizedDraft = normalizePsychologyConfig({
    ...draft,
    winnerWeighting: {
      enabled: draft.winnerWeighting.enabled,
      explorationRatePct: Number(explorationInput),
      minPostedPerGroup: Number(minGroupInput),
      minPostedGlobal: Number(minGlobalInput),
    },
  });

  const isDirty = configKey(sanitizedDraft) !== configKey(savedConfig);
  const enabledTheoryMetas = PSYCHOLOGY_THEORIES.filter((t) => draft.enabledTheories.includes(t.key));

  function handleToggleTheory(key: PsychologyTheoryKey) {
    setStatusMsg("");
    setErrorMsg("");
    setDraft((prev) => toggleTheoryInConfig(prev, key));
  }

  function handleMoodPinChange(mood: MoodKey, rawValue: string) {
    setStatusMsg("");
    setErrorMsg("");
    const value = isPsychologyTheoryKey(rawValue) ? rawValue : null;
    setDraft((prev) => setMoodPinInConfig(prev, mood, value));
  }

  function handleToggleWeighting() {
    setStatusMsg("");
    setErrorMsg("");
    setDraft((prev) => ({
      ...prev,
      winnerWeighting: {
        ...prev.winnerWeighting,
        enabled: !prev.winnerWeighting.enabled,
      },
    }));
  }

  async function handleSave() {
    setBusy(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const payload = {
        action: "save_psychology",
        psychologyConfig: sanitizedDraft,
      };
      const res = await fetch("/api/admin/post-helper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        psychologyConfig?: Partial<PsychologyConfig>;
        weightingStatus?: WeightingStatus;
      };
      if (!res.ok) {
        setErrorMsg(body.error ?? "Could not save psychology settings.");
        return;
      }
      const nextSaved = normalizePsychologyConfig(body.psychologyConfig ?? sanitizedDraft);
      setSavedConfig(nextSaved);
      setDraft(nextSaved);
      setExplorationInput(String(nextSaved.winnerWeighting.explorationRatePct));
      setMinGroupInput(String(nextSaved.winnerWeighting.minPostedPerGroup));
      setMinGlobalInput(String(nextSaved.winnerWeighting.minPostedGlobal));
      setStatusMsg("Psychology settings saved. Next /post drafts will use them.");
      onSaved?.({ psychologyConfig: nextSaved, weightingStatus: body.weightingStatus });
    } catch {
      setErrorMsg("Network error while saving psychology settings.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className={boxClassName}
      aria-labelledby="psychology-controls-heading"
      data-testid="psychology-controls-section"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="psychology-controls-heading" className="text-[16px] font-bold text-slate-900">
            Psychology Controls
          </h2>
          <p className="mt-1 text-[13px] text-slate-500">
            Choose which behavioral theories /post can rotate, pin preferred theories per traveler mood, and tune Phase
            3 winner weighting.
          </p>
        </div>
        {isDirty && (
          <span
            className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-1 text-[11.5px] font-semibold text-amber-800"
            data-testid="psychology-dirty-badge"
          >
            Unsaved changes
          </span>
        )}
      </div>

      {/* 1. Theory Toggles */}
      <div className="mt-4" data-testid="psychology-theory-toggles">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[14px] font-bold text-slate-900">Active Psychology Theories</h3>
          <p className="text-[12px] tabular-nums text-slate-500">
            {draft.enabledTheories.length} of {PSYCHOLOGY_THEORIES.length} enabled
          </p>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {PSYCHOLOGY_THEORIES.map((theory) => {
            const enabled = draft.enabledTheories.includes(theory.key);
            const isLastEnabled = enabled && draft.enabledTheories.length === 1;
            const inputId = `psych-theory-${theory.key}`;

            return (
              <label
                key={theory.key}
                htmlFor={inputId}
                data-theory-card={theory.key}
                className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 transition ${
                  enabled ? "border-emerald-200 bg-emerald-50/35" : "border-slate-200 bg-slate-50/50 opacity-85"
                } ${isLastEnabled ? "cursor-not-allowed" : "cursor-pointer hover:border-slate-300"}`}
              >
                <div className="min-w-0">
                  <span className="block text-[13.5px] font-semibold text-slate-900">{theory.label}</span>
                  <span className="mt-0.5 block text-[12px] leading-snug text-slate-500">{theory.subtitle}</span>
                  {isLastEnabled && (
                    <span
                      className="mt-1.5 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800"
                      data-testid="last-theory-guard"
                    >
                      Keep at least 1 theory enabled
                    </span>
                  )}
                </div>

                <span className="relative mt-0.5 inline-flex shrink-0 items-center">
                  <input
                    id={inputId}
                    type="checkbox"
                    role="switch"
                    checked={enabled}
                    disabled={isLastEnabled}
                    onChange={() => handleToggleTheory(theory.key)}
                    aria-label={`Toggle ${theory.label}`}
                    className="peer sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand ${
                      enabled ? "bg-emerald-600" : "bg-slate-300"
                    } ${isLastEnabled ? "opacity-60" : ""}`}
                  >
                    <span
                      className={`inline-block size-4 rounded-full bg-white shadow-sm transition-transform ${
                        enabled ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </div>

      {/* 2. Preferred Theory per Mood (optional pins) */}
      <div className="mt-5 border-t border-slate-100 pt-4" data-testid="psychology-mood-pins">
        <div className="mb-2.5">
          <h3 className="text-[14px] font-bold text-slate-900">Preferred Theory per Mood</h3>
          <p className="mt-0.5 text-[12px] text-slate-500">
            Optionally pin a specific enabled theory to a traveler mood, or leave on Auto for smart rotation.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {MOOD_OPTIONS.map((mood) => {
            const selectId = `psych-mood-${mood.key}`;
            const currentPin = draft.moodPins[mood.key] ?? "";
            return (
              <label key={mood.key} htmlFor={selectId} className="grid gap-1 text-[12.5px] font-semibold text-slate-700">
                <span>{mood.label}</span>
                <select
                  id={selectId}
                  data-mood-select={mood.key}
                  value={currentPin}
                  onChange={(e) => handleMoodPinChange(mood.key, e.target.value)}
                  className={fieldClass}
                >
                  <option value="">Auto (smart rotation)</option>
                  {enabledTheoryMetas.map((theory) => (
                    <option key={theory.key} value={theory.key}>
                      {theory.label}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
      </div>

      {/* 3. Phase 3 Winner Weighting Controls */}
      <div className="mt-5 border-t border-slate-100 pt-4" data-testid="psychology-weighting-controls">
        <label
          htmlFor="psych-weighting-enabled"
          className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
        >
          <div>
            <span className="block text-[14px] font-bold text-slate-900">
              Auto-weight top-performing theories
            </span>
            <span className="mt-0.5 block text-[12px] text-slate-500">
              Automatically prioritize higher-converting theories once posting thresholds are met.
            </span>
          </div>
          <span className="relative mt-0.5 inline-flex shrink-0 items-center">
            <input
              id="psych-weighting-enabled"
              type="checkbox"
              role="switch"
              checked={draft.winnerWeighting.enabled}
              onChange={handleToggleWeighting}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand ${
                draft.winnerWeighting.enabled ? "bg-emerald-600" : "bg-slate-300"
              }`}
            >
              <span
                className={`inline-block size-4 rounded-full bg-white shadow-sm transition-transform ${
                  draft.winnerWeighting.enabled ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </span>
          </span>
        </label>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="grid gap-1 text-[12.5px] font-semibold text-slate-700">
            <span>Exploration reserve (%)</span>
            <input
              type="number"
              min={10}
              max={50}
              value={explorationInput}
              onChange={(e) => {
                setStatusMsg("");
                setErrorMsg("");
                setExplorationInput(e.target.value);
              }}
              className={`${fieldClass} tabular-nums`}
            />
            <span className="text-[11.5px] font-normal text-slate-500">10–50% · default 20%</span>
          </label>

          <label className="grid gap-1 text-[12.5px] font-semibold text-slate-700">
            <span>Min posted per group</span>
            <input
              type="number"
              min={5}
              max={500}
              value={minGroupInput}
              onChange={(e) => {
                setStatusMsg("");
                setErrorMsg("");
                setMinGroupInput(e.target.value);
              }}
              className={`${fieldClass} tabular-nums`}
            />
            <span className="text-[11.5px] font-normal text-slate-500">5–500 · default 20</span>
          </label>

          <label className="grid gap-1 text-[12.5px] font-semibold text-slate-700">
            <span>Min posted overall</span>
            <input
              type="number"
              min={10}
              max={2000}
              value={minGlobalInput}
              onChange={(e) => {
                setStatusMsg("");
                setErrorMsg("");
                setMinGlobalInput(e.target.value);
              }}
              className={`${fieldClass} tabular-nums`}
            />
            <span className="text-[11.5px] font-normal text-slate-500">10–2,000 · default 100</span>
          </label>
        </div>
      </div>

      {/* 4. Save Action & Inline Feedback */}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleSave()}
          className="h-10 rounded-full bg-brand px-5 text-[14px] font-semibold text-white transition hover:bg-brand-hover disabled:opacity-60"
        >
          {busy ? "Saving…" : "Save Psychology Settings"}
        </button>
        {statusMsg && (
          <p role="status" className="text-[13.5px] font-semibold text-emerald-700">
            {statusMsg}
          </p>
        )}
        {errorMsg && (
          <p role="alert" className="text-[13.5px] font-semibold text-red-700">
            {errorMsg}
          </p>
        )}
      </div>
    </section>
  );
}
