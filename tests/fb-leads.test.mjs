import assert from 'node:assert/strict';
import test, { after, beforeEach } from 'node:test';
import { createServer } from 'vite';
import { Miniflare } from 'miniflare';
import { fileURLToPath } from 'node:url';
// Facebook group leads end to end on an in-memory D1: the ingest endpoint (off switch, token), queueing without
// duplicates, drafting within the daily limit, the two Comment-group messages, retries, and Posted / Skip races.
const root = fileURLToPath(new URL('..', import.meta.url));
const mf = new Miniflare({ modules: true, script: 'export default {fetch(){return new Response("test")}}', compatibilityDate: '2026-05-22', d1Databases: ['DB'] });
const db = await mf.getD1Database('DB');
const TOKEN = 't'.repeat(40);
const env = { DB: db, TELEGRAM_BOT_TOKEN: 'bot', TELEGRAM_CHAT_ID: '-100', TELEGRAM_COMMENT_CHAT_ID: '-200', FB_LEADS_ENABLED: 'true', FB_LEADS_INGEST_TOKEN: TOKEN };
globalThis.__flTest = { env };
const vite = await createServer({ root, configFile: false, appType: 'custom', resolve: { alias: { '@': root } }, plugins: [{ name: 'fl-env', enforce: 'pre', resolveId(id) { if (id === 'cloudflare:workers') return '\0fl-env'; if (id === '@/lib/cee/quotes' || id.endsWith('/lib/cee/quotes')) return '\0fl-quotes'; }, load(id) { if (id === '\0fl-env') return 'export const env=globalThis.__flTest.env'; if (id === '\0fl-quotes') return 'export async function quoteTransfer(){return {ok:false,reason:"x",handover:false}}'; } }], server: { middlewareMode: true } });
after(async () => { await vite.close(); await mf.dispose(); delete globalThis.__flTest; });
const fl = await vite.ssrLoadModule('/lib/telegram/fb-leads.ts');
const route = await vite.ssrLoadModule('/app/api/integrations/fb-leads/route.ts');
const replyRoute = await vite.ssrLoadModule('/app/api/integrations/fb-leads/reply/route.ts');

// Telegram calls (answerCallbackQuery, editMessageText) are recorded, never sent.
const tgCalls = [];
globalThis.fetch = async (url, init) => { tgCalls.push({ method: String(url).split('/').pop(), body: JSON.parse(init.body) }); return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { headers: { 'content-type': 'application/json' } }); };

const now = new Date('2026-11-06T05:00:00Z');
const post = (n, over = {}) => ({ url: `https://www.facebook.com/groups/thaitravel/posts/${1000000 + n}/`, text: `Need a driver from BKK airport to Pattaya #${n}`, groupName: 'Thai Travel', ...over });
const ingest = (body, token = TOKEN) => route.POST(new Request('https://waydidi.com/api/integrations/fb-leads', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }));
const draftOf = (over = {}) => async (text) => ({ id: 'd' + text.length, text, parts: ['Take the train &amp; then a taxi <3', '<b>Check before posting</b>'], keyboard: [[{ text: '🔄 Search again', callback_data: 'ph_again:d1' }]], replyType: 'sales', factCount: 2, stale: false, ...over });
function sender() { const sent = []; let id = 100; return { sent, send: async (chat, text, keyboard) => { sent.push({ chat, text, keyboard }); return { message_id: ++id, chat: { id: Number(chat) } }; } }; }
const lead = (n) => db.prepare("SELECT * FROM fb_leads WHERE post_key=?").bind(String(1000000 + n)).first();

beforeEach(async () => { await fl.ensureLeadTables(); await db.prepare('DELETE FROM fb_leads').run(); await db.prepare('DELETE FROM fb_lead_followups').run(); tgCalls.length = 0; env.FB_LEADS_ENABLED = 'true'; delete env.FB_LEADS_DAILY_LIMIT; delete env.FB_LEADS_REPLY_QUEUE_ENABLED; delete env.FB_LEADS_REPLY_DAILY_CAP; delete env.FB_LEADS_REPLY_GAP_MIN; delete env.FB_LEADS_REPLY_CROSS_GAP_SEC; delete env.FB_LEADS_AUTO_POST_ENABLED; delete env.FB_LEADS_SILENT_NORMAL; delete env.FB_LEADS_FOLLOWUP_ENABLED; });

test('ingest: not found while off, 401 without the right token, 400 for a bad body', async () => {
  env.FB_LEADS_ENABLED = '';
  assert.equal((await ingest({ posts: [post(1)] })).status, 404);
  env.FB_LEADS_ENABLED = 'true';
  assert.equal((await ingest({ posts: [post(1)] }, 'wrong')).status, 401);
  assert.equal((await ingest({ posts: [post(1)] }, TOKEN + 'x')).status, 401);
  assert.equal((await route.POST(new Request('https://waydidi.com/api/integrations/fb-leads', { method: 'POST', body: '{}' }))).status, 401, 'no token');
  assert.equal((await ingest({ nope: 1 })).status, 400);
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM fb_leads').first()).n, 0, 'nothing queued by a refused request');
});

test('ingest: posts are queued once; sending the same post again (or twice at once) is ignored', async () => {
  const res = await ingest({ posts: [post(1), post(2), { url: 'https://example.com/', text: 'hi there' }] });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { accepted: 2, duplicates: 0, skipped: 0, rejected: [{ index: 2, reason: 'Not a Facebook group post link.' }] });
  const [a, b] = await Promise.all([ingest({ posts: [post(1), post(3)] }), ingest({ posts: [post(3)] })]);
  const total = [(await a.json()), (await b.json())].reduce((s, x) => s + x.accepted, 0);
  assert.equal(total, 1, 'post 3 queued exactly once');
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM fb_leads').first()).n, 3);
  const row = await lead(1);
  assert.equal(row.status, 'queued'); assert.equal(row.group_name, 'Thai Travel'); assert.match(row.id, /^[a-f0-9]{16}$/);
});

test('drafting a lead passes only its own group\'s recent comments, newest first, so the closing line rotates per group', async () => {
  await fl.queueLeads([
    { groupKey: 'phuket', postKey: '1000001', url: post(1).url, text: post(1).text, groupName: 'Phuket' },
    { groupKey: 'pattaya', postKey: '1000002', url: post(2).url, text: post(2).text, groupName: 'Pattaya' },
    { groupKey: 'phuket', postKey: '1000003', url: post(3).url, text: post(3).text, groupName: 'Phuket' },
  ], now);
  await db.prepare("UPDATE fb_leads SET status='posted',comment='older phuket',created_at='2026-11-01T00:00:00Z' WHERE post_key='1000001'").run();
  await db.prepare("UPDATE fb_leads SET status='posted',comment='pattaya line',created_at='2026-11-02T00:00:00Z' WHERE post_key='1000002'").run();
  await db.prepare("INSERT INTO fb_leads(id,group_key,group_name,post_key,post_url,post_text,status,comment,created_at,updated_at) SELECT 'f00000000000000a','phuket','Phuket','1000009',post_url,post_text,'sent','newer phuket','2026-11-03T00:00:00Z','2026-11-03T00:00:00Z' FROM fb_leads WHERE post_key='1000001'").run();
  const seen = [];
  await fl.processLeads({ draft: async (text, options) => { seen.push(options.recentComments); return draftOf()(text); }, send: sender().send, now: () => now });
  assert.deepEqual(seen, [['newer phuket', 'older phuket']]);
});

test('a lead is drafted and sent as two messages: the comment alone, then group, link, checks and Posted / Skip', async () => {
  await fl.queueLeads([{ groupKey: 'thaitravel', postKey: '1000001', url: post(1).url, text: post(1).text, groupName: 'Thai <Travel>' }], now);
  const s = sender();
  assert.deepEqual(await fl.processLeads({ draft: draftOf(), send: s.send, now: () => now }), { drafted: 1, sent: 1 });
  assert.equal(s.sent.length, 2);
  assert.equal(s.sent[0].chat, '-200');
  assert.equal(s.sent[0].text, 'Take the train &amp; then a taxi &lt;3', 'the comment alone, escaped once');
  assert.equal(s.sent[0].keyboard, undefined);
  assert.match(s.sent[1].text, /📌 <b>Thai &lt;Travel&gt;<\/b>\nhttps:\/\/www\.facebook\.com\/groups\/thaitravel\/posts\/1000001\//);
  assert.doesNotMatch(s.sent[1].text, /Needs your check/);
  const row = await lead(1);
  // Posted/Skip plus one-tap Try another angle (no Open post, Search again or Wrong or outdated).
  assert.deepEqual(s.sent[1].keyboard, [
    [{ text: 'Posted', callback_data: `fl_posted:${row.id}` }, { text: 'Skip', callback_data: `fl_skip:${row.id}` }],
    [{ text: '🎲 Try another angle', callback_data: `fl_angle:${row.id}` }],
  ]);
  assert.equal(row.status, 'sent'); assert.equal(row.comment_message_id, 101); assert.equal(row.link_message_id, 102);
  assert.deepEqual(await fl.processLeads({ draft: draftOf(), send: s.send, now: () => now }), { drafted: 0, sent: 0 }, 'nothing sent twice');
});

test('posts that ask for nothing, adverts and long-stay searches are kept out of the AI queue and cost nothing',async()=>{
  const res=await ingest({posts:[post(1),post(2,{text:'Beautiful sunset at Kata beach today, so happy'}),post(3,{text:'ที่ไหนดีคะ ไปเกาะช้างช่วงปีใหม่'}),post(4,{text:'Book now! Special price private van to Pattaya, contact us'}),post(5,{text:'Looking for a condo to rent for 3 months in Phuket'})]});
  assert.deepEqual(await res.json(),{accepted:5,duplicates:0,skipped:3,rejected:[]});
  const st=[];for(const n of [1,2,3,4,5])st.push((await lead(n)).status);
  assert.deepEqual(st,['queued','not_lead','queued','not_lead','not_lead']);
  let calls=0;await fl.processLeads({draft:async(t)=>{calls++;return draftOf()(t);},send:sender().send,now:()=>now,batch:5});
  assert.equal(calls,2,'the photo caption, the advert and the long-stay search are never drafted');
});

test('a booking request drafted without a web search is ready to post (no "Needs your check")', async () => {
  await fl.queueLeads([{ groupKey: 'g', postKey: '1000001', url: post(1).url, text: post(1).text, groupName: 'G' }], now);
  const s = sender();
  await fl.processLeads({ draft: draftOf({ factCount: 0, searched: false }), send: s.send, now: () => now });
  assert.doesNotMatch(s.sent[1].text, /Needs your check/);
  assert.equal((await lead(1)).reliable, 1);
});

test('not ready: no checked facts → sent with "Needs your check"; social post → no message', async () => {
  await fl.queueLeads([1, 2].map((n) => ({ groupKey: 'thaitravel', postKey: String(1000000 + n), url: post(n).url, text: post(n).text, groupName: 'G' })), now);
  const s = sender();
  let i = 0;
  const draft = async (text) => draftOf(i++ === 0 ? { factCount: 0 } : { replyType: 'social' })(text);
  await fl.processLeads({ draft, send: s.send, now: () => now });
  assert.equal(s.sent.length, 2, 'only the first post is sent');
  assert.match(s.sent[1].text, /⚠️ Not ready to post: no fact passed the source checks$/);
  assert.doesNotMatch(s.sent[1].text, /Check the facts yourself/, 'only the short reason, not the whole note');
  assert.equal((await lead(1)).reliable, 0);
  assert.equal((await lead(2)).status, 'not_lead');
});

test('daily limit (Thailand day) and off switch stop drafting', async () => {
  env.FB_LEADS_DAILY_LIMIT = '2';
  await fl.queueLeads([1, 2, 3].map((n) => ({ groupKey: 'g', postKey: String(1000000 + n), url: post(n).url, text: post(n).text, groupName: 'G' })), now);
  const s = sender();
  let calls = 0; const draft = async (t) => { calls++; return draftOf()(t); };
  await fl.processLeads({ draft, send: s.send, now: () => now, batch: 5 });
  assert.equal(calls, 2);
  await fl.processLeads({ draft, send: s.send, now: () => now, batch: 5 });
  assert.equal(calls, 2, 'still the same Thailand day');
  await fl.processLeads({ draft, send: s.send, now: () => new Date('2026-11-06T17:01:00Z'), batch: 5 });
  assert.equal(calls, 3, 'a new day after midnight Bangkok time');
  env.FB_LEADS_ENABLED = 'false';
  await fl.queueLeads([{ groupKey: 'g', postKey: '2000000', url: post(9).url, text: 'x y z', groupName: 'G' }], now);
  assert.deepEqual(await fl.processLeads({ draft, send: s.send, now: () => now }), { drafted: 0, sent: 0 });
});

test('two runs at once draft each post once and cannot pass the limit', async () => {
  env.FB_LEADS_DAILY_LIMIT = '3';
  await fl.queueLeads([1, 2, 3, 4, 5].map((n) => ({ groupKey: 'g', postKey: String(1000000 + n), url: post(n).url, text: post(n).text, groupName: 'G' })), now);
  const s = sender(); const seen = [];
  const draft = async (t) => { seen.push(t); await new Promise((r) => setTimeout(r, 5)); return draftOf()(t); };
  await Promise.all([fl.processLeads({ draft, send: s.send, now: () => now, batch: 5 }), fl.processLeads({ draft, send: s.send, now: () => now, batch: 5 })]);
  assert.equal(seen.length, 3); assert.equal(new Set(seen).size, 3);
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM fb_leads WHERE status='sent'").first()).n, 3);
});

test('retries: a failed draft is retried then marked failed; a failed send is resumed without repeating the comment', async () => {
  await fl.queueLeads([{ groupKey: 'g', postKey: '1000001', url: post(1).url, text: post(1).text, groupName: 'G' }], now);
  const s = sender();
  const broken = async () => { throw new Error('model down'); };
  for (let k = 0; k < 3; k++) await fl.processLeads({ draft: broken, send: s.send, now: () => now });
  assert.deepEqual([(await lead(1)).status, (await lead(1)).attempts], ['failed', 3]);
  const notes = s.sent.filter((m) => m.text.startsWith('⚠️ Couldn'));
  assert.equal(notes.length, 1, 'the team is told once, after the last try');
  assert.ok(notes[0].text.includes('<b>G</b>')); assert.doesNotMatch(notes[0].text, /Need a driver/, 'never the post text');
  // Sending the failed post in again queues it again (and only a failed one).
  assert.deepEqual(await fl.queueLeads([{ groupKey: 'g', postKey: '1000001', url: post(1).url, text: post(1).text, groupName: 'G' }], now), { accepted: 1, duplicates: 0, skipped: 0 });
  assert.equal((await lead(1)).status, 'queued');
  assert.deepEqual(await fl.queueLeads([{ groupKey: 'g', postKey: '1000001', url: post(1).url, text: post(1).text, groupName: 'G' }], now), { accepted: 0, duplicates: 1, skipped: 0 }, 'a queued post is not queued twice');
  await db.prepare("UPDATE fb_leads SET status='failed',attempts=3 WHERE post_key='1000001'").run();

  await fl.queueLeads([{ groupKey: 'g', postKey: '1000002', url: post(2).url, text: post(2).text, groupName: 'G' }], now);
  let n = 0; const flaky = async (chat, text, kb) => { if (++n === 2) throw new Error('telegram down'); return s.send(chat, text, kb); };
  await fl.processLeads({ draft: draftOf(), send: flaky, now: () => now });
  assert.equal((await lead(2)).status, 'drafted');
  await fl.processLeads({ draft: async () => { throw new Error('must not redraft'); }, send: flaky, now: () => now });
  assert.equal((await lead(2)).status, 'sent');
  assert.equal(s.sent.filter((m) => m.text.startsWith('Take the train')).length, 1, 'the comment was sent once');

  // A draft stopped half-way (Worker stopped) goes back to the queue after 10 minutes.
  await db.prepare("UPDATE fb_leads SET status='drafting',attempts=1,updated_at=? WHERE post_key='1000001'").bind(new Date(now.getTime() - 11 * 60000).toISOString()).run();
  await fl.processLeads({ draft: draftOf(), send: s.send, now: () => now });
  assert.equal((await lead(1)).status, 'sent');
});

test('Posted / Skip: the first tap wins, a second tap is told who marked it, the message shows it', async () => {
  await fl.queueLeads([{ groupKey: 'g', postKey: '1000001', url: post(1).url, text: post(1).text, groupName: 'G' }], now);
  await fl.processLeads({ draft: draftOf(), send: sender().send, now: () => now });
  const id = (await lead(1)).id;
  await Promise.all([
    fl.handleLeadCallback('posted', id, { name: 'Anna', telegramUserId: '7' }, 'q1', '-200', 102, now),
    fl.handleLeadCallback('skipped', id, { name: 'Ben', telegramUserId: '8' }, 'q2', '-200', 102, now),
  ]);
  const row = await lead(1);
  assert.ok(['posted', 'skipped'].includes(row.status));
  const answers = tgCalls.filter((c) => c.method === 'answerCallbackQuery').map((c) => c.body.text);
  assert.equal(answers.filter((t) => /^Already marked/.test(t)).length, 1, 'exactly one tap loses');
  const edit = tgCalls.find((c) => c.method === 'editMessageText');
  assert.match(edit.body.text, new RegExp(`${row.status === 'posted' ? '✅ Posted' : '⏭ Skipped'}</b> by ${row.marked_by} · 06/11/2026 12:00`));
  assert.ok(!JSON.stringify(edit.body.reply_markup).includes('fl_posted'), 'the Posted / Skip buttons are removed');
  tgCalls.length = 0;
  await fl.handleLeadCallback('posted', 'ffffffffffffffff', { name: 'Anna', telegramUserId: '7' }, 'q3', '-200', 1, now);
  assert.match(tgCalls[0].body.text, /not found/);
});

test('privacy: post text and comments are cleared after 90 days, the counts stay', async () => {
  await fl.queueLeads([{ groupKey: 'g', postKey: '1000001', url: post(1).url, text: post(1).text, groupName: 'G' }], new Date('2026-07-01T00:00:00Z'));
  await fl.purgeOldLeads(now);
  const row = await lead(1);
  assert.equal(row.post_text, ''); assert.equal(row.comment, null); assert.equal(row.status, 'failed', 'a post still waiting is closed');
  await fl.queueLeads([{ groupKey: 'g', postKey: '1000002', url: post(2).url, text: post(2).text, groupName: 'G' }], now);
  await fl.purgeOldLeads(now);
  assert.equal((await lead(2)).post_text, post(2).text, 'recent posts are kept');
});

test('the link message shows only the group, the post link and "Check before posting · type" (owner choice)', async () => {
  await fl.queueLeads([{ groupKey: 'kohchangcommunity', postKey: '1754083255681086', url: 'https://www.facebook.com/groups/kohchangcommunity/posts/1754083255681086/', text: 'Which beach is best for kids on Koh Chang?', groupName: 'Koh Chang Community' }], now);
  const s = sender();
  const full = '<b>Check before posting</b> · Information only\n\n🔎 Fresh search · Source from 06/11/2026\n✅ Up to date: searched just now.\n\n<b>Sources</b>\n🏛 official tat.or.th · 01/11/2026\nhttps://www.tat.or.th/x\n\n<i>Draft only: nothing was posted. Post it yourself.</i>';
  await fl.processLeads({ draft: draftOf({ replyType: 'info', parts: ['Kai Bae is calm for kids.', full] }), send: s.send, now: () => now });
  assert.equal(s.sent[1].text, '📌 <b>Koh Chang Community</b>\nhttps://www.facebook.com/groups/kohchangcommunity/posts/1754083255681086/\n\n<b>Check before posting</b> · Information only');
  assert.ok(s.sent[1].keyboard.flat().some((b) => b.callback_data?.startsWith('fl_posted:')), 'the buttons stay');
});

test('a post the AI sorter flags as an advert is closed with no message', async () => {
  await fl.queueLeads([{ groupKey: 'g', postKey: '1000001', url: post(1).url, text: post(1).text, groupName: 'G' }], now);
  const s = sender();
  await fl.processLeads({ draft: draftOf({ replyType: 'info', advert: true, parts: [] }), send: s.send, now: () => now });
  assert.equal(s.sent.length, 0);
  assert.deepEqual([(await lead(1)).status, (await lead(1)).reply_type], ['not_lead', 'advert']);
});

test('skip reasons are stored: the word rules, what the extension saw on the page, and the AI sorter', async () => {
  const res = await ingest({ posts: [
    post(1, { text: 'GIVEAWAY! Win a free island tour, tag a friend' }),
    post(2, { text: 'Comment YES if you love Thailand' }),
    post(3, { text: 'Earn $300 per day, work from home, bit.ly/xyz' }),
    post(4, { text: 'UPDATE: booked, thanks everyone for the driver tips' }),
    post(5, { text: 'Group rules: no selling, be kind' }),
    post(6, { text: 'Looking for a flatmate in Chiang Mai, 2 bedroom' }),
    post(7, { text: 'Need a driver from Trat airport tomorrow', skip: 'commenting_disabled' }),
    post(8, { text: 'Which ferry is best to Koh Chang?', skip: 'already_engaged' }),
    post(9, { text: 'Which beach is best for kids on Koh Chang?', skip: 'something_else' }),
  ] });
  assert.deepEqual(await res.json(), { accepted: 9, duplicates: 0, skipped: 8, rejected: [] });
  const reasons = [];
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9]) { const row = await lead(n); reasons.push(row.status === 'queued' ? 'queued' : row.skip_reason); }
  assert.deepEqual(reasons, ['giveaway', 'bait', 'spam', 'solved', 'admin_post', 'not_served', 'commenting_disabled', 'already_engaged', 'queued'], 'an unknown skip value from a collector is ignored');
  // The AI sorter's verdict is stored too, and gets no message.
  const s = sender();
  await fl.processLeads({ draft: draftOf({ replyType: 'info', postType: 'news', skipReason: 'news', parts: [] }), send: s.send, now: () => now });
  assert.equal(s.sent.length, 0);
  assert.deepEqual([(await lead(9)).status, (await lead(9)).skip_reason], ['not_lead', 'news']);
});

