import { migrationStatements } from './helpers/migrations.mjs';
import assert from 'node:assert/strict';
import test, { after, beforeEach } from 'node:test';
import { Miniflare } from 'miniflare';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { readdir, readFile } from 'node:fs/promises';

const root = fileURLToPath(new URL('..', import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("test")}}',
  compatibilityDate: '2026-05-22',
  d1Databases: ['DB'],
});
const d1 = await mf.getD1Database('DB');
for (const name of (await readdir(root + '/drizzle')).filter((n) => n.endsWith('.sql')).sort()) {
  const statements = migrationStatements(await readFile(root + '/drizzle/' + name, 'utf8')).map((s) => s.trim()).filter(Boolean);
  if (statements.length) await d1.batch(statements.map((s) => d1.prepare(s)));
}

globalThis.__bulkEnv = { DB: d1, GOOGLE_MAPS_SERVER_KEY: 'test-maps-key' };
globalThis.__bulkAdmin = { email: 'owner@example.com', displayName: 'Owner' };

const vite = await createServer({
  root,
  configFile: false,
  appType: 'custom',
  resolve: { alias: { '@': root } },
  server: { middlewareMode: true },
  plugins: [{
    name: 'bulk-env',
    enforce: 'pre',
    resolveId(id) {
      if (id === 'cloudflare:workers') return '\0bulk-env';
      if (id.endsWith('/lib/admin')) return '\0bulk-admin';
    },
    load(id) {
      if (id === '\0bulk-env') return 'export const env=globalThis.__bulkEnv';
      if (id === '\0bulk-admin') return 'export async function getWaydidiAdmin(){return globalThis.__bulkAdmin}';
    },
  }],
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__bulkEnv;
  delete globalThis.__bulkAdmin;
});

const taxonomy = await vite.ssrLoadModule('/lib/place-taxonomy.ts');
const attractionsMod = await vite.ssrLoadModule('/lib/attractions.ts');
const bangkokSeed = await vite.ssrLoadModule('/lib/seeds/bangkok-places.ts');
const thailandSeed = await vite.ssrLoadModule('/lib/seeds/thailand-places.ts');
const rules = await vite.ssrLoadModule('/lib/attractions-bulk-rules.ts');
const service = await vite.ssrLoadModule('/lib/attractions-bulk.ts');
const autofill = await vite.ssrLoadModule('/lib/place-autofill.ts');
const bulkRoute = await vite.ssrLoadModule('/app/api/admin/attractions/bulk/route.ts');
const attractionsRoute = await vite.ssrLoadModule('/app/api/admin/attractions/route.ts');

const EVERY_DAY_HOURS = { openTime: '08:00', closeTime: '18:00', closedDays: [], varies: false };

let googleCalls = [];
let googleFixtures = new Map();

globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith('https://places.googleapis.com/v1/places')) {
    const fieldMask = init?.headers?.['X-Goog-FieldMask'] ?? '';
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    googleCalls.push({ url: u, fieldMask, textQuery: body.textQuery ?? null });
    const key = body.textQuery ?? decodeURIComponent(u.split('/places/')[1]?.split('?')[0] ?? '');
    const hit = googleFixtures.get(key) ?? null;
    if (u.includes(':searchText')) return Response.json({ places: hit ? [hit] : [] });
    return hit ? Response.json(hit) : new Response('not found', { status: 404 });
  }
  return new Response('refused', { status: 599 });
};

beforeEach(async () => {
  googleCalls = [];
  googleFixtures = new Map();
  globalThis.__bulkEnv.GOOGLE_MAPS_SERVER_KEY = 'test-maps-key';
  globalThis.__bulkAdmin = { email: 'owner@example.com', displayName: 'Owner' };
  await d1.prepare('DELETE FROM route_stop_offers').run().catch(() => {});
  await d1.prepare('DELETE FROM attractions').run();
});

const reqPost = (body, headers = {}) => bulkRoute.POST(new Request('https://example.invalid/api/admin/attractions/bulk', {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...headers },
  body: JSON.stringify(body),
}));

