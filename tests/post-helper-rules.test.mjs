import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vite = await createServer({ root, configFile: false, appType: 'custom', resolve: { alias: { '@': root } }, server: { middlewareMode: true } });
after(() => vite.close());
const r = await vite.ssrLoadModule('/lib/post-helper-rules.ts');
const refund = await vite.ssrLoadModule('/lib/refund-policy.ts');
const now = new Date('2026-10-21T05:00:00Z');

test('sources are classified: official, news, blog; social posts and forums are blocked', () => {
  assert.deepEqual([r.classifySource('https://www.immigration.go.th/x').tier, r.classifySource('https://tourismthailand.org/a').tier, r.classifySource('https://www.bangkokpost.com/x').tier, r.classifySource('https://someblog.com/thailand').tier], [1, 1, 2, 3]);
  for (const u of ['https://www.facebook.com/groups/x', 'https://old.reddit.com/r/Thailand', 'https://www.tripadvisor.com/ShowTopic', 'ftp://x.go.th/a', 'not a url']) assert.equal(r.classifySource(u).tier, 0, u);
  assert.equal(r.classifySource('https://evilgo.th.example.com').tier, 3, 'a look-alike domain is not official');
});

test('page ages: dates and "2 months ago" are read, unknown stays unknown', () => {
  assert.equal(r.pageAgeDays('October 11, 2026', now), 10);
  assert.equal(r.pageAgeDays('2 months ago', now), 60);
  assert.equal(r.pageAgeDays('1 year ago', now), 365);
  assert.equal(r.pageAgeDays('yesterday', now), 1);
  assert.equal(r.pageAgeDays('', now), null);
  assert.equal(r.pageAgeDays('sometime', now), null);
});

const found = (...items) => items.map(([url, pageAge]) => ({ url, pageAge }));
test('risky facts need an official page or two recent news sites; blogs only support tips', () => {
  const sources = found(['https://www.immigration.go.th/visa', 'January 5, 2026'], ['https://blog.example.com/visa', '2 weeks ago'], ['https://www.bangkokpost.com/a', '1 month ago'], ['https://www.nationthailand.com/b', '3 weeks ago'], ['https://www.thethaiger.com/old', '2 years ago'], ['https://blog.example.com/tip', '3 months ago'], ['https://blog.example.com/stale', '2 years ago'], ['https://blog.example.com/undated', '']);
  const facts = [
    { claim: 'Visa rule X (official)', category: 'visa', sources: ['https://www.immigration.go.th/visa'] },
    { claim: 'Visa rule from a blog only', category: 'visa', sources: ['https://blog.example.com/visa'] },
    { claim: 'Fee confirmed by two news sites', category: 'fees', sources: ['https://www.bangkokpost.com/a', 'https://www.nationthailand.com/b'] },
    { claim: 'Fee from one news site', category: 'fees', sources: ['https://www.bangkokpost.com/a'] },
    { claim: 'Fee from old news', category: 'fees', sources: ['https://www.thethaiger.com/old'] },
    { claim: 'Tip from a recent blog', category: 'tip', sources: ['https://blog.example.com/tip'] },
    { claim: 'Tip from a stale blog', category: 'tip', sources: ['https://blog.example.com/stale'] },
    { claim: 'Tip from an undated blog', category: 'tip', sources: ['https://blog.example.com/undated'] },
    { claim: 'Invented source', category: 'general', sources: ['https://www.immigration.go.th/never-returned'] },
  ];
  const { kept, dropped } = r.verifyFacts(facts, sources, now);
  assert.deepEqual(kept.map((f) => f.claim), ['Visa rule X (official)', 'Fee confirmed by two news sites', 'Tip from a recent blog']);
  assert.deepEqual(kept.map((f) => f.label), ['official', 'news', 'blog']);
  assert.equal(dropped.length, 6);
  assert.match(dropped.find((d) => d.claim === 'Invented source').reason, /no source/);
  assert.match(dropped.find((d) => d.claim === 'Visa rule from a blog only').reason, /official/);
  assert.match(kept[1].sources[0].dateLabel, /^\d\d\/\d\d\/2026$/);
});

test('saved knowledge is due after each 10 January and 10 July (Thailand date), and every 30 days when timeSensitive', () => {
  const d = (s) => new Date(s);
  assert.equal(r.TIME_SENSITIVE_REFRESH_DAYS, 30);
  assert.equal(r.STALE_WARNING_DAYS, 30);
  assert.equal(r.lastRefreshDate(d('2026-01-09T10:00:00Z')), '2025-07-10');
  assert.equal(r.lastRefreshDate(d('2026-01-09T18:00:00Z')), '2026-01-10'); // already 10 Jan in Thailand
  assert.equal(r.lastRefreshDate(d('2026-07-09T10:00:00Z')), '2026-01-10');
  assert.equal(r.lastRefreshDate(d('2026-10-21T00:00:00Z')), '2026-07-10');
  assert.equal(r.refreshDue('2026-07-01T00:00:00Z', d('2026-10-21T00:00:00Z')), true);
  assert.equal(r.refreshDue('2026-07-11T00:00:00Z', d('2026-10-21T00:00:00Z')), false);
  assert.equal(r.refreshDue('2026-07-11T00:00:00Z', d('2027-01-10T01:00:00Z')), true);
  // Time-sensitive entries become due at >= 30 days even between 10 Jan and 10 Jul.
  assert.equal(r.refreshDue('2026-09-22T00:00:00Z', d('2026-10-21T00:00:00Z'), true), false, '29 days old not yet due');
  assert.equal(r.refreshDue('2026-09-21T00:00:00Z', d('2026-10-21T00:00:00Z'), true), true, '30 days old is due when timeSensitive');
  assert.equal(r.refreshDue('2026-09-21T00:00:00Z', d('2026-10-21T00:00:00Z'), false), false, 'evergreen waits until 10 Jan / 10 Jul');
});

test('time-sensitive saved answers over 30 days old carry a warning, and source freshness windows are tightened (90d risky news, 180d news/blog)', () => {
  assert.equal(r.staleWarning({ timeSensitive: true, collectedAt: '2026-09-19T00:00:00Z' }, now), true, '32 days old is stale');
  assert.equal(r.staleWarning({ timeSensitive: true, collectedAt: '2026-09-25T00:00:00Z' }, now), false, '26 days old is fresh');
  assert.equal(r.staleWarning({ timeSensitive: false, collectedAt: '2025-01-01T00:00:00Z' }, now), false);
  // Tightened source max ages: risky news <= 90d, non-risky news <= 180d, blog tips <= 180d.
  assert.equal(r.sourceUsable(2, 90, true), true);
  assert.equal(r.sourceUsable(2, 91, true), false);
  assert.equal(r.sourceUsable(2, 180, false), true);
  assert.equal(r.sourceUsable(2, 181, false), false);
  assert.equal(r.sourceUsable(3, 180, false), true);
  assert.equal(r.sourceUsable(3, 181, false), false);
});