test('the same question copied into another group within 7 days is collected once (cross_posted)', async () => {
  const text = 'Looking for a private driver from Bangkok airport to Hua Hin on 12 Dec for 4 people';
  await fl.queueLeads([{ groupKey: 'g1', postKey: '1000001', url: post(1).url, text, groupName: 'G1' }], now);
  const second = await fl.queueLeads([{ groupKey: 'g2', postKey: '1000002', url: post(2).url, text: '  looking for a PRIVATE driver from Bangkok airport to Hua Hin on 12 Dec for 4 people!! ', groupName: 'G2' }], now);
  assert.equal(second.skipped, 1);
  assert.equal((await lead(2)).skip_reason, 'cross_posted');
  assert.equal((await lead(1)).status, 'queued');
  // After 7 days the same text is a new request again.
  await fl.queueLeads([{ groupKey: 'g3', postKey: '1000003', url: post(3).url, text, groupName: 'G3' }], new Date(now.getTime() + 8 * 86_400_000));
  assert.equal((await lead(3)).status, 'queued');
});

test('strong leads are drafted first; "no agents" posts are drafted with no sales pitch', async () => {
  await fl.queueLeads([
    { groupKey: 'g', postKey: '1000001', url: post(1).url, text: 'Any tips for Koh Chang?', groupName: 'G' },
    { groupKey: 'g', postKey: '1000002', url: post(2).url, text: 'Need a van from Bangkok to Pattaya on 3 Jan for 6 people, no agents please', groupName: 'G' },
  ], now);
  assert.ok((await lead(2)).priority > (await lead(1)).priority);
  const seen = [];
  await fl.processLeads({ draft: async (text, options) => { seen.push({ text, noSalesPitch: options.noSalesPitch, leadsOnly: options.leadsOnly }); return draftOf()(text); }, send: sender().send, now: () => now, batch: 1 });
  assert.deepEqual(seen, [{ text: 'Need a van from Bangkok to Pattaya on 3 Jan for 6 people, no agents please', noSalesPitch: true, leadsOnly: true }], 'the later but stronger lead first');
});

test('each lead is drafted with the name of the group it came from', async () => {
  await fl.queueLeads([{ groupKey: 'kohchangcommunity', postKey: '1000001', url: post(1).url, text: 'Is anywhere doing anything for remembrance day?', groupName: 'Koh Chang Community' }], now);
  const seen = [];
  await fl.processLeads({ draft: async (text, options) => { seen.push(options.groupName); return draftOf()(text); }, send: sender().send, now: () => now });
  assert.deepEqual(seen, ['Koh Chang Community']);
});

const routedOf = (over = {}) => ({ language: 'en', kind: 'travel', replyType: 'info', topic: 't', question: 'q', timeSensitive: false, route: null, advert: false, postType: 'request', inThailand: 'yes', area: 'Koh Chang', ...over });

test('posts are sorted by the AI as they arrive: the collector is told only real leads count; the answer is reused', async () => {
  const calls = [];
  const sort = async (text, groupName) => { calls.push([text.slice(0, 12), groupName]); return /massage|hello/i.test(text) ? { routed: routedOf({ replyType: 'social', postType: 'chat' }), skipReason: 'chat' } : { routed: routedOf(), skipReason: '' }; };
  const first = await fl.queueLeads([
    { groupKey: 'g', postKey: '1000001', url: post(1).url, text: 'Which beach on Koh Chang is best for kids?', groupName: 'Koh Chang Community' },
    { groupKey: 'g', postKey: '1000002', url: post(2).url, text: 'Thai massage tips? Anyone know a good place near the pier?', groupName: 'Koh Chang Community' },
    { groupKey: 'g', postKey: '1000003', url: post(3).url, text: 'Beautiful sunset tonight', groupName: 'Koh Chang Community' },
  ], now, { sort });
  assert.deepEqual(first, { accepted: 3, duplicates: 0, skipped: 2 }, 'the word rules skip 1, the AI skips 1: one real lead');
  assert.deepEqual(calls, [['Which beach ', 'Koh Chang Community'], ['Thai massage', 'Koh Chang Community']], 'only posts that pass the word rules are sorted');
  assert.deepEqual([(await lead(1)).status, (await lead(2)).status, (await lead(2)).skip_reason, (await lead(3)).skip_reason], ['queued', 'not_lead', 'chat', 'no_request']);
  assert.equal(JSON.parse((await lead(1)).routed_json).area, 'Koh Chang');
  // Sent again: a duplicate, not sorted again.
  const again = await fl.queueLeads([{ groupKey: 'g', postKey: '1000001', url: post(1).url, text: 'Which beach on Koh Chang is best for kids?', groupName: 'Koh Chang Community' }], now, { sort });
  assert.deepEqual([again.duplicates, calls.length], [1, 2]);
  // Drafting reuses the stored answer.
  const seen = [];
  await fl.processLeads({ draft: async (text, options) => { seen.push(options.routed?.area); return draftOf()(text); }, send: sender().send, now: () => now });
  assert.deepEqual(seen, ['Koh Chang']);
});

test('when the AI sorter fails (or is off), the post stays queued and is sorted at drafting instead', async () => {
  const out = await fl.queueLeads([{ groupKey: 'g', postKey: '1000001', url: post(1).url, text: 'Which ferry is best to Koh Chang?', groupName: 'G' }], now, { sort: async () => { throw new Error('model down'); } });
  assert.deepEqual(out, { accepted: 1, duplicates: 0, skipped: 0 });
  assert.deepEqual([(await lead(1)).status, (await lead(1)).routed_json], ['queued', null]);
  const seen = [];
  await fl.processLeads({ draft: async (text, options) => { seen.push(options.routed === undefined); return draftOf()(text); }, send: sender().send, now: () => now });
  assert.deepEqual(seen, [true], 'no stored answer: drafting sorts it');
});

test('a lead eligible to save knowledge (asked 3x) shows Save as knowledge next to Posted and Skip, with no emoji', async () => {
  await fl.queueLeads([{ groupKey: 'g', postKey: '1000001', url: post(1).url, text: post(1).text, groupName: 'G' }], now);
  const s = sender();
  await fl.processLeads({ draft: draftOf({ keyboard: [[{ text: '💾 Save as knowledge (asked 3×)', callback_data: 'ph_save:d1' }]] }), send: s.send, now: () => now });
  const lead1Id = (await lead(1)).id;
  assert.deepEqual(s.sent[1].keyboard, [
    [{ text: 'Posted', callback_data: `fl_posted:${lead1Id}` }, { text: 'Skip', callback_data: `fl_skip:${lead1Id}` }],
    [{ text: '🎲 Try another angle', callback_data: `fl_angle:${lead1Id}` }],
    [{ text: 'Save as knowledge (asked 3×)', callback_data: 'ph_save:d1' }],
  ]);
});

test('a lead not yet eligible to save knowledge (no Search again/Wrong or outdated row either) shows Posted, Skip, and Try another angle', async () => {
  await fl.queueLeads([{ groupKey: 'g', postKey: '1000001', url: post(1).url, text: post(1).text, groupName: 'G' }], now);
  const s = sender();
  await fl.processLeads({ draft: draftOf(), send: s.send, now: () => now }); // draftOf's default keyboard: only Search again, no Save row
  const lead1Id = (await lead(1)).id;
  assert.deepEqual(s.sent[1].keyboard, [
    [{ text: 'Posted', callback_data: `fl_posted:${lead1Id}` }, { text: 'Skip', callback_data: `fl_skip:${lead1Id}` }],
    [{ text: '🎲 Try another angle', callback_data: `fl_angle:${lead1Id}` }],
  ]);
});