test('THAILAND_STARTER_PLACES covers all 14 PLACE_AREAS, validates cleanly, has >= 170 unique places, and fabricates zero new GPS coords', () => {
  const list = thailandSeed.THAILAND_STARTER_PLACES;
  assert.ok(list.length >= 170, `expected >= 170 places, got ${list.length}`);

  const byArea = new Map();
  const keys = new Set();
  const bangkokKeys = new Set(bangkokSeed.BANGKOK_PLACES.map((p) => p.key));

  for (const place of list) {
    assert.ok(!keys.has(place.key), `duplicate key: ${place.key}`);
    keys.add(place.key);
    assert.ok(taxonomy.PLACE_AREAS.includes(place.area), `invalid area for ${place.key}: ${place.area}`);
    assert.ok(taxonomy.PLACE_TYPES.includes(place.category), `invalid category for ${place.key}: ${place.category}`);
    assert.equal(typeof place.popular, 'boolean', `missing popular flag for ${place.key}`);
    assert.ok(place.shortLine && place.shortLine.length <= 160, `invalid shortLine for ${place.key}`);

    // Every entry must pass attractionSchema validation.
    const parsed = attractionsMod.attractionSchema.parse(thailandSeed.starterToInput(place));
    assert.equal(parsed.published, false);
    assert.equal(parsed.area, place.area);

    // Non-Bangkok-seed entries MUST NOT hardcode fabricated GPS coordinates.
    if (!bangkokKeys.has(place.key)) {
      assert.equal(place.latitude, null, `unexpected hardcoded latitude on ${place.key}`);
      assert.equal(place.longitude, null, `unexpected hardcoded longitude on ${place.key}`);
    }

    byArea.set(place.area, (byArea.get(place.area) ?? 0) + 1);
  }

  for (const area of taxonomy.PLACE_AREAS) {
    assert.ok((byArea.get(area) ?? 0) >= 9, `area ${area} should have >= 9 curated entries, got ${byArea.get(area) ?? 0}`);
  }
  for (const key of bangkokKeys) {
    assert.ok(keys.has(key), `existing BANGKOK_PLACES key missing from catalog: ${key}`);
  }
});

test('parseCustomPlaceNames handles numbered lists, bullets, commas, newlines, short strings, duplicates, and caps', () => {
  const raw = `
    1. Big Buddha Phuket
    2) Wat Chalong
    - Phuket Old Town
    • Promthep Cape, Karon Viewpoint; big buddha phuket
    (3)   Ma Doo   Bua Cafe
    * a
    ---
    ✓ Wat Chalong
  `;
  assert.deepEqual(rules.parseCustomPlaceNames(raw), [
    'Big Buddha Phuket',
    'Wat Chalong',
    'Phuket Old Town',
    'Promthep Cape',
    'Karon Viewpoint',
    'Ma Doo Bua Cafe',
  ]);
  assert.deepEqual(rules.parseCustomPlaceNames('One, Two, Three, Four', 2), ['One', 'Two']);
  assert.deepEqual(rules.parseCustomPlaceNames('   '), []);
});

test('findExistingAttraction matches seedKey first and is area-aware (never cross-matching cities)', () => {
  const rows = [
    { id: 'a1', name: 'Big Buddha Temple (Wat Phra Yai)', area: 'Koh Samui', seedKey: 'usm-big-buddha', googlePlaceId: 'gp-samui' },
    { id: 'a2', name: 'Big Buddha', area: 'Phuket', seedKey: null, googlePlaceId: null },
    { id: 'a3', name: 'Wat Chalong', area: '', seedKey: null, googlePlaceId: null },
  ];
  assert.equal(rules.findExistingAttraction({ seedKey: 'usm-big-buddha', name: 'Anything', area: 'Phuket' }, rows)?.id, 'a1');
  assert.equal(rules.findExistingAttraction({ name: 'Big Buddha', area: 'Phuket' }, rows)?.id, 'a2');
  assert.equal(rules.findExistingAttraction({ name: 'Big Buddha', area: 'Pattaya' }, rows), null, 'must not cross-match Phuket or Koh Samui');
  assert.equal(rules.findExistingAttraction({ name: 'Wat Chalong', area: 'Phuket' }, rows)?.id, 'a3', 'empty-area row is matched as fallback');
  assert.equal(rules.findExistingAttraction({ googlePlaceId: 'gp-samui', name: 'Different', area: 'Koh Samui' }, rows)?.id, 'a1');
});

