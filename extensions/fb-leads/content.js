// Runs on Facebook pages. When you are in a group, it reads the posts on screen (extractor.js) and hands the new ones
// to background.js, which sends them to Waydidi. By default it never scrolls, clicks or posts: you read the group, it
// takes notes. If you press "Collect" in the popup it also scrolls the feed at a human pace (runner.js) for a short,
// limited run.
(function () {
  "use strict";

  // The popup injects this script again when a tab has none (any tab left open from before the extension's last
  // reload: reloading invalidates old content scripts, so the tab stops answering until it is refreshed or
  // re-injected). A guard, so running twice in the same page never doubles the listener or the page watcher.
  if (window.__waydidiLeadsContent) return;
  window.__waydidiLeadsContent = true;

  var BATCH = 25, MAX_REMEMBERED = 5000, RETRY_MS = 60000, SETTLE_MS = 1500, MAX_TEXT = 4000, MAX_RUNS_PER_DAY = 20, PRE_RUN_WINDOW_MS = 15000;
  var REMOTE_CMD_ID_RE = /^[a-f0-9]{16}$/;
  var seen = {}, deferredSeen = {}, loaded = false, timer = null, retryAt = 0, chain = Promise.resolve(), runAbort = null;
  var resolveSentLoaded;
  var sentLoaded = new Promise(function (resolve) { resolveSentLoaded = resolve; });
  var DEFAULT_NAMES = ["Waydidi Travel"], names = DEFAULT_NAMES;
  // Everything sent so far by anyone (the page watcher sends posts too while a run scrolls), so a run counts them all.
  var sentPosts = 0, sentLeads = 0;
  var recentSends = [];

  function key(url) { return url.split("?")[0]; }

  function day() {
    var d = new Date(), two = function (n) { return String(n).padStart(2, "0"); };
    return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate());
  }

  function remember() {
    chrome.storage.local.set({ sent: Object.keys(seen).slice(-MAX_REMEMBERED) });
  }

  /**
   * Sends the new posts on screen. Resolves { posts, leads, visible }: posts = new posts sent, leads = those that look like
   * requests, visible = posts readable on screen now including ones sent before. Null if sending failed.
   */
  // A tab the reply queue opened (or the Telegram "Open in Chrome" button) is for commenting on one post: posts seen
  // there (Facebook shows other posts around it) are not collected, or they come back to Telegram as new leads.
  var READ_AT_START = /#waydidi-reply=/.test(location.hash || ""), replyTab = READ_AT_START;
  var FOLLOWUP_AT_START = /#waydidi-followup=/.test(location.hash || ""), followupTab = FOLLOWUP_AT_START;
  async function isReplyTab() {
    if (replyTab) return true;
    try { replyTab = Boolean((await chrome.runtime.sendMessage({ type: "is-reply-tab" }) || {}).reply); } catch { /* ask again next scan */ }
    return replyTab;
  }
  async function isFollowupTab() {
    if (followupTab) return true;
    try { followupTab = Boolean((await chrome.runtime.sendMessage({ type: "is-followup-tab" }) || {}).followup); } catch { /* ask again next scan */ }
    return followupTab;
  }
  async function isCollectTabPending() {
    try { return Boolean((await chrome.runtime.sendMessage({ type: "is-collect-tab" }) || {}).collect); } catch { return false; }
  }
  function recordRecentSend(groupKey, postsCount, leadsCount) {
    if (!postsCount) return;
    var nowMs = Date.now();
    recentSends.push({ at: nowMs, groupKey: groupKey, posts: postsCount, leads: leadsCount });
    recentSends = recentSends.filter(function (e) { return nowMs - e.at <= PRE_RUN_WINDOW_MS; });
  }
  function consumeRecentSends(groupKey) {
    var nowMs = Date.now(), prePosts = 0, preLeads = 0, keep = [];
    for (var i = 0; i < recentSends.length; i++) {
      var e = recentSends[i];
      if (nowMs - e.at > PRE_RUN_WINDOW_MS) continue;
      if (e.groupKey === groupKey) {
        prePosts += e.posts;
        preLeads += e.leads;
      } else {
        keep.push(e);
      }
    }
    recentSends = keep;
    return { posts: prePosts, leads: preLeads };
  }
  function currentGroupKey() {
    if (window.WaydidiCollectPlan && typeof window.WaydidiCollectPlan.extractGroupKeyFromUrl === "function") {
      return window.WaydidiCollectPlan.extractGroupKeyFromUrl(location.href);
    }
    var m = /^\/groups\/([A-Za-z0-9._-]+)\/?/.exec(location.pathname || "");
    return m && !/^(?:feed|discover|joins|search|create|notifications|requests|settings|about)$/i.test(m[1]) ? m[1] : "";
  }
  function currentGroupName(fallback) {
    if (fallback && String(fallback).trim()) return String(fallback).trim();
    var t = String(document.title || "").replace(/^\(\d+\+?\)\s*/, "").replace(/\s*[|\-–—]\s*Facebook\s*$/i, "").trim();
    return /^facebook$/i.test(t) ? "" : t;
  }
  function touchCollectGroup(mode, leads, fallbackName) {
    var gKey = currentGroupKey();
    if (!gKey) return Promise.resolve();
    try {
      var r = chrome.runtime.sendMessage({ type: "collect-touch", mode: mode, key: gKey, name: currentGroupName(fallbackName), leads: leads || 0 });
      if (r && typeof r.catch === "function") return r.catch(function () {});
    } catch { /* ignore */ }
    return Promise.resolve();
  }

  async function doScan(expand) {
    if (!loaded || location.pathname.indexOf("/groups/") !== 0) return { posts: 0, leads: 0, visible: 0 };
    if (await isReplyTab() || await isFollowupTab()) return { posts: 0, leads: 0, visible: 0 };
    // Hold off passive schedule() scans while background.js owns this tab for a Collect job, so freshly loaded
    // group posts are expanded ("See more") and counted inside startRun() rather than silently eaten beforehand.
    if (!expand && !runAbort && await isCollectTabPending()) return { posts: 0, leads: 0, visible: 0 };
    // Facebook fills in a post's hidden link when a mouse moves over its time: hover those once, give it a moment.
    // During a Collect run (only), "See more" is tapped too, so the whole post is read before it is judged.
    var waited = window.WaydidiLeads.revealLinks(document) + (expand === true ? window.WaydidiLeads.expandPosts(document) : 0);
    if (waited) await new Promise(function (r) { setTimeout(r, 700); });
    var all = window.WaydidiLeads.findPosts(document, { names: names }), visible = all.length;
    var fresh = all.filter(function (p) {
      var k = key(p.url);
      if (seen[k]) return false;
      if (p.skip === "few_comments" && deferredSeen[k]) return false;
      return true;
    });
    if (!fresh.length) return { posts: 0, leads: 0, visible: visible };
    // Never send personal life-update, travel-diary, family-adventure, vlog, or trip-recap storytelling posts to the
    // backend: mark them seen locally and keep visible = all.length so runner.js knows the feed is readable.
    var isStory = window.WaydidiLeads && typeof window.WaydidiLeads.isLifestyleStoryPost === "function"
      ? window.WaydidiLeads.isLifestyleStoryPost
      : null;
    if (isStory) {
      var kept = [], dropped = 0;
      for (var s = 0; s < fresh.length; s++) {
        if (isStory(fresh[s].text)) {
          seen[key(fresh[s].url)] = true;
          dropped++;
        } else {
          kept.push(fresh[s]);
        }
      }
      if (dropped) remember();
      fresh = kept;
      if (!fresh.length) return { posts: 0, leads: 0, visible: visible };
    }
    if (Date.now() < retryAt) return null;
    var posts = 0, leads = 0;
    try {
      for (var i = 0; i < fresh.length; i += BATCH) {
        var batch = fresh.slice(i, i + BATCH).map(function (p) { return { url: p.url, text: p.text.slice(0, MAX_TEXT), groupName: p.groupName, skip: p.skip }; });
        var res = await chrome.runtime.sendMessage({ type: "posts", posts: batch });
        if (!res || !res.ok) { retryAt = Date.now() + RETRY_MS; return posts ? { posts: posts, leads: leads, visible: visible } : null; }
        var persistCount = 0;
        batch.forEach(function (p) {
          var k = key(p.url);
          if (p.skip === "few_comments") {
            deferredSeen[k] = true;
          } else {
            seen[k] = true;
            delete deferredSeen[k];
            persistCount++;
          }
        });
        if (persistCount) remember();
        var batchLeads = Math.max(0, (res.accepted || 0) - (res.skipped || 0));
        posts += batch.length;
        leads += batchLeads;
        sentPosts += batch.length;
        sentLeads += batchLeads;
        if (!runAbort) recordRecentSend(currentGroupKey(), batch.length, batchLeads);
      }
    } catch {
      retryAt = Date.now() + RETRY_MS; // the extension was reloaded or the network is down: try again in a minute
      return posts ? { posts: posts, leads: leads, visible: visible } : null;
    }
    if (posts > 0 && !runAbort) touchCollectGroup("browse", leads, all[0] && all[0].groupName);
    return { posts: posts, leads: leads, visible: visible };
  }

  // One scan at a time, in order (the page watcher and a Collect run never overlap).
  function scan(expand) {
    var next = chain.then(function () { return doScan(expand === true); });
    chain = next.catch(function () {});
    return next;
  }

  function schedule() {
    if (runAbort) return;
    clearTimeout(timer);
    timer = setTimeout(scan, SETTLE_MS);
  }

  function setRun(run) { chrome.storage.local.set({ run: Object.assign({ at: Date.now() }, run) }); }

  async function giveRunBack(dayKey) {
    var stored = await chrome.storage.local.get({ runs: {} });
    if (stored.runs && stored.runs.day === dayKey && stored.runs.count > 0) await chrome.storage.local.set({ runs: { day: dayKey, count: stored.runs.count - 1 } });
  }

  function reportRemoteCollectResult(commandId, reason, posts, leads, read) {
    if (!commandId) return;
    try {
      var res = chrome.runtime.sendMessage({
        type: "remote-collect-result",
        commandId: commandId,
        groupKey: currentGroupKey(),
        groupName: currentGroupName(""),
        reason: reason,
        posts: posts || 0,
        leads: leads || 0,
        read: Boolean(read),
      });
      if (res && typeof res.catch === "function") res.catch(function () {});
    } catch { /* ignore */ }
  }

  async function startRun(commandId, runOpts) {
    var opts = runOpts && typeof runOpts === "object" ? runOpts : {};
    var remoteId = typeof commandId === "string" && REMOTE_CMD_ID_RE.test(commandId) ? commandId : "";
    if (runAbort) {
      reportRemoteCollectResult(remoteId, "busy", 0, 0, false);
      return;
    }
    await sentLoaded;
    if (await isFollowupTab()) {
      reportRemoteCollectResult(remoteId, "busy", 0, 0, false);
      return;
    }
    if (location.pathname.indexOf("/groups/") !== 0) {
      setRun({ state: "done", reason: "notgroup", posts: 0, leads: 0 });
      reportRemoteCollectResult(remoteId, "notgroup", 0, 0, false);
      return;
    }
    // Collect strictly targets lead posts (never total posts), ignoring any legacy collectTargetMode: "posts".
    // Explicit target from the collect message takes priority over storage to prevent popup races.
    var stored = await chrome.storage.local.get({ runs: {}, target: 50, collectTargetMode: "leads" });
    var hasExplicitTarget = opts.target !== undefined && opts.target !== null && Number.isFinite(parseInt(opts.target, 10));
    var target = Math.min(100, Math.max(5, parseInt(hasExplicitTarget ? opts.target : stored.target, 10) || 50));
    var targetMode = "leads";
    var runs = stored.runs && stored.runs.day === day() ? stored.runs : { day: day(), count: 0 };
    if (runs.count >= MAX_RUNS_PER_DAY) {
      setRun({ state: "done", reason: "limit", posts: 0, leads: 0, target: target, targetMode: targetMode });
      reportRemoteCollectResult(remoteId, "limit", 0, 0, false);
      return;
    }
    runs.count++;
    chrome.storage.local.set({ runs: runs });
    var read = false;
    var finalReason = "problem", finalPosts = 0, finalLeads = 0;
    clearTimeout(timer);
    runAbort = new AbortController();
    // Credit any posts passively sent for this same group within the last ~15s before Collect started.
    var pre = consumeRecentSends(currentGroupKey());
    var lastPosts = Math.max(0, sentPosts - pre.posts), lastLeads = Math.max(0, sentLeads - pre.leads);
    setRun({ state: "running", posts: 0, leads: 0, target: target, targetMode: targetMode });
    try {
      var collectOpts = {
        scan: async function () {
          var r = await scan(true); // a Collect run taps "See more"
          if (!r) return null;
          var out = { posts: sentPosts - lastPosts, leads: sentLeads - lastLeads, visible: r.visible };
          lastPosts = sentPosts; lastLeads = sentLeads;
          return out;
        },
        signal: runAbort.signal,
        targetMode: targetMode,
        maxLeads: target,
        maxPosts: Infinity,
        maxSteps: Infinity,
        stuckSteps: 10,
        onStep: function (p) { setRun({ state: "running", posts: p.posts, leads: p.leads, target: target, targetMode: targetMode }); },
      };
      var result = await window.WaydidiLeads.collect(collectOpts);
      read = Boolean(result.read);
      finalReason = result.reason || "end";
      finalPosts = result.posts || 0;
      finalLeads = result.leads || 0;
      setRun({ state: "done", reason: finalReason, posts: finalPosts, leads: finalLeads, target: target, targetMode: targetMode, diag: window.WaydidiLeads.diagnose(document), free: !read });
      if (result.read === true && finalReason !== "problem" && finalReason !== "notgroup") await touchCollectGroup("run", finalLeads, "");
    } catch {
      finalReason = "problem";
      finalPosts = 0;
      finalLeads = 0;
      setRun({ state: "done", reason: "problem", posts: 0, leads: 0, target: target, targetMode: targetMode, free: true });
    } finally {
      runAbort = null;
      // A run that could not read a single post (unreadable page, sending refused at once, stopped straight away) did not
      // scroll through anyone's posts, so it does not use up one of the day's runs.
      if (!read) await giveRunBack(runs.day);
      reportRemoteCollectResult(remoteId, finalReason, finalPosts, finalLeads, read);
    }
  }

  chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    if (sender.id !== chrome.runtime.id || !message) return;
    if (message.type === "collect") {
      if (runAbort) { sendResponse({ ok: true, started: false, reason: "busy" }); return; }
      if (location.pathname.indexOf("/groups/") !== 0) {
        setRun({ state: "done", reason: "notgroup", posts: 0, leads: 0 });
        sendResponse({ ok: true, started: false, reason: "notgroup" });
        return;
      }
      startRun(message.commandId, { target: message.target, targetMode: message.targetMode });
      sendResponse({ ok: true, started: true });
      return;
    }
    if (message.type === "stop" && runAbort) runAbort.abort();
    // An anonymous outline of the posts on screen (no words, names or ids), for the developer to fix the reader.
    if (message.type === "sample") { sendResponse({ sample: window.WaydidiLeads.sample(document) }); return; }
    // collect/stop are fire-and-forget, but always acknowledging means the popup never sees a false "no listener"
    // error (the port can otherwise report closed before a response, even though the action above already ran).
    sendResponse({ ok: true });
  });

  // The Facebook names Waydidi comments with (Settings), to skip posts it already commented on.
  chrome.storage.local.get({ names: DEFAULT_NAMES }, function (s) { names = s.names; });
  chrome.storage.onChanged.addListener(function (changes) { if (changes.names) names = changes.names.newValue || []; });

  chrome.storage.local.get({ sent: [] }, function (stored) {
    stored.sent.forEach(function (k) { seen[k] = true; });
    loaded = true;
    resolveSentLoaded();
    schedule();
  });
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
})();