// ---- Reply queue: the extension opens drafted leads one at a time; a person presses Post on Facebook. ----
const replyCall = (body, token = TOKEN) => replyRoute.POST(new Request('https://waydidi.com/api/integrations/fb-leads/reply', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }));
const at = (min) => new Date(now.getTime() + min * 60_000);
/** n leads drafted, sent to Telegram and ready to post (post 1 is the oldest). */
async function sentLeads(n, over = {}) {
  for (let i = 1; i <= n; i++) await fl.queueLeads([{ groupKey: 'thaitravel', postKey: String(1000000 + i), url: post(i).url, text: post(i).text, groupName: 'Thai Travel' }], new Date(now.getTime() + i * 1000), { sort: null });
  await fl.processLeads({ draft: draftOf(over), send: sender().send, now: () => now, batch: n });
}

test('reply queue: not found while its switch is off, 401 without the token, 400 for a bad body', async () => {
  await sentLeads(1);
  assert.equal((await replyCall({ action: 'next' })).status, 404, 'Facebook leads on is not enough');
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  assert.equal((await replyCall({ action: 'next' }, 'wrong')).status, 401);
  assert.equal((await replyRoute.POST(new Request('https://waydidi.com/x', { method: 'POST', body: '{"action":"next"}' }))).status, 401, 'no token');
  assert.equal((await replyCall({ action: 'posted' })).status, 400);
  assert.equal((await lead(1)).reply_claimed_at, null, 'nothing claimed by a refused request');
  const res = await replyCall({ action: 'next' });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.lead.comment, 'Take the train & then a taxi <3', 'the comment as plain text, for the comment box');
  assert.equal(body.lead.url, `${post(1).url}#waydidi-reply=${body.lead.id}`);
});

test('reply queue: each lead is handed to one tab; two browsers at once get different leads; a claim lapses after 15 minutes', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  await sentLeads(2);
  const [a, b, c] = await Promise.all([fl.replyQueue({ action: 'next' }, now), fl.replyQueue({ action: 'next' }, now), fl.replyQueue({ action: 'next' }, now)]);
  const ids = [a, b, c].filter((x) => x.lead).map((x) => x.lead.id);
  assert.equal(ids.length, 2); assert.notEqual(ids[0], ids[1]);
  assert.equal([a, b, c].filter((x) => x.wait === 'empty').length, 1);
  assert.equal((await fl.replyQueue({ action: 'next' }, at(14))).wait, 'empty', 'still open in a tab');
  assert.ok((await fl.replyQueue({ action: 'next' }, at(16))).lead, 'the tab was left: back in the queue');
});

test('reply queue by group: groups lists the groups with comments ready; next with a group takes only that group', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  const leads = [['khaolak', 'Khao Lak Community', 1], ['khaolak', 'Khao Lak Community', 2], ['katathani', 'Katathani Phuket Resort', 3]];
  for (const [g, name, i] of leads) await fl.queueLeads([{ groupKey: g, postKey: String(1000000 + i), url: post(i).url.replace('thaitravel', g), text: post(i).text, groupName: name }], new Date(now.getTime() + i * 1000), { sort: null });
  await fl.processLeads({ draft: draftOf(), send: sender().send, now: () => now, batch: 3 });
  const listed = await (await replyCall({ action: 'groups' })).json();
  assert.deepEqual(listed, { groups: [{ key: 'khaolak', name: 'Khao Lak Community', waiting: 2, hot: 0, keys: ['khaolak'] }, { key: 'katathani', name: 'Katathani Phuket Resort', waiting: 1, hot: 0, keys: ['katathani'] }], postedToday: 0, dailyCap: 60 });
  const kata = await fl.replyQueue({ action: 'next', groups: ['katathani'] }, now);
  assert.equal(kata.lead.id, (await lead(3)).id);
  assert.equal(kata.lead.groupName, 'Katathani Phuket Resort');
  assert.equal((await fl.replyQueue({ action: 'next', groups: ['katathani'] }, now)).wait, 'empty', 'that group has nothing else ready');
  assert.deepEqual((await fl.replyQueue({ action: 'groups' }, now)).groups.map((g) => [g.key, g.waiting]), [['khaolak', 2]], 'a lead open in a tab is not waiting');
  assert.equal((await fl.replyQueue({ action: 'next', groups: ['nosuchgroup'] }, now)).wait, 'empty');
  // Two browsers asking for the same group at once get different leads.
  const [a, b, c] = await Promise.all([1, 2, 3].map(() => fl.replyQueue({ action: 'next', groups: ['khaolak'] }, now)));
  const ids = [a, b, c].filter((x) => x.lead).map((x) => x.lead.id);
  assert.equal(ids.length, 2); assert.notEqual(ids[0], ids[1]);
});

test('reply queue by group: the gap and the daily cap still hold when a group is asked for', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true'; env.FB_LEADS_REPLY_GAP_MIN = '3';
  await sentLeads(2);
  const first = await fl.replyQueue({ action: 'next', groups: ['thaitravel'] }, now);
  assert.deepEqual(await fl.replyQueue({ action: 'posted', id: first.lead.id }, now), { done: 'posted' });
  assert.equal((await fl.replyQueue({ action: 'next', groups: ['thaitravel'] }, at(1))).wait, 'gap');
  assert.ok((await fl.replyQueue({ action: 'next', groups: ['thaitravel'] }, at(4))).lead);
  env.FB_LEADS_REPLY_DAILY_CAP = '1';
  await db.prepare("UPDATE fb_leads SET reply_claimed_at=NULL").run();
  assert.equal((await fl.replyQueue({ action: 'next', groups: ['thaitravel'] }, at(10))).wait, 'limit');
});

test('reply queue by group: a group Facebook gives two addresses (name and number) is one group, and next takes from both', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  const leads = [['khaolakcommunity', 'Khao Lak Community - Thailand', 1], ['khaolakcommunity', 'Khao Lak Community - Thailand', 2], ['984508081894004', 'Khao Lak  Community - thailand', 3], ['kohchang', 'Koh Chang Community', 4]];
  for (const [g, name, i] of leads) await fl.queueLeads([{ groupKey: g, postKey: String(1000000 + i), url: post(i).url.replace('thaitravel', g), text: post(i).text, groupName: name }], new Date(now.getTime() + i * 1000), { sort: null });
  await fl.processLeads({ draft: draftOf(), send: sender().send, now: () => now, batch: 4 });
  const { groups } = await (await replyCall({ action: 'groups' })).json();
  assert.deepEqual(groups.map((g) => [g.key, g.waiting, g.keys]), [['khaolakcommunity', 3, ['khaolakcommunity', '984508081894004']], ['kohchang', 1, ['kohchang']]], 'one row, counts added, the word address first');
  const claimed = [];
  for (let i = 0; i < 3; i++) claimed.push((await (await replyCall({ action: 'next', groups: groups[0].keys })).json()).lead.id);
  assert.deepEqual(claimed.sort(), [(await lead(1)).id, (await lead(2)).id, (await lead(3)).id].sort(), 'the number-address post is taken too');
  assert.equal((await fl.replyQueue({ action: 'next', groups: groups[0].keys }, now)).wait, 'empty', 'and never Koh Chang');
  // The 1.8.0 extension still sends one address as "group".
  assert.ok((await (await replyCall({ action: 'next', group: 'kohchang' })).json()).lead);
});

test('reply queue by group: a bad group or a group with another action is refused before anything is claimed', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  await sentLeads(1);
  const many = Array.from({ length: 11 }, (_, i) => `g${i}`);
  for (const body of [{ action: 'next', group: '../x' }, { action: 'next', group: 5 }, { action: 'next', group: '' }, { action: 'posted', id: 'a'.repeat(16), group: 'thaitravel' }, { action: 'next', id: (await lead(1)).id, group: 'thaitravel' }, { action: 'groups', group: 'thaitravel' },
    { action: 'next', groups: [] }, { action: 'next', groups: 'thaitravel' }, { action: 'next', groups: ['thaitravel', '../x'] }, { action: 'next', groups: many }, { action: 'next', group: 'a', groups: ['b'] }, { action: 'groups', groups: ['thaitravel'] }]) {
    const res = await replyCall(body);
    assert.equal(res.status, 400, JSON.stringify(body));
  }
  assert.equal((await lead(1)).reply_claimed_at, null);
  assert.equal((await replyCall({ action: 'groups' }, 'wrong')).status, 401, 'the group list needs the token');
  env.FB_LEADS_REPLY_QUEUE_ENABLED = '';
  assert.equal((await replyCall({ action: 'groups' })).status, 404, 'and the queue switch');
});

test('reply queue: newest of the strongest first; a lead not ready to post is never handed out', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  await sentLeads(2);
  assert.equal((await fl.replyQueue({ action: 'next' }, now)).lead.id, (await lead(2)).id, 'the newer post first');
  await db.prepare('DELETE FROM fb_leads').run();
  await sentLeads(1, { factCount: 0, replyType: 'info' });
  assert.equal((await lead(1)).reliable, 0);
  assert.equal((await fl.replyQueue({ action: 'next' }, now)).wait, 'empty');
  assert.equal((await fl.replyQueue({ action: 'next', id: (await lead(1)).id }, now)).wait, 'empty', 'not even by id');
});

test('reply queue: posted marks the lead like the Telegram button, once; Telegram then says who marked it', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  await sentLeads(1);
  const id = (await lead(1)).id;
  assert.ok((await fl.replyQueue({ action: 'next', id }, now)).lead, 'opened from the Telegram button, by id');
  const [x, y] = await Promise.all([fl.replyQueue({ action: 'posted', id }, now), fl.replyQueue({ action: 'posted', id }, now)]);
  assert.deepEqual([x, y].map((r) => r.done ?? r.error).sort(), ['already_marked', 'posted'], 'counted once');
  const row = await lead(1);
  assert.equal(row.status, 'posted'); assert.equal(row.marked_by, 'Chrome extension'); assert.equal(row.reply_claimed_at, null);
  const edit = tgCalls.find((c) => c.method === 'editMessageText');
  assert.match(edit.body.text, /Posted<\/b> by Chrome extension/);
  assert.deepEqual(edit.body.reply_markup.inline_keyboard, [], 'buttons removed');
  // A new message under the lead too, once, so the team notices (an edit to an older message is easy to miss).
  const notices = tgCalls.filter((c) => c.method === 'sendMessage');
  assert.equal(notices.length, 1, 'one notice for one posted comment');
  assert.equal(notices[0].body.chat_id, '-200');
  assert.match(notices[0].body.text, /✅ <b>Posted on Facebook<\/b> from Chrome · Thai Travel\nhttps:\/\/www\.facebook\.com\/groups\/thaitravel\/posts\/1000001\//);
  assert.equal(notices[0].body.reply_parameters.message_id, row.link_message_id, 'a reply to the lead');
  assert.equal((await replyCall({ action: 'skipped', id })).status, 409, 'a later mark is refused');
  tgCalls.length = 0;
  await fl.handleLeadCallback('skipped', id, { name: 'Ann', telegramUserId: '7' }, 'q1', '-200', 102);
  assert.match(tgCalls.find((c) => c.method === 'answerCallbackQuery').body.text, /Already marked posted by Chrome extension/);
  assert.equal((await replyCall({ action: 'posted', id: 'f'.repeat(16) })).status, 404);
});

test('reply queue: the gap between comments and the daily cap hold, Telegram Posted taps included', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true'; env.FB_LEADS_REPLY_DAILY_CAP = '2'; env.FB_LEADS_REPLY_GAP_MIN = '5';
  await sentLeads(4);
  const first = (await fl.replyQueue({ action: 'next' }, now)).lead;
  await fl.replyQueue({ action: 'posted', id: first.id }, now);
  const wait = await fl.replyQueue({ action: 'next' }, at(2));
  assert.equal(wait.wait, 'gap'); assert.equal(wait.retryAt, at(5).toISOString());
  // Someone taps Posted in Telegram on another lead: it counts toward the cap too.
  const second = (await fl.replyQueue({ action: 'next' }, at(6))).lead;
  await fl.handleLeadCallback('posted', second.id, { name: 'Ann', telegramUserId: '7' }, 'q', '-200', 1, at(6));
  assert.equal((await fl.replyQueue({ action: 'next' }, at(30))).wait, 'limit');
  // Two browsers at once with one comment left today: opening is not limited, the next hand-out is.
  env.FB_LEADS_REPLY_DAILY_CAP = '3';
  const both = await Promise.all([fl.replyQueue({ action: 'next' }, at(30)), fl.replyQueue({ action: 'next' }, at(30))]);
  assert.equal(both.filter((r) => r.lead).length, 2);
  await fl.replyQueue({ action: 'posted', id: both[0].lead.id }, at(31));
  const late = await fl.replyQueue({ action: 'posted', id: both[1].lead.id }, at(31));
  assert.equal(late.done, 'posted', 'a comment already posted on Facebook is still recorded');
  assert.equal((await fl.replyQueue({ action: 'next' }, at(60))).wait, 'limit');
});

test('reply queue: release hands the lead back at once; skipped closes it', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  await sentLeads(1);
  const { id } = (await fl.replyQueue({ action: 'next' }, now)).lead;
  assert.deepEqual(await fl.replyQueue({ action: 'release', id }, now), { done: 'released' });
  assert.equal((await fl.replyQueue({ action: 'next' }, now)).lead.id, id);
  assert.deepEqual(await fl.replyQueue({ action: 'skipped', id }, now), { done: 'skipped' });
  assert.equal((await lead(1)).status, 'skipped');
  assert.equal(tgCalls.filter((c) => c.method === 'sendMessage').length, 0, 'a skip sends no new message');
  assert.equal((await fl.replyQueue({ action: 'next' }, at(20))).wait, 'empty');
});

test('reply queue: Telegram shows Open in Chrome only while the queue is on, and only for drafts ready to post', async () => {
  const s = sender();
  await fl.queueLeads([{ groupKey: 'thaitravel', postKey: '1000001', url: post(1).url, text: post(1).text, groupName: 'Thai Travel' }], now, { sort: null });
  await fl.processLeads({ draft: draftOf(), send: s.send, now: () => now });
  assert.equal(s.sent[1].keyboard.length, 2, 'off: Posted/Skip + Try another angle, no Open in Chrome');
  assert.ok(!JSON.stringify(s.sent[1].keyboard).includes('Open in Chrome'));
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  await fl.queueLeads([{ groupKey: 'thaitravel', postKey: '1000002', url: post(2).url, text: post(2).text, groupName: 'Thai Travel' }], now, { sort: null });
  await fl.processLeads({ draft: draftOf(), send: s.send, now: () => now });
  const id = (await lead(2)).id;
  assert.deepEqual(s.sent[3].keyboard[1], [{ text: 'Open in Chrome', url: `${post(2).url}#waydidi-reply=${id}` }]);
  await fl.queueLeads([{ groupKey: 'thaitravel', postKey: '1000003', url: post(3).url, text: post(3).text, groupName: 'Thai Travel' }], now, { sort: null });
  await fl.processLeads({ draft: draftOf({ factCount: 0, replyType: 'info' }), send: s.send, now: () => now });
  assert.equal(s.sent[5].keyboard.length, 2, 'not ready to post: no Open in Chrome');
  assert.ok(!JSON.stringify(s.sent[5].keyboard).includes('Open in Chrome'));
});

