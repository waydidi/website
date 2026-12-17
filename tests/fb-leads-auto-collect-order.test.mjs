import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const loadExt = (file, extra = {}) => {
  const src = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/' + file, import.meta.url)), 'utf8');
  const box = { URL, Date, Math, Object, Array, String, Number, Boolean, RegExp, encodeURIComponent, ...extra };
  box.self = box;
  box.window = box;
  vm.createContext(box);
  vm.runInContext(src, box);
  return box;
};

const CP = loadExt('collect-plan.js').WaydidiCollectPlan;
const plain = (x) => JSON.parse(JSON.stringify(x));

test('collect-plan: parseCollectGroupInputs accepts FB group URLs & safe bare keys, dedupes in order, rejects unsafe/off-origin inputs', () => {
  const invalidInputs = [
    'http://www.facebook.com/groups/insecure',
    'https://evil.com/groups/phuket',
    'https://evil.facebook.com/groups/phuket',
    'https://facebook.com.evil.com/groups/phuket',
    'https://user:pass@www.facebook.com/groups/phuket',
    'https://www.facebook.com:8443/groups/phuket',
    'javascript:alert(1)',
    'data:text/html,hi',
    '..',
    'a..b',
    '../admin',
    'https://www.facebook.com/groups/..%2Fadmin/',
    'https://www.facebook.com/groups/feed/',
    'https://www.facebook.com/groups/discover',
    'www.facebook.com/groups/settings',
    'feed',
    'discover',
    'evil.com',
    'www.evil.com',
    'facebook.com',
    'foo/bar',
  ];
  const raw = [
    'https://www.facebook.com/groups/KhaoLakGroup/?sorting_setting=CHRONOLOGICAL',
    'https://web.facebook.com/groups/984508081894004/posts/1234567890/',
    'https://m.facebook.com/groups/phuket.tips/',
    'facebook.com/groups/krabi_expats, www.facebook.com/groups/samui-travel',
    'bkk.expats_2026   khaolakgroup', // duplicate of KhaoLakGroup (case-insensitive)
    ...invalidInputs,
  ].join('\n');

  const res = plain(CP.parseCollectGroupInputs(raw));
  assert.deepEqual(res.keys, [
    'KhaoLakGroup',
    '984508081894004',
    'phuket.tips',
    'krabi_expats',
    'samui-travel',
    'bkk.expats_2026',
  ]);
  assert.deepEqual(res.invalid, invalidInputs);
  assert.deepEqual(plain(CP.parseCollectGroupInputs(null)), { keys: [], invalid: [] });
  assert.deepEqual(plain(CP.parseCollectGroupInputs('   \n\t , ')), { keys: [], invalid: [] });
});

test('collect-plan: addCollectGroupsFromInput appends in order, counts dupes/invalids, and enforces 50-group cap', () => {
  const initial = [
    { key: 'GroupOne', name: 'Group One', lastCollectedAt: 1000, lastLeads: 4, enabled: true },
  ];

  const r1 = plain(
    CP.addCollectGroupsFromInput(
      initial,
      'https://www.facebook.com/groups/groupone/\nhttps://www.facebook.com/groups/groupTwo/\ngrouptwo\nhttps://evil.com/groups/bad\nGroupThree',
    ),
  );
  assert.equal(r1.error, null);
  assert.equal(r1.addedCount, 2);
  assert.equal(r1.skippedDuplicates, 2); // groupone (existing) + grouptwo (in-paste)
  assert.equal(r1.invalidCount, 1);
  assert.equal(r1.truncatedCount, 0);
  assert.deepEqual(
    r1.groups.map((g) => g.key),
    ['GroupOne', 'groupTwo', 'GroupThree'],
  );
  assert.deepEqual(r1.groups[1], {
    key: 'groupTwo',
    name: 'groupTwo',
    lastCollectedAt: null,
    lastLeads: 0,
    enabled: true,
  });

  // Empty & all-invalid inputs return clear errors
  const rEmpty = plain(CP.addCollectGroupsFromInput(initial, '   '));
  assert.equal(rEmpty.addedCount, 0);
  assert.ok(rEmpty.error);

  const rBad = plain(CP.addCollectGroupsFromInput(initial, 'https://evil.com/groups/a javascript:alert(1)'));
  assert.equal(rBad.addedCount, 0);
  assert.equal(rBad.invalidCount, 2);
  assert.ok(rBad.error);

  // Cap at 50: partial add succeeds with truncatedCount > 0, full list returns Limit error
  const fortyNine = Array.from({ length: 49 }, (_, i) => ({
    key: 'g' + (i + 1),
    name: 'G' + (i + 1),
    lastCollectedAt: null,
    lastLeads: 0,
    enabled: true,
  }));
  const rPartial = plain(CP.addCollectGroupsFromInput(fortyNine, 'g50\ng51\ng52'));
  assert.equal(rPartial.groups.length, 50);
  assert.equal(rPartial.addedCount, 1);
  assert.equal(rPartial.truncatedCount, 2);
  assert.equal(rPartial.error, null);

  const rFull = plain(CP.addCollectGroupsFromInput(rPartial.groups, 'g53\ng54'));
  assert.equal(rFull.groups.length, 50);
  assert.equal(rFull.addedCount, 0);
  assert.equal(rFull.truncatedCount, 2);
  assert.equal(rFull.error, 'Limit reached (50 groups).');
});

test('collect-plan: moveCollectGroup reorders cleanly, clamps at edges, and never mutates input', () => {
  const list = [
    { key: 'g1', name: 'Group 1', lastCollectedAt: 3000, lastLeads: 5, enabled: true },
    { key: 'g2', name: 'Group 2', lastCollectedAt: 2000, lastLeads: 2, enabled: true },
    { key: 'g3', name: 'Group 3', lastCollectedAt: null, lastLeads: 0, enabled: true },
  ];

  // Move g2 up -> [g2, g1, g3]
  const up = plain(CP.moveCollectGroup(list, 'G2', -1));
  assert.equal(up.changed, true);
  assert.deepEqual(up.groups.map((g) => g.key), ['g2', 'g1', 'g3']);
  assert.deepEqual(list.map((g) => g.key), ['g1', 'g2', 'g3'], 'input not mutated');

  // Move g2 up again at top boundary -> clamped, changed: false
  const top = plain(CP.moveCollectGroup(up.groups, 'g2', -1));
  assert.equal(top.changed, false);
  assert.deepEqual(top.groups.map((g) => g.key), ['g2', 'g1', 'g3']);

  // Move g2 down -> [g1, g2, g3]
  const down = plain(CP.moveCollectGroup(up.groups, 'g2', 1));
  assert.equal(down.changed, true);
  assert.deepEqual(down.groups.map((g) => g.key), ['g1', 'g2', 'g3']);

  // Move g3 down at bottom boundary -> clamped, changed: false
  const bottom = plain(CP.moveCollectGroup(down.groups, 'g3', 1));
  assert.equal(bottom.changed, false);

  // Unknown key / invalid delta -> changed: false
  assert.equal(CP.moveCollectGroup(list, 'missing', -1).changed, false);
  assert.equal(CP.moveCollectGroup(list, '../bad', 1).changed, false);
  assert.equal(CP.moveCollectGroup(list, 'g2', 0).changed, false);
});

