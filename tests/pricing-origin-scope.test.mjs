import { migrationStatements } from './helpers/migrations.mjs';
import assert from 'node:assert/strict';
import test, { after, beforeEach } from 'node:test';
import { Miniflare } from 'miniflare';
import { createServer } from 'vite';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("test")}}',
  compatibilityDate: '2026-05-22',
  d1Databases: ['DB'],
});
const d1 = await mf.getD1Database('DB');
for (const name of (await readdir(root + '/drizzle')).filter((n) => n.endsWith('.sql')).sort()) {
  const statements = migrationStatements(await readFile(root + '/drizzle/' + name, 'utf8')).filter((s) => s.trim());
  if (statements.length) await d1.batch(statements.map((s) => d1.prepare(s)));
}
await d1.prepare('UPDATE price_seasons SET active = 0').run();

globalThis.__originPricingEnv = {
  DB: d1,
  GOOGLE_MAPS_SERVER_KEY: 'mock',
  RATE_LIMIT_SALT: 'test-private-salt',
};
const vite = await createServer({
  root,
  configFile: false,
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { '@': root } },
  plugins: [
    {
      name: 'origin-pricing-env',
      enforce: 'pre',
      resolveId(id) {
        if (id === 'cloudflare:workers') return '\0origin-pricing-env';
      },
      load(id) {
        if (id === '\0origin-pricing-env') return 'export const env=globalThis.__originPricingEnv';
      },
    },
  ],
  server: { middlewareMode: true },
});
const originalFetch = globalThis.fetch;
after(async () => {
  globalThis.fetch = originalFetch;
  await vite.close();
  await mf.dispose();
  delete globalThis.__originPricingEnv;
});

const { HOURLY_AREAS } = await vite.ssrLoadModule('/lib/hourly-areas-data.ts');
const { BANGKOK_RATTANAKOSIN_POLYGONS, BANGKOK_THONBURI_POLYGONS } = await vite.ssrLoadModule('/lib/bangkok-zones-data.ts');
const { matchesOriginScope, isAirportPoint, isOriginScope, isBangkokRattanakosinOrAirport, isBangkokThonburi } = await vite.ssrLoadModule('/lib/pricing-origin.ts');
const fareRoute = await vite.ssrLoadModule('/app/api/fare-quote/route.ts');
const { validTransferPrice } = await vite.ssrLoadModule('/lib/booking-quote-check.ts');
const { publishedTransferRoute, resolveTransferRoutePage } = await vite.ssrLoadModule('/lib/transfer-routes-server.ts');
const { invalidatePublishedPricingCache } = await vite.ssrLoadModule('/lib/pricing.ts');

const bangkokArea = HOURLY_AREAS.find((a) => a.slug === 'bangkok');
assert.ok(bangkokArea, 'Bangkok province polygon must exist in hourly-areas-data.ts');
const bangkokPolygons = bangkokArea.polygons.map((ring) => ring.map(([lat, lng]) => ({ lat, lng })));
const pattayaMainlandPolygons = [HOURLY_AREAS.find((a) => a.slug === 'pattaya').polygons[0].map(([lat, lng]) => ({ lat, lng }))];
const ayutthayaPolygons = [HOURLY_AREAS.find((a) => a.slug === 'ayutthaya').polygons[0].map(([lat, lng]) => ({ lat, lng }))];
const phuketRaw = HOURLY_AREAS.find((a) => a.slug === 'phuket');
const phuketDrivablePolygons = [phuketRaw.polygons[2], phuketRaw.polygons[1]].map((ring) => ring.map(([lat, lng]) => ({ lat, lng })));

