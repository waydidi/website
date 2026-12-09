// Smart Trip planning engine. Pure functions: no database, no network, so it
// runs the same in the admin editor, on the server and in tests.
//
// Rules: a fixed session is an anchor (the car must arrive by session time
// minus the arrival buffer); other stops fit around anchors, inside opening
// hours, and the trip should end within its booked hours.

import type { BEST_TIMES } from "@/lib/place-taxonomy";

export type BestTime = (typeof BEST_TIMES)[number];
export type Session = { time: string; days?: number[] };
export type Program = {
  id: string; name: string; durationMin: number; bookingRequired?: boolean; arrivalBufferMin?: number;
  feeAdult?: number; feeChild?: number; feeIncluded?: boolean; sessions: Session[];
};
/** A date range that changes the normal schedule: closed, or different session times. */
export type ScheduleException = { from: string; to: string; closed?: boolean; programId?: string; sessions?: string[]; note?: string };
export type AttractionData = {
  id: string; name: string; latitude: number | null; longitude: number | null;
  openTime: string | null; closeTime: string | null; lastEntry: string | null; closedDays: number[];
  durationMin: number; arrivalBufferMin: number; programs: Program[]; exceptions: ScheduleException[]; tags: string[];
  bring?: string[]; dressCode?: string | null;
  bestTime?: BestTime | null; category?: string | null;
};
export type Priority = "fixed" | "must" | "nice";
export type StopKind = "attraction" | "meal" | "custom";
export type TripStop = {
  id: string; kind: StopKind; name: string; attractionId?: string; programId?: string; sessionTime?: string;
  lat?: number | null; lng?: number | null; durationMin: number; priority: Priority; locked?: boolean;
  windowStart?: string; windowEnd?: string; note?: string; skipped?: boolean;
  /** Set when staff chose this package for the trip (Telegram): its price is part of the trip total. */
  feeIncluded?: boolean;
};
export type Point = { lat: number; lng: number };
export type Problem = { level: "error" | "warning"; stopId?: string; message: string };
export type PlannedStop = TripStop & { travelMin: number; arrival: number; start: number; end: number; wait: number; problems: Problem[] };
export type Plan = {
  stops: PlannedStop[]; returnTravel: number; returnAt: number; startAt: number; endLimit: number; overBy: number;
  totalDrive: number; totalActivity: number; totalWait: number; problems: Problem[];
};
export type PlanInput = {
  date: string | null; startMin: number; from: Point | null; end: Point | null; endLimit: number;
  attractions: Record<string, AttractionData>; travel: (a: Point, b: Point) => number;
};

export const toMin = (hhmm: string) => {
  const colon = hhmm.indexOf(":");
  return colon < 0 ? Number(hhmm) * 60 : Number(hhmm.slice(0, colon)) * 60 + (Number(hhmm.slice(colon + 1)) || 0);
};
export const fmt = (min: number) => { const m = ((Math.round(min) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
export const duration = (min: number) => { const h = Math.floor(min / 60), m = Math.round(min % 60); return h ? (m ? `${h} hr ${m} min` : `${h} hr`) : `${m} min`; };
let cachedDate = "";
let cachedDay = 0;
const weekday = (date: string) => {
  if (date !== cachedDate) { cachedDate = date; cachedDay = new Date(`${date}T12:00:00Z`).getUTCDay(); }
  return cachedDay;
};

/** Straight-line distance with a road factor: the fallback when no road times are available. */
export function estimateDriveMinutes(a: Point, b: Point, kmh = 40) {
  const R = 6371, rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  const km = 2 * R * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h)))) * 1.35;
  return km < 0.2 ? 0 : Math.max(5, Math.round((km / kmh) * 60));
}

function exceptionFor(a: AttractionData, date: string | null, programId?: string) {
  if (!date) return null;
  return a.exceptions.find((e) => date >= e.from && date <= e.to && (!e.programId || e.programId === programId)) ?? null;
}

/** Is the attraction closed all day on this date (weekly closing day or a blackout)? */
export function closedOn(a: AttractionData, date: string | null) {
  if (!date) return false;
  if (a.closedDays.includes(weekday(date))) return true;
  const ex = a.exceptions.find((e) => date >= e.from && date <= e.to && !e.programId);
  return Boolean(ex?.closed);
}

