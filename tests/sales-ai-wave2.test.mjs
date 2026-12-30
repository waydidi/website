import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createServer } from 'vite';
import { Miniflare } from 'miniflare';
import { fileURLToPath } from 'node:url';
import { readdir, readFile } from 'node:fs/promises';
import { createHmac } from 'node:crypto';
import { runWithExecutionContext } from 'vinext/shims/request-context';
import { migrationStatements } from './helpers/migrations.mjs';

// Wave 2 Backend PR A:
// 1. Approved 5-template Meta WhatsApp engine + anti-ban guards + Admin Chat API + utility hooks
// 2. Multimodal customer intake (Thailand lat,lng pins, SSRF-hardened Meta media download, Vision flight/slip extraction, fail-closed slips, voice notes, R2 proxy)
// 3. Multi-leg & hourly quote drafts + >24h waydidi_quote_ready fallback + 1-tap Transfer/Cash quote & chat-pay checkout
// 4. Playbook v2.0 WhatsApp voice alignment preserving Wave 1 anti-ban invariants
const root = fileURLToPath(new URL('..', import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("test")}}',
  compatibilityDate: '2026-05-22',
  d1Databases: ['DB'],
  r2Buckets: ['BUCKET'],
});
const db = await mf.getD1Database('DB');
const bucket = await mf.getR2Bucket('BUCKET');

for (const name of (await readdir(root + '/drizzle')).filter((n) => n.endsWith('.sql')).sort()) {
  const statements = migrationStatements(await readFile(root + '/drizzle/' + name, 'utf8'))
    .map((s) => s.trim())
    .filter(Boolean);
  if (statements.length) await db.batch(statements.map((s) => db.prepare(s)));
}

const now = new Date().toISOString();
await db.batch([
  db
    .prepare(
      "INSERT INTO staff_accounts(id,username,email,display_name,password_hash,role,active,created_at) VALUES('own1','owner','owner@example.invalid','Owner','x','owner',1,?),('sup1','alice','alice@example.invalid','Alice','x','support',1,?),('sup2','bob','bob@example.invalid','Bob','x','support',1,?)",
    )
    .bind(now, now, now),
  db
    .prepare(
      "INSERT INTO telegram_admins(id,telegram_user_id,display_name,staff_id,enabled,created_at,updated_at) VALUES('ta1','111','Owner','own1',1,?,?)",
    )
    .bind(now, now),
]);

const WA_SECRET = 'wave2-wa-secret';
const baseEnv = {
  DB: db,
  BUCKET: bucket,
  ANTHROPIC_API_KEY: 'test-anthropic-key',
  WHATSAPP_TOKEN: 'test-wa-token',
  WHATSAPP_PHONE_NUMBER_ID: '123',
  WHATSAPP_APP_SECRET: WA_SECRET,
  WHATSAPP_VERIFY_TOKEN: 'verify-wave2',
  TELEGRAM_BOT_TOKEN: 'test-tg-token',
  TELEGRAM_CHAT_ID: '-10012345',
  SALES_AI_QUOTE_APPROVAL: 'whatsapp',
  PAYSO_TEST_MODE: '1',
  WAYDIDI_SLIP_PAYEE_NAMES: 'Waydidi Travel Co., Ltd.',
  WAYDIDI_SLIP_PAYEE_ACCOUNTS: '0105566001234',
  WAYDIDI_SLIP_PAYEE_DISPLAY: 'PromptPay 0-1055-66001-23-4',
};
globalThis.__wave2Test = {
  env: { ...baseEnv },
  user: { id: 'own1', displayName: 'Owner', role: 'owner' },
};

const vite = await createServer({
  root,
  configFile: false,
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { '@': root } },
  plugins: [
    {
      name: 'wave2-env',
      enforce: 'pre',
      resolveId(id) {
        if (id === 'cloudflare:workers') return '\0wave2-env';
        if (id === '@/lib/admin' || id === root + '/lib/admin') return '\0wave2-admin';
      },
      load(id) {
        if (id === '\0wave2-env') {
          return 'export const env=new Proxy({},{get:(_,k)=>globalThis.__wave2Test.env[k],has:(_,k)=>k in globalThis.__wave2Test.env})';
        }
        if (id === '\0wave2-admin') {
          return 'export async function getWaydidiAdmin(){return globalThis.__wave2Test.user}';
        }
      },
    },
  ],
  server: { middlewareMode: true },
});

const fetchLog = [];
let nextMetaError = null;
let mediaMetaById = {};
let mediaBytesByUrl = {};
let mediaDelayGate = null;
let whisperText = 'Hi, I need a van from BKK airport to Pattaya tomorrow at 10am';
let tgSeq = 8000;

const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const u = String(url);
  const method = init?.method ?? 'GET';
  const bodyStr =
    typeof init?.body === 'string'
      ? init.body
      : init?.body instanceof URLSearchParams
        ? init.body.toString()
        : null;
  fetchLog.push({ url: u, method, body: bodyStr });

  if (u.startsWith('https://api.telegram.org')) {
    return Response.json({
      ok: true,
      result: u.endsWith('/answerCallbackQuery') ? true : { message_id: ++tgSeq, chat: { id: -10012345 } },
    });
  }
  if (u.startsWith('https://graph.facebook.com')) {
    if (method === 'GET') {
      const mediaId = u.split('/').pop();
      const meta = mediaMetaById[mediaId];
      if (!meta) return Response.json({ error: { message: 'Media not found', code: 100 } }, { status: 404 });
      return Response.json(meta);
    }
    const parsed = bodyStr ? JSON.parse(bodyStr) : null;
    if (nextMetaError && (parsed?.type === 'template' || parsed?.type === 'text')) {
      const err = nextMetaError;
      nextMetaError = null;
      return Response.json(
        { error: { message: err.message ?? 'Meta error', code: err.code } },
        { status: err.status ?? 400 },
      );
    }
    return Response.json({ messages: [{ id: `wamid.w2.${fetchLog.length}` }] });
  }
  if (u.startsWith('https://lookaside.fbsbx.com') || u.startsWith('https://mmg.whatsapp.net')) {
    if (mediaDelayGate) await mediaDelayGate;
    const item = mediaBytesByUrl[u];
    if (!item) return new Response('missing', { status: 404 });
    if (item.status && item.status >= 300 && item.status < 400) {
      return new Response(null, { status: item.status, headers: { location: item.location ?? 'https://evil.example.com/steal' } });
    }
    return new Response(item.bytes, {
      status: item.status ?? 200,
      headers: {
        'content-type': item.mime,
        ...(item.contentLength ? { 'content-length': String(item.contentLength) } : {}),
      },
    });
  }
  if (u === 'https://api.openai.com/v1/audio/transcriptions') {
    return Response.json({ text: whisperText });
  }
  if (u.startsWith('https://places.googleapis.com')) {
    throw new Error(`Unexpected Google Places call in test: ${u}`);
  }
  return realFetch(url, init);
};

