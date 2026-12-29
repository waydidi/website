import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { Miniflare } from 'miniflare';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { readFile, readdir } from 'node:fs/promises';
import { migrationStatements } from './helpers/migrations.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("test")}}',
  compatibilityDate: '2026-05-22',
  d1Databases: ['DB'],
});
const db = await mf.getD1Database('DB');
for (const name of (await readdir(root + '/drizzle')).filter((n) => n.endsWith('.sql')).sort()) {
  const statements = migrationStatements(await readFile(root + '/drizzle/' + name, 'utf8'));
  if (statements.length) await db.batch(statements.map((sql) => db.prepare(sql)));
}

globalThis.__promotionEnv = { DB: db };
globalThis.__promotionAdmin = { id: 'test-owner', role: 'owner' };

const vite = await createServer({
  root,
  configFile: false,
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { '@': root } },
  plugins: [
    {
      name: 'promotion-test-boundaries',
      enforce: 'pre',
      resolveId(id) {
        if (id === 'cloudflare:workers') return '\0promotion-env';
        if (id.endsWith('/lib/admin')) return '\0promotion-admin';
      },
      load(id) {
        if (id === '\0promotion-env') return 'export const env=globalThis.__promotionEnv';
        if (id === '\0promotion-admin') return 'export async function getWaydidiAdmin(){return globalThis.__promotionAdmin}';
      },
    },
  ],
  server: { middlewareMode: true, hmr: false },
});
after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__promotionEnv;
  delete globalThis.__promotionAdmin;
});

const content = await vite.ssrLoadModule('/lib/promotion-content.ts');
const store = await vite.ssrLoadModule('/lib/promotion-pages.ts');
const promo = await vite.ssrLoadModule('/lib/promo-admin.ts');
const api = await vite.ssrLoadModule('/app/api/admin/promotions/route.ts');
const redemptions = await vite.ssrLoadModule('/app/api/admin/promotions/[id]/redemptions/route.ts');
const imageUpload = await vite.ssrLoadModule('/app/api/admin/promotions/images/route.ts');
const imageServe = await vite.ssrLoadModule('/app/api/promotion-images/[name]/route.ts');

const input = (code, extra = {}) => ({
  code,
  title: 'Bangkok escape',
  discountType: 'percent',
  discountValue: 10,
  minFare: 0,
  perCustomerLimit: 1,
  firstBookingOnly: false,
  service: 'any',
  vehicles: [],
  offerTerms: ['Subject to availability.'],
  showOnHomepage: false,
  status: 'draft',
  page: {
    ...content.emptyPromotionContent(),
    slug: code.toLowerCase(),
    excerpt: 'Your Bangkok journey',
    body: '## An original offer\n\nEnjoy Thailand.',
    published: false,
  },
  ...extra,
});

