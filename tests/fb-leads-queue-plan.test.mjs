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
  assert.deepEqual(sessionStore.replyTabs[101], { id: 'aaaaaaaaaaaaaaaa', comment: 'Hi!', groupName: 'Phuket Travel', auto: false, preApproved: false, directAutoSubmit: false });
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

test('background.js: multi-group interleaving skips group-scoped cooldown to Group B, forwards preApproved/approved, and uses 8-25s jitter on earliest retryAt', async () => {
  const bgSource = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/background.js', import.meta.url)), 'utf8');
  const localStore = {
    token: 't'.repeat(32),
    replyMode: 'telegram',
    replyGroups: {
      per: 5,
      groups: [
        { key: 'groupA', name: 'Group A', on: true, keys: ['groupA'] },
        { key: 'groupB', name: 'Group B', on: true, keys: ['groupB'] },
      ],
    },
  };
  const sessionStore = {};
  const createdTabs = [];
  const alarmsCreated = [];
  let nextTabId = 200;
  const askedGroups = [];
  let fetchHandler = async () => ({ status: 200, ok: true, json: async () => ({}) });
  let onMessageFn = null;

  const bgSandbox = {
    console,
    Date,
    Math: Object.assign(Object.create(Math), { random: () => 0.5 }), // deterministic jitter: 8000 + 0.5 * 17000 = 16500ms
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
      if (body.action === 'next') askedGroups.push(body.groups || null);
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
        remove: async () => {},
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

  // 1. Group A is in group-scoped cooldown -> openNext interleaves immediately to Group B (preApproved: true).
  const retryA = new Date(Date.now() + 120_000).toISOString();
  fetchHandler = async (b) => {
    if (b.action === 'next' && b.groups && b.groups[0] === 'groupA') {
      return { status: 200, ok: true, json: async () => ({ wait: 'gap', scope: 'group', retryAt: retryA, postedToday: 1, dailyCap: 60 }) };
    }
    if (b.action === 'next' && b.groups && b.groups[0] === 'groupB') {
      return { status: 200, ok: true, json: async () => ({ lead: { id: 'bbbbbbbbbbbbbbbb', url: 'https://www.facebook.com/groups/groupB/posts/2/#waydidi-reply=bbbbbbbbbbbbbbbb', comment: 'Hello B', groupName: 'Group B', preApproved: true }, postedToday: 1, dailyCap: 60 }) };
    }
    if (b.action === 'ready') return { status: 200, ok: true, json: async () => ({ done: 'ready', approved: true }) };
    return { status: 200, ok: true, json: async () => ({}) };
  };
  await sendMsg({ type: 'reply-start' });
  assert.deepEqual(askedGroups, [['groupA'], ['groupB']]);
  assert.equal(createdTabs.length, 1);
  assert.equal(sessionStore.replyTabs[201].preApproved, true);
  assert.equal(alarmsCreated.length, 0, 'no sleep when Group B had a ready lead');

  // reply-ready forwards approved: true to reply.js when done === "ready".
  const rdy = await sendMsg({ type: 'reply-ready' }, 201);
  assert.equal(rdy.ok, true);
  assert.equal(rdy.approved, true);

  // reply-ready forwards status and sets approved: false when lead was skipped mid-claim (even if server returned approved: true without done: "ready").
  fetchHandler = async (b) => {
    if (b.action === 'ready') return { status: 200, ok: true, json: async () => ({ status: 'skipped', approved: true }) };
    return { status: 200, ok: true, json: async () => ({}) };
  };
  const rdySkipped = await sendMsg({ type: 'reply-ready' }, 201);
  assert.equal(rdySkipped.ok, true);
  assert.equal(rdySkipped.status, 'skipped');
  assert.equal(rdySkipped.approved, false);

  // 2. When ALL ticked groups return scope: "group" cooldown, schedules alarm on EARLIEST retryAt + 8-25s jitter.
  askedGroups.length = 0;
  alarmsCreated.length = 0;
  const earlyMs = Date.now() + 60_000;
  const lateMs = Date.now() + 150_000;
  fetchHandler = async (b) => {
    if (b.action === 'next' && b.groups && b.groups[0] === 'groupB') {
      return { status: 200, ok: true, json: async () => ({ wait: 'gap', scope: 'group', retryAt: new Date(lateMs).toISOString(), postedToday: 2, dailyCap: 60 }) };
    }
    if (b.action === 'next' && b.groups && b.groups[0] === 'groupA') {
      return { status: 200, ok: true, json: async () => ({ wait: 'gap', scope: 'group', retryAt: new Date(earlyMs).toISOString(), postedToday: 2, dailyCap: 60 }) };
    }
    return { status: 200, ok: true, json: async () => ({}) };
  };
  await sendMsg({ type: 'reply-start' });
  assert.equal(askedGroups.length, 2, 'tried both ticked groups');
  assert.equal(alarmsCreated.length, 1);
  assert.equal(alarmsCreated[0].info.when, earlyMs + 16500, 'schedules on earliest retryAt + deterministic 16.5s jitter');

  // 3. When server returns scope: "global", stops immediately without asking the second group.
  askedGroups.length = 0;
  alarmsCreated.length = 0;
  const globalMs = Date.now() + 45_000;
  fetchHandler = async () => ({ status: 200, ok: true, json: async () => ({ wait: 'gap', scope: 'global', retryAt: new Date(globalMs).toISOString(), postedToday: 2, dailyCap: 60 }) });
  await sendMsg({ type: 'reply-start' });
  assert.equal(askedGroups.length, 1, 'global floor stops without polling second group');
  assert.equal(alarmsCreated.length, 1);
  assert.equal(alarmsCreated[0].info.when, globalMs + 16500);
});

test('reply.js: pre-approved fast-path skips polling and submits after 4s countdown; QR failure NEVER auto-sends', async () => {
  const replySource = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/reply.js', import.meta.url)), 'utf8');

  async function runReplyScenario({ readyResponse, qrResult, lead }) {
    const sentMsgs = [];
    const barTexts = [];
    const timeoutDelays = [];
    let submitCalls = 0;
    const fakeEl = () => {
      const el = {
        id: '',
        textContent: '',
        className: '',
        children: [],
        shadowRoot: null,
        attachShadow() {
          const msgEl = { textContent: '' };
          const grpEl = { textContent: '', remove() {} };
          const navEl = { appendChild(c) { this.children.push(c); }, children: [] };
          this.shadowRoot = {
            set innerHTML(_) {},
            querySelector(sel) {
              if (sel === '.msg') return msgEl;
              if (sel === '.grp') return grpEl;
              if (sel === 'nav') return navEl;
              return null;
            },
          };
          Object.defineProperty(msgEl, 'textContent', {
            get() { return this._t || ''; },
            set(v) { this._t = v; barTexts.push(v); },
          });
          return this.shadowRoot;
        },
        appendChild(c) { this.children.push(c); return c; },
        addEventListener() {},
        remove() {},
      };
      return el;
    };
    const elements = new Map();
    const box = { textContent: lead.comment };
    const doc = {
      readyState: 'complete',
      body: fakeEl(),
      documentElement: fakeEl(),
      getElementById(id) { return elements.get(id) || null; },
      createElement() { return fakeEl(); },
      addEventListener() {},
      removeEventListener() {},
    };
    doc.documentElement.appendChild = (c) => { if (c.id) elements.set(c.id, c); return c; };

    const win = {
      location: { hash: '' },
      addEventListener() {},
      WaydidiLeads: {
        findCommentBox: () => box,
        ourComments: () => 0,
        commentsLike: () => 0,
        likePost: async () => 'already',
        fillComment: async () => 'filled',
        tagName: async () => 'absent',
        isSalesComment: () => Boolean(qrResult),
        attachPicture: async () => qrResult || 'attached',
        submitComment: () => { submitCalls++; return 'sent'; },
        unavailablePage: () => false,
        details: () => '{}',
      },
    };
    const sandbox = {
      window: win,
      document: doc,
      location: win.location,
      navigator: { clipboard: { writeText: async () => {} } },
      atob: (s) => Buffer.from(s, 'base64').toString('binary'),
      Uint8Array,
      File: class FakeFile { constructor(parts, name, opts) { this.name = name; this.type = opts?.type; } },
      Date,
      Math,
      Promise,
      Object,
      Array,
      String,
      Number,
      Boolean,
      setTimeout: (fn, ms) => { timeoutDelays.push(ms); fn(); return 1; },
      clearTimeout: () => {},
      setInterval: () => 1,
      clearInterval: () => {},
      chrome: {
        runtime: {
          sendMessage: async (msg) => {
            sentMsgs.push(msg);
            if (msg.type === 'reply-draft') return { lead };
            if (msg.type === 'reply-ready') return readyResponse;
            if (msg.type === 'reply-hand') return { ok: true };
            return { ok: true };
          },
        },
        storage: {
          local: {
            get: async (defs) => Object.assign({}, defs, { names: ['Waydidi Travel'], qr: { name: 'qr.png', data: 'data:image/png;base64,AA==' } }),
            set: async () => {},
          },
        },
      },
    };
    vm.runInNewContext(replySource, sandbox);
    // Flush microtask chain
    for (let i = 0; i < 15; i++) await new Promise((r) => setImmediate(r));
    return { sentMsgs, barTexts, timeoutDelays, submitCalls };
  }

  // 1. Pre-approved fast-path: skips reply-status polling, runs 4000ms countdown, submits comment.
  const pre = await runReplyScenario({
    readyResponse: { ok: true, approved: true },
    qrResult: null,
    lead: { id: 'cccccccccccccccc', comment: 'Helpful travel answer.', groupName: 'Phuket Travel', auto: true, preApproved: true },
  });
  assert.ok(pre.sentMsgs.some((m) => m.type === 'reply-ready'));
  assert.ok(pre.sentMsgs.some((m) => m.type === 'reply-sending'));
  assert.equal(pre.sentMsgs.some((m) => m.type === 'reply-status'), false, 'never polls reply-status when already pre-approved');
  assert.ok(pre.barTexts.some((t) => /^Pre-approved in Telegram\. Sending in \d+s…$/.test(t)));
  assert.ok(pre.timeoutDelays.includes(4000), '4s SEND_DELAY_MS countdown');
  assert.equal(pre.submitCalls, 1);

  // 2. QR failure on a pre-approved sales comment: calls reply-hand (qr) and NEVER auto-sends!
  const qrFail = await runReplyScenario({
    readyResponse: { ok: true, approved: true },
    qrResult: 'failed',
    lead: { id: 'dddddddddddddddd', comment: 'WhatsApp +66 63 206 4884', groupName: 'Phuket Travel', auto: true, preApproved: true },
  });
  assert.ok(qrFail.sentMsgs.some((m) => m.type === 'reply-hand' && m.reason === 'qr'));
  assert.equal(qrFail.sentMsgs.some((m) => m.type === 'reply-ready'), false, 'QR failure never triggers reply-ready');
  assert.equal(qrFail.sentMsgs.some((m) => m.type === 'reply-sending'), false, 'QR failure never auto-sends');
  assert.equal(qrFail.submitCalls, 0);

  // 3. Pre-approved lead skipped in Telegram mid-claim: reply-ready returns status: "skipped" -> aborts via done("skipped"), never submits!
  const skippedMidClaim = await runReplyScenario({
    readyResponse: { ok: true, status: 'skipped', approved: false },
    qrResult: null,
    lead: { id: 'eeeeeeeeeeeeeeee', comment: 'Helpful travel answer.', groupName: 'Phuket Travel', auto: true, preApproved: true },
  });
  assert.ok(skippedMidClaim.sentMsgs.some((m) => m.type === 'reply-ready'));
  assert.ok(skippedMidClaim.sentMsgs.some((m) => m.type === 'reply-done' && m.action === 'skipped'));
  assert.equal(skippedMidClaim.sentMsgs.some((m) => m.type === 'reply-sending'), false, 'skipped lead never enters send countdown');
  assert.equal(skippedMidClaim.sentMsgs.some((m) => m.type === 'reply-status'), false, 'skipped lead never starts polling');
  assert.equal(skippedMidClaim.submitCalls, 0);
});

test('reply.js: auto-skips on FIND_MS timeout, fast-skips after 2 consecutive commentsDisabled ticks, and never auto-skips on loginRequiredPage', async () => {
  const replySource = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/reply.js', import.meta.url)), 'utf8');

  async function mountNoBoxScenario({ commentsDisabledFn, loginRequiredPageFn, unavailablePageFn }) {
    const sentMsgs = [];
    const barTexts = [];
    let nowMs = 1_000_000;
    const intervals = new Map();
    let nextIntervalId = 1;

    const fakeEl = () => ({
      id: '',
      textContent: '',
      className: '',
      children: [],
      shadowRoot: null,
      attachShadow() {
        const msgEl = { _t: '' };
        const grpEl = { textContent: '', remove() {} };
        const navEl = { appendChild(c) { this.children.push(c); }, children: [] };
        this.shadowRoot = {
          set innerHTML(_) {},
          querySelector(sel) {
            if (sel === '.msg') return msgEl;
            if (sel === '.grp') return grpEl;
            if (sel === 'nav') return navEl;
            return null;
          },
        };
        Object.defineProperty(msgEl, 'textContent', {
          get() { return this._t; },
          set(v) { this._t = v; barTexts.push(v); },
        });
        return this.shadowRoot;
      },
      appendChild(c) { this.children.push(c); return c; },
      addEventListener() {},
      remove() {},
    });

    const elements = new Map();
    const doc = {
      readyState: 'complete',
      body: fakeEl(),
      documentElement: fakeEl(),
      getElementById(id) { return elements.get(id) || null; },
      createElement() { return fakeEl(); },
      addEventListener() {},
      removeEventListener() {},
    };
    doc.documentElement.appendChild = (c) => { if (c.id) elements.set(c.id, c); return c; };

    const FakeDate = { now: () => nowMs };
    const win = {
      location: { hash: '' },
      addEventListener() {},
      WaydidiLeads: {
        findCommentBox: () => null,
        ourComments: () => 0,
        commentsLike: () => 0,
        unavailablePage: unavailablePageFn || (() => false),
        commentsDisabled: commentsDisabledFn,
        loginRequiredPage: loginRequiredPageFn,
        details: () => '{}',
      },
    };
    const sandbox = {
      window: win,
      document: doc,
      location: win.location,
      navigator: { clipboard: { writeText: async () => {} } },
      Date: FakeDate,
      Math,
      Promise,
      Object,
      Array,
      String,
      Number,
      Boolean,
      setTimeout: (fn) => { fn(); return 1; },
      clearTimeout: () => {},
      setInterval: (fn) => { const id = nextIntervalId++; intervals.set(id, fn); return id; },
      clearInterval: (id) => { intervals.delete(id); },
      chrome: {
        runtime: {
          sendMessage: async (msg) => {
            sentMsgs.push(msg);
            if (msg.type === 'reply-draft') {
              return { lead: { id: 'ffffffffffffffff', comment: 'Helpful draft', groupName: 'Phuket Travel', auto: false } };
            }
            return { ok: true };
          },
        },
        storage: {
          local: {
            get: async (defs) => Object.assign({}, defs, { names: ['Waydidi Travel'] }),
            set: async () => {},
          },
        },
      },
    };
    vm.runInNewContext(replySource, sandbox);
    for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));

    const tick = async (advanceMs = 1500) => {
      nowMs += advanceMs;
      for (const fn of Array.from(intervals.values())) fn();
      for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
    };
    return { sentMsgs, barTexts, tick, activeIntervals: () => intervals.size };
  }

  // 1. Timeout auto-skip: no comment box after FIND_MS (20000ms) sends reply-done skipped once with exact bar copy.
  const timeoutCase = await mountNoBoxScenario({
    commentsDisabledFn: () => false,
    loginRequiredPageFn: () => false,
  });
  await timeoutCase.tick(19000);
  assert.equal(timeoutCase.sentMsgs.filter((m) => m.type === 'reply-done').length, 0, 'does not skip before FIND_MS');
  await timeoutCase.tick(1500);
  assert.deepEqual(
    plain(timeoutCase.sentMsgs.filter((m) => m.type === 'reply-done')),
    [{ type: 'reply-done', action: 'skipped' }],
  );
  assert.ok(
    timeoutCase.barTexts.some((t) => t.includes('No comment box found on this page (comments may be off). Skipped.')),
    `expected timeout skip bar text, got: ${JSON.stringify(timeoutCase.barTexts)}`,
  );
  assert.equal(timeoutCase.activeIntervals(), 0, 'cleans up watcher interval on auto-skip');
  // Further ticks never send a duplicate reply-done.
  await timeoutCase.tick(5000);
  assert.equal(timeoutCase.sentMsgs.filter((m) => m.type === 'reply-done').length, 1);

  // 2. Fast-path commentsDisabled: does NOT skip on tick 1, skips on tick 2 with clear message.
  const commentsOffCase = await mountNoBoxScenario({
    commentsDisabledFn: () => true,
    loginRequiredPageFn: () => false,
  });
  await commentsOffCase.tick(1500);
  assert.equal(commentsOffCase.sentMsgs.filter((m) => m.type === 'reply-done').length, 0, 'must not skip on tick 1');
  await commentsOffCase.tick(1500);
  assert.deepEqual(
    plain(commentsOffCase.sentMsgs.filter((m) => m.type === 'reply-done')),
    [{ type: 'reply-done', action: 'skipped' }],
  );
  assert.ok(
    commentsOffCase.barTexts.some((t) => t.includes('Comments are turned off on this post. Skipped.')),
    `expected comments-off bar text, got: ${JSON.stringify(commentsOffCase.barTexts)}`,
  );
  assert.equal(commentsOffCase.activeIntervals(), 0);

  // 3. Login/checkpoint guard: NEVER auto-skips even after FIND_MS elapses.
  const loginCase = await mountNoBoxScenario({
    commentsDisabledFn: () => true,
    loginRequiredPageFn: () => true,
  });
  await loginCase.tick(1500);
  await loginCase.tick(25000);
  await loginCase.tick(10000);
  assert.equal(loginCase.sentMsgs.filter((m) => m.type === 'reply-done').length, 0, 'login page must never auto-skip');
  const loginBars = loginCase.barTexts.filter((t) => /sign-in or checkpoint required/i.test(t));
  assert.equal(loginBars.length, 1, 'shows login-required bar once without spamming');
});
