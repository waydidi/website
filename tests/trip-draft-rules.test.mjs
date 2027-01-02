import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

// /trip check-first summary: nearest-first ordering with opening-hours moves (lib/trip-plan.ts), what is missing or
// unsure (lib/telegram/trip-draft-rules.ts), and the AI reader's drop-off and "given" fields (lib/trip-chat-rules.ts).
const root = fileURLToPath(new URL('..', import.meta.url));
const vite = await createServer({ root, configFile: false, appType: 'custom', logLevel: 'silent', resolve: { alias: { '@': root } }, server: { middlewareMode: true } });
after(() => vite.close());
const plan = await vite.ssrLoadModule('/lib/trip-plan.ts');
const rules = await vite.ssrLoadModule('/lib/telegram/trip-draft-rules.ts');
const builderRules = await vite.ssrLoadModule('/lib/telegram/trip-builder-rules.ts');
const chat = await vite.ssrLoadModule('/lib/trip-chat-rules.ts');

// Points on a line: 1 unit of latitude = 20 minutes' drive, so the times are easy to work out.
const travel = (a, b) => Math.round(Math.abs(a.lat - b.lat) * 20);
const place = (id, lat, open = '06:00', close = '22:00', extra = {}) => ({ id, name: id, latitude: lat, longitude: 0, openTime: open, closeTime: close, lastEntry: null, closedDays: [], durationMin: 30, arrivalBufferMin: 0, programs: [], exceptions: [], tags: [], ...extra });
const stop = (id, lat, extra = {}) => ({ id, kind: 'attraction', name: id, attractionId: id, lat, lng: 0, durationMin: 30, priority: 'must', ...extra });
const input = (attractions, over = {}) => ({ date: '2026-12-12', startMin: 8 * 60, from: { lat: 0, lng: 0 }, end: { lat: 0, lng: 0 }, endLimit: 20 * 60, attractions: Object.fromEntries(attractions.map((a) => [a.id, a])), travel, ...over });
const ids = (r) => r.stops.map((s) => s.id);

test('nearest place first from the pickup, whatever order the places were typed in', () => {
  const r = plan.nearestFirst([stop('far', 3), stop('mid', 2), stop('near', 1)], input([place('far', 3), place('mid', 2), place('near', 1)]));
  assert.deepEqual(ids(r), ['near', 'mid', 'far']);
  assert.deepEqual(r.moved, []);
});

test('a place reached after it closes is moved to where it is open, and the move is reported', () => {
  // Nearest-first would reach "early" (closes 09:30) last, at 10:00; going there first arrives at 09:00.
  const at = [place('a', 1), place('b', 2), place('early', 3, '06:00', '09:30')];
  const r = plan.nearestFirst([stop('a', 1), stop('b', 2), stop('early', 3)], input(at));
  assert.equal(ids(r)[0], 'early');
  assert.deepEqual(r.moved, [{ stopId: 'early', name: 'early', reason: 'closed_by_then' }]);
  assert.equal(plan.schedule(r.stops, input(at)).problems.filter((p) => p.level === 'error').length, 0);
});

test('a place the group would wait long to open is moved later when that is better', () => {
  // "late" is nearest but opens at 11:00: going there first means waiting over two hours.
  const at = [place('late', 1, '11:00', '18:00'), place('b', 2), place('c', 3)];
  const r = plan.nearestFirst([stop('late', 1), stop('b', 2), stop('c', 3)], input(at));
  assert.notEqual(ids(r)[0], 'late');
  assert.equal(r.moved[0]?.reason, 'not_open_yet');
});

test('a place closed all day cannot be fixed by moving: it stays and the plan says so', () => {
  const at = [place('a', 1), place('shut', 2, '06:00', '22:00', { closedDays: [6] })]; // 12 Dec 2026 is a Saturday
  const r = plan.nearestFirst([stop('a', 1), stop('shut', 2)], input(at));
  assert.deepEqual(ids(r), ['a', 'shut']);
  assert.deepEqual(r.moved, []);
  assert.match(plan.schedule(r.stops, input(at)).problems.map((p) => p.message).join('\n'), /shut is closed on this date/);
});

