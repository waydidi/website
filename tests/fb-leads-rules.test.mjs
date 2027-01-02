import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
// Facebook group leads: reading collector input, the off switch, the daily limit and when a draft is ready to post.
const root = fileURLToPath(new URL('..', import.meta.url));
const vite = await createServer({ root, configFile: false, appType: 'custom', resolve: { alias: { '@': root } }, server: { middlewareMode: true } });
after(() => vite.close());
const r = await vite.ssrLoadModule('/lib/fb-leads-rules.ts');
const token = 'x'.repeat(32);

test('off unless enabled, with a long token and a Comment group', () => {
  assert.equal(r.leadsEnabled({}), false);
  assert.equal(r.leadsEnabled({ FB_LEADS_ENABLED: 'true', FB_LEADS_INGEST_TOKEN: token }), false, 'no Comment group');
  assert.equal(r.leadsEnabled({ FB_LEADS_ENABLED: 'true', FB_LEADS_INGEST_TOKEN: 'short', TELEGRAM_COMMENT_CHAT_ID: '-1' }), false, 'token too short');
  assert.equal(r.leadsEnabled({ FB_LEADS_ENABLED: '1', FB_LEADS_INGEST_TOKEN: token, TELEGRAM_COMMENT_CHAT_ID: '-1' }), false, 'only "true" turns it on');
  assert.equal(r.leadsEnabled({ FB_LEADS_ENABLED: 'TRUE ', FB_LEADS_INGEST_TOKEN: token, TELEGRAM_COMMENT_CHAT_ID: '-1' }), true);
});

test('group post links: the three Facebook shapes become one clean link; anything else is refused', () => {
  assert.deepEqual(r.parsePostUrl('https://www.facebook.com/groups/thailandtravel/posts/1234567890/?__cft__[0]=AZ&__tn__=R'),
    { groupKey: 'thailandtravel', postKey: '1234567890', url: 'https://www.facebook.com/groups/thailandtravel/posts/1234567890/' });
  assert.equal(r.parsePostUrl('https://m.facebook.com/groups/123456/permalink/9876543210/').url, 'https://www.facebook.com/groups/123456/posts/9876543210/');
  assert.equal(r.parsePostUrl('https://web.facebook.com/groups/123456/?multi_permalinks=55555555,66666666').postKey, '55555555');
  assert.equal(r.parsePostUrl('https://www.facebook.com/groups/g1/posts/pfbid02abcDEF123456789xyz/').postKey, 'pfbid02abcDEF123456789xyz');
  for (const bad of ['http://www.facebook.com/groups/g/posts/1234567/', 'https://facebook.evil.com/groups/g/posts/1234567/', 'https://www.facebook.com/someone/posts/1234567/',
    'https://www.facebook.com/groups/g/', 'https://www.facebook.com/groups/g/posts/abc/', 'https://user:pw@www.facebook.com/groups/g/posts/1234567/', 'not a url', 42, null])
    assert.equal(r.parsePostUrl(bad), null, String(bad));
});

test('collector body: valid posts are kept, bad ones refused with a reason, limits enforced', () => {
  assert.ok('error' in r.readIngest(null));
  assert.ok('error' in r.readIngest({ posts: [] }));
  assert.ok('error' in r.readIngest({ posts: Array.from({ length: 26 }, () => ({})) }));
  const url = 'https://www.facebook.com/groups/g1/posts/1234567/';
  const out = r.readIngest({ posts: [
    { url, text: '  Need a van from BKK to Pattaya \u0000 for 6 people  ', groupName: '  Thailand   Travel  ' },
    { url, text: 'same post again' },
    { url: 'https://example.com/x', text: 'hello there' },
    { url: 'https://www.facebook.com/groups/g1/posts/7654321/', text: ' ' },
    { url: 'https://www.facebook.com/groups/g2/posts/7654321/', text: 'x'.repeat(5000) },
  ] });
  assert.equal(out.posts.length, 2);
  assert.equal(out.posts[0].text, 'Need a van from BKK to Pattaya  for 6 people');
  assert.equal(out.posts[0].groupName, 'Thailand Travel');
  assert.equal(out.posts[1].groupName, 'g2', 'the group key when no name is given');
  assert.equal(out.posts[1].text.length, r.MAX_TEXT);
  assert.deepEqual(out.rejected.map((x) => x.index), [1, 2, 3]);
  assert.ok(out.rejected.every((x) => !/van|hello/.test(x.reason)), 'reasons never repeat the post text');
});

