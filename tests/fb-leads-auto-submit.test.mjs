import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const BG_SRC = readFileSync(fileURLToPath(new URL("../extensions/fb-leads/background.js", import.meta.url)), "utf8");
const QUEUE_PLAN_SRC = readFileSync(fileURLToPath(new URL("../extensions/fb-leads/queue-plan.js", import.meta.url)), "utf8");
const COLLECT_PLAN_SRC = readFileSync(fileURLToPath(new URL("../extensions/fb-leads/collect-plan.js", import.meta.url)), "utf8");
const REPLY_SRC = readFileSync(fileURLToPath(new URL("../extensions/fb-leads/reply.js", import.meta.url)), "utf8");

function createBackgroundHarness({ local = {}, session = {}, fetchImpl } = {}) {
  const localData = JSON.parse(JSON.stringify({ token: "tok-test-1234567890", ...local }));
  const sessionData = JSON.parse(JSON.stringify(session));
  const createdTabs = [];
  const fetchCalls = [];
  let messageListener = null;
  let removedListener = null;

  const makeArea = (store) => ({
    get: async (defaults) => {
      const out = {};
      for (const k of Object.keys(defaults)) out[k] = k in store ? store[k] : defaults[k];
      return JSON.parse(JSON.stringify(out));
    },
    set: async (patch) => {
      Object.assign(store, JSON.parse(JSON.stringify(patch)));
    },
  });

  let nextTabId = 100;
  const sandbox = {
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Math,
    Date,
    Promise,
    Set,
    WeakSet,
    JSON,
    URL,
    TextEncoder,
    Uint8Array,
    parseInt,
    crypto: globalThis.crypto,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    importScripts: (...files) => {
      for (const f of files) {
        if (f === "queue-plan.js") vm.runInContext(QUEUE_PLAN_SRC, sandbox);
        if (f === "collect-plan.js") vm.runInContext(COLLECT_PLAN_SRC, sandbox);
      }
    },
    fetch: async (url, init) => {
      const body = init && init.body ? JSON.parse(init.body) : null;
      fetchCalls.push({ url, body });
      return fetchImpl(url, body);
    },
    chrome: {
      runtime: {
        id: "ext-test-id",
        onInstalled: { addListener: () => {} },
        onStartup: { addListener: () => {} },
        onMessage: { addListener: (fn) => { messageListener = fn; } },
      },
      storage: {
        local: makeArea(localData),
        session: makeArea(sessionData),
        onChanged: { addListener: () => {} },
      },
      alarms: {
        clear: () => {},
        create: () => {},
        onAlarm: { addListener: () => {} },
      },
      action: {
        setBadgeText: () => {},
        setBadgeBackgroundColor: () => {},
      },
      tabs: {
        create: async (opts) => {
          const tab = { id: ++nextTabId, ...opts };
          createdTabs.push(tab);
          return tab;
        },
        remove: async () => {},
        onUpdated: { addListener: () => {} },
        onRemoved: { addListener: (fn) => { removedListener = fn; } },
      },
    },
  };
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(BG_SRC, sandbox);

  const sendMessage = (message, tabId) => new Promise((resolve) => {
    const sender = { id: "ext-test-id", ...(tabId !== undefined ? { tab: { id: tabId } } : {}) };
    messageListener(message, sender, resolve);
  });

  return { localData, sessionData, createdTabs, fetchCalls, sendMessage, fireRemoved: (tabId) => removedListener(tabId) };
}