const places = {
  bkk: { latitude: 13.69, longitude: 100.7501 },
  dmk: { latitude: 13.9126, longitude: 100.6067 },
  sukhumvit: { latitude: 13.7262, longitude: 100.5698 },
  siam: { latitude: 13.7466, longitude: 100.5347 },
  iconsiam: { latitude: 13.7267, longitude: 100.5105 },
  bangbon: { latitude: 13.6592, longitude: 100.3991 },
  pattaya: { latitude: 12.9346, longitude: 100.8836 },
  voyagePattaya: { latitude: 12.9508, longitude: 100.8891 },
  kohLarn: { latitude: 12.918, longitude: 100.778 },
  ayutthaya: { latitude: 14.3532, longitude: 100.5689 },
  hkt: { latitude: 8.1132, longitude: 98.3169 },
  patong: { latitude: 7.8961, longitude: 98.2966 },
  kata: { latitude: 7.8204, longitude: 98.2995 },
  kohSirey: { latitude: 7.882, longitude: 98.431 },
  khaoLak: { latitude: 8.6441, longitude: 98.252 },
  kohRacha: { latitude: 7.603, longitude: 98.366 },
  impactNonthaburi: { latitude: 13.9118, longitude: 100.548 },
};

globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.startsWith('https://places.googleapis.com/v1/places/')) {
    const id = u.split('/').at(-1).split('?')[0];
    return Response.json({ id, formattedAddress: id, location: places[id] });
  }
  if (u.startsWith('https://routes.googleapis.com/')) {
    return Response.json({ routes: [{ distanceMeters: 31000, duration: '2100s', polyline: { encodedPolyline: 'abc' } }] });
  }
  throw Error('Unexpected network: ' + u);
};

const date = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
let seq = 0;

async function quote(pickupPlaceId, dropoffPlaceId) {
  const response = await fareRoute.POST(
    new Request('https://waydidi.com/api/fare-quote', {
      method: 'POST',
      headers: {
        origin: 'https://waydidi.com',
        'content-type': 'application/json',
        'cf-connecting-ip': `origin-test-${seq++}`,
      },
      body: JSON.stringify({
        pickupPlaceId,
        dropoffPlaceId,
        pickupDate: date,
        pickupTime: '12:30',
        timezone: 'Asia/Bangkok',
      }),
    }),
  );
  return { status: response.status, body: await response.json() };
}

// Retired classes (Comfort BMW) may still sit in D1 but are never quoted.
const withoutRetired = (prices) => Object.fromEntries(Object.entries(prices).filter(([k]) => k !== 'comfort_bmw'));

const BANGKOK_AIRPORT_PRICES = {
  economy_sedan: 700,
  comfort_sedan: 900,
  comfort_bmw: 1300,
  comfort_suv: 900,
  premium_minivan: 1300,
  luxury_minivan: 2500,
};

async function seedArea({ id, code, priority = 80, pricingType = 'fixed', originCode = 'BKK_DMK_BIDIR', polygons = bangkokPolygons, prices = BANGKOK_AIRPORT_PRICES }) {
  await d1
    .prepare(
      "INSERT INTO pricing_areas(id,name,code,pricing_type,priority,status,published_geometry_json,version,created_at,updated_at) VALUES(?,?,?,?,?,'published',?,1,'x','x')",
    )
    .bind(id, id, code, pricingType, priority, JSON.stringify(polygons))
    .run();
  for (const [vehicleId, amount] of Object.entries(prices)) {
    await d1
      .prepare(
        "INSERT INTO pricing_rules(id,area_id,origin_code,vehicle_id,base_price,included_distance_km,extra_price_per_km,fixed_price,active,version,updated_at) VALUES(?,?,?,?,?,35,0,?,1,1,'x')",
      )
      .bind(`${id}-${vehicleId}`, id, originCode, vehicleId, amount, pricingType === 'fixed' ? amount : null)
      .run();
  }
}

beforeEach(async () => {
  invalidatePublishedPricingCache();
  await d1.prepare('DELETE FROM pricing_rules').run();
  await d1.prepare('DELETE FROM fare_quotes').run();
  await d1.prepare('DELETE FROM pricing_areas').run();
});