test('which posts are leads, and when a draft is ready to post', () => {
  assert.deepEqual(['sales', 'adjacent', 'info', 'social'].map(r.isLead), [true, true, true, false]);
  assert.deepEqual(r.reliability({ factCount: 2, stale: false }), { reliable: true });
  assert.equal(r.reliability({ factCount: 0, stale: false }).reliable, false);
  assert.match(r.reliability({ factCount: 3, stale: true }).reason, /over 30 days old/);
  // Non-time-sensitive booking request answered without a web search has no facts to check: ready.
  assert.deepEqual(r.reliability({ factCount: 0, stale: false, replyType: 'sales', searched: false, timeSensitive: false }), { reliable: true });
  assert.deepEqual(r.reliability({ factCount: 0, stale: false, replyType: 'sales', searched: false }), { reliable: true });
  assert.equal(r.reliability({ factCount: 0, stale: false, replyType: 'sales', searched: true }).reliable, false);
  assert.equal(r.reliability({ factCount: 0, stale: false, replyType: 'info', searched: false }).reliable, false);
  // Time-sensitive posts MUST fail closed when factCount === 0, even for sales with searched === false.
  const tsSales = r.reliability({ factCount: 0, stale: false, replyType: 'sales', searched: false, timeSensitive: true });
  assert.equal(tsSales.reliable, false);
  assert.match(tsSales.reason, /time-sensitive question has no verified web facts/);
  const tsInfo = r.reliability({ factCount: 0, stale: false, replyType: 'info', searched: true, timeSensitive: true });
  assert.equal(tsInfo.reliable, false);
  assert.match(tsInfo.reason, /time-sensitive question has no verified web facts/);
  assert.deepEqual(r.reliability({ factCount: 1, stale: false, replyType: 'sales', searched: true, timeSensitive: true }), { reliable: true });
});

test('which posts ask for something: questions and travel words pass, plain sharing does not',()=>{
  for(const yes of ['Anyone know a good driver?','Need a van from BKK to Pattaya for 6','How much is a taxi to Ayutthaya','แนะนำที่พักเกาะช้างหน่อยค่ะ','มีรถรับส่งสนามบินไหม','请问有没有包车推荐','Best time to visit Chiang Mai ？'])assert.equal(r.looksLikeRequest(yes),true,yes);
  for(const no of ['Beautiful sunset at Kata beach today','Thank you all for the great trip, see you next year','Happy birthday to our admin'])assert.equal(r.looksLikeRequest(no),false,no);
});

test('adverts, promotions and long-stay searches are screened out; seekers and transport asks are kept',()=>{
  const reason=(t)=>{const x=r.screenPost(t);return x.queue?'queue':x.reason;};
  for(const t of ['Book now! Special price for private van Bangkok to Pattaya, contact us on WhatsApp','We offer private tours and airport transfers all over Thailand. DM us','โปรโมชั่นรถรับส่งสนามบิน ราคาพิเศษ ติดต่อสอบถามได้เลย','Airport transfer 1,200 baht, Line ID: @fasttaxi, call 081 234 5678','欢迎咨询 包车 特价'])assert.equal(reason(t),'promo',t);
  for(const t of ['Looking for a room or condo for 3 months in Chiang Mai, anyone?','Need a house to rent monthly near Phuket airport','ต้องการเช่าห้องระยะยาว 6 เดือน แถวพัทยา','求长租公寓 三个月 清迈'])assert.equal(reason(t),'long_stay',t);
  for(const t of ['Looking for a driver, I will pay 2000 baht, whatsapp me','Anyone recommend a tour company? Special occasion','Need a car and driver for 1 month, Chiang Mai to Pai and back','Need a van for 6 people, room for luggage?','Stay near the airport tonight, which hotel and how do I get to Pattaya?','ใครรู้จักคนขับรถรายเดือนบ้างไหมคะ'])assert.equal(reason(t),'queue',t);
  assert.equal(reason('Beautiful sunset at Kata beach today'),'no_request');
});

test('daily limit, Thailand day start, buttons', () => {
  assert.equal(r.dailyLimit(undefined), 80);
  assert.equal(r.dailyLimit('0'), 80);
  assert.equal(r.dailyLimit('120'), 120);
  assert.equal(r.dailyLimit('2.5'), 80);
  assert.equal(r.thaiDayStart(new Date('2026-11-06T16:59:00Z')), '2026-11-05T17:00:00.000Z');
  assert.equal(r.thaiDayStart(new Date('2026-11-06T17:00:00Z')), '2026-11-06T17:00:00.000Z');
  assert.deepEqual(r.parseLeadCallback('fl_posted:0123456789abcdef'), { action: 'posted', id: '0123456789abcdef' });
  assert.deepEqual(r.parseLeadCallback('fl_skip:0123456789abcdef'), { action: 'skipped', id: '0123456789abcdef' });
  for (const bad of ['fl_posted:xyz', 'fl_delete:0123456789abcdef', 'fl_posted:0123456789abcdef:1']) assert.equal(r.parseLeadCallback(bad), null);
  assert.equal(r.thaiStamp(new Date('2026-11-06T07:05:00Z')), '06/11/2026 14:05');
});

