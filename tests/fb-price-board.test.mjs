import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vite = await createServer({
  root,
  configFile: false,
  appType: 'custom',
  resolve: { alias: { '@': root } },
  plugins: [
    {
      name: 'pb-stub',
      enforce: 'pre',
      resolveId(id) {
        if (id === 'cloudflare:workers') return '\0pb-env';
        if (id === '@/lib/pricing' || id.endsWith('/lib/pricing')) return '\0pb-pricing';
      },
      load(id) {
        if (id === '\0pb-env') return 'export const env = {};';
        if (id === '\0pb-pricing') {
          return 'export async function matchPublishedArea(){return null;} export async function pricesForArea(){return {};} export async function loadPublishedPricingSnapshot(){return {matchArea:()=>null,pricesForArea:()=>({})};}';
        }
      },
    },
  ],
  server: { middlewareMode: true },
});
after(() => vite.close());

const pb = await vite.ssrLoadModule('/lib/fb-price-board.ts');
const rules = await vite.ssrLoadModule('/lib/post-helper-rules.ts');

test('matchTransferRouteFromText matches canonical routes in both directions across aliases', () => {
  const cases = [
    ['How much for a taxi from BKK to Pattaya for 4 adults?', 'bkk-airport-to-pattaya'],
    ['Need private van from Pattaya back to Suvarnabhumi Airport', 'pattaya-to-bkk-airport'],
    ['Landing at DMK late, heading straight to Hua Hin', 'dmk-airport-to-hua-hin'],
    ['Private driver from HKT to Khao Lak for family of 4', 'phuket-airport-to-khao-lak'],
    ['Patong to Phuket Airport early morning flight', 'patong-to-phuket-airport'],
    ['Transfer from KBV to Ao Nang please', 'krabi-airport-to-ao-nang'],
    ['Looking for a car from CNX to Chiang Rai', 'chiang-mai-airport-to-chiang-rai'],
    ['Pickup from U-Tapao to Pattaya', 'u-tapao-airport-to-pattaya'],
    ['BKK airport to Koh Chang ferry pier for 3 people', 'bkk-airport-to-koh-chang-ferry-pier'],
    ['Bangkok city to Koh Kood / Laem Sok pier', 'bangkok-to-laem-sok-pier'],
    ['Pattaya to Ban Phe pier for Koh Samet', 'pattaya-to-ban-phe-pier'],
    ['Suvarnabhumi to Laem Chabang cruise port', 'bkk-airport-to-laem-chabang'],
    ['Day transfer from Bangkok to Ayutthaya', 'bangkok-to-ayutthaya'],
    ['Transfer to Pattaya from BKK airport tomorrow', 'bkk-airport-to-pattaya'],
    ['Taxi from Sukhumvit to Kanchanaburi', 'bangkok-to-kanchanaburi'],
    ['Bangkok to Khao Yai Pak Chong', 'bangkok-to-khao-yai'],
    ['Bangkok to Chiang Mai (CNX)', 'bangkok-to-chiang-mai'],
  ];
  for (const [text, wantSlug] of cases) {
    const matched = pb.matchTransferRouteFromText(null, text);
    assert.ok(matched, `expected route for: ${text}`);
    assert.equal(matched.slug, wantSlug, text);
  }
});

test('matchTransferRouteFromText prefers explicit router route and rejects ambiguous single-place posts', () => {
  const fromRouter = pb.matchTransferRouteFromText(
    { pickup: 'Don Mueang', dropoff: 'Pattaya', passengers: 3, bags: 3 },
    'Looking for a ride tomorrow',
  );
  assert.equal(fromRouter?.slug, 'dmk-airport-to-pattaya');

  // Ambiguous single-place or compound-name posts must return null (never invent a second endpoint).
  for (const text of [
    'Any good restaurants in Pattaya?',
    'Landing at Suvarnabhumi Airport Bangkok at 11pm',
    'Landing at Bangkok Suvarnabhumi Airport tomorrow',
    'How is the weather in Phuket this week?',
    'Taxi around Hua Hin needed',
    'Looking for a driver from Tokyo to Osaka',
  ]) {
    assert.equal(pb.matchTransferRouteFromText(null, text), null, `should reject: ${text}`);
  }
});

