import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

// The extension's reply-queue group order (extensions/fb-leads/queue-plan.js), run as the browser runs it.
const source = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/queue-plan.js', import.meta.url)), 'utf8');
const sandbox = {}; sandbox.self = sandbox;
vm.runInNewContext(source, sandbox);
const P = sandbox.WaydidiPlan;
const plain = (v) => JSON.parse(JSON.stringify(v));

const settings = { per: 10, groups: [{ key: 'khaolak', name: 'Khao Lak Community', on: true }, { key: 'kata', name: 'Katathani', on: true }, { key: 'pattaya', name: 'Pattaya Expats', on: false }, { key: 'phuket', name: 'Phuket Travel', on: true }] };

test('a plan has only the ticked groups, in the chosen order, starting at the first', () => {
  const plan = P.makePlan(settings);
  assert.deepEqual(plain(plan.groups.map((g) => g.key)), ['khaolak', 'kata', 'phuket']);
  assert.equal(plan.at, 0); assert.equal(plan.count, 0); assert.equal(plan.round, 1); assert.equal(plan.per, 10);
  assert.equal(P.describe(plan), 'Round 1 · Khao Lak Community 0 of 10');
});

test('10 posted in a group, then the next group; after the last, round 2 starts at the first', () => {
  let plan = P.makePlan(settings);
  for (let i = 0; i < 9; i++) plan = P.afterPosted(plan);
  assert.equal(P.current(plan).key, 'khaolak'); assert.equal(plan.count, 9);
  plan = P.afterPosted(plan);
  assert.equal(P.current(plan).key, 'kata'); assert.equal(plan.count, 0);
  for (let i = 0; i < 20; i++) plan = P.afterPosted(plan);
  assert.equal(P.current(plan).key, 'khaolak'); assert.equal(plan.round, 2);
});

test('a group with nothing ready is passed over and its count starts again next time', () => {
  let plan = P.makePlan(settings);
  plan = P.afterPosted(P.afterPosted(plan));
  plan = P.nextGroup(plan); // khaolak empty after 2
  assert.equal(P.current(plan).key, 'kata'); assert.equal(plan.count, 0);
});

test('Start again with the same groups and number carries on; a change starts from the first group', () => {
  let plan = P.makePlan(settings);
  for (let i = 0; i < 13; i++) plan = P.afterPosted(plan);
  const again = P.makePlan(settings, plain(plan));
  assert.equal(P.current(again).key, 'kata'); assert.equal(again.count, 3);
  const reordered = { ...settings, groups: [settings.groups[1], settings.groups[0], settings.groups[3]] };
  assert.equal(P.current(P.makePlan(reordered, plain(plan))).key, 'kata'); assert.equal(P.makePlan(reordered, plain(plan)).count, 0);
  assert.equal(P.makePlan({ ...settings, per: 5 }, plain(plan)).at, 0);
});

test('the number per group is kept between 1 and 50, default 10', () => {
  assert.deepEqual([P.perOf('5'), P.perOf(0), P.perOf(99), P.perOf('x'), P.perOf(undefined)], [5, 1, 50, 10, 10]);
  assert.equal(P.makePlan({ groups: settings.groups, per: 'abc' }).per, 10);
});

test('no groups ticked or none saved: an empty plan (the queue then takes any group, as before)', () => {
  assert.equal(P.makePlan({}).groups.length, 0);
  assert.equal(P.makePlan({ groups: settings.groups.map((g) => ({ ...g, on: false })) }).groups.length, 0);
  assert.equal(P.current(P.makePlan({})), null);
});

test('the popup list: saved order and ticks kept, counts from the website, new groups added at the end ticked', () => {
  const rows = P.mergeGroups([{ key: 'kata', name: 'Kata old name', on: false }, { key: 'khaolak', name: 'Khao Lak', on: true }],
    [{ key: 'khaolak', name: 'Khao Lak Community', waiting: 14 }, { key: 'phuket', name: 'Phuket Travel', waiting: 21 }]);
  assert.deepEqual(plain(rows), [
    { key: 'kata', name: 'Kata old name', on: false, waiting: 0, keys: ['kata'] },
    { key: 'khaolak', name: 'Khao Lak Community', on: true, waiting: 14, keys: ['khaolak'] },
    { key: 'phuket', name: 'Phuket Travel', on: true, waiting: 21, keys: ['phuket'] },
  ]);
  assert.equal(P.mergeGroups([{ key: 'a' }, { key: 'a' }, null, { key: 5 }], []).length, 1, 'duplicates and bad rows dropped');
});

test('a group with two addresses is one row; two saved rows of it become one, at the first one\'s place and tick', () => {
  const live = [{ key: 'khaolakcommunity', name: 'Khao Lak Community', waiting: 29, keys: ['khaolakcommunity', '984508081894004'] }, { key: 'kohchang', name: 'Koh Chang', waiting: 3, keys: ['kohchang'] }];
  const rows = P.mergeGroups([{ key: 'kohchang', on: true }, { key: '984508081894004', name: 'Khao Lak Community', on: false }, { key: 'khaolakcommunity', on: true }], live);
  assert.deepEqual(plain(rows).map((r) => [r.key, r.on, r.waiting, r.keys]), [['kohchang', true, 3, ['kohchang']], ['khaolakcommunity', false, 29, ['khaolakcommunity', '984508081894004']]]);
  const plan = P.makePlan({ per: 10, groups: [{ key: 'khaolakcommunity', name: 'Khao Lak Community', on: true, keys: ['khaolakcommunity', '984508081894004'] }] });
  assert.deepEqual(plain(P.current(plan).keys), ['khaolakcommunity', '984508081894004'], 'the queue asks with every address');
  assert.deepEqual(plain(P.makePlan({ groups: [{ key: 'old', on: true }] }).groups[0].keys), ['old'], 'a list saved by 1.8.0 (no addresses) still works');
});