test('owner rule: contact details mean an advert; the Koh Chang villa post is dropped whole or cut off by See more', () => {
  const reason = (t) => { const x = r.screenPost(t); return x.queue ? 'queue' : x.reason; };
  // What the extension read (cut off by "See more"), and the full post with its contacts.
  const cut = '64C & 64D KOH CHANG POOL VILLAS\nLuxury Private Pool Villas for Yearly Rental\nสัมผัสประสบการณ์การพักอาศัยเหนือระดับ ท่ามกลางธรรมชาติและบรรยากาศอันเงียบสงบของเกาะช้าง';
  assert.notEqual(reason(cut), 'queue', cut);
  assert.equal(reason(cut + '\nPlease contact us for rental rates.\n📞 Tel (Thai / English): +66 64 456 0999\n📲 WhatsApp: +66 64 557 8215\n📲 LINE ID: @kohchangvillas'), 'promo');
  for (const t of ['Private van Bangkok to Pattaya every day. LINE ID: @fastvan', 'รถตู้รับส่งสนามบิน ทุกวัน ไลน์ไอดี: @vanbkk', 'Island tours daily, call 081 234 5678', 'Day trip to Koh Wai, WhatsApp +66 81 234 5678', 'Looking for a villa? Contact us +66 81 234 5678', 'Condo for rent near the beach', 'บ้านให้เช่า ใกล้ทะเล'])
    assert.equal(reason(t), 'promo', t);
  assert.equal(reason('Yearly rental condo in Jomtien, any good areas?'), 'long_stay');
  // A traveller who adds their own number while asking is still a lead.
  assert.equal(reason('Looking for a driver tomorrow from Trat airport, WhatsApp me +66 81 234 5678'), 'queue');
  assert.equal(reason('Is there a WhatsApp group for Koh Chang drivers?'), 'queue', 'the word WhatsApp alone is not a contact');
});

test('owner targeting rules: giveaways, bait, spam, solved, admin posts and requests Waydidi cannot serve are skipped', () => {
  const reason = (t) => { const x = r.screenPost(t); return x.queue ? 'queue' : x.reason; };
  const cases = {
    giveaway: ['GIVEAWAY time! Win a free island tour', 'แจกฟรี บัตรเข้าสวนน้ำ', '抽奖送门票', 'Розыгрыш экскурсии'],
    bait: ['Comment YES if you love Thailand', 'Tag a friend you would bring to Phuket', 'ใครเห็นด้วยบ้าง'],
    spam: ['Earn $500 per day from home', 'Crypto investment opportunity, DM', 'สินเชื่อด่วน อนุมัติไว', 'Check this bit.ly/abc'],
    solved: ['UPDATE: booked, thanks all!', 'Solved, thank you everyone', 'ได้แล้วค่ะ ขอบคุณทุกคน', '已解决，谢谢'],
    admin_post: ['Group rules: be kind, no selling', 'ประกาศจากแอดมิน ห้ามขายของ', 'Admin notice: posts about visas go in the pinned thread'],
    not_served: ['We are hiring a receptionist in Pattaya', 'Looking for a roommate in Chiang Mai', 'Lost my wallet at Walking Street, anyone found it?', 'Puppies for adoption in Phuket', 'Need a lawyer urgently in Pattaya'],
  };
  for (const [want, list] of Object.entries(cases)) for (const t of list) assert.equal(reason(t), want, t);
  // A driver to a hospital is still a lead; so are Russian, Korean, food, nightlife and plan questions.
  for (const t of ['Need a taxi to Bangkok Hospital Pattaya tonight', 'Подскажите трансфер из аэропорта в Паттайю', '파타야 공항 픽업 추천해 주세요', 'Where to eat good seafood on Koh Samet?', 'Best nightlife in Pattaya', 'Itinerary for 5 days Phuket and Krabi', 'ร้านอาหารแถวหาดไหนดี', '曼谷夜生活', '普吉岛行程'])
    assert.equal(reason(t), 'queue', t);
});