test('needsBackfill & computeMissingOnlyPatch fill only null/empty fields and never overwrite staff values', () => {
  const complete = {
    id: 'c1', name: 'Wat Chalong', area: 'Phuket', address: 'Chalong, Phuket',
    latitude: 7.8467, longitude: 98.3369, googlePlaceId: 'gp-wat', category: 'temple',
    openTime: '08:00', closeTime: '17:00', closedDaysJson: '[]', internalNotes: 'Staff note', seedKey: null, status: 'active',
  };
  assert.equal(rules.needsBackfill(complete), false);

  const incomplete = {
    id: 'i1', name: 'Wat Chalong', area: 'Patong', address: null,
    latitude: null, longitude: null, googlePlaceId: null, category: 'sight',
    openTime: '07:30', closeTime: null, closedDaysJson: '[]', internalNotes: 'Custom staff tip', seedKey: null, status: 'active',
  };
  assert.equal(rules.needsBackfill(incomplete), true);
  assert.deepEqual(rules.missingFieldsOf(incomplete), ['location', 'hours', 'address', 'googlePlaceId', 'area']);

  const { patch, filled } = rules.computeMissingOnlyPatch(incomplete, {
    placeId: 'gp-wat-chalong',
    name: 'Wat Chalong',
    address: 'Chalong, Mueang Phuket District, Phuket 83130',
    lat: 7.8467,
    lng: 98.3369,
    hours: { openTime: '08:00', closeTime: '17:00', closedDays: [1], varies: false },
    primaryType: 'buddhist_temple',
    types: ['tourist_attraction', 'buddhist_temple'],
  });

  assert.equal(patch.latitude, 7.8467);
  assert.equal(patch.longitude, 98.3369);
  assert.equal(patch.googlePlaceId, 'gp-wat-chalong');
  assert.equal(patch.address, 'Chalong, Mueang Phuket District, Phuket 83130');
  assert.equal(patch.area, 'Phuket');
  assert.equal(patch.openTime, undefined, 'must NOT overwrite existing staff openTime 07:30');
  assert.equal(patch.closeTime, '17:00');
  assert.equal(patch.closedDaysJson, '[1]');
  assert.equal(patch.category, 'temple', 'upgrades generic sight to temple');
  assert.deepEqual(filled, ['location', 'googlePlaceId', 'address', 'area', 'hours', 'category']);

  // Specific staff category must never be overwritten.
  const keepCat = rules.computeMissingOnlyPatch({ ...incomplete, category: 'hidden-gem' }, {
    placeId: 'gp-1', name: 'X', address: 'Phuket', lat: 7.8, lng: 98.3, hours: EVERY_DAY_HOURS, primaryType: 'buddhist_temple',
  });
  assert.equal(keepCat.patch.category, undefined);
});

test('googlePlaceFacts requests primaryType & types and includes them when returned', async () => {
  googleFixtures.set('gp-temple', {
    id: 'gp-temple',
    displayName: { text: 'Wat Chalong' },
    formattedAddress: 'Chalong, Phuket',
    location: { latitude: 7.8467, longitude: 98.3369 },
    primaryType: 'buddhist_temple',
    types: ['buddhist_temple', 'tourist_attraction'],
    regularOpeningHours: { periods: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ open: { day, hour: 8, minute: 0 }, close: { day, hour: 17, minute: 0 } })) },
  });
  const facts = await autofill.googlePlaceFacts({ placeId: 'gp-temple' });
  assert.equal(facts.primaryType, 'buddhist_temple');
  assert.deepEqual(facts.types, ['buddhist_temple', 'tourist_attraction']);
  assert.ok(googleCalls[0].fieldMask.includes('primaryType'));
  assert.ok(googleCalls[0].fieldMask.includes('types'));
});