test('collect-plan: orderedCollectGroups, nextCollectGroup, and nextCollectGroupExcluding honor custom vs stalest orderMode', () => {
  const groups = [
    { key: 'disabled_first', name: 'Disabled', lastCollectedAt: null, lastLeads: 0, enabled: false },
    { key: 'first_recent', name: 'Zeta Recent', lastCollectedAt: 9_000_000, lastLeads: 10, enabled: true },
    { key: 'second_older', name: 'Beta Older', lastCollectedAt: 5_000_000, lastLeads: 2, enabled: true },
    { key: 'third_never', name: 'Alpha Never', lastCollectedAt: null, lastLeads: 0, enabled: true },
  ];

  // orderedCollectGroups
  assert.deepEqual(
    plain(CP.orderedCollectGroups(groups, 'custom')).map((g) => g.key),
    ['disabled_first', 'first_recent', 'second_older', 'third_never'],
  );
  assert.deepEqual(
    plain(CP.orderedCollectGroups(groups, 'stalest')).map((g) => g.key),
    ['third_never', 'second_older', 'first_recent', 'disabled_first'],
  );

  // Backward compatibility when opts omitted -> stalest
  assert.equal(CP.nextCollectGroup(groups).key, 'third_never');
  assert.equal(CP.nextCollectGroupExcluding(groups, ['third_never']).key, 'second_older');

  // Custom order -> 1 -> 2 -> 3 skipping disabled & visited (case-insensitive)
  assert.equal(CP.nextCollectGroup(groups, { orderMode: 'custom' }).key, 'first_recent');
  assert.equal(CP.nextCollectGroupExcluding(groups, ['FIRST_RECENT'], { orderMode: 'custom' }).key, 'second_older');
  assert.equal(CP.nextCollectGroupExcluding(groups, ['first_recent', 'second_older'], { orderMode: 'custom' }).key, 'third_never');
  assert.equal(CP.nextCollectGroupExcluding(groups, ['first_recent', 'second_older', 'third_never'], { orderMode: 'custom' }), null);
});

test('runner.js v2.4.0: ignores legacy targetMode "posts", stops with "enough" only on maxLeads, supports Infinity caps and shrinking virtualized feeds', async () => {
  const runnerBox = loadExt('runner.js');
  const collect = runnerBox.WaydidiLeads.collect;
  assert.equal(runnerBox.WaydidiLeads.collectDefaults.targetMode, 'leads');

  function makeFakeWin(height = 40000) {
    let y = 0;
    const doc = {
      hidden: false,
      documentElement: { scrollHeight: height },
      addEventListener() {},
      removeEventListener() {},
    };
    return {
      innerHeight: 800,
      get scrollY() { return y; },
      location: { pathname: '/groups/test/' },
      document: doc,
      scrollBy({ top }) { y = Math.max(0, y + top); },
      scrollTo({ top }) { y = top; },
    };
  }

  // Legacy targetMode: "posts" with 0 leads & finite maxPosts -> hits "looked" safety stop (NOT "enough")
  const rLegacyZero = await collect({
    win: makeFakeWin(),
    targetMode: 'posts',
    maxPosts: 12,
    maxLeads: 50,
    sleep: async () => {},
    rng: () => 0.5,
    scan: async () => ({ posts: 4, leads: 0, visible: 6 }),
  });
  assert.deepEqual(plain(rLegacyZero), { reason: 'looked', posts: 12, leads: 0, steps: 2, read: true });

  // Legacy targetMode: "posts" stops with "enough" as soon as leads >= maxLeads (even before maxPosts)
  const rLegacyLeads = await collect({
    win: makeFakeWin(),
    targetMode: 'posts',
    maxPosts: 100,
    maxLeads: 6,
    sleep: async () => {},
    rng: () => 0.5,
    scan: async () => ({ posts: 4, leads: 3, visible: 6 }),
  });
  assert.deepEqual(plain(rLegacyLeads), { reason: 'enough', posts: 8, leads: 6, steps: 1, read: true });

  // maxPosts: Infinity + maxSteps: Infinity collects 30 leads past >1,000 non-lead posts and >1,500 steps
  let sparseCalls = 0;
  const rUnlimited = await collect({
    win: makeFakeWin(2_000_000),
    maxLeads: 30,
    maxPosts: Infinity,
    maxSteps: Infinity,
    sleep: async () => {},
    rng: () => 0.5,
    scan: async () => {
      sparseCalls++;
      return { posts: 2, leads: sparseCalls % 55 === 0 ? 1 : 0, visible: 6 };
    },
  });
  assert.equal(rUnlimited.reason, 'enough');
  assert.equal(rUnlimited.leads, 30);
  assert.ok(rUnlimited.posts > 1000, 'looked past >1,000 posts without hitting "looked"');
  assert.ok(rUnlimited.steps > 1500, 'scrolled past >1,500 steps without hitting "steps"');

  // Virtualized feed shrinking above the viewport (scrollHeight & scrollY drop between steps) does not falsely trigger "end"
  {
    let y = 12000;
    let h = 15000;
    let stepCalls = 0;
    const doc = {
      hidden: false,
      documentElement: { get scrollHeight() { return h; } },
      addEventListener() {},
      removeEventListener() {},
    };
    const shrinkWin = {
      innerHeight: 800,
      get scrollY() { return y; },
      location: { pathname: '/groups/virtual-shrink/' },
      document: doc,
      scrollBy({ top }) { y = Math.min(h - 800, Math.max(0, y + top)); },
      scrollTo({ top }) { y = Math.min(h - 800, Math.max(0, top)); },
    };
    const rShrink = await collect({
      win: shrinkWin,
      maxLeads: 1,
      maxPosts: Infinity,
      maxSteps: Infinity,
      stuckSteps: 3,
      sleep: async () => {},
      rng: () => 0.5,
      scan: async () => {
        stepCalls++;
        if (stepCalls >= 2 && stepCalls <= 6) {
          // Simulate React virtualizer collapsing offscreen posts above the viewport
          h -= 1200;
          y = Math.max(0, y - 1200);
        }
        return { posts: 0, leads: stepCalls === 8 ? 1 : 0, visible: 6 };
      },
    });
    assert.equal(rShrink.reason, 'enough', 'real scroll movement after virtualized shrink is not treated as stuck');
    assert.equal(rShrink.leads, 1);
  }
});

