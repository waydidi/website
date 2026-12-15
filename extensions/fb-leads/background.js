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
var REPLY_ENDPOINT = ENDPOINT + "/reply", ALARM = "reply-next", SETTLE_MS = 800;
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
    var earliestRetryAt = null;
    // Each ticked group is asked in turn; one with nothing ready (or in its per-group cooldown while another group is ready) is passed over.
    for (var tries = 0; tries < (plan ? plan.groups.length : 1); tries++) {
      var group = plan ? WaydidiPlan.current(plan) : null;
      var r = await replyCall(group ? { action: "next", groups: group.keys && group.keys.length ? group.keys : [group.key] } : { action: "next" });
      if (r.status !== 200) return await setReplyRun({ active: false, plan: plan, nextAt: null, message: replyProblem(r.status) });
      var d = r.data || {};
      lastQuota = quotaPatch(d);
      if (d.lead) {
        var tab = await chrome.tabs.create({ url: d.lead.url, active: true });
        var preApproved = Boolean(d.lead.preApproved);
        await setReplyTab(tab.id, { id: d.lead.id, comment: d.lead.comment, groupName: d.lead.groupName || "", auto: auto, preApproved: preApproved });
        return await setReplyRun(Object.assign({
          plan: plan,
          nextAt: null,
          message: where() + (auto ? (preApproved ? "The comment is in the open tab. Pre-approved in Telegram — sending shortly." : "The comment is in the open tab. Waiting for ส่ง Comment in Telegram.") : "The comment is in the open tab. Review and press Post on Facebook."),
        }, lastQuota));
      }
      if (d.wait === "gap") {
        var retryMs = new Date(d.retryAt).getTime();
        if (plan && plan.groups.length > 1 && d.scope === "group") {
          if (Number.isFinite(retryMs) && (earliestRetryAt === null || retryMs < earliestRetryAt)) earliestRetryAt = retryMs;
          plan = WaydidiPlan.nextGroup(plan);
          continue;
        }
        // A little extra after the website's gap, different each time (8-25s natural jitter, 10s floor).
        var when = Math.max(Date.now() + 10000, retryMs + 8000 + Math.random() * 17000);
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
    if (earliestRetryAt !== null) {
      var nextWhen = Math.max(Date.now() + 10000, earliestRetryAt + 8000 + Math.random() * 17000);
      chrome.alarms.create(ALARM, { when: nextWhen });
      return await setReplyRun(Object.assign({
        plan: plan,
        nextAt: nextWhen,
        message: where() + "Next comment at " + new Date(nextWhen).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + " (pause between comments).",
      }, lastQuota));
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
  var tabs = await replyTabs();
  // Stop after ส่ง Comment was tapped: not sent, so the team is told to post it by hand. Before: back in the queue.
  if (tabId !== undefined) {
    var entry = tabs[tabId];
    if (entry) {
      await setReplyTab(tabId, null);
      await replyCall({ action: entry.sending ? "auto_failed" : "release", id: entry.id });
    }
  } else {
    var ids = Object.keys(tabs);
    if (ids.length) {
      await chrome.storage.session.set({ replyTabs: {} });
      for (var i = 0; i < ids.length; i++) {
        var e = tabs[ids[i]];
        if (e && e.id) {
          await replyCall({ action: e.sending ? "auto_failed" : "release", id: e.id });
        }
      }
    }
  }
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
      preApproved: Boolean(r.data.lead.preApproved),
    };
    await setReplyTab(tabId, tabEntry);
    return { lead: tabEntry };
  }
  return { message: r.data.wait === "gap" ? "Wait a few minutes between comments, then open it again." : r.data.wait === "limit" ? "Today's comment limit is reached." : "This lead was already handled, or is open in another tab." };
}