test('importStarterChunk enriches new cities from Google Places, deduplicates, preserves staff values, and handles missing Maps key', async () => {
  // Pre-insert an incomplete Phuket Big Buddha without coords or closeTime, with custom staff openTime & note.
  const existingId = await attractionsMod.saveAttraction(attractionsMod.attractionSchema.parse({
    name: 'Big Buddha Phuket',
    area: 'Phuket',
    category: 'temple',
    durationMin: 75,
    openTime: '06:30',
    internalNotes: 'Driver parks at upper lot',
    published: true,
  }));

  let routeStopsSeeded = 0;
  const fakeFetch = async ({ query }) => {
    if (query?.includes('Big Buddha Phuket')) {
      return { placeId: 'gp-bb-hkt', name: 'Big Buddha Phuket', address: 'Karon, Phuket', lat: 7.8276, lng: 98.3128, hours: { openTime: '08:00', closeTime: '19:00', closedDays: [], varies: false }, primaryType: 'buddhist_temple' };
    }
    if (query?.includes('Wat Chalong')) {
      return { placeId: 'gp-wc-hkt', name: 'Wat Chalong', address: 'Chalong, Phuket', lat: 7.8467, lng: 98.3369, hours: EVERY_DAY_HOURS, primaryType: 'buddhist_temple' };
    }
    return null;
  };

  const res = await service.importStarterChunk(
    { keys: ['hkt-big-buddha', 'hkt-wat-chalong', 'hkt-old-town', 'unknown-key'] },
    { fetchPlace: fakeFetch, now: () => '2026-12-09T01:00:00.000Z', seedRouteStops: async () => { routeStopsSeeded++; } },
  );

  assert.equal(res.ok, true);
  assert.deepEqual(res.summary, { added: 2, updated: 1, skipped: 0, notFound: 1, failed: 0 });
  assert.equal(routeStopsSeeded, 1);

  // Existing Big Buddha was updated missing-only: kept openTime 06:30, durationMin 75, published true, staff note; filled lat/lng/closeTime/address/googlePlaceId/seedKey.
  const updated = (await attractionsMod.attractionsById([existingId]))[existingId];
  assert.equal(updated.latitude, 7.8276);
  assert.equal(updated.longitude, 98.3128);
  assert.equal(updated.openTime, '06:30');
  assert.equal(updated.closeTime, '19:00');
  assert.equal(updated.durationMin, 75);
  assert.equal(updated.published, true);
  assert.equal(updated.seedKey, 'hkt-big-buddha');
  assert.ok(updated.internalNotes.includes('Driver parks at upper lot'));
  assert.ok(updated.internalNotes.includes('Auto-filled from Google Maps (2026-12-09)'));

  // Wat Chalong was added as unverified draft with Google coords & hours.
  const watRes = res.results.find((r) => r.input === 'hkt-wat-chalong');
  const wat = (await attractionsMod.attractionsById([watRes.id]))[watRes.id];
  assert.equal(wat.published, false);
  assert.equal(wat.latitude, 7.8467);
  assert.equal(wat.openTime, '08:00');
  assert.equal(wat.seedKey, 'hkt-wat-chalong');

  // Phuket Old Town had null Google lookup -> gracefully added as draft without coords.
  const oldTownRes = res.results.find((r) => r.input === 'hkt-old-town');
  const oldTown = (await attractionsMod.attractionsById([oldTownRes.id]))[oldTownRes.id];
  assert.equal(oldTown.latitude, null);
  assert.equal(oldTown.published, false);

  // Re-importing already-complete Wat Chalong skips it cleanly.
  const res2 = await service.importStarterChunk({ keys: ['hkt-wat-chalong'] }, { fetchPlace: fakeFetch });
  assert.deepEqual(res2.summary, { added: 0, updated: 0, skipped: 1, notFound: 0, failed: 0 });

  // Chunk limit > 8 is rejected.
  await assert.rejects(() => service.importStarterChunk({ keys: Array.from({ length: 9 }, (_, i) => `k${i}`) }), /between 1 and 8/);
});