test('the model replies are read into checked values; bad replies are refused', () => {
  const routed = r.parseRouted('Sure: {"language":"th","kind":"transport","topic":"BKK Airport -> Pattaya taxi!","question":"Taxi from BKK to Pattaya","timeSensitive":true,"route":{"pickup":"BKK","dropoff":"Pattaya","passengers":99,"bags":-3}}');
  assert.equal(routed.advert, false, 'not an advert unless the model says true');
  assert.equal(r.parseRouted('{"topic":"a","question":"b","advert":true}').advert, true);
  assert.equal(r.parseRouted('{"topic":"a","question":"b","advert":"yes"}').advert, false);
  assert.deepEqual([routed.postType, routed.inThailand], ['request', 'unclear'], 'a missing answer keeps the post');
  const news = r.parseRouted('{"topic":"a","question":"b","postType":"news","inThailand":"no"}');
  assert.deepEqual([news.postType, news.inThailand, news.advert], ['news', 'no', false]);
  assert.equal(r.parseRouted('{"topic":"a","question":"b","postType":"advert"}').advert, true);
  assert.equal(r.parseRouted('{"topic":"a","question":"b","postType":"weird"}').postType, 'request');
  assert.equal(routed.topic, 'bkk-airport-pattaya-taxi'); assert.equal(routed.route.passengers, 30); assert.equal(routed.route.bags, 0); assert.equal(routed.language, 'th');
  assert.equal(r.parseRouted('no json'), null); assert.equal(r.parseRouted('{"topic":"","question":"x"}'), null);
  const facts = r.parseFacts('{"facts":[{"claim":"A","category":"visa","sources":["https://x.go.th/a",5]},{"claim":"","category":"tip","sources":[]},{"claim":"B","category":"weird","sources":[]}]}');
  assert.deepEqual(facts.map((f) => [f.claim, f.category, f.sources.length]), [['A', 'visa', 1], ['B', 'general', 0]]);
  assert.equal(r.parseComposed('{"comment":"Line 1\\n\\n\\n\\nLine 2"}').comment, 'Line 1\n\nLine 2');
  assert.equal(r.parseComposed('{"comment":""}'), null);
});