// ---- Send from Telegram (off on the website until FB_LEADS_AUTO_POST_ENABLED=true) ----
// Always on in the extension: a reply tab does not wait for you to press Post: once the
// comment is in the box, reply.js tells the website ("ready"), the team gets a message under the lead with ส่ง Comment
// (or it was already pre-approved in Telegram), and reply.js presses send itself 4 seconds after approval.
async function replyReady(tabId) {
  var entry = (await replyTabs())[tabId];
  if (!entry) return { ok: false };
  var r = await replyCall({ action: "ready", id: entry.id });
  return {
    ok: r.status === 200,
    status: r.data && r.data.status,
    approved: Boolean(r.data && r.data.done === "ready" && r.data.approved),
    off: r.status === 409 && r.data && r.data.error === "off",
    message: r.status === 200 ? "" : replyProblem(r.status),
  };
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

// ---- Telegram remote control (opt-in via Settings: remoteControlEnabled, default false) & Auto-Switch Collect ----
var REMOTE_ENDPOINT = ENDPOINT + "/commands";
var REMOTE_POLL_ALARM = "remote-poll";
var REMOTE_COLLECT_TIMEOUT_ALARM = "remote-collect-timeout";
var COLLECT_SWITCH_ALARM = "collect-switch-next";
var REMOTE_MAX_RUNS_PER_DAY = 4;
var MAX_SWEEP_GROUPS = WaydidiCollectPlan.MAX_SWEEP_GROUPS || 10;
var MAX_SWEEP_HOPS = WaydidiCollectPlan.MAX_SWEEP_HOPS || 20;
var COLLECT_TARGET_MIN = 5;
var COLLECT_TARGET_MAX = 100;
var COLLECT_TARGET_DEFAULT = 50;
var COLLECT_SWITCH_MIN_MS = 30000;
var COLLECT_SWITCH_MAX_MS = 45000;
var REMOTE_UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
var REMOTE_CMD_ID_RE = /^[a-f0-9]{16}$/;
var REMOTE_TRIGGER_RETRY_MS = 1500;
var REMOTE_TRIGGER_MAX_ATTEMPTS = 3;
var NORMAL_END_REASONS = { enough: true, looked: true, end: true, steps: true, time: true, today_done: true };
var remotePolling = false;

function remoteWireReason(reason) {
  return reason === "today_done" ? "done" : (reason || "end");
}

function aggregateGroupsDone(done) {
  var out = [], byKey = {};
  if (!Array.isArray(done)) return out;
  for (var i = 0; i < done.length; i++) {
    var g = done[i];
    if (!g || !g.groupKey) continue;
    var lk = String(g.groupKey).toLowerCase();
    if (!byKey[lk]) {
      byKey[lk] = {
        groupKey: g.groupKey,
        groupName: String(g.groupName || g.groupKey).slice(0, 60),
        posts: Number(g.posts) || 0,
        leads: Number(g.leads) || 0,
        reason: g.reason || "end",
      };
      out.push(byKey[lk]);
    } else {
      if (g.groupName) byKey[lk].groupName = String(g.groupName).slice(0, 60);
      byKey[lk].posts += Number(g.posts) || 0;
      byKey[lk].leads += Number(g.leads) || 0;
      if (g.reason) byKey[lk].reason = g.reason;
    }
  }
  return out;
}

function clampCollectTarget(v) {
  var n = parseInt(v, 10);
  if (!Number.isFinite(n)) return COLLECT_TARGET_DEFAULT;
  return Math.min(COLLECT_TARGET_MAX, Math.max(COLLECT_TARGET_MIN, n));
}
function randomSweepId() {
  var bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  var out = "";
  for (var i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}
function safeRemoveTab(tabId) {
  if (typeof tabId !== "number" || !chrome.tabs || typeof chrome.tabs.remove !== "function") return;
  try {
    var r = chrome.tabs.remove(tabId);
    if (r && typeof r.catch === "function") r.catch(function () {});
  } catch { /* ignore */ }
}
function setLocalRun(run) {
  return chrome.storage.local.set({ run: Object.assign({ at: Date.now() }, run) });
}
async function getRemoteCollectJob() {
  var s = await chrome.storage.session.get({ remoteCollectJob: null });
  return s.remoteCollectJob || null;
}
async function setRemoteCollectJob(job) {
  await chrome.storage.session.set({ remoteCollectJob: job || null });
}
async function ensureRemoteClientId(stored) {
  var id = stored && typeof stored.remoteClientId === "string" ? stored.remoteClientId : "";
  if (REMOTE_UUID_RE.test(id)) return id;
  var next = crypto.randomUUID();
  await chrome.storage.local.set({ remoteClientId: next });
  return next;
}
async function remoteCall(body) {
  var s = await chrome.storage.local.get({ token: "" });
  if (!s.token) return { status: 401, data: {} };
  try {
    var res = await fetch(REMOTE_ENDPOINT, {
      method: "POST",
      headers: { Authorization: "Bearer " + s.token, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: res.status, data: await res.json().catch(function () { return {}; }) };
  } catch {
    return { status: 0, data: {} };
  }
}
function remoteReportProgress(clientId, commandId, payload) {
  return remoteCall(Object.assign({ action: "progress", clientId: clientId, id: commandId }, payload));
}
function remoteReportComplete(clientId, commandId, result) {
  return remoteCall({ action: "complete", clientId: clientId, id: commandId, result: result || {} });
}
function remoteReportFail(clientId, commandId, reason, message) {
  var payload = { action: "fail", clientId: clientId, id: commandId, reason: reason };
  if (message) payload.message = String(message).slice(0, 200);
  return remoteCall(payload);
}
async function syncRemotePollAlarm(runNow) {
  var s = await chrome.storage.local.get({ remoteControlEnabled: false, token: "" });
  if (!s.remoteControlEnabled || !s.token) {
    chrome.alarms.clear(REMOTE_POLL_ALARM);
    return;
  }
  chrome.alarms.create(REMOTE_POLL_ALARM, { periodInMinutes: 0.5 });
  if (runNow) remotePoll();
}

function isLocalRunActive(run) {
  return Boolean(run && (run.state === "running" || run.state === "switching") && Date.now() - (run.at || 0) < 2 * 60000);
}

async function finalizeCollectJob(job, outcome) {
  var opts = outcome || {};
  await setRemoteCollectJob(null);
  chrome.alarms.clear(REMOTE_COLLECT_TIMEOUT_ALARM);
  chrome.alarms.clear(COLLECT_SWITCH_ALARM);

  var done = Array.isArray(job.groupsDone) ? job.groupsDone : [];
  var merged = aggregateGroupsDone(done);
  var totalPosts = Number(job.totalPosts) || 0;
  var totalLeads = Number(job.totalLeads) || 0;

  if (merged.length >= 2) {
    var st = await chrome.storage.local.get({ target: COLLECT_TARGET_DEFAULT });
    await setLocalRun({
      state: "done",
      reason: opts.reason || "rotation_done",
      posts: totalPosts,
      leads: totalLeads,
      target: clampCollectTarget(st.target),
      groupsCount: merged.length,
    });
  } else if (job.source === "local" && opts.writeRun) {
    var stLocal = await chrome.storage.local.get({ target: COLLECT_TARGET_DEFAULT });
    await setLocalRun({
      state: "done",
      reason: opts.reason || "stopped",
      posts: totalPosts,
      leads: totalLeads,
      target: clampCollectTarget(stLocal.target),
    });
  }

  if (job.source !== "remote" || !job.commandId) return;

  if (opts.failReason && merged.length === 0) {
    await remoteReportFail(job.clientId, job.commandId, opts.failReason);
    return;
  }
  if (merged.length >= 2) {
    var compactGroups = merged.slice(0, REMOTE_MAX_RUNS_PER_DAY).map(function (g) {
      return {
        groupKey: g.groupKey,
        groupName: String(g.groupName || g.groupKey).slice(0, 60),
        posts: g.posts || 0,
        leads: g.leads || 0,
        reason: remoteWireReason(g.reason || "end"),
      };
    });
    var lastGroup = compactGroups[compactGroups.length - 1];
    await remoteReportComplete(job.clientId, job.commandId, {
      groupKey: lastGroup.groupKey,
      groupName: lastGroup.groupName,
      posts: totalPosts,
      leads: totalLeads,
      reason: remoteWireReason(opts.reason || "rotation_done"),
      groupsVisited: Math.min(MAX_SWEEP_GROUPS, merged.length),
      groups: compactGroups,
    });
    return;
  }
  if (merged.length === 1) {
    var single = merged[0];
    await remoteReportComplete(job.clientId, job.commandId, {
      groupKey: single.groupKey,
      groupName: String(single.groupName || single.groupKey).slice(0, 120),
      posts: single.posts || 0,
      leads: single.leads || 0,
      reason: remoteWireReason(opts.reason || single.reason || "end"),
    });
    return;
  }
  await remoteReportComplete(job.clientId, job.commandId, {
    groupKey: job.groupKey,
    groupName: String(job.groupName || job.groupKey).slice(0, 120),
    posts: opts.posts || 0,
    leads: opts.leads || 0,
    reason: remoteWireReason(opts.reason || "stopped"),
  });
}

async function verifyActiveRemoteJobTab(clientId) {
  var job = await getRemoteCollectJob();
  if (!job) return null;
  // Never falsely emit tab_closed during inter-group cooldown (tabId is null and prevTabId may be closed by user).
  if (job.phase === "cooldown") return job;
  if (typeof job.tabId === "number") {
    try {
      await chrome.tabs.get(job.tabId);
    } catch {
      if (!job.clientId && clientId) job.clientId = clientId;
      await finalizeCollectJob(job, { reason: "tab_closed", failReason: "tab_closed", writeRun: job.source === "local" });
      return null;
    }
  }
  return job;
}

async function computeRemoteStatus(clientId) {
  var job = await verifyActiveRemoteJobTab(clientId);
  var s = await chrome.storage.local.get({
    enabled: true,
    run: null,
    runs: {},
    replyRun: {},
    replyMode: "telegram",
    collectGroups: [],
    collectAutoSwitch: false,
    target: COLLECT_TARGET_DEFAULT,
    remoteSettingsRevision: 0,
  });
  var groups = WaydidiCollectPlan.sanitizeCollectGroups(s.collectGroups);
  var groupsEnabled = groups.filter(function (g) { return g.enabled !== false; }).length;
  var runsToday = s.runs && s.runs.day === today() ? Number(s.runs.count) || 0 : 0;
  var replyActive = Boolean(s.replyRun && s.replyRun.active);
  var state = "idle";
  if (!s.enabled) state = "paused";
  else if (job || isLocalRunActive(s.run)) state = "collecting";
  else if (followupActive) state = "followup";
  else if (replyActive) state = "replying";
  var rev = parseInt(s.remoteSettingsRevision, 10);
  return {
    state: state,
    activeCommandId: job && job.commandId ? job.commandId : null,
    runsToday: runsToday,
    groupsEnabled: groupsEnabled,
    replyActive: replyActive,
    replyMode: getReplyMode(s.replyMode),
    collectAutoSwitch: Boolean(s.collectAutoSwitch),
    collectTarget: clampCollectTarget(s.target),
    settingsRevision: Number.isFinite(rev) && rev >= 0 ? rev : 0,
  };
}

function isLoginOrNonGroupUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl) return false;
  if (/\/(login|checkpoint)\b/i.test(rawUrl)) return true;
  return !WaydidiCollectPlan.extractGroupKeyFromUrl(rawUrl);
}

function isHostPermissionError(err) {
  var msg = err && err.message ? String(err.message) : String(err || "");
  return /cannot access|permission|missing host|extensions gallery|chrome:\/\//i.test(msg);
}

function jobMatchId(job) {
  return job ? (job.sweepId || job.commandId || "") : "";
}

async function triggerRemoteCollect(tab) {
  if (!tab || typeof tab.id !== "number") return;
  var job = await getRemoteCollectJob();
  if (!job || job.tabId !== tab.id || job.phase !== "loading") return;
  var activeId = jobMatchId(job);

  // MV3 Hardening 1: if tab.url is present and redirected off /groups/ (e.g. login/checkpoint), fail immediately.
  if (typeof tab.url === "string" && tab.url && isLoginOrNonGroupUrl(tab.url)) {
    await finalizeCollectJob(job, { reason: "login_required", failReason: "login_required", writeRun: job.source === "local" });
    return;
  }

  job.phase = "starting";
  await setRemoteCollectJob(job);

  var hopMaxLeads;
  if (job.pass === WaydidiCollectPlan.PASS_PREVIOUS) {
    var tStore = await chrome.storage.local.get({ target: COLLECT_TARGET_DEFAULT });
    var baseTarget = clampCollectTarget(tStore.target);
    var p1Leads = (job.pass1LeadsByGroup && job.pass1LeadsByGroup[String(job.groupKey || "").toLowerCase()]) || 0;
    hopMaxLeads = Math.max(1, baseTarget - p1Leads);
  }
  var collectPayload = {
    type: "collect",
    commandId: activeId,
    pass: job.pass || WaydidiCollectPlan.PASS_ALL,
    groupName: job.groupName || job.groupKey || "",
    sweepContinuation: (Number(job.hopsDone) || 0) > 0,
  };
  if (hopMaxLeads !== undefined) collectPayload.maxLeads = hopMaxLeads;

  for (var attempt = 1; attempt <= REMOTE_TRIGGER_MAX_ATTEMPTS; attempt++) {
    var current = await getRemoteCollectJob();
    if (!current || jobMatchId(current) !== activeId || current.tabId !== tab.id) return;
    current.triggerAttempts = attempt;
    await setRemoteCollectJob(current);

    var resp = null;
    try {
      resp = await chrome.tabs.sendMessage(tab.id, collectPayload);
    } catch {
      // Content script not ready or missing: inject safely (idempotent via window.__waydidiLeadsContent).
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["extractor.js", "runner.js", "collect-plan.js", "content.js"],
        });
      } catch (injErr) {
        // MV3 Hardening 1: redirect outside host_permissions (e.g. m.facebook.com/login) causes executeScript host error.
        if (isHostPermissionError(injErr)) {
          await finalizeCollectJob(current, { reason: "login_required", failReason: "login_required", writeRun: current.source === "local" });
          return;
        }
      }
      try {
        resp = await chrome.tabs.sendMessage(tab.id, collectPayload);
      } catch {
        resp = null;
      }
    }

    if (resp && resp.ok && resp.started === true) {
      var latest = await getRemoteCollectJob();
      if (latest && jobMatchId(latest) === activeId && latest.tabId === tab.id) {
        latest.phase = "running";
        await setRemoteCollectJob(latest);
      }
      chrome.alarms.clear(REMOTE_COLLECT_TIMEOUT_ALARM);
      return;
    }

    if (resp && resp.ok && resp.started === false) {
      var failReason = resp.reason === "notgroup" ? "login_required"
        : resp.reason === "limit" ? "daily_limit"
        : resp.reason === "busy" ? "busy"
        : "error";
      var completeReason = resp.reason === "notgroup" ? "login_required"
        : resp.reason === "limit" ? "limit"
        : "error";
      await finalizeCollectJob(current, { reason: completeReason, failReason: failReason, writeRun: current.source === "local" });
      return;
    }

    if (attempt < REMOTE_TRIGGER_MAX_ATTEMPTS) {
      await new Promise(function (resolve) { setTimeout(resolve, REMOTE_TRIGGER_RETRY_MS); });
    }
  }

  var afterTries = await getRemoteCollectJob();
  if (afterTries && jobMatchId(afterTries) === activeId && afterTries.tabId === tab.id && afterTries.phase !== "running") {
    await finalizeCollectJob(afterTries, { reason: "timeout", failReason: "timeout", writeRun: afterTries.source === "local" });
  }
}