test("background.js: openNext & replyDraft enable directAutoSubmit ONLY when replyMode==='direct' && directAutoSubmit && lead.reliable===true, and tab close/stop releases cleanly", async () => {
  const lead = {
    id: "aaaaaaaaaaaaaaaa",
    url: "https://www.facebook.com/groups/phuket/posts/1001/#waydidi-reply=aaaaaaaaaaaaaaaa",
    comment: "Head into Phuket Town for your wait.",
    groupName: "Phuket Travel",
    preApproved: false,
    reliable: true,
  };

  // 1. Direct mode + opt-in ON + reliable: true -> directAutoSubmit: true and "(auto-submit 5–9s)" message.
  const h1 = createBackgroundHarness({
    local: { replyMode: "direct", directAutoSubmit: true },
    fetchImpl: async () => ({ status: 200, json: async () => ({ lead, postedToday: 2, dailyCap: 60 }) }),
  });
  await h1.sendMessage({ type: "reply-start" });
  assert.equal(h1.createdTabs.length, 1);
  const tabId = h1.createdTabs[0].id;
  assert.equal(h1.sessionData.replyTabs[tabId].directAutoSubmit, true);
  assert.equal(h1.sessionData.replyTabs[tabId].auto, false);
  assert.match(h1.localData.replyRun.message, /\(auto-submit 5–9s\)/);

  // Closing the tab releases the lead (never calls auto_failed even if reply-sending were ever received).
  await h1.sendMessage({ type: "reply-sending" }, tabId);
  assert.equal(h1.sessionData.replyTabs[tabId].sending, undefined, "replySending ignores non-Telegram tabs");
  await h1.fireRemoved(tabId);
  const releaseCalls = h1.fetchCalls.filter((c) => c.body && c.body.action === "release");
  const autoFailCalls = h1.fetchCalls.filter((c) => c.body && c.body.action === "auto_failed");
  assert.equal(releaseCalls.length, 1);
  assert.equal(autoFailCalls.length, 0);

  // 2. Fail-closed: missing or false lead.reliable -> directAutoSubmit: false even when opt-in ON.
  for (const badReliable of [undefined, false, 1, "true"]) {
    const hBad = createBackgroundHarness({
      local: { replyMode: "direct", directAutoSubmit: true },
      fetchImpl: async () => ({
        status: 200,
        json: async () => ({ lead: { ...lead, reliable: badReliable }, postedToday: 0, dailyCap: 60 }),
      }),
    });
    const draft = await hBad.sendMessage({ type: "reply-draft", id: lead.id }, 201);
    assert.equal(draft.lead.directAutoSubmit, false, `reliable=${String(badReliable)} must fail closed`);
  }

  // 3. Direct mode + opt-in OFF -> directAutoSubmit: false and standard manual copy.
  const hOff = createBackgroundHarness({
    local: { replyMode: "direct", directAutoSubmit: false },
    fetchImpl: async () => ({ status: 200, json: async () => ({ lead, postedToday: 0, dailyCap: 60 }) }),
  });
  await hOff.sendMessage({ type: "reply-start" });
  const offTab = hOff.createdTabs[0].id;
  assert.equal(hOff.sessionData.replyTabs[offTab].directAutoSubmit, false);
  assert.match(hOff.localData.replyRun.message, /Review and press Post on Facebook/);

  // 4. Telegram mode + opt-in ON -> auto: true, directAutoSubmit: false.
  const hTg = createBackgroundHarness({
    local: { replyMode: "telegram", directAutoSubmit: true },
    fetchImpl: async () => ({ status: 200, json: async () => ({ lead, postedToday: 0, dailyCap: 60 }) }),
  });
  const tgDraft = await hTg.sendMessage({ type: "reply-draft", id: lead.id }, 301);
  assert.equal(tgDraft.lead.auto, true);
  assert.equal(tgDraft.lead.directAutoSubmit, false);
});