test('quoteFromPriceBoard prices strictly from live D1 rules, converts minor units to THB, filters by capacity, and omits per-person splits', async () => {
  const fakeDeps = {
    matchArea: async () => ({ id: 'area-pattaya', pricingType: 'distance' }),
    prices: async () => ({
      economy_sedan: { total: 1500 },
      comfort_sedan: { total: 1800 },
      comfort_suv: { total: 2100 },
      premium_minivan: { total: 2700 },
    }),
  };

  // 2 adults, 2 bags -> Economy Sedan fits (THB 1,500 per car, no per-person split).
  const sedan = await pb.quoteFromPriceBoard(
    null,
    'How much is a taxi from BKK to Pattaya for 2 adults with 2 bags?',
    fakeDeps,
  );
  assert.equal(sedan.ok, true);
  assert.equal(sedan.matchedRoute.slug, 'bkk-airport-to-pattaya');
  assert.equal(sedan.cars[0].vehicle, 'economy_sedan');
  assert.equal(sedan.cars[0].price, 1500);
  assert.equal('perPersonThb' in sedan, false);
  assert.equal(sedan.notes.length, 2);
  assert.equal(sedan.notes[0], 'Private car, fixed price per car (not per person), highway tolls included.');
  assert.match(sedan.notes[1], /^About .+ drive\.$/);
  assert.ok(sedan.notes.every((n) => !/About THB .* per person/i.test(n)));

  // 3 adults, 2 bags -> Economy Sedan carries 1-2, so the Comfort Sedan is the first fit (THB 1,800 per car).
  const comfort = await pb.quoteFromPriceBoard(
    null,
    'How much is a taxi from BKK to Pattaya for 3 adults with 2 bags?',
    fakeDeps,
  );
  assert.equal(comfort.ok, true);
  assert.equal(comfort.cars[0].vehicle, 'comfort_sedan');
  assert.equal(comfort.cars[0].price, 1800);
  assert.equal('perPersonThb' in comfort, false);
  assert.equal(comfort.notes.length, 2);
  assert.ok(comfort.notes.every((n) => !/About THB .* per person/i.test(n)));

  // 4 adults, 4 large suitcases -> sedan excluded, SUV (2100) fits first with no per-person split.
  const suv = await pb.quoteFromPriceBoard(
    null,
    'How much from BKK to Pattaya for 4 adults with 4 large suitcases?',
    fakeDeps,
  );
  assert.equal(suv.ok, true);
  assert.equal(suv.cars[0].vehicle, 'comfort_suv');
  assert.equal(suv.cars[0].price, 2100);
  assert.equal('perPersonThb' in suv, false);
  assert.equal(suv.notes.length, 2);
  assert.ok(suv.notes.every((n) => !/About THB .* per person/i.test(n)));

  // Manual area or missing D1 prices -> fail closed, zero hardcoded fallback fares.
  const manual = await pb.quoteFromPriceBoard(null, 'BKK to Pattaya for 2 people', {
    matchArea: async () => ({ id: 'area-manual', pricingType: 'manual' }),
    prices: async () => ({ economy_sedan: { total: 1500 } }),
  });
  assert.equal(manual.ok, false);

  const emptyD1 = await pb.quoteFromPriceBoard(null, 'BKK to Pattaya for 2 people', {
    matchArea: async () => ({ id: 'area-empty', pricingType: 'distance' }),
    prices: async () => ({}),
  });
  assert.equal(emptyD1.ok, false);

  // Over 10 passengers -> handover.
  const tooMany = await pb.quoteFromPriceBoard(
    { pickup: 'BKK', dropoff: 'Pattaya', passengers: 14, bags: 10 },
    'BKK to Pattaya for 14 people',
    fakeDeps,
  );
  assert.equal(tooMany.ok, false);
});

