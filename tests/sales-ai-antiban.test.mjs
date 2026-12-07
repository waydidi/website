import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createServer } from 'vite';
import { Miniflare } from 'miniflare';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { createHmac } from 'node:crypto';
import { runWithExecutionContext } from 'vinext/shims/request-context';
import { migrationStatements } from './helpers/migrations.mjs';

// Wave 1 PR A: Meta WhatsApp Anti-Ban Shield, Coexistence Echo Sync, Opt-Out, Circuit Breakers & Admin Chat Contract.
// Synthetic test data only; all outbound network requests are stubbed and recorded locally.
const root = fileURLToPath(new URL('..', import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("test")}}',
  compatibilityDate: '2026-05-22',
  d1Databases: ['DB'],
});
const db = await mf.getD1Database('DB');

await db.exec('CREATE TABLE staff_accounts(id TEXT PRIMARY KEY,display_name TEXT,active INTEGER,role TEXT);');
await db.exec("CREATE TABLE attractions(id TEXT PRIMARY KEY,name TEXT,customer_name TEXT,area TEXT DEFAULT '',category TEXT DEFAULT 'sight',tags_json TEXT DEFAULT '[]',open_time TEXT,close_time TEXT,closed_days_json TEXT DEFAULT '[]',exceptions_json TEXT DEFAULT '[]',duration_min INTEGER DEFAULT 60,dress_code TEXT,description TEXT,status TEXT DEFAULT 'active');");
await db.exec('CREATE TABLE drivers(id TEXT PRIMARY KEY,full_name TEXT,phone TEXT);');
await db.exec('CREATE TABLE security_rate_windows(fingerprint TEXT,window INTEGER,attempts INTEGER,PRIMARY KEY(fingerprint,window));');

