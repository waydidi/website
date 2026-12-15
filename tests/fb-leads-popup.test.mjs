import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

class FakeElement {
  constructor(tag, id = "") {
    this.tagName = String(tag).toUpperCase();
    this.id = id;
    this.className = "";
    this._textContent = "";
    this.value = "";
    this.checked = false;
    this.disabled = false;
    this.hidden = false;
    this.title = "";
    this.type = "";
    this.style = {};
    this.attrs = new Map();
    this.listeners = new Map();
    this.childNodes = [];
  }
  get textContent() {
    if (this.childNodes.length) {
      return this.childNodes.map((c) => c.textContent).join("");
    }
    return this._textContent;
  }
  set textContent(val) {
    this._textContent = String(val ?? "");
    this.childNodes = [];
  }
  setAttribute(k, v) {
    this.attrs.set(k, String(v));
  }
  getAttribute(k) {
    return this.attrs.has(k) ? this.attrs.get(k) : null;
  }
  addEventListener(evt, fn) {
    if (!this.listeners.has(evt)) this.listeners.set(evt, []);
    this.listeners.get(evt).push(fn);
  }
  dispatch(evt, eventObj = {}) {
    const list = this.listeners.get(evt) || [];
    for (const fn of list) fn(eventObj);
  }
  appendChild(child) {
    this.childNodes.push(child);
    return child;
  }
  focus() {}
}

function createPopupHarness(initialStore = {}) {
  const ids = [
    "enabled", "collect", "stop", "target", "targetLabel", "collectAutoSwitch",
    "targetModeLeads", "targetModePosts", "collectDue", "collectAdd", "collectNext",
    "collectPaste", "collectPasteAdd", "collectGroups", "collectNote",
    "replyStart", "replyStop", "groups", "per",
    "quota", "quotaCount", "quotaBadge", "quotaTrack", "quotaFill",
    "modeTelegram", "modeDirect", "modeDesc", "alwaysSend", "countdown",
    "followupStart", "followupStop", "followupStatus",
    "run", "runGroups", "problem", "stats", "reply", "settings", "sample", "sampleNote",
  ];
  const elements = new Map(ids.map((id) => [id, new FakeElement("div", id)]));
  elements.get("target").value = "50";
  elements.get("per").value = "10";
  elements.get("targetModeLeads").setAttribute("data-target-mode", "leads");
  elements.get("targetModeLeads").setAttribute("aria-checked", "true");
  elements.get("targetModePosts").setAttribute("data-target-mode", "posts");
  elements.get("targetModePosts").setAttribute("aria-checked", "false");
  elements.get("modeTelegram").setAttribute("data-mode", "telegram");
  elements.get("modeDirect").setAttribute("data-mode", "direct");

  const data = JSON.parse(JSON.stringify(initialStore));
  const listeners = [];
  const sent = [];

  const document = {
    activeElement: null,
    getElementById: (id) => elements.get(id) || null,
    createElement: (tag) => new FakeElement(tag),
  };

  const chrome = {
    runtime: {
      lastError: undefined,
      sendMessage: (msg, cb) => {
        sent.push(JSON.parse(JSON.stringify(msg)));
        if (cb) {
          if (msg.type === "reply-groups") cb({ ok: true, groups: [] });
          else if (msg.type === "collect-list") cb({ ok: true, groups: [], orderMode: "custom" });
          else cb({ ok: true });
        }
      },
      openOptionsPage: () => {},
    },
    storage: {
      local: {
        get: (defaults, cb) => {
          const out = {};
          for (const k of Object.keys(defaults)) out[k] = k in data ? data[k] : defaults[k];
          cb(JSON.parse(JSON.stringify(out)));
        },
        set: (patch, cb) => {
          Object.assign(data, JSON.parse(JSON.stringify(patch)));
          for (const l of listeners) l(patch);
          if (cb) cb();
        },
      },
      onChanged: { addListener: (fn) => listeners.push(fn) },
    },
    tabs: { query: (_q, cb) => cb([]) },
  };

  const windowListeners = new Map();
  const box = {
    URL,
    Date,
    Math,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    parseInt,
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
    document,
    chrome,
    navigator: { clipboard: { writeText: async () => {} } },
    addEventListener: (evt, fn) => {
      if (!windowListeners.has(evt)) windowListeners.set(evt, []);
      windowListeners.get(evt).push(fn);
    },
  };
  box.window = box;
  box.self = box;

  vm.createContext(box);
  for (const file of ["queue-plan.js", "collect-plan.js", "popup.js"]) {
    const src = readFileSync(fileURLToPath(new URL("../extensions/fb-leads/" + file, import.meta.url)), "utf8");
    vm.runInContext(src, box);
  }

  return { elements, data, sent, chrome, document };
}