test('Hallucination Price Guard permits exact live car fares + post/fact prices, and blocks per-person splits and invented THB figures', () => {
  const verifiedFacts = [
    { claim: 'Airport Rail Link costs 45 baht to Phaya Thai', category: 'fees', sources: [], label: 'official', risky: true },
  ];

  // Approved exact car fare + verified fact + post-mentioned price -> ok.
  const okAudit = rules.auditCommentPrices(
    'Solo with a backpack, the Airport Rail Link at 45 baht works great, though a taxi at 2,000 baht feels steep. For 3 people, our private sedan starts from THB 1,500 per car, tolls included.',
    [1500, 2100],
    'Someone quoted me 2,000 baht for BKK to Pattaya for 3 people, is that normal?',
    verifiedFacts,
    { passengers: 3 },
  );
  assert.equal(okAudit.ok, true);
  assert.deepEqual(okAudit.unverifiedPrices, []);

  // Per-person divided splits are strictly blocked (1500/3 = 500, 2100/4 = 525, rounded 530).
  const split500 = rules.auditCommentPrices(
    'For 3 people, our sedan starts from THB 1,500 (about 500 THB per person, tolls included).',
    [1500, 2100],
    'How much for BKK to Pattaya for 3 people?',
    verifiedFacts,
    { passengers: 3 },
  );
  assert.equal(split500.ok, false);
  assert.deepEqual(split500.unverifiedPrices, [500]);

  const split525 = rules.auditCommentPrices(
    'Our SUV is THB 2,100 (about THB 525 per person for 4 people).',
    [2100],
    '4 adults BKK to Pattaya',
    [],
    { passengers: 4 },
  );
  assert.equal(split525.ok, false);
  assert.deepEqual(split525.unverifiedPrices, [525]);

  const split530 = rules.auditCommentPrices(
    'About 530 THB each for 4 people in our SUV (THB 2,100).',
    [2100],
    '4 adults BKK to Pattaya',
    [],
    { passengers: 4 },
  );
  assert.equal(split530.ok, false);
  assert.deepEqual(split530.unverifiedPrices, [530]);

  const badSplit = rules.auditCommentPrices('About 560 THB each for 4 people.', [2100], '4 adults BKK to Pattaya', [], { passengers: 4 });
  assert.equal(badSplit.ok, false);
  assert.deepEqual(badSplit.unverifiedPrices, [560]);

  // Hallucinated THB figures with no quote -> blocked and stripped cleanly.
  const hallucinated = rules.auditCommentPrices(
    'Four suitcases will not fit a normal sedan trunk. Our private SUV starts from THB 1,800 or ฿2,200 all-in. Roads take 2 hours and we wait 60 mins free.',
    [],
    'How much from BKK to Pattaya for 4 adults?',
    [],
  );
  assert.equal(hallucinated.ok, false);
  assert.deepEqual(hallucinated.unverifiedPrices, [1800, 2200]);

  const stripped = rules.stripUnverifiedPriceClaims(
    'Four suitcases will not fit a normal sedan trunk. Our private SUV starts from THB 1,800 all-in. Roads take 2 hours and we wait 60 mins free.',
    hallucinated.unverifiedPrices,
  );
  assert.doesNotMatch(stripped, /1,800|THB/);
  assert.match(stripped, /Four suitcases will not fit a normal sedan trunk\./);
  assert.match(stripped, /Roads take 2 hours and we wait 60 mins free\./);

  // Phone numbers, durations, and years are never treated as THB prices.
  const noFalsePositive = rules.auditCommentPrices(
    'Flight tracked with 60 mins free waiting in 2026. Message WhatsApp +66 63 206 4884.',
    [],
    'Landing at BKK',
    [],
  );
  assert.equal(noFalsePositive.ok, true);
  assert.deepEqual(noFalsePositive.foundPricesThb, []);
});