after(async () => {
  globalThis.fetch = realFetch;
  await vite.close();
  await mf.dispose();
  delete globalThis.__wave2Test;
});

const templates = await vite.ssrLoadModule('/lib/sales-ai/whatsapp-templates.ts');
const waHealth = await vite.ssrLoadModule('/lib/sales-ai/whatsapp-health.ts');
const waRules = await vite.ssrLoadModule('/lib/sales-ai/whatsapp-rules.ts');
const waMedia = await vite.ssrLoadModule('/lib/sales-ai/whatsapp-media.ts');
const quotes = await vite.ssrLoadModule('/lib/cee/quotes.ts');
const quoteDrafts = await vite.ssrLoadModule('/lib/sales-ai/quote-drafts.ts');
const quoteRules = await vite.ssrLoadModule('/lib/sales-ai/quote-rules.ts');
const bot = await vite.ssrLoadModule('/lib/cee/bot.ts');
const crm = await vite.ssrLoadModule('/lib/crm.ts');
const chatPay = await vite.ssrLoadModule('/lib/chat-pay.ts');
const adminChat = await vite.ssrLoadModule('/app/api/admin/chat/route.ts');
const mediaProxy = await vite.ssrLoadModule('/app/api/admin/chat/media/[mediaId]/route.ts');
const waWebhook = await vite.ssrLoadModule('/app/api/integrations/whatsapp/webhook/route.ts');
const quoteRoute = await vite.ssrLoadModule('/app/api/quotes/[token]/route.ts');
const chatPayRoute = await vite.ssrLoadModule('/app/api/chat-pay/[id]/route.ts');

const iso = (msAgo = 0) => new Date(Date.now() - msAgo).toISOString();
const futureDate = (days = 6) => new Date(Date.now() + days * 86400_000 + 7 * 3600_000).toISOString().slice(0, 10);
let seq = 0;

async function seedChat({ channel = 'whatsapp', userId = null, visitorAgoMs = 60_000, body = 'Hi', email = null } = {}) {
  const id = `w2-chat-${++seq}`;
  const uid = channel === 'web' ? null : (userId ?? `6681000${String(seq).padStart(4, '0')}`);
  const ts = iso(visitorAgoMs);
  await db
    .prepare(
      'INSERT INTO website_conversations(id,token_hash,expires_at,created_at,updated_at,last_message_at,channel,channel_user_id,public_id,customer_name,customer_phone,customer_email,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
    )
    .bind(id, `w2h-${seq}`, iso(-86400_000), ts, ts, ts, channel, uid, `WD_W2_${seq}`, 'Guest', uid ? `+${uid}` : null, email, 'open')
    .run();
  await db
    .prepare("INSERT INTO website_chat_messages(id,conversation_id,sender,body,created_at,client_id,telegram_status) VALUES(?,?,'visitor',?,?,?,'sent')")
    .bind(`w2-v-${seq}`, id, body, ts, `seed:${seq}`)
    .run();
  return { id, userId: uid };
}

function signedWa(payload) {
  const raw = JSON.stringify(payload);
  return new Request('https://example.invalid/api/integrations/whatsapp/webhook', {
    method: 'POST',
    body: raw,
    headers: { 'x-hub-signature-256': 'sha256=' + createHmac('sha256', WA_SECRET).update(raw).digest('hex') },
  });
}