// ---- Send from Telegram: the comment waits in Chrome; a team member taps ส่ง Comment; Chrome sends it 15 s later. ----
const team = { name: 'Ann', telegramUserId: '7', isTeam: true };
const answers = () => tgCalls.filter((c) => c.method === 'answerCallbackQuery').map((c) => c.body.text);
const sends = () => tgCalls.filter((c) => c.method === 'sendMessage');
const edits = () => tgCalls.filter((c) => c.method === 'editMessageText');
/** One lead opened in a tab, its comment in the box, and Telegram told (ready). */
async function waitingLead() {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true'; env.FB_LEADS_AUTO_POST_ENABLED = 'true';
  await sentLeads(1);
  const { id } = (await fl.replyQueue({ action: 'next' }, now)).lead;
  tgCalls.length = 0;
  assert.deepEqual(await fl.replyQueue({ action: 'ready', id }, now), { done: 'ready', approved: false });
  return id;
}

test('ready: once the comment is in the box, the team gets a message under the lead with ส่ง Comment and ข้าม', async () => {
  const id = await waitingLead();
  const row = await lead(1);
  assert.equal(sends().length, 1);
  const m = sends()[0].body;
  assert.equal(m.chat_id, '-200');
  assert.equal(m.reply_parameters.message_id, row.link_message_id, 'a reply to the lead');
  assert.match(m.text, /📝 <b>วางคอมเมนต์ใน Chrome แล้ว รอส่ง<\/b> · Thai Travel/);
  assert.match(m.text, /Take the train &amp; then a taxi &lt;3/, 'the comment itself, escaped');
  assert.match(m.text, /Chrome จะส่งใน 4 วินาที/);
  assert.deepEqual(m.reply_markup.inline_keyboard, [[{ text: 'ส่ง Comment', callback_data: `fl_go:${id}` }, { text: 'ข้าม', callback_data: `fl_skip:${id}` }]]);
  assert.equal(row.ready_message_id, 1, 'the message id is kept (the fake Telegram answers 1)');
  // The same tab reloaded: the same message is updated, not a second one.
  assert.deepEqual(await fl.replyQueue({ action: 'ready', id }, at(1)), { done: 'ready', approved: false });
  assert.equal(sends().length, 1);
  assert.deepEqual(await fl.replyQueue({ action: 'status', id }, at(1)), { status: 'sent', approved: false });
});

test('ready and status: refused while send from Telegram is off, and the link message has no send button', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  const s = sender();
  await fl.queueLeads([{ groupKey: 'thaitravel', postKey: '1000001', url: post(1).url, text: post(1).text, groupName: 'Thai Travel' }], now, { sort: null });
  await fl.processLeads({ draft: draftOf(), send: s.send, now: () => now });
  const { id } = (await fl.replyQueue({ action: 'next' }, now)).lead;
  assert.deepEqual(await fl.replyQueue({ action: 'ready', id }, now), { error: 'off' });
  assert.equal((await replyCall({ action: 'status', id })).status, 409);
  assert.equal(sends().length, 0, 'nothing sent to Telegram');
  env.FB_LEADS_AUTO_POST_ENABLED = 'true';
  assert.ok(!JSON.stringify(s.sent[1].keyboard).includes('fl_go'), 'ส่ง Comment is only on the waiting message, never on the lead itself');
});

test('ส่ง Comment: only the team, only while the comment waits in an open tab; the first tap wins; Chrome then sees it', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true'; env.FB_LEADS_AUTO_POST_ENABLED = 'true';
  await sentLeads(1);
  const early = (await lead(1)).id;
  await fl.handleLeadApprove(early, team, 'q0', '-200', 1, now);
  assert.match(answers()[0], /ตอนนี้ส่งลีดนี้ไม่ได้/, 'nothing waiting in Chrome yet');
  assert.equal((await lead(1)).post_approved_at, null);
  await db.prepare('DELETE FROM fb_leads').run();
  const id = await waitingLead();
  await fl.handleLeadApprove(id, { name: 'Stranger', telegramUserId: '99', isTeam: false }, 'q1', '-200', 1, now);
  assert.match(answers().at(-1), /เฉพาะทีม Waydidi/);
  assert.equal((await lead(1)).post_approved_at, null, 'a refused tap changes nothing');
  await Promise.all([fl.handleLeadApprove(id, team, 'q2', '-200', 1, now), fl.handleLeadApprove(id, { ...team, name: 'Bo' }, 'q3', '-200', 1, now)]);
  assert.equal(answers().filter((t) => /^กดส่งแล้ว Chrome จะส่งใน 4 วินาที/.test(t)).length, 1, 'approved once');
  assert.equal(answers().filter((t) => /กดส่งไปแล้ว$/.test(t)).length, 1);
  const edit = edits().at(-1).body;
  assert.match(edit.text, /⏳ <b>(Ann|Bo) กดส่งแล้ว<\/b> · Chrome จะส่งใน 4 วินาที/);
  assert.deepEqual(edit.reply_markup.inline_keyboard, [], 'buttons gone once tapped');
  assert.deepEqual(await fl.replyQueue({ action: 'status', id }, at(1)), { status: 'sent', approved: true });
  // Chrome sends it: the waiting message becomes "posted", and no extra message is added.
  const before = sends().length;
  assert.deepEqual(await fl.replyQueue({ action: 'posted', id }, at(1)), { done: 'posted' });
  assert.equal(sends().length, before, 'the waiting message is updated instead of a new one');
  assert.match(edits().at(-1).body.text, /✅ <b>โพสต์บน Facebook แล้ว<\/b> จาก Chrome · Thai Travel/);
});

test('a tab waiting for ส่ง Comment keeps its lead: asking for status renews the claim past 15 minutes', async () => {
  const id = await waitingLead();
  for (const min of [10, 20, 30]) assert.equal((await fl.replyQueue({ action: 'status', id }, at(min))).status, 'sent');
  assert.equal((await fl.replyQueue({ action: 'next' }, at(40))).wait, 'empty', 'not handed to another tab');
  await fl.handleLeadApprove(id, team, 'q', '-200', 1, at(40));
  assert.equal((await fl.replyQueue({ action: 'status', id }, at(40))).approved, true);
});

test('ข้าม in Telegram while the comment waits: Chrome sees it was skipped; the waiting message says so', async () => {
  const id = await waitingLead();
  await fl.handleLeadCallback('skipped', id, { name: 'Ann', telegramUserId: '7' }, 'q', '-200', 1, at(1));
  assert.deepEqual(await fl.replyQueue({ action: 'status', id }, at(1)), { status: 'skipped', approved: false });
  assert.ok(edits().some((e) => /⏭ <b>ข้ามแล้ว<\/b>/.test(e.body.text)));
});

test('the tab closed before ส่ง Comment: the lead goes back to the queue; a later tap is refused', async () => {
  const id = await waitingLead();
  await fl.replyQueue({ action: 'release', id }, at(1));
  assert.match(edits().at(-1).body.text, /⏹ <b>ปิดแท็บแล้ว ยังไม่ได้ส่ง<\/b> ลีดกลับเข้าคิว/);
  await fl.handleLeadApprove(id, team, 'q', '-200', 1, at(1));
  assert.match(answers().at(-1), /ตอนนี้ส่งลีดนี้ไม่ได้/);
  const again = (await fl.replyQueue({ action: 'next' }, at(2))).lead;
  assert.equal(again.id, id, 'back in the queue');
  assert.equal((await lead(1)).ready_message_id, null, 'a new tab starts clean');
});

test('Chrome could not send after ส่ง Comment: approval cleared, the team is told on the same message, not retried', async () => {
  const id = await waitingLead();
  await fl.handleLeadApprove(id, team, 'q', '-200', 1, now);
  tgCalls.length = 0;
  const [x, y] = await Promise.all([replyCall({ action: 'auto_failed', id }), replyCall({ action: 'auto_failed', id })]);
  assert.deepEqual([x.status, y.status].sort(), [200, 409], 'reported once');
  const row = await lead(1);
  assert.equal(row.status, 'sent'); assert.equal(row.post_approved_at, null); assert.equal(row.reply_claimed_at, null); assert.equal(row.ready_message_id, null);
  assert.match(edits().at(-1).body.text, /⚠️ <b>Chrome ส่งคอมเมนต์ไม่ได้<\/b> กรุณาโพสต์เอง · Thai Travel/);
  assert.equal(sends().length, 0, 'the waiting message is updated, no extra message');
  await fl.handleLeadApprove(id, team, 'q', '-200', 1, at(1));
  assert.match(answers().at(-1), /ตอนนี้ส่งลีดนี้ไม่ได้/, 'not retried by an old button');
});

test('QR could not be added (send from Telegram): the team is told under the lead, once per tab, no ส่ง Comment; then Posted shows', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  await sentLeads(1);
  const { id } = (await fl.replyQueue({ action: 'next' }, now)).lead;
  tgCalls.length = 0;
  assert.deepEqual(await fl.replyQueue({ action: 'needs_hand', id, reason: 'qr' }, now), { error: 'off' }, 'off while send from Telegram is off');
  assert.equal(sends().length, 0);
  env.FB_LEADS_AUTO_POST_ENABLED = 'true';
  assert.deepEqual(await fl.replyQueue({ action: 'needs_hand', id, reason: 'qr' }, now), { done: 'notified' });
  const row = await lead(1);
  const m = sends()[0].body;
  assert.equal(sends().length, 1);
  assert.equal(m.reply_parameters.message_id, row.link_message_id, 'a reply to the lead');
  assert.match(m.text, /⚠️ <b>แนบรูป QR ใน Chrome ไม่ได้<\/b> Chrome จะไม่ส่งเอง · Thai Travel/);
  assert.match(m.text, /กรุณาแนบรูป QR เองแล้วกดโพสต์บน Facebook/);
  assert.deepEqual(m.reply_markup?.inline_keyboard ?? [], [], 'no buttons: nothing for Chrome to send');
  assert.equal(row.ready_message_id, 1);
  // The same tab reports again: the same message is updated, not a second one.
  assert.deepEqual(await fl.replyQueue({ action: 'needs_hand', id, reason: 'qr' }, at(1)), { done: 'notified' });
  assert.equal(sends().length, 1);
  // ส่ง Comment cannot be tapped for it (there is no such button, and a crafted tap is refused).
  await fl.handleLeadApprove(id, team, 'q', '-200', 1, at(1));
  assert.equal((await lead(1)).post_approved_at, row.post_approved_at);
  // The person adds the QR and posts: the same message now says it was posted.
  await fl.replyQueue({ action: 'posted', id }, at(2));
  assert.match(edits().at(-1).body.text, /✅ <b>โพสต์บน Facebook แล้ว<\/b> จาก Chrome/);
  assert.equal(sends().length, 1, 'no extra Posted message: the same one is updated');
});

test('needs_hand: only for a lead open in a tab', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true'; env.FB_LEADS_AUTO_POST_ENABLED = 'true';
  await sentLeads(1);
  const id = (await lead(1)).id;
  tgCalls.length = 0;
  assert.deepEqual(await fl.replyQueue({ action: 'needs_hand', id, reason: 'qr' }, now), { error: 'already_marked' }, 'not opened in any tab');
  assert.equal(sends().length, 0);
  assert.equal((await replyCall({ action: 'needs_hand', id, reason: 'other' })).status, 400, 'unknown reason refused');
});

test('replyQueue exposes server-accurate postedToday and dailyCap across groups and all next outcomes (default 60)', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  env.FB_LEADS_REPLY_GAP_MIN = '3';
  await sentLeads(2);
  const g0 = await fl.replyQueue({ action: 'groups' }, now);
  assert.equal(g0.postedToday, 0);
  assert.equal(g0.dailyCap, 60);

  const first = await fl.replyQueue({ action: 'next' }, now);
  assert.ok(first.lead);
  assert.equal(first.postedToday, 0);
  assert.equal(first.dailyCap, 60);

  await fl.replyQueue({ action: 'posted', id: first.lead.id }, now);
  const g1 = await fl.replyQueue({ action: 'groups' }, at(1));
  assert.equal(g1.postedToday, 1);
  assert.equal(g1.dailyCap, 60);

  const gap = await fl.replyQueue({ action: 'next' }, at(1));
  assert.equal(gap.wait, 'gap');
  assert.equal(gap.postedToday, 1);
  assert.equal(gap.dailyCap, 60);

  const second = await fl.replyQueue({ action: 'next' }, at(4));
  assert.ok(second.lead);
  assert.equal(second.postedToday, 1);
  assert.equal(second.dailyCap, 60);

  const empty = await fl.replyQueue({ action: 'next' }, at(4));
  assert.equal(empty.wait, 'empty');
  assert.equal(empty.postedToday, 1);
  assert.equal(empty.dailyCap, 60);

  env.FB_LEADS_REPLY_DAILY_CAP = '1';
  await db.prepare('UPDATE fb_leads SET reply_claimed_at=NULL').run();
  const lim = await fl.replyQueue({ action: 'next' }, at(10));
  assert.equal(lim.wait, 'limit');
  assert.equal(lim.postedToday, 1);
  assert.equal(lim.dailyCap, 1);
});

test('queueLeads batches existing-ID lookup (keeps failed retries and skips existing/in-batch dupes) and processLeads defaults to batch 3', async () => {
  const sortCalls = [];
  const sorter = async (text) => { sortCalls.push(text); return { routed: { replyType: 'sales' }, skipReason: '' }; };
  // Seed one queued lead and one failed lead.
  await fl.queueLeads([
    { groupKey: 'thaitravel', postKey: '2000001', url: post(1).url.replace('1000001', '2000001'), text: 'Need a taxi from BKK airport to Hua Hin', groupName: 'Thai Travel' },
    { groupKey: 'thaitravel', postKey: '2000002', url: post(2).url.replace('1000002', '2000002'), text: 'Looking for a van from DMK to Pattaya', groupName: 'Thai Travel' },
  ], now, { sort: null });
  await db.prepare("UPDATE fb_leads SET status='failed', attempts=3 WHERE post_key='2000002'").run();

  // Send a batch with: existing queued (2000001), existing failed (2000002 -> should retry), 2 new posts (2000003, 2000004), and an in-batch duplicate of 2000003.
  const res = await fl.queueLeads([
    { groupKey: 'thaitravel', postKey: '2000001', url: post(1).url.replace('1000001', '2000001'), text: 'Need a taxi from BKK airport to Hua Hin', groupName: 'Thai Travel' },
    { groupKey: 'thaitravel', postKey: '2000002', url: post(2).url.replace('1000002', '2000002'), text: 'Looking for a van from DMK to Pattaya', groupName: 'Thai Travel' },
    { groupKey: 'thaitravel', postKey: '2000003', url: post(3).url.replace('1000003', '2000003'), text: 'Private car from Phuket airport to Patong for 4 people', groupName: 'Thai Travel' },
    { groupKey: 'thaitravel', postKey: '2000003', url: post(3).url.replace('1000003', '2000003'), text: 'Private car from Phuket airport to Patong for 4 people', groupName: 'Thai Travel' },
    { groupKey: 'thaitravel', postKey: '2000004', url: post(4).url.replace('1000004', '2000004'), text: 'Driver needed from Krabi airport to Ao Nang tomorrow', groupName: 'Thai Travel' },
  ], at(1), { sort: sorter });
  assert.equal(res.accepted, 3, 'failed retry + 2 new posts accepted');
  assert.equal(res.duplicates, 2, 'existing queued + in-batch dupe counted as duplicates');
  assert.equal(sortCalls.length, 3, 'AI sorter skipped existing queued and in-batch duplicate');

  // processLeads default batch is now 3 (4 queued leads exist -> drafts 3 in one run).
  const out = await fl.processLeads({ draft: draftOf(), send: sender().send, now: () => at(2) });
  assert.equal(out.drafted, 3);
  assert.equal(out.sent, 3);
});