test('content.js v2.4.0: forces targetMode "leads" regardless of legacy storage and passes Infinity caps + stuckSteps=10 to collect', async () => {
  const ctSrc = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/content.js', import.meta.url)), 'utf8');

  async function runContentWithStorage(initialStorage) {
    let onMessage = null;
    const setCalls = [];
    let passedCollectOpts = null;

    const sandbox = {
      console,
      Date,
      Math,
      Promise,
      Object,
      Array,
      Number,
      String,
      Boolean,
      RegExp,
      AbortController,
      setTimeout: (fn) => { fn(); return 1; },
      clearTimeout: () => {},
      MutationObserver: class { observe() {} },
      location: { href: 'https://www.facebook.com/groups/thaitravel/', pathname: '/groups/thaitravel/', hash: '' },
      document: { title: 'Thai Travel | Facebook', body: {} },
      window: {},
      chrome: {
        runtime: {
          id: 'ext-test',
          onMessage: { addListener: (fn) => { onMessage = fn; } },
          sendMessage: async (msg) => {
            if (msg.type === 'is-reply-tab') return { reply: false };
            if (msg.type === 'is-followup-tab') return { followup: false };
            if (msg.type === 'posts') return { ok: true, accepted: 4, skipped: 3, duplicates: 0 };
            return { ok: true };
          },
        },
        storage: {
          local: {
            get: (defaults, cb) => {
              const out = {};
              for (const k of Object.keys(defaults)) {
                out[k] = k in initialStorage ? JSON.parse(JSON.stringify(initialStorage[k])) : defaults[k];
              }
              if (typeof cb === 'function') cb(out);
              return Promise.resolve(out);
            },
            set: (patch) => {
              setCalls.push(JSON.parse(JSON.stringify(patch)));
              return Promise.resolve();
            },
          },
          onChanged: { addListener: () => {} },
        },
      },
    };
    sandbox.window = sandbox;
    sandbox.WaydidiLeads = {
      revealLinks: () => 0,
      expandPosts: () => 0,
      findPosts: () => [
        { url: 'https://www.facebook.com/groups/thaitravel/posts/1111111111/', text: 'Post 1', groupName: 'Thai Travel' },
      ],
      collect: async (opts) => {
        passedCollectOpts = opts;
        const r = await opts.scan();
        opts.onStep({ posts: r.posts, leads: r.leads, steps: 1 });
        return { reason: 'enough', posts: r.posts, leads: r.leads, read: r.visible > 0 };
      },
      diagnose: () => ({}),
      sample: () => [],
    };

    vm.createContext(sandbox);
    vm.runInContext(ctSrc, sandbox);
    await new Promise((r) => setTimeout(r, 15));

    onMessage({ type: 'collect' }, { id: 'ext-test' }, () => {});
    await new Promise((r) => setTimeout(r, 25));

    const runWrites = setCalls.filter((c) => c.run).map((c) => c.run);
    return { passedCollectOpts, runWrites };
  }

  // 1. Legacy collectTargetMode: "posts" in storage is forced to "leads" with Infinity caps & stuckSteps=10
  const legacyPostsRun = await runContentWithStorage({ sent: [], target: 30, collectTargetMode: 'posts' });
  assert.equal(legacyPostsRun.passedCollectOpts.targetMode, 'leads');
  assert.equal(legacyPostsRun.passedCollectOpts.maxLeads, 30);
  assert.equal(legacyPostsRun.passedCollectOpts.maxPosts, Infinity);
  assert.equal(legacyPostsRun.passedCollectOpts.maxSteps, Infinity);
  assert.equal(legacyPostsRun.passedCollectOpts.stuckSteps, 10);
  assert.ok(legacyPostsRun.runWrites.length >= 3);
  assert.ok(legacyPostsRun.runWrites.every((r) => r.targetMode === 'leads' && r.target === 30));

  // 2. Invalid collectTargetMode normalizes to "leads" with Infinity caps & stuckSteps=10
  const leadsRun = await runContentWithStorage({ sent: [], target: 40, collectTargetMode: 'bogus' });
  assert.equal(leadsRun.passedCollectOpts.targetMode, 'leads');
  assert.equal(leadsRun.passedCollectOpts.maxLeads, 40);
  assert.equal(leadsRun.passedCollectOpts.maxPosts, Infinity);
  assert.equal(leadsRun.passedCollectOpts.maxSteps, Infinity);
  assert.equal(leadsRun.passedCollectOpts.stuckSteps, 10);
  assert.ok(leadsRun.runWrites.every((r) => r.targetMode === 'leads' && r.target === 40));
});