test('"no agents" posts are answered without a sales pitch; strong leads get a higher priority', () => {
  for (const t of ['Need a driver, no agents please', 'หาคนขับรถ ไม่รับนายหน้า', '找司机 不要中介', 'Private persons only, need a van']) assert.equal(r.noSalesPitch(t), true, t);
  assert.equal(r.noSalesPitch('Need a driver tomorrow'), false);
  assert.equal(r.leadPriority('Any tips for Koh Chang?'), 0);
  assert.equal(r.leadPriority('Need a van from Bangkok to Pattaya on 3 Jan for 6 people'), 6);
  assert.equal(r.leadPriority('รถจากสุวรรณภูมิไปพัทยา พรุ่งนี้ 4 คน'), 6);
  assert.equal(r.normalisedText(' Hello,  WORLD!! '), 'hello world');
});

test('the collector may mark a post commenting_disabled, already_engaged, group_admin, lifestyle_story or few_comments; any other value is ignored', () => {
  const url = 'https://www.facebook.com/groups/g1/posts/1234567/';
  const out = r.readIngest({ posts: [
    { url, text: 'Need a driver tomorrow', skip: 'already_engaged' },
    { url: url.replace('1234567', '7654321'), text: 'Need a driver tomorrow', skip: 'group_admin' },
    { url: url.replace('1234567', '2222222'), text: 'Need a driver tomorrow', skip: 'commenting_disabled' },
    { url: url.replace('1234567', '3333333'), text: 'Need a driver tomorrow', skip: 'few_comments' },
    { url: url.replace('1234567', '1111111'), text: 'Need a driver tomorrow', skip: 'drop table' },
  ] });
  assert.equal(out.posts[0].skip, 'already_engaged');
  assert.equal(out.posts[1].skip, 'group_admin');
  assert.equal(out.posts[2].skip, 'commenting_disabled');
  assert.equal(out.posts[3].skip, 'few_comments');
  assert.equal('skip' in out.posts[4], false);
  const storySkip = r.readIngest({ posts: [{ url, text: 'Some story post', skip: 'lifestyle_story' }] });
  assert.equal(storySkip.posts[0].skip, 'lifestyle_story');
});

test('owner\'s first real run: shop adverts, invitations, lost and found and new-member hellos are skipped for free', () => {
  const reason = (t) => { const x = r.screenPost(t); return x.queue ? 'queue' : x.reason; };
  const cases = [
    ['I lost my lovely sunglasses around lonely beach yesterday... anyone found them?', 'not_served'],
    ['Lost my phone in a taxi from the pier yesterday', 'not_served'],
    ['Jay Nid Curry Rice \nHello! We’d like to recommend our curry rice shop on White Sand Beach', 'promo'],
    ['Wanna feel something different like relaxing and having a good time with us', 'promo'],
    ['Tonight the fun begin! We open at 20.00. Chill atmosphere, cool music', 'promo'],
    ['ส้มตำปากหมา วันนี้ร้านปิดนะคะ', 'promo'],
    ['Hello new member just want to say Hello and talk a little bit about me', 'intro'],
    // Still leads:
    ['Hi, I am new here, can anyone recommend a driver from Trat airport?', 'queue'],
    ['Can anyone recommend a good restaurant near our resort?', 'queue'],
    ['I lost my booking confirmation, how do I get the ferry ticket?', 'queue'],
    ['Need a nice beach front bungalow, 8th January 3 nights any recommendations?', 'queue'],
  ];
  for (const [t, want] of cases) assert.equal(reason(t), want, t);
});

test('a missing person is never a lead, in English, Thai, Chinese, Russian or Korean; lost items stay a different category', () => {
  const reason = (t) => { const x = r.screenPost(t); return x.queue ? 'queue' : x.reason; };
  for (const t of [
    'My father went missing near Kata beach yesterday, please help find him',
    'Has anyone seen this missing hiker? Last seen wearing a red shirt near the viewpoint',
    'MISSING PERSON: my friend did not return from his trek, searching for a missing tourist',
    'คนหายค่ะ สามีออกไปเดินป่าแล้วหายตัวไปตั้งแต่เมื่อวาน ใครเจอช่วยแจ้งด้วย',
    '寻人启事：我朋友昨天在海边失踪了，有人看到吗',
    'Пропал без вести турист, последний раз видели у отеля',
    '실종자를 찾습니다 어제 저녁부터 실종됐어요',
  ]) assert.equal(reason(t), 'missing_person', t);
  // Still their own categories, not swept up as a missing person.
  assert.equal(reason('I lost my passport near Patong, has anyone seen it or found it?'), 'not_served');
  assert.equal(reason('Need a driver, I am missing my flight, can someone help urgently'), 'queue');
});

