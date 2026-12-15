import { migrationStatements } from './helpers/migrations.mjs';
import assert from 'node:assert/strict';
import test, { after, beforeEach } from 'node:test';
import { Miniflare } from 'miniflare';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { readdir, readFile } from 'node:fs/promises';

const root = fileURLToPath(new URL('..', import.meta.url));
const mf = new Miniflare({ modules: true, script: 'export default {fetch(){return new Response("test")}}', compatibilityDate: '2026-05-22', d1Databases: ['DB'] });
const d1 = await mf.getD1Database('DB');
for (const name of (await readdir(root + '/drizzle')).filter(n => n.endsWith('.sql')).sort()) {
  const statements = migrationStatements(await readFile(root + '/drizzle/' + name, 'utf8')).map(s => s.trim()).filter(Boolean);
  if (statements.length) await d1.batch(statements.map(s => d1.prepare(s)));
}

// Intentionally omit WAYDIDI_SLIP_PAYEE_NAMES so guest slip uploads prove the default Krung Thai fallback works out of the box.
globalThis.__bookingSlipEnv = { DB: d1, RATE_LIMIT_SALT: 'booking-slip-test-salt', BOOKING_FROM_EMAIL: 'Waydidi <bookings@example.invalid>' };
const vite = await createServer({
  root,
  configFile: false,
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { '@': root } },
  server: { middlewareMode: true },
  plugins: [{
    name: 'booking-slip-test-boundaries',
    enforce: 'pre',
    resolveId(id) {
      if (id === 'cloudflare:workers') return '\0booking-slip-env';
      if (id.endsWith('/lib/payment-slip-ocr')) return '\0booking-slip-ocr';
    },
    load(id) {
      if (id === '\0booking-slip-env') return 'export const env=globalThis.__bookingSlipEnv';
      if (id === '\0booking-slip-ocr') return 'export const slipOcrConfigured=()=>Boolean(globalThis.__bookingSlipRead); export async function readSlip(){return globalThis.__bookingSlipRead()}';
    },
  }],
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__bookingSlipEnv;
  delete globalThis.__bookingSlipRead;
});

const bankDetails = await vite.ssrLoadModule('/lib/bank-transfer-details.ts');
const rules = await vite.ssrLoadModule('/lib/payment-slip-rules.ts');
const route = await vite.ssrLoadModule('/app/api/bookings/[reference]/slips/route.ts');
const security = await vite.ssrLoadModule('/lib/security.ts');
const email = await vite.ssrLoadModule('/lib/email.ts');

