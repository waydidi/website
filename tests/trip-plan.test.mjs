import assert from "node:assert/strict";
import test from "node:test";

const plan = await import("../lib/trip-plan.ts");
const { schedule, autoArrange, nearestFirst, effectiveBestTime, alternatives, sessionsOn, packingList, tripFees, toMin } = plan;

// A fixed travel time between any two different points keeps the arithmetic obvious.
const travel = (a, b) => (a.lat === b.lat && a.lng === b.lng ? 0 : 30);
const at = (lat) => ({ lat, lng: 100 });
const sanctuary = {
  id: "pes", name: "Elephant Sanctuary", latitude: 1, longitude: 100, openTime: "09:00", closeTime: "17:00", lastEntry: "16:00",
  closedDays: [], durationMin: 90, arrivalBufferMin: 15, tags: ["animal", "nature"], bring: ["Camera"], dressCode: null,
  programs: [{ id: "canopy", name: "Canopy Walkway", durationMin: 90, arrivalBufferMin: 15, feeAdult: 1000, feeChild: 500, feeIncluded: true,
    sessions: [{ time: "09:30" }, { time: "11:00", days: [1, 2, 3, 4, 5] }, { time: "13:30" }] }],
  exceptions: [{ from: "2027-04-13", to: "2027-04-14", closed: true }, { from: "2026-12-20", to: "2027-01-05", programId: "canopy", sessions: ["09:00", "10:30"] }],
};
const temple = { id: "wat", name: "Wat Chalong", latitude: 2, longitude: 100, openTime: "08:00", closeTime: "17:00", lastEntry: null, closedDays: [], durationMin: 45, arrivalBufferMin: 0, tags: ["temple"], programs: [], exceptions: [], dressCode: "Covered shoulders" };
const attractions = { pes: sanctuary, wat: temple };
const base = { date: "2026-10-07", startMin: toMin("08:00"), from: at(0), end: at(0), endLimit: toMin("18:00"), attractions, travel };
const canopy = { id: "s1", kind: "attraction", name: "Elephant Sanctuary", attractionId: "pes", programId: "canopy", sessionTime: "09:30", lat: 1, lng: 100, durationMin: 90, priority: "fixed" };
const wat = { id: "s2", kind: "attraction", name: "Wat Chalong", attractionId: "wat", lat: 2, lng: 100, durationMin: 45, priority: "must" };

test("a fixed session waits for its start and leaves after the program", () => {
  const p = schedule([canopy], base);
  const s = p.stops[0];
  assert.equal(s.arrival, toMin("08:30"));
  assert.equal(s.start, toMin("09:30"));
  assert.equal(s.end, toMin("11:00"));
  assert.equal(p.returnAt, toMin("11:30"));
  assert.equal(p.problems.filter((x) => x.level === "error").length, 0);
});

test("arriving after the check-in time is an error, not a silent shift", () => {
  const p = schedule([canopy], { ...base, startMin: toMin("09:00") });
  assert.match(p.stops[0].problems[0].message, /after the 09:15 check-in/);
});

test("weekday sessions, holiday closures and temporary schedules", () => {
  assert.deepEqual(sessionsOn(sanctuary, sanctuary.programs[0], "2026-10-07"), ["09:30", "11:00", "13:30"]); // Wednesday
  assert.deepEqual(sessionsOn(sanctuary, sanctuary.programs[0], "2026-10-10"), ["09:30", "13:30"]); // Saturday
  assert.deepEqual(sessionsOn(sanctuary, sanctuary.programs[0], "2027-04-13"), []);
  assert.deepEqual(sessionsOn(sanctuary, sanctuary.programs[0], "2026-12-25"), ["09:00", "10:30"]);
  const p = schedule([{ ...canopy, sessionTime: "11:00" }], { ...base, date: "2026-10-10" });
  assert.ok(p.problems.some((x) => /no 11:00 session/.test(x.message)));
});

test("auto-arrange keeps the anchor and fits the flexible stop around it", () => {
  const order = autoArrange([wat, canopy], base);
  assert.deepEqual(order.map((s) => s.id), ["s1", "s2"]);
  const p = schedule(order, base);
  assert.equal(p.problems.filter((x) => x.level === "error").length, 0);
});

test("nice-to-have stops that would break the trip are skipped, not forced in", () => {
  const long = { ...wat, id: "s3", name: "Long tour", priority: "nice", durationMin: 600, attractionId: undefined, lat: 3 };
  const order = autoArrange([canopy, long], base);
  assert.equal(order.find((s) => s.id === "s3").skipped, true);
});