/** Session start times for a program on a date, after weekday rules and exceptions. */
export function sessionsOn(a: AttractionData, program: Program, date: string | null): string[] {
  if (closedOn(a, date)) return [];
  const ex = exceptionFor(a, date, program.id);
  if (ex?.closed) return [];
  if (ex?.sessions?.length) return [...ex.sessions].sort();
  const day = date ? weekday(date) : null;
  return program.sessions.filter((s) => !s.days?.length || day === null || s.days.includes(day)).map((s) => s.time).sort();
}

const pointOf = (s: TripStop): Point | null => (s.lat != null && s.lng != null ? { lat: s.lat, lng: s.lng } : null);

/** Times every stop in the given order. Never reorders. */
export function schedule(stops: TripStop[], input: PlanInput): Plan {
  const planned: PlannedStop[] = [];
  const problems: Problem[] = [];
  if (!input.from) problems.push({ level: "warning", message: "Pickup has no map location; the first drive time cannot be calculated." });
  let t = input.startMin, prev = input.from, drive = 0, activity = 0, waited = 0;
  for (const stop of stops) {
    if (stop.skipped) continue;
    const here = pointOf(stop);
    const own: Problem[] = [];
    const travelMin = prev && here ? input.travel(prev, here) : 0;
    if (!here) own.push({ level: "warning", stopId: stop.id, message: `${stop.name}: no map location, so drive time is not counted.` });
    if (travelMin >= 180) own.push({ level: "warning", stopId: stop.id, message: `${stop.name}: ${duration(travelMin)} driving before this stop. Consider a break or another day.` });
    const arrival = t + travelMin;
    const attraction = stop.attractionId ? input.attractions[stop.attractionId] : undefined;
    const program = attraction?.programs.find((p) => p.id === stop.programId);
    if (stop.attractionId && !attraction) own.push({ level: "warning", stopId: stop.id, message: `${stop.name}: attraction details are unavailable; confirm hours and fees manually.` });
    if (stop.programId && attraction && !program) own.push({ level: "error", stopId: stop.id, message: `${stop.name}: the selected package no longer exists. Select a current package.` });
    let start = arrival;
    if (attraction && closedOn(attraction, input.date)) own.push({ level: "error", stopId: stop.id, message: `${stop.name} is closed on this date.` });
    if (stop.sessionTime) {
      const session = toMin(stop.sessionTime);
      const buffer = program?.arrivalBufferMin ?? attraction?.arrivalBufferMin ?? 0;
      const needBy = session - buffer;
      if (arrival > needBy) own.push({ level: "error", stopId: stop.id, message: `Arrives at ${fmt(arrival)}, ${arrival - needBy} min after the ${fmt(needBy)} check-in for the ${stop.sessionTime} session.` });
      if (attraction && program && !sessionsOn(attraction, program, input.date).includes(stop.sessionTime))
        own.push({ level: "error", stopId: stop.id, message: `There is no ${stop.sessionTime} session of ${program.name} on this date.` });
      start = Math.max(session, arrival);
    } else {
      if (attraction?.openTime && start < toMin(attraction.openTime)) start = toMin(attraction.openTime);
      if (stop.windowStart && start < toMin(stop.windowStart)) start = toMin(stop.windowStart);
    }
    const end = start + stop.durationMin;
    if (attraction?.closeTime && start >= toMin(attraction.closeTime)) own.push({ level: "error", stopId: stop.id, message: `${stop.name} closes at ${attraction.closeTime}; arrival is ${fmt(start)}.` });
    else if (attraction?.lastEntry && start > toMin(attraction.lastEntry)) own.push({ level: "error", stopId: stop.id, message: `Last entry to ${stop.name} is ${attraction.lastEntry}; arrival is ${fmt(start)}.` });
    else if (attraction?.closeTime && end > toMin(attraction.closeTime)) own.push({ level: "warning", stopId: stop.id, message: `The visit runs past closing (${attraction.closeTime}) by ${end - toMin(attraction.closeTime)} min.` });
    if (stop.windowEnd && start > toMin(stop.windowEnd)) own.push({ level: "warning", stopId: stop.id, message: `${stop.name} starts at ${fmt(start)}, after the ${stop.windowEnd} window.` });
    planned.push({ ...stop, travelMin, arrival, start, end, wait: start - arrival, problems: own });
    problems.push(...own);
    drive += travelMin; activity += stop.durationMin; waited += start - arrival;
    t = end; prev = here ?? prev;
  }
  const returnTravel = prev && input.end ? input.travel(prev, input.end) : 0;
  const returnAt = t + returnTravel;
  const overBy = Math.max(0, returnAt - input.endLimit);
  if (overBy > 0) problems.push({ level: "error", message: `The trip ends at ${fmt(returnAt)}, ${duration(overBy)} after the booked end time of ${fmt(input.endLimit)}.` });
  if (waited >= 45) problems.push({ level: "warning", message: `${duration(waited)} of waiting in total; consider another stop in the gap.` });
  return { stops: planned, returnTravel, returnAt, startAt: input.startMin, endLimit: input.endLimit, overBy, totalDrive: drive + returnTravel, totalActivity: activity, totalWait: waited, problems };
}