test('pure origin scope matching handles BKK, DMK, bidirectional, ANY, and fails closed on unknown/missing origin', () => {
  const bkk = { lat: 13.69, lng: 100.7501 };
  const dmk = { lat: 13.9126, lng: 100.6067 };
  const sukhumvit = { lat: 13.7262, lng: 100.5698 };
  const pattaya = { lat: 12.9346, lng: 100.8836 };
  const impact = { lat: 13.9118, lng: 100.548 };

  assert.equal(isAirportPoint(bkk, 'BKK'), true);
  assert.equal(isAirportPoint(dmk, 'DMK'), true);
  assert.equal(isAirportPoint(impact, 'DMK'), false);
  assert.equal(isAirportPoint(sukhumvit, 'BKK'), false);
  assert.equal(isOriginScope('BKK_DMK_BIDIR'), true);
  assert.equal(isOriginScope('UNKNOWN'), false);

  // BKK_DMK_BIDIR matches inbound & outbound for BKK and DMK, rejects non-airport and non-Bangkok
  assert.equal(matchesOriginScope('BKK_DMK_BIDIR', sukhumvit, bangkokPolygons, bkk), true);
  assert.equal(matchesOriginScope('BKK_DMK_BIDIR', sukhumvit, bangkokPolygons, dmk), true);
  assert.equal(matchesOriginScope('BKK_DMK_BIDIR', bkk, bangkokPolygons, sukhumvit), true);
  assert.equal(matchesOriginScope('BKK_DMK_BIDIR', dmk, bangkokPolygons, sukhumvit), true);
  assert.equal(matchesOriginScope('BKK_DMK_BIDIR', sukhumvit, bangkokPolygons, pattaya), false);
  assert.equal(matchesOriginScope('BKK_DMK_BIDIR', sukhumvit, bangkokPolygons, null), false);
  assert.equal(matchesOriginScope('BKK_DMK_BIDIR', impact, bangkokPolygons, dmk), false);

  // One-way BKK_DMK does NOT match Bangkok -> BKK
  assert.equal(matchesOriginScope('BKK_DMK', sukhumvit, bangkokPolygons, bkk), true);
  assert.equal(matchesOriginScope('BKK_DMK', bkk, bangkokPolygons, sukhumvit), false);

  // Unknown origin scope fails closed
  assert.equal(matchesOriginScope('SOMETHING_ELSE', sukhumvit, bangkokPolygons, bkk), false);

  // ANY works without origin
  assert.equal(matchesOriginScope('ANY', sukhumvit, bangkokPolygons), true);
});