test('reply queue: off unless both switches are on; cap and gap fall back to safe defaults', () => {
  const on = { FB_LEADS_ENABLED: 'true', FB_LEADS_INGEST_TOKEN: token, TELEGRAM_COMMENT_CHAT_ID: '-1' };
  assert.equal(r.replyQueueEnabled(on), false, 'leads on alone does not turn the reply queue on');
  assert.equal(r.replyQueueEnabled({ FB_LEADS_REPLY_QUEUE_ENABLED: 'true' }), false, 'needs Facebook leads on too');
  assert.equal(r.replyQueueEnabled({ ...on, FB_LEADS_REPLY_QUEUE_ENABLED: 'true' }), true);
  assert.equal(r.replyDailyCap(undefined), 60);
  assert.equal(r.replyDailyCap('10'), 10);
  assert.equal(r.replyDailyCap('100'), 100);
  for (const bad of ['0', '101', '2.5', 'many', '']) assert.equal(r.replyDailyCap(bad), 60, bad);
  assert.equal(r.replyGapMin(undefined), 3);
  assert.equal(r.replyGapMin('5'), 5);
  for (const bad of ['0', '61', '1.5', 'x']) assert.equal(r.replyGapMin(bad), 3, bad);
});

test('reply queue requests: next (optionally one lead), or a lead id with posted / skipped / release', () => {
  const id = 'a'.repeat(16);
  assert.deepEqual(r.readReplyRequest({ action: 'next' }), { action: 'next' });
  assert.deepEqual(r.readReplyRequest({ action: 'next', id }), { action: 'next', id });
  for (const action of ['posted', 'skipped', 'release']) assert.deepEqual(r.readReplyRequest({ action, id }), { action, id });
  assert.ok('error' in r.readReplyRequest({ action: 'posted' }), 'posted needs an id');
  assert.ok('error' in r.readReplyRequest({ action: 'post', id }), 'unknown action');
  assert.ok('error' in r.readReplyRequest({ action: 'next', id: "x' OR 1=1" }), 'ids are checked');
  assert.ok('error' in r.readReplyRequest([]));
  assert.ok('error' in r.readReplyRequest(null));
  assert.equal(r.replyTabUrl('https://www.facebook.com/groups/g/posts/123456/', id), `https://www.facebook.com/groups/g/posts/123456/#waydidi-reply=${id}`);
});

test('send from Telegram: off unless the reply queue and its own switch are on; its button and requests are read', () => {
  const on = { FB_LEADS_ENABLED: 'true', FB_LEADS_INGEST_TOKEN: token, TELEGRAM_COMMENT_CHAT_ID: '-1', FB_LEADS_REPLY_QUEUE_ENABLED: 'true' };
  assert.equal(r.autoPostEnabled(on), false);
  assert.equal(r.autoPostEnabled({ ...on, FB_LEADS_REPLY_QUEUE_ENABLED: '', FB_LEADS_AUTO_POST_ENABLED: 'true' }), false, 'needs the reply queue on');
  assert.equal(r.autoPostEnabled({ ...on, FB_LEADS_AUTO_POST_ENABLED: 'true' }), true);
  const id = 'b'.repeat(16);
  assert.deepEqual(r.parseLeadCallback(`fl_go:${id}`), { action: 'approve', id });
  assert.deepEqual(r.parseLeadCallback(`fl_pre:${id}`), { action: 'pre_approve', id });
  assert.deepEqual(r.parseLeadCallback(`fl_unpre:${id}`), { action: 'unapprove', id });
  assert.deepEqual(r.parseLeadCallback(`fl_angle:${id}`), { action: 'angle', id });
  assert.deepEqual(r.parseLeadCallback(`fl_posted:${id}`), { action: 'posted', id });
  assert.equal(r.parseLeadCallback(`fl_go:${id}x`), null);
  assert.equal(r.parseLeadCallback(`fl_pre:${id}x`), null);
  assert.equal(r.parseLeadCallback(`fl_unpre:${id}x`), null);
  assert.equal(r.parseLeadCallback(`fl_angle:${id}x`), null);
  assert.equal(r.DEFAULT_REPLY_CROSS_GAP_SEC, 60);
  assert.equal(r.MIN_REPLY_CROSS_GAP_SEC, 30);
  assert.equal(r.MAX_REPLY_CROSS_GAP_SEC, 600);
  assert.equal(r.replyCrossGapSec(undefined), 60);
  assert.equal(r.replyCrossGapSec('30'), 30);
  assert.equal(r.replyCrossGapSec('90'), 90);
  assert.equal(r.replyCrossGapSec('600'), 600);
  for (const bad of ['0', '29', '601', '45.5', 'x', '']) assert.equal(r.replyCrossGapSec(bad), 60, bad);
  for (const action of ['ready', 'status']) { assert.deepEqual(r.readReplyRequest({ action, id }), { action, id }); assert.ok('error' in r.readReplyRequest({ action }), `${action} needs an id`); }
  assert.ok('error' in r.readReplyRequest({ action: 'approved' }), 'the old approved queue is gone');
  assert.deepEqual(r.readReplyRequest({ action: 'needs_hand', id, reason: 'qr' }), { action: 'needs_hand', id, reason: 'qr' });
  assert.ok('error' in r.readReplyRequest({ action: 'needs_hand', id, reason: 'x' }));
  assert.ok('error' in r.readReplyRequest({ action: 'needs_hand', reason: 'qr' }));
  assert.deepEqual(r.readReplyRequest({ action: 'auto_failed', id }), { action: 'auto_failed', id });
  assert.ok('error' in r.readReplyRequest({ action: 'auto_failed' }));
});