test('closings follow the playbook: sales get one WhatsApp line (stripping trailing qualifying questions to prevent Two-Voice Seam), info and social get no promotional sign-off; em dashes are removed', () => {
  const wa = '+66 63 206 4884';
  const sales = r.withClosing('sales', 'Four suitcases need an SUV — roads take 2 hours. When do you land?', wa, 0);
  assert.doesNotMatch(sales, /When do you land\?/, 'dangling qualifying question stripped before SALES_CLOSINGS');
  assert.match(sales, /^Four suitcases need an SUV, roads take 2 hours\.\n\nDrop your arrival date here or message WhatsApp \+66 63 206 4884 and we'll confirm the exact all-in fare\.$/);
  const paraSeam = r.withClosing('adjacent', 'Suvarnabhumi immigration usually takes 45-60 mins.\n\nWhat dates are you looking at?', wa, 1, { mood: 'family' });
  assert.doesNotMatch(paraSeam, /What dates are you looking at\?/);
  assert.equal(paraSeam.includes('Drop your dates and hotel here or message WhatsApp +66 63 206 4884'), true);
  assert.equal(r.withClosing('sales', 'Message us on WhatsApp +66 63 206 4884', wa, 0), 'Message us on WhatsApp +66 63 206 4884', 'no second WhatsApp line');
  const info = r.withClosing('info', 'Karon is quieter.', wa, 2);
  assert.equal(info, 'Karon is quieter.');
  assert.doesNotMatch(info, /WhatsApp|Waydidi Travel/);
  assert.equal(r.withClosing('social', 'Welcome!', wa, 0), 'Welcome!');
  assert.equal(r.parseRouted('{"topic":"a","question":"b","replyType":"sales"}').replyType, 'sales');
  assert.equal(r.parseRouted('{"topic":"a","question":"b","replyType":"weird"}').replyType, 'info');
});

// The same check as the extension's isSalesComment (extensions/fb-leads/replier.js): it attaches the QR picture.
const qrSales = (t) => /whats\s?app/i.test(t) && /\+?\d[\d\s-]{7,}\d/.test(t);
const aiCliches = /hidden gems|buckle up|vibrant|unforgettable|delve into|tapestry|your best bet is|the trade-off is/i;

test('sales closings: five per mood, 1 crisp sentence (12-24 words), all different, each passes replier isSalesComment QR check with no em dash or AI cliches', () => {
  const wa = '+66 63 206 4884', all = [];
  for (const mood of r.MOODS) {
    const lines = r.SALES_CLOSINGS[mood];
    assert.equal(lines.length, 5, mood);
    for (const l of lines) {
      assert.ok(l.includes('WhatsApp'), `missing WhatsApp: ${l}`);
      assert.ok(l.includes('{n}'), `missing {n}: ${l}`);
      const t = l.replace('{n}', wa);
      assert.equal(qrSales(t), true, t);
      assert.doesNotMatch(t, /—/);
      assert.doesNotMatch(t, aiCliches, t);
      // 1 crisp sentence (no mid-string sentence break) and 12-24 words.
      assert.doesNotMatch(t, /[.!?]\s+\S/, `must be 1 sentence: ${t}`);
      const words = r.countWords(t);
      assert.ok(words >= 12 && words <= 24, `expected 12-24 words, got ${words}: ${t}`);
      all.push(t);
    }
  }
  assert.equal(new Set(all).size, 25, 'no line used for two moods');
  for (const mood of [...r.MOODS, 'none', undefined, 'angry']) assert.equal(qrSales(r.withClosing('sales', 'Sure.', wa, 3, { mood })), true, String(mood));
  assert.equal(r.SIGNOFFS, undefined, 'legacy promotional info SIGNOFFS removed');
});

test('stripPromotionalSignoff and cleanComment remove legacy and LLM promotional Waydidi Travel signoffs while preserving sales CTAs and real content', () => {
  const legacy = [
    'For more real local Thailand tips and easy route ideas, check out Waydidi Travel.',
    'Always happy to share local Thailand shortcuts like this over at Waydidi Travel.',
    'More honest Thailand route tips and local travel notes at Waydidi Travel.',
  ];
  for (const line of legacy) {
    assert.equal(r.stripPromotionalSignoff(`Kata is calmer for kids.\n\n${line}`), 'Kata is calmer for kids.', `paragraph: ${line}`);
    assert.equal(r.stripPromotionalSignoff(`Kata is calmer for kids. ${line}`), 'Kata is calmer for kids.', `inline: ${line}`);
    assert.equal(r.stripPromotionalSignoff(`Kata is calmer for kids.\n\n${line.toLowerCase().replace(/\.$/, '')} 😊`), 'Kata is calmer for kids.', `case/emoji: ${line}`);
  }

  // Similar LLM-phrased promotional signoffs (paragraph and inline)
  const similar = [
    'Check out Waydidi Travel for more local Thailand tips!',
    'Follow Waydidi Travel for more Phuket route ideas and local advice.',
    'Visit Waydidi Travel for honest Thailand travel guides.',
    'Always happy to share more Phuket shortcuts at Waydidi Travel.',
    'More local island notes over at Waydidi Travel',
  ];
  for (const line of similar) {
    assert.equal(r.cleanComment(`Go early before 9am.\n\n${line}`), 'Go early before 9am.', `similar para: ${line}`);
    assert.equal(r.cleanComment(`Go early before 9am. ${line}`), 'Go early before 9am.', `similar inline: ${line}`);
  }

  // Multi-sentence trailing paragraph keeps the earlier helpful sentence intact.
  assert.equal(
    r.stripPromotionalSignoff('Para 1.\n\nPara 2 has a useful tip. More honest Thailand route tips and local travel notes at Waydidi Travel.'),
    'Para 1.\n\nPara 2 has a useful tip.',
  );

  // Duplicate trailing signoff lines are all stripped.
  assert.equal(
    r.stripPromotionalSignoff('Kata is great.\n\nCheck out Waydidi Travel for more tips.\n\nMore honest Thailand route tips and local travel notes at Waydidi Travel.'),
    'Kata is great.',
  );

  // Never strips down to an empty string.
  assert.equal(
    r.stripPromotionalSignoff('More honest Thailand route tips and local travel notes at Waydidi Travel.'),
    'More honest Thailand route tips and local travel notes at Waydidi Travel.',
  );

  // Preserves sales WhatsApp CTAs, phone numbers, waydidi.com links, and mid-comment Waydidi mentions.
  const preserved = [
    'Private car takes 2 hours.\n\nDrop your dates here or message WhatsApp +66 63 206 4884 and we\'ll confirm the exact all-in fare.',
    'Check out Waydidi Travel on WhatsApp +66 63 206 4884 for an instant quote.',
    'Check out Waydidi Travel rates at https://waydidi.com for fixed private transfers.',
    'Waydidi Travel has drivers across Phuket. The ferry from Rassada Pier takes 2 hours.',
    'Waydidi Travel can help plan and arrange the full multi-day route for your family.',
  ];
  for (const text of preserved) {
    assert.equal(r.stripPromotionalSignoff(text), text, `must preserve: ${text}`);
  }

  // Sales comment with an accidental trailing info signoff after the WhatsApp line strips only the info signoff.
  assert.equal(
    r.stripPromotionalSignoff('Private car takes 2 hours.\n\nMessage WhatsApp +66 63 206 4884 for a fixed quote.\n\nMore honest Thailand route tips and local travel notes at Waydidi Travel.'),
    'Private car takes 2 hours.\n\nMessage WhatsApp +66 63 206 4884 for a fixed quote.',
  );
});

test('sales closings match the mood; no clear mood gets a line that suits anyone', () => {
  const wa = '+66 63 206 4884', line = (mood, seed) => r.withClosing('sales', 'Body.', wa, seed, { mood }).split('\n\n')[1];
  for (const mood of r.MOODS) for (let s = 0; s < 5; s++) assert.ok(r.SALES_CLOSINGS[mood].map((l) => l.replace('{n}', wa)).includes(line(mood, s)), `${mood} ${s}`);
  const neutral = [...r.SALES_CLOSINGS.price, ...r.SALES_CLOSINGS.unsure].map((l) => l.replace('{n}', wa));
  for (const mood of ['none', undefined, 'angry']) assert.ok(neutral.includes(line(mood, 7)), String(mood));
});

test('sales closings rotate per group: every line of a mood is seen before one comes back', () => {
  const wa = '+66 63 206 4884', recent = [];
  for (let i = 0; i < 5; i++) {
    const c = r.withClosing('sales', `Comment ${i}.`, wa, 0, { mood: 'stressed', recent });
    recent.unshift(c);
  }
  const used = recent.map((c) => c.split('\n\n')[1]);
  assert.equal(new Set(used).size, 5, 'five comments, five different lines');
  const sixth = r.withClosing('sales', 'Again.', wa, 0, { mood: 'stressed', recent }).split('\n\n')[1];
  assert.equal(sixth, used[used.length - 1], 'the sixth reuses the line seen longest ago');
  // The same seed with no history always gives the same line: rotation comes from the group's comments, not chance.
  assert.equal(r.withClosing('sales', 'x', wa, 0, { mood: 'stressed' }), r.withClosing('sales', 'x', wa, 0, { mood: 'stressed', recent: ['another group line'] }));
});

test('the sorter mood is read once: known moods kept, anything else is "none"', () => {
  for (const m of ['excited', 'stressed', 'family', 'price', 'unsure']) assert.equal(r.parseRouted(JSON.stringify({ topic: 'a', question: 'b', mood: m })).mood, m);
  for (const m of ['angry', '', null, 3, 'FAMILY']) assert.equal(r.parseRouted(JSON.stringify({ topic: 'a', question: 'b', mood: m })).mood, 'none', String(m));
  assert.equal(r.parseRouted('{"topic":"a","question":"b"}').mood, 'none');
});

test('only /c starts the post helper (also with the bot name); /comment, /p, /post and other commands do not', () => {
  assert.equal(r.parsePostCommand('/c Need a taxi to Pattaya'), 'Need a taxi to Pattaya');
  assert.equal(r.parsePostCommand('/C@WaydidiBot hi'), 'hi');
  assert.equal(r.parsePostCommand('/c'), '');
  assert.equal(r.parsePostCommand('  /c   '), '');
  assert.equal(r.parsePostCommand('/c Need a taxi\nfor 3 people'), 'Need a taxi\nfor 3 people');
  for (const other of ['/comment Need a taxi', '/comment', '/comment@WaydidiBot hi', '/chatid', '/cancel 12', '/p Need a taxi', '/p', '/post Need a taxi', '/post', '/commentary x', '/cx', '/payment 12', '/id', 'c hello', 'please /c', '/ask comment']) assert.equal(r.parsePostCommand(other), null, other);
});


test('/c runs only in the Comment group once there is one; the Admin group is pointed to it; callbacks follow the same rule', () => {
  const admin = '-100', comment = '-200', other = '-300';
  assert.equal(r.postCommandRoute(comment, admin, comment, '/c hello'), 'run');
  assert.equal(r.postCommandRoute(admin, admin, comment, '/c hello'), 'redirect');
  assert.equal(r.postCommandRoute(other, admin, comment, '/c hello'), 'ignore');
  assert.equal(r.postCommandRoute(comment, admin, comment, 'just chatting'), 'ignore');
  // No Comment group yet: the Admin group works as before, nothing else does.
  assert.equal(r.postCommandRoute(admin, admin, '', '/c hello'), 'run');
  assert.equal(r.postCommandRoute(other, admin, '', '/c hello'), 'ignore');
  assert.equal(r.postCallbackAllowed(comment, admin, comment), true);
  assert.equal(r.postCallbackAllowed(admin, admin, comment), false);
  assert.equal(r.postCallbackAllowed(admin, admin, ''), true);
  assert.equal(r.postCallbackAllowed('', admin, ''), false);
  assert.equal(r.postCallbackAllowed(other, admin, comment), false);
});

test('the monthly comment count follows the Thailand calendar month', () => {
  assert.equal(r.DEFAULT_USER_LIMIT, 500);
  assert.equal(r.monthKey(new Date('2026-10-31T16:59:00Z')), '2026-10');
  assert.equal(r.monthKey(new Date('2026-10-31T17:00:00Z')), '2026-11'); // already 1 November in Thailand
  assert.equal(r.nextMonthStart(new Date('2026-10-21T05:00:00Z')), '1 November');
  assert.equal(r.nextMonthStart(new Date('2026-12-15T05:00:00Z')), '1 January');
});

test('the sorter\'s area is read once; a place-dependent topic gets the area in front', () => {
  const base = r.parseRouted('{"topic":"remembrance-day-events","question":"Remembrance Day events on Koh Chang","area":"Koh Chang"}');
  assert.equal(base.area, 'Koh Chang');
  assert.equal(r.withAreaTopic(base).topic, 'koh-chang-remembrance-day-events');
  assert.equal(r.withAreaTopic({ ...base, topic: 'koh-chang-ferry-times' }).topic, 'koh-chang-ferry-times', 'not added twice');
  for (const v of ['null', 'Thailand', '', null, 5]) assert.equal(r.parseRouted(JSON.stringify({ topic: 'a', question: 'b', area: v })).area, null, String(v));
  assert.equal(r.withAreaTopic({ ...base, area: null }).topic, 'remembrance-day-events');
});

test('leadSkipReason skips explicit kind "other" as not_travel, and parseRouted defaults missing/invalid kind fail-safe', () => {
  // Explicit kind: "other" is preserved and skipped as not_travel for non-social requests in Thailand.
  const drum = r.parseRouted('{"topic":"island-drumming-lessons","question":"Drumming classes on the island","replyType":"info","kind":"other","postType":"request","inThailand":"yes"}');
  assert.equal(drum.kind, 'other');
  assert.equal(r.leadSkipReason(drum), 'not_travel');

  // Precedence stays intact: postType -> inThailand -> social -> kind === "other".
  assert.equal(r.leadSkipReason({ postType: 'advert', inThailand: 'no', replyType: 'social', kind: 'other' }), 'advert');
  assert.equal(r.leadSkipReason({ postType: 'request', inThailand: 'no', replyType: 'social', kind: 'other' }), 'not_thailand');
  assert.equal(r.leadSkipReason({ postType: 'request', inThailand: 'yes', replyType: 'social', kind: 'other' }), 'chat');
  assert.equal(r.leadSkipReason({ postType: 'request', inThailand: 'unclear', replyType: 'info', kind: 'other' }), 'not_travel');
  assert.equal(r.leadSkipReason({ postType: 'request', inThailand: 'yes', replyType: 'info', kind: 'travel' }), '');
  assert.equal(r.leadSkipReason({ postType: 'request', inThailand: 'yes', replyType: 'sales', kind: 'transport' }), '');
  assert.equal(r.leadSkipReason({ postType: 'request', inThailand: 'yes', replyType: 'info' }), '');

  // Missing or invalid kind defaults fail-safe so a missing field never accidentally drops a real travel lead.
  assert.equal(r.parseRouted('{"topic":"a","question":"b","replyType":"sales"}').kind, 'transport');
  assert.equal(r.parseRouted('{"topic":"a","question":"b","replyType":"adjacent","kind":"weird"}').kind, 'transport');
  assert.equal(r.parseRouted('{"topic":"a","question":"b","replyType":"info"}').kind, 'travel');
  assert.equal(r.parseRouted('{"topic":"a","question":"b","replyType":"info","kind":"bogus"}').kind, 'travel');
  assert.equal(r.parseRouted('{"topic":"a","question":"b","replyType":"social"}').kind, 'other');
  assert.equal(r.leadSkipReason(r.parseRouted('{"topic":"a","question":"b","replyType":"info"}')), '');
});

test('4-archetype silhouette rotator selects itinerary for multi-day asks and avoids last 2-3 group archetypes', () => {
  assert.deepEqual([...r.COMMENT_ARCHETYPES], ['quick_punch', 'insider_tip', 'itinerary', 'empathetic_relief']);

  // Multi-day itinerary ask -> always "itinerary".
  const itin = r.pickArchetype({ replyType: 'adjacent', mood: 'family', route: null }, 'We have 5 days in Phuket with kids, what to do?', ['itinerary'], 0);
  assert.equal(itin, 'itinerary');
  assert.deepEqual([r.archetypeSpec('itinerary').minWords, r.archetypeSpec('itinerary').maxWords, r.archetypeSpec('itinerary').hardMaxWords], [100, 160, 180]);

  // Consecutive posts in the same group rotate cleanly through 3 distinct silhouettes.
  const recent = [];
  const priceAsk = { replyType: 'sales', mood: 'price', route: { pickup: 'BKK', dropoff: 'Pattaya', passengers: 2, bags: 2 } };
  for (let i = 0; i < 3; i++) {
    const a = r.pickArchetype(priceAsk, 'How much is a taxi from BKK to Pattaya?', recent, 0);
    assert.ok(!recent.includes(a), `post ${i + 1} repeated ${a}`);
    recent.unshift(a);
  }
  assert.deepEqual(recent, ['empathetic_relief', 'insider_tip', 'quick_punch']);

  // 4th post picks the least-recently-used silhouette ('quick_punch').
  assert.equal(r.pickArchetype(priceAsk, 'How much is a taxi from BKK to Pattaya?', recent, 0), 'quick_punch');

  // Stressed / family defaults to empathetic_relief when fresh.
  assert.equal(r.pickArchetype({ replyType: 'sales', mood: 'stressed', route: null }, 'Landing at midnight with toddlers', [], 0), 'empathetic_relief');
  assert.deepEqual([r.archetypeSpec('quick_punch').minWords, r.archetypeSpec('quick_punch').maxWords], [35, 65]);
  assert.deepEqual([r.archetypeSpec('insider_tip').minWords, r.archetypeSpec('insider_tip').maxWords], [65, 105]);
  assert.deepEqual([r.archetypeSpec('empathetic_relief').minWords, r.archetypeSpec('empathetic_relief').maxWords], [60, 95]);
  assert.deepEqual([r.archetypeSpec('insider_tip', 'info').minWords, r.archetypeSpec('insider_tip', 'info').maxWords], [40, 80]);
});

test('riskReversalForMood returns one factual Waydidi guarantee per mood with no em dashes', () => {
  for (const mood of [...r.MOODS, 'none', undefined]) {
    const line = r.riskReversalForMood(mood);
    assert.ok(line.length >= 25, String(mood));
    assert.doesNotMatch(line, /—/);
  }
  assert.match(r.riskReversalForMood('stressed'), /120 mins free/);
  assert.match(r.riskReversalForMood('family'), /child seats|suitcases/i);
  assert.match(r.riskReversalForMood('price'), /tolls included/i);
  const fullRefundRe = new RegExp(`more than ${refund.FULL_REFUND_HOURS} hours before pickup`, 'i');
  assert.match(r.riskReversalForMood('unsure'), fullRefundRe);
  assert.match(r.riskReversalForMood('none'), fullRefundRe);
});

test('all 6 psychology theories have complete specs with zero em dashes and sanitizePsychologyConfig normalizes safely', () => {
  assert.deepEqual([...r.PSYCHOLOGY_THEORIES], [
    'autonomy_contrast',
    'loss_aversion',
    'cognitive_ease',
    'sensory_future_pacing',
    'local_authority',
    'value_anchoring',
  ]);
  for (const t of r.PSYCHOLOGY_THEORIES) {
    const spec = r.psychologyTheorySpec(t);
    assert.equal(spec.theory, t);
    assert.ok(spec.label.length >= 10 && spec.shortLabel.length >= 6 && spec.lever.length >= 5 && spec.instruction.length >= 40, t);
    assert.doesNotMatch(`${spec.label} ${spec.shortLabel} ${spec.lever} ${spec.instruction}`, /—/, t);
  }
  assert.equal(r.PSYCHOLOGY_THEORY_SPECS.value_anchoring.label, 'Per-Car Value Anchoring');
  assert.match(r.PSYCHOLOGY_THEORY_SPECS.value_anchoring.instruction, /per-car/i);
  assert.match(r.PSYCHOLOGY_THEORY_SPECS.value_anchoring.instruction, /NEVER divide or show a per-person split cost/);

  // Defaults & bad inputs
  assert.deepEqual(r.sanitizePsychologyConfig(null), r.DEFAULT_PSYCHOLOGY_CONFIG);
  assert.deepEqual(r.sanitizePsychologyConfig({ enabledTheories: ['bogus'] }).enabledTheories, [...r.PSYCHOLOGY_THEORIES]);

  // Mood pin pointing to disabled theory is stripped; thresholds are clamped
  const cleaned = r.sanitizePsychologyConfig({
    enabledTheories: ['loss_aversion', 'local_authority', 'loss_aversion', 'fake'],
    moodPins: { stressed: 'loss_aversion', price: 'value_anchoring', bogus: 'local_authority' },
    winnerWeighting: { enabled: false, minPostedPerGroup: 2, minPostedGlobal: 99999, explorationRatePct: 90 },
  });
  assert.deepEqual(cleaned.enabledTheories, ['loss_aversion', 'local_authority']);
  assert.deepEqual(cleaned.moodPins, { stressed: 'loss_aversion' });
  assert.deepEqual(cleaned.winnerWeighting, { enabled: false, minPostedPerGroup: 5, minPostedGlobal: 2000, explorationRatePct: 50 });
});

test('pickPsychologyTheory enforces strict value_anchoring live-quote guard, info restriction, owner pins, 2D anti-repetition, and reroll wrap-around', () => {
  const priceSales = { replyType: 'sales', mood: 'price', route: { pickup: 'BKK', dropoff: 'Pattaya', passengers: 4, bags: 4 } };

  // Strict guard: value_anchoring is NEVER picked without a live quote, even when pinned or solely enabled.
  const noQuote = r.pickPsychologyTheory(priceSales, 'How much for 4 people?', {
    hasLiveQuote: false,
    passengers: 4,
    config: { ...r.DEFAULT_PSYCHOLOGY_CONFIG, moodPins: { price: 'value_anchoring' } },
  });
  assert.notEqual(noQuote.theory, 'value_anchoring');
  const onlyValueNoQuote = r.pickPsychologyTheory(priceSales, 'How much?', {
    hasLiveQuote: false,
    passengers: 4,
    config: { ...r.DEFAULT_PSYCHOLOGY_CONFIG, enabledTheories: ['value_anchoring'] },
  });
  assert.equal(onlyValueNoQuote.theory, 'local_authority');

  // With live quote + selling + passengers >= 3: value_anchoring is eligible & preferred for price/family mood.
  const withQuote = r.pickPsychologyTheory(priceSales, 'How much for 4 people?', {
    hasLiveQuote: true,
    passengers: 4,
    archetype: 'quick_punch',
  });
  assert.equal(withQuote.theory, 'value_anchoring');
  assert.equal(withQuote.mode, 'mood_rotation');

  // Solo traveler (passengers < 2) never gets value_anchoring even with live quote.
  const solo = r.pickPsychologyTheory(priceSales, 'How much for 1 person?', { hasLiveQuote: true, passengers: 1 });
  assert.notEqual(solo.theory, 'value_anchoring');

  // Info / social posts never get value_anchoring and stay within info-preferred theories.
  const info = r.pickPsychologyTheory({ replyType: 'info', mood: 'price', route: null }, 'Best beach in Phuket?', { hasLiveQuote: true, passengers: 4 });
  assert.ok(['local_authority', 'cognitive_ease', 'autonomy_contrast'].includes(info.theory));

  // Owner mood pin returns mode: 'pinned' when eligible, but is overridden on explicit reroll.
  const pinnedCfg = { ...r.DEFAULT_PSYCHOLOGY_CONFIG, moodPins: { stressed: 'cognitive_ease' } };
  const stressedPost = { replyType: 'sales', mood: 'stressed', route: null };
  const pinnedPick = r.pickPsychologyTheory(stressedPost, 'Late flight tonight!', { config: pinnedCfg });
  assert.deepEqual(pinnedPick, { theory: 'cognitive_ease', mode: 'pinned', weightSource: 'none' });
  const rerollPinned = r.pickPsychologyTheory(stressedPost, 'Late flight tonight!', { config: pinnedCfg, excludeTheories: ['cognitive_ease'] });
  assert.notEqual(rerollPinned.theory, 'cognitive_ease');
  assert.equal(rerollPinned.mode, 'reroll');

  // 2D Anti-Repetition: avoids last 2-3 recentTheories AND avoids exact (theory, archetype) pair in last 3 comments.
  const twoD = r.pickPsychologyTheory(stressedPost, 'Late flight tonight!', {
    archetype: 'empathetic_relief',
    recentTheories: ['loss_aversion', 'cognitive_ease'],
    recentPairs: [
      { theory: 'loss_aversion', archetype: 'quick_punch' },
      { theory: 'cognitive_ease', archetype: 'insider_tip' },
      { theory: 'local_authority', archetype: 'empathetic_relief' },
    ],
  });
  assert.equal(twoD.theory, 'autonomy_contrast', 'skipped recent theories and recent (local_authority, empathetic_relief) pair');

  // Reroll wrap-around: excluding all eligible theories falls back cleanly without repeating the most recently excluded.
  const nonQuoteEligible = ['autonomy_contrast', 'loss_aversion', 'cognitive_ease', 'sensory_future_pacing', 'local_authority'];
  const wrapped = r.pickPsychologyTheory(stressedPost, 'Late flight tonight!', {
    hasLiveQuote: false,
    excludeTheories: nonQuoteEligible,
  });
  assert.equal(wrapped.mode, 'reroll');
  assert.notEqual(wrapped.theory, 'local_authority', 'avoids repeating last excluded on wrap-around');
});

test('Phase 3 computeTheoryWeights & pickPsychologyTheory: Bayesian Laplace smoothing, group->global->cold_start scope, and ~20% exploration reserve', () => {
  const five = ['autonomy_contrast', 'loss_aversion', 'cognitive_ease', 'sensory_future_pacing', 'local_authority'];

  // Tiny 1/1 sample must NOT hijack weights or become topWinner (requires posted >= 3 && followups > 0).
  const tiny = r.computeTheoryWeights(five, {
    loss_aversion: { posted: 1, followups: 1 },
    local_authority: { posted: 10, followups: 4 },
  });
  assert.equal(tiny.topWinner, 'local_authority', '1/1 sample cannot beat verified 4/10 winner');
  assert.ok(tiny.weights.local_authority > tiny.weights.loss_aversion);
  assert.equal(tiny.weights.value_anchoring, 0, 'non-eligible theory gets 0 weight');

  // Cold start (<20 group and <100 global) stays on mood_rotation with weightSource: 'none'.
  const sales = { replyType: 'sales', mood: 'none', route: null };
  const cold = r.pickPsychologyTheory(sales, 'Need a van', {
    groupStats: { loss_aversion: { posted: 10, followups: 5 } },
    globalStats: { loss_aversion: { posted: 50, followups: 20 } },
    seed: 42,
  });
  assert.equal(cold.mode, 'mood_rotation');
  assert.equal(cold.weightSource, 'none');

  // Global threshold (>= 100 global, < 20 group) activates weightSource: 'global'.
  const globalStats = {
    autonomy_contrast: { posted: 20, followups: 1 },
    loss_aversion: { posted: 20, followups: 12 },
    cognitive_ease: { posted: 20, followups: 1 },
    sensory_future_pacing: { posted: 20, followups: 1 },
    local_authority: { posted: 20, followups: 1 },
  };
  let explorationCount = 0;
  let winnerCount = 0;
  const N = 400;
  for (let s = 1; s <= N; s++) {
    const res = r.pickPsychologyTheory(sales, 'Need a van', {
      groupStats: { loss_aversion: { posted: 5, followups: 1 } },
      globalStats,
      seed: s,
    });
    assert.equal(res.weightSource, 'global');
    if (res.mode === 'exploration') explorationCount++;
    else assert.equal(res.mode, 'winner_weighted');
    if (res.theory === 'loss_aversion') winnerCount++;
  }
  const expPct = (explorationCount / N) * 100;
  assert.ok(expPct >= 14 && expPct <= 26, `expected ~20% exploration, got ${expPct.toFixed(1)}%`);
  assert.ok(winnerCount > N * 0.4, `strong winner should get >40% traffic, got ${winnerCount}/${N}`);

  // Group threshold (>= 20 group) takes precedence over global (weightSource: 'group').
  const groupStats = {
    autonomy_contrast: { posted: 5, followups: 0 },
    loss_aversion: { posted: 5, followups: 0 },
    cognitive_ease: { posted: 10, followups: 7 },
  };
  const grpPick = r.pickPsychologyTheory(sales, 'Need a van', { groupStats, globalStats, seed: 7 });
  assert.equal(grpPick.weightSource, 'group');
});

test('jsonObject and parseComposed handle raw newlines, markdown fences with trailing braces, and unescaped inner quotes while still rejecting non-JSON and empty comments', () => {
  // 1. Unescaped raw newlines / tabs inside JSON string literal.
  const rawNewlines = '{"comment":"First paragraph.\n\nSecond\tparagraph."}';
  assert.deepEqual(r.jsonObject(rawNewlines), { comment: 'First paragraph.\n\nSecond\tparagraph.' });
  assert.deepEqual(r.parseComposed(rawNewlines), { comment: 'First paragraph.\n\nSecond paragraph.' });

  // 2. Markdown code fences plus trailing commentary containing {braces}.
  const fencedTrailing = '```json\n{"comment":"Take Gate 4 for {private} pickups.\nSecond line."}\n```\nNote: {ignore this extra block}';
  assert.deepEqual(r.parseComposed(fencedTrailing), { comment: 'Take Gate 4 for {private} pickups.\nSecond line.' });

  // 3. Unescaped inner double quotes inside "comment" wrapper.
  const innerQuotes = '{"comment":"Ask for "Meter Taxi" at Level 1.\\nPrivate cars wait at Gate 3."}';
  assert.deepEqual(r.parseComposed(innerQuotes), { comment: 'Ask for "Meter Taxi" at Level 1.\nPrivate cars wait at Gate 3.' });

  const fencedInnerQuotes = '```json\n{"comment": "Locals call it "the easy pier" for families."}\n```\nExtra {note}';
  assert.deepEqual(r.parseComposed(fencedInnerQuotes), { comment: 'Locals call it "the easy pier" for families.' });

  // 4. Plain non-JSON text, empty comments, truncated JSON, and objects without "comment" still return null.
  assert.equal(r.parseComposed('nope'), null);
  assert.equal(r.parseComposed('sorry, I cannot help with that'), null);
  assert.equal(r.parseComposed('{"comment":""}'), null);
  assert.equal(r.parseComposed('{"comment":"   "}'), null);
  assert.equal(r.parseComposed('{"other":"hello"}'), null);
  assert.equal(r.parseComposed('{"comment":"truncated without closing'), null);
});

test('shouldIncludeWebBookingCta restricts https://waydidi.com strictly to travelthailandgroup private transfer / driver / A-to-B transport posts', () => {
  assert.equal(r.WEB_BOOKING_URL, 'https://waydidi.com');
  assert.equal(r.WEB_BOOKING_CTA_GROUPS.has('travelthailandgroup'), true);

  const baseSales = { kind: 'transport', replyType: 'sales', route: null, question: '' };
  const baseAdj = { kind: 'transport', replyType: 'adjacent', route: null, question: '' };

  // Positive: case-insensitive & trimmed groupKey + A-to-B routed.route
  assert.equal(
    r.shouldIncludeWebBookingCta({
      groupKey: '  TravelThailandGroup ',
      routed: { ...baseSales, route: { pickup: 'BKK', dropoff: 'Pattaya', passengers: 2, bags: 2 } },
      postText: 'Any recommendations?',
    }),
    true,
  );

  // Positive: EN/TH/ZH/RU/KO private transfer / driver / A-to-B asks without routed.route
  const positivePosts = [
    [baseSales, 'Looking for a reliable private driver in Bangkok'],
    [baseSales, 'Need an airport transfer next Friday night'],
    [baseSales, 'Can anyone recommend a chauffeur or private van with driver?'],
    [baseAdj, 'How to get from Suvarnabhumi airport to Hua Hin with 4 suitcases?'],
    [baseAdj, 'Best way to get from Bangkok to Koh Chang with two toddlers?'],
    [baseSales, 'Airport pickup and drop-off for 6 people'],
    [baseSales, 'How much is a taxi from DMK to Pattaya?'],
    [baseSales, 'ต้องการเหมารถตู้พร้อมคนขับจากสนามบินสุวรรณภูมิไปพัทยา'],
    [baseSales, '请问曼谷素万那普机场接机包车推荐'],
    [baseSales, 'Посоветуйте надежный трансфер из аэропорта Бангкока в Паттайю'],
    [baseSales, '방콕 공항 픽업 프라이빗 차량 추천 부탁드려요'],
  ];
  for (const [routed, postText] of positivePosts) {
    assert.equal(
      r.shouldIncludeWebBookingCta({ groupKey: 'travelthailandgroup', routed, postText }),
      true,
      `expected true for: ${postText}`,
    );
  }

  // Positive via routed.question even if postText is sparse
  assert.equal(
    r.shouldIncludeWebBookingCta({
      groupKey: 'TRAVELTHAILANDGROUP',
      routed: { ...baseAdj, question: 'Private airport transfer from Phuket Airport to Kata' },
      postText: 'Landing late tonight, help?',
    }),
    true,
  );

  // Negative: other groups and manual /c (missing groupKey)
  const withRoute = { ...baseSales, route: { pickup: 'BKK', dropoff: 'Pattaya', passengers: 2, bags: 2 } };
  assert.equal(r.shouldIncludeWebBookingCta({ groupKey: undefined, routed: withRoute, postText: 'Need a private transfer BKK to Pattaya' }), false);
  assert.equal(r.shouldIncludeWebBookingCta({ groupKey: '', routed: withRoute, postText: 'Need a private transfer BKK to Pattaya' }), false);
  assert.equal(r.shouldIncludeWebBookingCta({ groupKey: 'kohchangcommunity', routed: withRoute, postText: 'Need a private transfer BKK to Pattaya' }), false);
  assert.equal(r.shouldIncludeWebBookingCta({ groupKey: 'phukettravel', routed: withRoute, postText: 'Need a private transfer BKK to Pattaya' }), false);

  // Negative: wrong kind or replyType
  assert.equal(r.shouldIncludeWebBookingCta({ groupKey: 'travelthailandgroup', routed: { kind: 'travel', replyType: 'info', route: null }, postText: 'Need a private transfer BKK to Pattaya' }), false);
  assert.equal(r.shouldIncludeWebBookingCta({ groupKey: 'travelthailandgroup', routed: { kind: 'other', replyType: 'social', route: null }, postText: 'Need a private transfer BKK to Pattaya' }), false);
  assert.equal(r.shouldIncludeWebBookingCta({ groupKey: 'travelthailandgroup', routed: { kind: 'travel', replyType: 'sales', route: withRoute.route }, postText: 'Need a private transfer BKK to Pattaya' }), false);

  // Negative: pure itinerary / sightseeing / island-tour-only / non-transport transfer phrases
  const negativePosts = [
    'We will spend 9 days in Phuket (Kata) from Nov 7 to Nov 16. Any suggestions of what to do?',
    'What should we do for 5 days in Chiang Mai with kids? Any itinerary ideas?',
    'Looking for a good tour company for a Phi Phi island hopping tour with hotel pickup',
    'Should we book James Bond island day trips on Klook or locally in Ao Nang?',
    'Can we pay our hotel deposit by bank transfer from abroad?',
  ];
  for (const postText of negativePosts) {
    assert.equal(
      r.shouldIncludeWebBookingCta({ groupKey: 'travelthailandgroup', routed: baseAdj, postText }),
      false,
      `expected false for: ${postText}`,
    );
  }
});

test('WEB_BOOKING_CLOSINGS have 3-5 clean paired lines per mood and withClosing rotates + handles existing WhatsApp edge cases', () => {
  const wa = '+66 63 206 4884';
  const all = [];
  for (const mood of r.MOODS) {
    const lines = r.WEB_BOOKING_CLOSINGS[mood];
    assert.ok(lines.length >= 3 && lines.length <= 5, `${mood} expected 3-5 lines, got ${lines.length}`);
    for (const l of lines) {
      assert.ok(l.includes('https://waydidi.com'), `missing booking URL: ${l}`);
      assert.ok(l.includes('WhatsApp {n}'), `missing WhatsApp {n}: ${l}`);
      const rendered = l.replace('{n}', wa);
      assert.equal(qrSales(rendered), true, `must pass replier isSalesComment QR check: ${rendered}`);
      assert.doesNotMatch(rendered, /—/, `no em dash: ${rendered}`);
      assert.doesNotMatch(rendered, /[*_`]/, `no markdown: ${rendered}`);
      assert.doesNotMatch(rendered, aiCliches, `no AI cliches: ${rendered}`);
      assert.doesNotMatch(rendered, /[.!?]\s+\S/, `must be 1 sentence: ${rendered}`);
      all.push(rendered);
    }
  }
  assert.equal(new Set(all).size, all.length, 'every web-booking closing line is unique');

  // Neutral fallback uses price + unsure web-booking closings.
  const neutralWeb = [...r.WEB_BOOKING_CLOSINGS.price, ...r.WEB_BOOKING_CLOSINGS.unsure].map((l) => l.replace('{n}', wa));
  for (const mood of ['none', undefined, 'angry']) {
    const line = r.withClosing('sales', 'Direct car takes 2 hours.', wa, 3, { mood, includeWebBooking: true }).split('\n\n')[1];
    assert.ok(neutralWeb.includes(line), String(mood));
  }

  // Rotation per group: sees every line of a mood before repeating oldest.
  const recent = [];
  const count = r.WEB_BOOKING_CLOSINGS.price.length;
  for (let i = 0; i < count; i++) {
    const c = r.withClosing('sales', `Route tip ${i}.`, wa, 0, { mood: 'price', recent, includeWebBooking: true });
    recent.unshift(c);
  }
  const used = recent.map((c) => c.split('\n\n')[1]);
  assert.equal(new Set(used).size, count);
  const next = r.withClosing('sales', 'Route tip again.', wa, 0, { mood: 'price', recent, includeWebBooking: true }).split('\n\n')[1];
  assert.equal(next, used[used.length - 1]);

  // Trailing qualifying question is still stripped before web-booking closing.
  const seam = r.withClosing('adjacent', 'The expressway takes 2 hours. When do you land?', wa, 0, { mood: 'stressed', includeWebBooking: true });
  assert.doesNotMatch(seam, /When do you land\?/);
  assert.match(seam, /https:\/\/waydidi\.com/);
  assert.match(seam, /WhatsApp \+66 63 206 4884/);

  // Edge case: body already has WhatsApp without waydidi.com -> appends fallback web-booking sentence.
  const withWaOnly = r.withClosing('sales', 'Final fare is confirmed on WhatsApp +66 63 206 4884.', wa, 0, { mood: 'price', includeWebBooking: true });
  assert.equal(
    withWaOnly,
    'Final fare is confirmed on WhatsApp +66 63 206 4884.\n\nYou can also check fixed private-transfer rates and book online at https://waydidi.com.',
  );

  // Already has both WhatsApp and waydidi.com -> untouched (no duplicate link).
  const withBoth = r.withClosing('sales', 'Book at https://waydidi.com or message WhatsApp +66 63 206 4884.', wa, 0, { mood: 'price', includeWebBooking: true });
  assert.equal(withBoth, 'Book at https://waydidi.com or message WhatsApp +66 63 206 4884.');

  // Without includeWebBooking, existing WhatsApp body stays untouched (no link).
  const waNoWeb = r.withClosing('sales', 'Final fare is confirmed on WhatsApp +66 63 206 4884.', wa, 0, { mood: 'price', includeWebBooking: false });
  assert.equal(waNoWeb, 'Final fare is confirmed on WhatsApp +66 63 206 4884.');

  // Info and social never get the web booking link even if includeWebBooking is passed.
  assert.doesNotMatch(r.withClosing('info', 'Karon is quieter.', wa, 0, { includeWebBooking: true }), /waydidi\.com/);
  assert.doesNotMatch(r.withClosing('social', 'Welcome!', wa, 0, { includeWebBooking: true }), /waydidi\.com/);
});

test('cleanComment strips Markdown formatting for plain-text Facebook comments while preserving paragraphs, phone numbers, and spaced arithmetic', () => {
  // Exact user example with multi-paragraph body and WhatsApp phone number.
  const phuketRaw = [
    '**Head into Phuket Town for your wait, not the airport.** The Sino-Portuguese streets and cafes make a 5-hour layover fly by.',
    '',
    '* Grab coffee on *Thalang Road*',
    '  * Keep your bags in the trunk with a private driver',
    '',
    "Drop your arrival date here or message WhatsApp +66 63 206 4884 and we'll confirm the exact all-in fare.",
  ].join('\n');
  assert.equal(
    r.cleanComment(phuketRaw),
    [
      'Head into Phuket Town for your wait, not the airport. The Sino-Portuguese streets and cafes make a 5-hour layover fly by.',
      '',
      '- Grab coffee on Thalang Road',
      '- Keep your bags in the trunk with a private driver',
      '',
      "Drop your arrival date here or message WhatsApp +66 63 206 4884 and we'll confirm the exact all-in fare.",
    ].join('\n'),
  );

  // Headings, underline, bold+italic, inline code, unmatched **, and em dashes.
  const mixed = [
    '# Phuket Layover Guide',
    '## Quick tips',
    'Take the *early* ferry, book __door to door__, and check `Grab` — no hassle.',
    '***Important:*** avoid rush hour **unclosed bold',
  ].join('\n');
  assert.equal(
    r.cleanComment(mixed),
    [
      'Phuket Layover Guide',
      'Quick tips',
      'Take the early ferry, book door to door, and check Grab, no hassle.',
      'Important: avoid rush hour unclosed bold',
    ].join('\n'),
  );

  // Non-Markdown preservation: spaced arithmetic, star ratings, hashtags, snake_case, phone numbers, paragraph breaks.
  const keep = 'Budget 2 * 3 = 6 or 5 * 100 = 500 THB for 4* and 5* hotels in #Phuket.\n\nRef code_foo__bar, WhatsApp +66 63 206 4884.';
  assert.equal(r.cleanComment(keep), keep);
});