async function handleRemoteCollectResult(message) {
  if (!message || typeof message.commandId !== "string" || !REMOTE_CMD_ID_RE.test(message.commandId)) return { ok: true };
  var job = await getRemoteCollectJob();
  if (!job || jobMatchId(job) !== message.commandId) return { ok: true };
  chrome.alarms.clear(REMOTE_COLLECT_TIMEOUT_ALARM);

  var groupKey = WaydidiCollectPlan.validGroupKey(message.groupKey) || job.groupKey;
  var groupName = String(message.groupName || job.groupName || groupKey).slice(0, 120);
  var posts = Math.max(0, Math.min(10000, parseInt(message.posts, 10) || 0));
  var leads = Math.max(0, Math.min(10000, parseInt(message.leads, 10) || 0));
  var reason = typeof message.reason === "string" ? message.reason : "end";
  var read = Boolean(message.read);

  var currentPass = job.pass || WaydidiCollectPlan.PASS_ALL;
  var lowerKey = groupKey.toLowerCase();
  var pass1LeadsByGroup = Object.assign({}, job.pass1LeadsByGroup || {});
  var touchLeads = currentPass === WaydidiCollectPlan.PASS_PREVIOUS
    ? (Number(pass1LeadsByGroup[lowerKey]) || 0) + leads
    : leads;

  // Ensure lastCollectedAt is updated in storage before selecting the next group in rotation.
  if (read && reason !== "problem" && reason !== "notgroup") {
    await collectTouch("run", groupKey, groupName, touchLeads);
  }

  // Hard-stop failures (never switch to another group).
  if (reason === "limit") { await finalizeCollectJob(job, { reason: "limit", failReason: "daily_limit" }); return { ok: true }; }
  if (reason === "unreadable") { await finalizeCollectJob(job, { reason: "unreadable", failReason: "unreadable" }); return { ok: true }; }
  if (reason === "notgroup") { await finalizeCollectJob(job, { reason: "login_required", failReason: "login_required" }); return { ok: true }; }
  if (reason === "busy") { await finalizeCollectJob(job, { reason: "error", failReason: "busy" }); return { ok: true }; }
  if (reason === "problem") { await finalizeCollectJob(job, { reason: "error", failReason: "error" }); return { ok: true }; }

  var groupsDone = Array.isArray(job.groupsDone) ? job.groupsDone.slice() : [];
  groupsDone.push({
    groupKey: groupKey,
    groupName: groupName.slice(0, 60),
    posts: posts,
    leads: leads,
    reason: reason,
    pass: currentPass,
  });
  var visited = Array.isArray(job.visitedKeys) ? job.visitedKeys.slice() : [];
  if (visited.indexOf(lowerKey) === -1) visited.push(lowerKey);

  var pass1Visited = Array.isArray(job.pass1Visited) ? job.pass1Visited.slice() : visited.slice();
  var previousQueue = Array.isArray(job.previousQueue) ? job.previousQueue.slice() : [];
  var pass2Visited = Array.isArray(job.pass2Visited) ? job.pass2Visited.slice() : [];

  if (currentPass === WaydidiCollectPlan.PASS_TODAY) {
    if (pass1Visited.indexOf(lowerKey) === -1) pass1Visited.push(lowerKey);
    pass1LeadsByGroup[lowerKey] = (Number(pass1LeadsByGroup[lowerKey]) || 0) + leads;
    if (reason === "today_done" && previousQueue.indexOf(lowerKey) === -1) {
      previousQueue.push(lowerKey);
    }
  } else if (currentPass === WaydidiCollectPlan.PASS_PREVIOUS) {
    if (pass2Visited.indexOf(lowerKey) === -1) pass2Visited.push(lowerKey);
  } else {
    if (pass1Visited.indexOf(lowerKey) === -1) pass1Visited.push(lowerKey);
  }

  job.groupsDone = groupsDone;
  job.visitedKeys = visited;
  job.pass1Visited = pass1Visited;
  job.previousQueue = previousQueue;
  job.pass2Visited = pass2Visited;
  job.pass1LeadsByGroup = pass1LeadsByGroup;
  job.hopsDone = (Number(job.hopsDone) || 0) + 1;
  job.totalPosts = (Number(job.totalPosts) || 0) + posts;
  job.totalLeads = (Number(job.totalLeads) || 0) + leads;

  // Hard-stop human/environment reasons (stopped, touched, hidden, left) or unreadable normal ends never switch.
  var isNormalEnd = Boolean(NORMAL_END_REASONS[reason]) && read === true;
  if (!isNormalEnd || !job.autoSwitch) {
    await finalizeCollectJob(job, { reason: reason });
    return { ok: true };
  }

  var s = await chrome.storage.local.get({ enabled: true, runs: {}, replyRun: {}, target: COLLECT_TARGET_DEFAULT });
  var runsToday = s.runs && s.runs.day === today() ? Number(s.runs.count) || 0 : 0;
  if (!s.enabled || (s.replyRun && s.replyRun.active) || followupActive) {
    await finalizeCollectJob(job, { reason: "stopped" });
    return { ok: true };
  }
  // A sweep session pays 1 daily run on hop 1 (so a 4th sweep reaches runsToday === 4 and finishes its groups);
  // stop only if runsToday exceeds the daily cap or the per-sweep hop ceiling is reached.
  if (runsToday > REMOTE_MAX_RUNS_PER_DAY || job.hopsDone >= MAX_SWEEP_HOPS) {
    await finalizeCollectJob(job, { reason: "limit" });
    return { ok: true };
  }

  var groups = await serializeCollect(readCollectGroups);
  var nextStep = WaydidiCollectPlan.nextTwoPassStep(groups, {
    pass: currentPass,
    pass1Visited: pass1Visited,
    previousQueue: previousQueue,
    pass2Visited: pass2Visited,
    maxGroups: MAX_SWEEP_GROUPS,
  });
  var mergedCount = aggregateGroupsDone(groupsDone).length;
  if (!nextStep || !nextStep.group) {
    await finalizeCollectJob(job, { reason: mergedCount >= 2 || job.hopsDone >= 2 ? "rotation_done" : reason });
    return { ok: true };
  }
  var next = nextStep.group;

  // Enter MV3 sleep-safe randomized 30-45s cooldown before opening the next group.
  var gapMs = COLLECT_SWITCH_MIN_MS + Math.floor(Math.random() * (COLLECT_SWITCH_MAX_MS - COLLECT_SWITCH_MIN_MS + 1));
  var cooldownUntil = Date.now() + gapMs;
  job.prevTabId = job.tabId;
  job.prevTabAutoOpened = Boolean(job.tabAutoOpened);
  job.tabId = null;
  job.phase = "cooldown";
  job.nextGroupKey = next.key;
  job.nextGroupName = next.name || next.key;
  job.nextPass = nextStep.pass;
  job.cooldownUntil = cooldownUntil;
  await setRemoteCollectJob(job);
  chrome.alarms.create(COLLECT_SWITCH_ALARM, { when: cooldownUntil });

  await setLocalRun({
    state: "switching",
    groupIndex: mergedCount,
    nextGroupName: job.nextGroupName,
    pass: currentPass,
    nextPass: nextStep.pass,
    nextAt: cooldownUntil,
    posts: job.totalPosts,
    leads: job.totalLeads,
  });

  if (job.source === "remote" && job.commandId) {
    await remoteReportProgress(job.clientId, job.commandId, {
      groupKey: groupKey,
      groupName: groupName.slice(0, 60),
      posts: posts,
      leads: leads,
      reason: remoteWireReason(reason),
      groupIndex: Math.max(1, Math.min(REMOTE_MAX_RUNS_PER_DAY, mergedCount)),
      nextGroupName: String(job.nextGroupName || next.key).slice(0, 60),
    });
  }
  return { ok: true };
}

