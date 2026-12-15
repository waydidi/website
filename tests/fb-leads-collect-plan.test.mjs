import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const loadExt = (file, extra = {}) => {
  const src = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/' + file, import.meta.url)), 'utf8');
  const box = { URL, Date, Math, Object, Array, String, Number, Boolean, RegExp, encodeURIComponent, ...extra };
  box.self = box;
  vm.createContext(box);
  vm.runInContext(src, box);
  return box;
};

const CP = loadExt('collect-plan.js').WaydidiCollectPlan;
const plain = (x) => JSON.parse(JSON.stringify(x));

test('collect-plan: strict key and URL validation blocks traversal, query injection, non-Facebook URLs, and reserved paths', () => {
  assert.equal(CP.validGroupKey('khaolakcommunity'), 'khaolakcommunity');
  assert.equal(CP.validGroupKey('984508081894004'), '984508081894004');
  assert.equal(CP.validGroupKey('phuket.travel_tips-2026'), 'phuket.travel_tips-2026');

  for (const bad of ['', '   ', '.', '..', 'a..b', '../admin', 'foo/bar', 'foo?x=1', 'foo#bar', 'javascript:alert(1)', 'feed', 'discover', 'joins', 'search', 'create', 'notifications', 'requests', 'settings', 'about', 'FEED', 'a'.repeat(101), null, 42]) {
    assert.equal(CP.validGroupKey(bad), '', 'should reject: ' + String(bad));
    assert.equal(CP.buildCollectGroupUrl(bad), null);
  }

  assert.equal(
    CP.buildCollectGroupUrl('khaolakcommunity'),
    'https://www.facebook.com/groups/khaolakcommunity/?sorting_setting=CHRONOLOGICAL',
  );

  assert.equal(CP.extractGroupKeyFromUrl('https://www.facebook.com/groups/phukettravel/?sorting_setting=CHRONOLOGICAL'), 'phukettravel');
  assert.equal(CP.extractGroupKeyFromUrl('https://web.facebook.com/groups/123456789/posts/9999999/'), '123456789');
  for (const badUrl of [
    'http://www.facebook.com/groups/phukettravel/',
    'https://evil.facebook.com/groups/phukettravel/',
    'https://www.facebook.com/groups/feed/',
    'https://www.facebook.com/groups/..%2Fadmin/',
    'javascript:alert(1)',
    'data:text/html,hi',
    'https://www.facebook.com/marketplace/',
  ]) {
    assert.equal(CP.extractGroupKeyFromUrl(badUrl), '', 'should reject URL: ' + badUrl);
  }

  assert.equal(
    CP.validFollowupPostUrl('https://www.facebook.com/groups/phuket/posts/123456789/'),
    'https://www.facebook.com/groups/phuket/posts/123456789/',
  );
  assert.equal(
    CP.validFollowupPostUrl('https://www.facebook.com/groups/phuket/posts/pfbid02abcDEF123456789/'),
    'https://www.facebook.com/groups/phuket/posts/pfbid02abcDEF123456789/',
  );
  for (const badPost of [
    'https://evil.com/groups/phuket/posts/123456789/',
    'https://www.facebook.com/groups/feed/posts/123456789/',
    'https://www.facebook.com/groups/phuket/posts/123456789/?x=1',
    'javascript:alert(1)',
  ]) {
    assert.equal(CP.validFollowupPostUrl(badPost), null, 'should reject followup post URL: ' + badPost);
  }

  assert.equal(
    CP.canonicalPostUrl('https://web.facebook.com/groups/phuket/permalink/123456789/?ref=share'),
    'https://www.facebook.com/groups/phuket/posts/123456789/',
  );
  assert.equal(
    CP.canonicalPostUrl('https://www.facebook.com/groups/phuket/?multi_permalinks=987654321,111111111'),
    'https://www.facebook.com/groups/phuket/posts/987654321/',
  );
});