test('a stop with a package time keeps its time; the others go nearest-first around it', () => {
  const at = [place('a', 1), place('b', 2), place('show', 3)];
  const r = plan.nearestFirst([stop('show', 3, { sessionTime: '13:00', priority: 'fixed' }), stop('b', 2), stop('a', 1)], input(at));
  assert.deepEqual(ids(r).filter((x) => x !== 'show'), ['a', 'b']);
  assert.ok(ids(r).includes('show'));
});

const ready = (over = {}) => ({ title: 't', area: 'Phuket', language: 'en', notes: null, tripDate: '2026-12-20', startTime: '09:00', hours: 8, hoursGiven: true,
  adults: 4, children: 0, peopleGiven: true, bags: 2, pickup: { text: 'graceland', found: true, name: 'Graceland Resort', address: 'Patong', lat: 7.9, lng: 98.3 }, dropoff: null,
  car: { ok: true, vehicle: 'comfort_suv', named: false }, price: null, priceAmbiguous: [], rate: 2800,
  places: [{ stopId: 's1', name: 'Big Buddha', attractionId: 'bb', lat: 7.8, lng: 98.3, durationMin: 60, priority: 'must' }], times: [{ stopId: 's1', arrival: '09:40', end: '10:40' }],
  endAt: '11:20', moved: [], warnings: [], unsure: [], farApart: null, multiday: null, suggested: false, ...over });

test('the summary is ready only when nothing is missing or unsure', () => {
  assert.equal(rules.tripDraftReady(ready()), true);
  assert.deepEqual(rules.tripDraftMissing(ready({ tripDate: null, peopleGiven: false, startTime: null, pickup: null, places: [] })), ['date', 'startTime', 'people', 'pickup', 'places']);
  assert.deepEqual(rules.tripDraftMissing(ready({ rate: null })), ['price'], 'no price and no hourly rate: the price is asked');
  assert.equal(rules.tripDraftMissing(ready({ rate: null, price: 3500 })).length, 0);
  for (const bad of [{ pickup: { text: 'x', found: false } }, { car: { ok: false, vehicle: null } }, { priceAmbiguous: [3000, 1000] }, { unsure: ['?'] }, { suggested: true },
    { tripDate: null, pastDate: '2026-12-20', today: '2027-01-02' },
    { places: [{ stopId: 's2', name: 'Nowhere', attractionId: null, lat: null, lng: null, durationMin: 45, priority: 'must', notFound: true }] }])
    assert.equal(rules.tripDraftReady(ready(bad)), false, JSON.stringify(bad));
});