type PreferredBestTime = Exclude<BestTime, "any">;
const BEST_TIME_WINDOW: Record<PreferredBestTime, { rank: number; start: number; end: number }> = {
  morning:   { rank: 0, start: 7 * 60 + 30,  end: 11 * 60 + 30 }, // 07:30–11:30
  midday:    { rank: 1, start: 11 * 60,      end: 14 * 60 + 30 }, // 11:00–14:30
  afternoon: { rank: 2, start: 13 * 60,      end: 17 * 60 },      // 13:00–17:00
  sunset:    { rank: 3, start: 16 * 60,      end: 18 * 60 + 30 }, // 16:00–18:30
  night:     { rank: 4, start: 17 * 60 + 30, end: 22 * 60 },      // 17:30–22:00
};
const WINDOW_PENALTY_PER_MIN = 0.12;
const INVERSION_BASE = 12;
const INVERSION_PER_STEP = 8;
const SCORE_EPS = 1e-6;

/**
 * Effective preferred time of day for an attraction.
 * Explicit staff/AI bestTime (including "any") wins; otherwise conservative category fallbacks
 * apply only for clearly time-sensitive categories.
 */
export function effectiveBestTime(a?: Pick<AttractionData, "bestTime" | "category" | "closeTime"> | null): PreferredBestTime | null {
  if (!a) return null;
  if (a.bestTime === "any") return null;
  if (a.bestTime && a.bestTime in BEST_TIME_WINDOW) return a.bestTime as PreferredBestTime;
  const cat = a.category?.trim().toLowerCase();
  if (cat === "temple") return "morning";
  if (cat === "nightlife" || cat === "rooftop") return "night";
  if (cat === "viewpoint" && (!a.closeTime || toMin(a.closeTime) >= toMin("17:30"))) return "sunset";
  return null;
}

/**
 * Soft time-of-day penalty (in drive-minute equivalents):
 * - Distance from each stop's scheduled visit midpoint to its preferred window.
 * - Monotonic day-progression penalty for visiting a later-bucket stop before an earlier-bucket stop.
 */
export function bestTimePenalty(p: Plan, attractions: Record<string, AttractionData>): number {
  let penalty = 0;
  const ranks: number[] = [];
  for (const stop of p.stops) {
    const bt = stop.attractionId ? effectiveBestTime(attractions[stop.attractionId]) : null;
    if (!bt) continue;
    const win = BEST_TIME_WINDOW[bt];
    const mid = (stop.start + stop.end) / 2;
    const dist = mid < win.start ? win.start - mid : mid > win.end ? mid - win.end : 0;
    penalty += dist * WINDOW_PENALTY_PER_MIN;
    for (const prevRank of ranks) {
      if (prevRank > win.rank) penalty += INVERSION_BASE + INVERSION_PER_STEP * (prevRank - win.rank);
    }
    ranks.push(win.rank);
  }
  return penalty;
}

const errorCount = (p: Plan) => p.problems.filter((x) => x.level === "error").length;
const score = (p: Plan, attractions?: Record<string, AttractionData>) =>
  errorCount(p) * 100_000
  + (p.problems.length - errorCount(p)) * 500
  + p.overBy * 100
  + p.totalDrive
  + p.totalWait * 0.5
  + (attractions ? bestTimePenalty(p, attractions) : 0);