let seq = 0;
async function seedBooking(overrides = {}) {
  const reference = overrides.reference ?? `BKSL${String(++seq).padStart(2, '0')}`;
  const token = overrides.token ?? `tok-${reference}-${crypto.randomUUID()}`;
  const tokenHash = await security.sha256(token);
  const createdAt = overrides.createdAt ?? new Date().toISOString();
  const paymentMethod = overrides.paymentMethod ?? 'transfer';
  const paymentStatus = overrides.paymentStatus ?? (paymentMethod === 'transfer' ? 'pending' : 'cash_due');
  const status = overrides.status ?? 'confirmed';
  const total = overrides.total ?? 1400;
  await d1.prepare(
    `INSERT INTO bookings(reference,customer_name,customer_email,pickup,dropoff,pickup_date,pickup_time,passengers,luggage,vehicle,payment_method,total,status,payment_status,amount_paid,access_token_hash,fulfillment_status,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(
    reference, 'Guest Traveller', 'guest@example.invalid', 'Suvarnabhumi Airport', 'Pattaya',
    '2027-02-01', '10:00', 2, 2, 'economy_sedan', paymentMethod, total, status, paymentStatus,
    0, tokenHash, 'complete', createdAt, createdAt,
  ).run();
  await d1.prepare(
    `INSERT INTO booking_payments(id,booking_reference,provider,status,amount_expected,amount_paid,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?)`,
  ).bind(`primary:${reference}`, reference, paymentMethod, paymentStatus, total, 0, createdAt, createdAt).run();
  return { reference, token };
}

const jpeg = (seed) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, seed & 0xff, (seed >> 8) & 0xff, 1, 2, 3, 4]);
const png = (seed) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, seed & 0xff, 0x42]);
const ctxFor = (reference) => ({ params: Promise.resolve({ reference }) });

function makePostRequest(reference, { formToken, queryToken, file, origin = 'https://waydidi.test', ip = '198.51.100.10', extraHeaders = {} } = {}) {
  const form = new FormData();
  if (formToken !== undefined) form.set('token', formToken);
  if (file !== undefined) form.set('slip', file);
  const url = `https://waydidi.test/api/bookings/${encodeURIComponent(reference)}/slips${queryToken ? `?token=${encodeURIComponent(queryToken)}` : ''}`;
  const headers = { origin, 'cf-connecting-ip': ip, ...extraHeaders };
  return new Request(url, { method: 'POST', headers, body: form });
}

beforeEach(async () => {
  globalThis.__bookingSlipRead = undefined;
  await d1.prepare('DELETE FROM checkout_attempts').run();
});

test('bank-transfer-details: exposes exact Krung Thai Bank / Wise / Revolut values and clean copy values', () => {
  const d = bankDetails.WAYDIDI_BANK_TRANSFER;
  assert.equal(d.bankNameFull, 'Krung Thai Bank Public Company Limited');
  assert.equal(d.bankNameShort, 'Krung Thai Bank');
  assert.equal(d.swiftBic, 'KRTHTHBKXXX');
  assert.equal(d.accountHolderName, 'Narubordee Naowarat');
  assert.equal(d.accountHolderNote, 'Waydidi Owner');
  assert.equal(d.accountHolderFirstName, 'Narubordee');
  assert.equal(d.accountHolderLastName, 'Naowarat');
  assert.equal(d.accountNumberDisplay, '6783-610-101');
  assert.equal(d.accountNumberCopy, '6783610101');
  assert.equal(d.bankAddress, 'Floor 6, 35, Nana Nua Building, Sukhumvit Road, Bangkok 10110, Thailand');
  assert.equal(d.recipientEmail, 'support@waydidi.com');

  const wise = bankDetails.wiseTransferFields('WD1234');
  const wiseMap = Object.fromEntries(wise.map((f) => [f.key, f]));
  assert.equal(wiseMap.bankName.copyValue, 'Krung Thai Bank');
  assert.equal(wiseMap.accountHolderName.copyValue, 'Narubordee Naowarat');
  assert.equal(wiseMap.accountHolderName.note, 'Waydidi Owner');
  assert.equal(wiseMap.accountNumber.displayValue, '6783-610-101');
  assert.equal(wiseMap.accountNumber.copyValue, '6783610101');
  assert.equal(wiseMap.swiftBic.copyValue, 'KRTHTHBKXXX');
  assert.equal(wiseMap.recipientAddress.copyValue, 'Floor 6, 35, Nana Nua Building, Sukhumvit Road, Bangkok 10110, Thailand');
  assert.equal(wiseMap.recipientEmail.copyValue, 'support@waydidi.com');
  assert.equal(wiseMap.recipientEmail.optional, true);
  assert.equal(wiseMap.reference.copyValue, 'WD1234');

  const revolut = bankDetails.revolutTransferFields('WD1234');
  const revMap = Object.fromEntries(revolut.map((f) => [f.key, f]));
  assert.equal(revMap.firstName.copyValue, 'Narubordee');
  assert.equal(revMap.lastName.copyValue, 'Naowarat');
  assert.equal(revMap.accountNumber.copyValue, '6783610101');
  assert.equal(revMap.swiftBic.copyValue, 'KRTHTHBKXXX');
  assert.equal(revMap.reference.copyValue, 'WD1234');

  const thai = bankDetails.thaiBankTransferFields();
  assert.equal(thai.find((f) => f.key === 'reference'), undefined);
  assert.equal(thai.find((f) => f.key === 'bankName')?.copyValue, 'Krung Thai Bank Public Company Limited');

  for (const field of [...wise, ...revolut, ...thai]) {
    assert.equal(field.copyValue.includes('(Owner)'), false, `${field.key} copyValue must not include (Owner)`);
    assert.equal(field.copyValue.includes('Waydidi Owner'), false, `${field.key} copyValue must not include Waydidi Owner`);
  }
  assert.equal(/^\d+$/.test(wiseMap.accountNumber.copyValue), true, 'account number copy value must be digits only');

  assert.deepEqual(bankDetails.WAYDIDI_DEFAULT_SLIP_CONFIG, {
    payeeNames: ['Narubordee Naowarat', 'Waydidi'],
    payeeAccounts: ['6783610101'],
    payeeDisplay: 'Krung Thai Bank · 6783-610-101 · Narubordee Naowarat',
    autoApprove: false,
  });
});

test('resolveSlipConfig: falls back safely with autoApprove=false while slipConfig({}) remains null', () => {
  assert.equal(rules.slipConfig({}), null);
  assert.deepEqual(rules.resolveSlipConfig({}), {
    payeeNames: ['Narubordee Naowarat', 'Waydidi'],
    payeeAccounts: ['6783610101'],
    payeeDisplay: 'Krung Thai Bank · 6783-610-101 · Narubordee Naowarat',
    autoApprove: false,
  });
  assert.equal(rules.resolveSlipConfig({ WAYDIDI_SLIP_AUTO_APPROVE: '1' }).autoApprove, true);
  assert.deepEqual(rules.resolveSlipConfig({ WAYDIDI_SLIP_PAYEE_NAMES: 'Custom Co', WAYDIDI_SLIP_PAYEE_ACCOUNTS: '111-2-33333-4' }), {
    payeeNames: ['Custom Co'],
    payeeAccounts: ['1112333334'],
    payeeDisplay: '',
    autoApprove: false,
  });
  assert.equal(rules.payeeMatches({ receiverName: 'MR. NARUBORDEE NAOWARAT', receiverAccount: 'xxxx-610-101' }, rules.resolveSlipConfig({})), true);
  assert.equal(rules.payeeMatches({ receiverName: 'Someone Else', receiverAccount: '6783-610-101' }, rules.resolveSlipConfig({})), false);
  assert.match(rules.SLIP_EXTRACTION_SCHEMA.properties.is_transfer_slip.description, /Wise/);
  assert.match(rules.SLIP_EXTRACTION_SCHEMA.properties.is_transfer_slip.description, /Revolut/);
});

test('POST & GET /api/bookings/[reference]/slips: valid token upload stores slip, hides internal fields, and is idempotent', async () => {
  const { reference, token } = await seedBooking();
  const file = new File([jpeg(101)], 'wise-slip.jpg', { type: 'image/jpeg' });
  const upload = await route.POST(makePostRequest(reference, { formToken: token, file }), ctxFor(reference));
  assert.equal(upload.status, 200);
  assert.equal(upload.headers.get('cache-control'), 'no-store');
  const body = await upload.json();
  assert.equal(body.slip.status, 'needs_review');
  assert.equal(body.slip.note, null);
  assert.deepEqual(Object.keys(body.slip).sort(), ['amountMinor', 'createdAt', 'id', 'note', 'status']);
  assert.equal('file_key' in body.slip, false);
  assert.equal('extraction' in body.slip, false);

  const storedRow = await d1.prepare('SELECT customer_id, status FROM payment_slips WHERE id=?').bind(body.slip.id).first();
  assert.deepEqual(storedRow, { customer_id: null, status: 'needs_review' });

  // Duplicate upload of the same image (using ?token= fallback) is idempotent.
  const dup = await route.POST(makePostRequest(reference, { queryToken: token, file: new File([jpeg(101)], 'retry.jpg', { type: 'image/jpeg' }) }), ctxFor(reference));
  assert.equal(dup.status, 200);
  assert.equal((await dup.json()).slip.id, body.slip.id);
  const countRow = await d1.prepare('SELECT COUNT(*) AS n FROM payment_slips WHERE booking_reference=?').bind(reference).first();
  assert.equal(countRow.n, 1);

  // GET returns the sanitized customerSlipView list.
  const listRes = await route.GET(new Request(`https://waydidi.test/api/bookings/${reference}/slips?token=${encodeURIComponent(token)}`), ctxFor(reference));
  assert.equal(listRes.status, 200);
  assert.equal(listRes.headers.get('cache-control'), 'no-store');
  const listBody = await listRes.json();
  assert.equal(listBody.slips.length, 1);
  assert.equal(listBody.slips[0].id, body.slip.id);
});

test('POST & GET /api/bookings/[reference]/slips: invalid, missing, expired, binned, and revoked tokens return 404', async () => {
  const valid = await seedBooking();
  const expired = await seedBooking({ createdAt: new Date(Date.now() - 25 * 3600000).toISOString() });
  const binned = await seedBooking({ status: 'binned' });
  const revoked = await seedBooking({ createdAt: new Date(Date.now() - 60_000).toISOString() });
  await d1.prepare(
    `INSERT INTO booking_events(booking_reference,event_type,created_at) VALUES(?,?,?)`,
  ).bind(revoked.reference, 'trip_owner_revoked', new Date().toISOString()).run();

  const cases = [
    ['wrong token', valid.reference, 'wrong-token'],
    ['missing token', valid.reference, ''],
    ['expired booking', expired.reference, expired.token],
    ['binned booking', binned.reference, binned.token],
    ['revoked token', revoked.reference, revoked.token],
    ['unknown booking', 'NOPE99', 'some-token'],
  ];

  for (const [label, ref, tok] of cases) {
    const getRes = await route.GET(new Request(`https://waydidi.test/api/bookings/${ref}/slips${tok ? `?token=${encodeURIComponent(tok)}` : ''}`), ctxFor(ref));
    assert.equal(getRes.status, 404, `GET ${label}`);
    assert.equal(getRes.headers.get('cache-control'), 'no-store', `GET ${label} cache-control`);

    const postRes = await route.POST(
      makePostRequest(ref, { formToken: tok || undefined, file: new File([png(5)], 'slip.png', { type: 'image/png' }), ip: `198.51.100.${cases.indexOf(cases.find((c) => c[0] === label)) + 20}` }),
      ctxFor(ref),
    );
    assert.equal(postRes.status, 404, `POST ${label}`);
    assert.equal(postRes.headers.get('cache-control'), 'no-store', `POST ${label} cache-control`);
  }

  // Nothing was written to payment_slips for any rejected request.
  for (const ref of [valid.reference, expired.reference, binned.reference, revoked.reference]) {
    const row = await d1.prepare('SELECT COUNT(*) AS n FROM payment_slips WHERE booking_reference=?').bind(ref).first();
    assert.equal(row.n, 0, `no slip stored for ${ref}`);
  }
});

test('POST /api/bookings/[reference]/slips: enforces sameOrigin (403), media sniff (415), max size (413), missing file (400), and rate limit (429)', async () => {
  const { reference, token } = await seedBooking();

  // Cross-origin blocked -> 403
  const crossOrigin = await route.POST(
    makePostRequest(reference, { formToken: token, file: new File([jpeg(1)], 's.jpg', { type: 'image/jpeg' }), origin: 'https://evil.example', ip: '198.51.100.31' }),
    ctxFor(reference),
  );
  assert.equal(crossOrigin.status, 403);

  // Non-image bytes disguised as JPEG -> 415
  const fakeImage = await route.POST(
    makePostRequest(reference, { formToken: token, file: new File(['<svg onload=alert(1)>'], 'evil.jpg', { type: 'image/jpeg' }), ip: '198.51.100.32' }),
    ctxFor(reference),
  );
  assert.equal(fakeImage.status, 415);

  // Missing file -> 400
  const missingFile = await route.POST(
    makePostRequest(reference, { formToken: token, ip: '198.51.100.33' }),
    ctxFor(reference),
  );
  assert.equal(missingFile.status, 400);

  // Oversized Content-Length header -> 413
  const oversizedHeader = await route.POST(
    makePostRequest(reference, { formToken: token, file: new File([jpeg(2)], 'ok.jpg', { type: 'image/jpeg' }), ip: '198.51.100.34', extraHeaders: { 'content-length': String(rules.SLIP_MAX_BYTES + 128 * 1024) } }),
    ctxFor(reference),
  );
  assert.equal(oversizedHeader.status, 413);

  // Oversized actual file (> 5 MB) -> 413
  const bigBytes = new Uint8Array(rules.SLIP_MAX_BYTES + 16);
  bigBytes.set([0xff, 0xd8, 0xff, 0xe0], 0);
  const oversizedBody = await route.POST(
    makePostRequest(reference, { formToken: token, file: new File([bigBytes], 'huge.jpg', { type: 'image/jpeg' }), ip: '198.51.100.35' }),
    ctxFor(reference),
  );
  assert.equal(oversizedBody.status, 413);

  // Rate limit: 12 allowed, 13th blocked -> 429
  for (let i = 0; i < 12; i++) {
    const res = await route.POST(
      makePostRequest(reference, { formToken: token, file: new File([jpeg(200)], 'same.jpg', { type: 'image/jpeg' }), ip: '198.51.100.99' }),
      ctxFor(reference),
    );
    assert.equal(res.status, 200, `attempt ${i + 1} should succeed`);
  }
  const limited = await route.POST(
    makePostRequest(reference, { formToken: token, file: new File([jpeg(200)], 'same.jpg', { type: 'image/jpeg' }), ip: '198.51.100.99' }),
    ctxFor(reference),
  );
  assert.equal(limited.status, 429);
});

test('prepareConfirmationEmail: includes Krung Thai Bank details for unpaid transfer bookings and omits them for cash or paid bookings', () => {
  const base = {
    to: 'guest@example.invalid',
    name: 'Alex',
    surname: 'Walker',
    reference: 'WDBANK1',
    pdf: new Uint8Array([1, 2, 3]),
    pickup: 'Suvarnabhumi Airport (BKK)',
    dropoff: 'Hilton Pattaya',
    pickupDate: '2027-02-01',
    pickupTime: '10:00',
    vehicle: 'economy_sedan',
    customerPhone: '+66812345678',
    passengers: 2,
    luggage: 2,
    total: 1200,
  };

  const unpaidTransfer = email.prepareConfirmationEmail({ ...base, paymentMethod: 'transfer', paymentStatus: 'pending' });
  for (const body of [unpaidTransfer.payload.html, unpaidTransfer.payload.text]) {
    assert.match(body, /Bank Transfer Details \(Wise \/ Revolut \/ Thai Bank\)/);
    assert.match(body, /Krung Thai Bank Public Company Limited/);
    assert.match(body, /Narubordee Naowarat/);
    assert.match(body, /6783-610-101/);
    assert.match(body, /KRTHTHBKXXX/);
    assert.match(body, /Floor 6, 35, Nana Nua Building, Sukhumvit Road, Bangkok 10110, Thailand/);
    assert.match(body, /Reference:\s*(?:<strong>)?WDBANK1/);
  }

  const paidTransfer = email.prepareConfirmationEmail({ ...base, paymentMethod: 'transfer', paymentStatus: 'paid' });
  assert.doesNotMatch(paidTransfer.payload.html, /KRTHTHBKXXX/);
  assert.doesNotMatch(paidTransfer.payload.text, /KRTHTHBKXXX/);

  const cashBooking = email.prepareConfirmationEmail({ ...base, paymentMethod: 'cash', paymentStatus: 'cash_due' });
  assert.doesNotMatch(cashBooking.payload.html, /KRTHTHBKXXX/);
  assert.doesNotMatch(cashBooking.payload.text, /KRTHTHBKXXX/);

  const freeTransfer = email.prepareConfirmationEmail({ ...base, paymentMethod: 'transfer', paymentStatus: 'pending', total: 0 });
  assert.doesNotMatch(freeTransfer.payload.html, /KRTHTHBKXXX/);
  assert.doesNotMatch(freeTransfer.payload.text, /KRTHTHBKXXX/);
});