test('importCustomChunk deduplicates per city, enriches via Google, infers category, and handles missing Google result', async () => {
  const fakeFetch = async ({ query }) => {
    if (query === 'Big Buddha, Koh Samui') {
      return { placeId: 'gp-bb-usm', name: 'Big Buddha Temple', address: 'Bang Rak, Koh Samui', lat: 9.5707, lng: 100.0601, hours: EVERY_DAY_HOURS, primaryType: 'buddhist_temple' };
    }
    if (query === 'Big Buddha, Phuket') {
      return { placeId: 'gp-bb-hkt', name: 'Big Buddha Phuket', address: 'Karon, Phuket', lat: 7.8276, lng: 98.3128, hours: EVERY_DAY_HOURS, primaryType: 'buddhist_temple' };
    }
    return null;
  };

  const samui = await service.importCustomChunk(
    { area: 'Koh Samui', names: ['1. Big Buddha', 'big buddha', 'Hidden Local Pier'] },
    { fetchPlace: fakeFetch, now: () => '2026-12-09T02:00:00.000Z' },
  );
  assert.deepEqual(samui.summary, { added: 2, updated: 0, skipped: 1, notFound: 0, failed: 0 });
  const bbSamui = (await attractionsMod.attractionsById([samui.results[0].id]))[samui.results[0].id];
  assert.equal(bbSamui.area, 'Koh Samui');
  assert.equal(bbSamui.category, 'temple');
  assert.equal(bbSamui.latitude, 9.5707);

  // Same name in Phuket must NOT collide with Koh Samui row!
  const phuket = await service.importCustomChunk({ area: 'Phuket', names: ['Big Buddha'] }, { fetchPlace: fakeFetch });
  assert.deepEqual(phuket.summary, { added: 1, updated: 0, skipped: 0, notFound: 0, failed: 0 });
  assert.notEqual(phuket.results[0].id, bbSamui.id);

  await assert.rejects(() => service.importCustomChunk({ area: 'Phuket', names: Array(9).fill('Place') }), /between 1 and 8/);
});

test('backfillAttractionsChunk fills missing fields only, appends audit note, skips complete rows, and handles not_found', async () => {
  const missingId = await attractionsMod.saveAttraction(attractionsMod.attractionSchema.parse({
    name: 'Tiger Cave Temple',
    area: 'Krabi',
    category: 'sight',
    durationMin: 120,
    internalNotes: 'Bring water',
  }));
  const completeId = await attractionsMod.saveAttraction(attractionsMod.attractionSchema.parse({
    name: 'Emerald Pool',
    area: 'Krabi',
    address: 'Khlong Thom, Krabi',
    latitude: 7.925,
    longitude: 99.268,
    googlePlaceId: 'gp-emerald',
    category: 'nature',
    openTime: '08:30',
    closeTime: '16:30',
    durationMin: 120,
  }));
  const unmappedId = await attractionsMod.saveAttraction(attractionsMod.attractionSchema.parse({
    name: 'Mystery Cave',
    area: 'Krabi',
    durationMin: 60,
  }));

  const res = await service.backfillAttractionsChunk(
    { ids: [missingId, completeId, unmappedId, 'does-not-exist'] },
    {
      fetchPlace: async ({ query }) => query?.includes('Tiger Cave Temple')
        ? { placeId: 'gp-tiger', name: 'Wat Tham Sua', address: 'Krabi Noi, Krabi', lat: 8.126, lng: 98.924, hours: { openTime: '06:00', closeTime: '18:00', closedDays: [], varies: false }, primaryType: 'buddhist_temple' }
        : null,
      now: () => '2026-12-09T03:00:00.000Z',
    },
  );

  assert.deepEqual(res.summary, { added: 0, updated: 1, skipped: 1, notFound: 2, failed: 0 });
  const fixed = (await attractionsMod.attractionsById([missingId]))[missingId];
  assert.equal(fixed.latitude, 8.126);
  assert.equal(fixed.longitude, 98.924);
  assert.equal(fixed.openTime, '06:00');
  assert.equal(fixed.closeTime, '18:00');
  assert.equal(fixed.category, 'temple');
  assert.ok(fixed.internalNotes.includes('Bring water'));
  assert.ok(fixed.internalNotes.includes('Auto-filled from Google Maps (2026-12-09):'));

  await assert.rejects(() => service.backfillAttractionsChunk({ ids: Array.from({ length: 9 }, (_, i) => `id-${i}`) }), /between 1 and 8/);
});