const sortAnchors = (anchored: TripStop[]) =>
  [...anchored].sort((a, b) => (a.sessionTime && b.sessionTime && !a.locked && !b.locked ? toMin(a.sessionTime) - toMin(b.sessionTime) : 0));

/** Greedy nearest-first baseline order for flexible stops (located first, then unlocated). */
function nearestBaseline(flexible: TripStop[], input: PlanInput): TripStop[] {
  const located = flexible.filter((s) => pointOf(s));
  const unlocated = flexible.filter((s) => !pointOf(s));
  const seq: TripStop[] = [];
  let at = input.from;
  const left = [...located];
  while (left.length) {
    let best = 0;
    if (at) for (let i = 1; i < left.length; i++) if (input.travel(at, pointOf(left[i])!) < input.travel(at, pointOf(left[best])!)) best = i;
    const [next] = left.splice(best, 1);
    seq.push(next);
    at = pointOf(next) ?? at;
  }
  return [...seq, ...unlocated];
}

/** Inserts anchored (locked/session) stops into a flexible sequence while preserving anchor relative order. */
function placeAnchors(flex: TripStop[], anchors: TripStop[], input: PlanInput, scoreFn: (p: Plan) => number): { seq: TripStop[]; score: number } {
  if (!anchors.length) {
    const seq = flex.slice();
    return { seq, score: scoreFn(schedule(seq, input)) };
  }
  let seq = flex.slice();
  let minIdx = 0;
  let lastScore = Infinity;
  for (const anchor of anchors) {
    let bestSeq = seq;
    let bestIdx = minIdx;
    let bestScore = Infinity;
    for (let i = minIdx; i <= seq.length; i++) {
      const trial = seq.slice();
      trial.splice(i, 0, anchor);
      const s = scoreFn(schedule(trial, input));
      if (s + SCORE_EPS < bestScore) { bestScore = s; bestIdx = i; bestSeq = trial; }
    }
    seq = bestSeq;
    lastScore = bestScore;
    minIdx = bestIdx + 1;
  }
  return { seq, score: lastScore };
}

/**
 * Finds the best order for flexible stops around fixed anchors:
 * - Exact permutation search for <= 6 flexible stops (or <= 5 with anchors), starting from baseFlex so ties favor nearest-first.
 * - Multi-seed greedy + first-improvement relocate/swap local search for larger stop counts.
 */
function optimizeOrder(baseFlex: TripStop[], anchors: TripStop[], input: PlanInput, scoreFn: (p: Plan) => number): TripStop[] {
  if (baseFlex.length <= 1) return placeAnchors(baseFlex, anchors, input, scoreFn).seq;
  const useExact = anchors.length === 0 ? baseFlex.length <= 6 : baseFlex.length <= 5;
  if (useExact) {
    let best = placeAnchors(baseFlex, anchors, input, scoreFn);
    const used = new Array<boolean>(baseFlex.length).fill(false);
    const cur: TripStop[] = [];
    const search = () => {
      if (cur.length === baseFlex.length) {
        const candidate = placeAnchors(cur, anchors, input, scoreFn);
        if (candidate.score + SCORE_EPS < best.score) best = candidate;
        return;
      }
      for (let i = 0; i < baseFlex.length; i++) {
        if (used[i]) continue;
        used[i] = true;
        cur.push(baseFlex[i]!);
        search();
        cur.pop();
        used[i] = false;
      }
    };
    search();
    return best.seq;
  }

  const timeRank = (s: TripStop) => {
    const bt = s.attractionId ? effectiveBestTime(input.attractions[s.attractionId]) : null;
    return bt ? BEST_TIME_WINDOW[bt].rank : 2;
  };
  const timeSeed = baseFlex.map((s, idx) => ({ s, idx, rank: timeRank(s) }))
    .sort((a, b) => a.rank - b.rank || a.idx - b.idx)
    .map((x) => x.s);
  let bestFlex = baseFlex;
  let best = placeAnchors(baseFlex, anchors, input, scoreFn);
  const seeded = placeAnchors(timeSeed, anchors, input, scoreFn);
  if (seeded.score + SCORE_EPS < best.score) { bestFlex = timeSeed; best = seeded; }

  for (let pass = 0; pass < 20; pass++) {
    let improved = false;
    for (let i = 0; i < bestFlex.length && !improved; i++) {
      for (let j = 0; j < bestFlex.length; j++) {
        if (i === j) continue;
        const relocated = bestFlex.slice();
        const [item] = relocated.splice(i, 1);
        relocated.splice(j, 0, item!);
        const r = placeAnchors(relocated, anchors, input, scoreFn);
        if (r.score + SCORE_EPS < best.score) { bestFlex = relocated; best = r; improved = true; break; }
      }
    }
    if (improved) continue;
    for (let i = 0; i < bestFlex.length && !improved; i++) {
      for (let j = i + 1; j < bestFlex.length; j++) {
        const swapped = bestFlex.slice();
        [swapped[i], swapped[j]] = [swapped[j]!, swapped[i]!];
        const r = placeAnchors(swapped, anchors, input, scoreFn);
        if (r.score + SCORE_EPS < best.score) { bestFlex = swapped; best = r; improved = true; break; }
      }
    }
    if (!improved) break;
  }
  return best.seq;
}