test('v2.0 hot leads: priority-first drafted delivery, silent Message 1, FB_LEADS_SILENT_NORMAL, HOT LEAD prefixes, and groups hot count', async () => {
  env.FB_LEADS_SILENT_NORMAL = 'true';
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  env.FB_LEADS_AUTO_POST_ENABLED = 'true';
  // Queue a normal lead first, then an urgent hot lead second.
  await fl.queueLeads([
    { groupKey: 'thaitravel', postKey: '3000001', url: post(1).url.replace('1000001', '3000001'), text: 'Need a driver from BKK airport to Pattaya #1', groupName: 'Thai Travel' },
    { groupKey: 'thaitravel', postKey: '3000002', url: post(2).url.replace('1000002', '3000002'), text: 'Need urgent pickup at BKK airport today for 4 people', groupName: 'Thai Travel' },
  ], now, { sort: null });

  // Move both to status='drafted' with normal created earlier than hot, then verify processLeads delivers hot FIRST.
  await db.prepare("UPDATE fb_leads SET status='drafted',reply_type='sales',reliable=1,comment='Normal draft',details_html='<b>Check before posting</b>',keyboard_json='[]',created_at='2026-11-06T04:00:00Z' WHERE post_key='3000001'").run();
  await db.prepare("UPDATE fb_leads SET status='drafted',reply_type='sales',reliable=1,comment='Hot draft',details_html='<b>Check before posting</b>',keyboard_json='[]',created_at='2026-11-06T04:05:00Z' WHERE post_key='3000002'").run();

  const out = await fl.processLeads({ draft: draftOf(), now: () => now });
  assert.equal(out.sent, 2);
  const sentMsgs = tgCalls.filter((c) => c.method === 'sendMessage');
  assert.equal(sentMsgs.length, 4);
  // First delivered lead must be the hot lead (priority 6 before priority 3).
  assert.equal(sentMsgs[0].body.text, 'Hot draft');
  assert.equal(sentMsgs[0].body.disable_notification, true, 'Message 1 is always silent');
  assert.match(sentMsgs[1].body.text, /^⚡ <b>HOT LEAD<\/b> · Urgent transfer\n📌 <b>Thai Travel<\/b>/);
  assert.equal(sentMsgs[1].body.disable_notification, undefined, 'Hot lead link message always chimes');

  // Second delivered lead is the normal lead: both messages silent when FB_LEADS_SILENT_NORMAL=true.
  assert.equal(sentMsgs[2].body.text, 'Normal draft');
  assert.equal(sentMsgs[2].body.disable_notification, true, 'Message 1 is always silent');
  assert.doesNotMatch(sentMsgs[3].body.text, /HOT LEAD/);
  assert.equal(sentMsgs[3].body.disable_notification, true, 'Normal lead link message muted when FB_LEADS_SILENT_NORMAL=true');

  // action: groups reports hot: 1
  const gRes = await fl.replyQueue({ action: 'groups' }, now);
  assert.equal(gRes.groups[0].waiting, 2);
  assert.equal(gRes.groups[0].hot, 1);

  // Claim hot lead and call ready -> waiting readyMessage has HOT LEAD prefix.
  const claimed = await fl.replyQueue({ action: 'next' }, now);
  assert.equal(claimed.lead.comment, 'Hot draft');
  tgCalls.length = 0;
  await fl.replyQueue({ action: 'ready', id: claimed.lead.id }, now);
  const readyMsg = tgCalls.find((c) => c.method === 'sendMessage');
  assert.match(readyMsg.body.text, /^⚡ <b>HOT LEAD<\/b> · 📝 <b>วางคอมเมนต์ใน Chrome แล้ว รอส่ง<\/b>/);
});

test('v2.0 followups & followup_hit: 4KB body cap, 7d/14d windows, SHA-256 dedup, 10-cap, retry rollback, zero PII, and 90-day purge', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  const callReply = (body) => replyRoute.POST(new Request('https://waydidi.com/api/integrations/fb-leads/reply', {
    method: 'POST', headers: { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body),
  }));

  // Seed 3 leads: recent posted (3 days ago), old posted (10 days ago -> outside 7d list, inside 14d accept), very old posted (20 days ago -> outside 14d accept).
  await fl.queueLeads([
    { groupKey: 'phuket', postKey: '4000001', url: 'https://www.facebook.com/groups/phuket/posts/4000001/', text: 'Need taxi Phuket airport to Patong', groupName: 'Phuket Travel' },
    { groupKey: 'phuket', postKey: '4000002', url: 'https://www.facebook.com/groups/phuket/posts/4000002/', text: 'Need van Phuket airport to Kata', groupName: 'Phuket Travel' },
    { groupKey: 'phuket', postKey: '4000003', url: 'https://www.facebook.com/groups/phuket/posts/4000003/', text: 'Need driver Phuket to Khao Lak', groupName: 'Phuket Travel' },
  ], now, { sort: null });
  const l1 = await db.prepare("SELECT id FROM fb_leads WHERE post_key='4000001'").first();
  const l2 = await db.prepare("SELECT id FROM fb_leads WHERE post_key='4000002'").first();
  const l3 = await db.prepare("SELECT id FROM fb_leads WHERE post_key='4000003'").first();
  const daysAgo = (d) => new Date(now.getTime() - d * 86_400_000).toISOString();
  await db.prepare("UPDATE fb_leads SET status='posted',link_message_id=501,comment='Hi! Private transfer from Phuket airport to Patong is available anytime with fixed pricing.',marked_at=? WHERE id=?").bind(daysAgo(2), l1.id).run();
  await db.prepare("UPDATE fb_leads SET status='posted',link_message_id=502,comment='Sure we can help',marked_at=? WHERE id=?").bind(daysAgo(10), l2.id).run();
  await db.prepare("UPDATE fb_leads SET status='posted',link_message_id=503,comment='Old comment',marked_at=? WHERE id=?").bind(daysAgo(20), l3.id).run();

  // followups returns only the 7-day posted lead with canonical URL and <=80-char commentPrefix.
  const listRes = await fl.replyQueue({ action: 'followups', limit: 15 }, now);
  assert.equal(listRes.leads.length, 1);
  assert.equal(listRes.leads[0].id, l1.id);
  assert.equal(listRes.leads[0].url, 'https://www.facebook.com/groups/phuket/posts/4000001/');
  assert.ok(!listRes.leads[0].url.includes('#waydidi-reply'));
  assert.ok(listRes.leads[0].commentPrefix.length <= 80);

  // Off switch returns 409 off
  env.FB_LEADS_FOLLOWUP_ENABLED = 'false';
  assert.equal((await callReply({ action: 'followups' })).status, 409);
  delete env.FB_LEADS_FOLLOWUP_ENABLED;

  // Body cap: >2KB (e.g. ~2.5KB UTF-8) accepted; >4KB rejected with 413.
  const bigPad = 'ก'.repeat(300); // 300 chars (~900 UTF-8 bytes), add harmless JSON whitespace to exceed 2000 bytes but stay <= 4000
  const raw2500 = JSON.stringify({ action: 'followup_hit', id: l1.id, snippet: bigPad, author: 'Should Be Dropped' }) + ' '.repeat(2100);
  assert.ok(raw2500.length > 2000 && raw2500.length <= 4000);
  // Use live route call (uses now = new Date(), so set marked_at to current time for route test)
  const freshNow = new Date().toISOString();
  await db.prepare("UPDATE fb_leads SET marked_at=? WHERE id=?").bind(freshNow, l1.id).run();
  tgCalls.length = 0;
  const r2500 = await callReply(raw2500);
  assert.equal(r2500.status, 200);
  assert.deepEqual(await r2500.json(), { done: 'notified' });
  const alertCall = tgCalls.find((c) => c.method === 'sendMessage');
  assert.ok(alertCall);
  assert.equal(alertCall.body.reply_parameters.message_id, 501, 'replies to original link_message_id');
  assert.match(alertCall.body.text, /^💬 <b>New reply on your comment<\/b> · <b>Phuket Travel<\/b>/);
  assert.doesNotMatch(alertCall.body.text, /Should Be Dropped/);
  assert.deepEqual(alertCall.body.reply_markup.inline_keyboard, [[{ text: 'Open in Chrome', url: 'https://www.facebook.com/groups/phuket/posts/4000001/' }]]);

  // >4KB returns 413
  assert.equal((await callReply(' '.repeat(4001))).status, 413);

  // Restore deterministic marked_at for time-controlled tests
  await db.prepare("UPDATE fb_leads SET marked_at=? WHERE id=?").bind(daysAgo(2), l1.id).run();
  await db.prepare("DELETE FROM fb_lead_followups").run();

  // Deduplication across case/punctuation/emoji variance + emoji-only reply
  tgCalls.length = 0;
  assert.deepEqual(await fl.replyQueue({ action: 'followup_hit', id: l1.id, snippet: 'How much for 4 people?!' }, now), { done: 'notified' });
  assert.deepEqual(await fl.replyQueue({ action: 'followup_hit', id: l1.id, snippet: 'how much for 4 people' }, now), { done: 'duplicate' });
  assert.deepEqual(await fl.replyQueue({ action: 'followup_hit', id: l1.id, snippet: '👍' }, now), { done: 'notified' });
  assert.deepEqual(await fl.replyQueue({ action: 'followup_hit', id: l1.id, snippet: '👍' }, now), { done: 'duplicate' });
  assert.equal(tgCalls.filter((c) => c.method === 'sendMessage').length, 2, 'duplicates never re-send Telegram alert');

  // 14-day window: l2 (10d) accepted, l3 (20d) rejected with already_marked
  assert.deepEqual(await fl.replyQueue({ action: 'followup_hit', id: l2.id, snippet: 'Still available?' }, now), { done: 'notified' });
  assert.deepEqual(await fl.replyQueue({ action: 'followup_hit', id: l3.id, snippet: 'Too old lead' }, now), { error: 'already_marked' });

  // Retryable Telegram failure rolls back row so retry succeeds
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: false, description: 'Too Many Requests' }), { status: 429, headers: { 'content-type': 'application/json' } });
  await assert.rejects(() => fl.replyQueue({ action: 'followup_hit', id: l1.id, snippet: 'Retryable reply text' }, now));
  globalThis.fetch = origFetch;
  assert.deepEqual(await fl.replyQueue({ action: 'followup_hit', id: l1.id, snippet: 'Retryable reply text' }, now), { done: 'notified' });

  // Anti-flood cap: 10 max per lead (already 3 on l1 -> add 7 more -> 11th returns capped)
  for (let i = 1; i <= 7; i++) {
    assert.deepEqual(await fl.replyQueue({ action: 'followup_hit', id: l1.id, snippet: 'Unique question number ' + i }, now), { done: 'notified' });
  }
  assert.deepEqual(await fl.replyQueue({ action: 'followup_hit', id: l1.id, snippet: 'Eleventh reply should be capped' }, now), { done: 'capped' });

  // PDPA 90-day purge clears reply_snippet on old rows while keeping recent rows
  await db.prepare("UPDATE fb_lead_followups SET created_at=? WHERE lead_id=?").bind(daysAgo(95), l2.id).run();
  await fl.purgeOldLeads(now);
  const oldFup = await db.prepare("SELECT reply_snippet FROM fb_lead_followups WHERE lead_id=?").bind(l2.id).first();
  const newFup = await db.prepare("SELECT reply_snippet FROM fb_lead_followups WHERE lead_id=? LIMIT 1").bind(l1.id).first();
  assert.equal(oldFup.reply_snippet, '', 'reply_snippet cleared after 90 days');
  assert.ok(newFup.reply_snippet.length > 0, 'recent reply_snippet preserved');
});