test('v2.0 hot lead scoring, isHotLead, hotLeadTag, and env toggles', () => {
  // Calibration cases from spec 1.1
  assert.equal(r.leadPriority('Any tips for Koh Chang?'), 0);
  assert.equal(r.leadPriority('Best seafood tonight for 6 people?'), 3);
  assert.equal(r.leadPriority('How much is a taxi from BKK to Pattaya?'), 3);
  assert.equal(r.leadPriority('Need a driver from BKK airport to Pattaya #1'), 3);
  assert.equal(r.leadPriority('Need urgent pickup at BKK airport today'), 6);
  assert.equal(r.leadPriority('Private van with driver for 3 days in Phuket for 6 people'), 5);
  assert.equal(r.leadPriority('Need a van from Bangkok to Pattaya on 3 Jan for 6 people'), 6);
  assert.equal(r.leadPriority('Need a driver from BKK to Pattaya tomorrow, no agents please'), 6);

  assert.equal(r.isHotLead({ priority: 6, replyType: 'sales', postText: 'Need urgent pickup at BKK airport today' }), true);
  assert.equal(r.isHotLead({ priority: 5, replyType: 'adjacent', postText: 'Private van with driver for 3 days in Phuket for 6 people' }), true);
  assert.equal(r.isHotLead({ priority: 4, replyType: 'sales', postText: 'Need a driver tomorrow' }), false);
  assert.equal(r.isHotLead({ priority: 6, replyType: 'info', postText: 'Need urgent pickup at BKK airport today' }), false);
  assert.equal(r.isHotLead({ priority: 6, replyType: 'sales', skipReason: 'advert', postText: 'Need urgent pickup at BKK airport today' }), false);
  assert.equal(r.isHotLead({ priority: 6, replyType: 'sales', postText: 'Need a driver from BKK to Pattaya tomorrow, no agents please' }), false);
  // Safe after 90-day purge (empty postText)
  assert.equal(r.isHotLead({ priority: 5, replyType: 'sales', postText: '' }), true);
  assert.equal(r.hotLeadTag('Need urgent pickup at BKK airport today'), 'Urgent transfer');
  assert.equal(r.hotLeadTag('Private van with driver for 3 days in Phuket for 6 people'), 'Multi-day / Van');
  assert.equal(r.hotLeadTag(''), 'High-intent booking');

  assert.equal(r.silentNormalLeads({}), false);
  assert.equal(r.silentNormalLeads({ FB_LEADS_SILENT_NORMAL: 'true' }), true);
  const rqVars = { FB_LEADS_ENABLED: 'true', FB_LEADS_INGEST_TOKEN: 't'.repeat(32), TELEGRAM_COMMENT_CHAT_ID: '-200', FB_LEADS_REPLY_QUEUE_ENABLED: 'true' };
  assert.equal(r.followupMonitorEnabled(rqVars), true);
  assert.equal(r.followupMonitorEnabled({ ...rqVars, FB_LEADS_FOLLOWUP_ENABLED: 'false' }), false);
  assert.equal(r.followupMonitorEnabled({ ...rqVars, FB_LEADS_REPLY_QUEUE_ENABLED: 'false' }), false);
});