test('Admin /api/admin/attractions/bulk GET & POST enforce auth, CSRF, chunk cap, and return no-store headers; legacy bangkok import stays intact', async () => {
  // Unauthenticated blocked
  globalThis.__bulkAdmin = null;
  assert.equal((await bulkRoute.GET()).status, 401);
  assert.equal((await reqPost({ action: 'backfill', ids: ['x'] })).status, 401);

  globalThis.__bulkAdmin = { email: 'owner@example.com', displayName: 'Owner' };
  // Cross-origin blocked
  assert.equal((await reqPost({ action: 'backfill', ids: ['x'] }, { origin: 'https://evil.example' })).status, 403);
  // Validation: > 8 items rejected, invalid area rejected, unknown action rejected
  assert.equal((await reqPost({ action: 'import_starter', keys: Array(9).fill('hkt-big-buddha') })).status, 400);
  assert.equal((await reqPost({ action: 'import_custom', area: 'Atlantis', names: ['A'] })).status, 400);
  assert.equal((await reqPost({ action: 'unknown', ids: ['x'] })).status, 400);

  // Set up Google fixture for Phuket Wat Chalong
  googleFixtures.set('Wat Chalong (Wat Chaiyathararam), Phuket', {
    id: 'gp-wc',
    displayName: { text: 'Wat Chalong' },
    formattedAddress: 'Chalong, Phuket',
    location: { latitude: 7.8467, longitude: 98.3369 },
    primaryType: 'buddhist_temple',
    regularOpeningHours: { periods: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ open: { day, hour: 8, minute: 0 }, close: { day, hour: 17, minute: 0 } })) },
  });

  // POST import_starter via route
  const postRes = await reqPost({ action: 'import_starter', keys: ['hkt-wat-chalong'] });
  assert.equal(postRes.status, 200);
  assert.equal(postRes.headers.get('cache-control'), 'no-store');
  const postJson = await postRes.json();
  assert.equal(postJson.ok, true);
  assert.equal(postJson.summary.added, 1);

  // GET overview reflects imported count & mapsConfigured
  const getRes = await bulkRoute.GET();
  assert.equal(getRes.status, 200);
  assert.equal(getRes.headers.get('cache-control'), 'no-store');
  const overview = await getRes.json();
  assert.equal(overview.areas.length, 14);
  assert.equal(overview.mapsConfigured, true);
  const phuketCat = overview.catalog.find((c) => c.area === 'Phuket');
  assert.equal(phuketCat.importedCount, 1);
  assert.equal(phuketCat.items.find((i) => i.key === 'hkt-wat-chalong').imported, true);

  // When GOOGLE_MAPS_SERVER_KEY is off, overview reports mapsConfigured: false and backfill degrades gracefully
  delete globalThis.__bulkEnv.GOOGLE_MAPS_SERVER_KEY;
  const noKeyOverview = await (await bulkRoute.GET()).json();
  assert.equal(noKeyOverview.mapsConfigured, false);

  const customRes = await reqPost({ action: 'import_custom', area: 'Krabi', names: ['Test Pier'] });
  assert.equal(customRes.status, 200);
  const customJson = await customRes.json();
  assert.equal(customJson.summary.added, 1);

  const backfillRes = await reqPost({ action: 'backfill', ids: [customJson.results[0].id] });
  assert.equal(backfillRes.status, 200);
  const backfillJson = await backfillRes.json();
  assert.equal(backfillJson.summary.notFound, 1);

  // Existing POST /api/admin/attractions { importStarter: "bangkok" } continues working 100%
  const legacyRes = await attractionsRoute.POST(new Request('https://example.invalid/api/admin/attractions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ importStarter: 'bangkok' }),
  }));
  assert.equal(legacyRes.status, 200);
  const legacyJson = await legacyRes.json();
  assert.equal(legacyJson.ok, true);
  assert.equal(legacyJson.added, bangkokSeed.BANGKOK_PLACES.length);
});
