// Sends the posts the content script found to Waydidi. The token stays in this browser's extension storage and is
// only ever sent to the one address below.
var ENDPOINT = "https://waydidi.com/api/integrations/fb-leads";
importScripts("queue-plan.js", "collect-plan.js"); // WaydidiPlan + WaydidiCollectPlan

function today() {
  var d = new Date(), two = function (n) { return String(n).padStart(2, "0"); };
  return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate());
}

function badge(text, color) {
  chrome.action.setBadgeText({ text: text });
  if (color) chrome.action.setBadgeBackgroundColor({ color: color });
}

async function problem(message) {
  await chrome.storage.local.set({ problem: message });
  badge("!", "#c0392b");
  return { ok: false, error: message };
}

async function send(posts) {
  var s = await chrome.storage.local.get({ token: "", enabled: true, stats: {} });
  if (!s.enabled) return { ok: false, error: "paused" };
  if (!s.token) return problem("No token yet. Open Settings and paste the token.");
  var res;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { Authorization: "Bearer " + s.token, "Content-Type": "application/json" },
      body: JSON.stringify({ posts: posts.slice(0, 25) }),
    });
  } catch {
    return problem("Could not reach waydidi.com. Check your internet connection.");
  }
  if (res.status === 401) return problem("Waydidi did not accept the token. Paste it again in Settings.");
  if (res.status === 404) return problem("Facebook leads is switched off on the website (FB_LEADS_ENABLED).");
  if (!res.ok) return problem("Waydidi answered with an error (" + res.status + "). It will retry.");
  var data = await res.json().catch(function () { return {}; });
  var stats = s.stats && s.stats.day === today() ? s.stats : { day: today(), accepted: 0, skipped: 0, duplicates: 0 };
  stats.accepted += data.accepted || 0;
  stats.skipped += data.skipped || 0;
  stats.duplicates += data.duplicates || 0;
  await chrome.storage.local.set({ stats: stats, problem: "" });
  badge(String(stats.accepted - stats.skipped), "#1f7a4d");
  return { ok: true, accepted: data.accepted || 0, skipped: data.skipped || 0, duplicates: data.duplicates || 0 };
}

// ---- Reply queue (off on the website until FB_LEADS_REPLY_QUEUE_ENABLED=true) ----
// Start in the popup: one drafted lead at a time is opened in a new tab, reply.js likes the post, puts the comment in
// the comment box and the team approves it in Telegram (ส่ง Comment). When the comment appears (or someone taps Posted /
// Skip) the lead is marked, the tab is closed and the next one opens after the website's gap between comments. The
// website holds the daily cap and the gap, so they apply to every browser together.
// Groups: the popup's ticked groups are worked in their order, a set number of posted comments in each before the next,
// looping (queue-plan.js). With no groups listed, any group's lead is taken, strongest first, as before.
var REPLY_ENDPOINT = ENDPOINT + "/reply", ALARM = "reply-next", SETTLE_MS = 1500;
var opening = false;

function getReplyMode(raw) {
  return raw === "direct" ? "direct" : "telegram";
}
function quotaPatch(d) {
  var q = {};
  if (d && typeof d.postedToday === "number") q.postedToday = d.postedToday;
  if (d && typeof d.dailyCap === "number") q.dailyCap = d.dailyCap;
  return q;
}