test('batch pre-approval: team-only auth, first-tap-wins, card updates, unapprove guard, priority, preservation across claim, and ready approved flag', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  env.FB_LEADS_AUTO_POST_ENABLED = 'true';
  // Create two leads: lead 2 has higher priority (strong route+date), lead 1 is lower priority.
  await fl.queueLeads([
    { groupKey: 'phuket', postKey: '1000001', url: post(1).url.replace('thaitravel', 'phuket'), text: 'Which beach is nicest in Phuket?', groupName: 'Phuket Travel' },
    { groupKey: 'phuket', postKey: '1000002', url: post(2).url.replace('thaitravel', 'phuket'), text: 'Need a van from Bangkok to Pattaya on 3 Jan for 6 people', groupName: 'Phuket Travel' },
  ], now, { sort: null });
  const s = sender();
  await fl.processLeads({ draft: draftOf(), send: s.send, now: () => now, batch: 2 });
  const l1 = await lead(1), l2 = await lead(2);
  assert.ok(l2.priority > l1.priority);

  // Delivered card keyboard when autoPostOn() is true has ✅ อนุมัติส่ง (fl_pre) + Skip, Posted + Open in Chrome, and 🎲 Try another angle.
  const l1LinkMsg = s.sent.find((m) => m.text.includes('1000001'));
  assert.deepEqual(l1LinkMsg.keyboard, [
    [{ text: '✅ อนุมัติส่ง', callback_data: `fl_pre:${l1.id}` }, { text: 'Skip', callback_data: `fl_skip:${l1.id}` }],
    [{ text: 'Posted', callback_data: `fl_posted:${l1.id}` }, { text: 'Open in Chrome', url: `${post(1).url.replace('thaitravel', 'phuket')}#waydidi-reply=${l1.id}` }],
    [{ text: '🎲 Try another angle', callback_data: `fl_angle:${l1.id}` }],
  ]);

  // Non-team member is refused on pre-approve and unapprove.
  tgCalls.length = 0;
  await fl.handleLeadPreApprove(l1.id, { name: 'Stranger', telegramUserId: '99', isTeam: false }, 'q0', '-200', l1.link_message_id, now);
  assert.match(answers().at(-1), /เฉพาะทีม Waydidi/);
  assert.equal((await lead(1)).post_approved_at, null);

  // Concurrent pre-approve: atomic first tap wins; card updated with อนุมัติรอส่ง + ยกเลิกอนุมัติ button.
  tgCalls.length = 0;
  await Promise.all([
    fl.handleLeadPreApprove(l1.id, team, 'q1', '-200', l1.link_message_id, now),
    fl.handleLeadPreApprove(l1.id, { ...team, name: 'Bo', telegramUserId: '8' }, 'q2', '-200', l1.link_message_id, now),
  ]);
  assert.equal(answers().filter((t) => t === 'อนุมัติแล้ว เข้าคิวส่งอัตโนมัติใน Chrome').length, 1);
  assert.equal(answers().filter((t) => /อนุมัติไปแล้ว$/.test(t)).length, 1);
  const preEdit = edits().at(-1).body;
  assert.match(preEdit.text, /✅ <b>อนุมัติรอส่ง<\/b> โดย (Ann|Bo) · 06\/11\/2026 12:00/);
  assert.equal(preEdit.reply_markup.inline_keyboard[0][0].callback_data, `fl_unpre:${l1.id}`);

  // Unapprove before claim works and reverts card to unapproved; then pre-approve again.
  tgCalls.length = 0;
  await fl.handleLeadUnapprove(l1.id, { name: 'Stranger', telegramUserId: '99', isTeam: false }, 'qu0', '-200', l1.link_message_id, now);
  assert.match(answers().at(-1), /เฉพาะทีม Waydidi/);
  await fl.handleLeadUnapprove(l1.id, team, 'qu1', '-200', l1.link_message_id, now);
  assert.equal(answers().at(-1), 'ยกเลิกการอนุมัติแล้ว');
  assert.equal((await lead(1)).post_approved_at, null);
  assert.equal(edits().at(-1).body.reply_markup.inline_keyboard[0][0].callback_data, `fl_pre:${l1.id}`);

  await fl.handleLeadPreApprove(l1.id, team, 'qp2', '-200', l1.link_message_id, now);

  // Pre-approved lead 1 is prioritized ahead of higher-priority unapproved lead 2, keeps post_approved_at, and returns preApproved: true.
  const next = await fl.replyQueue({ action: 'next' }, now);
  assert.equal(next.lead.id, l1.id, 'pre-approved lead claimed before higher-priority unapproved lead');
  assert.equal(next.lead.preApproved, true);
  assert.ok((await lead(1)).post_approved_at, 'post_approved_at preserved across claim');

  // Unapprove is refused once claimed by Chrome.
  tgCalls.length = 0;
  await fl.handleLeadUnapprove(l1.id, team, 'qu2', '-200', l1.link_message_id, now);
  assert.equal(answers().at(-1), 'Chrome กำลังเปิดโพสต์นี้อยู่แล้ว กรุณากดข้ามหรือปิดแท็บ');
  assert.ok((await lead(1)).post_approved_at);

  // action: "ready" returns approved: true immediately for pre-approved lead.
  const rdy = await fl.replyQueue({ action: 'ready', id: l1.id }, now);
  assert.deepEqual(rdy, { done: 'ready', approved: true });

  // Recovering from a lapsed stale tab that ALREADY had ready_message_id clears post_approved_at (safety guard).
  const staleClaim = await fl.replyQueue({ action: 'next', id: l1.id }, at(20));
  assert.equal(staleClaim.lead.id, l1.id);
  assert.equal(staleClaim.lead.preApproved, false);
  assert.equal((await lead(1)).post_approved_at, null);

  // Pre-approving a lead that is ALREADY open and waiting in Chrome updates ready_message_id immediately.
  tgCalls.length = 0;
  await fl.replyQueue({ action: 'ready', id: l1.id }, at(20));
  tgCalls.length = 0;
  await fl.handleLeadPreApprove(l1.id, team, 'qp3', '-200', l1.link_message_id, at(21));
  assert.ok(edits().some((e) => /กดส่งแล้ว<\/b> · Chrome จะส่งใน 4 วินาที/.test(e.body.text)));
  assert.deepEqual(await fl.replyQueue({ action: 'status', id: l1.id }, at(21)), { status: 'sent', approved: true });
});

test('per-group pacing vs cross-group floor: Group B opens after 60s while Group A cools down for 3 min (including aliases)', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  env.FB_LEADS_REPLY_GAP_MIN = '3';
  env.FB_LEADS_REPLY_CROSS_GAP_SEC = '60';
  const atSec = (s) => new Date(now.getTime() + s * 1000);
  await fl.queueLeads([
    { groupKey: 'khaolakcommunity', postKey: '1000001', url: post(1).url.replace('thaitravel', 'khaolakcommunity'), text: post(1).text, groupName: 'Khao Lak Community' },
    { groupKey: '984508081894004', postKey: '1000002', url: post(2).url.replace('thaitravel', '984508081894004'), text: post(2).text, groupName: 'Khao Lak Community' },
    { groupKey: 'phuket', postKey: '1000003', url: post(3).url.replace('thaitravel', 'phuket'), text: post(3).text, groupName: 'Phuket Travel' },
  ], now, { sort: null });
  await fl.processLeads({ draft: draftOf(), send: sender().send, now: () => now, batch: 3 });

  // Post lead 1 in Group A (khaolakcommunity) at t=0.
  const first = await fl.replyQueue({ action: 'next', groups: ['khaolakcommunity'] }, atSec(0));
  assert.ok(first.lead);
  assert.equal(first.lead.id, (await lead(1)).id);
  await fl.replyQueue({ action: 'posted', id: first.lead.id }, atSec(0));

  // At t=30s: global cross-group floor (60s) blocks BOTH Group A and Group B with scope: "global".
  const gA30 = await fl.replyQueue({ action: 'next', groups: ['khaolakcommunity', '984508081894004'] }, atSec(30));
  assert.equal(gA30.wait, 'gap');
  assert.equal(gA30.scope, 'global');
  assert.equal(gA30.retryAt, atSec(60).toISOString());

  const gB30 = await fl.replyQueue({ action: 'next', groups: ['phuket'] }, atSec(30));
  assert.equal(gB30.wait, 'gap');
  assert.equal(gB30.scope, 'global');

  // At t=61s: Group A (including its numeric alias 984508081894004!) is STILL blocked with scope: "group" until t=180s.
  const gA61 = await fl.replyQueue({ action: 'next', groups: ['khaolakcommunity', '984508081894004'] }, atSec(61));
  assert.equal(gA61.wait, 'gap');
  assert.equal(gA61.scope, 'group');
  assert.equal(gA61.retryAt, atSec(180).toISOString());

  // At t=61s: unfiltered next ALSO skips cooling-down Group A and immediately claims Group B (phuket)!
  const gB61 = await fl.replyQueue({ action: 'next' }, atSec(61));
  assert.ok(gB61.lead);
  assert.equal(gB61.lead.id, (await lead(3)).id);
  await fl.replyQueue({ action: 'posted', id: gB61.lead.id }, atSec(61));

  // At t=181s (120s after Group B, 181s after Group A): Group A alias lead 2 is now unblocked and claimed!
  const gA181 = await fl.replyQueue({ action: 'next', groups: ['khaolakcommunity', '984508081894004'] }, atSec(181));
  assert.ok(gA181.lead);
  assert.equal(gA181.lead.id, (await lead(2)).id);
});

test('pre-approved lead skipped mid-claim returns approved: false on ready/status; release and auto_failed refresh Telegram lead card', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  env.FB_LEADS_AUTO_POST_ENABLED = 'true';
  await fl.queueLeads([
    { groupKey: 'phuket', postKey: '1000001', url: post(1).url.replace('thaitravel', 'phuket'), text: post(1).text, groupName: 'Phuket Travel' },
    { groupKey: 'phuket', postKey: '1000002', url: post(2).url.replace('thaitravel', 'phuket'), text: post(2).text, groupName: 'Phuket Travel' },
    { groupKey: 'phuket', postKey: '1000003', url: post(3).url.replace('thaitravel', 'phuket'), text: post(3).text, groupName: 'Phuket Travel' },
  ], now, { sort: null });
  await fl.processLeads({ draft: draftOf(), send: sender().send, now: () => now, batch: 3 });
  const l1 = await lead(1), l2 = await lead(2), l3 = await lead(3);

  // (a) Skip a pre-approved lead mid-claim (while Chrome is filling): clears post_approved_at/by and ready returns { status: "skipped", approved: false }.
  await fl.handleLeadPreApprove(l1.id, team, 'q_pre1', '-200', l1.link_message_id, now);
  const c1 = await fl.replyQueue({ action: 'next', id: l1.id }, now);
  assert.equal(c1.lead.preApproved, true);
  await fl.handleLeadCallback('skipped', l1.id, team, 'q_skip1', '-200', l1.link_message_id, at(1));
  const afterSkip = await lead(1);
  assert.equal(afterSkip.status, 'skipped');
  assert.equal(afterSkip.post_approved_at, null);
  assert.equal(afterSkip.post_approved_by, null);
  assert.deepEqual(await fl.replyQueue({ action: 'ready', id: l1.id }, at(1)), { status: 'skipped', approved: false });
  assert.deepEqual(await fl.replyQueue({ action: 'status', id: l1.id }, at(1)), { status: 'skipped', approved: false });

  // (b) release on a pre-approved lead refreshes link_message_id back to ✅ อนุมัติส่ง (fl_pre) without อนุมัติรอส่ง.
  await fl.handleLeadPreApprove(l2.id, team, 'q_pre2', '-200', l2.link_message_id, at(2));
  await fl.replyQueue({ action: 'next', id: l2.id }, at(2));
  tgCalls.length = 0;
  assert.deepEqual(await fl.replyQueue({ action: 'release', id: l2.id }, at(3)), { done: 'released' });
  const relCardEdit = edits().find((e) => e.body.message_id === l2.link_message_id);
  assert.ok(relCardEdit, 'release edits link_message_id when pre-approval is cleared');
  assert.doesNotMatch(relCardEdit.body.text, /อนุมัติรอส่ง/);
  assert.equal(relCardEdit.body.reply_markup.inline_keyboard[0][0].text, '✅ อนุมัติส่ง');
  assert.equal(relCardEdit.body.reply_markup.inline_keyboard[0][0].callback_data, `fl_pre:${l2.id}`);

  // (c) auto_failed on a pre-approved lead also refreshes link_message_id back to ✅ อนุมัติส่ง (fl_pre).
  await fl.handleLeadPreApprove(l3.id, team, 'q_pre3', '-200', l3.link_message_id, at(4));
  await fl.replyQueue({ action: 'next', id: l3.id }, at(4));
  await fl.replyQueue({ action: 'ready', id: l3.id }, at(4));
  tgCalls.length = 0;
  assert.deepEqual(await fl.replyQueue({ action: 'auto_failed', id: l3.id }, at(5)), { done: 'failed' });
  const failCardEdit = edits().find((e) => e.body.message_id === l3.link_message_id);
  assert.ok(failCardEdit, 'auto_failed edits link_message_id when pre-approval is cleared');
  assert.doesNotMatch(failCardEdit.body.text, /อนุมัติรอส่ง/);
  assert.equal(failCardEdit.body.reply_markup.inline_keyboard[0][0].text, '✅ อนุมัติส่ง');
  assert.equal(failCardEdit.body.reply_markup.inline_keyboard[0][0].callback_data, `fl_pre:${l3.id}`);
});

test('non-travel posts skip cleanly as not_travel across Layer 1 and Layer 2 while tourist classes and transport asks still queue', async () => {
  const drummingText = 'Hello everyone! Looking for any drumming classes or drumming teacher here on the island, for 1-2 weekly lessons. Thank you';
  const sortCalls = [];
  const sort = async (text) => {
    sortCalls.push(text);
    if (/knitting circle/i.test(text)) {
      return { routed: routedOf({ topic: 'island-knitting-circle', kind: 'other', replyType: 'info' }), skipReason: 'not_travel' };
    }
    return { routed: routedOf({ topic: 'travel-lead', kind: 'travel', replyType: 'info' }), skipReason: '' };
  };

  const res = await fl.queueLeads([
    { groupKey: 'phangan', postKey: '1000001', url: post(1).url, text: drummingText, groupName: 'Koh Phangan Community' },
    { groupKey: 'phangan', postKey: '1000002', url: post(2).url, text: 'Looking for a reliable plumber or AC repair technician on the island', groupName: 'Koh Phangan Community' },
    { groupKey: 'phangan', postKey: '1000003', url: post(3).url, text: 'Anyone know a local knitting circle meetup on the island?', groupName: 'Koh Phangan Community' },
    { groupKey: 'phangan', postKey: '1000004', url: post(4).url, text: 'Looking for a great Thai cooking class in Koh Phangan, any recommendations?', groupName: 'Koh Phangan Community' },
    { groupKey: 'phangan', postKey: '1000005', url: post(5).url, text: 'Best Muay Thai camp or scuba diving PADI lessons on the island?', groupName: 'Koh Phangan Community' },
    { groupKey: 'phangan', postKey: '1000006', url: post(6).url, text: 'Need a driver to take my kids to drumming class every Tuesday', groupName: 'Koh Phangan Community' },
  ], now, { sort });

  assert.deepEqual(res, { accepted: 6, duplicates: 0, skipped: 3 });
  // Layer 1 skipped posts 1 and 2 before AI sorter was ever called.
  assert.equal(sortCalls.some((t) => /drumming classes|plumber/i.test(t)), false, 'Layer 1 non-travel posts spend zero AI tokens');
  assert.deepEqual([(await lead(1)).status, (await lead(1)).skip_reason], ['not_lead', 'not_travel']);
  assert.deepEqual([(await lead(2)).status, (await lead(2)).skip_reason], ['not_lead', 'not_travel']);
  // Layer 2 AI sorter skipped post 3 as not_travel.
  assert.deepEqual([(await lead(3)).status, (await lead(3)).skip_reason], ['not_lead', 'not_travel']);
  // Tourist activities and transport asks still queued.
  assert.equal((await lead(4)).status, 'queued');
  assert.equal((await lead(5)).status, 'queued');
  assert.equal((await lead(6)).status, 'queued');

  // Also verify processLeads closes a previously queued post if drafting returns skipReason: 'not_travel' (no Telegram sent).
  await fl.queueLeads([{ groupKey: 'phangan', postKey: '1000007', url: post(7).url, text: 'Anyone know a local pottery club on the island?', groupName: 'Koh Phangan Community' }], now, { sort: null });
  assert.equal((await lead(7)).status, 'queued');
  const s = sender();
  const draftedTexts = [];
  await fl.processLeads({
    draft: async (t) => {
      draftedTexts.push(t);
      if (/pottery club/i.test(t)) return draftOf({ replyType: 'info', skipReason: 'not_travel', parts: [] })(t);
      return draftOf()(t);
    },
    send: s.send,
    now: () => now,
    batch: 10,
  });
  assert.equal(draftedTexts.some((t) => /drumming classes|plumber|knitting circle/i.test(t)), false);
  assert.deepEqual([(await lead(7)).status, (await lead(7)).skip_reason], ['not_lead', 'not_travel']);
  assert.equal(s.sent.length, 6, 'only the 3 real travel/transport leads sent (2 messages each)');
});