/**
 * Reorders the stops: fixed sessions and locked stops keep their order, the
 * others optimize hard opening hours first, then time-of-day fit and driving distance.
 * "Nice to have" stops that no longer fit are marked skipped rather than breaking the trip.
 */
export function autoArrange(stops: TripStop[], input: PlanInput): TripStop[] {
  const anchored = stops.filter((s) => s.locked || s.sessionTime);
  const fixedSorted = sortAnchors(anchored).map((s) => ({ ...s, skipped: false }));
  const mustFlex = nearestBaseline(stops.filter((s) => !s.locked && !s.sessionTime && s.priority !== "nice").map((s) => ({ ...s, skipped: false })), input);
  const niceFlex = stops.filter((s) => !s.locked && !s.sessionTime && s.priority === "nice").map((s) => ({ ...s, skipped: false }));
  const scoreFn = (p: Plan) => score(p, input.attractions);
  let seq = optimizeOrder(mustFlex, fixedSorted, input, scoreFn);
  for (const stop of niceFlex) {
    const candidate = { ...stop, skipped: false };
    let best: TripStop[] | null = null, bestScore = Infinity;
    for (let i = 0; i <= seq.length; i++) {
      const trial = [...seq.slice(0, i), candidate, ...seq.slice(i)];
      const s = scoreFn(schedule(trial, input));
      if (s + SCORE_EPS < bestScore) { bestScore = s; best = trial; }
    }
    const before = schedule(seq, input);
    const after = best ? schedule(best, input) : before;
    const breaks = errorCount(after) > errorCount(before) || after.overBy > before.overBy;
    if (breaks) seq = [...seq, { ...stop, skipped: true }];
    else seq = best ?? [...seq, candidate];
  }
  return seq;
}

/** A stop moved out of baseline/time-of-day order because of its opening hours. */
export type HoursMove = { stopId: string; name: string; reason: "closed_by_then" | "not_open_yet" };
const HOURS_ERROR = /closes at|Last entry/;
const HOURS_WARNING = /runs past closing/;
const WAIT_TO_MOVE_MIN = 30;

/**
 * Orders a trip's stops from pickup to drop-off:
 * - When no flexible stop has an effective bestTime, preserves greedy nearest-first + opening-hours repair.
 * - When stops have bestTime preferences, balances time-of-day fit & day progression against drive distance while
 *   strictly honoring Priority 1 hard constraints (opening hours, closedOn, fixed sessions/locked anchors, booked hours).
 *   Only actual opening-hours conflicts that force a stop to move are reported in `moved`.
 */