test('the summary matches the owner English template cleanly and appends optional check-first notes only when needed', () => {
  const cleanPhuket = ready({
    tripDate: '2026-12-20',
    startTime: '09:00',
    adults: 4,
    children: 0,
    pickup: { text: 'graceland resort patong', found: true, name: 'Phuket Graceland Resort & Spa', address: '190 Thaweewong Rd, Patong, Phuket', lat: 7.9016, lng: 98.2974 },
    dropoff: null,
    price: 3500,
    rate: 2800,
    places: [
      { stopId: 's1', name: 'Phuket Old Town', attractionId: 'ot', lat: 7.8845, lng: 98.3894, durationMin: 60, priority: 'must' },
      { stopId: 's2', name: 'Wat Chalong', attractionId: 'wc', lat: 7.8467, lng: 98.3369, durationMin: 60, priority: 'must' },
      { stopId: 's3', name: 'Big Buddha', attractionId: 'bb', lat: 7.8276, lng: 98.3128, durationMin: 60, priority: 'must' },
    ],
  });
  assert.equal(
    rules.tripDraftSummary(cleanPhuket),
    [
      '❗️<b>New trip requested</b>',
      '',
      'Date: Sunday, 20/12/2026',
      'Time: 09:00',
      'No. of passenger: 4 adults',
      'Origin: Phuket Graceland Resort &amp; Spa',
      '📍Attraction list',
      '1) Phuket Old Town',
      '2) Wat Chalong',
      '3) Big Buddha',
      'Destination: Phuket Graceland Resort &amp; Spa',
      'Price: THB 3,500',
    ].join('\n'),
  );

  assert.match(rules.tripDraftSummary(ready({ adults: 1, children: 0 })), /No\. of passenger: 1 adult\n/);
  assert.match(rules.tripDraftSummary(ready({ adults: 2, children: 1 })), /No\. of passenger: 2 adults, 1 child\n/);
  assert.match(rules.tripDraftSummary(ready({ adults: 2, children: 2 })), /No\. of passenger: 2 adults, 2 children\n/);
  assert.match(
    rules.tripDraftSummary(ready({ dropoff: { text: 'HKT', found: true, name: 'Phuket International Airport', address: 'Mai Khao', lat: 8.11, lng: 98.31 } })),
    /Origin: Graceland Resort\n📍Attraction list\n1\) Big Buddha\nDestination: Phuket International Airport\nPrice: THB 2,800$/,
  );
  assert.match(rules.tripDraftSummary(ready({ pickup: { text: 'Patong Hotel', found: false, noMaps: true } })), /Origin: Patong Hotel \(no map coordinates yet\)/);
  assert.match(rules.tripDraftSummary(ready({ pickup: { text: 'Ghost Villa', found: false } })), /Origin: Ghost Villa ⚠️ not found on Google Maps/);
  assert.match(rules.tripDraftSummary(ready({ places: [], rate: null })), /📍Attraction list\n❓\nDestination: Graceland Resort\nPrice: ❓/);
  assert.match(
    rules.tripDraftSummary(ready({ rate: null, multiday: { days: 3 } })),
    /Price: Calculated per day\n\n🗓 Multi-day trip \(3 days — split automatically when created\)$/,
  );

  const withNotes = rules.tripDraftSummary(ready({
    places: [{ stopId: 's1', name: 'Big Buddha', attractionId: null, lat: 7.8, lng: 98.3, durationMin: 60, priority: 'must', fromGoogle: { openTime: '06:00', closeTime: '18:00', closedDays: [] } }],
    moved: [
      { stopId: 's1', name: 'Big Buddha', reason: 'closed_by_then' },
      { stopId: 's2', name: 'Late Museum', reason: 'not_open_yet' },
    ],
    warnings: ['Big Buddha closes at 17:30; arrival is 18:00.'],
  }));
  assert.match(withNotes, /1\) Big Buddha ➕/);
  assert.match(withNotes, /➕ New place\(s\) will be added from Google Maps when the trip is created/);
  assert.match(withNotes, /↪️ Moved Big Buddha \(would arrive after closing\)/);
  assert.match(withNotes, /↪️ Moved Late Museum \(would arrive too early before opening\)/);
  assert.match(withNotes, /⚠️ <b>Check first:<\/b>\n• Big Buddha closes at 17:30/);
  assert.doesNotMatch(withNotes, /Reply to this message/);

  const incomplete = rules.tripDraftSummary(ready({ tripDate: null, startTime: null, peopleGiven: false, pickup: null, today: '2027-01-02' }));
  assert.match(incomplete, /Date: ❓\nTime: ❓\nNo\. of passenger: ❓\nOrigin: ❓/);
  assert.match(incomplete, /Destination: ❓/);
  assert.match(incomplete, /❓ <b>Missing:<\/b>\n1\. วันที่ \(เช่น 09\/01\/2027\)\n2\. เวลารับ.*\n3\. จำนวนผู้โดยสาร.*\n4\. จุดรับ/);
  assert.doesNotMatch(incomplete, /20\/12\/2026/);
  assert.match(incomplete, /Reply to this message to add or edit details\.$/);

  const past = ready({ tripDate: null, pastDate: '2026-12-20', today: '2027-01-02' });
  assert.equal(rules.tripDraftReady(past), false);
  assert.deepEqual(rules.tripDraftMissing(past), []);
  assert.deepEqual(rules.tripDraftProblems(past), [
    'วันที่ 20/12/2026 ผ่านมาแล้ว (วันนี้คือ 02/01/2027) — ตอบกลับด้วยวันที่ใหม่ (เช่น 09/01/2027)',
  ]);
  const pastSummary = rules.tripDraftSummary(past);
  assert.match(pastSummary, /Date: Sunday, 20\/12\/2026 ⚠️ past date/);
  assert.doesNotMatch(pastSummary, /❓ <b>Missing:<\/b>/);
  assert.match(pastSummary, /วันที่ 20\/12\/2026 ผ่านมาแล้ว \(วันนี้คือ 02\/01\/2027\) — ตอบกลับด้วยวันที่ใหม่ \(เช่น 09\/01\/2027\)/);

  assert.match(rules.tripDraftSummary(ready({ places: [{ stopId: 's1', name: '<b>x</b>', attractionId: 'bb', lat: 1, lng: 1, durationMin: 60, priority: 'must' }] })), /&lt;b&gt;x&lt;\/b&gt;/, 'names are escaped');
});