test('background.js: concurrency guard, atomic replyDone without 30s delay, replyMode, nextAt, and server quota', async () => {
  const bgSource = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/background.js', import.meta.url)), 'utf8');
  const localStore = { token: 't'.repeat(32), replyMode: 'direct', replyGroups: {} };
  const sessionStore = {};
  const createdTabs = [];
  const removedTabs = [];
  const alarmsCreated = [];
  let alarmsCleared = 0;
  let nextTabId = 100;
  const fetchBodies = [];
  let fetchHandler = async () => ({ status: 200, ok: true, json: async () => ({}) });
  let onMessageFn = null;

  const bgSandbox = {
    console,
    Date,
    Math,
    Object,
    Array,
    Promise,
    JSON,
    String,
    Number,
    Boolean,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
    importScripts: (...files) => { for (const f of files) { const s = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/' + f, import.meta.url)), 'utf8'); vm.runInContext(s, bgSandbox); } },
    fetch: async (_url, opts) => {
      const body = JSON.parse(opts.body);
      fetchBodies.push(body);
      return fetchHandler(body);
    },
    chrome: {
      action: { setBadgeText: () => {}, setBadgeBackgroundColor: () => {} },
      alarms: {
        create: (name, info) => alarmsCreated.push({ name, info }),
        clear: () => { alarmsCleared++; },
        onAlarm: { addListener: () => {} },
      },
      tabs: {
        create: async ({ url }) => { const t = { id: ++nextTabId, url }; createdTabs.push(t); return t; },
        remove: async (id) => { removedTabs.push(id); },
        onRemoved: { addListener: () => {} },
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
        id: 'ext-test',
        onMessage: { addListener: (fn) => { onMessageFn = fn; } },
      },
    },
  };
  bgSandbox.self = bgSandbox;
  vm.createContext(bgSandbox);
  vm.runInContext(bgSource, bgSandbox);

  const sendMsg = (msg, tabId) => new Promise((resolve) => {
    onMessageFn(msg, { id: 'ext-test', tab: tabId ? { id: tabId } : undefined }, resolve);
  });

  // 1. reply-groups passes postedToday & dailyCap through and stores on replyRun.
  fetchHandler = async (b) => {
    if (b.action === 'groups') return { status: 200, ok: true, json: async () => ({ groups: [{ key: 'phuket', name: 'Phuket Travel', waiting: 4, keys: ['phuket'] }], postedToday: 12, dailyCap: 60 }) };
    return { status: 200, ok: true, json: async () => ({}) };
  };
  const gRes = await sendMsg({ type: 'reply-groups' });
  assert.equal(gRes.ok, true);
  assert.equal(gRes.postedToday, 12);
  assert.equal(gRes.dailyCap, 60);
  assert.equal(localStore.replyRun.postedToday, 12);
  assert.equal(localStore.replyRun.dailyCap, 60);

  // 2. Concurrent replyStart / openNext only opens ONE tab; direct mode sets auto: false and keeps groupName.
  let releaseFirstFetch;
  const firstFetchGate = new Promise((r) => { releaseFirstFetch = r; });
  fetchHandler = async (b) => {
    if (b.action === 'next') {
      await firstFetchGate;
      return { status: 200, ok: true, json: async () => ({ lead: { id: 'aaaaaaaaaaaaaaaa', url: 'https://www.facebook.com/groups/phuket/posts/1/#waydidi-reply=aaaaaaaaaaaaaaaa', comment: 'Hi!', groupName: 'Phuket Travel' }, postedToday: 12, dailyCap: 60 }) };
    }
    return { status: 200, ok: true, json: async () => ({}) };
  };
  const p1 = sendMsg({ type: 'reply-start' });
  const p2 = sendMsg({ type: 'reply-start' });
  releaseFirstFetch();
  await Promise.all([p1, p2]);
  assert.equal(createdTabs.length, 1, 'opening guard prevents duplicate tabs');
  assert.ok(alarmsCleared >= 2);
  assert.deepEqual(sessionStore.replyTabs[101], { id: 'aaaaaaaaaaaaaaaa', comment: 'Hi!', groupName: 'Phuket Travel', auto: false });
  assert.equal(localStore.replyRun.nextAt, null);

  // 3. replyDone("skipped") immediately calls openNext() directly (no 30s alarm) and schedules exact gap alarm + nextAt when server replies wait:"gap".
  const retryAt = new Date(Date.now() + 180_000).toISOString();
  fetchHandler = async (b) => {
    if (b.action === 'skipped') return { status: 200, ok: true, json: async () => ({ done: 'skipped' }) };
    if (b.action === 'next') return { status: 200, ok: true, json: async () => ({ wait: 'gap', retryAt, postedToday: 13, dailyCap: 60 }) };
    return { status: 200, ok: true, json: async () => ({}) };
  };
  await sendMsg({ type: 'reply-done', action: 'skipped' }, 101);
  assert.deepEqual(removedTabs, [101]);
  assert.equal(alarmsCreated.length, 1, 'only the server gap alarm was scheduled (no blind 30s alarm)');
  assert.equal(typeof localStore.replyRun.nextAt, 'number');
  assert.equal(localStore.replyRun.postedToday, 13);
  assert.equal(localStore.replyRun.dailyCap, 60);
});
