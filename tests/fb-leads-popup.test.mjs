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
    "collectDue", "collectAdd", "collectNext",
    "collectPaste", "collectPasteAdd", "collectGroups", "collectNote",
    "replyStart", "replyStop", "groups", "per",
    "quota", "quotaCount", "quotaBadge", "quotaTrack", "quotaFill",
    "modeTelegram", "modeDirect", "modeDesc", "directAutoSubmitWrap", "directAutoSubmit", "alwaysSend", "countdown",
    "followupStart", "followupStop", "followupStatus",
    "run", "runGroups", "problem", "stats", "reply", "settings", "sample", "sampleNote",
  ];
  const elements = new Map(ids.map((id) => [id, new FakeElement("div", id)]));
  elements.get("target").value = "50";
  elements.get("targetLabel").textContent = "Lead posts to collect";
  elements.get("per").value = "10";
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

test("popup.html: omits Collect target segmented toggle and displays Lead posts to collect label", () => {
  const html = readFileSync(fileURLToPath(new URL("../extensions/fb-leads/popup.html", import.meta.url)), "utf8");
  assert.doesNotMatch(html, /id="collectTargetMode"/);
  assert.doesNotMatch(html, /id="targetModeLeads"/);
  assert.doesNotMatch(html, /id="targetModePosts"/);
  assert.match(html, /<span id="targetLabel">Lead posts to collect<\/span>/);
  assert.match(html, /id="replyMode"/);
});

test("popup.js: clicking Collect reads unblurred target input, clamps 5..100, persists leads mode, and sends targetMode: 'leads'", () => {
  const h = createPopupHarness({ target: 50, collectTargetMode: "posts" });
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

  // Out-of-range low value 2 without blur -> clamps to 5 and stays in leads mode
  targetEl.value = "2";
  collectEl.dispatch("click");

  // Out-of-range high value 250 without blur -> clamps to 100 and stays in leads mode
  targetEl.value = "250";
  collectEl.dispatch("click");

  const allStarts = h.sent.filter((m) => m.type === "collect-start");
  assert.equal(allStarts.length, 3);
  assert.deepEqual(allStarts[1], { type: "collect-start", target: 5, targetMode: "leads" });
  assert.deepEqual(allStarts[2], { type: "collect-start", target: 100, targetMode: "leads" });
  assert.equal(targetEl.value, "100");
  assert.equal(h.data.target, 100);
  assert.equal(h.data.collectTargetMode, "leads");
});

test("popup.js: locks progress, done copy, free-run 20-cap, and groupsSummary to leads-only even with legacy posts storage", () => {
  const h = createPopupHarness({
    collectTargetMode: "posts",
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

  // Legacy run.targetMode === "posts" still renders leads-only done copy and leads-only per-group summary
  h.chrome.storage.local.set({
    collectTargetMode: "posts",
    run: {
      state: "done",
      reason: "enough",
      target: 25,
      targetMode: "posts",
      groupsCount: 1,
      leads: 25,
      posts: 60,
      at: Date.now(),
      groupsSummary: [{ name: "Samui Expats", leads: 25, posts: 60, reason: "enough" }],
    },
  });
  assert.equal(
    h.elements.get("run").textContent,
    "Done: reached your lead target. 25 leads (target 25) · 60 posts looked at · 35 ignored.",
  );
  assert.equal(runGroups.hidden, false);
  assert.equal(runGroups.childNodes.length, 1);
  assert.equal(runGroups.childNodes[0].childNodes[0].childNodes[1].textContent, "Reached target");
  assert.equal(runGroups.childNodes[0].childNodes[1].textContent, "25/25 leads · 60 posts");

  // Running state with legacy run.targetMode === "posts" renders leads-only progress and hides groupsSummary
  h.chrome.storage.local.set({
    collectTargetMode: "posts",
    run: { state: "running", target: 25, targetMode: "posts", leads: 4, posts: 18, at: Date.now() },
  });
  assert.equal(
    h.elements.get("run").textContent,
    "Collecting… 4 of 25 leads · 18 posts looked at · 14 ignored",
  );
  assert.equal(runGroups.hidden, true);
  assert.equal(runGroups.childNodes.length, 0);
});

test("popup.html & popup.js: directAutoSubmit defaults off, hides in telegram mode, toggles/persists in direct mode, updates alwaysSend, and locks while running", () => {
  const html = readFileSync(fileURLToPath(new URL("../extensions/fb-leads/popup.html", import.meta.url)), "utf8");
  assert.match(html, /id="directAutoSubmitWrap"/);
  assert.match(html, /id="directAutoSubmit"/);
  assert.match(html, /Auto-submit reliable comments \(5–9s delay\)/);
  assert.match(html, /Only verified reliable leads · stops if QR fails · Cancel anytime/);

  const h = createPopupHarness({});
  const wrap = h.elements.get("directAutoSubmitWrap");
  const checkbox = h.elements.get("directAutoSubmit");
  const alwaysSend = h.elements.get("alwaysSend");
  const modeDirect = h.elements.get("modeDirect");
  const modeTelegram = h.elements.get("modeTelegram");

  // Defaults: telegram mode, directAutoSubmit hidden and unchecked.
  assert.equal(wrap.hidden, true);
  assert.equal(checkbox.checked, false);
  assert.equal(checkbox.disabled, false);
  assert.match(alwaysSend.textContent, /ส่ง Comment/);

  // Switch to Direct in Chrome: checkbox becomes visible, still unchecked by default, standard Direct copy.
  modeDirect.dispatch("click");
  assert.equal(wrap.hidden, false);
  assert.equal(checkbox.checked, false);
  assert.match(alwaysSend.textContent, /direct review and posting/);

  // Opt in to directAutoSubmit: persists boolean and updates #alwaysSend copy.
  checkbox.checked = true;
  checkbox.dispatch("change");
  assert.equal(h.data.directAutoSubmit, true);
  assert.match(alwaysSend.textContent, /Auto-submits verified reliable comments.*5–9s/i);
  assert.match(alwaysSend.textContent, /Cancel anytime/);
  assert.match(alwaysSend.textContent, /QR picture fails/);

  // Switching back to Telegram hides wrap and restores Telegram copy.
  modeTelegram.dispatch("click");
  assert.equal(wrap.hidden, true);
  assert.match(alwaysSend.textContent, /ส่ง Comment/);

  // While running in direct mode: checkbox is disabled and changes are ignored.
  h.chrome.storage.local.set({ replyMode: "direct", directAutoSubmit: true, replyRun: { active: true, message: "Running…" } });
  assert.equal(wrap.hidden, false);
  assert.equal(checkbox.checked, true);
  assert.equal(checkbox.disabled, true);
  checkbox.checked = false;
  checkbox.dispatch("change");
  assert.equal(checkbox.checked, true);
  assert.equal(h.data.directAutoSubmit, true);
});