// ---------------------------------------------------------------------------
// 1. Approved 5-Template Engine + Guards + Admin Chat API + Utility Hooks
// ---------------------------------------------------------------------------
test('Wave 2 Pillar 1: 5 templates, sanitization, opt-out/circuit guards, Admin Chat send_template, and utility hooks', async () => {
  assert.deepEqual(
    templates.WHATSAPP_TEMPLATES.map((t) => [t.name, t.category]),
    [
      ['waydidi_booking_confirmed', 'utility'],
      ['waydidi_driver_assigned', 'utility'],
      ['waydidi_quote_ready', 'utility'],
      ['waydidi_support_reopen', 'utility'],
      ['waydidi_quote_followup', 'marketing'],
    ],
  );

  // Param sanitization
  assert.equal(templates.sanitizeTemplateParam('  BKK\tAirport\r\n   to   Pattaya  '), 'BKK Airport to Pattaya');
  assert.equal(templates.sanitizeTemplateParam('   \n\t  '), null);
  assert.equal(templates.sanitizeTemplateParam('a'.repeat(250)).length, 160);
  assert.equal(templates.validateTemplateSend({ templateName: 'unknown_tpl', language: 'en', params: {} }).ok, false);
  assert.equal(templates.validateTemplateSend({ templateName: 'waydidi_support_reopen', language: 'fr', params: { customer_name: 'A', topic_summary: 'B' } }).ok, false);
  assert.equal(templates.validateTemplateSend({ templateName: 'waydidi_support_reopen', language: 'en', params: { customer_name: 'A', topic_summary: '   ' } }).ok, false);

  // Quick Reply opt-out labels match Wave 1 consent detector
  assert.equal(waRules.detectWhatsAppConsentCommand('Stop promotions'), 'stop');
  assert.equal(waRules.detectWhatsAppConsentCommand('หยุดรับโปรโมชัน'), 'stop');

  const wa = await seedChat({ channel: 'whatsapp', userId: '66820001001' });
  const web = await seedChat({ channel: 'web' });

  // GET /api/admin/chat exposes top-level whatsapp_templates
  const inbox = await (await adminChat.GET(new Request(`https://example.invalid/api/admin/chat?id=${wa.id}`))).json();
  assert.equal(inbox.whatsapp_templates.length, 5);
  assert.equal(inbox.whatsapp_templates[0].name, 'waydidi_booking_confirmed');

  const postAdmin = (body) =>
    adminChat.POST(
      new Request('https://example.invalid/api/admin/chat', {
        method: 'POST',
        headers: { origin: 'https://example.invalid', 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );

  // Non-WhatsApp chat rejected
  assert.equal(
    (await postAdmin({ action: 'send_template', id: web.id, templateName: 'waydidi_support_reopen', language: 'en', params: { customer_name: 'Alex', topic_summary: 'quote' } })).status,
    400,
  );

  // Valid Utility send via Admin Chat API
  fetchLog.length = 0;
  const okRes = await postAdmin({
    action: 'send_template',
    id: wa.id,
    templateName: 'waydidi_support_reopen',
    language: 'en',
    params: { customer_name: 'Alex', topic_summary: 'your BKK transfer' },
  });
  assert.equal(okRes.status, 200);
  const okJson = await okRes.json();
  assert.equal(okJson.ok, true);
  assert.equal(okJson.deliveryStatus, 'sent');
  assert.ok(okJson.channelMessageId);
  const tplCall = fetchLog.find((f) => f.url.includes('/messages'));
  assert.equal(JSON.parse(tplCall.body).type, 'template');
  assert.equal(JSON.parse(tplCall.body).template.name, 'waydidi_support_reopen');

  // Assignee lock (409) for a different admin
  globalThis.__wave2Test.user = { id: 'sup1', displayName: 'Alice', role: 'support' };
  const locked = await postAdmin({
    action: 'send_template',
    id: wa.id,
    templateName: 'waydidi_support_reopen',
    language: 'en',
    params: { customer_name: 'Alex', topic_summary: 'follow-up' },
  });
  assert.equal(locked.status, 409);
  globalThis.__wave2Test.user = { id: 'own1', displayName: 'Owner', role: 'owner' };

  // Meta error 132001 surfaced cleanly
  nextMetaError = { code: 132001, message: 'Template name does not exist in the translation' };
  const metaErr = await postAdmin({
    action: 'send_template',
    id: wa.id,
    templateName: 'waydidi_support_reopen',
    language: 'th',
    params: { customer_name: 'Alex', topic_summary: 'pickup' },
  });
  assert.equal(metaErr.status, 502);
  const metaErrJson = await metaErr.json();
  assert.equal(metaErrJson.code, '132001');
  assert.equal(metaErrJson.deliveryStatus, 'failed');

  // Opt-out guards: Marketing NEVER overridable; Utility blocked unless activePaidBookingOverride=true
  await waHealth.setWhatsAppOptOut(wa.id, wa.userId, true);
  fetchLog.length = 0;
  const mktOptOut = await postAdmin({
    action: 'send_template',
    id: wa.id,
    templateName: 'waydidi_quote_followup',
    language: 'en',
    params: { customer_name: 'Alex', route: 'BKK to Pattaya', quote_url: 'https://waydidi.com/quote/abc' },
    activePaidBookingOverride: true,
  });
  assert.equal(mktOptOut.status, 403);
  assert.equal((await mktOptOut.json()).deliveryStatus, 'suppressed_opt_out');
  assert.equal(fetchLog.filter((f) => f.url.includes('graph.facebook.com')).length, 0);

  const utilNoOverride = await postAdmin({
    action: 'send_template',
    id: wa.id,
    templateName: 'waydidi_booking_confirmed',
    language: 'en',
    params: { booking_ref: 'WD-100', route: 'BKK to Pattaya', pickup_datetime: '2026-12-20 10:00', vehicle: 'SUV' },
  });
  assert.equal(utilNoOverride.status, 403);

  const utilOverride = await postAdmin({
    action: 'send_template',
    id: wa.id,
    templateName: 'waydidi_booking_confirmed',
    language: 'en',
    params: { booking_ref: 'WD-100', route: 'BKK to Pattaya', pickup_datetime: '2026-12-20 10:00', vehicle: 'SUV' },
    activePaidBookingOverride: true,
  });
  assert.equal(utilOverride.status, 200);

  // Re-opt-in, then test 131049 marketing cooldown (blocks marketing, allows utility) and global 131048 circuit (blocks all)
  await waHealth.setWhatsAppOptOut(wa.id, wa.userId, false);
  await waHealth.recordWhatsAppMetaError({ code: '131049', channelUserId: wa.userId, conversationId: wa.id, source: 'webhook_status' });
  const mktCooldown = await postAdmin({
    action: 'send_template',
    id: wa.id,
    templateName: 'waydidi_quote_followup',
    language: 'en',
    params: { customer_name: 'Alex', route: 'BKK to Pattaya', quote_url: 'https://waydidi.com/quote/abc' },
  });
  assert.equal(mktCooldown.status, 429);
  assert.equal((await mktCooldown.json()).deliveryStatus, 'suppressed_circuit_breaker');

  // Global 131048 circuit breaker blocks even Utility with activePaidBookingOverride
  await waHealth.recordWhatsAppMetaError({ code: '131048', channelUserId: wa.userId, conversationId: wa.id, source: 'send' });
  await waHealth.recordWhatsAppMetaError({ code: '131048', channelUserId: wa.userId, conversationId: wa.id, source: 'send' });
  const circuitBlocked = await postAdmin({
    action: 'send_template',
    id: wa.id,
    templateName: 'waydidi_booking_confirmed',
    language: 'en',
    params: { booking_ref: 'WD-101', route: 'BKK to Pattaya', pickup_datetime: '2026-12-20 10:00', vehicle: 'SUV' },
    activePaidBookingOverride: true,
  });
  assert.equal(circuitBlocked.status, 429);
  await db.prepare('DELETE FROM whatsapp_circuit_state').run();

  // Automatic Utility hooks gated by WHATSAPP_TEMPLATES_ENABLED === "1"
  const hookChat = await seedChat({ channel: 'whatsapp', userId: '66820001009' });
  fetchLog.length = 0;
  delete globalThis.__wave2Test.env.WHATSAPP_TEMPLATES_ENABLED;
  await templates.notifyBookingConfirmedWhatsApp({
    reference: 'WD-HOOK1',
    pickup: 'BKK Airport',
    dropoff: 'Hilton Pattaya',
    pickupDate: futureDate(),
    pickupTime: '10:00',
    vehicle: 'comfort_suv',
    customerPhone: `+${hookChat.userId}`,
    paymentStatus: 'paid',
  });
  assert.equal(fetchLog.filter((f) => f.url.includes('graph.facebook.com')).length, 0, 'disabled when WHATSAPP_TEMPLATES_ENABLED != 1');

  globalThis.__wave2Test.env.WHATSAPP_TEMPLATES_ENABLED = '1';
  try {
    const sentHook = await templates.notifyBookingConfirmedWhatsApp({
      reference: 'WD-HOOK1',
      pickup: 'BKK Airport',
      dropoff: 'Hilton Pattaya',
      pickupDate: futureDate(),
      pickupTime: '10:00',
      vehicle: 'comfort_suv',
      customerPhone: `+${hookChat.userId}`,
      paymentStatus: 'paid',
    });
    assert.equal(sentHook.ok, true);
    const sentDriver = await templates.notifyDriverAssignedWhatsApp({
      reference: 'WD-HOOK1',
      assignmentId: 'asgn-hook-1',
      customerPhone: `+${hookChat.userId}`,
      paymentStatus: 'paid',
      driverName: 'Somchai',
      carModelPlate: 'Toyota Fortuner (1กข 4829)',
      meetingInfo: 'Gate 3 arrivals',
    });
    assert.equal(sentDriver.ok, true);
  } finally {
    delete globalThis.__wave2Test.env.WHATSAPP_TEMPLATES_ENABLED;
  }
});

// ---------------------------------------------------------------------------
// 2. Multimodal Customer Intake (Pins, SSRF, Caps, Flight Vision, Fail-Closed Slips, Voice, Proxy, Fast-Ack)
// ---------------------------------------------------------------------------
test('Wave 2 Pillar 2: Thailand lat,lng pins, SSRF & size caps, flight OCR, fail-closed payment slip, voice notes, R2 proxy & fast-ack', async () => {
  // Location pin parsing (no Google Places fetch)
  const plainPin = await quotes.findPlace('13.7563, 100.5018');
  assert.ok(plainPin);
  assert.equal(plainPin.location.latitude, 13.7563);
  assert.equal(plainPin.location.longitude, 100.5018);
  assert.match(plainPin.displayName.text, /Pinned location/);

  const labeledPin = await quotes.findPlace('📍 My location: 12.92761,100.87708 (Hilton Pattaya)');
  assert.ok(labeledPin);
  assert.equal(labeledPin.displayName.text, 'Hilton Pattaya');
  assert.equal(labeledPin.location.latitude, 12.92761);

  const outOfBoundsPin = await quotes.findPlace('35.6762, 139.6503');
  assert.equal(outOfBoundsPin, null, 'outside Thailand bounds rejected without calling Google Places');

  // SSRF allowlist checks
  assert.equal(waMedia.isAllowedMetaMediaUrl('https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1'), true);
  assert.equal(waMedia.isAllowedMetaMediaUrl('https://mmg.whatsapp.net/d/f/abc'), true);
  assert.equal(waMedia.isAllowedMetaMediaUrl('http://lookaside.fbsbx.com/a'), false);
  assert.equal(waMedia.isAllowedMetaMediaUrl('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(waMedia.isAllowedMetaMediaUrl('https://evil.example.com/lookaside.fbsbx.com'), false);
  assert.equal(waMedia.isAllowedMetaMediaUrl('https://user:pass@lookaside.fbsbx.com/a'), false);

  const c = await seedChat({ channel: 'whatsapp', userId: '66820002001', body: 'Sending attachments' });
  const insertInbound = async (msgId, mediaId, kind, mime) => {
    await db
      .prepare("INSERT INTO website_chat_messages(id,conversation_id,sender,body,created_at,client_id,telegram_status) VALUES(?,?,'visitor','[media]',?,?,'sent')")
      .bind(`m-${msgId}`, c.id, iso(), `whatsapp:${msgId}`)
      .run();
    await db
      .prepare('INSERT INTO whatsapp_media(media_id,conversation_id,channel_message_id,kind,mime_type,received_at) VALUES(?,?,?,?,?,?)')
      .bind(mediaId, c.id, msgId, kind, mime, iso())
      .run();
  };

  // SSRF rejection during media processing
  await insertInbound('wamid.ssrf', 'med-ssrf', 'image', 'image/jpeg');
  mediaMetaById['med-ssrf'] = { url: 'https://169.254.169.254/secret', mime_type: 'image/jpeg', file_size: 100 };
  const ssrfRes = await waMedia.processWhatsAppMedia({
    ref: { kind: 'image', mediaId: 'med-ssrf', mimeType: 'image/jpeg', sha256: null, caption: null },
    channelMessageId: 'wamid.ssrf',
    conversationId: c.id,
  });
  assert.equal(ssrfRes.status, 'rejected');
  assert.equal(ssrfRes.reason, 'disallowed_media_host');

  // HTTP 302 redirect rejection (workerd-safe redirect: "manual" + explicit 3xx block)
  await insertInbound('wamid.redir', 'med-redir', 'image', 'image/jpeg');
  mediaMetaById['med-redir'] = { url: 'https://lookaside.fbsbx.com/redir.jpg', mime_type: 'image/jpeg', file_size: 100 };
  mediaBytesByUrl['https://lookaside.fbsbx.com/redir.jpg'] = { status: 302, location: 'https://evil.example.com/leak' };
  const redirRes = await waMedia.processWhatsAppMedia({
    ref: { kind: 'image', mediaId: 'med-redir', mimeType: 'image/jpeg', sha256: null, caption: null },
    channelMessageId: 'wamid.redir',
    conversationId: c.id,
  });
  assert.equal(redirRes.status, 'rejected');
  assert.equal(redirRes.reason, 'redirect_rejected');

  // Size-cap rejection (>10MB image, >2MB audio)
  await insertInbound('wamid.bigimg', 'med-bigimg', 'image', 'image/jpeg');
  mediaMetaById['med-bigimg'] = { url: 'https://lookaside.fbsbx.com/big.jpg', mime_type: 'image/jpeg', file_size: waMedia.MAX_IMAGE_PDF_BYTES + 1 };
  const bigImgRes = await waMedia.processWhatsAppMedia({
    ref: { kind: 'image', mediaId: 'med-bigimg', mimeType: 'image/jpeg', sha256: null, caption: null },
    channelMessageId: 'wamid.bigimg',
    conversationId: c.id,
  });
  assert.equal(bigImgRes.status, 'rejected');
  assert.equal(bigImgRes.reason, 'oversized');

  await insertInbound('wamid.bigaud', 'med-bigaud', 'audio', 'audio/ogg');
  mediaMetaById['med-bigaud'] = { url: 'https://lookaside.fbsbx.com/big.ogg', mime_type: 'audio/ogg', file_size: waMedia.MAX_AUDIO_BYTES + 1 };
  const bigAudRes = await waMedia.processWhatsAppMedia({
    ref: { kind: 'audio', mediaId: 'med-bigaud', mimeType: 'audio/ogg', sha256: null, caption: null },
    channelMessageId: 'wamid.bigaud',
    conversationId: c.id,
  });
  assert.equal(bigAudRes.status, 'rejected');

  // Flight ticket extraction + R2 archival + untrusted XML fencing + Admin Media Proxy + hydration
  await insertInbound('wamid.flight1', 'med-flight1', 'image', 'image/jpeg');
  const fakeJpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  mediaMetaById['med-flight1'] = { url: 'https://lookaside.fbsbx.com/flight1.jpg', mime_type: 'image/jpeg', file_size: fakeJpg.byteLength };
  mediaBytesByUrl['https://lookaside.fbsbx.com/flight1.jpg'] = { bytes: fakeJpg, mime: 'image/jpeg' };

  const flightVisionClient = {
    messages: {
      create: async () => ({
        stop_reason: 'end_turn',
        usage: { input_tokens: 100, output_tokens: 50 },
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              category: 'flight_ticket',
              summary: 'Thai Airways TG641 arriving BKK',
              flight: {
                flightNumber: 'TG641',
                airport: 'BKK',
                arrivalDate: futureDate(4),
                arrivalTime: '15:30',
                passengers: 3,
                destination: 'Hilton Pattaya',
                summary: 'TG641 to BKK arriving 15:30, 3 pax',
              },
            }),
          },
        ],
      }),
    },
  };
  const flightRes = await waMedia.processWhatsAppMedia(
    {
      ref: { kind: 'image', mediaId: 'med-flight1', mimeType: 'image/jpeg', sha256: null, caption: 'My flight' },
      channelMessageId: 'wamid.flight1',
      conversationId: c.id,
    },
    { visionClient: flightVisionClient },
  );
  assert.equal(flightRes.status, 'processed');
  assert.equal(flightRes.mediaCategory, 'flight_ticket');
  assert.equal(flightRes.fileKey, `whatsapp-media/${c.id}/med-flight1.jpg`);

  const flightMsg = await db.prepare("SELECT body FROM website_chat_messages WHERE id='m-wamid.flight1'").first();
  assert.match(flightMsg.body, /<untrusted_attachment type="flight_ticket">/);
  assert.match(flightMsg.body, /Flight: TG641/);

  // Admin Media Proxy returns R2 bytes with strict security headers and enforces auth
  globalThis.__wave2Test.user = { id: 'fin', displayName: 'Fin', role: 'finance' };
  const deniedProxy = await mediaProxy.GET(new Request('https://example.invalid/api/admin/chat/media/med-flight1'), {
    params: Promise.resolve({ mediaId: 'med-flight1' }),
  });
  assert.equal(deniedProxy.status, 403);

  globalThis.__wave2Test.user = { id: 'own1', displayName: 'Owner', role: 'owner' };
  const okProxy = await mediaProxy.GET(new Request('https://example.invalid/api/admin/chat/media/med-flight1'), {
    params: Promise.resolve({ mediaId: 'med-flight1' }),
  });
  assert.equal(okProxy.status, 200);
  assert.equal(okProxy.headers.get('content-security-policy'), "default-src 'none'");
  assert.equal(okProxy.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(okProxy.headers.get('content-disposition'), 'inline');
  assert.deepEqual(new Uint8Array(await okProxy.arrayBuffer()), fakeJpg);

  // Payment slip routing (FAIL-CLOSED: WAYDIDI_SLIP_AUTO_APPROVE not '1' -> always needs_review!)
  await db
    .prepare(
      `INSERT INTO bookings(reference,customer_name,customer_email,customer_phone,pickup,dropoff,pickup_date,pickup_time,passengers,luggage,vehicle,payment_method,total,status,payment_status,amount_paid,access_token_hash,service_type,created_at,updated_at)
       VALUES('WD-SLIP1','Guest','g@example.com',?,'BKK','Pattaya',?,'10:00',2,2,'comfort_suv','cash',2400,'confirmed','cash_due',0,'tokhash','transfer',?,?)`,
    )
    .bind(`+${c.userId}`, futureDate(3), iso(10_000), iso(10_000))
    .run();

  await insertInbound('wamid.slip1', 'med-slip1', 'image', 'image/png');
  const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 9, 8, 7, 6]);
  mediaMetaById['med-slip1'] = { url: 'https://lookaside.fbsbx.com/slip1.png', mime_type: 'image/png', file_size: fakePng.byteLength };
  mediaBytesByUrl['https://lookaside.fbsbx.com/slip1.png'] = { bytes: fakePng, mime: 'image/png' };

  const slipVisionClient = {
    messages: {
      create: async () => ({
        stop_reason: 'end_turn',
        usage: { input_tokens: 100, output_tokens: 40 },
        content: [{ type: 'text', text: JSON.stringify({ category: 'payment_slip', summary: 'PromptPay slip for 2,400 THB' }) }],
      }),
    },
  };
  // Delete ANTHROPIC_API_KEY briefly inside submitSlip OCR fallback so readSlip skips gracefully without hitting live API,
  // while our injected visionClient classifies it as a payment_slip!
  const savedKey = globalThis.__wave2Test.env.ANTHROPIC_API_KEY;
  delete globalThis.__wave2Test.env.ANTHROPIC_API_KEY;
  let slipRes;
  try {
    slipRes = await waMedia.processWhatsAppMedia(
      {
        ref: { kind: 'image', mediaId: 'med-slip1', mimeType: 'image/png', sha256: null, caption: 'paid' },
        channelMessageId: 'wamid.slip1',
        conversationId: c.id,
      },
      { visionClient: slipVisionClient },
    );
  } finally {
    globalThis.__wave2Test.env.ANTHROPIC_API_KEY = savedKey;
  }
  assert.equal(slipRes.status, 'processed');
  assert.equal(slipRes.mediaCategory, 'payment_slip');
  assert.ok(slipRes.slipId, 'slip submitted into payment_slips queue');
  const slipRow = await db.prepare('SELECT status FROM payment_slips WHERE id=?').bind(slipRes.slipId).first();
  assert.equal(slipRow.status, 'needs_review', 'fail-closed: never auto-approves without WAYDIDI_SLIP_AUTO_APPROVE=1');
  const slipMsg = await db.prepare("SELECT body FROM website_chat_messages WHERE id='m-wamid.slip1'").first();
  assert.match(slipMsg.body, /<untrusted_attachment type="payment_slip">/);
  assert.match(slipMsg.body, /Never confirm payment yourself/i);

  // Admin Chat API hydrates messages[].media[]
  const hydrated = await (await adminChat.GET(new Request(`https://example.invalid/api/admin/chat?id=${c.id}`))).json();
  const hydratedFlight = hydrated.messages.find((m) => m.id === 'm-wamid.flight1');
  assert.equal(hydratedFlight.media.length, 1);
  assert.equal(hydratedFlight.media[0].media_category, 'flight_ticket');
  assert.equal(hydratedFlight.media[0].preview_url, '/api/admin/chat/media/med-flight1');
  assert.equal(hydratedFlight.media[0].extracted.flightNumber, 'TG641');
  const hydratedSlip = hydrated.messages.find((m) => m.id === 'm-wamid.slip1');
  assert.equal(hydratedSlip.media[0].slip_id, slipRes.slipId);
  assert.equal(hydratedSlip.media[0].slip_review_url, '/admin/payments');

  // Voice note: skips gracefully without Whisper, transcribes when OPENAI_API_KEY set
  await insertInbound('wamid.voice1', 'med-voice1', 'audio', 'audio/ogg');
  const fakeOgg = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 1, 2, 3]);
  mediaMetaById['med-voice1'] = { url: 'https://mmg.whatsapp.net/v1.ogg', mime_type: 'audio/ogg; codecs=opus', file_size: fakeOgg.byteLength };
  mediaBytesByUrl['https://mmg.whatsapp.net/v1.ogg'] = { bytes: fakeOgg, mime: 'audio/ogg' };

  const skipVoice = await waMedia.processWhatsAppMedia({
    ref: { kind: 'audio', mediaId: 'med-voice1', mimeType: 'audio/ogg', sha256: null, caption: null },
    channelMessageId: 'wamid.voice1',
    conversationId: c.id,
  });
  assert.equal(skipVoice.status, 'skipped');

  globalThis.__wave2Test.env.OPENAI_API_KEY = 'sk-test-whisper';
  try {
    await insertInbound('wamid.voice2', 'med-voice2', 'audio', 'audio/ogg');
    mediaMetaById['med-voice2'] = { url: 'https://mmg.whatsapp.net/v1.ogg', mime_type: 'audio/ogg', file_size: fakeOgg.byteLength };
    const okVoice = await waMedia.processWhatsAppMedia({
      ref: { kind: 'audio', mediaId: 'med-voice2', mimeType: 'audio/ogg', sha256: null, caption: null },
      channelMessageId: 'wamid.voice2',
      conversationId: c.id,
    });
    assert.equal(okVoice.status, 'processed');
    assert.equal(okVoice.mediaCategory, 'voice_note');
    const voiceMsg = await db.prepare("SELECT body FROM website_chat_messages WHERE id='m-wamid.voice2'").first();
    assert.match(voiceMsg.body, /<untrusted_attachment type="voice_note">/);
    assert.match(voiceMsg.body, /BKK airport to Pattaya/);
  } finally {
    delete globalThis.__wave2Test.env.OPENAI_API_KEY;
  }

  // Webhook fast-ack (<500ms) with slow media download deferred inside waitUntil
  await bot.setCeeEnabled(false);
  let releaseMedia;
  mediaDelayGate = new Promise((r) => {
    releaseMedia = r;
  });
  mediaMetaById['med-slow1'] = { url: 'https://lookaside.fbsbx.com/flight1.jpg', mime_type: 'image/jpeg', file_size: fakeJpg.byteLength };
  const bgTasks = [];
  const t0 = Date.now();
  const fastRes = await runWithExecutionContext({ waitUntil: (p) => bgTasks.push(p) }, () =>
    waWebhook.POST(
      signedWa({
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  metadata: { phone_number_id: '123' },
                  contacts: [{ wa_id: '66820002099', profile: { name: 'FastMedia' } }],
                  messages: [
                    {
                      from: '66820002099',
                      id: 'wamid.fastmedia.1',
                      type: 'image',
                      image: { id: 'med-slow1', mime_type: 'image/jpeg' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      }),
    ),
  );
  const ackMs = Date.now() - t0;
  assert.equal(fastRes.status, 200);
  assert.ok(ackMs < 500, `webhook ack must not wait on media download (took ${ackMs}ms)`);
  assert.equal(bgTasks.length, 1);
  releaseMedia();
  mediaDelayGate = null;
  await Promise.all(bgTasks);
  await bot.setCeeEnabled(true);
});

// ---------------------------------------------------------------------------
// 3. Multi-Leg & Hourly Quote Drafts + >24h Template Fallback
// ---------------------------------------------------------------------------
test('Wave 2 Pillar 3A: quoteMultiLeg, hourly & multi-leg approval drafts, and >24h waydidi_quote_ready fallback', async () => {
  const leg1Date = futureDate(5);
  const leg2Date = futureDate(8);

  // quoteMultiLeg intersects fitting vehicles and sums server prices
  const mockLegQuoter = async (inp) => {
    if (inp.pickup === 'BKK') {
      return {
        ok: true,
        kind: 'transfer',
        summary: 'BKK → Pattaya',
        cars: [
          { vehicle: 'economy_sedan', name: 'Economy sedan', seats: 3, bags: 2, price: 1800, bookUrl: 'https://waydidi.com/1' },
          { vehicle: 'comfort_suv', name: 'Comfort SUV', seats: 4, bags: 4, price: 2300, bookUrl: 'https://waydidi.com/2' },
        ],
        notes: [],
      };
    }
    return {
      ok: true,
      kind: 'transfer',
      summary: 'Pattaya → BKK',
      cars: [
        // Only comfort_suv available on leg 2 -> economy_sedan excluded from intersection
        { vehicle: 'comfort_suv', name: 'Comfort SUV', seats: 4, bags: 4, price: 2200, bookUrl: 'https://waydidi.com/3' },
      ],
      notes: [],
    };
  };

  const multi = await quotes.quoteMultiLeg(
    {
      legs: [
        { pickup: 'BKK', dropoff: 'Pattaya', date: leg1Date, time: '10:00' },
        { pickup: 'Pattaya', dropoff: 'BKK', date: leg2Date, time: '14:00' },
      ],
      passengers: 2,
      bags: 2,
    },
    mockLegQuoter,
  );
  assert.equal(multi.ok, true);
  assert.equal(multi.kind, 'multi_leg');
  assert.equal(multi.cars.length, 1);
  assert.equal(multi.cars[0].vehicle, 'comfort_suv');
  assert.equal(multi.cars[0].price, 4500, '2300 + 2200 summed server-side');

  const tooManyLegs = await quotes.quoteMultiLeg(
    {
      legs: [1, 2, 3, 4].map((i) => ({ pickup: `A${i}`, dropoff: `B${i}`, date: leg1Date, time: '10:00' })),
      passengers: 2,
      bags: 2,
    },
    mockLegQuoter,
  );
  assert.equal(tooManyLegs.ok, false);
  assert.equal(tooManyLegs.handover, true);

  // Hourly + Multi-leg drafts work on SALES_AI_QUOTE_APPROVAL=whatsapp without leaking prices
  const hourlyChat = await seedChat({ channel: 'whatsapp', userId: '66820003001', body: 'Need 6 hours Bangkok driver' });
  const hourlyDraftReply = JSON.parse(
    await quoteDrafts.draftFromQuote(
      hourlyChat.id,
      'whatsapp',
      {
        serviceType: 'hourly',
        pickup: 'Marriott Sukhumvit',
        dropoff: '6 hours in bangkok',
        city: 'bangkok',
        hours: 6,
        date: leg1Date,
        time: '09:00',
        passengers: 3,
        bags: 2,
      },
      {
        ok: true,
        kind: 'hourly',
        summary: 'Bangkok, car and driver for 6 hours from Marriott Sukhumvit',
        cars: [{ vehicle: 'comfort_suv', name: 'Comfort SUV', price: 3200 }],
        notes: [],
      },
    ),
  );
  assert.equal(hourlyDraftReply.pending_approval, true);
  const hourlyDraft = await db.prepare('SELECT * FROM ai_quote_drafts WHERE conversation_id=?').bind(hourlyChat.id).first();
  assert.equal(hourlyDraft.service_type, 'hourly');
  assert.equal(hourlyDraft.hours, 6);
  assert.match(quoteRules.draftCard(hourlyDraft, 'WD_H1', 1), /Hourly \(6 hrs\)/);

  // Multi-leg draft through bot.runCee on approval channel
  const multiChat = await seedChat({ channel: 'whatsapp', userId: '66820003002', body: 'Round trip BKK and Pattaya' });
  const seenBodies = [];
  const multiBotClient = {
    beta: {
      messages: {
        create: async (b) => {
          seenBodies.push(structuredClone(b));
          if (seenBodies.length === 1) {
            return {
              stop_reason: 'tool_use',
              content: [
                {
                  type: 'tool_use',
                  id: 'ml-1',
                  name: 'quote_multi_leg',
                  input: {
                    legs: [
                      { pickup: 'BKK', dropoff: 'Pattaya', date: leg1Date, time: '10:00' },
                      { pickup: 'Pattaya', dropoff: 'BKK', date: leg2Date, time: '14:00' },
                    ],
                    passengers: 2,
                    bags: 2,
                  },
                },
              ],
              usage: { input_tokens: 50, output_tokens: 20 },
            };
          }
          return {
            stop_reason: 'end_turn',
            content: [{ type: 'text', text: 'Our team is confirming your round-trip price and will send it shortly!' }],
            usage: { input_tokens: 50, output_tokens: 20 },
          };
        },
      },
    },
  };
  await bot.runCee(multiChat.id, {
    client: multiBotClient,
    tools: {
      quoteTransfer: mockLegQuoter,
      quoteHourly: async () => ({ ok: false, reason: 'x', handover: false }),
      findPackages: async () => [],
      searchKnowledge: async () => ({ notes: [], places: [] }),
    },
  });
  const mlDraft = await db.prepare('SELECT * FROM ai_quote_drafts WHERE conversation_id=?').bind(multiChat.id).first();
  assert.equal(mlDraft.service_type, 'multi_leg');
  assert.equal(mlDraft.price_thb, 4500);
  assert.match(quoteRules.draftCard(mlDraft, 'WD_ML1', 1), /Multi-leg \(2 legs\)/);
  assert.doesNotMatch(JSON.stringify(seenBodies[1].messages.at(-1)), /4500|4,500/);

  // >24h expired window automatically falls back to waydidi_quote_ready when WHATSAPP_TEMPLATES_ENABLED=1
  const oldChat = await seedChat({ channel: 'whatsapp', userId: '66820003003', visitorAgoMs: 26 * 3600_000, body: 'BKK to Pattaya' });
  await quoteDrafts.draftFromQuote(
    oldChat.id,
    'whatsapp',
    { pickup: 'BKK Airport', dropoff: 'Pattaya', date: leg1Date, time: '10:00', passengers: 2, bags: 2 },
    { ok: true, kind: 'transfer', summary: 'BKK → Pattaya', cars: [{ vehicle: 'comfort_suv', name: 'Comfort SUV', price: 2300 }], notes: [] },
  );
  const oldDraft = await db.prepare('SELECT * FROM ai_quote_drafts WHERE conversation_id=?').bind(oldChat.id).first();

  globalThis.__wave2Test.env.WHATSAPP_TEMPLATES_ENABLED = '1';
  fetchLog.length = 0;
  try {
    const approved = await quoteDrafts.handleQuoteCallback(
      quoteRules.quoteCallback('ok', oldDraft.id, oldDraft.revision),
      { id: 111, first_name: 'Owner' },
      1,
    );
    assert.match(approved.text, /WhatsApp quote template/i);
    const updatedDraft = await db.prepare('SELECT status FROM ai_quote_drafts WHERE id=?').bind(oldDraft.id).first();
    assert.equal(updatedDraft.status, 'sent');
    const sentTpl = fetchLog.find((f) => f.url.includes('graph.facebook.com') && f.body && JSON.parse(f.body).type === 'template');
    assert.ok(sentTpl, 'waydidi_quote_ready template sent after outside_window');
    assert.equal(JSON.parse(sentTpl.body).template.name, 'waydidi_quote_ready');
  } finally {
    delete globalThis.__wave2Test.env.WHATSAPP_TEMPLATES_ENABLED;
  }
});

// ---------------------------------------------------------------------------
// 4. Direct /api/quotes/[token] Transfer & Cash Checkout + chat-pay + Email
// ---------------------------------------------------------------------------
test('Wave 2 Pillar 3B: /api/quotes/[token] legacy accept, Transfer & Cash 1-tap checkout (card 503), and chat-pay + WhatsApp email capture', async () => {
  const contactId = 'w2-contact-1';
  await db
    .prepare("INSERT INTO crm_contacts(id,name,email,phone,created_at,updated_at) VALUES(?,'Sam','sam@example.com','+66820004001',?,?)")
    .bind(contactId, now, now)
    .run();

  const makeSharedQuote = async (serviceType = 'transfer', hours = null) => {
    const made = await crm.crmAction(
      'quote',
      {
        contactId,
        title: `Test ${serviceType} quote`,
        pickup: 'Suvarnabhumi Airport',
        dropoff: serviceType === 'hourly' ? '6 hours in Bangkok' : 'Hilton Pattaya',
        tripDate: futureDate(7),
        tripTime: '11:00',
        vehicle: 'comfort_suv',
        amountMinor: 250000, // 2,500 THB authoritative server price
        expiresAt: new Date(Date.now() + 3 * 3600_000).toISOString(),
        serviceType,
        hours,
      },
      'own1',
      'owner',
    );
    const shared = await crm.crmAction('quote_share', { id: made.id }, 'own1', 'owner');
    const token = shared.url.split('/').pop();
    return { id: made.id, token };
  };

  // A) Legacy POST {} still calls acceptQuote and returns { path: '/f/...' }
  const qLegacy = await makeSharedQuote('hourly', 6);
  const pub = await crm.publicQuote(qLegacy.token);
  assert.equal(pub.service_type, 'hourly');
  assert.equal(pub.hours, 6);
  const legacyRes = await quoteRoute.POST(
    new Request(`https://example.invalid/api/quotes/${qLegacy.token}`, {
      method: 'POST',
      headers: { origin: 'https://example.invalid', 'content-type': 'application/json' },
      body: JSON.stringify({}),
    }),
    { params: Promise.resolve({ token: qLegacy.token }) },
  );
  assert.equal(legacyRes.status, 200);
  assert.match((await legacyRes.json()).path, /^\/f\//);

  // B) Card checkout fails closed with 503; bank transfer ignores client-supplied price and books authoritative 2,500 THB
  const qTransfer = await makeSharedQuote('transfer');
  const cardRes = await quoteRoute.POST(
    new Request(`https://example.invalid/api/quotes/${qTransfer.token}`, {
      method: 'POST',
      headers: { origin: 'https://example.invalid', 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'checkout',
        paymentMethod: 'card',
        leadName: 'Sam Traveler',
        leadEmail: 'sam@example.com',
        leadPhone: '+66820004001',
        flightNumber: 'TG641',
        passengers: 3,
        luggage: 3,
      }),
    }),
    { params: Promise.resolve({ token: qTransfer.token }) },
  );
  assert.equal(cardRes.status, 503);
  const transferRes = await quoteRoute.POST(
    new Request(`https://example.invalid/api/quotes/${qTransfer.token}`, {
      method: 'POST',
      headers: { origin: 'https://example.invalid', 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'checkout',
        paymentMethod: 'transfer',
        leadName: 'Sam Traveler',
        leadEmail: 'sam@example.com',
        leadPhone: '+66820004001',
        flightNumber: 'TG641',
        passengers: 3,
        luggage: 3,
        total: 1, // tampered client price must be ignored
        amountMinor: 100,
      }),
    }),
    { params: Promise.resolve({ token: qTransfer.token }) },
  );
  assert.equal(transferRes.status, 200);
  const transferJson = await transferRes.json();
  assert.equal(transferJson.ok, true);
  assert.equal(transferJson.mode, 'confirmed');
  assert.match(transferJson.url, /^\/booking\/confirmation\//);
  const bookingTransfer = await db.prepare('SELECT total,status,payment_method,payment_status,flight_number FROM bookings WHERE reference=?').bind(transferJson.reference).first();
  assert.equal(bookingTransfer.total, 2500);
  assert.equal(bookingTransfer.status, 'confirmed');
  assert.equal(bookingTransfer.payment_method, 'transfer');
  assert.equal(bookingTransfer.payment_status, 'pending');
  assert.equal(bookingTransfer.flight_number, 'TG641');

  // C) Direct Cash Checkout is rejected with 400 CASH_PAYMENT_UNAVAILABLE on website quotes,
  // while re-submitting transfer checkout on an already confirmed quote returns 409 without rotating access_token_hash
  const qCash = await makeSharedQuote('transfer');
  const cashRes = await quoteRoute.POST(
    new Request(`https://example.invalid/api/quotes/${qCash.token}`, {
      method: 'POST',
      headers: { origin: 'https://example.invalid', 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'checkout',
        paymentMethod: 'cash',
        leadName: 'Sam Cash',
        leadEmail: 'sam.cash@example.com',
        leadPhone: '+66820004002',
        passengers: 2,
        luggage: 2,
      }),
    }),
    { params: Promise.resolve({ token: qCash.token }) },
  );
  assert.equal(cashRes.status, 400);
  const cashErr = await cashRes.json();
  assert.equal(cashErr.code, 'CASH_PAYMENT_UNAVAILABLE');

  const transfer2Res = await quoteRoute.POST(
    new Request(`https://example.invalid/api/quotes/${qCash.token}`, {
      method: 'POST',
      headers: { origin: 'https://example.invalid', 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'checkout',
        paymentMethod: 'transfer',
        leadName: 'Sam Transfer',
        leadEmail: 'sam.cash@example.com',
        leadPhone: '+66820004002',
        passengers: 2,
        luggage: 2,
      }),
    }),
    { params: Promise.resolve({ token: qCash.token }) },
  );
  assert.equal(transfer2Res.status, 200);
  const transfer2Json = await transfer2Res.json();
  assert.equal(transfer2Json.ok, true);
  assert.equal(transfer2Json.mode, 'confirmed');
  assert.match(transfer2Json.url, /^\/booking\/confirmation\//);
  const bookingTransfer2 = await db.prepare('SELECT total,status,payment_status,access_token_hash FROM bookings WHERE reference=?').bind(transfer2Json.reference).first();
  assert.equal(bookingTransfer2.total, 2500);
  assert.equal(bookingTransfer2.status, 'confirmed');
  assert.equal(bookingTransfer2.payment_status, 'pending');

  // Re-submitting checkout on an already confirmed booking must NOT overwrite access_token_hash (returns 409)
  await db.prepare("UPDATE crm_quotes SET status='accepted' WHERE id=?").bind(qCash.id).run();
  const dupCheckout = await quoteRoute.POST(
    new Request(`https://example.invalid/api/quotes/${qCash.token}`, {
      method: 'POST',
      headers: { origin: 'https://example.invalid', 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'checkout',
        paymentMethod: 'transfer',
        leadName: 'Sam Transfer',
        leadEmail: 'sam.cash@example.com',
        leadPhone: '+66820004002',
        passengers: 2,
        luggage: 2,
      }),
    }),
    { params: Promise.resolve({ token: qCash.token }) },
  );
  assert.equal(dupCheckout.status, 409);
  const afterDup = await db.prepare('SELECT access_token_hash FROM bookings WHERE reference=?').bind(transfer2Json.reference).first();
  assert.equal(afterDup.access_token_hash, bookingTransfer2.access_token_hash, 'confirmed booking confirmation link must remain valid');

  // D) chat-pay: WhatsApp conversation with no email captures leadEmail, returns 503 for unconfigured online pay, and confirms test_pay
  const waPayChat = await seedChat({ channel: 'whatsapp', userId: '66820004099', email: null });
  const linkRes = await chatPay.createChatPaymentLink(
    waPayChat.id,
    {
      kind: 'transfer',
      pickup: 'BKK',
      dropoff: 'Pattaya',
      city: '',
      hours: 0,
      date: futureDate(6),
      time: '12:00',
      passengers: 2,
      bags: 2,
      vehicle: 'comfort_suv',
      leadName: 'Nok Guest',
      leadPhone: '+66820004099',
      leadEmail: 'nok@example.com',
    },
    {
      quoteTransfer: async () => ({
        ok: true,
        kind: 'transfer',
        summary: 'BKK → Pattaya',
        cars: [{ vehicle: 'comfort_suv', name: 'Comfort SUV', seats: 4, bags: 4, price: 2400, bookUrl: 'https://waydidi.com/b' }],
        notes: [],
      }),
      quoteHourly: async () => ({ ok: false, reason: 'x', handover: false }),
    },
  );
  assert.equal(linkRes.ok, true);
  const savedConv = await db.prepare('SELECT customer_email FROM website_conversations WHERE id=?').bind(waPayChat.id).first();
  assert.equal(savedConv.customer_email, 'nok@example.com', 'leadEmail persisted on WhatsApp conversation');

  const linkId = linkRes.url.split('/').pop();
  const chatPayUnavailable = await chatPayRoute.POST(
    new Request(`https://example.invalid/api/chat-pay/${linkId}`, {
      method: 'POST',
      headers: { origin: 'https://example.invalid', 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'pay' }),
    }),
    { params: Promise.resolve({ id: linkId }) },
  );
  assert.equal(chatPayUnavailable.status, 503);
  const chatPayTest = await chatPayRoute.POST(
    new Request(`https://example.invalid/api/chat-pay/${linkId}`, {
      method: 'POST',
      headers: { origin: 'https://example.invalid', 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'test_pay' }),
    }),
    { params: Promise.resolve({ id: linkId }) },
  );
  assert.equal(chatPayTest.status, 200);
  const chatPayJson = await chatPayTest.json();
  assert.equal(chatPayJson.ok, true);
  assert.ok(chatPayJson.reference);
});