test('collect-plan: deterministic sorting (enabled -> Never -> stalest -> name) and age/stale formatting', () => {
  const now = 1_700_000_000_000;
  const groups = [
    { key: 'fresh', name: 'Fresh Group', lastCollectedAt: now - 30 * 60_000, lastLeads: 4, enabled: true },
    { key: 'disabled_never', name: 'AAA Disabled', lastCollectedAt: null, lastLeads: 0, enabled: false },
    { key: 'stale', name: 'Stale Group', lastCollectedAt: now - 18 * 3_600_000, lastLeads: 9, enabled: true },
    { key: 'never_b', name: 'Beta Never', lastCollectedAt: null, lastLeads: 0, enabled: true },
    { key: 'never_a', name: 'Alpha Never', lastCollectedAt: null, lastLeads: 0, enabled: true },
    { key: 'bad/../key', name: 'Injected', lastCollectedAt: null, lastLeads: 0, enabled: true },
  ];

  const sorted = plain(CP.sortCollectGroups(groups));
  assert.deepEqual(sorted.map((g) => g.key), ['never_a', 'never_b', 'stale', 'fresh', 'disabled_never']);
  assert.equal(CP.nextCollectGroup(groups).key, 'never_a');
  assert.equal(CP.nextCollectGroup([{ key: 'x', name: 'X', lastCollectedAt: null, lastLeads: 0, enabled: false }]), null);

  assert.equal(CP.countDue(groups, now), 3, '2 Never + 1 stale >=12h (disabled excluded)');
  assert.equal(CP.isStale(null, now), true);
  assert.equal(CP.isStale(now - 11 * 3_600_000, now), false);
  assert.equal(CP.isStale(now - 12 * 3_600_000, now), true);

  assert.equal(CP.formatAge(null, now, 0), 'Never collected');
  assert.equal(CP.formatAge(now - 20_000, now, 0), 'Last collected: just now');
  assert.equal(CP.formatAge(now - 15 * 60_000, now, 0), 'Last collected: 15m ago');
  assert.equal(CP.formatAge(now - 5 * 3_600_000, now, 3), 'Last collected: 5h ago · 3 leads');
  assert.equal(CP.formatAge(now - 18 * 3_600_000, now, 9), 'Last collected: 18h ago · 9 leads');
  assert.equal(CP.formatAge(now - 50 * 3_600_000, now, 0), 'Last collected: 2d ago');
});

test('collect-plan: upsert (run), browse touch (existing only), add/toggle/remove, and 50-group cap', () => {
  const now = 1_700_000_000_000;
  // Browse does not add unknown groups
  const b0 = CP.touchExistingCollectGroup([], { key: 'casual', name: 'Casual', leads: 2, now });
  assert.equal(b0.changed, false);
  assert.equal(b0.groups.length, 0);

  // Run upserts a new group
  const r1 = CP.upsertCollectGroup([], { key: 'phuket', name: 'Phuket Travel', leads: 7, now });
  assert.equal(r1.changed, true);
  assert.deepEqual(plain(r1.groups), [{ key: 'phuket', name: 'Phuket Travel', lastCollectedAt: now, lastLeads: 7, enabled: true }]);

  // Browse updates existing timestamp without wiping lastLeads when leads === 0
  const b1 = CP.touchExistingCollectGroup(r1.groups, { key: 'phuket', name: 'Phuket Travel Tips', leads: 0, now: now + 5000 });
  assert.equal(b1.changed, true);
  assert.equal(b1.groups[0].lastCollectedAt, now + 5000);
  assert.equal(b1.groups[0].lastLeads, 7);
  assert.equal(b1.groups[0].name, 'Phuket Travel Tips');

  // Cap at 50
  let list = [];
  for (let i = 1; i <= 50; i++) list = CP.addCollectGroup(list, { key: 'group' + i, name: 'Group ' + i }).groups;
  assert.equal(list.length, 50);
  const overflow = CP.addCollectGroup(list, { key: 'group51', name: 'Group 51' });
  assert.equal(overflow.added, false);
  assert.ok(overflow.error);
});