test('BKK/DMK <-> Bangkok province quotes exact 5 vehicle prices both ways (stale Comfort BMW rule ignored) and blocks intercity/intra-city leaks', async () => {
  await seedArea({ id: 'bkk-dmk-bangkok', code: 'BKK_DMK_BANGKOK', priority: 80, originCode: 'BKK_DMK_BIDIR' });

  for (const [pickup, dropoff] of [
    ['dmk', 'sukhumvit'],
    ['bkk', 'sukhumvit'],
    ['sukhumvit', 'bkk'],
    ['sukhumvit', 'dmk'],
  ]) {
    const { status, body } = await quote(pickup, dropoff);
    assert.equal(status, 200, `${pickup} -> ${dropoff}: ${JSON.stringify(body)}`);
    assert.deepEqual(
      Object.fromEntries(Object.entries(body.prices).map(([k, v]) => [k, v.total])),
      withoutRetired(BANGKOK_AIRPORT_PRICES),
    );
    const savedQuote = await d1.prepare('SELECT * FROM fare_quotes WHERE id=?').bind(body.quoteId).first();
    assert.equal(
      await validTransferPrice(
        {
          id: savedQuote.id,
          areaId: savedQuote.area_id,
          areaName: savedQuote.area_name,
          pickupPlaceId: savedQuote.pickup_place_id,
          dropoffPlaceId: savedQuote.dropoff_place_id,
          pickupText: savedQuote.pickup_text,
          dropoffText: savedQuote.dropoff_text,
          distanceMeters: savedQuote.distance_meters,
          durationSeconds: savedQuote.duration_seconds,
          routePolyline: savedQuote.route_polyline,
          pickupLatitude: savedQuote.pickup_latitude,
          pickupLongitude: savedQuote.pickup_longitude,
          dropoffLatitude: savedQuote.dropoff_latitude,
          dropoffLongitude: savedQuote.dropoff_longitude,
          vehiclePricesJson: savedQuote.vehicle_prices_json,
          pricingVersion: savedQuote.pricing_version,
          departureDate: savedQuote.departure_date,
          departureTime: savedQuote.departure_time,
          timezone: savedQuote.timezone,
          expiresAt: savedQuote.expires_at,
          createdAt: savedQuote.created_at,
        },
        'comfort_sedan',
      ),
      true,
      `validTransferPrice failed for ${pickup} -> ${dropoff}`,
    );
  }

  // Must NOT match Pattaya -> Bangkok, Bangkok -> Bangkok, BKK -> Pattaya, or DMK -> Nonthaburi
  for (const [pickup, dropoff] of [
    ['pattaya', 'sukhumvit'],
    ['siam', 'sukhumvit'],
    ['bkk', 'pattaya'],
    ['dmk', 'impactNonthaburi'],
  ]) {
    const { status, body } = await quote(pickup, dropoff);
    assert.equal(status, 422, `${pickup} -> ${dropoff} should be manual review, got ${JSON.stringify(body)}`);
    assert.equal(body.manualReview, true);
  }
});

test('priority fallback allows an ANY Bangkok area to serve intercity routes without overriding airport rate', async () => {
  await seedArea({ id: 'bkk-dmk-bangkok', code: 'BKK_DMK_BANGKOK', priority: 80, originCode: 'BKK_DMK_BIDIR' });
  await seedArea({
    id: 'bangkok-general',
    code: 'BANGKOK_GENERAL',
    priority: 50,
    originCode: 'ANY',
    prices: {
      economy_sedan: 2200,
      comfort_sedan: 2600,
      comfort_bmw: 3000,
      comfort_suv: 2800,
      premium_minivan: 3500,
      luxury_minivan: 6000,
    },
  });

  const airportQuote = await quote('bkk', 'sukhumvit');
  assert.equal(airportQuote.status, 200);
  assert.equal(airportQuote.body.prices.economy_sedan.total, 700);

  const pattayaQuote = await quote('pattaya', 'sukhumvit');
  assert.equal(pattayaQuote.status, 200);
  assert.equal(pattayaQuote.body.prices.economy_sedan.total, 2200);
  assert.equal('comfort_bmw' in pattayaQuote.body.prices, false);
});

test('curated transfer route pages respect origin scope (price BKK/DMK <-> Bangkok, skip Pattaya -> Bangkok)', async () => {
  await seedArea({ id: 'bkk-dmk-bangkok', code: 'BKK_DMK_BANGKOK', priority: 80, originCode: 'BKK_DMK_BIDIR' });
  globalThis.__originPricingEnv.TRANSFER_ROUTE_PAGES = '1';
  try {
    const bkkToBkkCity = await publishedTransferRoute('bkk-airport-to-bangkok');
    const bkkCityToBkk = await publishedTransferRoute('bangkok-to-bkk-airport');
    const dmkToBkkCity = await publishedTransferRoute('dmk-airport-to-bangkok');
    const pattayaToBkk = await publishedTransferRoute('pattaya-to-bangkok');

    assert.equal(bkkToBkkCity?.pricesMinor.economy_sedan, 70000);
    assert.equal(bkkToBkkCity?.pricesMinor.comfort_bmw, undefined);
    assert.equal(bkkCityToBkk?.pricesMinor.economy_sedan, 70000);
    assert.equal(dmkToBkkCity?.pricesMinor.luxury_minivan, 250000);
    assert.equal(pattayaToBkk, null);
  } finally {
    delete globalThis.__originPricingEnv.TRANSFER_ROUTE_PAGES;
  }
});