// ---------------------------------------------------------------------------
// 5. Playbook v2.0 WhatsApp Voice + Wave 1 Anti-Ban Regression
// ---------------------------------------------------------------------------
test('Wave 2 Pillar 4: Playbook v2.0 WhatsApp voice preserves Wave 1 Meta anti-ban invariants', () => {
  const waPrompt = bot.systemPrompt('Monday, 7 December 2026', 'whatsapp');
  // Playbook v2.0 voice assertions
  assert.match(waPrompt, /Fun Local Travel Expert/);
  assert.match(waPrompt, /corporate filler/i);
  assert.match(waPrompt, /em dashes/i);
  assert.match(waPrompt, /single effortless qualifying question/i);
  assert.match(waPrompt, /Meet & Greet/i);
  assert.match(waPrompt, /<untrusted_attachment>/);
  assert.match(waPrompt, /quote_multi_leg/);
  // Wave 1 Meta 2026 anti-ban invariants preserved intact
  assert.match(waPrompt, /Strict Waydidi scope \(non-overridable\)/);
  assert.match(waPrompt, /NOT a general-purpose AI assistant/i);
  assert.match(waPrompt, /Never say "the link below"/);
  assert.match(waPrompt, /https:\/\/waydidi\.com\/account\/trips/);
  assert.equal(bot.WHATSAPP_MAX_TOKENS, 700);
});