test('background.js v2.0: serialized collect rotation, strict URL construction, and zero-alarm follow-up monitor', async () => {
  const bgSource = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/background.js', import.meta.url)), 'utf8');
  const localStore = { token: 't'.repeat(32) };
  const sessionStore = {};
  const createdTabs = [];
  const removedTabs = [];
  const alarmsCreated = [];
  const fetchBodies = [];
  let nextTabId = 200;
  let fetchHandler = async () => ({ status: 200, ok: true, json: async () => ({}) });
  let onMessageFn = null;
  let onRemovedFn = null;

  const bgSandbox = {
    console,
    URL,
    Date,
    Math,
    Object,
    Array,
    Promise,
    JSON,
    String,
    Number,
    Boolean,
    RegExp,
    Uint8Array,
    TextEncoder: globalThis.TextEncoder,
    crypto: globalThis.crypto,
    encodeURIComponent,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
    importScripts: (...files) => {
      for (const f of files) {
        const s = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/' + f, import.meta.url)), 'utf8');
        vm.runInContext(s, bgSandbox);
      }
    },
    fetch: async (_url, opts) => {
      const body = JSON.parse(opts.body);
      fetchBodies.push(body);
      return fetchHandler(body);
    },
    chrome: {
      action: { setBadgeText: () => {}, setBadgeBackgroundColor: () => {} },
      alarms: {
        create: (name, info) => alarmsCreated.push({ name, info }),
        clear: () => {},
        onAlarm: { addListener: () => {} },
      },
      tabs: {
        create: async ({ url }) => { const t = { id: ++nextTabId, url }; createdTabs.push(t); return t; },
        remove: async (id) => { removedTabs.push(id); },
        onRemoved: { addListener: (fn) => { onRemovedFn = fn; } },
      },
      storage: {
        local: {
          get: async (defs) => {
            const out = {};
            for (const k of Object.keys(defs)) out[k] = k in localStore ? JSON.parse(JSON.stringify(localStore[k])) : defs[k];
            return out;
          },
          set: async (patch) => { Object.assign(localStore, JSON.parse(JSON.stringify(patch))); },
        },
        session: {
          get: async (defs) => {
            const out = {};
            for (const k of Object.keys(defs)) out[k] = k in sessionStore ? JSON.parse(JSON.stringify(sessionStore[k])) : defs[k];
            return out;
          },
          set: async (patch) => { Object.assign(sessionStore, JSON.parse(JSON.stringify(patch))); },
        },
      },
      runtime: {
        id: 'ext-v2',
        onMessage: { addListener: (fn) => { onMessageFn = fn; } },
      },
    },
  };
  bgSandbox.self = bgSandbox;
  vm.createContext(bgSandbox);
  vm.runInContext(bgSource, bgSandbox);

  const sendMsg = (msg, tabId) => new Promise((resolve) => {
    onMessageFn(msg, { id: 'ext-v2', tab: tabId ? { id: tabId } : undefined }, resolve);
  });

  // 1. Concurrent collect-add + collect-touch serialized without losing writes
  const [a1, a2] = await Promise.all([
    sendMsg({ type: 'collect-add', key: 'khaolak', name: 'Khao Lak Community' }),
    sendMsg({ type: 'collect-add', key: 'phuket', name: 'Phuket Travel' }),
  ]);
  assert.equal(a1.ok, true);
  assert.equal(a2.ok, true);
  assert.equal(localStore.collectGroups.length, 2);

  // Browse touch on unsaved group does not add it; run touch on saved group updates timestamp
  await sendMsg({ type: 'collect-touch', mode: 'browse', key: 'unsavedgroup', name: 'Unsaved', leads: 3 });
  assert.equal(localStore.collectGroups.length, 2);
  await sendMsg({ type: 'collect-touch', mode: 'run', key: 'khaolak', name: 'Khao Lak Community', leads: 5 });

  // Open next opens phuket (Never collected beats just-collected khaolak) with chronological URL
  const opened = await sendMsg({ type: 'collect-open-next' });
  assert.equal(opened.ok, true);
  assert.equal(opened.key, 'phuket');
  assert.equal(createdTabs[0].url, 'https://www.facebook.com/groups/phuket/?sorting_setting=CHRONOLOGICAL');

  // Open group rejects invalid/traversal/reserved keys (fail closed)
  for (const bad of ['../evil', 'feed', 'https://evil.com', 'a/b']) {
    const res = await sendMsg({ type: 'collect-open-group', key: bad });
    assert.equal(res.ok, false);
  }
  assert.equal(createdTabs.length, 1, 'no tab opened for invalid keys');

  // 2. Follow-up monitor: filters invalid URLs, opens #waydidi-followup=<id>, deduplicates hits, zero chrome.alarms
  fetchHandler = async (b) => {
    if (b.action === 'followups') {
      return {
        status: 200,
        ok: true,
        json: async () => ({
          leads: [
            { id: '1111111111111111', url: 'https://www.facebook.com/groups/phuket/posts/5555555/', groupName: 'Phuket Travel', postedAt: '2026-11-05T00:00:00Z', commentPrefix: 'Hi! Private car' },
            { id: '2222222222222222', url: 'https://evil.com/groups/phuket/posts/6666666/', groupName: 'Evil', postedAt: '2026-11-05T00:00:00Z', commentPrefix: 'Bad' },
          ],
        }),
      };
    }
    if (b.action === 'followup_hit') return { status: 200, ok: true, json: async () => ({ done: 'notified' }) };
    return { status: 200, ok: true, json: async () => ({}) };
  };

  const fStart = await sendMsg({ type: 'followup-start' });
  assert.equal(fStart.ok, true);
  assert.equal(fStart.total, 1, 'invalid evil.com URL dropped before opening');
  assert.equal(createdTabs[1].url, 'https://www.facebook.com/groups/phuket/posts/5555555/#waydidi-followup=1111111111111111');
  assert.equal(alarmsCreated.length, 0, 'zero chrome.alarms created for follow-ups');

  const isFup = await sendMsg({ type: 'is-followup-tab', id: '1111111111111111' }, createdTabs[1].id);
  assert.equal(isFup.followup, true);
  assert.equal(isFup.lead.id, '1111111111111111');

  // Hit reported once; duplicate snippet blocked locally before hitting server again;
  // localStore.followupSent stores only 24-char lowercase hex SHA-256 hashes (zero plaintext substrings).
  localStore.followupSent = ['legacy-plaintext:081-555-9999'];
  const h1 = await sendMsg({ type: 'followup-hit', id: '1111111111111111', snippet: 'How much for 4 pax? Call 081-555-1234' }, createdTabs[1].id);
  const h2 = await sendMsg({ type: 'followup-hit', id: '1111111111111111', snippet: 'how much for 4 pax? call 081-555-1234' }, createdTabs[1].id);
  assert.deepEqual(plain(h1), { ok: true, done: 'notified' });
  assert.deepEqual(plain(h2), { ok: true, done: 'duplicate' });
  const hitCalls = fetchBodies.filter((b) => b.action === 'followup_hit');
  assert.equal(hitCalls.length, 1);
  assert.deepEqual(plain(hitCalls[0]), { action: 'followup_hit', id: '1111111111111111', snippet: 'How much for 4 pax? Call 081-555-1234' });
  assert.equal(Array.isArray(localStore.followupSent), true);
  assert.equal(localStore.followupSent.length, 1, 'legacy plaintext scrubbed and only 1 hash stored');
  assert.match(localStore.followupSent[0], /^[0-9a-f]{24}$/, 'followupSent stores 24-char lowercase hex SHA-256 hash');
  const serializedSent = JSON.stringify(localStore.followupSent).toLowerCase();
  for (const forbidden of ['how much', '4 pax', '081-555-1234', '081-555-9999', 'legacy-plaintext', '1111111111111111:']) {
    assert.equal(serializedSent.includes(forbidden), false, 'followupSent must never contain plaintext: ' + forbidden);
  }

  // Done closes tab and marks finished
  await sendMsg({ type: 'followup-done', status: 'ok', found: 1 }, createdTabs[1].id);
  assert.deepEqual(removedTabs, [createdTabs[1].id]);
  assert.equal(localStore.followupRun.active, false);
  assert.equal(localStore.followupRun.found, 1);

  // Passive match hits cache for canonical URL (including web.facebook.com permalink variant)
  const pm = await sendMsg({ type: 'followup-passive-match', url: 'https://web.facebook.com/groups/phuket/permalink/5555555/?ref=share' });
  assert.deepEqual(plain(pm), { lead: { id: '1111111111111111', commentPrefix: 'Hi! Private car' } });

  // Manual tab close stops an active follow-up run
  await sendMsg({ type: 'followup-start' });
  const activeTabId = createdTabs[2].id;
  await onRemovedFn(activeTabId);
  assert.equal(localStore.followupRun.active, false);
  assert.match(localStore.followupRun.message, /Stopped/);
  assert.equal(alarmsCreated.length, 0, 'still zero chrome.alarms');
});