test('resolveTransferRoutePage blocks origin-scope leak for pattaya-to-bangkok when only BKK_DMK_BIDIR exists', async () => {
  await seedArea({ id: 'bkk-dmk-bangkok', code: 'BKK_DMK_BANGKOK', priority: 80, originCode: 'BKK_DMK_BIDIR' });
  try {
    globalThis.__originPricingEnv.TRANSFER_ROUTE_PAGES = '1';
    const leaked = await resolveTransferRoutePage('pattaya-to-bangkok');
    assert.ok(leaked);
    assert.equal(leaked.route.slug, 'pattaya-to-bangkok');
    assert.equal(leaked.pricesMinor, null);
    assert.equal(leaked.indexable, false);

    const bkkIndexable = await resolveTransferRoutePage('bkk-airport-to-bangkok');
    assert.equal(bkkIndexable?.pricesMinor?.economy_sedan, 70000);
    assert.equal(bkkIndexable?.indexable, true);

    globalThis.__originPricingEnv.TRANSFER_ROUTE_PAGES = '0';
    const bkkNotIndexable = await resolveTransferRoutePage('bkk-airport-to-bangkok');
    assert.equal(bkkNotIndexable?.pricesMinor?.economy_sedan, 70000);
    assert.equal(bkkNotIndexable?.indexable, false);

    assert.equal(await resolveTransferRoutePage('unknown-slug'), null);
  } finally {
    delete globalThis.__originPricingEnv.TRANSFER_ROUTE_PAGES;
  }
});