async function handleCollectSwitchAlarm() {
  var job = await getRemoteCollectJob();
  if (!job || job.phase !== "cooldown") return;

  var s = await chrome.storage.local.get({ enabled: true, runs: {}, replyRun: {}, target: COLLECT_TARGET_DEFAULT });
  var runsToday = s.runs && s.runs.day === today() ? Number(s.runs.count) || 0 : 0;
  if (!s.enabled || (s.replyRun && s.replyRun.active) || followupActive) {
    await finalizeCollectJob(job, { reason: "stopped", writeRun: true });
    return;
  }
  if (runsToday > REMOTE_MAX_RUNS_PER_DAY || (Number(job.hopsDone) || 0) >= MAX_SWEEP_HOPS) {
    await finalizeCollectJob(job, { reason: "limit", writeRun: true });
    return;
  }

  var nextKey = WaydidiCollectPlan.validGroupKey(job.nextGroupKey);
  var nextUrl = nextKey ? WaydidiCollectPlan.buildCollectGroupUrl(nextKey) : null;
  if (!nextKey || !nextUrl) {
    await finalizeCollectJob(job, { reason: "rotation_done", writeRun: true });
    return;
  }

  // Open new group tab FIRST so we never close the last Chrome window.
  var newTab;
  try {
    newTab = await chrome.tabs.create({ url: nextUrl, active: true });
  } catch {
    await finalizeCollectJob(job, { reason: "error", failReason: "error", writeRun: true });
    return;
  }

  var prevTabId = job.prevTabId;
  var prevTabAutoOpened = Boolean(job.prevTabAutoOpened);
  var nextPass = job.nextPass || job.pass || WaydidiCollectPlan.PASS_TODAY;
  var lowerNext = nextKey.toLowerCase();
  var visited = Array.isArray(job.visitedKeys) ? job.visitedKeys.slice() : [];
  if (visited.indexOf(lowerNext) === -1) visited.push(lowerNext);
  var pass1Visited = Array.isArray(job.pass1Visited) ? job.pass1Visited.slice() : visited.slice();
  var pass2Visited = Array.isArray(job.pass2Visited) ? job.pass2Visited.slice() : [];
  if (nextPass === WaydidiCollectPlan.PASS_PREVIOUS) {
    if (pass2Visited.indexOf(lowerNext) === -1) pass2Visited.push(lowerNext);
  } else {
    if (pass1Visited.indexOf(lowerNext) === -1) pass1Visited.push(lowerNext);
  }

  job.tabId = newTab.id;
  job.tabAutoOpened = true;
  job.prevTabId = null;
  job.prevTabAutoOpened = false;
  job.phase = "loading";
  job.pass = nextPass;
  job.groupKey = nextKey;
  job.groupName = job.nextGroupName || nextKey;
  job.nextGroupKey = null;
  job.nextGroupName = null;
  job.nextPass = null;
  job.cooldownUntil = null;
  job.visitedKeys = visited;
  job.pass1Visited = pass1Visited;
  job.pass2Visited = pass2Visited;
  job.triggerAttempts = 0;
  await setRemoteCollectJob(job);
  chrome.alarms.create(REMOTE_COLLECT_TIMEOUT_ALARM, { delayInMinutes: 1.5 });

  // Close previous tab ONLY AFTER persisting newTab.id and ONLY if we auto-opened it (never close user-owned tabs).
  if (prevTabAutoOpened && typeof prevTabId === "number" && prevTabId !== newTab.id) {
    safeRemoveTab(prevTabId);
  }

  // MV3 Hardening 2: trigger immediately if the tab already reached status === "complete".
  try {
    var currentTab = await chrome.tabs.get(newTab.id);
    if (currentTab && currentTab.status === "complete") {
      await triggerRemoteCollect(currentTab);
    }
  } catch { /* onRemoved or next poll handles it */ }
}