test('the code reader and the AI must agree on the date and the people, and the newest price wins', () => {
  assert.deepEqual(rules.crossCheck({ tripDate: '2026-12-20', people: 4, peopleGiven: true }, { tripDate: '2026-12-20', people: 4 }), []);
  assert.equal(rules.crossCheck({ tripDate: '2026-12-02', people: 4, peopleGiven: true }, { tripDate: '2026-02-12', people: 4 }).length, 1);
  assert.equal(rules.crossCheck({ tripDate: '2026-12-20', people: 2, peopleGiven: true }, { tripDate: '2026-12-20', people: 3 }).length, 1);
  assert.deepEqual(rules.crossCheck({ tripDate: null, people: 2, peopleGiven: false }, null), []);
  const read = (t) => (/3,500/.test(t) ? { ok: true, thb: 3500 } : /3,000.*1,000/.test(t) ? { ok: false, reason: 'ambiguous', amounts: [3000, 1000] } : { ok: false, reason: 'missing', amounts: [] });
  assert.deepEqual(rules.latestPrice(['car THB 3,000, tickets THB 1,000', 'price THB 3,500'], read), { price: 3500, ambiguous: [] });
  assert.deepEqual(rules.latestPrice(['price THB 3,500', 'make it 5 people'], read), { price: 3500, ambiguous: [] });
  assert.deepEqual(rules.latestPrice(['car THB 3,000, tickets THB 1,000'], read), { price: null, ambiguous: [3000, 1000] });
});

test('the AI reader keeps a drop-off only when it is another place, and says which defaults were really given', () => {
  const read = (o) => chat.parseChatPlan(JSON.stringify({ title: 't', area: '', date: '2026-12-20', stops: [{ name: 'Big Buddha' }], ...o }), [], '2026-11-16', () => 'x');
  assert.equal(read({ pickup: 'Graceland', dropoff: 'Phuket Airport' }).dropoffText, 'Phuket Airport');
  assert.equal(read({ pickup: 'Graceland', dropoff: 'graceland' }).dropoffText, '', 'the same place as the pickup is no drop-off');
  assert.equal(read({ pickup: 'Graceland', dropoff: null }).dropoffText, '');
  assert.deepEqual(read({ startTime: '09:00', adults: 4 }).given, { startTime: true, people: true });
  assert.deepEqual(read({}).given, { startTime: false, people: false });
  assert.equal(read({}).startTime, '08:00', 'the default is kept for Admin → Trip from chat, but marked as not given');
  assert.deepEqual(read({ startTime: '25:99' }).given, { startTime: false, people: false });
  assert.equal(read({ date: '2026-10-01' }).tripDate, null);
  assert.equal(read({ date: '2026-10-01' }).pastDate, '2026-10-01');
  assert.equal(read({ date: '2026-12-20' }).pastDate, null);
  assert.match(chat.SYSTEM_PROMPT, /DD\/MM\/YYYY/);
});