test('collect-plan: nextCollectGroupExcluding skips visited keys case-insensitively and returns null when exhausted', () => {
  const groups = [
    { key: 'KhaoLakGroup', name: 'Khao Lak Community', lastCollectedAt: null, enabled: true },
    { key: 'phuket.tips', name: 'Phuket Travel Tips', lastCollectedAt: 1000, enabled: true },
    { key: 'krabi_expats', name: 'Krabi Expats', lastCollectedAt: 2000, enabled: true },
    { key: 'disabled_group', name: 'Disabled Group', lastCollectedAt: null, enabled: false },
  ];

  assert.equal(CP.nextCollectGroup(groups).key, 'KhaoLakGroup');
  assert.equal(CP.nextCollectGroupExcluding(groups, ['khaolakgroup']).key, 'phuket.tips');
  assert.equal(CP.nextCollectGroupExcluding(groups, ['KHAOLAKGROUP', 'PHUKET.TIPS']).key, 'krabi_expats');
  assert.equal(CP.nextCollectGroupExcluding(groups, ['khaolakgroup', 'phuket.tips', 'krabi_expats']), null);
  // Ignores invalid keys in excludedKeys safely
  assert.equal(CP.nextCollectGroupExcluding(groups, ['', '../evil', 'feed']).key, 'KhaoLakGroup');
});

