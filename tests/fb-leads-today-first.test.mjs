import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const extPath = (file) => fileURLToPath(new URL("../extensions/fb-leads/" + file, import.meta.url));
const readExt = (file) => readFileSync(extPath(file), "utf8");

function loadExt(files, extra = {}) {
  const box = {
    console,
    URL,
    Date,
    Math,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    JSON,
    Promise,
    Set,
    Map,
    WeakMap,
    WeakSet,
    Uint8Array,
    AbortController,
    TextEncoder: globalThis.TextEncoder,
    crypto: globalThis.crypto,
    encodeURIComponent,
    setTimeout,
    clearTimeout,
    ...extra,
  };
  box.window = box;
  box.self = box;
  vm.createContext(box);
  for (const f of files) vm.runInContext(readExt(f), box);
  return box;
}

// Minimal DOM node stub for extractor.js unit tests (no browser dependency needed)
class StubEl {
  constructor(tag, attrs = {}, children = []) {
    this.nodeType = 1;
    this.tagName = tag.toUpperCase();
    this.attrs = { ...attrs };
    this.children = [];
    this.childNodes = [];
    this.parentElement = null;
    for (const c of children) this.append(c);
  }
  append(child) {
    if (typeof child === "string") {
      this.childNodes.push({ nodeType: 3, textContent: child });
    } else {
      child.parentElement = this;
      this.children.push(child);
      this.childNodes.push(child);
    }
    return this;
  }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
  get textContent() { return this.childNodes.map((n) => n.textContent || "").join(""); }
  get innerText() { return this.textContent; }
  contains(node) {
    if (node === this) return true;
    return this.children.some((c) => c.contains(node));
  }
  matches(sel) {
    return sel.split(",").some((part) => {
      const s = part.trim();
      if (s === '[role="feed"] > div') return this.tagName === "DIV" && this.parentElement?.getAttribute("role") === "feed";
      if (s === "[aria-posinset]") return this.hasAttribute("aria-posinset");
      if (s === '[role="article"]') return this.getAttribute("role") === "article";
      if (s === '[data-ad-rendering-role="story_message"]') return this.getAttribute("data-ad-rendering-role") === "story_message";
      if (s === '[data-ad-comet-preview="message"]') return this.getAttribute("data-ad-comet-preview") === "message";
      if (s === '[data-ad-preview="message"]') return this.getAttribute("data-ad-preview") === "message";
      if (s === '[data-ad-rendering-role="profile_name"]') return this.getAttribute("data-ad-rendering-role") === "profile_name";
      if (s === '[data-ad-rendering-role="like_button"]') return this.getAttribute("data-ad-rendering-role") === "like_button";
      if (s === "span[dir]") return this.tagName === "SPAN" && this.hasAttribute("dir");
      if (s === 'div[dir="auto"]') return this.tagName === "DIV" && this.getAttribute("dir") === "auto";
      if (s === 'span[dir="auto"]') return this.tagName === "SPAN" && this.getAttribute("dir") === "auto";
      if (s === "a") return this.tagName === "A";
      if (s === "span") return this.tagName === "SPAN";
      if (s === "div") return this.tagName === "DIV";
      if (s === "abbr[title]") return this.tagName === "ABBR" && this.hasAttribute("title");
      if (s === "time") return this.tagName === "TIME";
      if (s === "a[href]") return this.tagName === "A" && this.hasAttribute("href");
      if (s === "a[data-waydidi-href]") return this.tagName === "A" && this.hasAttribute("data-waydidi-href");
      if (s === "[aria-label]") return this.hasAttribute("aria-label");
      if (s === "[title]") return this.hasAttribute("title");
      if (s === '[role="button"]') return this.getAttribute("role") === "button";
      if (s === '[role="toolbar"]') return this.getAttribute("role") === "toolbar";
      if (s === '[role="navigation"]') return this.getAttribute("role") === "navigation";
      return false;
    });
  }
  closest(sel) {
    if (this.matches(sel)) return this;
    return this.parentElement ? this.parentElement.closest(sel) : null;
  }
  querySelectorAll(sel) {
    const out = [];
    const walk = (el) => {
      for (const c of el.children) {
        if (c.matches(sel)) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}

test("extractor.js: classifyPostAge handles EN/TH/ZH/RU/KO relative and calendar timestamps accurately", () => {
  const { WaydidiLeads } = loadExt(["extractor.js"]);
  const nowMs = new Date(2026, 11, 15, 14, 0, 0).getTime(); // Local Dec 15, 2026 14:00

  const todayCases = [
    "Just now", "now", "เมื่อสักครู่", "สักครู่", "刚刚", "剛剛", "только что", "방금", "방금 전",
    "Today", "Today at 10:30 AM", "วันนี้", "วันนี้ เวลา 09:15", "今天", "今天 10:30", "сегодня", "오늘",
    "45s", "30 seconds ago", "20 วินาที", "30秒", "30초",
    "5m", "12 mins", "5 minutes ago", "30 นาที", "5 น.", "15分钟", "15 分鐘", "5 мин", "10분",
    "1h", "3h", "23 hrs", "an hour ago", "2 ชม.", "2 ชั่วโมง", "2小时", "2 小時", "2 ч", "2 часа", "2시간",
    " · 3h · ", "\u200B2 ชม.\u200B",
    "15 December", "Dec 15", "15 Dec 2026", "15 ธ.ค.", "15 ธันวาคม 2569", "12月15日", "12월 15일", "15 декабря", "2026-12-15",
  ];
  for (const label of todayCases) {
    assert.equal(WaydidiLeads.classifyPostAge(label, nowMs), "today", `expected "today" for: ${label}`);
  }

  const previousCases = [
    "24h", "25 hrs", "Yesterday", "Yesterday at 18:45", "เมื่อวานนี้", "เมื่อวาน เวลา 21:00",
    "昨天", "昨天 18:45", "вчера", "вчера в 18:45", "어제", "어제 오후 6:45",
    "1d", "2d", "1 day", "3 days ago", "a day ago", "3 วัน", "2天", "1w", "2 weeks", "1 สัปดาห์", "2 дн.", "2일", "1개월",
    "14 December", "Dec 14", "14 Dec at 09:30", "14 Dec 2025", "14 ธ.ค.", "14 ธันวาคม 2569",
    "12月14日", "2026年12月14日", "14 дек", "14 декабря", "12월 14일", "2026-12-14",
  ];
  for (const label of previousCases) {
    assert.equal(WaydidiLeads.classifyPostAge(label, nowMs), "previous", `expected "previous" for: ${label}`);
  }

  const unknownCases = ["", "   ", null, undefined, "Like", "Comment", "Admin", "500 THB", "3 bedrooms", "Bangkok", "2026", "5m away"];
  for (const label of unknownCases) {
    assert.equal(WaydidiLeads.classifyPostAge(label, nowMs), "unknown", `expected "unknown" for: ${String(label)}`);
  }
});

test("extractor.js: findPosts attaches ageBucket & pinned, ignores aria-hidden decoys, and never reads author PII", () => {
  const { WaydidiLeads } = loadExt(["extractor.js"]);
  const nowMs = new Date(2026, 11, 15, 14, 0, 0).getTime();

  function makePostUnit({ id, authorName, timeNode, bodyText, pinnedBadge }) {
    const headerKids = [
      new StubEl("span", { dir: "auto" }, [
        new StubEl("a", { href: "/profile/12345", "data-ad-rendering-role": "profile_name" }, [authorName]),
      ]),
      timeNode,
    ];
    const unitKids = [];
    if (pinnedBadge) unitKids.push(new StubEl("div", {}, [new StubEl("span", {}, [pinnedBadge])]));
    unitKids.push(new StubEl("div", {}, headerKids));
    unitKids.push(new StubEl("div", { "data-ad-rendering-role": "story_message" }, [bodyText]));
    return new StubEl("div", { "aria-posinset": String(id) }, unitKids);
  }

  const feed = new StubEl("div", { role: "feed" }, [
    // 1) Pinned old announcement (header says "Pinned post", time is "14 December")
    makePostUnit({
      id: 1,
      authorName: "Yesterday Admin", // Even if author name contained "Yesterday", profile_name is NEVER read!
      pinnedBadge: "Pinned post",
      timeNode: new StubEl("a", { href: "/groups/phuket/posts/100001/" }, ["14 December"]),
      bodyText: "Group rules and welcome announcement for Phuket travelers.",
    }),
    // 2) Today's post with aria-hidden decoy span inside timestamp link
    makePostUnit({
      id: 2,
      authorName: "Secret Author Name",
      timeNode: new StubEl("a", { href: "/groups/phuket/posts/100002/" }, [
        new StubEl("span", { "aria-hidden": "true" }, ["Yesterday decoy"]),
        new StubEl("span", {}, ["2 ชม."]),
      ]),
      bodyText: "Looking for a private van from Phuket airport to Khao Lak tomorrow morning.",
    }),
    // 3) Normal post whose BODY mentions "Pinned post" (must NOT be marked pinned!)
    makePostUnit({
      id: 3,
      authorName: "Traveler",
      timeNode: new StubEl("a", { href: "/groups/phuket/posts/100003/", "aria-label": "Yesterday at 19:00" }, ["1d"]),
      bodyText: "Pinned post says check recommendations: need taxi from BKK to Pattaya.",
    }),
    // 4) Thai pinned badge ("โพสต์ที่ปักหมุด") + unknown timestamp
    makePostUnit({
      id: 4,
      authorName: "Member",
      pinnedBadge: "โพสต์ที่ปักหมุด",
      timeNode: new StubEl("a", { href: "/groups/phuket/posts/100004/" }, ["???"]),
      bodyText: "Helpful ferry schedule update for Phi Phi islands this week.",
    }),
  ]);

  const doc = {
    title: "Phuket Travel | Facebook",
    baseURI: "https://www.facebook.com/groups/phuket/?sorting_setting=CHRONOLOGICAL",
    location: { pathname: "/groups/phuket/" },
    querySelectorAll: (sel) => feed.querySelectorAll(sel),
  };

  const posts = WaydidiLeads.findPosts(doc, { nowMs });
  assert.equal(posts.length, 4);
  assert.deepEqual(
    JSON.parse(JSON.stringify(posts.map((p) => ({ url: p.url, ageBucket: p.ageBucket, pinned: p.pinned })))),
    [
      { url: "https://www.facebook.com/groups/phuket/posts/100001/", ageBucket: "previous", pinned: true },
      { url: "https://www.facebook.com/groups/phuket/posts/100002/", ageBucket: "today", pinned: false },
      { url: "https://www.facebook.com/groups/phuket/posts/100003/", ageBucket: "previous", pinned: false },
      { url: "https://www.facebook.com/groups/phuket/posts/100004/", ageBucket: "unknown", pinned: true },
    ],
  );
  // Zero-PII check: author names never appear in extracted objects
  const serialized = JSON.stringify(posts);
  assert.equal(serialized.includes("Secret Author Name"), false);
  assert.equal(serialized.includes("Yesterday Admin"), false);
});

test("runner.js: Pass 1 ('today') tolerates pinned old posts, dedups repeated frames, resets on today post, and stops cleanly with today_done after 3 consecutive non-pinned previous posts", async () => {
  const { WaydidiLeads } = loadExt(["runner.js"]);

  function makeWin() {
    let scrollY = 0;
    const doc = {
      hidden: false,
      documentElement: { scrollHeight: 4000 },
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    return {
      document: doc,
      innerHeight: 800,
      location: { pathname: "/groups/phuket/" },
      get scrollY() { return scrollY; },
      scrollBy: ({ top }) => { scrollY = Math.max(0, scrollY + top); doc.documentElement.scrollHeight += 500; },
      scrollTo: ({ top }) => { scrollY = top; },
    };
  }

  // Scenario 1: Pinned old posts at top + repeated previous post across frames + today reset + 3 consecutive previous -> today_done
  const frames = [
    {
      posts: 1, leads: 1, visible: 4,
      items: [
        { key: "pin1", ageBucket: "previous", pinned: true },
        { key: "pin2", ageBucket: "previous", pinned: true },
        { key: "pin3", ageBucket: "previous", pinned: true },
        { key: "t1", ageBucket: "today", pinned: false },
      ],
    },
    // Same prev1 seen across two scroll frames must only count ONCE, and t2 resets streak to 0
    {
      posts: 1, leads: 0, visible: 3,
      items: [
        { key: "prev1", ageBucket: "previous", pinned: false },
        { key: "prev1", ageBucket: "previous", pinned: false },
        { key: "t2", ageBucket: "today", pinned: false },
      ],
    },
    // prev2 (1) + prev3 (2) -> still < 3, keeps scrolling!
    {
      posts: 0, leads: 0, visible: 2,
      items: [
        { key: "prev2", ageBucket: "previous", pinned: false },
        { key: "prev3", ageBucket: "previous", pinned: false },
      ],
    },
    // Repeating prev2 & prev3 must STILL stay at 2; only new prev4 hits 3 -> today_done!
    {
      posts: 0, leads: 0, visible: 3,
      items: [
        { key: "prev2", ageBucket: "previous", pinned: false },
        { key: "prev3", ageBucket: "previous", pinned: false },
        { key: "prev4", ageBucket: "previous", pinned: false },
      ],
    },
  ];
  let idx = 0;
  const res1 = await WaydidiLeads.collect({
    win: makeWin(),
    pass: "today",
    rng: () => 0.5,
    sleep: async () => {},
    scan: async () => frames[Math.min(idx++, frames.length - 1)],
  });
  assert.equal(res1.reason, "today_done");
  assert.equal(res1.read, true);
  assert.equal(res1.posts, 2);
  assert.equal(res1.leads, 1);
  assert.equal(idx, 4, "must not stop before 3 consecutive unique non-pinned previous posts");

  // Scenario 2: Group with 0 today posts (immediately 3 previous posts on Step 0) -> read: true, reason: "today_done"
  const resZeroToday = await WaydidiLeads.collect({
    win: makeWin(),
    pass: "today",
    rng: () => 0.5,
    sleep: async () => {},
    scan: async () => ({
      posts: 0, leads: 0, visible: 3,
      items: [
        { key: "p1", ageBucket: "previous", pinned: false },
        { key: "p2", ageBucket: "previous", pinned: false },
        { key: "p3", ageBucket: "previous", pinned: false },
      ],
    }),
  });
  assert.equal(resZeroToday.reason, "today_done");
  assert.equal(resZeroToday.read, true);
  assert.equal(resZeroToday.posts, 0);

  // Scenario 3: Pass 2 ("previous") does NOT stop on previous posts (runs until target leads)
  let p2Calls = 0;
  const resPrev = await WaydidiLeads.collect({
    win: makeWin(),
    pass: "previous",
    maxLeads: 2,
    rng: () => 0.5,
    sleep: async () => {},
    scan: async () => {
      p2Calls++;
      return {
        posts: 3, leads: p2Calls === 1 ? 1 : 1, visible: 3,
        items: [
          { key: `old-${p2Calls}-1`, ageBucket: "previous", pinned: false },
          { key: `old-${p2Calls}-2`, ageBucket: "previous", pinned: false },
          { key: `old-${p2Calls}-3`, ageBucket: "previous", pinned: false },
        ],
      };
    },
  });
  assert.equal(resPrev.reason, "enough");
  assert.equal(resPrev.leads, 2);
});

test("content.js: Pass 1 sends only today/unknown posts (zero extra schema fields), Pass 2 sends previous posts, and sweepContinuation preserves daily cap", async () => {
  const localStore = { sent: [], runs: {}, target: 50, names: ["Waydidi Travel"] };
  const sentBatches = [];
  const runtimeMessages = [];
  let onMessageListener = null;

  const samplePosts = [
    { url: "https://www.facebook.com/groups/phuket/posts/1001/", text: "Need taxi to Patong today", groupName: "Phuket", ageBucket: "today", pinned: false },
    { url: "https://www.facebook.com/groups/phuket/posts/1002/", text: "Obfuscated timestamp post", groupName: "Phuket", ageBucket: "unknown", pinned: false },
    { url: "https://www.facebook.com/groups/phuket/posts/1003/", text: "Yesterday van request", groupName: "Phuket", ageBucket: "previous", pinned: false },
  ];

  const box = loadExt(["content.js"], {
    MutationObserver: class { observe() {} },
    location: { href: "https://www.facebook.com/groups/phuket/?sorting_setting=CHRONOLOGICAL", pathname: "/groups/phuket/", hash: "" },
    document: { title: "Phuket | Facebook", body: {} },
    WaydidiLeads: {
      revealLinks: () => 0,
      expandPosts: () => 0,
      findPosts: () => samplePosts,
      collect: async ({ scan, pass }) => {
        const r = await scan();
        return { reason: pass === "today" ? "today_done" : "end", posts: r.posts, leads: r.leads, read: r.visible > 0 };
      },
      diagnose: () => ({}),
      sample: () => "",
    },
    chrome: {
      runtime: {
        id: "ext-test",
        onMessage: { addListener: (fn) => { onMessageListener = fn; } },
        sendMessage: async (msg) => {
          runtimeMessages.push(msg);
          if (msg.type === "is-reply-tab") return { reply: false };
          if (msg.type === "is-followup-tab") return { followup: false };
          if (msg.type === "posts") {
            sentBatches.push(msg.posts);
            return { ok: true, accepted: msg.posts.length, skipped: 0, duplicates: 0 };
          }
          return { ok: true };
        },
      },
      storage: {
        local: {
          get: (defs, cb) => {
            const out = {};
            for (const [k, v] of Object.entries(defs)) out[k] = k in localStore ? structuredClone(localStore[k]) : v;
            if (typeof cb === "function") cb(out);
            return Promise.resolve(out);
          },
          set: (patch) => { Object.assign(localStore, structuredClone(patch)); return Promise.resolve(); },
        },
        onChanged: { addListener: () => {} },
      },
    },
  });
  void box;

  await new Promise((r) => setTimeout(r, 15));

  // Pass 1 ("today"): sends only today + unknown (NOT previous), charges 1 run, zero extra fields in payload
  onMessageListener({ type: "collect", commandId: "aaaa1111bbbb2222", pass: "today", groupName: "Phuket", sweepContinuation: false }, { id: "ext-test" }, () => {});
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(sentBatches.length, 1);
  assert.deepEqual(sentBatches[0].map((p) => p.url), [
    "https://www.facebook.com/groups/phuket/posts/1001/",
    "https://www.facebook.com/groups/phuket/posts/1002/",
  ]);
  for (const p of sentBatches[0]) {
    assert.equal("ageBucket" in p, false, "must NOT leak ageBucket to server payload");
    assert.equal("pinned" in p, false, "must NOT leak pinned to server payload");
  }
  assert.equal(localStore.runs.count, 1);

  // Pass 2 ("previous") with sweepContinuation: true when runs.count is already at 4:
  // still runs without charging or hitting limit, skips already-seen today posts, and sends the previous-day post!
  localStore.runs.count = 4;
  onMessageListener({ type: "collect", commandId: "aaaa1111bbbb2222", pass: "previous", groupName: "Phuket", sweepContinuation: true }, { id: "ext-test" }, () => {});
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(sentBatches.length, 2);
  assert.deepEqual(sentBatches[1].map((p) => p.url), ["https://www.facebook.com/groups/phuket/posts/1003/"]);
  assert.equal(localStore.runs.count, 4, "sweepContinuation must not increment daily runs");

  // Starting a NEW non-continuation run when runs.count === 4 IS blocked with limit
  onMessageListener({ type: "collect", commandId: "cccc3333dddd4444", pass: "all", sweepContinuation: false }, { id: "ext-test" }, () => {});
  await new Promise((r) => setTimeout(r, 25));
  assert.ok(runtimeMessages.some((m) => m.type === "remote-collect-result" && m.commandId === "cccc3333dddd4444" && m.reason === "limit"));
});

test("background.js: 5-group two-pass sweep collects today from all 5 groups first -> then rolls into previous days, plus chronological single-group enforcement", async () => {
  const localStore = {
    token: "t".repeat(40),
    enabled: true,
    remoteControlEnabled: false,
    collectAutoSwitch: true,
    target: 50,
    runs: {},
    run: null,
    replyRun: {},
    collectGroups: [
      { key: "g1", name: "Group 1", lastCollectedAt: null, enabled: true },
      { key: "g2", name: "Group 2", lastCollectedAt: 1000, enabled: true },
      { key: "g3", name: "Group 3", lastCollectedAt: 2000, enabled: true },
      { key: "g4", name: "Group 4", lastCollectedAt: 3000, enabled: true },
      { key: "g5", name: "Group 5", lastCollectedAt: 4000, enabled: true },
    ],
  };
  const sessionStore = { replyTabs: {}, followupTabs: {}, remoteCollectJob: null };
  const tabsCreated = [];
  const tabsUpdated = [];
  const tabMessages = [];
  const openTabs = new Map();
  let nextTabId = 300;
  let activeTab = null;
  let onMessageHandler = null;
  let onAlarmHandler = null;
  let onUpdatedHandler = null;

  const makeStorage = (store) => ({
    get: async (defs) => {
      const out = {};
      for (const [k, v] of Object.entries(defs)) out[k] = k in store ? structuredClone(store[k]) : v;
      return out;
    },
    set: async (patch) => { Object.assign(store, structuredClone(patch)); },
  });

  loadExt(["queue-plan.js", "collect-plan.js", "background.js"], {
    importScripts: () => {},
    fetch: async () => Response.json({ ok: true }),
    chrome: {
      runtime: {
        id: "ext-test",
        onInstalled: { addListener: () => {} },
        onStartup: { addListener: () => {} },
        onMessage: { addListener: (fn) => { onMessageHandler = fn; } },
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
        onAlarm: { addListener: (fn) => { onAlarmHandler = fn; } },
      },
      tabs: {
        query: async () => (activeTab ? [activeTab] : []),
        create: async (opts) => {
          const id = ++nextTabId;
          const tab = { id, url: opts.url, status: "complete" };
          openTabs.set(id, tab);
          tabsCreated.push({ id, ...opts });
          return tab;
        },
        update: async (id, opts) => {
          const prev = openTabs.get(id) || { id };
          const next = { ...prev, url: opts.url, status: "loading" };
          openTabs.set(id, next);
          tabsUpdated.push({ id, url: opts.url });
          return next;
        },
        get: async (id) => openTabs.get(id),
        remove: async (id) => { openTabs.delete(id); },
        sendMessage: async (tabId, msg) => {
          tabMessages.push({ tabId, msg });
          return { ok: true, started: true };
        },
        onUpdated: { addListener: (fn) => { onUpdatedHandler = fn; } },
        onRemoved: { addListener: () => {} },
      },
      scripting: { executeScript: async () => {} },
    },
  });

  const dispatch = (msg) => new Promise((resolve) => {
    onMessageHandler(msg, { id: "ext-test" }, (r) => resolve(structuredClone(r)));
  });

  // Part A: Manual single-group Collect on non-chronological URL switches tab to CHRONOLOGICAL first!
  localStore.collectAutoSwitch = false;
  activeTab = { id: 99, url: "https://www.facebook.com/groups/g1/", status: "complete" };
  openTabs.set(99, activeTab);
  const manualStart = await dispatch({ type: "collect-start" });
  assert.deepEqual(manualStart, { ok: true, started: true });
  assert.equal(tabsUpdated.length, 1);
  assert.equal(tabsUpdated[0].url, "https://www.facebook.com/groups/g1/?sorting_setting=CHRONOLOGICAL");
  assert.equal(tabMessages.length, 0, "must wait for chronological tab load before sending collect");
  assert.equal(sessionStore.remoteCollectJob.tabAutoOpened, false, "user tab remains user-owned");

  // Complete navigation -> triggers collect in "all" mode
  const loadedTab = { id: 99, url: tabsUpdated[0].url, status: "complete" };
  openTabs.set(99, loadedTab);
  onUpdatedHandler(99, { status: "complete" }, loadedTab);
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(tabMessages.length, 1);
  assert.equal(tabMessages[0].msg.pass, "all");
  const manualId = sessionStore.remoteCollectJob.sweepId;
  // Mirror content.js writing local run state = "done" right before sending remote-collect-result
  localStore.run = { state: "done", reason: "end", posts: 10, leads: 3, at: Date.now() };
  await dispatch({ type: "remote-collect-result", commandId: manualId, groupKey: "g1", groupName: "Group 1", reason: "end", posts: 10, leads: 3, read: true });
  assert.equal(sessionStore.remoteCollectJob, null);

  // Part B: 5-group Auto-Switch 2-pass sweep (not blocked by MAX_RUNS_PER_DAY = 4!)
  localStore.collectAutoSwitch = true;
  localStore.runs = { day: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-${String(new Date().getDate()).padStart(2, "0")}`, count: 1 };
  // Reset timestamps so order is deterministic g1..g5
  localStore.collectGroups = [
    { key: "g1", name: "Group 1", lastCollectedAt: null, enabled: true },
    { key: "g2", name: "Group 2", lastCollectedAt: 1000, enabled: true },
    { key: "g3", name: "Group 3", lastCollectedAt: 2000, enabled: true },
    { key: "g4", name: "Group 4", lastCollectedAt: 3000, enabled: true },
    { key: "g5", name: "Group 5", lastCollectedAt: 4000, enabled: true },
  ];
  activeTab = { id: 50, url: "https://www.google.com/", status: "complete" };
  tabMessages.length = 0;

  const sweepStart = await dispatch({ type: "collect-start" });
  assert.deepEqual(sweepStart, { ok: true, started: true });
  const sweepId = sessionStore.remoteCollectJob.sweepId;
  const sequence = [];

  // Drive all hops until sweep finishes: g1..g4 stop Pass 1 with today_done (10 leads each); g5 finishes with end (no Pass 2 needed)
  while (sessionStore.remoteCollectJob) {
    const job = sessionStore.remoteCollectJob;
    sequence.push({ group: job.groupKey, pass: job.pass });
    const lastMsg = tabMessages[tabMessages.length - 1].msg;
    assert.equal(lastMsg.sweepContinuation, sequence.length > 1);
    if (job.pass === "previous") {
      assert.equal(lastMsg.maxLeads, 40, "Pass 2 maxLeads must subtract Pass 1 leads (50 - 10 = 40)");
    }
    const hopReason = job.pass === "today" ? (job.groupKey === "g5" ? "end" : "today_done") : "end";
    await dispatch({
      type: "remote-collect-result",
      commandId: sweepId,
      groupKey: job.groupKey,
      groupName: job.groupName,
      reason: hopReason,
      posts: 20,
      leads: 10,
      read: true,
    });
    if (sessionStore.remoteCollectJob && sessionStore.remoteCollectJob.phase === "cooldown") {
      // Verify transition status in localStore.run when rolling Pass 1 -> Pass 2
      if (job.groupKey === "g5" && job.pass === "today") {
        assert.equal(localStore.run.pass, "today");
        assert.equal(localStore.run.nextPass, "previous");
        assert.equal(localStore.run.nextGroupName, "Group 1");
      }
      await onAlarmHandler({ name: "collect-switch-next" });
    }
  }

  assert.deepEqual(sequence, [
    { group: "g1", pass: "today" },
    { group: "g2", pass: "today" },
    { group: "g3", pass: "today" },
    { group: "g4", pass: "today" },
    { group: "g5", pass: "today" },
    { group: "g1", pass: "previous" },
    { group: "g2", pass: "previous" },
    { group: "g3", pass: "previous" },
    { group: "g4", pass: "previous" },
  ]);
  assert.equal(localStore.run.state, "done");
  assert.equal(localStore.run.reason, "rotation_done");
  assert.equal(localStore.run.groupsCount, 5);
  assert.equal(localStore.run.leads, 90);
});

test("popup.js: renders Pass 1/2 (Today's new posts) -> Pass 2/2 (Previous days) status text cleanly", () => {
  const elements = {};
  const makeEl = (id) => {
    const el = {
      id,
      textContent: "",
      value: "50",
      checked: false,
      hidden: false,
      disabled: false,
      className: "",
      title: "",
      style: {},
      attrs: {},
      setAttribute(k, v) { this.attrs[k] = v; },
      getAttribute(k) { return this.attrs[k] || null; },
      addEventListener() {},
      appendChild(c) { return c; },
      focus() {},
    };
    if (id) elements[id] = el;
    return el;
  };
  for (const id of [
    "enabled", "collect", "stop", "target", "collectAutoSwitch", "collectDue", "collectAdd", "collectNext",
    "collectGroups", "collectNote", "replyStart", "replyStop", "groups", "per", "quota", "quotaCount",
    "quotaBadge", "quotaTrack", "quotaFill", "modeTelegram", "modeDirect", "modeDesc", "alwaysSend",
    "countdown", "followupStart", "followupStop", "followupStatus", "problem", "stats", "run", "reply",
    "settings", "sample", "sampleNote",
  ]) {
    makeEl(id);
  }

  let onStorageChanged = null;
  const localStore = {
    enabled: true,
    problem: "",
    stats: {},
    run: { state: "running", pass: "today", groupName: "Phuket Tips", leads: 4, posts: 12, target: 50, at: Date.now() },
    target: 50,
    collectAutoSwitch: true,
    collectGroups: [],
    followupRun: {},
    replyRun: {},
    replyGroups: {},
    replyMode: "telegram",
  };

  loadExt(["queue-plan.js", "collect-plan.js", "popup.js"], {
    setInterval: () => 1,
    clearInterval: () => {},
    addEventListener: () => {},
    document: {
      activeElement: null,
      getElementById: (id) => elements[id] || makeEl(id),
      createElement: () => makeEl(""),
    },
    chrome: {
      runtime: {
        lastError: null,
        sendMessage: (_msg, cb) => { if (cb) cb({ ok: true, groups: [] }); },
        openOptionsPage: () => {},
      },
      tabs: { query: (_q, cb) => cb && cb([]) },
      storage: {
        local: {
          get: (defs, cb) => {
            const out = {};
            for (const [k, v] of Object.entries(defs)) out[k] = k in localStore ? structuredClone(localStore[k]) : v;
            if (cb) cb(out);
          },
          set: (patch, cb) => { Object.assign(localStore, structuredClone(patch)); if (cb) cb(); },
        },
        onChanged: { addListener: (fn) => { onStorageChanged = fn; } },
      },
    },
  });

  assert.match(elements.run.textContent, /^Pass 1\/2 \(Today's new posts\) · Phuket Tips · 4 of 50 leads/);

  // Rolling from Pass 1 -> Pass 2 cooldown
  localStore.run = {
    state: "switching",
    pass: "today",
    nextPass: "previous",
    groupIndex: 3,
    nextGroupName: "Khao Lak",
    nextAt: Date.now() + 30_000,
    at: Date.now(),
  };
  onStorageChanged();
  assert.match(elements.run.textContent, /^Pass 1\/2 complete · Rolling to Pass 2\/2 \(Previous days\) · Khao Lak in \d+s…$/);

  // Running Pass 2
  localStore.run = { state: "running", pass: "previous", groupName: "Khao Lak", leads: 15, posts: 40, target: 46, at: Date.now() };
  onStorageChanged();
  assert.match(elements.run.textContent, /^Pass 2\/2 \(Previous days\) · Khao Lak · 15 of 46 leads/);
});

test("manifest.json version is bumped to 2.2.0", () => {
  const manifest = JSON.parse(readExt("manifest.json"));
  assert.equal(manifest.version, "2.2.0");
});