test("popup.js: clicking Collect reads unblurred target input (30), clamps 5..100, persists, and sends target + targetMode", () => {
  const h = createPopupHarness({ target: 50, collectTargetMode: "leads" });
  const targetEl = h.elements.get("target");
  const collectEl = h.elements.get("collect");

  // Simulate user typing 30 without firing change/blur
  h.document.activeElement = targetEl;
  targetEl.value = "30";
  collectEl.dispatch("click");

  const startMsgs = h.sent.filter((m) => m.type === "collect-start");
  assert.equal(startMsgs.length, 1);
  assert.deepEqual(startMsgs[0], { type: "collect-start", target: 30, targetMode: "leads" });
  assert.equal(h.data.target, 30);
  assert.equal(h.data.collectTargetMode, "leads");

  // Switch to Total posts + type out-of-range 2 without blur -> clamps to 5 and sends posts mode
  h.elements.get("targetModePosts").dispatch("click");
  targetEl.value = "2";
  collectEl.dispatch("click");

  const allStarts = h.sent.filter((m) => m.type === "collect-start");
  assert.equal(allStarts.length, 2);
  assert.deepEqual(allStarts[1], { type: "collect-start", target: 5, targetMode: "posts" });
  assert.equal(targetEl.value, "5");
  assert.equal(h.data.target, 5);
  assert.equal(h.data.collectTargetMode, "posts");
});

test("popup.js: free-run copy reflects 20-run daily cap and groupsSummary renders safe DOM rows with stop reasons", () => {
  const h = createPopupHarness({
    run: {
      state: "done",
      reason: "rotation_done",
      target: 30,
      targetMode: "leads",
      groupsCount: 2,
      leads: 42,
      posts: 120,
      free: true,
      at: Date.now(),
      groupsSummary: [
        { name: "Khao Lak Community", leads: 30, posts: 70, reason: "enough" },
        { name: "<script>xss()</script> Phuket", leads: 12, posts: 50, reason: "end" },
      ],
    },
  });

  const runText = h.elements.get("run").textContent;
  assert.match(runText, /today's 20\./);
  assert.doesNotMatch(runText, /today's 4\./);

  const runGroups = h.elements.get("runGroups");
  assert.equal(runGroups.hidden, false);
  assert.equal(runGroups.childNodes.length, 2);

  const row0 = runGroups.childNodes[0];
  assert.equal(row0.childNodes[0].childNodes[0].textContent, "Khao Lak Community");
  assert.equal(row0.childNodes[0].childNodes[1].textContent, "Reached target");
  assert.equal(row0.childNodes[1].textContent, "30/30 leads · 70 posts");

  const row1 = runGroups.childNodes[1];
  assert.equal(row1.childNodes[0].childNodes[0].textContent, "<script>xss()</script> Phuket");
  assert.equal(row1.childNodes[0].childNodes[1].textContent, "End of feed");
  assert.equal(row1.childNodes[1].textContent, "12/30 leads · 50 posts");

  // Posts mode switches breakdown to posts/target · leads
  h.chrome.storage.local.set({
    run: {
      state: "done",
      reason: "limit",
      target: 25,
      targetMode: "posts",
      groupsCount: 1,
      leads: 4,
      posts: 19,
      at: Date.now(),
      groupsSummary: [{ name: "Samui Expats", leads: 4, posts: 19, reason: "limit" }],
    },
  });
  assert.equal(runGroups.hidden, false);
  assert.equal(runGroups.childNodes.length, 1);
  assert.equal(runGroups.childNodes[0].childNodes[0].childNodes[1].textContent, "Daily limit");
  assert.equal(runGroups.childNodes[0].childNodes[1].textContent, "19/25 posts · 4 leads");

  // Running state hides groupsSummary
  h.chrome.storage.local.set({
    run: { state: "running", target: 25, targetMode: "posts", leads: 1, posts: 3, at: Date.now() },
  });
  assert.equal(runGroups.hidden, true);
  assert.equal(runGroups.childNodes.length, 0);
});