test("an over-long trip offers removals, shortening and an extension", () => {
  const p = schedule([canopy, { ...wat, durationMin: 420 }], base);
  assert.ok(p.overBy > 0);
  const alts = alternatives([canopy, { ...wat, durationMin: 420 }], base);
  assert.ok(alts.some((a) => a.label.startsWith("Remove Wat Chalong") && a.fits));
  assert.ok(alts.at(-1).extendHours >= 1);
  assert.ok(!alts.some((a) => a.label.includes("Elephant")), "fixed sessions are never suggested for removal");
});

test("fees and the packing list come from the stops", () => {
  assert.deepEqual(tripFees([canopy], attractions, 2, 1), { included: 2500, onSite: 0 });
  // A package not ticked "included" is paid on the day, unless staff chose it for this trip.
  const onDay = { ...attractions, [canopy.attractionId]: { ...attractions[canopy.attractionId], programs: attractions[canopy.attractionId].programs.map((x) => ({ ...x, feeIncluded: false })) } };
  assert.deepEqual(tripFees([canopy], onDay, 2, 1), { included: 0, onSite: 2500 });
  assert.deepEqual(tripFees([{ ...canopy, feeIncluded: true }], onDay, 2, 1), { included: 2500, onSite: 0 });
  const items = packingList([canopy, wat], attractions, 300);
  assert.ok(items.some((i) => /shoulders and knees/.test(i)));
  assert.ok(items.includes("Camera"));
  assert.ok(items.some((i) => /Cash for entrance fees \(about THB 300\)/.test(i)));
});

test("a time extension does not claim to fix a closed attraction", () => {
  const alts = alternatives([canopy], { ...base, date: "2027-04-13", endLimit: toMin("09:00") });
  assert.equal(alts.at(-1).fits, false);
});
test("a removed package is reported rather than silently dropping its fee", () => {
  const p = schedule([{ ...canopy, programId: "deleted-package" }], base);
  assert.ok(p.problems.some((p) => /package no longer exists/.test(p.message)));
});
test("meals without locations and missing pickup coordinates warn about incomplete travel estimates", () => {
  const p = schedule([{ id: "lunch", kind: "meal", name: "Lunch", durationMin: 60, priority: "must" }], { ...base, from: null });
  assert.ok(p.problems.some((p) => /Pickup has no map location/.test(p.message)));
  assert.ok(p.problems.some((p) => /Lunch: no map location/.test(p.message)));
});

test("Phuket smart time-of-day ordering puts Wat Chalong first, Big Buddha middle, and Phuket Old Town last even when Old Town is closer to pickup", () => {
  // Pickup at Patong (0); Old Town is closest (10 min), Wat Chalong (25 min), Big Buddha (28 min).
  const dist = {
    "0->ot": 10, "ot->0": 10,
    "0->wc": 25, "wc->0": 25,
    "0->bb": 28, "bb->0": 28,
    "ot->wc": 18, "wc->ot": 18,
    "ot->bb": 22, "bb->ot": 22,
    "wc->bb": 12, "bb->wc": 12,
  };
  const key = (p) => (p.lat === 0 ? "0" : p.lat === 1 ? "ot" : p.lat === 2 ? "wc" : "bb");
  const phuketTravel = (a, b) => (key(a) === key(b) ? 0 : dist[`${key(a)}->${key(b)}`] ?? 20);
  const mk = (id, name, lat, bestTime, category = "sight") => ({
    id, name, latitude: lat, longitude: 98.3, openTime: "08:00", closeTime: "22:00", lastEntry: null,
    closedDays: [], durationMin: 60, arrivalBufferMin: 0, programs: [], exceptions: [], tags: [], bestTime, category,
  });
  for (const bbTime of ["afternoon", "sunset"]) {
    const attrs = {
      ot: mk("ot", "Phuket Old Town", 1, "night"),
      wc: mk("wc", "Wat Chalong", 2, "morning", "temple"),
      bb: mk("bb", "Big Buddha", 3, bbTime, "viewpoint"),
    };
    const inp = { date: "2026-12-20", startMin: toMin("09:00"), from: { lat: 0, lng: 98.3 }, end: { lat: 0, lng: 98.3 }, endLimit: toMin("17:00"), attractions: attrs, travel: phuketTravel };
    const stops = [
      { id: "ot", kind: "attraction", name: "Phuket Old Town", attractionId: "ot", lat: 1, lng: 98.3, durationMin: 60, priority: "must" },
      { id: "bb", kind: "attraction", name: "Big Buddha", attractionId: "bb", lat: 3, lng: 98.3, durationMin: 60, priority: "must" },
      { id: "wc", kind: "attraction", name: "Wat Chalong", attractionId: "wc", lat: 2, lng: 98.3, durationMin: 60, priority: "must" },
    ];
    const nf = nearestFirst(stops, inp);
    assert.deepEqual(nf.stops.map((s) => s.id), ["wc", "bb", "ot"], `nearestFirst with Big Buddha=${bbTime}`);
    assert.deepEqual(nf.moved, [], "clean time-of-day ordering emits no opening-hours moves");
    const aa = autoArrange(stops, inp);
    assert.deepEqual(aa.map((s) => s.id), ["wc", "bb", "ot"], `autoArrange with Big Buddha=${bbTime}`);
  }
});