test('lifestyle story posts skip at backend pre-screen as lifestyle_story with 0 AI sorter calls while real leads still queue', async () => {
  const bodellsPost = [
    '🌍❤️ THE ROUND THE WORLD ADVENTURE CONTINUES! 🇹🇭',
    "Tomorrow we're off to our next destination... KOH LANTA! 🏝️",
    "After exploring the beautiful island of Koh Lipe, it's time to pack up and head to our next stop as our family adventure around the world continues.",
    "New places, new experiences, beautiful beaches and memories we'll never forget. 😍",
    "We're loving exploring Thailand and can't wait to see what Koh Lanta has in store for us!",
    "Koh Lanta, we're on our way! 🌴🇹🇭",
    "Who's been? What should we add to our bucket list?",
    '#RoundTheWorld #KohLanta #FamilyAdventure #TheBodells #TravellingTheWorld',
  ].join('\n');

  const sortCalls = [];
  const sort = async (text) => {
    sortCalls.push(text);
    return { routed: { language: 'en', kind: 'transport', replyType: 'sales', topic: 'koh-lanta-driver', question: 'Private driver on Koh Lanta', timeSensitive: false, route: null, advert: false, postType: 'request', inThailand: 'yes', area: 'Koh Lanta' }, skipReason: '' };
  };

  const res = await fl.queueLeads([
    { groupKey: 'kohlanta', postKey: '1000001', url: post(1).url, text: bodellsPost, groupName: 'Koh Lanta Travel' },
    { groupKey: 'kohlanta', postKey: '1000002', url: post(2).url, text: 'บันทึกการเดินทางวันที่ 4 ที่เกาะลันตา สวยมาก ใครเคยไปบ้าง #เกาะลันตา', groupName: 'Koh Lanta Travel' },
    { groupKey: 'kohlanta', postKey: '1000003', url: post(3).url, text: 'Family of 4 heading from Koh Lipe to Koh Lanta tomorrow — how do we get from the pier to our hotel or recommend a reliable private driver?', groupName: 'Koh Lanta Travel' },
    { groupKey: 'kohlanta', postKey: '1000004', url: post(4).url, text: 'Planning 5 days in Koh Lanta next week, where is the best family area to stay and how do we get from Krabi Airport?', groupName: 'Koh Lanta Travel' },
  ], now, { sort });

  assert.deepEqual(res, { accepted: 4, duplicates: 0, skipped: 2 });
  assert.equal(sortCalls.length, 2, 'lifestyle stories spend 0 AI sorter calls');
  assert.equal(sortCalls.some((t) => /ROUND THE WORLD|บันทึกการเดินทาง/i.test(t)), false);
  assert.deepEqual([(await lead(1)).status, (await lead(1)).skip_reason], ['not_lead', 'lifestyle_story']);
  assert.deepEqual([(await lead(2)).status, (await lead(2)).skip_reason], ['not_lead', 'lifestyle_story']);
  assert.equal((await lead(3)).status, 'queued');
  assert.equal((await lead(4)).status, 'queued');
});

test('draftLead passes per-group recentArchetypes, persists telemetry columns, and marks price-guard hits unreliable', async () => {
  await fl.queueLeads([
    { groupKey: 'phuket', postKey: '1000001', url: post(1).url, text: post(1).text, groupName: 'Phuket' },
    { groupKey: 'pattaya', postKey: '1000002', url: post(2).url, text: post(2).text, groupName: 'Pattaya' },
    { groupKey: 'phuket', postKey: '1000003', url: post(3).url, text: post(3).text, groupName: 'Phuket' },
    { groupKey: 'phuket', postKey: '1000004', url: post(4).url, text: post(4).text, groupName: 'Phuket' },
  ], now);
  await db.prepare("UPDATE fb_leads SET status='posted',comment='older phuket',comment_archetype='quick_punch',created_at='2026-11-01T00:00:00Z' WHERE post_key='1000001'").run();
  await db.prepare("UPDATE fb_leads SET status='posted',comment='other group',comment_archetype='itinerary',created_at='2026-11-02T00:00:00Z' WHERE post_key='1000002'").run();

  const seenArchetypes = [];
  let idx = 0;
  const s = sender();
  await fl.processLeads({
    draft: async (text, options) => {
      seenArchetypes.push(options.recentArchetypes);
      if (idx++ === 0) {
        return draftOf({
          archetype: 'insider_tip',
          hasPrice: true,
          wordCount: 68,
          priceGuardTriggered: false,
          unverifiedPrices: [],
          factCount: 0,
          searched: false,
        })(text);
      }
      return draftOf({
        archetype: 'empathetic_relief',
        hasPrice: false,
        wordCount: 54,
        priceGuardTriggered: true,
        unverifiedPrices: [1800],
        factCount: 0,
        searched: false,
      })(text);
    },
    send: s.send,
    now: () => now,
    batch: 5,
  });

  // First queued Phuket lead sees ['quick_punch'] (not Pattaya's 'itinerary'); second sees ['insider_tip', 'quick_punch'] or ['quick_punch', 'insider_tip'].
  assert.deepEqual(seenArchetypes[0], ['quick_punch']);
  assert.equal(seenArchetypes[1].includes('insider_tip'), true);
  assert.equal(seenArchetypes[1].includes('itinerary'), false);

  const row3 = await lead(3);
  assert.deepEqual([row3.comment_archetype, row3.comment_has_price, row3.comment_word_count, row3.price_guard_hit, row3.reliable], ['insider_tip', 1, 68, 0, 1]);

  const row4 = await lead(4);
  assert.deepEqual([row4.comment_archetype, row4.comment_has_price, row4.comment_word_count, row4.price_guard_hit, row4.reliable], ['empathetic_relief', 0, 54, 1, 0]);
  assert.match(s.sent[3].text, /⚠️ Not ready to post: comment contained an unverified THB price/);
});

test('Phase 2 & 3: draftLead passes 2D history + theory stats, persists psychology_theory/selection_mode, and fl_angle rerolls both Telegram messages with auth/state guards', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  env.FB_LEADS_AUTO_POST_ENABLED = 'true';
  await fl.queueLeads([
    { groupKey: 'phuket', postKey: '1000001', url: post(1).url, text: post(1).text, groupName: 'Phuket' },
    { groupKey: 'pattaya', postKey: '1000002', url: post(2).url, text: post(2).text, groupName: 'Pattaya' },
    { groupKey: 'phuket', postKey: '1000003', url: post(3).url, text: post(3).text, groupName: 'Phuket' },
  ], now, { sort: null });

  const l1 = await lead(1), l2 = await lead(2);
  await db.prepare("UPDATE fb_leads SET status='posted',comment='phuket older',comment_archetype='quick_punch',psychology_theory='loss_aversion',created_at='2026-11-01T00:00:00Z' WHERE id=?").bind(l1.id).run();
  await db.prepare("UPDATE fb_leads SET status='posted',comment='pattaya older',comment_archetype='insider_tip',psychology_theory='local_authority',created_at='2026-11-02T00:00:00Z' WHERE id=?").bind(l2.id).run();
  await db.prepare("INSERT INTO fb_lead_followups(lead_id,reply_hash,reply_snippet,created_at) VALUES(?,'fh1','How much?',?)").bind(l1.id, now.toISOString()).run();

  const seenOpts = [];
  const s = sender();
  await fl.processLeads({
    draft: async (text, options) => {
      seenOpts.push(options);
      return draftOf({
        id: 'draft-orig-1',
        archetype: 'insider_tip',
        psychologyTheory: 'autonomy_contrast',
        selectionMode: 'mood_rotation',
        parts: ['Original angle comment', '<b>Check before posting</b> · Sales (wants to hire) · Style: Insider Tip · Theory: Autonomy Contrast · Mood: Price-minded'],
      })(text);
    },
    send: s.send,
    now: () => now,
    batch: 5,
  });

  // 2D history + group/global theory stats passed accurately into draftForPost.
  assert.deepEqual(seenOpts[0].recentTheories, ['loss_aversion']);
  assert.deepEqual(seenOpts[0].recentPairs, [{ theory: 'loss_aversion', archetype: 'quick_punch' }]);
  assert.deepEqual(seenOpts[0].groupTheoryStats, { loss_aversion: { posted: 1, followups: 1 } });
  assert.deepEqual(seenOpts[0].globalTheoryStats, {
    loss_aversion: { posted: 1, followups: 1 },
    local_authority: { posted: 1, followups: 0 },
  });

  const l3 = await lead(3);
  assert.equal(l3.psychology_theory, 'autonomy_contrast');
  assert.equal(l3.selection_mode, 'mood_rotation');

  // Non-team member refused on fl_angle.
  tgCalls.length = 0;
  await fl.handleLeadRerollAngle(l3.id, { name: 'Stranger', telegramUserId: '99', isTeam: false }, 'qa0', '-200', l3.link_message_id, now);
  assert.match(answers().at(-1), /เฉพาะทีม Waydidi/);

  // Valid team reroll updates fb_leads (selection_mode='reroll'), passes excludeTheories + preloadedFacts (0 searches), and edits BOTH Telegram messages.
  tgCalls.length = 0;
  let rerollOpts = null;
  await fl.handleLeadRerollAngle(l3.id, team, 'qa1', '-200', l3.link_message_id, at(1), {
    draft: async (text, options) => {
      rerollOpts = options;
      return draftOf({
        id: 'draft-reroll-2',
        archetype: 'quick_punch',
        psychologyTheory: 'cognitive_ease',
        selectionMode: 'reroll',
        parts: ['Rerolled crisp cognitive ease comment', '<b>Check before posting</b> · Sales (wants to hire) · Style: Quick Punch · Theory: Cognitive Ease · Mood: Price-minded'],
      })(text);
    },
  });
  assert.equal(rerollOpts.maxSearches, 0);
  assert.equal(rerollOpts.forceReroll, true);
  assert.deepEqual(rerollOpts.excludeTheories, ['autonomy_contrast']);
  assert.ok(rerollOpts.preloadedFacts);

  const l3After = await lead(3);
  assert.equal(l3After.comment, 'Rerolled crisp cognitive ease comment');
  assert.equal(l3After.psychology_theory, 'cognitive_ease');
  assert.equal(l3After.selection_mode, 'reroll');
  assert.equal(l3After.comment_archetype, 'quick_punch');
  assert.equal(l3After.draft_id, 'draft-reroll-2');
  const edited = edits();
  assert.equal(edited.length, 2, 'edits both comment_message_id and link_message_id');
  assert.equal(edited[0].body.message_id, l3.comment_message_id);
  assert.equal(edited[0].body.text, 'Rerolled crisp cognitive ease comment');
  assert.equal(edited[1].body.message_id, l3.link_message_id);
  assert.match(edited[1].body.text, /Theory: Cognitive Ease/);

  // Pre-approved lead hides 🎲 Try another angle button AND refuses fl_angle.
  tgCalls.length = 0;
  await fl.handleLeadPreApprove(l3.id, team, 'qp-a', '-200', l3.link_message_id, at(2));
  const preCard = edits().at(-1).body;
  assert.ok(!JSON.stringify(preCard.reply_markup).includes('fl_angle:'), 'pre-approved lead hides angle reroll button');
  tgCalls.length = 0;
  await fl.handleLeadRerollAngle(l3.id, team, 'qa2', '-200', l3.link_message_id, at(2));
  assert.match(answers().at(-1), /อนุมัติรอส่งแล้ว/);

  // Unapprove restores button; claiming in Chrome refuses fl_angle.
  tgCalls.length = 0;
  await fl.handleLeadUnapprove(l3.id, team, 'qu-a', '-200', l3.link_message_id, at(3));
  assert.ok(JSON.stringify(edits().at(-1).body.reply_markup).includes(`fl_angle:${l3.id}`));
  await db.prepare('UPDATE fb_leads SET reply_claimed_at=? WHERE id=?').bind(at(3).toISOString(), l3.id).run();
  tgCalls.length = 0;
  await fl.handleLeadRerollAngle(l3.id, team, 'qa3', '-200', l3.link_message_id, at(3));
  assert.match(answers().at(-1), /Chrome กำลังเปิดโพสต์นี้อยู่แล้ว/);

  // Already marked lead refuses fl_angle.
  await db.prepare("UPDATE fb_leads SET status='posted', marked_by='Ann', reply_claimed_at=NULL WHERE id=?").bind(l3.id).run();
  tgCalls.length = 0;
  await fl.handleLeadRerollAngle(l3.id, team, 'qa4', '-200', l3.link_message_id, at(4));
  assert.match(answers().at(-1), /ถูกทำเครื่องหมาย posted/);
});

test('cleanupQueuedSignoffs cleans drafted/sent rows idempotently without touching posted/skipped or sales CTAs, and replyQueue sanitizes at output boundary', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  await fl.queueLeads([
    { groupKey: 'g', postKey: '1000001', url: post(1).url, text: post(1).text, groupName: 'G' },
    { groupKey: 'g', postKey: '1000002', url: post(2).url, text: post(2).text, groupName: 'G' },
    { groupKey: 'g', postKey: '1000003', url: post(3).url, text: post(3).text, groupName: 'G' },
    { groupKey: 'g', postKey: '1000004', url: post(4).url, text: post(4).text, groupName: 'G' },
    { groupKey: 'g', postKey: '1000005', url: post(5).url, text: post(5).text, groupName: 'G' },
  ], now, { sort: null });

  const oldTs = '2026-11-01T00:00:00.000Z';
  const draftedLegacy = 'Karon Beach is calmer for families.\n\nMore honest Thailand route tips and local travel notes at Waydidi Travel.';
  const sentSimilar = 'Take the morning ferry before 10am. Check out Waydidi Travel for more local Thailand tips!';
  const postedLegacy = 'Kata is great.\n\nFor more real local Thailand tips and easy route ideas, check out Waydidi Travel.';
  const skippedLegacy = 'Ao Nang has boats.\n\nAlways happy to share local Thailand shortcuts like this over at Waydidi Travel.';
  const sentSales = 'Private van takes 2 hours.\n\nCheck out Waydidi Travel on WhatsApp +66 63 206 4884 or https://waydidi.com for fixed rates.';

  await db.prepare("UPDATE fb_leads SET status='drafted',reliable=1,comment=?,comment_word_count=99,updated_at=? WHERE post_key='1000001'").bind(draftedLegacy, oldTs).run();
  await db.prepare("UPDATE fb_leads SET status='sent',reliable=1,comment=?,comment_word_count=99,updated_at=? WHERE post_key='1000002'").bind(sentSimilar, oldTs).run();
  await db.prepare("UPDATE fb_leads SET status='posted',reliable=1,comment=?,comment_word_count=99,updated_at=? WHERE post_key='1000003'").bind(postedLegacy, oldTs).run();
  await db.prepare("UPDATE fb_leads SET status='skipped',reliable=1,comment=?,comment_word_count=99,updated_at=? WHERE post_key='1000004'").bind(skippedLegacy, oldTs).run();
  await db.prepare("UPDATE fb_leads SET status='sent',reliable=1,comment=?,comment_word_count=17,updated_at=? WHERE post_key='1000005'").bind(sentSales, oldTs).run();

  const first = await fl.cleanupQueuedSignoffs(now);
  assert.deepEqual(first, { scanned: 3, cleaned: 2 });

  const r1 = await lead(1);
  assert.equal(r1.comment, 'Karon Beach is calmer for families.');
  assert.equal(r1.comment_word_count, 6);
  assert.equal(r1.updated_at, now.toISOString());

  const r2 = await lead(2);
  assert.equal(r2.comment, 'Take the morning ferry before 10am.');
  assert.equal(r2.comment_word_count, 6);
  assert.equal(r2.updated_at, now.toISOString());

  // Posted, skipped, and sales WhatsApp/waydidi.com rows are completely untouched.
  assert.equal((await lead(3)).comment, postedLegacy);
  assert.equal((await lead(4)).comment, skippedLegacy);
  assert.equal((await lead(5)).comment, sentSales);
  assert.equal((await lead(5)).updated_at, oldTs);

  // Idempotent on second run.
  const second = await fl.cleanupQueuedSignoffs(at(1));
  assert.equal(second.cleaned, 0);

  // Output boundary in replyQueue() also cleans any signoff/em-dash before handing to Chrome.
  await db.prepare("UPDATE fb_leads SET comment=? WHERE post_key='1000002'").bind('Take the ferry — it is smooth.\n\nMore honest Thailand route tips and local travel notes at Waydidi Travel.').run();
  const claimed = await fl.replyQueue({ action: 'next', id: r2.id }, at(2));
  assert.equal(claimed.lead.comment, 'Take the ferry, it is smooth.');
  assert.equal(claimed.lead.reliable, true);
});