async function collectStart() {
  var s = await chrome.storage.local.get({
    enabled: true,
    run: null,
    runs: {},
    replyRun: {},
    collectAutoSwitch: false,
    target: COLLECT_TARGET_DEFAULT,
  });
  if (!s.enabled) {
    await setLocalRun({ state: "done", reason: "paused", posts: 0, leads: 0 });
    return { ok: true, started: false, reason: "paused" };
  }
  var existingJob = await getRemoteCollectJob();
  if (existingJob || isLocalRunActive(s.run) || (s.replyRun && s.replyRun.active) || followupActive) {
    return { ok: true, started: false, reason: "busy" };
  }
  var runsToday = s.runs && s.runs.day === today() ? Number(s.runs.count) || 0 : 0;
  if (runsToday >= REMOTE_MAX_RUNS_PER_DAY) {
    await setLocalRun({ state: "done", reason: "limit", posts: 0, leads: 0 });
    return { ok: true, started: false, reason: "limit" };
  }

  var activeTab = null;
  if (chrome.tabs && typeof chrome.tabs.query === "function") {
    try {
      var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      activeTab = tabs && tabs[0] ? tabs[0] : null;
    } catch { activeTab = null; }
  }
  var activeKey = activeTab && typeof activeTab.url === "string"
    ? WaydidiCollectPlan.extractGroupKeyFromUrl(activeTab.url)
    : "";
  var autoSwitch = Boolean(s.collectAutoSwitch);
  var groups = await serializeCollect(readCollectGroups);

  if (activeTab && typeof activeTab.id === "number" && activeKey) {
    var known = groups.find(function (g) { return g.key.toLowerCase() === activeKey.toLowerCase(); });
    var sweepId = randomSweepId();
    var twoPassLocal = WaydidiCollectPlan.shouldUseTwoPass(groups, activeKey, autoSwitch);
    var localPass = twoPassLocal ? WaydidiCollectPlan.PASS_TODAY : WaydidiCollectPlan.PASS_ALL;
    var localJob = {
      sweepId: sweepId,
      source: "local",
      commandId: null,
      clientId: null,
      autoSwitch: autoSwitch,
      pass: localPass,
      phase: "loading",
      tabId: activeTab.id,
      tabAutoOpened: false,
      prevTabId: null,
      prevTabAutoOpened: false,
      groupKey: activeKey,
      groupName: known && known.name ? known.name : activeKey,
      visitedKeys: [activeKey.toLowerCase()],
      pass1Visited: [activeKey.toLowerCase()],
      previousQueue: [],
      pass2Visited: [],
      pass1LeadsByGroup: {},
      hopsDone: 0,
      groupsDone: [],
      totalPosts: 0,
      totalLeads: 0,
      nextGroupKey: null,
      nextGroupName: null,
      nextPass: null,
      cooldownUntil: null,
      startedAt: Date.now(),
      triggerAttempts: 0,
    };
    await setRemoteCollectJob(localJob);
    chrome.alarms.create(REMOTE_COLLECT_TIMEOUT_ALARM, { delayInMinutes: 1.5 });
    var chronoUrl = WaydidiCollectPlan.buildCollectGroupUrl(activeKey);
    var needsChronoNav = Boolean(
      chronoUrl
      && !WaydidiCollectPlan.isChronologicalGroupUrl(activeTab.url)
      && chrome.tabs
      && typeof chrome.tabs.update === "function"
    );
    if (needsChronoNav) {
      await setLocalRun({
        state: "running",
        posts: 0,
        leads: 0,
        target: clampCollectTarget(s.target),
        pass: localPass,
        groupName: localJob.groupName,
      });
      try {
        await chrome.tabs.update(activeTab.id, { url: chronoUrl });
        return { ok: true, started: true };
      } catch {
        await finalizeCollectJob(localJob, { reason: "problem", writeRun: true });
        return { ok: true, started: false, reason: "problem" };
      }
    }
    await triggerRemoteCollect(activeTab);
    return { ok: true, started: true };
  }

  if (autoSwitch) {
    var next = WaydidiCollectPlan.nextCollectGroup(groups);
    if (!next) {
      await setLocalRun({ state: "done", reason: "no_groups", posts: 0, leads: 0 });
      return { ok: true, started: false, reason: "no_groups" };
    }
    var nextUrl = WaydidiCollectPlan.buildCollectGroupUrl(next.key);
    if (!nextUrl) {
      await setLocalRun({ state: "done", reason: "no_groups", posts: 0, leads: 0 });
      return { ok: true, started: false, reason: "no_groups" };
    }
    var newTab;
    try {
      newTab = await chrome.tabs.create({ url: nextUrl, active: true });
    } catch {
      await setLocalRun({ state: "done", reason: "problem", posts: 0, leads: 0 });
      return { ok: true, started: false, reason: "problem" };
    }
    var rotTwoPass = WaydidiCollectPlan.shouldUseTwoPass(groups, next.key, true);
    var rotJob = {
      sweepId: randomSweepId(),
      source: "local",
      commandId: null,
      clientId: null,
      autoSwitch: true,
      pass: rotTwoPass ? WaydidiCollectPlan.PASS_TODAY : WaydidiCollectPlan.PASS_ALL,
      phase: "loading",
      tabId: newTab.id,
      tabAutoOpened: true,
      prevTabId: null,
      prevTabAutoOpened: false,
      groupKey: next.key,
      groupName: next.name || next.key,
      visitedKeys: [next.key.toLowerCase()],
      pass1Visited: [next.key.toLowerCase()],
      previousQueue: [],
      pass2Visited: [],
      pass1LeadsByGroup: {},
      hopsDone: 0,
      groupsDone: [],
      totalPosts: 0,
      totalLeads: 0,
      nextGroupKey: null,
      nextGroupName: null,
      nextPass: null,
      cooldownUntil: null,
      startedAt: Date.now(),
      triggerAttempts: 0,
    };
    await setRemoteCollectJob(rotJob);
    chrome.alarms.create(REMOTE_COLLECT_TIMEOUT_ALARM, { delayInMinutes: 1.5 });
    try {
      var curTab = await chrome.tabs.get(newTab.id);
      if (curTab && curTab.status === "complete") {
        await triggerRemoteCollect(curTab);
      }
    } catch { /* onRemoved or next poll handles it */ }
    return { ok: true, started: true };
  }

  await setLocalRun({ state: "done", reason: "notgroup", posts: 0, leads: 0 });
  return { ok: true, started: false, reason: "notgroup" };
}