test('background.js v2.2.0: collect-add-bulk, collect-move, custom 1->2->3 auto-switch rotation, stalest fallback, and targetMode preservation', async () => {
  const queuePlanSrc = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/queue-plan.js', import.meta.url)), 'utf8');
  const collectPlanSrc = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/collect-plan.js', import.meta.url)), 'utf8');
  const bgSrc = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/background.js', import.meta.url)), 'utf8');

  function makeBg(initialLocal = {}) {
    const localStore = {
      token: 't'.repeat(32),
      enabled: true,
      remoteControlEnabled: true,
      remoteClientId: '11111111-1111-4111-8111-111111111111',
      collectAutoSwitch: true,
      target: 30,
      collectTargetMode: 'posts',
      runs: {},
      run: null,
      replyRun: {},
      collectGroups: [],
      ...initialLocal,
    };
    const sessionStore = { replyTabs: {}, followupTabs: {}, remoteCollectJob: null };
    const tabsCreated = [];
    const tabsRemoved = [];
    const alarmsCreated = [];
    const fetchCalls = [];
    const openTabs = new Map();
    let nextTabId = 500;
    let onMessage = null;
    let onAlarm = null;
    let activeTab = null;

    const makeStorage = (store) => ({
      get: async (defs) => {
        const out = {};
        for (const [k, v] of Object.entries(defs)) out[k] = k in store ? structuredClone(store[k]) : v;
        return out;
      },
      set: async (patch) => { Object.assign(store, structuredClone(patch)); },
    });

    const sandbox = {
      console,
      URL,
      Date,
      Math,
      Promise,
      Set,
      Map,
      Object,
      Array,
      Number,
      String,
      Boolean,
      RegExp,
      JSON,
      TextEncoder,
      Uint8Array,
      crypto,
      encodeURIComponent,
      setTimeout: (fn) => { fn(); return 1; },
      clearTimeout: () => {},
      importScripts: () => {},
      fetch: async (url, init) => {
        const body = JSON.parse(String(init?.body ?? '{}'));
        fetchCalls.push({ url: String(url), body });
        return { status: 200, ok: true, json: async () => ({ ok: true }) };
      },
      chrome: {
        runtime: {
          id: 'ext-v22',
          onInstalled: { addListener: () => {} },
          onStartup: { addListener: () => {} },
          onMessage: { addListener: (fn) => { onMessage = fn; } },
        },
        storage: {
          local: makeStorage(localStore),
          session: makeStorage(sessionStore),
          onChanged: { addListener: () => {} },
        },
        action: { setBadgeText: () => {}, setBadgeBackgroundColor: () => {} },
        alarms: {
          create: (name, opts) => { alarmsCreated.push({ name, opts }); },
          clear: () => {},
          onAlarm: { addListener: (fn) => { onAlarm = fn; } },
        },
        tabs: {
          query: async () => (activeTab ? [activeTab] : []),
          create: async (opts) => {
            const id = ++nextTabId;
            const t = { id, url: opts.url, status: 'complete' };
            openTabs.set(id, t);
            tabsCreated.push(t);
            return t;
          },
          get: async (id) => {
            if (!openTabs.has(id)) throw new Error('No tab');
            return openTabs.get(id);
          },
          remove: async (id) => { openTabs.delete(id); tabsRemoved.push(id); },
          sendMessage: async () => ({ ok: true, started: true }),
          onUpdated: { addListener: () => {} },
          onRemoved: { addListener: () => {} },
        },
        scripting: { executeScript: async () => {} },
      },
    };
    sandbox.self = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(queuePlanSrc, sandbox);
    vm.runInContext(collectPlanSrc, sandbox);
    vm.runInContext(bgSrc, sandbox);

    const send = (msg, senderId = 'ext-v22') => new Promise((resolve) => {
      const handled = onMessage(msg, { id: senderId }, (r) => resolve(structuredClone(r)));
      if (!handled) resolve(undefined);
    });

    return {
      sandbox,
      localStore,
      sessionStore,
      tabsCreated,
      tabsRemoved,
      alarmsCreated,
      fetchCalls,
      setActiveTab: (t) => { activeTab = t; },
      fireAlarm: async (name) => { await onAlarm({ name }); },
      send,
    };
  }

  // 1. Bulk paste, move up/down, and unauthorized sender rejection
  const h = makeBg();
  const rejected = await h.send({ type: 'collect-add-bulk', input: 'groupA' }, 'other-extension');
  assert.equal(rejected, undefined, 'must ignore messages from other extension IDs');

  const bulk = await h.send({
    type: 'collect-add-bulk',
    input: [
      'https://www.facebook.com/groups/group1/',
      'web.facebook.com/groups/group2',
      'https://evil.com/groups/phish',
      'group3',
      'GROUP1',
    ].join('\n'),
  });
  assert.equal(bulk.ok, true);
  assert.equal(bulk.addedCount, 3);
  assert.equal(bulk.skippedDuplicates, 1);
  assert.equal(bulk.invalidCount, 1);
  assert.equal(bulk.truncatedCount, 0);
  assert.equal(bulk.error, null);
  assert.deepEqual(bulk.groups.map((g) => g.key), ['group1', 'group2', 'group3']);

  // Move group3 up -> [group1, group3, group2], then back down via numeric delta
  const mUp = await h.send({ type: 'collect-move', key: 'group3', direction: 'up' });
  assert.equal(mUp.ok, true);
  assert.equal(mUp.changed, true);
  assert.deepEqual(mUp.groups.map((g) => g.key), ['group1', 'group3', 'group2']);

  const mDown = await h.send({ type: 'collect-move', key: 'group3', delta: 1 });
  assert.equal(mDown.ok, true);
  assert.equal(mDown.changed, true);
  assert.deepEqual(mDown.groups.map((g) => g.key), ['group1', 'group2', 'group3']);

  // Give group1 a recent timestamp and group3 null (stalest) to prove custom order 1 -> 2 -> 3 wins by default!
  h.localStore.collectGroups[0].lastCollectedAt = Date.now() - 10_000;
  h.localStore.collectGroups[1].lastCollectedAt = Date.now() - 60_000;
  h.localStore.collectGroups[2].lastCollectedAt = null;

  // collect-list returns custom 1 -> 2 -> 3 order by default
  const listed = await h.send({ type: 'collect-list' });
  assert.equal(listed.ok, true);
  assert.deepEqual(listed.groups.map((g) => g.key), ['group1', 'group2', 'group3']);

  // collect-open-next opens group1 (1st in custom list, NOT stalest group3)
  const open1 = await h.send({ type: 'collect-open-next' });
  assert.equal(open1.ok, true);
  assert.equal(open1.key, 'group1');
  assert.equal(h.tabsCreated[0].url, 'https://www.facebook.com/groups/group1/?sorting_setting=CHRONOLOGICAL');

  // 2. Full custom-order 1 -> 2 -> 3 local auto-switch sweep from a non-group tab; legacy collectTargetMode: "posts" is forced to "leads"
  assert.equal(h.sandbox.normalizeCollectTargetMode('posts'), 'leads');
  assert.equal(h.sandbox.normalizeCollectTargetMode('leads'), 'leads');
  assert.equal(h.sandbox.normalizeCollectTargetMode(undefined), 'leads');
  h.tabsCreated.length = 0;
  h.setActiveTab({ id: 1, url: 'https://www.google.com/', status: 'complete' });
  const started = await h.send({ type: 'collect-start' });
  assert.deepEqual(started, { ok: true, started: true });
  assert.equal(h.tabsCreated[0].url, 'https://www.facebook.com/groups/group1/?sorting_setting=CHRONOLOGICAL');
  const sweepId = h.sessionStore.remoteCollectJob.sweepId;
  assert.equal(h.sessionStore.remoteCollectJob.targetMode, 'leads');
  assert.equal(h.localStore.collectTargetMode, 'leads', 'legacy storage "posts" is healed to "leads"');

  // Group 1 finishes -> cooldown schedules Group 2 (NOT Group 3) with targetMode: "leads"
  await h.send({
    type: 'remote-collect-result',
    commandId: sweepId,
    groupKey: 'group1',
    groupName: 'group1',
    reason: 'enough',
    posts: 30,
    leads: 6,
    read: true,
  });
  assert.equal(h.sessionStore.remoteCollectJob.nextGroupKey, 'group2');
  assert.equal(h.localStore.run.state, 'switching');
  assert.equal(h.localStore.run.targetMode, 'leads');

  await h.fireAlarm('collect-switch-next');
  assert.equal(h.tabsCreated[1].url, 'https://www.facebook.com/groups/group2/?sorting_setting=CHRONOLOGICAL');

  // Group 2 finishes -> cooldown schedules Group 3
  await h.send({
    type: 'remote-collect-result',
    commandId: sweepId,
    groupKey: 'group2',
    groupName: 'group2',
    reason: 'enough',
    posts: 30,
    leads: 4,
    read: true,
  });
  assert.equal(h.sessionStore.remoteCollectJob.nextGroupKey, 'group3');

  await h.fireAlarm('collect-switch-next');
  assert.equal(h.tabsCreated[2].url, 'https://www.facebook.com/groups/group3/?sorting_setting=CHRONOLOGICAL');

  // Group 3 finishes -> rotation_done with targetMode: "leads" and combined totals
  await h.send({
    type: 'remote-collect-result',
    commandId: sweepId,
    groupKey: 'group3',
    groupName: 'group3',
    reason: 'enough',
    posts: 30,
    leads: 5,
    read: true,
  });
  assert.equal(h.sessionStore.remoteCollectJob, null);
  assert.equal(h.localStore.run.state, 'done');
  assert.equal(h.localStore.run.reason, 'rotation_done');
  assert.equal(h.localStore.run.posts, 90);
  assert.equal(h.localStore.run.leads, 15);
  assert.equal(h.localStore.run.groupsCount, 3);
  assert.equal(h.localStore.run.targetMode, 'leads');

  // 3. Explicit collectOrderMode: "stalest" uses stalest-first order in executeRemoteCommand(collect_next)
  const hStale = makeBg({
    collectOrderMode: 'stalest',
    collectGroups: [
      { key: 'recent1', name: 'Recent 1', lastCollectedAt: Date.now() - 10_000, lastLeads: 5, enabled: true },
      { key: 'never2', name: 'Never 2', lastCollectedAt: null, lastLeads: 0, enabled: true },
    ],
  });
  await hStale.sandbox.executeRemoteCommand('11111111-1111-4111-8111-111111111111', {
    id: 'abcd1234abcd1234',
    kind: 'collect_next',
    groupKey: null,
  });
  assert.equal(hStale.tabsCreated[0].url, 'https://www.facebook.com/groups/never2/?sorting_setting=CHRONOLOGICAL');

  // Ensure remote complete payload never leaks targetMode into strict backend schema
  await hStale.send({
    type: 'remote-collect-result',
    commandId: 'abcd1234abcd1234',
    groupKey: 'never2',
    groupName: 'Never 2',
    reason: 'enough',
    posts: 30,
    leads: 7,
    read: true,
  });
  const progCall = hStale.fetchCalls.find((c) => c.body.action === 'progress');
  assert.ok(progCall);
  assert.equal('targetMode' in progCall.body, false, 'must not send unknown targetMode key to backend progress API');
});