test('v2.0 readReplyRequest followups/followup_hit validation, sanitization, and mergeReplyGroups hot count', () => {
  assert.deepEqual(r.readReplyRequest({ action: 'followups' }), { action: 'followups', limit: 15 });
  assert.deepEqual(r.readReplyRequest({ action: 'followups', limit: 99 }), { action: 'followups', limit: 25 });
  assert.deepEqual(r.readReplyRequest({ action: 'followups', limit: 0 }), { action: 'followups', limit: 1 });
  assert.ok('error' in r.readReplyRequest({ action: 'followups', limit: '10' }));

  const id = 'a1b2c3d4e5f60718';
  const hit = r.readReplyRequest({
    action: 'followup_hit',
    id,
    snippet: '  How\u0000 much\nfor 4 pax? https://www.facebook.com/profile.php?id=12345  ',
    author: 'Jane Doe',
    profileUrl: 'https://www.facebook.com/janedoe',
    userId: '999',
    hash: 'client-hash',
  });
  assert.deepEqual(hit, { action: 'followup_hit', id, snippet: 'How much for 4 pax?' });
  assert.equal('author' in hit, false, 'strict allowlist drops extra PII fields');
  assert.equal('profileUrl' in hit, false);
  assert.equal('hash' in hit, false);

  assert.equal(r.sanitizeFollowupSnippet('x'.repeat(500)).length, 400);
  assert.ok('error' in r.readReplyRequest({ action: 'followup_hit', id, snippet: 'a' }));
  assert.ok('error' in r.readReplyRequest({ action: 'followup_hit', id, snippet: 'https://www.facebook.com/janedoe' }));
  assert.ok('error' in r.readReplyRequest({ action: 'followup_hit', snippet: 'How much?' }));

  const merged = r.mergeReplyGroups([
    { key: '984508081894004', name: 'Khao Lak Community', waiting: 2, hot: 1 },
    { key: 'khaolakcommunity', name: 'Khao Lak Community', waiting: 3, hot: 2 },
    { key: 'phuket', name: 'Phuket Travel', waiting: 1, hot: 0 },
  ]);
  assert.deepEqual(merged, [
    { key: 'khaolakcommunity', name: 'Khao Lak Community', waiting: 5, hot: 3, keys: ['khaolakcommunity', '984508081894004'] },
    { key: 'phuket', name: 'Phuket Travel', waiting: 1, hot: 0, keys: ['phuket'] },
  ]);
});

test('non-travel resident/lesson/service posts are skipped as not_travel; tourist classes and transport asks still queue', () => {
  const reason = (t) => { const x = r.screenPost(t); return x.queue ? 'queue' : x.reason; };
  for (const t of [
    'Hello everyone! Looking for any drumming classes or drumming teacher here on the island, for 1-2 weekly lessons. Thank you',
    'Anyone recommend a guitar teacher in Koh Samui?',
    'Looking for piano lessons for my daughter, 2 weekly lessons',
    'Can anyone recommend a private tutor for math in Chiang Mai?',
    'Looking for an English tutor in Phuket for my kids',
    'Any good kindergarten or preschool near Rawai?',
    'Looking for a reliable babysitter or nanny on Koh Lanta',
    'Need a plumber in Hua Hin urgently, sink is leaking',
    'Anyone know a good electrician on Koh Chang?',
    'Looking for AC repair / aircon cleaning near Patong',
    'Our washing machine broke, any washing machine repair recommended?',
    'Looking for a house cleaner or maid service twice a week',
    'Can anyone recommend a good vet or pet grooming on the island?',
    'Looking for a cat sitter for next week in Chiang Mai',
    'หาที่เรียนตีกลองหรือครูสอนกลองบนเกาะครับ',
    'มีใครแนะนำครูสอนกีตาร์หรือเรียนเปียโนแถวนี้ไหมคะ',
    'หาครูสอนดนตรีหรือติวเตอร์แถวภูเก็ตค่ะ',
    'หาพี่เลี้ยงเด็กแถวพัทยาครับ',
    'แนะนำช่างประปา ช่างไฟ หรือช่างแอร์หน่อยค่ะ',
  ]) assert.equal(reason(t), 'not_travel', t);

  // Critical false-positive guards: tourist activities, visitor classes, and transport to non-travel classes MUST queue.
  for (const t of [
    'Anyone recommend a great Thai cooking class in Chiang Mai?',
    'Best cooking class in Phuket for families?',
    'Looking for a Muay Thai class or Muay Thai camp in Koh Samui',
    'Where to do Muay Thai training in Phuket for a week?',
    'Best scuba diving lessons or PADI Open Water course on Koh Tao?',
    'Any freediving course or snorkeling tours on Koh Lanta?',
    'Looking for surfing lessons or kitesurfing lessons in Kata beach',
    'Where can I book paddleboard / SUP lessons in Krabi?',
    'Looking for a yoga retreat in Koh Phangan next month',
    'Need a driver to take my kids to drumming class every Tuesday',
    'Need a private airport transfer from BKK to Pattaya for 4 people',
    'Best hotel near Karon beach with cold AC?',
    'Where to eat good seafood on Koh Samet?',
    'Best nightlife in Phuket and ferry times to Phi Phi?',
    'Thailand tourist visa rules and 7-day itinerary tips?',
  ]) assert.equal(reason(t), 'queue', t);
});