async function collectStop() {
  chrome.alarms.clear(COLLECT_SWITCH_ALARM);
  chrome.alarms.clear(REMOTE_COLLECT_TIMEOUT_ALARM);
  var job = await getRemoteCollectJob();
  if (job) {
    if (job.phase === "cooldown") {
      await finalizeCollectJob(job, { reason: "stopped", writeRun: true });
      return { ok: true };
    }
    var stoppedInTab = false;
    if (typeof job.tabId === "number") {
      try {
        await chrome.tabs.sendMessage(job.tabId, { type: "stop" });
        stoppedInTab = true;
      } catch { stoppedInTab = false; }
    }
    if (job.phase !== "running" || !stoppedInTab) {
      await finalizeCollectJob(job, { reason: "stopped", writeRun: true });
    }
    return { ok: true };
  }
  if (chrome.tabs && typeof chrome.tabs.query === "function") {
    try {
      var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tabs && tabs[0] && typeof tabs[0].id === "number") {
        await chrome.tabs.sendMessage(tabs[0].id, { type: "stop" }).catch(function () {});
      }
    } catch { /* ignore */ }
  }
  return { ok: true };
}

async function executeRemoteCommand(clientId, cmd) {
  if (!cmd || typeof cmd.id !== "string" || !REMOTE_CMD_ID_RE.test(cmd.id)) return;
  var s = await chrome.storage.local.get({ enabled: true, run: null, runs: {}, replyRun: {}, collectGroups: [], collectAutoSwitch: false });
  if (!s.enabled) {
    await remoteReportFail(clientId, cmd.id, "paused");
    return;
  }

  if (cmd.kind === "reply_stop") {
    await replyStop(undefined);
    var stoppedRun = (await chrome.storage.local.get({ replyRun: {} })).replyRun || {};
    var stopRes = { replyActive: false, message: "Stopped." };
    if (typeof stoppedRun.postedToday === "number") stopRes.postedToday = stoppedRun.postedToday;
    if (typeof stoppedRun.dailyCap === "number") stopRes.dailyCap = stoppedRun.dailyCap;
    await remoteReportComplete(clientId, cmd.id, stopRes);
    return;
  }

  if (cmd.kind === "reply_start") {
    var existingJob = await getRemoteCollectJob();
    if (existingJob || isLocalRunActive(s.run) || followupActive || (s.replyRun && s.replyRun.active)) {
      await remoteReportFail(clientId, cmd.id, "busy");
      return;
    }
    await replyStart();
    var afterStart = (await chrome.storage.local.get({ replyRun: {} })).replyRun || {};
    if (typeof afterStart.message === "string" && afterStart.message.indexOf("FB_LEADS_REPLY_QUEUE_ENABLED") !== -1) {
      await remoteReportFail(clientId, cmd.id, "reply_off");
      return;
    }
    var startRes = {
      replyActive: Boolean(afterStart.active),
      message: String(afterStart.message || "").slice(0, 200),
    };
    if (typeof afterStart.postedToday === "number") startRes.postedToday = afterStart.postedToday;
    if (typeof afterStart.dailyCap === "number") startRes.dailyCap = afterStart.dailyCap;
    await remoteReportComplete(clientId, cmd.id, startRes);
    return;
  }

  if (cmd.kind === "collect_next" || cmd.kind === "collect_group") {
    var activeJob = await getRemoteCollectJob();
    if (activeJob || isLocalRunActive(s.run) || (s.replyRun && s.replyRun.active) || followupActive) {
      await remoteReportFail(clientId, cmd.id, "busy");
      return;
    }
    if (s.runs && s.runs.day === today() && (Number(s.runs.count) || 0) >= REMOTE_MAX_RUNS_PER_DAY) {
      await remoteReportFail(clientId, cmd.id, "daily_limit");
      return;
    }

    var groups = await serializeCollect(readCollectGroups);
    var groupKey = "", groupName = "";
    if (cmd.kind === "collect_next") {
      var next = WaydidiCollectPlan.nextCollectGroup(groups);
      if (!next) {
        await remoteReportFail(clientId, cmd.id, "no_groups");
        return;
      }
      groupKey = next.key;
      groupName = next.name || next.key;
    } else {
      groupKey = WaydidiCollectPlan.validGroupKey(cmd.groupKey);
      if (!groupKey) {
        await remoteReportFail(clientId, cmd.id, "invalid_group");
        return;
      }
      var known = groups.find(function (g) { return g.key.toLowerCase() === groupKey.toLowerCase(); });
      groupName = known && known.name ? known.name : groupKey;
    }

    var targetUrl = WaydidiCollectPlan.buildCollectGroupUrl(groupKey);
    if (!targetUrl) {
      await remoteReportFail(clientId, cmd.id, "invalid_group");
      return;
    }

    var tab;
    try {
      tab = await chrome.tabs.create({ url: targetUrl, active: true });
    } catch {
      await remoteReportFail(clientId, cmd.id, "error");
      return;
    }

    // Specific-link /collect <link> (collect_group) NEVER auto-switches, even if collectAutoSwitch is ON.
    var remoteAutoSwitch = cmd.kind === "collect_next" && Boolean(s.collectAutoSwitch);
    var remoteTwoPass = WaydidiCollectPlan.shouldUseTwoPass(groups, groupKey, remoteAutoSwitch);
    var job = {
      sweepId: cmd.id,
      source: "remote",
      commandId: cmd.id,
      clientId: clientId,
      autoSwitch: remoteAutoSwitch,
      pass: remoteTwoPass ? WaydidiCollectPlan.PASS_TODAY : WaydidiCollectPlan.PASS_ALL,
      phase: "loading",
      tabId: tab.id,
      tabAutoOpened: true,
      prevTabId: null,
      prevTabAutoOpened: false,
      groupKey: groupKey,
      groupName: groupName,
      visitedKeys: [groupKey.toLowerCase()],
      pass1Visited: [groupKey.toLowerCase()],
      previousQueue: [],
      pass2Visited: [],
      pass1LeadsByGroup: {},
      hopsDone: 0,
      groupsDone: [],
      totalPosts: 0,
      totalLeads: 0,
      nextGroupKey: null,
      nextGroupName: null,
      nextPass: null,
      cooldownUntil: null,
      startedAt: Date.now(),
      triggerAttempts: 0,
    };
    await setRemoteCollectJob(job);
    chrome.alarms.create(REMOTE_COLLECT_TIMEOUT_ALARM, { delayInMinutes: 1.5 });

    // MV3 Hardening 2: check if the tab already reached status === "complete" before onUpdated fired.
    try {
      var currentTab = await chrome.tabs.get(tab.id);
      if (currentTab && currentTab.status === "complete") {
        await triggerRemoteCollect(currentTab);
      }
    } catch { /* tab closed right away; onRemoved or next poll handles it */ }
  }
}