export function nearestFirst(stops: TripStop[], input: PlanInput): { stops: TripStop[]; moved: HoursMove[] } {
  const anchored = stops.filter((s) => s.locked || s.sessionTime);
  const flexible = stops.filter((s) => !s.locked && !s.sessionTime);
  const baseFlex = nearestBaseline(flexible, input);
  const hasBestTime = flexible.some((s) => Boolean(s.attractionId && effectiveBestTime(input.attractions[s.attractionId])));

  if (!hasBestTime) {
    let seq = [...baseFlex];
    const bestPlace = (list: TripStop[], stop: TripStop) => {
      let pick = list, pickScore = Infinity;
      const rest = list.filter((s) => s.id !== stop.id);
      for (let i = 0; i <= rest.length; i++) {
        const trial = [...rest.slice(0, i), stop, ...rest.slice(i)];
        const s = score(schedule(trial, input));
        if (s < pickScore) { pickScore = s; pick = trial; }
      }
      return { list: pick, score: pickScore };
    };
    for (const stop of anchored) seq = bestPlace([...seq, stop], stop).list;
    const moved: HoursMove[] = [], looked = new Set<string>();
    for (let pass = 0; pass < stops.length; pass++) {
      const plan = schedule(seq, input);
      const bad = plan.stops.find((p) => !p.locked && !p.sessionTime && !looked.has(p.id)
        && (p.problems.some((x) => x.level === "error" && HOURS_ERROR.test(x.message)) || p.wait >= WAIT_TO_MOVE_MIN));
      if (!bad) break;
      looked.add(bad.id); // each stop is looked at once, so the passes always end
      const reason = bad.problems.some((x) => HOURS_ERROR.test(x.message)) ? "closed_by_then" as const : "not_open_yet" as const;
      const tried = bestPlace(seq, seq.find((s) => s.id === bad.id)!);
      const changed = tried.list.map((s) => s.id).join() !== seq.map((s) => s.id).join();
      if (changed && tried.score < score(plan)) { seq = tried.list; moved.push({ stopId: bad.id, name: bad.name, reason }); }
    }
    return { stops: seq, moved };
  }

  const fixedSorted = sortAnchors(anchored);
  const relaxedAttractions: Record<string, AttractionData> = Object.fromEntries(
    Object.entries(input.attractions).map(([id, a]) => [
      id,
      { ...a, bestTime: effectiveBestTime(a) ?? "any", openTime: null, closeTime: null, lastEntry: null },
    ]),
  );
  const relaxedInput: PlanInput = { ...input, attractions: relaxedAttractions };
  const preHoursSeq = optimizeOrder(baseFlex, fixedSorted, relaxedInput, (p) => score(p, relaxedInput.attractions));
  const preHoursPlan = schedule(preHoursSeq, input);
  const relaxedPlan = schedule(preHoursSeq, relaxedInput);
  const hoursAffected = preHoursPlan.stops.some((s, i) => s.start !== relaxedPlan.stops[i]?.start)
    || preHoursPlan.problems.some((x) => HOURS_ERROR.test(x.message) || HOURS_WARNING.test(x.message));
  if (!hoursAffected) return { stops: preHoursSeq, moved: [] };

  const finalSeq = optimizeOrder(baseFlex, fixedSorted, input, (p) => score(p, input.attractions));
  const finalPlan = schedule(finalSeq, input);

  if (score(finalPlan, input.attractions) + SCORE_EPS >= score(preHoursPlan, input.attractions)) {
    return { stops: preHoursSeq, moved: [] };
  }

  const preIndex = new Map(preHoursSeq.map((s, i) => [s.id, i]));
  const finalIndex = new Map(finalSeq.map((s, i) => [s.id, i]));
  const finalById = new Map(finalPlan.stops.map((s) => [s.id, s]));
  const moved: HoursMove[] = [];
  for (const p of preHoursPlan.stops) {
    if (p.locked || p.sessionTime) continue;
    const closedErr = p.problems.some((x) => x.level === "error" && HOURS_ERROR.test(x.message));
    const longWait = p.wait >= WAIT_TO_MOVE_MIN;
    if (!closedErr && !longWait) continue;
    if (preIndex.get(p.id) === finalIndex.get(p.id)) continue;
    const after = finalById.get(p.id);
    const afterClosedErr = after?.problems.some((x) => x.level === "error" && HOURS_ERROR.test(x.message)) ?? false;
    const improved = (closedErr && !afterClosedErr) || (longWait && (after?.wait ?? p.wait) < p.wait);
    if (improved) moved.push({ stopId: p.id, name: p.name, reason: closedErr ? "closed_by_then" : "not_open_yet" });
  }
  return { stops: finalSeq, moved };
}