test('collect-plan: isChronologicalGroupUrl, shouldUseTwoPass, and two-pass sweep ordering (all groups today first -> then previous)', () => {
  assert.equal(CP.isChronologicalGroupUrl('https://www.facebook.com/groups/phuket/?sorting_setting=CHRONOLOGICAL'), true);
  assert.equal(CP.isChronologicalGroupUrl('https://web.facebook.com/groups/phuket?sorting_setting=CHRONOLOGICAL&ref=1'), true);
  for (const nonChrono of [
    'https://www.facebook.com/groups/phuket/',
    'https://www.facebook.com/groups/phuket/?sorting_setting=TOP_POSTS',
    'https://www.facebook.com/groups/phuket/posts/1234567/?sorting_setting=CHRONOLOGICAL',
    'https://www.facebook.com/groups/feed/?sorting_setting=CHRONOLOGICAL',
    'https://evil.com/groups/phuket/?sorting_setting=CHRONOLOGICAL',
    'not-a-url',
  ]) {
    assert.equal(CP.isChronologicalGroupUrl(nonChrono), false, 'should reject non-chronological: ' + nonChrono);
  }

  const groups = [
    { key: 'g1', name: 'Group One', lastCollectedAt: null, enabled: true },
    { key: 'g2', name: 'Group Two', lastCollectedAt: 1000, enabled: true },
    { key: 'g3', name: 'Group Three', lastCollectedAt: 2000, enabled: true },
    { key: 'disabled', name: 'Disabled', lastCollectedAt: null, enabled: false },
  ];

  assert.equal(CP.shouldUseTwoPass(groups, 'g1', false), false);
  assert.equal(CP.shouldUseTwoPass([{ key: 'g1', name: 'G1', enabled: true }], 'g1', true), false);
  assert.equal(CP.shouldUseTwoPass([{ key: 'g1', name: 'G1', enabled: true }], 'g2', true), true);
  assert.equal(CP.shouldUseTwoPass(groups, 'g1', true), true);

  // Pass 1 sweeps g1 -> g2 -> g3; g1 & g3 stopped with today_done (queued for Pass 2), g2 reached end (not queued).
  const s1 = CP.nextTwoPassStep(groups, { pass: 'today', pass1Visited: ['g1'], previousQueue: ['g1'], pass2Visited: [] });
  assert.equal(s1.pass, 'today');
  assert.equal(s1.group.key, 'g2');

  const s2 = CP.nextTwoPassStep(groups, { pass: 'today', pass1Visited: ['g1', 'g2'], previousQueue: ['g1'], pass2Visited: [] });
  assert.equal(s2.pass, 'today');
  assert.equal(s2.group.key, 'g3');

  // After g3 finishes Pass 1, rolls into Pass 2 ("previous") starting with g1, then g3, skipping g2
  const s3 = CP.nextTwoPassStep(groups, { pass: 'today', pass1Visited: ['g1', 'g2', 'g3'], previousQueue: ['g1', 'g3'], pass2Visited: [] });
  assert.equal(s3.pass, 'previous');
  assert.equal(s3.group.key, 'g1');

  const s4 = CP.nextTwoPassStep(groups, { pass: 'previous', pass1Visited: ['g1', 'g2', 'g3'], previousQueue: ['g1', 'g3'], pass2Visited: ['g1'] });
  assert.equal(s4.pass, 'previous');
  assert.equal(s4.group.key, 'g3');

  const s5 = CP.nextTwoPassStep(groups, { pass: 'previous', pass1Visited: ['g1', 'g2', 'g3'], previousQueue: ['g1', 'g3'], pass2Visited: ['g1', 'g3'] });
  assert.equal(s5, null);

  // Disabled mid-sweep group is skipped in Pass 2
  const groupsWithG3Disabled = groups.map((g) => (g.key === 'g3' ? { ...g, enabled: false } : g));
  assert.equal(
    CP.nextTwoPassStep(groupsWithG3Disabled, { pass: 'previous', pass1Visited: ['g1', 'g2', 'g3'], previousQueue: ['g1', 'g3'], pass2Visited: ['g1'] }),
    null,
  );
});