function createReplyHarness({
  lead,
  fillResult = "filled",
  isSales = false,
  qrData = "data:image/jpeg;base64,/9j/4AAQ",
  attachResult = "attached",
  submitResult = "button",
  commentsLikeFn = () => 0,
  ourCommentsFn = () => 0,
  randomVal = 0.5,
} = {}) {
  const sent = [];
  const timeouts = [];
  const intervals = [];
  const barHistory = [];
  let submitCalls = 0;
  let nowMs = 1_700_000_000_000;
  let timerSeq = 0;

  const makeEl = () => ({
    textContent: "",
    className: "",
    children: [],
    listeners: new Map(),
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    addEventListener(evt, fn) { this.listeners.set(evt, fn); },
    remove() {},
    attachShadow() {
      let grp = makeEl();
      let msg = makeEl();
      let nav = makeEl();
      let html = "";
      this.shadowRoot = {
        get innerHTML() { return html; },
        set innerHTML(v) {
          html = String(v || "");
          grp = makeEl();
          msg = makeEl();
          nav = makeEl();
        },
        querySelector(sel) {
          if (sel === ".grp") return grp;
          if (sel === ".msg") return msg;
          if (sel === "nav") return nav;
          return null;
        },
      };
      return this.shadowRoot;
    },
  });

  let hostEl = null;
  const fakeBox = { textContent: "" };
  const doc = {
    readyState: "complete",
    body: makeEl(),
    documentElement: { appendChild(el) { hostEl = el; return el; } },
    getElementById(id) { return id === "waydidi-reply-bar" ? hostEl : null; },
    createElement() { return makeEl(); },
    addEventListener() {},
    removeEventListener() {},
  };

  class FakeDate extends Date {
    static now() { return nowMs; }
  }
  class FakeFile {
    constructor(parts, name, opts) { this.parts = parts; this.name = name; this.type = opts && opts.type; }
  }

  const sandbox = {
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Math: Object.assign(Object.create(Math), { random: () => randomVal }),
    Date: FakeDate,
    Promise,
    Set,
    WeakSet,
    JSON,
    Uint8Array,
    File: FakeFile,
    atob: (b64) => Buffer.from(b64, "base64").toString("binary"),
    setTimeout: (fn, ms) => {
      const entry = { id: ++timerSeq, fn, ms: Number(ms) || 0, cleared: false };
      timeouts.push(entry);
      return entry.id;
    },
    clearTimeout: (id) => {
      const t = timeouts.find((x) => x.id === id);
      if (t) t.cleared = true;
    },
    setInterval: (fn, ms) => {
      const entry = { id: ++timerSeq, fn, ms: Number(ms) || 0, cleared: false };
      intervals.push(entry);
      return entry.id;
    },
    clearInterval: (id) => {
      const t = intervals.find((x) => x.id === id);
      if (t) t.cleared = true;
    },
    location: { hash: "#waydidi-reply=" + lead.id },
    document: doc,
    navigator: { clipboard: { writeText: () => Promise.resolve() } },
    chrome: {
      runtime: {
        sendMessage: (m) => {
          sent.push(m);
          if (m.type === "reply-draft") return Promise.resolve({ lead: { ...lead } });
          return Promise.resolve({ ok: true });
        },
      },
      storage: {
        local: {
          get: (defs) => {
            const out = { ...defs };
            if ("names" in defs) out.names = ["Waydidi Travel"];
            if ("qr" in defs) out.qr = qrData ? { name: "qr.jpg", data: qrData } : null;
            return Promise.resolve(out);
          },
        },
      },
    },
    WaydidiLeads: {
      findCommentBox: () => fakeBox,
      ourComments: (...args) => ourCommentsFn(...args),
      commentsLike: (...args) => commentsLikeFn(...args),
      likePost: async () => "already",
      fillComment: async (_d, box, text) => {
        if (fillResult === "filled") box.textContent = text;
        return fillResult;
      },
      tagName: async () => "absent",
      isSalesComment: () => isSales,
      attachPicture: async () => attachResult,
      submitComment: () => {
        submitCalls++;
        return submitResult;
      },
    },
    addEventListener() {},
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(REPLY_SRC, sandbox);

  const flush = () => new Promise((r) => setTimeout(r, 15));
  const currentBar = () => {
    if (!hostEl) return { msg: "", buttons: [] };
    const msg = hostEl.shadowRoot.querySelector(".msg").textContent;
    const btns = hostEl.shadowRoot.querySelector("nav").children.map((b) => ({ text: b.textContent, click: () => b.listeners.get("click")() }));
    barHistory.push(msg);
    return { msg, buttons: btns };
  };
  const runTimeouts = async (predicate = () => true) => {
    const due = timeouts.filter((t) => !t.cleared && !t.ran && predicate(t));
    for (const t of due) {
      t.ran = true;
      nowMs += t.ms;
      t.fn();
      await flush();
    }
  };
  const tickWatch = async (advanceMs = 0) => {
    nowMs += advanceMs;
    for (const iv of intervals.filter((x) => !x.cleared && x.ms === 1500)) {
      iv.fn();
      await flush();
    }
  };

  return {
    sent,
    timeouts,
    intervals,
    flush,
    currentBar,
    runTimeouts,
    tickWatch,
    getSubmitCalls: () => submitCalls,
  };
}

test("reply.js Guarded Auto-Submit: submits after 5–9s countdown when directAutoSubmit=true + fill & QR ok, never sends reply-sending or auto_failed", async () => {
  const h = createReplyHarness({
    lead: { id: "1111111111111111", comment: "Try Phuket Town. WhatsApp +66 63 206 4884", groupName: "Phuket", auto: false, directAutoSubmit: true },
    isSales: true,
    attachResult: "attached",
    randomVal: 0.4, // 5 + floor(0.4 * 5) = 7 seconds
  });
  await h.flush();
  // Fire the 800ms LIKE_SETTLE_MS timer to trigger fillComment + tagAndPicture + startDirectAutoSubmit.
  await h.runTimeouts((t) => t.ms === 800);

  const countdownBar = h.currentBar();
  assert.match(countdownBar.msg, /Auto-submitting in 7s…/);
  assert.deepEqual(countdownBar.buttons.map((b) => b.text), ["Cancel (review)", "Stop queue"]);
  assert.equal(h.getSubmitCalls(), 0, "must not submit before countdown completes");
  assert.equal(h.sent.some((m) => m.type === "reply-sending"), false, "must not emit Telegram-only reply-sending");

  // Fire the 7000ms auto-submit countdown timer.
  const autoTimer = h.timeouts.find((t) => !t.cleared && t.ms >= 5000 && t.ms <= 9000);
  assert.ok(autoTimer, "countdown timer must be between 5000ms and 9000ms");
  assert.equal(autoTimer.ms, 7000);
  await h.runTimeouts((t) => t.id === autoTimer.id);

  assert.equal(h.getSubmitCalls(), 1, "submits once after countdown");
  assert.equal(h.sent.some((m) => m.action === "auto_failed"), false);
});

test("reply.js Guarded Auto-Submit: Cancel (review) stops timer immediately, never submits, and drops to manualBar", async () => {
  const h = createReplyHarness({
    lead: { id: "2222222222222222", comment: "Private van is easiest.", groupName: "Phuket", auto: false, directAutoSubmit: true },
    randomVal: 0.0, // 5 seconds
  });
  await h.flush();
  await h.runTimeouts((t) => t.ms === 800);

  const countdownBar = h.currentBar();
  assert.match(countdownBar.msg, /Auto-submitting in 5s…/);
  const cancelBtn = countdownBar.buttons.find((b) => b.text === "Cancel (review)");
  assert.ok(cancelBtn);
  cancelBtn.click();
  await h.flush();

  const manual = h.currentBar();
  assert.match(manual.msg, /Auto-submit cancelled\./);
  assert.match(manual.msg, /press Post on Facebook yourself/);
  assert.equal(h.timeouts.filter((t) => !t.cleared && t.ms >= 5000).length, 0, "countdown timer cleared on cancel");
  assert.equal(h.getSubmitCalls(), 0, "must never submit after cancel");
});

test("reply.js Guarded Auto-Submit: fails closed on QR failure, directAutoSubmit=false, duplicate, submitComment==='none', and 30s timeout (never calls auto_failed)", async () => {
  // 1. QR attach fails on sales comment -> falls back to manualBar, never submits.
  const hQr = createReplyHarness({
    lead: { id: "3333333333333333", comment: "Book on WhatsApp +66 63 206 4884", groupName: "Phuket", auto: false, directAutoSubmit: true },
    isSales: true,
    attachResult: "failed",
  });
  await hQr.flush();
  await hQr.runTimeouts((t) => t.ms === 800);
  assert.match(hQr.currentBar().msg, /QR picture could not be added/);
  assert.equal(hQr.getSubmitCalls(), 0);
  assert.equal(hQr.timeouts.some((t) => !t.cleared && t.ms >= 5000), false);

  // 2. directAutoSubmit=false -> stays manual, never submits.
  const hOff = createReplyHarness({
    lead: { id: "4444444444444444", comment: "Plain direct comment", groupName: "Phuket", auto: false, directAutoSubmit: false },
  });
  await hOff.flush();
  await hOff.runTimeouts((t) => t.ms === 800);
  assert.match(hOff.currentBar().msg, /press Post on Facebook yourself/);
  assert.equal(hOff.getSubmitCalls(), 0);

  // 3. Duplicate detected right before submit -> marks posted, never calls submitComment.
  let likeCalls = 0;
  const hDup = createReplyHarness({
    lead: { id: "5555555555555555", comment: "Already posted comment here.", groupName: "Phuket", auto: false, directAutoSubmit: true },
    commentsLikeFn: () => {
      likeCalls++;
      // 0 on initial fill() and startDirectAutoSubmit(), 1 right before submitComment().
      return likeCalls >= 3 ? 1 : 0;
    },
  });
  await hDup.flush();
  await hDup.runTimeouts((t) => t.ms === 800);
  await hDup.runTimeouts((t) => t.ms >= 5000 && t.ms <= 9000);
  assert.equal(hDup.getSubmitCalls(), 0, "duplicate re-check prevents double-post");
  assert.deepEqual(JSON.parse(JSON.stringify(hDup.sent.filter((m) => m.type === "reply-done"))), [{ type: "reply-done", action: "posted" }]);

  // 4. submitComment returns "none" -> falls back to manualBar, never calls auto_failed.
  const hNone = createReplyHarness({
    lead: { id: "6666666666666666", comment: "No Post button case.", groupName: "Phuket", auto: false, directAutoSubmit: true },
    submitResult: "none",
  });
  await hNone.flush();
  await hNone.runTimeouts((t) => t.ms === 800);
  await hNone.runTimeouts((t) => t.ms >= 5000 && t.ms <= 9000);
  assert.equal(hNone.getSubmitCalls(), 1);
  assert.match(hNone.currentBar().msg, /Auto-submit could not find the Post button/);
  assert.equal(hNone.sent.some((m) => m.action === "auto_failed"), false);

  // 5. 30s POSTED_MS timeout -> falls back to manualBar, never calls auto_failed and never retries.
  const hTimeout = createReplyHarness({
    lead: { id: "7777777777777777", comment: "Slow confirmation case.", groupName: "Phuket", auto: false, directAutoSubmit: true },
    submitResult: "button",
  });
  await hTimeout.flush();
  await hTimeout.runTimeouts((t) => t.ms === 800);
  await hTimeout.runTimeouts((t) => t.ms >= 5000 && t.ms <= 9000);
  assert.equal(hTimeout.getSubmitCalls(), 1);
  await hTimeout.tickWatch(31_000);
  assert.match(hTimeout.currentBar().msg, /Auto-submit could not confirm posting within 30s/);
  assert.equal(hTimeout.sent.some((m) => m.action === "auto_failed"), false);
  assert.equal(hTimeout.getSubmitCalls(), 1, "never retries automatically");
});