test('runner.js v2.3.0: virtualized feed progress via seen.posts > 0, sentinel nudge on stuck, non-smooth fallback, and stuckSteps=6', async () => {
  const runnerBox = loadExt('runner.js');
  const collect = runnerBox.WaydidiLeads.collect;
  const defs = runnerBox.WaydidiLeads.collectDefaults;
  assert.equal(defs.stuckSteps, 6);
  assert.deepEqual(plain(defs.catchUpMs), [3500, 6500]);
  assert.deepEqual(plain(defs.readMs), [2000, 6000]);

  // 1) Virtualized feed: scrollY and scrollHeight stay flat, but scan() keeps returning new posts (seen.posts > 0).
  //    Must NOT prematurely stop with "end"; reaches target of 30 posts!
  {
    const doc = {
      hidden: false,
      documentElement: { scrollHeight: 2400 },
      addEventListener() {},
      removeEventListener() {},
    };
    const flatWin = {
      innerHeight: 800,
      scrollY: 1600,
      location: { pathname: '/groups/virtualized/' },
      document: doc,
      scrollBy() {}, // flat viewport
      scrollTo() {}, // flat viewport
    };
    let calls = 0;
    const res = await collect({
      win: flatWin,
      maxLeads: 10,
      maxPosts: Infinity,
      sleep: async () => {},
      rng: () => 0.5,
      scan: async () => {
        calls++;
        return { posts: 3, leads: 1, visible: 5 };
      },
    });
    assert.equal(res.reason, 'enough');
    assert.equal(res.posts, 30);
    assert.equal(res.leads, 10);
    assert.equal(calls, 10);
  }

  // 2) Sentinel nudge when stuck: nudges up below scrollHeight, sleeps 350ms, scrolls to bottom;
  //    if IntersectionObserver loads new height after the nudge, stuck resets and run continues;
  //    otherwise requires stuckSteps (6) consecutive stuck cycles before "end".
  {
    let y = 3200;
    let h = 4000;
    const scrollToCalls = [];
    const sleepCalls = [];
    let nudgeCount = 0;
    const doc = {
      hidden: false,
      documentElement: {
        get scrollHeight() { return h; },
      },
      addEventListener() {},
      removeEventListener() {},
    };
    const sentinelWin = {
      innerHeight: 800,
      get scrollY() { return y; },
      location: { pathname: '/groups/sentinel/' },
      document: doc,
      scrollBy({ top }) { y = Math.min(h - 800, Math.max(0, y + top)); },
      scrollTo({ top, behavior }) {
        scrollToCalls.push({ top, behavior });
        const clamped = Math.min(h - 800, Math.max(0, top));
        if (clamped < y) {
          y = clamped;
          nudgeCount++;
        } else {
          y = clamped;
          // On the 1st sentinel re-entry, simulate Facebook lazy-loading 1200px of new feed
          if (nudgeCount === 1 && top >= h) h += 1200;
        }
      },
    };
    const res = await collect({
      win: sentinelWin,
      maxLeads: 50,
      maxPosts: Infinity,
      sleep: async (ms) => { sleepCalls.push(ms); },
      rng: () => 0.5,
      scan: async () => ({ posts: 0, leads: 0, visible: 4 }),
    });
    assert.equal(res.reason, 'end');
    assert.equal(h, 5200, 'sentinel nudge unlocked lazy-loaded batch');
    assert.ok(nudgeCount >= 7, '1 recovery nudge + 6 final stuck nudges before end');
    assert.ok(scrollToCalls.some((c) => c.top < 3200 && c.behavior === 'instant'), 'nudged up above bottom');
    assert.ok(sleepCalls.includes(350), 'paused ~350ms after nudge');
  }

  // 3) Throttled / reduced-motion browser where behavior: "smooth" does not move scrollY:
  //    falls back to non-smooth scroll and reaches target cleanly.
  {
    let y = 0;
    const h = 20000;
    const behaviorsSeen = [];
    const doc = {
      hidden: false,
      documentElement: { scrollHeight: h },
      addEventListener() {},
      removeEventListener() {},
    };
    const throttledWin = {
      innerHeight: 800,
      get scrollY() { return y; },
      location: { pathname: '/groups/throttled/' },
      document: doc,
      scrollBy({ top, behavior }) {
        behaviorsSeen.push('by:' + behavior);
        if (behavior === 'smooth') return; // ignored by throttled browser
        y = Math.min(h - 800, Math.max(0, y + top));
      },
      scrollTo({ top, behavior }) {
        behaviorsSeen.push('to:' + behavior);
        if (behavior === 'smooth') return;
        y = Math.min(h - 800, Math.max(0, top));
      },
    };
    const res = await collect({
      win: throttledWin,
      maxLeads: 6,
      maxPosts: Infinity,
      sleep: async () => {},
      rng: () => 0.5,
      scan: async () => ({ posts: 5, leads: 2, visible: 5 }),
    });
    assert.equal(res.reason, 'enough');
    assert.equal(res.posts, 15);
    assert.equal(res.leads, 6);
    assert.ok(y > 0, 'viewport advanced via instant fallback');
    assert.ok(behaviorsSeen.includes('by:instant'), 'used non-smooth scrollBy fallback');
  }
});