const request = (body) =>
  new Request('https://waydidi.com/api/admin/promotions', {
    method: 'POST',
    headers: { origin: 'https://waydidi.com', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

test('promotion content validates safe addresses, image origins, Bangkok dates, and all 5 vehicle classes', () => {
  assert.equal(content.promotionSlug(' Bangkok Airport — SAVE! '), 'bangkok-airport-save');
  assert.equal(content.promotionDate('2028-03-25T18:30:00.000Z'), '26/03/2028');
  assert.equal(
    content.promotionPageSchema.safeParse({
      ...content.emptyPromotionContent(),
      slug: 'safe',
      image: 'javascript:alert(1)',
    }).success,
    false,
  );
  assert.equal(promo.promoInputSchema.safeParse(input('CHECK', { startsAt: 'not-a-date' })).success, false);

  const allFiveVehicles = [
    'economy_sedan',
    'comfort_sedan',
    'comfort_suv',
    'premium_minivan',
    'luxury_minivan',
  ];
  const parsed = promo.promoInputSchema.safeParse(input('ALLFIVE', { vehicles: allFiveVehicles }));
  assert.equal(parsed.success, true);
  assert.deepEqual(parsed.data.vehicles, allFiveVehicles);
  // The retired Comfort BMW can no longer be saved on a promotion.
  assert.equal(promo.promoInputSchema.safeParse(input('BMWONLY', { vehicles: ['comfort_bmw'] })).success, false);
  assert.equal(promo.promoInputSchema.safeParse(input('BMWMIX', { vehicles: ['economy_sedan', 'comfort_bmw'] })).success, false);
  // Old promotions still open: the editor loader strips it and flags a BMW-only promo that became empty.
  assert.deepEqual(promo.stripRetiredPromoVehicles(['economy_sedan', 'comfort_bmw']), { vehicles: ['economy_sedan'], strippedRetired: true, emptiedByStrip: false });
  assert.deepEqual(promo.stripRetiredPromoVehicles(['comfort_bmw']), { vehicles: [], strippedRetired: true, emptiedByStrip: true });
  assert.deepEqual(promo.stripRetiredPromoVehicles([]), { vehicles: [], strippedRetired: false, emptiedByStrip: false });
  assert.deepEqual(promo.stripRetiredPromoVehicles('nope'), { vehicles: [], strippedRetired: false, emptiedByStrip: false });
});

test('real save atomically stores campaign rules and page, and drafts never leak', async () => {
  await store.ensurePromotionPages();
  await store.ensurePromotionPages();
  const saved = await promo.savePromotion(promo.promoInputSchema.parse(input('PAGEA')));
  assert.equal(saved.ok, true);
  assert.equal((await db.prepare('SELECT code FROM promo_codes WHERE id=?').bind(saved.id).first()).code, 'PAGEA');
  assert.equal((await store.promotionContent(saved.id)).slug, 'pagea');
  assert.equal(await store.publishedPromotionPage('pagea'), null);

  assert.equal(
    (
      await promo.savePromotion(
        promo.promoInputSchema.parse(
          input('PAGEA', { id: saved.id, status: 'active', page: { ...input('PAGEA').page, published: true } }),
        ),
      )
    ).ok,
    true,
  );
  assert.equal((await store.publishedPromotionPage('pagea')).code, 'PAGEA');

  const changed = await promo.savePromotion(
    promo.promoInputSchema.parse(
      input('PAGEA', { id: saved.id, status: 'active', page: { ...input('PAGEA').page, slug: 'renamed', published: true } }),
    ),
  );
  assert.equal(changed.ok, false);
  assert.equal((await store.publishedPromotionPage('pagea')).code, 'PAGEA');

  // Verify the DB trigger itself enforces promotion_permalink_locked even on direct UPDATE.
  await assert.rejects(
    db.prepare("UPDATE promotion_pages SET slug='direct-rename' WHERE promo_id=?").bind(saved.id).run(),
    /promotion_permalink_locked/,
  );

  const clash = await promo.savePromotion(
    promo.promoInputSchema.parse(input('PAGEB', { page: { ...input('PAGEB').page, slug: 'pagea' } })),
  );
  assert.equal(clash.ok, false);
  assert.equal(await db.prepare("SELECT id FROM promo_codes WHERE code='PAGEB'").first(), null);
});

test('paused, draft, scheduled and expired offers are excluded from public index, details, and monthly summary', async () => {
  for (const [code, extra] of [
    ['DRAFTONLY', { status: 'draft' }],
    ['PAUSED', { status: 'paused' }],
    ['FUTURE', { status: 'active', startsAt: '2099-01-01T00:00:00.000Z' }],
    ['EXPIRED', { status: 'active', endsAt: '2000-01-01T00:00:00.000Z' }],
  ]) {
    await promo.savePromotion(
      promo.promoInputSchema.parse(input(code, { ...extra, page: { ...input(code).page, published: true } })),
    );
    assert.equal(await store.publishedPromotionPage(code.toLowerCase()), null);
  }
  const live = await store.publishedPromotionPages();
  assert.equal(live.some((row) => ['draftonly', 'paused', 'future', 'expired'].includes(row.slug)), false);

  const monthly = await store.publicMonthlyPromotions();
  assert.equal(
    monthly.some((row) => ['DRAFTONLY', 'PAUSED', 'FUTURE', 'EXPIRED'].includes(row.code)),
    false,
  );
});

test('publicMonthlyPromotions returns active codes with or without published pages without leaking unpublished slugs', async () => {
  // Active code with NO promotion_pages row at all
  const noPageInput = input('NOPAGE', { status: 'active', firstBookingOnly: true });
  delete noPageInput.page;
  const noPageSaved = await promo.savePromotion(promo.promoInputSchema.parse(noPageInput));
  assert.equal(noPageSaved.ok, true);

  // Active code with an UNPUBLISHED draft page (must appear in monthly summary, but slug/excerpt/image MUST be null)
  const unpubSaved = await promo.savePromotion(
    promo.promoInputSchema.parse(
      input('UNPUBPAGE', {
        status: 'active',
        firstBookingOnly: false,
        page: {
          ...content.emptyPromotionContent(),
          slug: 'secret-unpublished-slug',
          excerpt: 'Secret draft excerpt',
          body: 'Draft body',
          published: false,
        },
      }),
    ),
  );
  assert.equal(unpubSaved.ok, true);

  // Active code with a PUBLISHED page (must expose slug & excerpt)
  const pubSaved = await promo.savePromotion(
    promo.promoInputSchema.parse(
      input('PUBPAGE', {
        status: 'active',
        firstBookingOnly: false,
        page: {
          ...content.emptyPromotionContent(),
          slug: 'live-monthly-offer',
          excerpt: 'Visible monthly excerpt',
          body: 'Published body',
          published: true,
        },
      }),
    ),
  );
  assert.equal(pubSaved.ok, true);

  const monthly = await store.publicMonthlyPromotions();
  const byCode = new Map(monthly.map((row) => [row.code, row]));

  assert.ok(byCode.has('NOPAGE'));
  assert.equal(byCode.get('NOPAGE').slug, null);
  assert.equal(byCode.get('NOPAGE').excerpt, null);
  assert.equal(byCode.get('NOPAGE').first_booking_only, 1);

  assert.ok(byCode.has('UNPUBPAGE'));
  assert.equal(byCode.get('UNPUBPAGE').slug, null, 'Unpublished page slug must never leak');
  assert.equal(byCode.get('UNPUBPAGE').excerpt, null, 'Unpublished page excerpt must never leak');
  assert.equal(byCode.get('UNPUBPAGE').image, null);
  assert.equal(byCode.get('UNPUBPAGE').image_alt, null);

  assert.ok(byCode.has('PUBPAGE'));
  assert.equal(byCode.get('PUBPAGE').slug, 'live-monthly-offer');
  assert.equal(byCode.get('PUBPAGE').excerpt, 'Visible monthly excerpt');

  // Ordering: first_booking_only DESC comes first
  assert.equal(monthly[0].first_booking_only, 1);
  assert.equal(monthly[0].code, 'NOPAGE');
});

test('database constraints roll back the rule update when page mutation fails', async () => {
  const saved = await promo.savePromotion(promo.promoInputSchema.parse(input('ROLLBACK')));
  await db
    .prepare(
      "CREATE TRIGGER reject_promotion_page BEFORE UPDATE ON promotion_pages WHEN NEW.promo_id='" +
        saved.id +
        "' BEGIN SELECT RAISE(ABORT, 'test page failure'); END",
    )
    .run();
  await assert.rejects(
    promo.savePromotion(promo.promoInputSchema.parse(input('ROLLBACK', { id: saved.id, title: 'Must not survive failure' }))),
  );
  assert.equal((await db.prepare('SELECT title FROM promo_codes WHERE id=?').bind(saved.id).first()).title, 'Bangkok escape');
  await db.prepare('DROP TRIGGER reject_promotion_page').run();
});

test('campaign APIs reject signed-out and non-owner staff, validate image magic bytes, and accept valid owner saves', async () => {
  const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  const makeUploadReq = (bytes, mime = 'image/png', name = 'banner.png') => {
    const form = new FormData();
    form.set('file', new File([bytes], name, { type: mime }));
    return new Request('https://waydidi.com/api/admin/promotions/images', {
      method: 'POST',
      headers: { origin: 'https://waydidi.com' },
      body: form,
    });
  };

  try {
    globalThis.__promotionAdmin = null;
    assert.equal((await api.POST(request(input('DENIED')))).status, 401);
    assert.equal((await imageUpload.POST(makeUploadReq(pngBytes))).status, 401);

    globalThis.__promotionAdmin = { id: 'editor', role: 'editor' };
    assert.equal((await api.POST(request(input('DENIED')))).status, 403);
    assert.equal((await imageUpload.POST(makeUploadReq(pngBytes))).status, 403);
    assert.equal(
      (
        await redemptions.GET(new Request('https://waydidi.com/api/admin/promotions/x/redemptions'), {
          params: Promise.resolve({ id: 'x' }),
        })
      ).status,
      403,
    );

    globalThis.__promotionAdmin = { id: 'owner', role: 'owner' };
    // Spoofed MIME with non-PNG bytes must be rejected
    const badUpload = await imageUpload.POST(makeUploadReq(new Uint8Array([60, 115, 118, 103, 62]), 'image/png', 'fake.png'));
    assert.equal(badUpload.status, 400);

    // Real PNG uploads cleanly and serves with strict headers
    const goodUpload = await imageUpload.POST(makeUploadReq(pngBytes));
    assert.equal(goodUpload.status, 200);
    const { url } = await goodUpload.json();
    assert.match(url, /^\/api\/promotion-images\/[0-9a-f-]{36}\.png$/);
    const imgName = url.slice('/api/promotion-images/'.length);

    const served = await imageServe.GET(new Request(`https://waydidi.com${url}`), {
      params: Promise.resolve({ name: imgName }),
    });
    assert.equal(served.status, 200);
    assert.equal(served.headers.get('content-type'), 'image/png');
    assert.equal(served.headers.get('x-content-type-options'), 'nosniff');
    assert.match(served.headers.get('cache-control') ?? '', /immutable/);

    // Invalid filename must return 404
    const badServed = await imageServe.GET(new Request('https://waydidi.com/api/promotion-images/../../secret.png'), {
      params: Promise.resolve({ name: '../../secret.png' }),
    });
    assert.equal(badServed.status, 404);

    // Valid owner campaign save
    const response = await api.POST(request(input('APISAVE', { page: { ...input('APISAVE').page, image: url } })));
    assert.equal(response.status, 200, JSON.stringify(await response.clone().json()));
    assert.equal(typeof (await response.json()).id, 'string');
  } finally {
    globalThis.__promotionAdmin = { id: 'owner', role: 'owner' };
  }
});

test('redemption log pages actual bookings without customer PII and counts live statuses consistently', async () => {
  const saved = await promo.savePromotion(promo.promoInputSchema.parse(input('USELOG')));
  const now = '2026-11-30T00:00:00.000Z';
  for (let index = 0; index < 28; index++) {
    const ref = `TESTLOG${String(index).padStart(2, '0')}`;
    await db
      .prepare(
        `INSERT INTO bookings(reference,customer_name,customer_email,customer_phone,pickup,dropoff,pickup_date,pickup_time,passengers,luggage,vehicle,payment_method,payment_status,total,status,access_token_hash,created_at,updated_at)
         VALUES(?,'Test passenger','private@example.invalid','private-phone','Airport','Hotel','2028-03-26','18:30',1,0,'economy_sedan','cash','cash_due',900,?,'synthetic-test-only',?,?)`,
      )
      .bind(ref, index ? 'confirmed' : 'cancelled', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO promo_redemptions(id,promo_id,code,booking_reference,customer_email,customer_phone,original_total,discount,final_total,created_at)
         VALUES(?,?,?,?,'private@example.invalid','private-phone',1000,100,900,?)`,
      )
      .bind(`log-${String(index).padStart(2, '0')}`, saved.id, 'USELOG', ref, now)
      .run();
  }
  const get = (before) =>
    redemptions.GET(
      new Request(
        `https://waydidi.com/api/admin/promotions/${saved.id}/redemptions${before ? '?before=' + encodeURIComponent(before) : ''}`,
      ),
      { params: Promise.resolve({ id: saved.id }) },
    );
  const first = await (await get()).json();
  assert.equal(first.rows.length, 25);
  assert.ok(first.next);
  const second = await (await get(first.next)).json();
  assert.equal(second.rows.length, 3);
  assert.equal(second.next, null);
  const all = [...first.rows, ...second.rows];
  assert.equal(new Set(all.map((row) => row.id)).size, 28);
  assert.equal(all.filter((row) => row.counts_as_used).length, 27);
  assert.ok(all.every((row) => row.display_id === row.booking_reference));
  assert.equal(JSON.stringify(all).includes('private@example.invalid'), false);
  assert.equal(JSON.stringify(all).includes('private-phone'), false);
});

test('parsePromotionBody and serializePromotionBlocks round-trip all LMWN block types and preserve legacy markdown', () => {
  const imgA = '/api/promotion-images/11111111-2222-4333-8444-555555555555.png';
  const imgB = '/api/promotion-images/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.webp';

  assert.equal(content.MAX_INLINE_PROMOTION_IMAGES, 10);
  assert.equal(content.isSafePromotionImageUrl(imgA), true);
  assert.equal(content.isSafePromotionImageUrl(imgB), true);
  assert.equal(content.isSafePromotionImageUrl('/api/promotion-images/11111111-2222-4333-8444-555555555555.jpg'), true);
  for (const bad of [
    '',
    'https://evil.example/x.png',
    'http://evil.example/x.png',
    '//evil.example/x.png',
    'javascript:alert(1)',
    'data:image/svg+xml,<svg/>',
    'blob:https://waydidi.com/123',
    '/api/promotion-images/../../secret.png',
    `${imgA}?query=1`,
    `${imgA}#hash`,
    '/api/promotion-images/11111111-2222-4333-8444-555555555555.svg',
  ]) {
    assert.equal(content.isSafePromotionImageUrl(bad), false, `Expected unsafe URL: ${bad}`);
  }

  // Legacy plain markdown stays 100% backward-compatible
  const legacy = '## An original offer\n\nEnjoy Thailand.';
  const legacyBlocks = content.parsePromotionBody(legacy);
  assert.deepEqual(legacyBlocks, [
    { type: 'heading', text: 'An original offer' },
    { type: 'paragraph', text: 'Enjoy Thailand.' },
  ]);
  assert.equal(content.serializePromotionBlocks(legacyBlocks), legacy);

  // Full LMWN block set round-trips cleanly
  const blocks = [
    { type: 'heading', text: 'Bangkok Airport Summer Offer' },
    { type: 'paragraph', text: 'Save **15%** on [private airport transfers](/transfers) across Thailand.' },
    { type: 'image', src: imgA, alt: 'Waydidi executive sedan at [BKK]' },
    {
      type: 'image',
      src: imgB,
      alt: 'Airport Meet & Greet',
      caption: 'Driver waits at "Gate 3" (Suvarnabhumi BKK)',
    },
    { type: 'list', items: ['Tolls & fuel included', 'Free 90-minute airport wait'] },
    { type: 'steps', items: ['Choose route and vehicle', 'Enter promo code at checkout', 'Confirm THB total'] },
    {
      type: 'faq',
      items: [
        { q: 'Can existing customers use this code?', a: 'Yes, valid on eligible transfers.' },
        { q: 'Does it stack with member discounts?', a: 'Only one discount applies per booking.' },
      ],
    },
  ];

  const serialized = content.serializePromotionBlocks(blocks);
  assert.deepEqual(content.extractPromotionBodyImages(serialized), [imgA, imgB]);
  assert.deepEqual(content.parsePromotionBody(serialized), blocks);

  // Defense-in-depth: parsePromotionBody drops unsafe image URLs even if called directly
  const parsedWithUnsafe = content.parsePromotionBody(
    `## Safe heading\n\n![bad](https://evil.example/x.png)\n\n![good](${imgA})\n\n* Bullet via asterisk`,
  );
  assert.deepEqual(parsedWithUnsafe, [
    { type: 'heading', text: 'Safe heading' },
    { type: 'image', src: imgA, alt: 'good' },
    { type: 'list', items: ['Bullet via asterisk'] },
  ]);
});

test('POST /api/admin/promotions persists valid inline images and rejects unsafe URLs, HTML tags, and >10 images with 400', async () => {
  globalThis.__promotionAdmin = { id: 'owner', role: 'owner' };
  const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  const form = new FormData();
  form.set('file', new File([pngBytes], 'inline.png', { type: 'image/png' }));
  const uploadRes = await imageUpload.POST(
    new Request('https://waydidi.com/api/admin/promotions/images', {
      method: 'POST',
      headers: { origin: 'https://waydidi.com' },
      body: form,
    }),
  );
  assert.equal(uploadRes.status, 200);
  const { url: uploadedUrl } = await uploadRes.json();

  const validBody = content.serializePromotionBlocks([
    { type: 'heading', text: 'How to claim' },
    { type: 'paragraph', text: 'Use **INLINEOK** on your next airport transfer.' },
    { type: 'image', src: uploadedUrl, alt: 'BKK pickup banner', caption: 'Meet at Arrivals Gate 3' },
    { type: 'steps', items: ['Pick your route', 'Paste INLINEOK at checkout'] },
    { type: 'faq', items: [{ q: 'Is there a minimum fare?', a: 'No minimum fare required.' }] },
  ]);

  const okRes = await api.POST(
    request(
      input('INLINEOK', {
        status: 'active',
        page: { ...input('INLINEOK').page, body: validBody, published: true },
      }),
    ),
  );
  assert.equal(okRes.status, 200, JSON.stringify(await okRes.clone().json()));
  const published = await store.publishedPromotionPage('inlineok');
  assert.ok(published);
  const parsedStored = content.parsePromotionBody(published.body);
  assert.equal(parsedStored.filter((b) => b.type === 'image').length, 1);
  assert.equal(parsedStored.find((b) => b.type === 'image').src, uploadedUrl);
  assert.equal(parsedStored.find((b) => b.type === 'image').caption, 'Meet at Arrivals Gate 3');

  // Exactly 10 inline images succeeds (200)
  const tenImagesBody = Array.from({ length: 10 }, (_, idx) => `![Pic ${idx + 1}](${uploadedUrl})`).join('\n\n');
  const tenRes = await api.POST(
    request(input('TENPICS', { page: { ...input('TENPICS').page, body: tenImagesBody } })),
  );
  assert.equal(tenRes.status, 200);

  // 11 inline images (> MAX_INLINE_PROMOTION_IMAGES) rejected with 400
  const elevenImagesBody = Array.from({ length: 11 }, (_, idx) => `![Pic ${idx + 1}](${uploadedUrl})`).join('\n\n');
  const elevenRes = await api.POST(
    request(input('ELEVENPICS', { page: { ...input('ELEVENPICS').page, body: elevenImagesBody } })),
  );
  assert.equal(elevenRes.status, 400);

  // All adversarial inline image & HTML smuggling payloads must fail closed with 400
  const maliciousBodies = [
    '![evil](https://evil.example/x.png)',
    '![evil](http://evil.example/x.png)',
    '![evil](//evil.example/x.png)',
    '![evil](javascript:alert(1))',
    '![evil](data:image/svg+xml,<svg onload=alert(1)>)',
    '![evil](data:image/png;base64,iVBORw0KGgo=)',
    '![evil](blob:https://waydidi.com/1234)',
    '![evil](/api/promotion-images/../../secret.png)',
    '![](<https://evil.example/x.png>)',
    `![evil](${uploadedUrl}?tamper=1)`,
    'Inline inside paragraph ![evil](https://evil.example/inline.png) text',
    '<img src=x onerror=alert(1)>',
    '<script>alert(1)</script>',
    '<iframe src="https://evil.example"></iframe>',
    '<svg onload="alert(1)"></svg>',
  ];

  for (let i = 0; i < maliciousBodies.length; i += 1) {
    const code = `BADBODY${i}`;
    const res = await api.POST(
      request(input(code, { page: { ...input(code).page, body: maliciousBodies[i] } })),
    );
    assert.equal(res.status, 400, `Expected 400 for malicious body: ${maliciousBodies[i]}`);
  }
});

test('publicMonthlyPromotions returns accurate updated_at without leaking unpublished draft timestamps or metadata', async () => {
  const ruleTs = '2026-11-01T08:00:00.000Z';
  const draftPageTs = '2026-12-05T15:30:00.000Z';
  const pubPageTs = '2026-12-06T11:45:00.000Z';

  // 1. Active code with no page row
  const noPage = input('TSNOPAGE', { status: 'active' });
  delete noPage.page;
  const r1 = await promo.savePromotion(promo.promoInputSchema.parse(noPage));
  assert.equal(r1.ok, true);
  await db.prepare('UPDATE promo_codes SET updated_at=? WHERE id=?').bind(ruleTs, r1.id).run();

  // 2. Active code with an UNPUBLISHED draft page edited much later
  const r2 = await promo.savePromotion(
    promo.promoInputSchema.parse(
      input('TSDRAFT', {
        status: 'active',
        page: {
          ...content.emptyPromotionContent(),
          slug: 'hidden-draft-ts-slug',
          excerpt: 'Hidden draft excerpt',
          image: '/api/promotion-images/11111111-2222-4333-8444-555555555555.png',
          body: 'Draft text',
          published: false,
        },
      }),
    ),
  );
  assert.equal(r2.ok, true);
  await db.prepare('UPDATE promo_codes SET updated_at=? WHERE id=?').bind(ruleTs, r2.id).run();
  await db.prepare('UPDATE promotion_pages SET updated_at=? WHERE promo_id=?').bind(draftPageTs, r2.id).run();

  // 3. Active code with a PUBLISHED page edited later than the rule
  const r3 = await promo.savePromotion(
    promo.promoInputSchema.parse(
      input('TSPUB', {
        status: 'active',
        page: {
          ...content.emptyPromotionContent(),
          slug: 'published-ts-slug',
          excerpt: 'Published excerpt',
          image: '/api/promotion-images/11111111-2222-4333-8444-555555555555.png',
          body: 'Published text',
          published: true,
        },
      }),
    ),
  );
  assert.equal(r3.ok, true);
  await db.prepare('UPDATE promo_codes SET updated_at=? WHERE id=?').bind(ruleTs, r3.id).run();
  await db.prepare('UPDATE promotion_pages SET updated_at=? WHERE promo_id=?').bind(pubPageTs, r3.id).run();

  const monthly = await store.publicMonthlyPromotions();
  const byCode = new Map(monthly.map((row) => [row.code, row]));

  assert.equal(byCode.get('TSNOPAGE').updated_at, ruleTs);

  const draftRow = byCode.get('TSDRAFT');
  assert.equal(draftRow.updated_at, ruleTs, 'Unpublished draft p.updated_at must not leak');
  assert.equal(draftRow.slug, null);
  assert.equal(draftRow.excerpt, null);
  assert.equal(draftRow.image, null);
  assert.equal(draftRow.image_alt, null);

  const pubRow = byCode.get('TSPUB');
  assert.equal(pubRow.updated_at, pubPageTs, 'Published page should expose p.updated_at');
  assert.equal(pubRow.slug, 'published-ts-slug');
  assert.equal(pubRow.image, '/api/promotion-images/11111111-2222-4333-8444-555555555555.png');
});