async function remotePoll() {
  if (remotePolling) return;
  remotePolling = true;
  try {
    var s = await chrome.storage.local.get({ remoteControlEnabled: false, token: "", remoteClientId: "" });
    if (!s.remoteControlEnabled || !s.token) {
      chrome.alarms.clear(REMOTE_POLL_ALARM);
      return;
    }
    var clientId = await ensureRemoteClientId(s);
    var status = await computeRemoteStatus(clientId);
    var r = await remoteCall({
      action: "poll",
      clientId: clientId,
      state: status.state,
      activeCommandId: status.activeCommandId,
      runsToday: status.runsToday,
      groupsEnabled: status.groupsEnabled,
      replyActive: status.replyActive,
      replyMode: status.replyMode,
      collectAutoSwitch: status.collectAutoSwitch,
      collectTarget: status.collectTarget,
      settingsRevision: status.settingsRevision,
    });
    if (r.status === 200 && r.data) {
      // CRITICAL ordering: apply server settings when revision > remoteSettingsRevision BEFORE executing command.
      var srvSettings = r.data.settings;
      if (srvSettings && typeof srvSettings.revision === "number" && srvSettings.revision > status.settingsRevision) {
        await chrome.storage.local.set({
          collectAutoSwitch: Boolean(srvSettings.collectAutoSwitch),
          target: clampCollectTarget(srvSettings.collectTarget),
          remoteSettingsRevision: srvSettings.revision,
        });
      }
      if (r.data.command) {
        await executeRemoteCommand(clientId, r.data.command);
      }
    }
  } finally {
    remotePolling = false;
  }
}