test('draftLead and handleLeadRerollAngle pass groupKey so travelthailandgroup transfer leads get https://waydidi.com + WhatsApp while other groups do not', async () => {
  const ph = await vite.ssrLoadModule('/lib/telegram/post-helper.ts');
  const transferRouted = routedOf({
    kind: 'transport',
    replyType: 'sales',
    topic: 'bkk-pattaya-private-transfer',
    question: 'Private transfer from BKK airport to Pattaya',
    route: { pickup: 'BKK', dropoff: 'Pattaya', passengers: 2, bags: 2 },
    mood: 'price',
  });
  const fakeClient = {
    create: async () => ({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify({ comment: 'Private door-to-door transfer takes about 2 hours with tolls included.' }) }],
    }),
  };

  await fl.queueLeads([
    {
      groupKey: 'travelthailandgroup',
      postKey: '1000001',
      url: 'https://www.facebook.com/groups/travelthailandgroup/posts/1000001/',
      text: 'Need a private transfer from BKK airport to Pattaya for 2 people',
      groupName: 'Travel Thailand Group',
    },
    {
      groupKey: 'thaitravel',
      postKey: '1000002',
      url: 'https://www.facebook.com/groups/thaitravel/posts/1000002/',
      text: 'Need a private transfer from BKK airport to Hua Hin for 2 people',
      groupName: 'Thai Travel',
    },
  ], now, {
    sort: async () => ({ routed: transferRouted, skipReason: '' }),
  });

  const seenGroupKeys = [];
  const s = sender();
  await fl.processLeads({
    draft: async (text, options) => {
      seenGroupKeys.push(options.groupKey);
      return ph.draftForPost(text, { client: fakeClient, now: () => now }, options);
    },
    send: s.send,
    now: () => now,
    batch: 5,
  });

  assert.deepEqual(seenGroupKeys.slice().sort(), ['thaitravel', 'travelthailandgroup']);
  const ttLead = await lead(1);
  const otherLead = await lead(2);
  assert.match(ttLead.comment, /https:\/\/waydidi\.com/);
  assert.match(ttLead.comment, /WhatsApp \+66 63 206 4884/);
  assert.doesNotMatch(otherLead.comment, /waydidi\.com/i);
  assert.match(otherLead.comment, /WhatsApp \+66 63 206 4884/);

  // Reroll in travelthailandgroup preserves groupKey and keeps https://waydidi.com + WhatsApp.
  let rerollGroupKey;
  tgCalls.length = 0;
  await fl.handleLeadRerollAngle(ttLead.id, team, 'q-cta-1', '-200', ttLead.link_message_id, at(1), {
    draft: async (text, options) => {
      rerollGroupKey = options.groupKey;
      return ph.draftForPost(text, { client: fakeClient, now: () => at(1) }, options);
    },
  });
  assert.equal(rerollGroupKey, 'travelthailandgroup');
  const ttAfter = await lead(1);
  assert.match(ttAfter.comment, /https:\/\/waydidi\.com/);
  assert.match(ttAfter.comment, /WhatsApp \+66 63 206 4884/);

  // Reroll in another group passes its groupKey and never adds https://waydidi.com.
  let otherRerollGroupKey;
  tgCalls.length = 0;
  await fl.handleLeadRerollAngle(otherLead.id, team, 'q-cta-2', '-200', otherLead.link_message_id, at(2), {
    draft: async (text, options) => {
      otherRerollGroupKey = options.groupKey;
      return ph.draftForPost(text, { client: fakeClient, now: () => at(2) }, options);
    },
  });
  assert.equal(otherRerollGroupKey, 'thaitravel');
  const otherAfter = await lead(2);
  assert.doesNotMatch(otherAfter.comment, /waydidi\.com/i);
  assert.match(otherAfter.comment, /WhatsApp \+66 63 206 4884/);
});

test('OR-rule pre-draft skips: group_admin and few_comments cost zero AI/Telegram; only few_comments promotes to queued once comments reach 2+', async () => {
  const sortCalls = [];
  const sort = async (text, groupName) => {
    sortCalls.push([text, groupName]);
    return /just chatting/i.test(text)
      ? { routed: routedOf({ replyType: 'social', postType: 'chat' }), skipReason: 'chat' }
      : { routed: routedOf({ replyType: 'sales', area: 'Pattaya' }), skipReason: '' };
  };
  const highIntentText = 'Need a van from Bangkok to Pattaya on 3 Jan for 6 people';

  // 1. Initial ingest with skip: group_admin and skip: few_comments -> not_lead, zero AI calls, zero Telegram messages.
  const first = await fl.queueLeads([
    { groupKey: 'thaitravel', postKey: '1000001', url: post(1).url, text: highIntentText, groupName: 'Thai Travel', skip: 'group_admin' },
    { groupKey: 'thaitravel', postKey: '1000002', url: post(2).url, text: highIntentText, groupName: 'Thai Travel', skip: 'few_comments' },
    { groupKey: 'thaitravel', postKey: '1000003', url: post(3).url, text: 'Just chatting — anyone around Phuket tonight?', groupName: 'Thai Travel', skip: 'few_comments' },
  ], now, { sort });
  assert.deepEqual(first, { accepted: 3, duplicates: 0, skipped: 3 });
  assert.equal(sortCalls.length, 0, 'skipped posts never call AI sorter');
  const s = sender();
  let draftCalls = 0;
  assert.deepEqual(await fl.processLeads({ draft: async (t) => { draftCalls++; return draftOf()(t); }, send: s.send, now: () => now }), { drafted: 0, sent: 0 });
  assert.equal(draftCalls, 0);
  assert.equal(s.sent.length, 0);
  assert.deepEqual([(await lead(1)).status, (await lead(1)).skip_reason, (await lead(1)).priority], ['not_lead', 'group_admin', 0]);
  assert.deepEqual([(await lead(2)).status, (await lead(2)).skip_reason, (await lead(2)).priority], ['not_lead', 'few_comments', 0]);

  // 2. Re-ingesting few_comments still with skip: few_comments stays not_lead with zero AI calls.
  const stillFew = await fl.queueLeads([
    { groupKey: 'thaitravel', postKey: '1000002', url: post(2).url, text: highIntentText, groupName: 'Thai Travel', skip: 'few_comments' },
  ], at(5), { sort });
  assert.deepEqual(stillFew, { accepted: 0, duplicates: 1, skipped: 0 });
  assert.equal(sortCalls.length, 0);

  // 3. Re-ingesting group_admin WITHOUT skip stays not_lead with zero AI calls.
  const retryAdmin = await fl.queueLeads([
    { groupKey: 'thaitravel', postKey: '1000001', url: post(1).url, text: highIntentText, groupName: 'Thai Travel' },
  ], at(10), { sort });
  assert.deepEqual(retryAdmin, { accepted: 0, duplicates: 1, skipped: 0 });
  assert.equal(sortCalls.length, 0);
  assert.deepEqual([(await lead(1)).status, (await lead(1)).skip_reason], ['not_lead', 'group_admin']);

  // 4. Re-ingesting few_comments WITHOUT skip runs AI sorter and promotes real lead to queued with priority + routed_json;
  //    a post the AI rejects as chat records its true skip_reason ('chat') so future re-ingests never repeat AI sort.
  const promoted = await fl.queueLeads([
    { groupKey: 'thaitravel', postKey: '1000002', url: post(2).url, text: highIntentText, groupName: 'Thai Travel' },
    { groupKey: 'thaitravel', postKey: '1000003', url: post(3).url, text: 'Just chatting — anyone around Phuket tonight?', groupName: 'Thai Travel' },
  ], at(15), { sort });
  assert.equal(sortCalls.length, 2, 'promotable few_comments posts are sorted by AI');
  assert.deepEqual(promoted, { accepted: 2, duplicates: 0, skipped: 1 });

  const l2 = await lead(2);
  assert.equal(l2.status, 'queued');
  assert.equal(l2.skip_reason, null);
  assert.ok(l2.priority > 0, `expected non-zero priority, got ${l2.priority}`);
  assert.equal(JSON.parse(l2.routed_json).area, 'Pattaya');

  const l3 = await lead(3);
  assert.equal(l3.status, 'not_lead');
  assert.equal(l3.skip_reason, 'chat');

  // Re-ingesting the now-rejected post without skip must be a duplicate with zero repeat AI sorter calls.
  const repeatChat = await fl.queueLeads([
    { groupKey: 'thaitravel', postKey: '1000003', url: post(3).url, text: 'Just chatting — anyone around Phuket tonight?', groupName: 'Thai Travel' },
  ], at(16), { sort });
  assert.deepEqual(repeatChat, { accepted: 0, duplicates: 1, skipped: 0 });
  assert.equal(sortCalls.length, 2, 'no repeat AI sorter calls after true skip_reason is recorded');

  // 5. Promoted lead can now be drafted and delivered normally.
  assert.deepEqual(await fl.processLeads({ draft: async (t) => { draftCalls++; return draftOf()(t); }, send: s.send, now: () => at(16) }), { drafted: 1, sent: 1 });
  assert.equal(draftCalls, 1);
  assert.equal(s.sent.length, 2);
});

test('replyQueue action next explicitly returns reliable: true on claimed leads and never claims reliable=0 leads', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  await sentLeads(2);
  const l1 = await lead(1);
  const l2 = await lead(2);
  await db.prepare('UPDATE fb_leads SET reliable=0 WHERE id=?').bind(l2.id).run();

  const first = await fl.replyQueue({ action: 'next' }, now);
  assert.ok(first.lead);
  assert.equal(first.lead.id, l1.id);
  assert.equal(first.lead.reliable, true);

  // Explicit id claim on a reliable=0 lead must not return a lead.
  const unreliable = await fl.replyQueue({ action: 'next', id: l2.id }, now);
  assert.equal(unreliable.lead, undefined);
  assert.equal(unreliable.wait, 'empty');

  // Explicit id claim on a reliable=1 lead returns reliable: true.
  await fl.replyQueue({ action: 'release', id: l1.id }, now);
  const byId = await fl.replyQueue({ action: 'next', id: l1.id }, now);
  assert.ok(byId.lead);
  assert.equal(byId.lead.id, l1.id);
  assert.equal(byId.lead.reliable, true);
});

test('draftLead allows maxSearches: 2 and fails closed (reliable=0) on unverified time-sensitive leads across initial draft and fl_angle reroll', async () => {
  const tsRouted = routedOf({
    replyType: 'sales',
    kind: 'transport',
    topic: 'koh-chang-ferry-van',
    question: 'Koh Chang ferry times and van transfer',
    timeSensitive: true,
  });
  await fl.queueLeads(
    [{ groupKey: 'kohchang', postKey: '1000001', url: post(1).url, text: 'Need a van to Koh Chang ferry tomorrow, what time is the last boat?', groupName: 'Koh Chang' }],
    now,
    { sort: async () => ({ routed: tsRouted, skipReason: '' }) },
  );

  const seenOpts = [];
  const s = sender();
  await fl.processLeads({
    draft: async (text, options) => {
      seenOpts.push(options);
      return draftOf({
        id: 'ts-draft-1',
        replyType: 'sales',
        factCount: 0,
        searched: true,
        timeSensitive: true,
      })(text);
    },
    send: s.send,
    now: () => now,
  });

  assert.equal(seenOpts[0].maxSearches, 2, 'draftLead raises maxSearches to 2');
  assert.equal(seenOpts[0].noSearchForBookings, true);
  const row = await lead(1);
  assert.equal(row.reliable, 0, 'time-sensitive lead with 0 verified facts must fail closed');
  assert.match(s.sent[1].text, /⚠️ Not ready to post: time-sensitive question has no verified web facts/);

  // Rerolling an unverified time-sensitive draft keeps reliable = 0 (cannot accidentally become reliable = 1).
  tgCalls.length = 0;
  await fl.handleLeadRerollAngle(row.id, team, 'qa-ts', '-200', row.link_message_id, at(1), {
    draft: async (text) => draftOf({
      id: 'ts-draft-2',
      replyType: 'sales',
      factCount: 0,
      searched: false,
      timeSensitive: true,
      parts: ['Rerolled time-sensitive comment', '<b>Check before posting</b> · Sales (wants to hire)'],
    })(text),
  });
  const afterReroll = await lead(1);
  assert.equal(afterReroll.reliable, 0, 'reroll must keep unverified time-sensitive lead reliable=0');
  assert.match(afterReroll.details_html, /time-sensitive question has no verified web facts/);
});

test('replyQueue action next cleans legacy Markdown stored in fb_leads.comment at the output boundary', async () => {
  env.FB_LEADS_REPLY_QUEUE_ENABLED = 'true';
  await sentLeads(1);
  const row = await lead(1);
  const legacyMarkdown = [
    '**Head into Phuket Town for your wait, not the airport.** The Sino-Portuguese streets are 45 mins away.',
    '',
    '* Grab coffee on *Thalang Road*',
    '* Budget 2 * 3 = 6 hours total',
    '',
    'Drop your arrival date here or message WhatsApp +66 63 206 4884.',
  ].join('\n');
  await db.prepare('UPDATE fb_leads SET comment=? WHERE id=?').bind(legacyMarkdown, row.id).run();

  const claimed = await fl.replyQueue({ action: 'next' }, now);
  assert.ok(claimed.lead);
  assert.equal(
    claimed.lead.comment,
    [
      'Head into Phuket Town for your wait, not the airport. The Sino-Portuguese streets are 45 mins away.',
      '',
      '- Grab coffee on Thalang Road',
      '- Budget 2 * 3 = 6 hours total',
      '',
      'Drop your arrival date here or message WhatsApp +66 63 206 4884.',
    ].join('\n'),
  );
  assert.doesNotMatch(claimed.lead.comment, /\*\*/);
});