test("hard opening hours and fixed sessions/locked anchors always override soft bestTime", () => {
  const mk = (id, name, lat, extra) => ({
    id, name, latitude: lat, longitude: 100, openTime: "08:00", closeTime: "21:00", lastEntry: null,
    closedDays: [], durationMin: 60, arrivalBufferMin: 0, programs: [], exceptions: [], tags: [], ...extra,
  });
  const attrs = {
    earlySunset: mk("earlySunset", "Early Hilltop", 1, { bestTime: "sunset", closeTime: "10:15" }),
    morningWat: mk("morningWat", "Morning Temple", 2, { bestTime: "morning", openTime: "08:00", closeTime: "18:00" }),
  };
  const inp = { date: "2026-12-20", startMin: toMin("09:00"), from: at(0), end: at(0), endLimit: toMin("17:00"), attractions: attrs, travel: (a, b) => (a.lat === b.lat ? 0 : 15) };
  const stops = [
    { id: "mw", kind: "attraction", name: "Morning Temple", attractionId: "morningWat", lat: 2, lng: 100, durationMin: 60, priority: "must" },
    { id: "es", kind: "attraction", name: "Early Hilltop", attractionId: "earlySunset", lat: 1, lng: 100, durationMin: 60, priority: "must" },
  ];
  const nf = nearestFirst(stops, inp);
  assert.deepEqual(nf.stops.map((s) => s.id), ["es", "mw"], "hard closeTime 10:15 beats soft sunset preference");
  assert.deepEqual(nf.moved, [{ stopId: "es", name: "Early Hilltop", reason: "closed_by_then" }]);
  assert.equal(schedule(nf.stops, inp).problems.filter((p) => p.level === "error").length, 0);

  // Fixed session at 09:30 and locked stop stay anchored even if soft bestTime prefers later.
  const lockedAttrs = {
    nightShow: mk("nightShow", "Fixed Show", 1, { bestTime: "night" }),
    morningWat: mk("morningWat", "Morning Temple", 2, { bestTime: "morning" }),
    eveningTown: mk("eveningTown", "Old Town", 3, { bestTime: "night" }),
  };
  const lockedInp = { date: "2026-12-20", startMin: toMin("08:30"), from: at(0), end: at(0), endLimit: toMin("17:00"), attractions: lockedAttrs, travel: (a, b) => (a.lat === b.lat ? 0 : 20) };
  const lockedStops = [
    { id: "et", kind: "attraction", name: "Old Town", attractionId: "eveningTown", lat: 3, lng: 100, durationMin: 60, priority: "must" },
    { id: "ns", kind: "attraction", name: "Fixed Show", attractionId: "nightShow", lat: 1, lng: 100, durationMin: 60, priority: "fixed", sessionTime: "09:30" },
    { id: "mw", kind: "attraction", name: "Morning Temple", attractionId: "morningWat", lat: 2, lng: 100, durationMin: 60, priority: "must" },
  ];
  const arranged = autoArrange(lockedStops, lockedInp);
  assert.deepEqual(arranged.map((s) => s.id), ["ns", "mw", "et"]);
  const nfAnchored = nearestFirst(lockedStops, lockedInp);
  assert.deepEqual(nfAnchored.stops.map((s) => s.id), ["ns", "mw", "et"]);
});