test('enriched existing attractions show the 📍 summary note, stay ready, and never invent coordinates from AI hints', () => {
  const enrichedState = ready({
    places: [
      {
        stopId: 's1',
        name: 'Big Buddha',
        attractionId: 'bb',
        lat: 7.828,
        lng: 98.313,
        durationMin: 60,
        priority: 'must',
        enriched: {
          openTime: '06:30',
          closeTime: '18:30',
          closedDays: [],
          area: 'Phuket',
          category: 'temple',
          filledFields: ['location', 'hours', 'area', 'category'],
        },
      },
    ],
  });
  assert.equal(rules.tripDraftReady(enrichedState), true);
  const text = rules.tripDraftSummary(enrichedState);
  assert.match(text, /1\) Big Buddha 📍/);
  assert.match(text, /📍 Missing coordinates\/details auto-filled from Google Maps \(will update Attractions when created\)/);

  // Area-aware matching: prefers Phuket over older Koh Samui row with the same name.
  const rows = [
    { id: 'bb-samui', name: 'Big Buddha', customerName: null, area: 'Koh Samui', createdAt: '2025-01-01T00:00:00Z' },
    { id: 'bb-phuket', name: 'Big Buddha', customerName: null, area: 'Phuket', createdAt: '2026-01-01T00:00:00Z' },
  ];
  assert.equal(builderRules.matchPlace('Big Buddha', rows, 'Phuket')?.id, 'bb-phuket');
  assert.equal(builderRules.matchPlace('Big Buddha', rows, 'Patong')?.id, 'bb-phuket');
  assert.equal(builderRules.matchPlace('Big Buddha', rows, 'Koh Samui')?.id, 'bb-samui');
  assert.equal(builderRules.matchPlace('Big Buddha', rows)?.id, 'bb-samui', 'without preferredArea, oldest wins as before');

  // listedPlace & parseChatPlan: area-aware disambiguation + validated AI hints (and never trusting AI coordinates).
  const listed = [
    { id: 'bb-samui', name: 'Big Buddha', area: 'Koh Samui', durationMin: 60, lat: 9.57, lng: 100.06, usedIn: 1 },
    { id: 'bb-phuket', name: 'Big Buddha', area: 'Phuket', durationMin: 60, lat: null, lng: null, usedIn: 2 },
  ];
  const parsed = chat.parseChatPlan(
    JSON.stringify({
      title: 'Phuket day',
      area: 'Phuket',
      date: '2026-12-20',
      pickup: 'Graceland Patong',
      stops: [
        {
          placeId: null,
          name: 'Big Buddha',
          lat: 1.23,
          lng: 4.56,
          category: 'temple',
          durationMin: 75,
          bestTime: 'sunset',
          vibes: ['instagram', 'invalid-vibe'],
          shortLine: 'Hilltop marble Buddha with panoramic island views.',
        },
      ],
    }),
    listed,
    '2026-11-16',
    () => 's1',
  );
  assert.equal(parsed.stops[0].attractionId, 'bb-phuket');
  assert.equal(parsed.stops[0].lat, null, 'model-supplied lat/lng are never trusted');
  assert.equal(parsed.stops[0].lng, null);
  assert.deepEqual(parsed.stops[0].aiHints, {
    category: 'temple',
    durationMin: 75,
    bestTime: 'sunset',
    vibes: ['instagram'],
    shortLine: 'Hilltop marble Buddha with panoramic island views.',
  });

  // Pure enrichment checks: complete rows need nothing; partial rows only fill missing fields.
  assert.equal(
    builderRules.attractionNeedsGoogleEnrichment({ latitude: 7.8, longitude: 98.3, openTime: '08:00', closeTime: '17:00', area: 'Phuket' }),
    false,
  );
  assert.equal(
    builderRules.attractionNeedsGoogleEnrichment({ latitude: null, longitude: null, openTime: '08:00', closeTime: '17:00', area: 'Phuket' }),
    true,
  );
  const enriched = builderRules.buildAttractionEnrichment(
    {
      latitude: null,
      longitude: null,
      openTime: '08:00',
      closeTime: '17:00',
      area: 'Phuket',
      address: null,
      googlePlaceId: null,
      category: 'temple',
      bestTime: null,
      vibes: [],
      shortLine: null,
    },
    {
      lat: 7.828,
      lng: 98.313,
      hours: { openTime: '06:00', closeTime: '19:00', closedDays: [1], varies: false },
      primaryType: 'museum',
      types: ['tourist_attraction'],
      address: 'Karon, Phuket 83100, Thailand',
      placeId: 'ChIJ_big_buddha',
    },
    'Phuket',
    { category: 'viewpoint', bestTime: 'sunset', vibes: ['instagram'], shortLine: 'Great hilltop views.' },
  );
  assert.ok(enriched);
  assert.equal(enriched.openTime, null, 'existing staff hours are preserved');
  assert.equal(enriched.category, null, 'existing non-default staff category is preserved');
  assert.equal(enriched.area, null, 'existing valid area is preserved');
  assert.equal(enriched.address, 'Karon, Phuket 83100, Thailand');
  assert.equal(enriched.googlePlaceId, 'ChIJ_big_buddha');
  assert.equal(enriched.bestTime, 'sunset');
  assert.deepEqual(enriched.vibes, ['instagram']);
});