export type Alternative = { label: string; returnAt: number; fits: boolean; stops: TripStop[]; extendHours?: number };

/** Ways to bring an over-long trip back inside its hours. The admin picks one. */
export function alternatives(stops: TripStop[], input: PlanInput): Alternative[] {
  const base = schedule(stops, input);
  if (base.overBy <= 0) return [];
  const out: Alternative[] = [];
  for (const stop of stops) {
    if (stop.skipped || stop.priority === "fixed" || stop.sessionTime) continue;
    const without = stops.map((s) => (s.id === stop.id ? { ...s, skipped: true } : s));
    const p = schedule(without, input);
    out.push({ label: `Remove ${stop.name}`, returnAt: p.returnAt, fits: p.overBy === 0 && errorCount(p) <= errorCount(base) - 1, stops: without });
    if (stop.durationMin >= 60) {
      const shorter = stops.map((s) => (s.id === stop.id ? { ...s, durationMin: s.durationMin - 30 } : s));
      const q = schedule(shorter, input);
      out.push({ label: `Shorten ${stop.name} (${stop.durationMin} → ${stop.durationMin - 30} min)`, returnAt: q.returnAt, fits: q.overBy === 0 && errorCount(q) === 0, stops: shorter });
    }
  }
  out.sort((a, b) => Number(b.fits) - Number(a.fits) || a.returnAt - b.returnAt);
  const extendHours = Math.ceil(base.overBy / 60);
  return [...out.slice(0, 3), { label: `Extend the trip by ${extendHours} hour${extendHours > 1 ? "s" : ""}`, returnAt: base.returnAt, fits: errorCount(schedule(stops, { ...input, endLimit: input.endLimit + extendHours * 60 })) === 0, stops, extendHours }];
}

/** Entrance fees: included ones go in the price, the rest are paid on the day. */
export function tripFees(stops: TripStop[], attractions: Record<string, AttractionData>, adults: number, children: number) {
  let included = 0, onSite = 0;
  for (const s of stops) {
    if (s.skipped || !s.attractionId || !s.programId) continue;
    const p = attractions[s.attractionId]?.programs.find((x) => x.id === s.programId);
    if (!p) continue;
    const fee = (p.feeAdult ?? 0) * adults + (p.feeChild ?? 0) * children;
    if (s.feeIncluded ?? p.feeIncluded) included += fee; else onSite += fee;
  }
  return { included, onSite };
}

const PACKING: Record<string, string> = {
  temple: "Clothes that cover shoulders and knees (temple dress code)",
  palace: "Clothes that cover shoulders and knees, and closed shoes",
  beach: "Swimwear, a towel and reef-safe sunscreen",
  island: "Swimwear, a towel and a waterproof bag for phones",
  boat: "Motion-sickness tablets and a waterproof bag",
  waterfall: "Shoes that can get wet",
  hiking: "Comfortable walking shoes",
  nature: "Insect repellent and comfortable shoes",
  outdoor: "A sun hat, sunscreen and water",
  animal: "Clothes you don't mind getting dirty",
  market: "Small cash notes for the market",
  night: "A light jacket and insect repellent",
  cold: "A warm layer for the cool air",
  photo: "A charged phone or camera",
};

/** "What to bring", built from the stops' tags, their own lists and unpaid fees. */
export function packingList(stops: TripStop[], attractions: Record<string, AttractionData>, cashOnSite: number) {
  const items = new Set<string>();
  for (const s of stops) {
    if (s.skipped || !s.attractionId) continue;
    const a = attractions[s.attractionId];
    if (!a) continue;
    for (const tag of a.tags) if (PACKING[tag]) items.add(PACKING[tag]);
    if (a.dressCode && !a.tags.some((t) => t === "temple" || t === "palace")) items.add(a.dressCode);
    for (const b of a.bring ?? []) if (b.trim()) items.add(b.trim());
  }
  if (cashOnSite > 0) items.add(`Cash for entrance fees (about THB ${cashOnSite.toLocaleString("en-US")})`);
  items.add("Your phone, charged, to follow the trip live");
  return [...items];
}

export const PACKING_TAGS = Object.keys(PACKING);