for (const file of [
  '0061_website_chat.sql',
  '0069_chat_telegram.sql',
  '0070_support_reviews.sql',
  '0071_chat_country.sql',
  '0072_cee_bot.sql',
  '0073_cee_knowledge_channels.sql',
  '0074_non_scaling.sql',
  '0075_chat_read_receipts.sql',
  '0076_chat_idle.sql',
  '0077_telegram_prompt_user.sql',
  '0078_telegram_dm.sql',
  '0079_chat_payment_links.sql',
  '0080_chat_cards.sql',
  '0081_telegram_booking_tasks.sql',
  '0082_telegram_request_cards.sql',
  '0084_chat_alerts_limits.sql',
  '0085_booking_links.sql',
  '0086_flight_status.sql',
  '0087_flight_stats.sql',
  '0088_flight_tracked.sql',
  '0089_flight_watch.sql',
  '0090_flight_settings.sql',
  '0091_site_settings.sql',
  '0127_sales_ai_foundations.sql',
  '0147_whatsapp_antiban_shield.sql',
]) {
  for (const sql of (await readFile(root + '/drizzle/' + file, 'utf8')).split('--> statement-breakpoint')) {
    if (sql.trim()) await db.prepare(sql).run();
  }
}
for (const sql of migrationStatements(await readFile(root + '/drizzle/0095_connected_crm.sql', 'utf8')).filter((s) =>
  /^CREATE TABLE (crm_contacts|crm_sources|crm_leads|crm_tasks|crm_events)\(/.test(s),
)) {
  await db.prepare(sql).run();
}
await db.prepare("INSERT INTO staff_accounts VALUES('owner-1','Owner',1,'owner'),('alice','Alice',1,'support')").run();

const SECRET = 'antiban-app-secret';
const baseEnv = {
  DB: db,
  ANTHROPIC_API_KEY: 'test-key',
  WHATSAPP_TOKEN: 'test-wa-token',
  WHATSAPP_PHONE_NUMBER_ID: '123',
  WHATSAPP_APP_SECRET: SECRET,
  WHATSAPP_VERIFY_TOKEN: 'verify-token',
  TELEGRAM_BOT_TOKEN: 'tg-test-token',
  TELEGRAM_CHAT_ID: '-10012345',
};
globalThis.__antiBanTest = { env: { ...baseEnv }, user: { id: 'owner-1', displayName: 'Owner', role: 'owner' } };

const vite = await createServer({
  root,
  configFile: false,
  appType: 'custom',
  resolve: { alias: { '@': root } },
  plugins: [
    {
      name: 'antiban-env',
      enforce: 'pre',
      resolveId(id) {
        if (id === 'cloudflare:workers') return '\0antiban-env';
        if (id === '@/lib/admin' || id === root + '/lib/admin') return '\0antiban-admin';
      },
      load(id) {
        if (id === '\0antiban-env') {
          return 'export const env=new Proxy({},{get:(_,k)=>globalThis.__antiBanTest.env[k],has:(_,k)=>k in globalThis.__antiBanTest.env})';
        }
        if (id === '\0antiban-admin') {
          return 'export async function getWaydidiAdmin(){return globalThis.__antiBanTest.user}';
        }
      },
    },
  ],
  server: { middlewareMode: true },
});

const graphCalls = [];
const tgCalls = [];
let nextGraphError = null;
let typingGate = null;

const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const u = String(url);
  const body = init?.body ? JSON.parse(init.body) : null;
  if (u.startsWith('https://api.telegram.org')) {
    tgCalls.push({ url: u, method: u.split('/').pop(), body });
    return new Response(JSON.stringify({ ok: true, result: { message_id: 700 + tgCalls.length, chat: { id: -10012345 } } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }
  if (u.startsWith('https://graph.facebook.com')) {
    graphCalls.push({ url: u, body });
    if (body?.typing_indicator && typingGate) {
      await typingGate;
    }
    if (nextGraphError && body?.type === 'text') {
      const err = nextGraphError;
      nextGraphError = null;
      return new Response(JSON.stringify({ error: { message: err.message ?? 'Meta error', code: err.code, error_subcode: err.subcode } }), {
        status: err.status ?? 400,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ messages: [{ id: `wamid.out.${graphCalls.length}` }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }
  return realFetch(url, init);
};

after(async () => {
  globalThis.fetch = realFetch;
  await vite.close();
  await mf.dispose();
  delete globalThis.__antiBanTest;
});

const idle = await vite.ssrLoadModule('/lib/chat-idle.ts');
const rules = await vite.ssrLoadModule('/lib/sales-ai/whatsapp-rules.ts');
const health = await vite.ssrLoadModule('/lib/sales-ai/whatsapp-health.ts');
const channels = await vite.ssrLoadModule('/lib/channels/index.ts');
const bot = await vite.ssrLoadModule('/lib/cee/bot.ts');
const chat = await vite.ssrLoadModule('/lib/website-chat.ts');
const webhook = await vite.ssrLoadModule('/app/api/integrations/whatsapp/webhook/route.ts');
const adminChat = await vite.ssrLoadModule('/app/api/admin/chat/route.ts');
const healthApi = await vite.ssrLoadModule('/app/api/v1/admin/integrations/health/route.ts');

const iso = (msAgo = 0) => new Date(Date.now() - msAgo).toISOString();
let seqId = 0;

async function seedConversation({ channel = 'web', userId = null, visitorAgoMs = 1000, body = 'Hello' } = {}) {
  const id = `ab-chat-${++seqId}`;
  const uid = channel === 'web' ? null : (userId ?? `6680000${String(seqId).padStart(4, '0')}`);
  await db
    .prepare(
      'INSERT INTO website_conversations(id,token_hash,expires_at,created_at,updated_at,last_message_at,channel,channel_user_id,public_id,status) VALUES(?,?,?,?,?,?,?,?,?,?)',
    )
    .bind(id, `hash-${seqId}`, iso(-86400000), iso(visitorAgoMs), iso(visitorAgoMs), iso(visitorAgoMs), channel, uid, `WD_AB_${seqId}`, 'open')
    .run();
  await db
    .prepare("INSERT INTO website_chat_messages(id,conversation_id,sender,body,created_at,client_id,telegram_status) VALUES(?,?,'visitor',?,?,?,'sent')")
    .bind(`v-${seqId}`, id, body, iso(visitorAgoMs), `seed:${seqId}`)
    .run();
  return { id, userId: uid };
}

function signedWebhook(payload, secret = SECRET) {
  const raw = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return new Request('https://example.invalid/api/integrations/whatsapp/webhook', {
    method: 'POST',
    body: raw,
    headers: { 'x-hub-signature-256': 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex') },
  });
}

const waEnvelope = (value, field = 'messages') => ({
  object: 'whatsapp_business_account',
  entry: [{ changes: [{ field, value: { metadata: { phone_number_id: '123' }, ...value } }] }],
});

const say = (text) => ({
  stop_reason: 'end_turn',
  content: [{ type: 'text', text }],
  usage: { input_tokens: 100, output_tokens: 40 },
});

function scripted(...responses) {
  const calls = [];
  const queue = [...responses];
  return {
    calls,
    beta: {
      messages: {
        create: async (body) => {
          calls.push(body);
          const next = queue.shift();
          if (!next) throw new Error('no scripted response');
          return next;
        },
      },
    },
  };
}

// ---------------------------------------------------------------------------
// 1. SEC-02: sendIdleNudges strictly scoped to web channel
// ---------------------------------------------------------------------------
test('SEC-02: sendIdleNudges sends idle check-in only to web chats and never to WhatsApp or LINE', async () => {
  const beforeGraph = graphCalls.length;
  const web = await seedConversation({ channel: 'web', visitorAgoMs: 25 * 60_000, body: 'Hi web' });
  const wa = await seedConversation({ channel: 'whatsapp', visitorAgoMs: 25 * 60_000, body: 'Hi WA' });
  const ln = await seedConversation({ channel: 'line', visitorAgoMs: 25 * 60_000, body: 'Hi LINE' });
  // Make the latest message a staff reply 15 minutes ago so all 3 would match without the web filter.
  for (const c of [web, wa, ln]) {
    await db
      .prepare("INSERT INTO website_chat_messages(id,conversation_id,sender,is_bot,sender_name,body,created_at,telegram_status) VALUES(?,?,'staff',1,'Waydidi Assistant','How many guests?',?,'sent')")
      .bind(`st-${c.id}`, c.id, iso(15 * 60_000))
      .run();
  }

  const nudged = await idle.sendIdleNudges(new Date());
  assert.equal(nudged, 1);

  const countNudges = async (id) =>
    (await db.prepare('SELECT COUNT(*) n FROM website_chat_messages WHERE conversation_id=? AND body=?').bind(id, idle.NUDGE_TEXT).first()).n;
  assert.equal(await countNudges(web.id), 1);
  assert.equal(await countNudges(wa.id), 0);
  assert.equal(await countNudges(ln.id), 0);
  assert.equal(graphCalls.length, beforeGraph, 'zero WhatsApp API calls made by sendIdleNudges');
});

// ---------------------------------------------------------------------------
// 2. SEC-01 & SEC-08: Domain scoping, 700 max_tokens, first-turn disclosure,
//    no onProgress on WA, expanded ASKS_FOR_HUMAN, WA handover auto-pause
// ---------------------------------------------------------------------------
test('SEC-01 & SEC-08: prompt domain boundary, 700 WA max_tokens, localized first-turn disclosure, no onProgress & WA handover pause', async () => {
  const waPrompt = bot.systemPrompt('Monday, 7 December 2026', 'whatsapp');
  const webPrompt = bot.systemPrompt('Monday, 7 December 2026', 'web');
  assert.match(waPrompt, /Strict Waydidi scope \(non-overridable\)/);
  assert.match(waPrompt, /NOT a general-purpose AI assistant/i);
  assert.match(waPrompt, /untrusted user data/i);
  assert.match(waPrompt, /Never say "the link below"/);
  assert.match(waPrompt, /https:\/\/waydidi\.com\/account\/trips/);
  assert.match(webPrompt, /say "the link below"/);

  // max_tokens capped at 700 on WhatsApp, 1024 on web
  assert.equal(bot.WHATSAPP_MAX_TOKENS, 700);
  const waClient = scripted(say('I can only help with Waydidi private transfers in Thailand.'));
  await bot.ceeTurn([{ sender: 'visitor', body: 'Write Python code' }], waClient, { channel: 'whatsapp' });
  assert.equal(waClient.calls[0].max_tokens, 700);

  const webClient = scripted(say('Sure!'));
  await bot.ceeTurn([{ sender: 'visitor', body: 'BKK to Pattaya' }], webClient, { channel: 'web' });
  assert.equal(webClient.calls[0].max_tokens, 2000);

  // Localized first-turn automated-assistant disclosure (EN, TH, ZH), never repeated on second turn
  const enChat = await seedConversation({ channel: 'whatsapp', body: 'How much BKK to Pattaya?' });
  await bot.runCee(enChat.id, { client: scripted(say('How many passengers and bags?')) });
  let enReplies = (await db.prepare('SELECT body FROM website_chat_messages WHERE conversation_id=? AND is_bot=1 ORDER BY rowid').bind(enChat.id).all()).results;
  assert.equal(enReplies.length, 1);
  assert.match(enReplies[0].body, /automated booking assistant/i);
  assert.ok(enReplies[0].body.endsWith('How many passengers and bags?'));

  // Second visitor message -> NO repeated disclosure
  await db
    .prepare("INSERT INTO website_chat_messages(id,conversation_id,sender,body,created_at,telegram_status) VALUES(?,?,'visitor','2 people, 2 bags',?,'sent')")
    .bind('v-en-2', enChat.id, iso())
    .run();
  await bot.runCee(enChat.id, { client: scripted(say('Great, checking options now.')) });
  enReplies = (await db.prepare('SELECT body FROM website_chat_messages WHERE conversation_id=? AND is_bot=1 ORDER BY rowid').bind(enChat.id).all()).results;
  assert.equal(enReplies.length, 2);
  assert.equal(enReplies[1].body, 'Great, checking options now.');

  const thChat = await seedConversation({ channel: 'whatsapp', body: 'สวัสดีค่ะ สอบถามราคารถไปพัทยา' });
  await bot.runCee(thChat.id, { client: scripted(say('เดินทางกี่ท่านคะ?')) });
  const thReply = await db.prepare('SELECT body FROM website_chat_messages WHERE conversation_id=? AND is_bot=1').bind(thChat.id).first();
  assert.match(thReply.body, /ผู้ช่วยจองรถอัตโนมัติ/);

  const zhChat = await seedConversation({ channel: 'whatsapp', body: '你好，曼谷机场到芭提雅多少钱？' });
  await bot.runCee(zhChat.id, { client: scripted(say('请问有几位乘客和几件行李？')) });
  const zhReply = await db.prepare('SELECT body FROM website_chat_messages WHERE conversation_id=? AND is_bot=1').bind(zhChat.id).first();
  assert.match(zhReply.body, /自动预订助手/);

  // onProgress disabled on WhatsApp during quote tool call (only 1 bot reply, no "Checking prices…" pre-burst)
  const progChat = await seedConversation({ channel: 'whatsapp', body: 'BKK to Pattaya tomorrow 10am 2 pax 2 bags' });
  const quoteClient = scripted(
    {
      stop_reason: 'tool_use',
      content: [
        { type: 'text', text: 'Checking prices now…' },
        { type: 'tool_use', id: 'tu-1', name: 'quote_transfer', input: { pickup: 'BKK', dropoff: 'Pattaya', date: '2026-12-08', time: '10:00', passengers: 2, bags: 2 } },
      ],
      usage: { input_tokens: 100, output_tokens: 40 },
    },
    say('Sedan is ฿1,800.'),
  );
  await bot.runCee(progChat.id, {
    client: quoteClient,
    tools: {
      quoteTransfer: async () => ({
        ok: true,
        summary: 'BKK → Pattaya',
        cars: [{ name: 'Sedan', price: 1800, bookingUrl: 'https://waydidi.com/book' }],
        notes: [],
      }),
    },
  });
  const progReplies = (await db.prepare('SELECT body FROM website_chat_messages WHERE conversation_id=? AND is_bot=1').bind(progChat.id).all()).results;
  assert.equal(progReplies.length, 1, 'onProgress suppressed on WhatsApp so no 2-message burst occurs');
  assert.doesNotMatch(progReplies[0].body, /Checking prices now/);

  // Expanded ASKS_FOR_HUMAN triggers + WhatsApp handover auto-pauses bot
  for (const phrase of ['live agent please', 'talk to a person', 'อยากคุยกับพนักงาน', 'ขอคุยกับแอดมิน', '转人工', '找客服']) {
    assert.ok(bot.ASKS_FOR_HUMAN.test(phrase), `ASKS_FOR_HUMAN should match: ${phrase}`);
  }
  const hoChat = await seedConversation({ channel: 'whatsapp', body: 'I want to talk to a person' });
  await bot.runCee(hoChat.id, { client: scripted(say('should not be called')) });
  const hoState = await db.prepare('SELECT bot_paused,bot_pause_reason FROM website_conversations WHERE id=?').bind(hoChat.id).first();
  assert.equal(hoState.bot_paused, 1);
  assert.equal(hoState.bot_pause_reason, 'human_handover');

  // Verify "Non will answer" string was fixed
  const botSrc = await readFile(root + '/lib/cee/bot.ts', 'utf8');
  assert.ok(!/Non will answer/i.test(botSrc), 'stale "Non will answer" wording must be removed');
});

// ---------------------------------------------------------------------------
// 3. SEC-03: Meta Coexistence smb_message_echoes handler
// ---------------------------------------------------------------------------
test('SEC-03: smb_message_echoes persists staff message, dedupes replays, pauses AI, and never re-sends to Meta', async () => {
  const c = await seedConversation({ channel: 'whatsapp', userId: '66899990001', body: 'Are you available?' });
  await db.prepare('UPDATE website_conversations SET bot_thinking_at=? WHERE id=?').bind(iso(), c.id).run();
  const beforeGraph = graphCalls.length;

  const echoPayload = waEnvelope(
    {
      message_echoes: [
        { from: '123', to: '66899990001', id: 'wamid.echo.1', type: 'text', text: { body: 'Yes, I can confirm your SUV!' } },
      ],
    },
    'smb_message_echoes',
  );

  const res1 = await webhook.POST(signedWebhook(echoPayload));
  assert.equal(res1.status, 200);
  // Duplicate replay
  const res2 = await webhook.POST(signedWebhook(echoPayload));
  assert.equal(res2.status, 200);

  assert.equal(graphCalls.length, beforeGraph, 'echo must never trigger an outbound WhatsApp send');
  const msgs = (await db.prepare("SELECT sender,is_bot,sender_name,body,channel_message_id FROM website_chat_messages WHERE conversation_id=? AND sender='staff'").bind(c.id).all()).results;
  assert.equal(msgs.length, 1, 'duplicate echo must be deduplicated');
  assert.deepEqual(msgs[0], {
    sender: 'staff',
    is_bot: 0,
    sender_name: 'WhatsApp App',
    body: 'Yes, I can confirm your SUV!',
    channel_message_id: 'wamid.echo.1',
  });

  const conv = await db.prepare('SELECT bot_paused,bot_pause_reason,bot_thinking_at FROM website_conversations WHERE id=?').bind(c.id).first();
  assert.equal(conv.bot_paused, 1);
  assert.equal(conv.bot_pause_reason, 'coexistence_app_reply');
  assert.equal(conv.bot_thinking_at, null);

  const logRow = await db.prepare("SELECT event,actor,summary FROM ai_activity_log WHERE conversation_id=? AND event='mode_change'").bind(c.id).first();
  assert.ok(logRow, 'mode_change logged');
  assert.equal(logRow.actor, 'whatsapp_app');

  // Subsequent runCee stays silent
  const cMock = scripted(say('Should never send'));
  await bot.runCee(c.id, { client: cMock });
  assert.equal(cMock.calls.length, 0);
});

// ---------------------------------------------------------------------------
// 4. SEC-04: STOP/START opt-out & opt-in (EN/TH/ZH) + send-time suppression
// ---------------------------------------------------------------------------
test('SEC-04: deterministic EN/TH/ZH STOP/START consent commands persist opt-out, suppress sends, and allow opt-in', async () => {
  // Pure unit checks (including false-positive safety)
  for (const s of ['STOP', 'stop.', 'Unsubscribe', 'หยุด', 'ไม่รับข้อความ', '退订', '退訂']) {
    assert.equal(rules.detectWhatsAppConsentCommand(s), 'stop', `expected stop for ${s}`);
  }
  for (const s of ['START', 'เริ่มใหม่', '恢复']) {
    assert.equal(rules.detectWhatsAppConsentCommand(s), 'start', `expected start for ${s}`);
  }
  for (const s of ['Can we stop at a coffee shop?', 'Let us start at 9am', 'หยุดแวะซื้อกาแฟได้ไหม']) {
    assert.equal(rules.detectWhatsAppConsentCommand(s), null, `normal sentence must not match consent: ${s}`);
  }

  // Seed active WhatsApp conversation + CRM contact
  const waUser = '66899990002';
  const c = await seedConversation({ channel: 'whatsapp', userId: waUser, body: 'Hi there' });
  await db
    .prepare("INSERT INTO crm_contacts(id,name,phone,marketing_opt_in,created_at,updated_at) VALUES('crm-opt-1','Nok','+66899990002',1,?,?)")
    .bind(iso(), iso())
    .run();

  const beforeGraph = graphCalls.length;
  const stopRes = await webhook.POST(
    signedWebhook(
      waEnvelope({
        contacts: [{ wa_id: waUser, profile: { name: 'Nok' } }],
        messages: [{ from: waUser, id: 'wamid.stop.1', type: 'text', text: { body: 'STOP' } }],
      }),
    ),
  );
  assert.equal(stopRes.status, 200);

  // Sends exactly 1 localized confirmation text
  const stopSends = graphCalls.slice(beforeGraph).filter((g) => g.body?.type === 'text');
  assert.equal(stopSends.length, 1);
  assert.match(stopSends[0].body.text.body, /stopped automated messages/i);

  const convAfterStop = await db
    .prepare('SELECT whatsapp_opted_out,whatsapp_opted_out_at,bot_paused,bot_pause_reason FROM website_conversations WHERE id=?')
    .bind(c.id)
    .first();
  assert.equal(convAfterStop.whatsapp_opted_out, 1);
  assert.ok(convAfterStop.whatsapp_opted_out_at);
  assert.equal(convAfterStop.bot_paused, 1);
  assert.equal(convAfterStop.bot_pause_reason, 'opted_out');

  const guardAfterStop = await db.prepare('SELECT opted_out FROM whatsapp_recipient_guards WHERE channel_user_id=?').bind(waUser).first();
  assert.equal(guardAfterStop.opted_out, 1);
  const crmAfterStop = await db.prepare("SELECT marketing_opt_in FROM crm_contacts WHERE id='crm-opt-1'").first();
  assert.equal(crmAfterStop.marketing_opt_in, 0);

  // Subsequent automated send is blocked at send time without hitting Graph API
  const beforeBlocked = graphCalls.length;
  const blockedId = await chat.addBotMessage(c.id, 'Still interested?');
  assert.ok(blockedId);
  assert.equal(graphCalls.length, beforeBlocked, 'opted-out recipient must never be sent an automated message');
  const blockedMsg = await db.prepare('SELECT channel_message_id FROM website_chat_messages WHERE id=?').bind(blockedId).first();
  assert.match(blockedMsg.channel_message_id, /^suppressed_opt_out:/);
  const blockedStatus = await db.prepare('SELECT status FROM channel_delivery_status WHERE channel_message_id=?').bind(blockedMsg.channel_message_id).first();
  assert.equal(blockedStatus.status, 'suppressed_opt_out');

  // START re-enables messaging cleanly
  const beforeStart = graphCalls.length;
  const startRes = await webhook.POST(
    signedWebhook(
      waEnvelope({
        contacts: [{ wa_id: waUser, profile: { name: 'Nok' } }],
        messages: [{ from: waUser, id: 'wamid.start.1', type: 'text', text: { body: 'START' } }],
      }),
    ),
  );
  assert.equal(startRes.status, 200);
  const startSends = graphCalls.slice(beforeStart).filter((g) => g.body?.type === 'text');
  assert.equal(startSends.length, 1);
  assert.match(startSends[0].body.text.body, /enabled again/i);

  const convAfterStart = await db
    .prepare('SELECT whatsapp_opted_out,bot_paused,bot_pause_reason FROM website_conversations WHERE id=?')
    .bind(c.id)
    .first();
  assert.equal(convAfterStart.whatsapp_opted_out, 0);
  assert.equal(convAfterStart.bot_paused, 0);
  assert.equal(convAfterStart.bot_pause_reason, null);
  const crmAfterStart = await db.prepare("SELECT marketing_opt_in FROM crm_contacts WHERE id='crm-opt-1'").first();
  assert.equal(crmAfterStart.marketing_opt_in, 1);

  // Subsequent bot message delivers normally again
  const beforeOk = graphCalls.length;
  await chat.addBotMessage(c.id, 'Welcome back!');
  assert.equal(graphCalls.slice(beforeOk).filter((g) => g.body?.type === 'text').length, 1);

  // Localized Thai & Chinese STOP confirmations
  const thUser = '66899990003';
  await seedConversation({ channel: 'whatsapp', userId: thUser, body: 'สวัสดี' });
  const beforeTh = graphCalls.length;
  await webhook.POST(signedWebhook(waEnvelope({ messages: [{ from: thUser, id: 'wamid.th.stop', type: 'text', text: { body: 'หยุด' } }] })));
  assert.match(graphCalls.slice(beforeTh).find((g) => g.body?.type === 'text').body.text.body, /หยุดส่งข้อความอัตโนมัติ/);

  const zhUser = '66899990004';
  await seedConversation({ channel: 'whatsapp', userId: zhUser, body: '你好' });
  const beforeZh = graphCalls.length;
  await webhook.POST(signedWebhook(waEnvelope({ messages: [{ from: zhUser, id: 'wamid.zh.stop', type: 'text', text: { body: '退订' } }] })));
  assert.match(graphCalls.slice(beforeZh).find((g) => g.body?.type === 'text').body.text.body, /已停止向您发送自动消息/);
});

// ---------------------------------------------------------------------------
// 5. SEC-05 & SEC-06: Default v23.0, Meta error codes, circuit breakers,
//    and per-user bot burst cap (3/60s and 15/hr)
// ---------------------------------------------------------------------------
test('SEC-05 & SEC-06: default v23.0, Meta error circuit breakers (sync + webhook), and bot burst caps (3/60s & 15/hr)', async () => {
  assert.equal(channels.DEFAULT_WHATSAPP_GRAPH_VERSION, 'v23.0');

  // 131049 -> 48h marketing cooldown (via async status webhook)
  const c49 = await seedConversation({ channel: 'whatsapp', userId: '66899991049', body: 'hi' });
  await webhook.POST(
    signedWebhook(
      waEnvelope({
        statuses: [{ id: 'wamid.st.131049', status: 'failed', recipient_id: c49.userId, errors: [{ code: 131049 }] }],
      }),
    ),
  );
  const g49 = await db.prepare('SELECT marketing_cooldown_until,last_error_code FROM whatsapp_recipient_guards WHERE channel_user_id=?').bind(c49.userId).first();
  assert.equal(g49.last_error_code, '131049');
  assert.ok(Date.parse(g49.marketing_cooldown_until) - Date.now() > 47 * 3600_000);

  // 130472 -> 30d marketing cooldown (via async status webhook)
  const c472 = await seedConversation({ channel: 'whatsapp', userId: '66899991472', body: 'hi' });
  await webhook.POST(
    signedWebhook(
      waEnvelope({
        statuses: [{ id: 'wamid.st.130472', status: 'failed', recipient_id: c472.userId, errors: [{ code: 130472 }] }],
      }),
    ),
  );
  const g472 = await db.prepare('SELECT marketing_cooldown_until,last_error_code FROM whatsapp_recipient_guards WHERE channel_user_id=?').bind(c472.userId).first();
  assert.equal(g472.last_error_code, '130472');
  assert.ok(Date.parse(g472.marketing_cooldown_until) - Date.now() > 29 * 86400_000);

  // 131026 -> undeliverable blocks bot sends until recipient writes back
  const c26 = await seedConversation({ channel: 'whatsapp', userId: '66899991026', body: 'hi' });
  nextGraphError = { code: 131026, message: 'Message undeliverable' };
  await chat.addBotMessage(c26.id, 'Attempt 1');
  const g26 = await db.prepare('SELECT undeliverable FROM whatsapp_recipient_guards WHERE channel_user_id=?').bind(c26.userId).first();
  assert.equal(g26.undeliverable, 1);

  const beforeSup26 = graphCalls.length;
  const sup26Id = await chat.addBotMessage(c26.id, 'Attempt 2 blocked');
  assert.equal(graphCalls.length, beforeSup26, 'undeliverable blocks bot send');
  const sup26Row = await db.prepare('SELECT channel_message_id FROM website_chat_messages WHERE id=?').bind(sup26Id).first();
  assert.match(sup26Row.channel_message_id, /^suppressed_circuit_breaker:/);

  // Customer sends inbound message -> undeliverable clears automatically
  await bot.setCeeEnabled(false);
  await webhook.POST(
    signedWebhook(waEnvelope({ messages: [{ from: c26.userId, id: 'wamid.in.clear26', type: 'text', text: { body: 'I am back' } }] })),
  );
  await bot.setCeeEnabled(true);
  const g26Cleared = await db.prepare('SELECT undeliverable FROM whatsapp_recipient_guards WHERE channel_user_id=?').bind(c26.userId).first();
  assert.equal(g26Cleared.undeliverable, 0);
  const beforeRecovered = graphCalls.length;
  await chat.addBotMessage(c26.id, 'Attempt 3 succeeds');
  assert.equal(graphCalls.slice(beforeRecovered).filter((g) => g.body?.type === 'text').length, 1);

  // 131056 -> 120s pair rate-limit cooldown
  const c56 = await seedConversation({ channel: 'whatsapp', userId: '66899991056', body: 'hi' });
  nextGraphError = { code: 131056, message: 'Pair rate limit hit' };
  await chat.addBotMessage(c56.id, 'Msg 1');
  const before56 = graphCalls.length;
  const sup56Id = await chat.addBotMessage(c56.id, 'Msg 2 during cooldown');
  assert.equal(graphCalls.length, before56, '131056 pair cooldown blocks send');
  const sup56Row = await db.prepare('SELECT channel_message_id FROM website_chat_messages WHERE id=?').bind(sup56Id).first();
  assert.match(sup56Row.channel_message_id, /^suppressed_circuit_breaker:/);

  // 130429 & 131047 -> recorded cleanly without tripping global circuit
  await webhook.POST(
    signedWebhook(
      waEnvelope({
        statuses: [
          { id: 'wamid.st.429', status: 'failed', recipient_id: '66899991429', errors: [{ code: 130429 }] },
          { id: 'wamid.st.147', status: 'failed', recipient_id: '66899991147', errors: [{ code: 131047 }] },
        ],
      }),
    ),
  );
  assert.equal(
    (await db.prepare('SELECT tripped_until FROM whatsapp_circuit_state WHERE key=?').bind(health.GLOBAL_CIRCUIT_KEY).first())?.tripped_until ?? null,
    null,
  );

  // 131048 -> 1st alerts Telegram + logs security; 2nd within 15m trips global circuit breaker!
  const c48 = await seedConversation({ channel: 'whatsapp', userId: '66899991048', body: 'hi' });
  const cOther = await seedConversation({ channel: 'whatsapp', userId: '66899999999', body: 'hi' });
  const tgBefore48 = tgCalls.length;
  nextGraphError = { code: 131048, message: 'Spam rate limit hit' };
  await chat.addBotMessage(c48.id, 'Trigger 1');
  assert.ok(tgCalls.length > tgBefore48, 'first 131048 sends Telegram owner alert');
  assert.equal(
    (await db.prepare('SELECT tripped_until FROM whatsapp_circuit_state WHERE key=?').bind(health.GLOBAL_CIRCUIT_KEY).first())?.tripped_until ?? null,
    null,
    '1st 131048 does not trip global circuit yet',
  );

  // 2nd 131048 via async status webhook trips global circuit breaker
  await webhook.POST(
    signedWebhook(
      waEnvelope({
        statuses: [{ id: 'wamid.st.48.2', status: 'failed', recipient_id: c48.userId, errors: [{ code: 131048 }] }],
      }),
    ),
  );
  const circuit = await db.prepare('SELECT tripped_until,error_count FROM whatsapp_circuit_state WHERE key=?').bind(health.GLOBAL_CIRCUIT_KEY).first();
  assert.ok(circuit.tripped_until && Date.parse(circuit.tripped_until) > Date.now(), 'global circuit breaker tripped');
  assert.equal(circuit.error_count, 2);

  // Another unrelated WhatsApp chat is now suppressed by global circuit breaker
  const beforeCb = graphCalls.length;
  const cbId = await chat.addBotMessage(cOther.id, 'Should be suppressed globally');
  assert.equal(graphCalls.length, beforeCb);
  const cbRow = await db.prepare('SELECT channel_message_id FROM website_chat_messages WHERE id=?').bind(cbId).first();
  assert.match(cbRow.channel_message_id, /^suppressed_circuit_breaker:/);

  // Reset global circuit so burst cap tests run cleanly
  await db.prepare('DELETE FROM whatsapp_circuit_state WHERE key=?').bind(health.GLOBAL_CIRCUIT_KEY).run();

  // Per-user burst cap: 3/60s -> 4th pauses bot + suppresses + alerts Telegram
  const cBurst = await seedConversation({ channel: 'whatsapp', userId: '66899992001', body: 'hi' });
  const beforeBurst = graphCalls.length;
  await chat.addBotMessage(cBurst.id, 'Burst 1');
  await chat.addBotMessage(cBurst.id, 'Burst 2');
  await chat.addBotMessage(cBurst.id, 'Burst 3');
  assert.equal(graphCalls.slice(beforeBurst).filter((g) => g.body?.type === 'text').length, 3);
  assert.equal(graphCalls.at(-1).url, 'https://graph.facebook.com/v23.0/123/messages');

  const tgBeforeBurst = tgCalls.length;
  const beforeBurst4 = graphCalls.length;
  const burst4Id = await chat.addBotMessage(cBurst.id, 'Burst 4 blocked');
  assert.equal(graphCalls.length, beforeBurst4, '4th bot message within 60s must be blocked');
  assert.ok(tgCalls.length > tgBeforeBurst, 'burst cap sends Telegram alert');
  const burstConv = await db.prepare('SELECT bot_paused,bot_pause_reason FROM website_conversations WHERE id=?').bind(cBurst.id).first();
  assert.equal(burstConv.bot_paused, 1);
  assert.equal(burstConv.bot_pause_reason, 'burst_cap');
  const burst4Row = await db.prepare('SELECT channel_message_id FROM website_chat_messages WHERE id=?').bind(burst4Id).first();
  assert.match(burst4Row.channel_message_id, /^suppressed_circuit_breaker:/);

  // Per-user hourly cap: 15/hr (created 5m ago, outside 60s window) -> 16th blocked
  const cHourly = await seedConversation({ channel: 'whatsapp', userId: '66899992002', body: 'hi' });
  for (let i = 0; i < 15; i++) {
    await db
      .prepare("INSERT INTO website_chat_messages(id,conversation_id,sender,is_bot,sender_name,body,created_at,channel_message_id,telegram_status) VALUES(?,?,'staff',1,'Waydidi Assistant','Older bot reply',?,?,'skipped')")
      .bind(`hr-${i}`, cHourly.id, iso(5 * 60_000), `wamid.hr.${i}`)
      .run();
  }
  const beforeHr = graphCalls.length;
  const hr16Id = await chat.addBotMessage(cHourly.id, '16th in hour blocked');
  assert.equal(graphCalls.length, beforeHr, '16th bot message within 1 hour must be blocked');
  const hrConv = await db.prepare('SELECT bot_paused,bot_pause_reason FROM website_conversations WHERE id=?').bind(cHourly.id).first();
  assert.equal(hrConv.bot_paused, 1);
  assert.equal(hrConv.bot_pause_reason, 'burst_cap');
  const hr16Row = await db.prepare('SELECT channel_message_id FROM website_chat_messages WHERE id=?').bind(hr16Id).first();
  assert.match(hr16Row.channel_message_id, /^suppressed_circuit_breaker:/);
});

// ---------------------------------------------------------------------------
// 6. SEC-07 & SEC-09: Webhook hardening (256 KB cap, object/phone_number_id),
//    fast async waitUntil ack, and integrations health env check
// ---------------------------------------------------------------------------
test('SEC-07 & SEC-09: webhook 256 KB cap, object/phone_number_id checks, waitUntil fast-ack & health route', async () => {
  // 1) Payload > 256 KB rejected with 413 before signature check
  const hugeBody = 'x'.repeat(rules.WHATSAPP_WEBHOOK_MAX_BYTES + 128);
  const hugeRes = await webhook.POST(
    new Request('https://example.invalid/api/integrations/whatsapp/webhook', {
      method: 'POST',
      body: hugeBody,
      headers: { 'x-hub-signature-256': 'sha256=invalid' },
    }),
  );
  assert.equal(hugeRes.status, 413);

  // 2) Wrong object type ignored cleanly + logged
  const badObj = {
    object: 'page',
    entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '123' }, messages: [{ from: '66899993001', id: 'wamid.badobj', type: 'text', text: { body: 'hi' } }] } }] }],
  };
  assert.equal((await webhook.POST(signedWebhook(badObj))).status, 200);
  assert.equal(
    (await db.prepare("SELECT COUNT(*) n FROM website_conversations WHERE channel_user_id='66899993001'").first()).n,
    0,
  );

  // 3) Mismatched metadata.phone_number_id ignored cleanly + logged
  const badPhone = {
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '999' }, messages: [{ from: '66899993002', id: 'wamid.badphone', type: 'text', text: { body: 'hi' } }] } }] }],
  };
  assert.equal((await webhook.POST(signedWebhook(badPhone))).status, 200);
  assert.equal(
    (await db.prepare("SELECT COUNT(*) n FROM website_conversations WHERE channel_user_id='66899993002'").first()).n,
    0,
  );

  // 4) Fast async ack via waitUntil: webhook returns 200 BEFORE slow showTyping resolves
  await bot.setCeeEnabled(false); // keep focus on showTyping + telegram deferral without invoking real Anthropic
  let releaseTyping;
  typingGate = new Promise((resolve) => {
    releaseTyping = resolve;
  });
  const bgPromises = [];
  const t0 = Date.now();
  const fastRes = await runWithExecutionContext({ waitUntil: (p) => bgPromises.push(p) }, () =>
    webhook.POST(
      signedWebhook(
        waEnvelope({
          contacts: [{ wa_id: '66899993003', profile: { name: 'FastAck' } }],
          messages: [{ from: '66899993003', id: 'wamid.fast.1', type: 'text', text: { body: 'Need a van tomorrow' } }],
        }),
      ),
    ),
  );
  const elapsedMs = Date.now() - t0;
  assert.equal(fastRes.status, 200);
  assert.ok(elapsedMs < 500, `webhook should return immediately without waiting on showTyping (took ${elapsedMs}ms)`);
  assert.equal(bgPromises.length, 1, 'background side effects scheduled via waitUntil');
  // Visitor message is already persisted in D1 before background promise finishes
  const savedFast = await db
    .prepare("SELECT id FROM website_conversations WHERE channel='whatsapp' AND channel_user_id='66899993003'")
    .first();
  assert.ok(savedFast);

  releaseTyping();
  typingGate = null;
  await Promise.all(bgPromises);
  await bot.setCeeEnabled(true);

  // 5) SEC-09: /api/v1/admin/integrations/health checks WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID + WHATSAPP_APP_SECRET
  const savedEnv = { ...globalThis.__antiBanTest.env };
  try {
    // Old broken var name WHATSAPP_ACCESS_TOKEN alone must NOT report configured
    globalThis.__antiBanTest.env = { DB: db, WHATSAPP_ACCESS_TOKEN: 'old', WHATSAPP_APP_SECRET: 'sec' };
    let h = await (await healthApi.GET(new Request('https://example.invalid/api/v1/admin/integrations/health'))).json();
    assert.equal(h.data.integrations.whatsapp.configured, false);

    // Missing WHATSAPP_PHONE_NUMBER_ID -> false
    globalThis.__antiBanTest.env = { DB: db, WHATSAPP_TOKEN: 'tok', WHATSAPP_APP_SECRET: 'sec' };
    h = await (await healthApi.GET(new Request('https://example.invalid/api/v1/admin/integrations/health'))).json();
    assert.equal(h.data.integrations.whatsapp.configured, false);

    // All three present -> true
    globalThis.__antiBanTest.env = { DB: db, WHATSAPP_TOKEN: 'tok', WHATSAPP_PHONE_NUMBER_ID: '123', WHATSAPP_APP_SECRET: 'sec' };
    h = await (await healthApi.GET(new Request('https://example.invalid/api/v1/admin/integrations/health'))).json();
    assert.equal(h.data.integrations.whatsapp.configured, true);
  } finally {
    globalThis.__antiBanTest.env = savedEnv;
  }
});