test("stops with unset or explicit 'any' bestTime preserve distance-first behavior and category fallback is conservative", () => {
  assert.equal(effectiveBestTime({ bestTime: "any", category: "temple", closeTime: "18:00" }), null, "explicit 'any' overrides temple fallback");
  assert.equal(effectiveBestTime({ bestTime: null, category: "temple", closeTime: "18:00" }), "morning");
  assert.equal(effectiveBestTime({ bestTime: null, category: "nightlife", closeTime: null }), "night");
  assert.equal(effectiveBestTime({ bestTime: null, category: "rooftop", closeTime: null }), "night");
  assert.equal(effectiveBestTime({ bestTime: null, category: "viewpoint", closeTime: "19:00" }), "sunset");
  assert.equal(effectiveBestTime({ bestTime: null, category: "viewpoint", closeTime: "16:00" }), null, "early-closing viewpoint is not forced to sunset");
  assert.equal(effectiveBestTime({ bestTime: null, category: "sight", closeTime: null }), null);
  assert.equal(effectiveBestTime({ bestTime: null, category: "cafe", closeTime: null }), null);
  assert.equal(effectiveBestTime({ bestTime: null, category: "restaurant", closeTime: null }), null);

  const mk = (id, lat, bestTime, category = "sight") => ({
    id, name: id, latitude: lat, longitude: 100, openTime: "08:00", closeTime: "22:00", lastEntry: null,
    closedDays: [], durationMin: 45, arrivalBufferMin: 0, programs: [], exceptions: [], tags: [], bestTime, category,
  });
  const attrs = { a: mk("a", 1, "any", "temple"), b: mk("b", 2, null, "sight"), c: mk("c", 3, "any", "nightlife") };
  const lineTravel = (x, y) => Math.abs(x.lat - y.lat) * 20;
  const inp = { date: "2026-12-20", startMin: toMin("09:00"), from: at(0), end: at(0), endLimit: toMin("18:00"), attractions: attrs, travel: lineTravel };
  const stops = [
    { id: "c", kind: "attraction", name: "c", attractionId: "c", lat: 3, lng: 100, durationMin: 45, priority: "must" },
    { id: "b", kind: "attraction", name: "b", attractionId: "b", lat: 2, lng: 100, durationMin: 45, priority: "must" },
    { id: "a", kind: "attraction", name: "a", attractionId: "a", lat: 1, lng: 100, durationMin: 45, priority: "must" },
  ];
  assert.deepEqual(nearestFirst(stops, inp).stops.map((s) => s.id), ["a", "b", "c"]);
});

test("extreme detour guardrail refuses multi-hour zigzag driving for a soft bestTime", () => {
  // Highway: pickup at 0 -> nightStop at 10 -> morningStop at 90 -> dropoff at 100.
  // Direct order: 10 + 100 + 10 = 120 min. Backtracking for bestTime: 110 + 100 + 110 = 320 min (+200 min!).
  const coords = { 0: 0, 1: 10, 2: 90, 3: 100 };
  const hwyTravel = (a, b) => Math.round(Math.abs(coords[a.lat] - coords[b.lat]) * 1.25);
  const mk = (id, lat, bestTime) => ({
    id, name: id, latitude: lat, longitude: 100, openTime: "08:00", closeTime: "22:00", lastEntry: null,
    closedDays: [], durationMin: 60, arrivalBufferMin: 0, programs: [], exceptions: [], tags: [], bestTime,
  });
  const attrs = { nightNear: mk("nightNear", 1, "night"), morningFar: mk("morningFar", 2, "morning") };
  const inp = { date: "2026-12-20", startMin: toMin("09:00"), from: at(0), end: at(3), endLimit: toMin("20:00"), attractions: attrs, travel: hwyTravel };
  const stops = [
    { id: "n", kind: "attraction", name: "Night Stop", attractionId: "nightNear", lat: 1, lng: 100, durationMin: 60, priority: "must" },
    { id: "m", kind: "attraction", name: "Morning Stop", attractionId: "morningFar", lat: 2, lng: 100, durationMin: 60, priority: "must" },
  ];
  assert.deepEqual(nearestFirst(stops, inp).stops.map((s) => s.id), ["n", "m"], "nearestFirst refuses +250 min zigzag detour");
  assert.deepEqual(autoArrange(stops, inp).map((s) => s.id), ["n", "m"], "autoArrange refuses +250 min zigzag detour");
});

test("larger stop counts (> 7 flexible stops) fall back cleanly to local search and still fix morning-to-night progression", () => {
  const mk = (id, lat, bestTime) => ({
    id, name: id, latitude: lat, longitude: 100, openTime: "07:00", closeTime: "23:00", lastEntry: null,
    closedDays: [], durationMin: 30, arrivalBufferMin: 0, programs: [], exceptions: [], tags: [], bestTime,
  });
  const defs = [
    ["s1", 1, "night"], ["s2", 2, "sunset"], ["s3", 3, "afternoon"], ["s4", 4, "any"],
    ["s5", 5, "midday"], ["s6", 6, "any"], ["s7", 7, "morning"], ["s8", 8, "morning"],
  ];
  const attrs = Object.fromEntries(defs.map(([id, lat, bt]) => [id, mk(id, lat, bt)]));
  const flatTravel = (a, b) => (a.lat === b.lat ? 0 : 10);
  const inp = { date: "2026-12-20", startMin: toMin("08:00"), from: at(0), end: at(0), endLimit: toMin("21:00"), attractions: attrs, travel: flatTravel };
  const stops = defs.map(([id, lat]) => ({ id, kind: "attraction", name: id, attractionId: id, lat, lng: 100, durationMin: 30, priority: "must" }));
  const order = nearestFirst(stops, inp).stops.map((s) => s.id);
  assert.ok(order.indexOf("s7") < order.indexOf("s1") && order.indexOf("s8") < order.indexOf("s1"), `morning stops come before night stop (${order.join(", ")})`);
  assert.equal(order.at(-1), "s1", `night stop closes the day (${order.join(", ")})`);
});