test('content.js v2.3.0: pre-run schedule() race fix (is-collect-tab + 15s credit), explicit target/targetMode override, and 20/day cap', async () => {
  const ctSrc = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/content.js', import.meta.url)), 'utf8');

  async function runContentScenario({ initialStorage = {}, collectTab = false, postsPerFind = 6, collectMsg = { type: 'collect' }, delayBeforeCollectMs = 0 }) {
    let onMessage = null;
    let nowMs = 1_700_000_000_000;
    const setCalls = [];
    let expandCalls = 0;
    let passedCollectOpts = null;
    let collectResult = null;
    const postsList = Array.from({ length: postsPerFind }, (_, i) => ({
      url: `https://www.facebook.com/groups/kohchang/posts/${2000000 + i}/`,
      text: `Looking for a driver #${i}`,
      groupName: 'Koh Chang',
    }));

    const FakeDate = class extends Date {
      constructor(...a) { super(...(a.length ? a : [nowMs])); }
      static now() { return nowMs; }
    };

    const sandbox = {
      console,
      Date: FakeDate,
      Math,
      Promise,
      Object,
      Array,
      Number,
      String,
      Boolean,
      RegExp,
      AbortController,
      setTimeout: (fn) => { fn(); return 1; },
      clearTimeout: () => {},
      MutationObserver: class { observe() {} },
      location: { href: 'https://www.facebook.com/groups/kohchang/', pathname: '/groups/kohchang/', hash: '' },
      document: { title: 'Koh Chang | Facebook', body: {} },
      window: {},
      chrome: {
        runtime: {
          id: 'ext-v23',
          onMessage: { addListener: (fn) => { onMessage = fn; } },
          sendMessage: async (msg) => {
            if (msg.type === 'is-reply-tab') return { reply: false };
            if (msg.type === 'is-followup-tab') return { followup: false };
            if (msg.type === 'is-collect-tab') return { collect: collectTab };
            if (msg.type === 'posts') return { ok: true, accepted: msg.posts.length, skipped: Math.floor(msg.posts.length / 2), duplicates: 0 };
            return { ok: true };
          },
        },
        storage: {
          local: {
            get: (defaults, cb) => {
              const out = {};
              for (const k of Object.keys(defaults)) {
                out[k] = k in initialStorage ? JSON.parse(JSON.stringify(initialStorage[k])) : defaults[k];
              }
              if (typeof cb === 'function') cb(out);
              return Promise.resolve(out);
            },
            set: (patch) => {
              Object.assign(initialStorage, JSON.parse(JSON.stringify(patch)));
              setCalls.push(JSON.parse(JSON.stringify(patch)));
              return Promise.resolve();
            },
          },
          onChanged: { addListener: () => {} },
        },
      },
    };
    sandbox.window = sandbox;
    sandbox.WaydidiLeads = {
      revealLinks: () => 0,
      expandPosts: () => { expandCalls++; return 0; },
      findPosts: () => postsList,
      collect: async (opts) => {
        passedCollectOpts = opts;
        const r = await opts.scan();
        collectResult = { reason: 'enough', posts: r.posts, leads: r.leads, read: r.visible > 0 };
        return collectResult;
      },
      diagnose: () => ({}),
      sample: () => [],
    };

    vm.createContext(sandbox);
    vm.runInContext(ctSrc, sandbox);
    await new Promise((r) => setTimeout(r, 15));

    nowMs += delayBeforeCollectMs;
    onMessage(collectMsg, { id: 'ext-v23' }, () => {});
    await new Promise((r) => setTimeout(r, 25));

    return { passedCollectOpts, collectResult, expandCalls, runWrites: setCalls.filter((c) => c.run).map((c) => c.run) };
  }

  // 1) Auto-opened collect tab: is-collect-tab=true holds off passive schedule(), so startRun expands & counts all 6 posts
  const owned = await runContentScenario({ collectTab: true, postsPerFind: 6 });
  assert.equal(owned.collectResult.posts, 6);
  assert.equal(owned.collectResult.leads, 3);
  assert.equal(owned.expandCalls, 1, 'See more expanded inside startRun');

  // 2) User-opened tab where passive schedule() ran 3s earlier: startRun credits the 6 pre-run posts / 3 leads
  const credited = await runContentScenario({ collectTab: false, postsPerFind: 6, delayBeforeCollectMs: 3000 });
  assert.equal(credited.collectResult.posts, 6, 'pre-run posts within 15s are credited instead of lost');
  assert.equal(credited.collectResult.leads, 3, 'pre-run leads within 15s are credited instead of lost');

  // 3) Stale passive scan (>15s ago) is NOT credited
  const stale = await runContentScenario({ collectTab: false, postsPerFind: 6, delayBeforeCollectMs: 20_000 });
  assert.equal(stale.collectResult.posts, 0, 'posts sent >15s ago are not credited');

  // 4) Explicit { target } on collect message overrides stale storage values, while targetMode: "posts" is forced to "leads"
  const override = await runContentScenario({
    initialStorage: { sent: [], target: 10, collectTargetMode: 'posts' },
    collectTab: true,
    collectMsg: { type: 'collect', target: 30, targetMode: 'posts' },
  });
  assert.equal(override.passedCollectOpts.targetMode, 'leads');
  assert.equal(override.passedCollectOpts.maxLeads, 30);
  assert.equal(override.passedCollectOpts.maxPosts, Infinity);
  assert.equal(override.passedCollectOpts.maxSteps, Infinity);
  assert.equal(override.passedCollectOpts.stuckSteps, 10);
  assert.ok(override.runWrites.every((r) => r.target === 30 && r.targetMode === 'leads'));

  // 5) MAX_RUNS_PER_DAY = 20: count=19 runs, count=20 hits limit
  const dayKey = (() => {
    const d = new Date(1_700_000_000_000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();
  const at19 = await runContentScenario({
    initialStorage: { sent: [], runs: { day: dayKey, count: 19 } },
    collectTab: true,
  });
  assert.equal(at19.collectResult.reason, 'enough', '19/20 runs today still runs');

  const at20 = await runContentScenario({
    initialStorage: { sent: [], runs: { day: dayKey, count: 20 } },
    collectTab: true,
  });
  assert.equal(at20.collectResult, null, '20/20 runs today stops before collect');
  assert.equal(at20.runWrites.at(-1).reason, 'limit');
});

test('background.js v2.3.0: collect-start explicit target/targetMode persistence & forwarding, is-collect-tab, 20-group sweep, server-safe remote cap, and groupsSummary', async () => {
  const queuePlanSrc = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/queue-plan.js', import.meta.url)), 'utf8');
  const collectPlanSrc = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/collect-plan.js', import.meta.url)), 'utf8');
  const bgSrc = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/background.js', import.meta.url)), 'utf8');

  function makeBg(initialLocal = {}) {
    const localStore = {
      token: 't'.repeat(32),
      enabled: true,
      remoteControlEnabled: true,
      remoteClientId: '11111111-1111-4111-8111-111111111111',
      collectAutoSwitch: true,
      target: 10,
      collectTargetMode: 'leads',
      runs: {},
      run: null,
      replyRun: {},
      collectGroups: Array.from({ length: 6 }, (_, i) => ({
        key: `group${i + 1}`,
        name: `Group ${i + 1}`,
        lastCollectedAt: null,
        lastLeads: 0,
        enabled: true,
      })),
      ...initialLocal,
    };
    const sessionStore = { replyTabs: {}, followupTabs: {}, remoteCollectJob: null };
    const tabMessages = [];
    const fetchCalls = [];
    const openTabs = new Map();
    let nextTabId = 700;
    let onMessage = null;
    let onAlarm = null;
    let activeTab = null;

    const makeStorage = (store) => ({
      get: async (defs) => {
        const out = {};
        for (const [k, v] of Object.entries(defs)) out[k] = k in store ? structuredClone(store[k]) : v;
        return out;
      },
      set: async (patch) => { Object.assign(store, structuredClone(patch)); },
    });

    const sandbox = {
      console,
      URL,
      Date,
      Math,
      Promise,
      Set,
      Map,
      Object,
      Array,
      Number,
      String,
      Boolean,
      RegExp,
      JSON,
      TextEncoder,
      Uint8Array,
      crypto,
      encodeURIComponent,
      setTimeout: (fn) => { fn(); return 1; },
      clearTimeout: () => {},
      importScripts: () => {},
      fetch: async (url, init) => {
        const body = JSON.parse(String(init?.body ?? '{}'));
        fetchCalls.push({ url: String(url), body });
        return { status: 200, ok: true, json: async () => ({ ok: true }) };
      },
      chrome: {
        runtime: {
          id: 'ext-v23',
          onInstalled: { addListener: () => {} },
          onStartup: { addListener: () => {} },
          onMessage: { addListener: (fn) => { onMessage = fn; } },
        },
        storage: {
          local: makeStorage(localStore),
          session: makeStorage(sessionStore),
          onChanged: { addListener: () => {} },
        },
        action: { setBadgeText: () => {}, setBadgeBackgroundColor: () => {} },
        alarms: {
          create: () => {},
          clear: () => {},
          onAlarm: { addListener: (fn) => { onAlarm = fn; } },
        },
        tabs: {
          query: async () => (activeTab ? [activeTab] : []),
          create: async (opts) => {
            const id = ++nextTabId;
            const t = { id, url: opts.url, status: 'complete' };
            openTabs.set(id, t);
            return t;
          },
          get: async (id) => {
            if (!openTabs.has(id)) throw new Error('No tab');
            return openTabs.get(id);
          },
          remove: async (id) => { openTabs.delete(id); },
          sendMessage: async (tabId, msg) => {
            tabMessages.push({ tabId, msg: structuredClone(msg) });
            return { ok: true, started: true };
          },
          onUpdated: { addListener: () => {} },
          onRemoved: { addListener: () => {} },
        },
        scripting: { executeScript: async () => {} },
      },
    };
    sandbox.self = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(queuePlanSrc, sandbox);
    vm.runInContext(collectPlanSrc, sandbox);
    vm.runInContext(bgSrc, sandbox);

    const send = (msg, tabId) => new Promise((resolve) => {
      const handled = onMessage(msg, { id: 'ext-v23', tab: tabId !== undefined ? { id: tabId } : undefined }, (r) => resolve(structuredClone(r)));
      if (!handled) resolve(undefined);
    });

    return {
      sandbox,
      localStore,
      sessionStore,
      tabMessages,
      fetchCalls,
      setActiveTab: (t) => { activeTab = t; if (t) openTabs.set(t.id, t); },
      fireAlarm: async (name) => { await onAlarm({ name }); },
      send,
    };
  }

  // 1) collect-start with explicit { target: 30, targetMode: "posts" } persists target=30, NEVER persists "posts", and forwards targetMode: "leads"
  const h = makeBg({ target: 10, collectTargetMode: 'leads' });
  h.setActiveTab({ id: 50, url: 'https://www.google.com/', status: 'complete' });
  const startRes = await h.send({ type: 'collect-start', target: 30, targetMode: 'posts' });
  assert.deepEqual(startRes, { ok: true, started: true });
  assert.equal(h.localStore.target, 30, 'explicit target persisted to storage');
  assert.equal(h.localStore.collectTargetMode, 'leads', 'never persists "posts" to storage');
  assert.equal(h.tabMessages[0].msg.type, 'collect');
  assert.equal(h.tabMessages[0].msg.target, 30, 'explicit target forwarded to content.js');
  assert.equal(h.tabMessages[0].msg.targetMode, 'leads', 'targetMode always forced to "leads"');

  // is-collect-tab returns true for active collect tab and false for unrelated tabs
  const activeTabId = h.sessionStore.remoteCollectJob.tabId;
  assert.deepEqual(await h.send({ type: 'is-collect-tab' }, activeTabId), { collect: true });
  assert.deepEqual(await h.send({ type: 'is-collect-tab' }, activeTabId + 99), { collect: false });

  // 2) Sweep all 6 groups (> old 4/day cap) and verify groupsSummary records every group's stop reason
  const sweepId = h.sessionStore.remoteCollectJob.sweepId;
  const reasons = ['enough', 'end', 'enough', 'enough', 'end', 'enough'];
  for (let i = 0; i < 6; i++) {
    await h.send({
      type: 'remote-collect-result',
      commandId: sweepId,
      groupKey: `group${i + 1}`,
      groupName: `Group ${i + 1}`,
      reason: reasons[i],
      posts: reasons[i] === 'enough' ? 30 : 12,
      leads: reasons[i] === 'enough' ? 8 : 3,
      read: true,
    });
    if (i < 5) {
      assert.equal(h.sessionStore.remoteCollectJob.phase, 'cooldown', `group ${i + 1} continues rotating`);
      await h.fireAlarm('collect-switch-next');
      assert.equal(h.tabMessages.at(-1).msg.target, 30, 'forwarded target preserved across switches');
      assert.equal(h.tabMessages.at(-1).msg.targetMode, 'leads', 'targetMode stays "leads" across switches');
    }
  }
  assert.equal(h.sessionStore.remoteCollectJob, null);
  assert.equal(h.localStore.run.state, 'done');
  assert.equal(h.localStore.run.reason, 'rotation_done');
  assert.equal(h.localStore.run.groupsCount, 6);
  assert.equal(h.localStore.run.target, 30);
  assert.equal(h.localStore.run.targetMode, 'leads');
  assert.deepEqual(h.localStore.run.groupsSummary, [
    { name: 'Group 1', leads: 8, posts: 30, reason: 'enough' },
    { name: 'Group 2', leads: 3, posts: 12, reason: 'end' },
    { name: 'Group 3', leads: 8, posts: 30, reason: 'enough' },
    { name: 'Group 4', leads: 8, posts: 30, reason: 'enough' },
    { name: 'Group 5', leads: 3, posts: 12, reason: 'end' },
    { name: 'Group 6', leads: 8, posts: 30, reason: 'enough' },
  ]);

  // 3) Clamping: out-of-range target values (999 -> 100, 1 -> 5) are clamped on collect-start
  const hClamp = makeBg({ collectAutoSwitch: false });
  hClamp.setActiveTab({ id: 88, url: 'https://www.facebook.com/groups/group1/', status: 'complete' });
  await hClamp.send({ type: 'collect-start', target: 999, targetMode: 'invalid' });
  assert.equal(hClamp.localStore.target, 100);
  assert.equal(hClamp.tabMessages[0].msg.target, 100);
  assert.equal(hClamp.tabMessages[0].msg.targetMode, 'leads');

  // 4) Remote 6-group sweep keeps progress.groupIndex <= 4 and complete.result.groups.length <= 4 (server-safe)
  const hRemote = makeBg({ target: 30, collectTargetMode: 'posts' });
  await hRemote.sandbox.executeRemoteCommand('11111111-1111-4111-8111-111111111111', {
    id: 'abcd1234abcd5678',
    kind: 'collect_next',
    groupKey: null,
  });
  for (let i = 0; i < 6; i++) {
    await hRemote.send({
      type: 'remote-collect-result',
      commandId: 'abcd1234abcd5678',
      groupKey: `group${i + 1}`,
      groupName: `Group ${i + 1}`,
      reason: 'enough',
      posts: 30,
      leads: 5,
      read: true,
    });
    if (i < 5) await hRemote.fireAlarm('collect-switch-next');
  }
  const progressCalls = hRemote.fetchCalls.filter((c) => c.body.action === 'progress');
  assert.equal(progressCalls.length, 5);
  assert.ok(progressCalls.every((c) => c.body.groupIndex >= 1 && c.body.groupIndex <= 4), 'remote progress groupIndex capped at 4 for server schema');
  const completeCall = hRemote.fetchCalls.find((c) => c.body.action === 'complete');
  assert.ok(completeCall);
  assert.equal(completeCall.body.result.groups.length, 4, 'remote complete groups array capped at 4 for server schema');
  assert.equal(completeCall.body.result.groupsVisited, 6);
  assert.equal(hRemote.localStore.run.groupsCount, 6);
  assert.equal(hRemote.localStore.run.groupsSummary.length, 6);
});

test('extension v2.5.0: manifest version is 2.5.0, extractor.isLifestyleStoryPost filters diary posts, and content.js skips them without sending while preserving visible', async () => {
  const manifest = JSON.parse(readFileSync(fileURLToPath(new URL('../extensions/fb-leads/manifest.json', import.meta.url)), 'utf8'));
  assert.equal(manifest.version, '2.5.0');

  const ext = loadExt('extractor.js', { WeakMap, WeakSet });
  const isStory = ext.WaydidiLeads.isLifestyleStoryPost;
  assert.equal(typeof isStory, 'function');

  const bodells = [
    '🌍❤️ THE ROUND THE WORLD ADVENTURE CONTINUES! 🇹🇭',
    "Tomorrow we're off to our next destination... KOH LANTA! 🏝️",
    "After exploring the beautiful island of Koh Lipe, it's time to pack up and head to our next stop as our family adventure around the world continues.",
    "New places, new experiences, beautiful beaches and memories we'll never forget. 😍",
    "We're loving exploring Thailand and can't wait to see what Koh Lanta has in store for us!",
    "Koh Lanta, we're on our way! 🌴🇹🇭",
    "Who's been? What should we add to our bucket list?",
    '#RoundTheWorld #KohLanta #FamilyAdventure #TheBodells #TravellingTheWorld',
  ].join('\n');
  const realLead = 'Family of 4 heading from Koh Lipe to Koh Lanta tomorrow — how do we get from the pier to our hotel or recommend a reliable private driver?';

  assert.equal(isStory(bodells), true);
  assert.equal(isStory(realLead), false);

  // Verify content.js drops lifestyle stories locally, remembers their URLs, and keeps visible = all.length.
  const ctSrc = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/content.js', import.meta.url)), 'utf8');
  const sentMessages = [];
  const store = { sent: [], names: ['Waydidi Travel'] };
  let onMessage = null;
  let scanOut = null;

  const sandbox = {
    console,
    Date,
    Math,
    Promise,
    Object,
    Array,
    Number,
    String,
    Boolean,
    RegExp,
    AbortController,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
    MutationObserver: class { observe() {} },
    location: { href: 'https://www.facebook.com/groups/kohlanta/', pathname: '/groups/kohlanta/', hash: '' },
    document: { title: 'Koh Lanta Travel | Facebook', body: {} },
    window: {},
    chrome: {
      runtime: {
        id: 'ext-test',
        onMessage: { addListener: (fn) => { onMessage = fn; } },
        sendMessage: async (msg) => {
          sentMessages.push(JSON.parse(JSON.stringify(msg)));
          if (msg.type === 'is-reply-tab') return { reply: false };
          if (msg.type === 'is-followup-tab') return { followup: false };
          if (msg.type === 'is-collect-tab') return { collect: false };
          if (msg.type === 'posts') return { ok: true, accepted: msg.posts.length, skipped: 0 };
          return { ok: true };
        },
      },
      storage: {
        local: {
          get: (defaults, cb) => {
            const out = {};
            for (const k of Object.keys(defaults)) out[k] = k in store ? JSON.parse(JSON.stringify(store[k])) : defaults[k];
            if (typeof cb === 'function') cb(out);
            return Promise.resolve(out);
          },
          set: (patch) => {
            Object.assign(store, JSON.parse(JSON.stringify(patch)));
            return Promise.resolve();
          },
        },
        onChanged: { addListener: () => {} },
      },
    },
  };
  sandbox.window = sandbox;
  let mode = 'story-only';
  sandbox.WaydidiLeads = {
    revealLinks: () => 0,
    expandPosts: () => 0,
    isLifestyleStoryPost: isStory,
    diagnose: () => ({ readable: 1 }),
    findPosts: () => (mode === 'story-only'
      ? [{ url: 'https://www.facebook.com/groups/kohlanta/posts/9900001/', text: bodells, groupName: 'Koh Lanta Travel' }]
      : [
          { url: 'https://www.facebook.com/groups/kohlanta/posts/9900001/', text: bodells, groupName: 'Koh Lanta Travel' },
          { url: 'https://www.facebook.com/groups/kohlanta/posts/9900002/', text: realLead, groupName: 'Koh Lanta Travel' },
        ]),
    collect: async (opts) => {
      scanOut = await opts.scan();
      return { reason: 'end', posts: scanOut.posts, leads: scanOut.leads, steps: 1, read: scanOut.visible > 0 };
    },
  };

  vm.createContext(sandbox);
  vm.runInContext(ctSrc, sandbox);
  await new Promise((r) => setTimeout(r, 20));

  // Initial passive scan saw only the story post -> 0 "posts" messages sent, URL remembered locally.
  assert.equal(sentMessages.filter((m) => m.type === 'posts').length, 0);
  assert.ok(store.sent.includes('https://www.facebook.com/groups/kohlanta/posts/9900001/'));

  // Now run Collect when screen still shows the story post + a fresh real lead: only the real lead is sent, visible === 2.
  mode = 'mixed';
  onMessage({ type: 'collect', target: 5 }, { id: 'ext-test' }, () => {});
  await new Promise((r) => setTimeout(r, 20));
  const postBatches = sentMessages.filter((m) => m.type === 'posts');
  assert.equal(postBatches.length, 1);
  assert.deepEqual(postBatches[0].posts.map((p) => p.url), ['https://www.facebook.com/groups/kohlanta/posts/9900002/']);
  assert.deepEqual(plain(scanOut), { posts: 1, leads: 1, visible: 2 });
  assert.ok(store.sent.includes('https://www.facebook.com/groups/kohlanta/posts/9900002/'));
});