// ---------------------------------------------------------------------------
// 7. Admin Chat API additive contract (window, opt-out, pause_reason, delivery badges)
// ---------------------------------------------------------------------------
test('Admin Chat API exposes 24h window, opt-out, bot_pause_reason, per-message delivery metadata, and manual pause/resume reason', async () => {
  const openWa = await seedConversation({ channel: 'whatsapp', userId: '66899994001', visitorAgoMs: 60_000, body: 'Open window' });
  const closedWa = await seedConversation({ channel: 'whatsapp', userId: '66899994002', visitorAgoMs: 25 * 3600_000, body: 'Closed window' });
  const web = await seedConversation({ channel: 'web', visitorAgoMs: 60_000, body: 'Web chat' });

  // Seed messages with delivered, failed (131026), and suppressed_opt_out statuses
  await db
    .prepare("INSERT INTO website_chat_messages(id,conversation_id,sender,is_bot,sender_name,body,created_at,channel_message_id,telegram_status) VALUES('m-del',?,'staff',1,'Waydidi Assistant','Delivered reply',?,'wamid.del.1','skipped')")
    .bind(openWa.id, iso(30_000))
    .run();
  await db
    .prepare("INSERT INTO channel_delivery_status(channel_message_id,channel,status,error_code,created_at,updated_at) VALUES('wamid.del.1','whatsapp','delivered',NULL,?,?)")
    .bind(iso(30_000), iso(20_000))
    .run();

  await db
    .prepare("INSERT INTO website_chat_messages(id,conversation_id,sender,is_bot,sender_name,body,created_at,channel_message_id,telegram_status) VALUES('m-fail',?,'staff',1,'Waydidi Assistant','Failed reply',?,'failed:m-fail','skipped')")
    .bind(openWa.id, iso(15_000))
    .run();
  await db
    .prepare("INSERT INTO channel_delivery_status(channel_message_id,channel,status,error_code,created_at,updated_at) VALUES('failed:m-fail','whatsapp','failed','131026',?,?)")
    .bind(iso(15_000), iso(10_000))
    .run();

  const data = await (await adminChat.GET(new Request(`https://example.invalid/api/admin/chat?id=${openWa.id}`))).json();

  const listOpen = data.conversations.find((c) => c.id === openWa.id);
  const listClosed = data.conversations.find((c) => c.id === closedWa.id);
  const listWeb = data.conversations.find((c) => c.id === web.id);

  assert.equal(listOpen.channel, 'whatsapp');
  assert.equal(listOpen.whatsapp_window_open, true);
  assert.ok(listOpen.whatsapp_window_expires_at && Date.parse(listOpen.whatsapp_window_expires_at) > Date.now());
  assert.equal(listOpen.whatsapp_opted_out, false);
  assert.equal(listOpen.whatsapp_opted_out_at, null);
  assert.equal(listOpen.bot_pause_reason, null);

  assert.equal(listClosed.channel, 'whatsapp');
  assert.equal(listClosed.whatsapp_window_open, false);
  assert.ok(listClosed.whatsapp_window_expires_at && Date.parse(listClosed.whatsapp_window_expires_at) < Date.now());

  assert.equal(listWeb.channel, 'web');
  assert.equal(listWeb.whatsapp_window_open, null);
  assert.equal(listWeb.whatsapp_window_expires_at, null);

  // Selected conversation mirrors the same fields
  assert.equal(data.conversation.channel, 'whatsapp');
  assert.equal(data.conversation.whatsapp_window_open, true);
  assert.ok(data.conversation.whatsapp_window_expires_at);
  assert.equal(data.conversation.whatsapp_opted_out, false);
  assert.equal(data.conversation.bot_pause_reason, null);

  // Per-message delivery fields attached cleanly
  const mDel = data.messages.find((m) => m.id === 'm-del');
  assert.equal(mDel.channel_message_id, 'wamid.del.1');
  assert.equal(mDel.delivery_status, 'delivered');
  assert.equal(mDel.delivery_error_code, null);
  assert.ok(mDel.delivery_updated_at);

  const mFail = data.messages.find((m) => m.id === 'm-fail');
  assert.equal(mFail.channel_message_id, 'failed:m-fail');
  assert.equal(mFail.delivery_status, 'failed');
  assert.equal(mFail.delivery_error_code, '131026');
  assert.ok(mFail.delivery_updated_at);

  // cee_pause sets bot_pause_reason='manual'; cee_resume clears it to null
  const postAdmin = (body) =>
    adminChat.POST(
      new Request('https://example.invalid/api/admin/chat', {
        method: 'POST',
        headers: { origin: 'https://example.invalid', 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );
  assert.equal((await postAdmin({ action: 'cee_pause', id: openWa.id })).status, 200);
  let paused = await (await adminChat.GET(new Request(`https://example.invalid/api/admin/chat?id=${openWa.id}`))).json();
  assert.equal(paused.conversation.bot_paused, true);
  assert.equal(paused.conversation.bot_pause_reason, 'manual');

  assert.equal((await postAdmin({ action: 'cee_resume', id: openWa.id })).status, 200);
  paused = await (await adminChat.GET(new Request(`https://example.invalid/api/admin/chat?id=${openWa.id}`))).json();
  assert.equal(paused.conversation.bot_paused, false);
  assert.equal(paused.conversation.bot_pause_reason, null);
});