async function replyCall(body) {
  var s = await chrome.storage.local.get({ token: "" });
  if (!s.token) return { status: 401, data: {} };
  try {
    var res = await fetch(REPLY_ENDPOINT, { method: "POST", headers: { Authorization: "Bearer " + s.token, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, data: await res.json().catch(function () { return {}; }) };
  } catch {
    return { status: 0, data: {} };
  }
}

// Which tab answers which lead. Session storage: kept while the browser is open, even when this worker sleeps.
async function replyTabs() { return (await chrome.storage.session.get({ replyTabs: {} })).replyTabs; }
async function setReplyTab(tabId, entry) {
  var tabs = await replyTabs();
  if (entry) tabs[tabId] = entry; else delete tabs[tabId];
  await chrome.storage.session.set({ replyTabs: tabs });
}
async function setReplyRun(change) {
  var run = (await chrome.storage.local.get({ replyRun: {} })).replyRun || {};
  await chrome.storage.local.set({ replyRun: Object.assign({}, run, change, { at: Date.now() }) });
}
function replyProblem(status) {
  return status === 404 ? "The reply queue is switched off on the website (FB_LEADS_REPLY_QUEUE_ENABLED)."
    : status === 401 ? "Waydidi did not accept the token. Paste it again in Settings."
    : status === 0 ? "Could not reach waydidi.com. Check your internet connection."
    : "Waydidi answered with an error (" + status + "). Try again in a minute.";
}

async function openNext() {
  if (opening) return;
  opening = true;
  chrome.alarms.clear(ALARM);
  try {
    var s = await chrome.storage.local.get({ replyRun: {}, replyMode: "telegram" });
    var run = s.replyRun || {};
    if (!run.active) return;
    var auto = getReplyMode(s.replyMode) === "telegram";
    var plan = run.plan && run.plan.groups && run.plan.groups.length ? run.plan : null;
    var where = function () { return plan ? WaydidiPlan.describe(plan) + ". " : ""; };
    var lastQuota = {};
    // Each ticked group is asked in turn; one with nothing ready is passed over. All of them empty: the run is done.
    for (var tries = 0; tries < (plan ? plan.groups.length : 1); tries++) {
      var group = plan ? WaydidiPlan.current(plan) : null;
      var r = await replyCall(group ? { action: "next", groups: group.keys && group.keys.length ? group.keys : [group.key] } : { action: "next" });
      if (r.status !== 200) return await setReplyRun({ active: false, plan: plan, nextAt: null, message: replyProblem(r.status) });
      var d = r.data || {};
      lastQuota = quotaPatch(d);
      if (d.lead) {
        var tab = await chrome.tabs.create({ url: d.lead.url, active: true });
        await setReplyTab(tab.id, { id: d.lead.id, comment: d.lead.comment, groupName: d.lead.groupName || "", auto: auto });
        return await setReplyRun(Object.assign({
          plan: plan,
          nextAt: null,
          message: where() + (auto ? "The comment is in the open tab. Waiting for ส่ง Comment in Telegram." : "The comment is in the open tab. Review and press Post on Facebook."),
        }, lastQuota));
      }
      if (d.wait === "gap") {
        // A little extra after the website's gap, different each time.
        var when = Math.max(Date.now() + 30000, new Date(d.retryAt).getTime() + 20000 + Math.random() * 70000);
        chrome.alarms.create(ALARM, { when: when });
        return await setReplyRun(Object.assign({
          plan: plan,
          nextAt: when,
          message: where() + "Next comment at " + new Date(when).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + " (pause between comments).",
        }, lastQuota));
      }
      if (d.wait === "limit") return await setReplyRun(Object.assign({ active: false, plan: plan, nextAt: null, message: "Done: today's comment limit is reached." }, lastQuota));
      if (plan) plan = WaydidiPlan.nextGroup(plan); // this group has nothing ready: the next one
    }
    await setReplyRun(Object.assign({ active: false, plan: plan, nextAt: null, message: plan ? "Done: no drafted comments are waiting in the chosen groups." : "Done: no drafted comments are waiting." }, lastQuota));
  } finally {
    opening = false;
  }
}

/** Start: the plan from the popup's group order; the same groups and number carry on where the last run stopped. */
async function replyStart() {
  chrome.alarms.clear(ALARM);
  var s = await chrome.storage.local.get({ replyRun: {}, replyGroups: {} });
  var plan = WaydidiPlan.makePlan(s.replyGroups, (s.replyRun || {}).plan);
  await setReplyRun({ active: true, plan: plan, nextAt: null, message: "Starting…" });
  await openNext();
}

/** The groups with comments waiting, for the popup's list. */
async function replyGroups() {
  var r = await replyCall({ action: "groups" });
  if (r.status === 200 && Array.isArray(r.data.groups)) {
    var q = quotaPatch(r.data);
    if (Object.keys(q).length) await setReplyRun(q);
    return Object.assign({ ok: true, groups: r.data.groups }, q);
  }
  return { ok: false, message: replyProblem(r.status) };
}

async function replyDone(tabId, action) {
  var entry = (await replyTabs())[tabId];
  if (!entry) return;
  await setReplyTab(tabId, null); // before closing, so onRemoved does not hand the lead back
  var r = await replyCall({ action: action, id: entry.id });
  var ok = r.status === 200 || r.status === 409;
  var run = (await chrome.storage.local.get({ replyRun: {} })).replyRun || {};
  var patch = { nextAt: null };
  // 409: someone already marked it in Telegram, which is fine.
  if (!ok) {
    patch.active = false;
    patch.message = replyProblem(r.status);
  } else if (action === "posted") {
    if (r.status === 200) {
      patch.posted = (run.day === today() ? run.posted || 0 : 0) + 1;
      patch.day = today();
      if (typeof run.postedToday === "number") patch.postedToday = run.postedToday + 1;
    }
    // The comment is on Facebook (409: someone also marked it in Telegram): it counts towards this group's number.
    if (run.plan && run.plan.groups && run.plan.groups.length) patch.plan = WaydidiPlan.afterPosted(run.plan);
  }
  var nextRun = Object.assign({}, run, patch, { at: Date.now() });
  await chrome.storage.local.set({ replyRun: nextRun });
  chrome.tabs.remove(tabId).catch(function () {});
  if (nextRun.active && ok) {
    await new Promise(function (resolve) { setTimeout(resolve, SETTLE_MS); });
    await openNext();
  }
}

async function replyStop(tabId) {
  chrome.alarms.clear(ALARM);
  var entry = tabId !== undefined ? (await replyTabs())[tabId] : null;
  // Stop after ส่ง Comment was tapped: not sent, so the team is told to post it by hand. Before: back in the queue.
  if (entry) { await setReplyTab(tabId, null); await replyCall({ action: entry.sending ? "auto_failed" : "release", id: entry.id }); }
  await setReplyRun({ active: false, nextAt: null, message: "Stopped." });
}

/** reply.js asks for the draft for its tab. A tab opened from the Telegram button asks for its lead by id. */
async function replyDraft(tabId, id) {
  var entry = (await replyTabs())[tabId];
  if (entry) return { lead: entry };
  if (!id) return null;
  var r = await replyCall({ action: "next", id: id });
  if (r.status !== 200) return { message: replyProblem(r.status) };
  var q = quotaPatch(r.data);
  if (Object.keys(q).length) await setReplyRun(q);
  if (r.data.lead) {
    var s = await chrome.storage.local.get({ replyMode: "telegram" });
    var tabEntry = {
      id: r.data.lead.id,
      comment: r.data.lead.comment,
      groupName: r.data.lead.groupName || "",
      auto: getReplyMode(s.replyMode) === "telegram",
    };
    await setReplyTab(tabId, tabEntry);
    return { lead: tabEntry };
  }
  return { message: r.data.wait === "gap" ? "Wait a few minutes between comments, then open it again." : r.data.wait === "limit" ? "Today's comment limit is reached." : "This lead was already handled, or is open in another tab." };
}

// ---- Send from Telegram (off on the website until FB_LEADS_AUTO_POST_ENABLED=true) ----
// Always on in the extension: a reply tab does not wait for you to press Post: once the
// comment is in the box, reply.js tells the website ("ready"), the team gets a message under the lead with ส่ง Comment,
// and reply.js asks every few seconds ("status"). After the tap it waits 15 seconds and presses send itself.
async function replyReady(tabId) {
  var entry = (await replyTabs())[tabId];
  if (!entry) return { ok: false };
  var r = await replyCall({ action: "ready", id: entry.id });
  return { ok: r.status === 200, off: r.status === 409 && r.data && r.data.error === "off", message: r.status === 200 ? "" : replyProblem(r.status) };
}
/** Chrome cannot send this comment itself (the QR picture could not be added): the team is told in Telegram. */
async function replyHand(tabId, reason) {
  var entry = (await replyTabs())[tabId];
  if (!entry || reason !== "qr") return { ok: false };
  var r = await replyCall({ action: "needs_hand", id: entry.id, reason: reason });
  var off = r.status === 409 && r.data && r.data.error === "off";
  return { ok: r.status === 200, off: off, message: r.status === 200 ? "" : off ? "Sending from Telegram is switched off on the website." : r.status === 409 ? "This lead is no longer open in this tab." : replyProblem(r.status) };
}
async function replyStatus(tabId) {
  var entry = (await replyTabs())[tabId];
  if (!entry) return { ok: false };
  var r = await replyCall({ action: "status", id: entry.id });
  if (r.status !== 200) return { ok: false };
  return { ok: true, status: r.data.status, approved: Boolean(r.data.approved) };
}
async function replySending(tabId) {
  var entry = (await replyTabs())[tabId];
  if (entry) await setReplyTab(tabId, Object.assign({}, entry, { sending: true }));
  return { ok: true };
}

// ---- Guided group rotation for Collect (v2.0, serialized chrome.storage.local writes) ----
var collectChain = Promise.resolve();
function serializeCollect(fn) {
  var next = collectChain.then(fn);
  collectChain = next.catch(function () {});
  return next;
}
async function readCollectGroups() {
  var s = await chrome.storage.local.get({ collectGroups: [] });
  return WaydidiCollectPlan.sanitizeCollectGroups(s.collectGroups);
}
function collectList() {
  return serializeCollect(async function () {
    var groups = await readCollectGroups();
    return { ok: true, groups: WaydidiCollectPlan.sortCollectGroups(groups) };
  });
}
function collectAdd(key, name) {
  return serializeCollect(async function () {
    var groups = await readCollectGroups();
    var res = WaydidiCollectPlan.addCollectGroup(groups, { key: key, name: name });
    if (res.error) return { ok: false, error: res.error, groups: WaydidiCollectPlan.sortCollectGroups(res.groups) };
    if (res.added) await chrome.storage.local.set({ collectGroups: res.groups });
    return { ok: true, added: res.added, groups: WaydidiCollectPlan.sortCollectGroups(res.groups) };
  });
}
function collectToggle(key, enabled) {
  return serializeCollect(async function () {
    var groups = await readCollectGroups();
    var res = WaydidiCollectPlan.toggleCollectGroup(groups, key, enabled);
    if (res.changed) await chrome.storage.local.set({ collectGroups: res.groups });
    return { ok: true, groups: WaydidiCollectPlan.sortCollectGroups(res.groups) };
  });
}
function collectRemove(key) {
  return serializeCollect(async function () {
    var groups = await readCollectGroups();
    var res = WaydidiCollectPlan.removeCollectGroup(groups, key);
    if (res.changed) await chrome.storage.local.set({ collectGroups: res.groups });
    return { ok: true, groups: WaydidiCollectPlan.sortCollectGroups(res.groups) };
  });
}
function collectTouch(mode, key, name, leads) {
  return serializeCollect(async function () {
    var groups = await readCollectGroups();
    var opts = { key: key, name: name, leads: leads, now: Date.now() };
    var res = mode === "run" ? WaydidiCollectPlan.upsertCollectGroup(groups, opts) : WaydidiCollectPlan.touchExistingCollectGroup(groups, opts);
    if (res.changed) await chrome.storage.local.set({ collectGroups: res.groups });
    return { ok: true };
  });
}
async function collectOpenGroup(rawKey) {
  var url = WaydidiCollectPlan.buildCollectGroupUrl(rawKey);
  if (!url) return { ok: false, error: "Invalid group." };
  var key = WaydidiCollectPlan.validGroupKey(rawKey);
  await chrome.tabs.create({ url: url, active: true });
  return { ok: true, key: key };
}
async function collectOpenNext() {
  var groups = await serializeCollect(readCollectGroups);
  var next = WaydidiCollectPlan.nextCollectGroup(groups);
  if (!next) return { ok: false, error: "Add an enabled group to rotation first." };
  var url = WaydidiCollectPlan.buildCollectGroupUrl(next.key);
  if (!url) return { ok: false, error: "Invalid group." };
  await chrome.tabs.create({ url: url, active: true });
  return { ok: true, key: next.key, name: next.name };
}

// ---- Follow-up monitor (v2.0, user-triggered sequential check + passive cache, ZERO background scraping alarms) ----
var FOLLOWUP_CACHE_TTL_MS = 15 * 60000, FOLLOWUP_SENT_MAX = 500, LEAD_ID_RE = /^[a-f0-9]{16}$/;
var followupActive = false, followupQueue = [], followupIdx = 0, followupFound = 0, followupTimer = null;

async function followupTabs() { return (await chrome.storage.session.get({ followupTabs: {} })).followupTabs; }
async function setFollowupTab(tabId, entry) {
  var tabs = await followupTabs();
  if (entry) tabs[tabId] = entry; else delete tabs[tabId];
  await chrome.storage.session.set({ followupTabs: tabs });
}
async function setFollowupRun(patch) {
  var cur = (await chrome.storage.local.get({ followupRun: {} })).followupRun || {};
  await chrome.storage.local.set({ followupRun: Object.assign({}, cur, patch, { at: Date.now() }) });
}
function followupProgressText(checked, total, found, done) {
  var word = found === 1 ? "reply" : "replies";
  return (done ? "Done: checked " : "Checked ") + checked + " of " + total + " · " + found + " new " + word;
}
async function openNextFollowup() {
  if (!followupActive) return;
  while (followupIdx < followupQueue.length) {
    var lead = followupQueue[followupIdx];
    var baseUrl = lead && WaydidiCollectPlan.validFollowupPostUrl(lead.url);
    if (!baseUrl || !lead || !LEAD_ID_RE.test(String(lead.id || ""))) { followupIdx++; continue; }
    var tab = await chrome.tabs.create({ url: baseUrl + "#waydidi-followup=" + lead.id, active: true });
    await setFollowupTab(tab.id, { id: lead.id, url: baseUrl, groupName: lead.groupName || "", commentPrefix: lead.commentPrefix || "" });
    return;
  }
  followupActive = false;
  await setFollowupRun({ active: false, checked: followupQueue.length, total: followupQueue.length, found: followupFound, message: followupProgressText(followupQueue.length, followupQueue.length, followupFound, true) });
}
async function followupStart() {
  clearTimeout(followupTimer);
  followupTimer = null;
  followupActive = false;
  await setFollowupRun({ active: true, checked: 0, total: 0, found: 0, message: "Loading recent posted comments…" });
  var r = await replyCall({ action: "followups", limit: 15 });
  if (r.status !== 200 || !Array.isArray(r.data.leads)) {
    var msg = r.status === 409 && r.data && r.data.error === "off" ? "Follow-up monitor is switched off on the website." : replyProblem(r.status);
    await setFollowupRun({ active: false, checked: 0, total: 0, found: 0, message: msg });
    return { ok: false, message: msg };
  }
  var valid = r.data.leads.filter(function (l) {
    return l && LEAD_ID_RE.test(String(l.id || "")) && Boolean(WaydidiCollectPlan.validFollowupPostUrl(l.url));
  });
  await chrome.storage.session.set({ followupCache: { at: Date.now(), leads: valid } });
  if (!valid.length) {
    await setFollowupRun({ active: false, checked: 0, total: 0, found: 0, message: "No recent posted comments to check." });
    return { ok: true, total: 0 };
  }
  followupQueue = valid;
  followupIdx = 0;
  followupFound = 0;
  followupActive = true;
  await setFollowupRun({ active: true, checked: 0, total: valid.length, found: 0, message: followupProgressText(0, valid.length, 0, false) });
  await openNextFollowup();
  return { ok: true, total: valid.length };
}
async function followupStop(tabId) {
  followupActive = false;
  clearTimeout(followupTimer);
  followupTimer = null;
  if (tabId !== undefined) await setFollowupTab(tabId, null);
  await chrome.storage.session.set({ followupTabs: {} });
  await setFollowupRun({ active: false, checked: followupIdx, total: followupQueue.length, found: followupFound, message: "Stopped." });
  return { ok: true };
}
async function followupDone(tabId, status) {
  var entry = (await followupTabs())[tabId];
  if (entry) await setFollowupTab(tabId, null);
  chrome.tabs.remove(tabId).catch(function () {});
  if (status === "blocked") {
    followupActive = false;
    clearTimeout(followupTimer);
    followupTimer = null;
    await setFollowupRun({ active: false, checked: followupIdx, total: followupQueue.length, found: followupFound, message: "Stopped: Facebook needs attention or post is unavailable." });
    return { ok: true };
  }
  if (!followupActive) return { ok: true };
  followupIdx++;
  if (followupIdx >= followupQueue.length) {
    await openNextFollowup();
    return { ok: true };
  }
  await setFollowupRun({ active: true, checked: followupIdx, total: followupQueue.length, found: followupFound, message: followupProgressText(followupIdx, followupQueue.length, followupFound, false) });
  var pauseMs = 4000 + Math.floor(Math.random() * 4000);
  followupTimer = setTimeout(function () { followupTimer = null; openNextFollowup(); }, pauseMs);
  return { ok: true };
}
async function sha256Hex24(input) {
  var bytes = new TextEncoder().encode(String(input || ""));
  var buf = await crypto.subtle.digest("SHA-256", bytes);
  var view = new Uint8Array(buf), hex = "";
  for (var i = 0; i < 12; i++) hex += view[i].toString(16).padStart(2, "0");
  return hex;
}

async function followupHit(id, snippet) {
  if (typeof id !== "string" || !LEAD_ID_RE.test(id) || typeof snippet !== "string") return { ok: false, status: 400 };
  var cleaned = snippet.trim();
  if (cleaned.length < 2) return { ok: false, status: 400 };
  var dedupHash = await sha256Hex24(id + ":" + cleaned.toLowerCase());
  var stored = await chrome.storage.local.get({ followupSent: [] });
  var sent = Array.isArray(stored.followupSent)
    ? stored.followupSent.filter(function (x) { return typeof x === "string" && /^[0-9a-f]{24}$/.test(x); })
    : [];
  if (sent.indexOf(dedupHash) !== -1) return { ok: true, done: "duplicate" };
  var r = await replyCall({ action: "followup_hit", id: id, snippet: cleaned.slice(0, 400) });
  if (r.status === 200) {
    sent.push(dedupHash);
    await chrome.storage.local.set({ followupSent: sent.slice(-FOLLOWUP_SENT_MAX) });
    if (r.data && r.data.done === "notified") {
      followupFound++;
      if (followupActive) await setFollowupRun({ found: followupFound, message: followupProgressText(followupIdx, followupQueue.length, followupFound, false) });
    }
    return { ok: true, done: r.data && r.data.done };
  }
  return { ok: false, status: r.status };
}
async function isFollowupTab(tabId, hashId) {
  var entry = (await followupTabs())[tabId];
  if (entry) return { followup: true, lead: entry };
  if (followupActive && hashId && followupIdx < followupQueue.length && followupQueue[followupIdx] && followupQueue[followupIdx].id === hashId) {
    var cur = followupQueue[followupIdx];
    var fallback = { id: cur.id, url: cur.url, groupName: cur.groupName || "", commentPrefix: cur.commentPrefix || "" };
    await setFollowupTab(tabId, fallback);
    return { followup: true, lead: fallback };
  }
  return { followup: false, lead: null };
}
async function followupPassiveMatch(rawUrl) {
  var target = WaydidiCollectPlan.canonicalPostUrl(rawUrl);
  if (!target) return { lead: null };
  var s = await chrome.storage.session.get({ followupCache: null });
  var cache = s.followupCache;
  if (!cache || !Array.isArray(cache.leads) || Date.now() - (cache.at || 0) > FOLLOWUP_CACHE_TTL_MS) return { lead: null };
  for (var i = 0; i < cache.leads.length; i++) {
    if (WaydidiCollectPlan.canonicalPostUrl(cache.leads[i].url) === target) {
      return { lead: { id: cache.leads[i].id, commentPrefix: cache.leads[i].commentPrefix || "" } };
    }
  }
  return { lead: null };
}

chrome.alarms.onAlarm.addListener(function (alarm) { if (alarm.name === ALARM) openNext(); });
// A reply tab closed by hand: the lead goes back to the queue and the queue pauses (the person has stepped away).
// Closed after ส่ง Comment was tapped (while Chrome was about to send): counted as failed, so the team posts it by hand.
chrome.tabs.onRemoved.addListener(async function (tabId) {
  var fEntry = (await followupTabs())[tabId];
  if (fEntry) {
    await setFollowupTab(tabId, null);
    followupActive = false;
    clearTimeout(followupTimer);
    followupTimer = null;
    await setFollowupRun({ active: false, checked: followupIdx, total: followupQueue.length, found: followupFound, message: "Stopped: follow-up tab was closed." });
    return;
  }
  var entry = (await replyTabs())[tabId];
  if (!entry) return;
  await setReplyTab(tabId, null);
  await replyCall({ action: entry.sending ? "auto_failed" : "release", id: entry.id });
  chrome.alarms.clear(ALARM);
  await setReplyRun({ active: false, nextAt: null, message: "Paused: a reply tab was closed. The lead went back to the queue." });
});

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (sender.id !== chrome.runtime.id || !message) return;
  var tabId = sender.tab && sender.tab.id;
  var job = null;
  if (message.type === "posts" && Array.isArray(message.posts)) job = send(message.posts);
  else if (message.type === "reply-start") job = replyStart().then(function () { return { ok: true }; });
  else if (message.type === "reply-groups") job = replyGroups();
  else if (message.type === "reply-stop") job = replyStop(tabId).then(function () { return { ok: true }; });
  else if (message.type === "reply-draft" && tabId !== undefined) job = replyDraft(tabId, typeof message.id === "string" ? message.id : "");
  else if (message.type === "reply-ready" && tabId !== undefined) job = replyReady(tabId);
  else if (message.type === "reply-status" && tabId !== undefined) job = replyStatus(tabId);
  else if (message.type === "reply-hand" && tabId !== undefined) job = replyHand(tabId, message.reason);
  else if (message.type === "reply-sending" && tabId !== undefined) job = replySending(tabId);
  else if (message.type === "is-reply-tab" && tabId !== undefined) job = replyTabs().then(function (tabs) { return { reply: Boolean(tabs[tabId]) }; });
  else if (message.type === "reply-done" && tabId !== undefined && (message.action === "posted" || message.action === "skipped" || message.action === "auto_failed")) job = replyDone(tabId, message.action).then(function () { return { ok: true }; });
  else if (message.type === "collect-list") job = collectList();
  else if (message.type === "collect-add") job = collectAdd(message.key, message.name);
  else if (message.type === "collect-toggle") job = collectToggle(message.key, message.enabled);
  else if (message.type === "collect-remove") job = collectRemove(message.key);
  else if (message.type === "collect-touch") job = collectTouch(message.mode, message.key, message.name, message.leads);
  else if (message.type === "collect-open-group") job = collectOpenGroup(message.key);
  else if (message.type === "collect-open-next") job = collectOpenNext();
  else if (message.type === "followup-start") job = followupStart();
  else if (message.type === "followup-stop") job = followupStop(tabId);
  else if (message.type === "followup-hit") job = followupHit(message.id, message.snippet);
  else if (message.type === "followup-done" && tabId !== undefined) job = followupDone(tabId, message.status);
  else if (message.type === "followup-passive-match") job = followupPassiveMatch(message.url);
  else if (message.type === "is-followup-tab" && tabId !== undefined) job = isFollowupTab(tabId, typeof message.id === "string" ? message.id : "");
  if (!job) return;
  job.then(sendResponse, function () { sendResponse({ ok: false, error: "failed" }); });
  return true;
});