test('Bangkok Rattanakosin vs Thonburi (+100 THB), Pattaya, Ayutthaya, and Phuket (HKT) all quote bidirectionally without leaks', async () => {
  assert.equal(isOriginScope('BKK_RATTANAKOSIN_BIDIR'), true);
  assert.equal(isOriginScope('BKK_THONBURI_BIDIR'), true);
  assert.equal(isOriginScope('HKT_BIDIR'), true);
  assert.equal(isOriginScope('HKT'), true);
  assert.equal(isAirportPoint({ lat: 8.1132, lng: 98.3169 }, 'HKT'), true);
  assert.equal(isAirportPoint({ lat: 7.8961, lng: 98.2966 }, 'HKT'), false);
  assert.equal(isBangkokRattanakosinOrAirport({ lat: 13.7262, lng: 100.5698 }), true);
  assert.equal(isBangkokThonburi({ lat: 13.7267, lng: 100.5105 }), true);
  assert.equal(isBangkokThonburi({ lat: 13.7262, lng: 100.5698 }), false);

  const BKK_EAST = { economy_sedan: 700, comfort_sedan: 800, comfort_bmw: 1300, comfort_suv: 900, premium_minivan: 1300, luxury_minivan: 2600 };
  const BKK_WEST = { economy_sedan: 800, comfort_sedan: 900, comfort_bmw: 1400, comfort_suv: 1000, premium_minivan: 1400, luxury_minivan: 2700 };
  const INTERCITY_EAST = { economy_sedan: 1400, comfort_sedan: 1600, comfort_bmw: 0, comfort_suv: 1700, premium_minivan: 2400, luxury_minivan: 4500 };
  const INTERCITY_WEST = { economy_sedan: 1500, comfort_sedan: 1700, comfort_bmw: 0, comfort_suv: 1800, premium_minivan: 2500, luxury_minivan: 4600 };
  const PHUKET_HKT = { economy_sedan: 800, comfort_sedan: 0, comfort_bmw: 0, comfort_suv: 900, premium_minivan: 1300, luxury_minivan: 0 };

  await seedArea({ id: 'bkk-dmk-bangkok-rattanakosin', code: 'BKK_DMK_BKK_EAST', priority: 80, originCode: 'BKK_DMK_BIDIR', polygons: BANGKOK_RATTANAKOSIN_POLYGONS, prices: BKK_EAST });
  await seedArea({ id: 'bkk-dmk-bangkok-thonburi', code: 'BKK_DMK_BKK_WEST', priority: 85, originCode: 'BKK_DMK_BIDIR', polygons: BANGKOK_THONBURI_POLYGONS, prices: BKK_WEST });
  await seedArea({ id: 'bangkok-east-pattaya', code: 'BKK_EAST_PATTAYA', priority: 75, originCode: 'BKK_RATTANAKOSIN_BIDIR', polygons: pattayaMainlandPolygons, prices: INTERCITY_EAST });
  await seedArea({ id: 'bangkok-west-pattaya', code: 'BKK_WEST_PATTAYA', priority: 76, originCode: 'BKK_THONBURI_BIDIR', polygons: pattayaMainlandPolygons, prices: INTERCITY_WEST });
  await seedArea({ id: 'bangkok-east-ayutthaya', code: 'BKK_EAST_AYUTTHAYA', priority: 75, originCode: 'BKK_RATTANAKOSIN_BIDIR', polygons: ayutthayaPolygons, prices: INTERCITY_EAST });
  await seedArea({ id: 'bangkok-west-ayutthaya', code: 'BKK_WEST_AYUTTHAYA', priority: 76, originCode: 'BKK_THONBURI_BIDIR', polygons: ayutthayaPolygons, prices: INTERCITY_WEST });
  await seedArea({ id: 'hkt-airport-phuket', code: 'HKT_PHUKET', priority: 80, originCode: 'HKT_BIDIR', polygons: phuketDrivablePolygons, prices: PHUKET_HKT });

  const totalsOf = (body) => Object.fromEntries(Object.entries(body.prices).map(([k, v]) => [k, v.total]));

  // Set 2: BKK & DMK <-> Rattanakosin vs Thonburi (+100 THB, stale BMW rules ignored)
  for (const [a, b] of [['bkk', 'sukhumvit'], ['sukhumvit', 'bkk'], ['dmk', 'sukhumvit'], ['sukhumvit', 'dmk']]) {
    const res = await quote(a, b);
    assert.equal(res.status, 200, `${a} -> ${b}`);
    assert.deepEqual(totalsOf(res.body), withoutRetired(BKK_EAST), `${a} -> ${b}`);
  }
  for (const [a, b] of [['bkk', 'iconsiam'], ['iconsiam', 'bkk'], ['dmk', 'iconsiam'], ['iconsiam', 'dmk'], ['bkk', 'bangbon']]) {
    const res = await quote(a, b);
    assert.equal(res.status, 200, `${a} -> ${b}`);
    assert.deepEqual(totalsOf(res.body), withoutRetired(BKK_WEST), `${a} -> ${b}`);
  }

  // Set 1 & Set 3: Bangkok <-> Pattaya (incl. Grande Centre Point Voyage Pattaya) & Ayutthaya
  const expectedEastIntercity = { economy_sedan: 1400, comfort_sedan: 1600, comfort_suv: 1700, premium_minivan: 2400, luxury_minivan: 4500 };
  const expectedWestIntercity = { economy_sedan: 1500, comfort_sedan: 1700, comfort_suv: 1800, premium_minivan: 2500, luxury_minivan: 4600 };
  for (const dest of ['pattaya', 'voyagePattaya', 'ayutthaya']) {
    for (const east of ['bkk', 'dmk', 'sukhumvit']) {
      for (const [a, b] of [[east, dest], [dest, east]]) {
        const res = await quote(a, b);
        assert.equal(res.status, 200, `${a} -> ${b}`);
        assert.deepEqual(totalsOf(res.body), expectedEastIntercity, `${a} -> ${b}`);
        assert.equal('comfort_bmw' in res.body.prices, false, `${a} -> ${b} must omit BMW`);
      }
    }
    for (const [a, b] of [['iconsiam', dest], [dest, 'iconsiam']]) {
      const res = await quote(a, b);
      assert.equal(res.status, 200, `${a} -> ${b}`);
      assert.deepEqual(totalsOf(res.body), expectedWestIntercity, `${a} -> ${b}`);
      assert.equal('comfort_bmw' in res.body.prices, false, `${a} -> ${b} must omit BMW`);
    }
  }

  // Set 4: HKT Airport <-> Phuket drivable areas (only 3 vehicles, optional classes hidden)
  const expectedPhuket = { economy_sedan: 800, comfort_suv: 900, premium_minivan: 1300 };
  for (const [a, b] of [['hkt', 'patong'], ['patong', 'hkt'], ['hkt', 'kata'], ['hkt', 'kohSirey']]) {
    const res = await quote(a, b);
    assert.equal(res.status, 200, `${a} -> ${b}`);
    assert.deepEqual(totalsOf(res.body), expectedPhuket, `${a} -> ${b}`);
  }

  // Negative leak checks: every out-of-scope pair must fail closed to 422 manual review
  for (const [a, b] of [
    ['sukhumvit', 'iconsiam'],
    ['sukhumvit', 'patong'],
    ['patong', 'kata'],
    ['hkt', 'khaoLak'],
    ['hkt', 'kohRacha'],
    ['pattaya', 'ayutthaya'],
    ['impactNonthaburi', 'pattaya'],
    ['bkk', 'kohLarn'],
  ]) {
    const res = await quote(a, b);
    assert.equal(res.status, 422, `${a} -> ${b} must fail closed, got ${JSON.stringify(res.body)}`);
    assert.equal(res.body.manualReview, true);
  }

  // Curated SEO transfer pages pick up live D1 pricing across all 4 sets and fail closed on unpriced routes
  globalThis.__originPricingEnv.TRANSFER_ROUTE_PAGES = '1';
  try {
    for (const slug of ['bangkok-to-pattaya', 'bkk-airport-to-pattaya', 'dmk-airport-to-pattaya', 'bangkok-to-ayutthaya', 'ayutthaya-to-bangkok', 'dmk-airport-to-ayutthaya']) {
      const page = await resolveTransferRoutePage(slug);
      assert.equal(page?.pricesMinor?.economy_sedan, 140000, slug);
      assert.equal(page?.pricesMinor?.luxury_minivan, 450000, slug);
      assert.equal('comfort_bmw' in (page?.pricesMinor ?? {}), false, `${slug} must omit BMW`);
      assert.equal(page?.indexable, true, slug);
    }
    for (const slug of ['phuket-airport-to-patong', 'phuket-airport-to-kata']) {
      const page = await resolveTransferRoutePage(slug);
      assert.deepEqual(page?.pricesMinor, { economy_sedan: 80000, comfort_suv: 90000, premium_minivan: 130000 }, slug);
      assert.equal(page?.indexable, true, slug);
    }
    for (const slug of ['bkk-airport-to-bangkok', 'dmk-airport-to-bangkok']) {
      const page = await resolveTransferRoutePage(slug);
      assert.equal(page?.pricesMinor?.economy_sedan, 70000, slug);
      assert.equal(page?.pricesMinor?.comfort_sedan, 80000, slug);
      assert.equal('comfort_bmw' in (page?.pricesMinor ?? {}), false, slug);
      assert.equal(page?.pricesMinor?.luxury_minivan, 260000, slug);
      assert.equal(page?.indexable, true, slug);
    }
    for (const slug of ['bangkok-to-chiang-mai', 'phuket-airport-to-khao-lak']) {
      const page = await resolveTransferRoutePage(slug);
      assert.equal(page?.pricesMinor, null, slug);
      assert.equal(page?.indexable, false, slug);
    }
  } finally {
    delete globalThis.__originPricingEnv.TRANSFER_ROUTE_PAGES;
  }
});