if (chrome.runtime.onInstalled) {
  chrome.runtime.onInstalled.addListener(function () { syncRemotePollAlarm(false); });
}
if (chrome.runtime.onStartup) {
  chrome.runtime.onStartup.addListener(function () { syncRemotePollAlarm(true); });
}
if (chrome.storage.onChanged) {
  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area === "local" && (changes.remoteControlEnabled || changes.token)) {
      var runNow = Boolean(changes.remoteControlEnabled && changes.remoteControlEnabled.newValue);
      syncRemotePollAlarm(runNow);
    }
    if (area === "local" && changes.enabled && changes.enabled.newValue === false) {
      getRemoteCollectJob().then(function (job) {
        if (job && job.phase === "cooldown") {
          finalizeCollectJob(job, { reason: "stopped", writeRun: true });
        }
      });
    }
  });
}

chrome.alarms.onAlarm.addListener(function (alarm) {
  if (alarm.name === ALARM) return openNext();
  if (alarm.name === REMOTE_POLL_ALARM) return remotePoll();
  if (alarm.name === COLLECT_SWITCH_ALARM) return handleCollectSwitchAlarm();
  if (alarm.name === REMOTE_COLLECT_TIMEOUT_ALARM) {
    return getRemoteCollectJob().then(async function (job) {
      if (job && job.phase !== "running" && job.phase !== "cooldown") {
        await finalizeCollectJob(job, { reason: "timeout", failReason: "timeout", writeRun: job.source === "local" });
      }
    });
  }
});

if (chrome.tabs.onUpdated) {
  chrome.tabs.onUpdated.addListener(function (tabId, changeInfo, tab) {
    if (!changeInfo || changeInfo.status !== "complete") return;
    getRemoteCollectJob().then(function (job) {
      if (job && job.tabId === tabId && job.phase === "loading") {
        triggerRemoteCollect(tab);
      }
    });
  });
}

// A reply tab closed by hand: the lead goes back to the queue and the queue pauses (the person has stepped away).
// Closed after ส่ง Comment was tapped (while Chrome was about to send): counted as failed, so the team posts it by hand.
chrome.tabs.onRemoved.addListener(async function (tabId) {
  var rJob = await getRemoteCollectJob();
  if (rJob && rJob.phase !== "cooldown" && rJob.tabId === tabId) {
    await finalizeCollectJob(rJob, { reason: "tab_closed", failReason: "tab_closed", writeRun: rJob.source === "local" });
  }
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
  else if (message.type === "collect-start") job = collectStart();
  else if (message.type === "collect-stop") job = collectStop();
  else if (message.type === "followup-start") job = followupStart();
  else if (message.type === "followup-stop") job = followupStop(tabId);
  else if (message.type === "followup-hit") job = followupHit(message.id, message.snippet);
  else if (message.type === "followup-done" && tabId !== undefined) job = followupDone(tabId, message.status);
  else if (message.type === "followup-passive-match") job = followupPassiveMatch(message.url);
  else if (message.type === "is-followup-tab" && tabId !== undefined) job = isFollowupTab(tabId, typeof message.id === "string" ? message.id : "");
  else if (message.type === "remote-collect-result") job = handleRemoteCollectResult(message);
  if (!job) return;
  job.then(sendResponse, function () { sendResponse({ ok: false, error: "failed" }); });
  return true;
});