test('personal life-update, travel-diary, family-adventure, vlog and recap posts skip as lifestyle_story; real leads still queue', () => {
  const reason = (t) => { const x = r.screenPost(t); return x.queue ? 'queue' : x.reason; };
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

  const bodellsNoTags = bodellsPost.replace(/\n#RoundTheWorld.*/, '');

  for (const t of [
    bodellsPost,
    bodellsNoTags,
    'Quick photo dump from our week in Chiang Mai! Loving life in northern Thailand. Who\'s been? #Thailand #ChiangMai #Sunset',
    'Life update: 3 months into slow travel across Thailand and living our best life! Where are you heading next? #DigitalNomad',
    'Day 14 of our Thailand adventure! Just sharing our trip photos and memories for a lifetime. Any favorites?',
    'New vlog is live from Koh Tao! Follow our journey through Southern Thailand #TravelVlog #Thailand',
    'Next stop: Koh Samui! Here we come! #Thailand #KohSamui #IslandLife #Vacation',
    'Just got back from 10 days in Krabi — what a trip! Making so many memories for a lifetime. Until next time Thailand!',
    'บันทึกการเดินทางวันที่ 4 ที่เกาะลันตา น้ำใสมาก บรรยากาศดีสุดๆ ใครเคยมาแล้วบ้างครับ ชอบหาดไหนกัน #เกาะลันตา #เที่ยวไทย #ทะเลใต้',
    'รีวิวทริปเกาะหลีเป๊ะ 3 วัน 2 คืน จบทริปแล้วประทับใจมาก ความทรงจำดีๆ เล่าสู่กันฟังครับ',
    'อัปเดตชีวิตช่วงนี้ที่เชียงใหม่ แชร์ประสบการณ์เที่ยวเหนือชิลๆ ค่ะ',
    '旅行日记第5天！今天离开丽贝岛前往兰塔岛，全家环游世界的旅程还在继续，有人去过兰塔岛吗？',
    '分享一下我们的旅程和美照，太喜欢甲米的日落了！',
    'Дневник путешествия: наше путешествие продолжается! Завтра перебираемся на Ко Ланту. Кто был на Ланте?',
    '태국 여행 일기 6일차! 꼬리페를 떠나 내일은 꼬란타로 이동해요. 잊지 못할 추억을 만들고 있어요! 다들 가보셨나요?',
  ]) {
    assert.equal(r.isLifestyleStoryPost(t), true, `isLifestyleStoryPost should match: ${t}`);
    assert.equal(reason(t), 'lifestyle_story', `screenPost should skip as lifestyle_story: ${t}`);
  }

  // Strict false-positive guard: real travelers with brief family/trip context asking for transport, bookings, stays,
  // or practical trip-planning logistics MUST NOT be flagged as lifestyle_story and MUST still queue.
  for (const t of [
    'Family of 4 heading from Koh Lipe to Koh Lanta tomorrow — how do we get from the pier to our hotel or recommend a reliable private driver?',
    'Arriving in Krabi tomorrow with kids, need a private van to Ao Nang, how much?',
    'Planning 5 days in Koh Lanta next week, where is the best family area to stay and how do we get from Krabi Airport?',
    'Our family adventure in Thailand starts tomorrow! Can anyone recommend a reliable private driver from Phuket airport to Khao Lak?',
    'Day 3 of our Thailand trip — how do we get from Ao Nang to Phi Phi by ferry and how much are tickets?',
    'Loving exploring Thailand so far! Planning 4 days in Chiang Mai next week, looking for a good hotel and private tour to Doi Inthanon.',
    'Visiting Phuket for the first time in January for 7 days, what should we add to our bucket list?',
    'Planning a family adventure in Phuket next month — what are the best beaches for toddlers?',
    'ขอรีวิวทริปเกาะลันตาหน่อยค่ะ ไปกับครอบครัว 4 คน มีใครแนะนำคนขับรถจากสนามบินกระบี่ไหมคะ',
    'บันทึกการเดินทางกำลังจะไปกระบี่พรุ่งนี้ ต้องการเหมารถตู้จากสนามบินไปอ่าวนาง ราคาเท่าไหร่ครับ',
    '我们一家4口明天到甲米，求推荐包车司机从机场去奥南，多少钱？',
  ]) {
    assert.equal(r.isLifestyleStoryPost(t), false, `false-positive guard must protect: ${t}`);
    assert.equal(reason(t), 'queue', `real lead must still queue: ${t}`);
  }
});
