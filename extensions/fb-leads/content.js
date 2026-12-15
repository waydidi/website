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

  var BATCH = 25, MAX_REMEMBERED = 5000, RETRY_MS = 60000, SETTLE_MS = 1500, MAX_TEXT = 4000, MAX_RUNS_PER_DAY = 4;
  var REMOTE_CMD_ID_RE = /^[a-f0-9]{16}$/;
  var seen = {}, loaded = false, timer = null, retryAt = 0, chain = Promise.resolve(), runAbort = null;
  var resolveSentLoaded;
  var sentLoaded = new Promise(function (resolve) { resolveSentLoaded = resolve; });
  var DEFAULT_NAMES = ["Waydidi Travel"], names = DEFAULT_NAMES;
  // Everything sent so far by anyone (the page watcher sends posts too while a run scrolls), so a run counts them all.
  var sentPosts = 0, sentLeads = 0;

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

  async function doScan(expand, passMode) {
    if (!loaded || location.pathname.indexOf("/groups/") !== 0) return { posts: 0, leads: 0, visible: 0, items: [] };
    if (await isReplyTab() || await isFollowupTab()) return { posts: 0, leads: 0, visible: 0, items: [] };
    // Facebook fills in a post's hidden link when a mouse moves over its time: hover those once, give it a moment.
    // During a Collect run (only), "See more" is tapped too, so the whole post is read before it is judged.
    var waited = window.WaydidiLeads.revealLinks(document) + (expand === true ? window.WaydidiLeads.expandPosts(document) : 0);
    if (waited) await new Promise(function (r) { setTimeout(r, 700); });
    var all = window.WaydidiLeads.findPosts(document, { names: names }), visible = all.length;
    var items = all.map(function (p) {
      return { key: key(p.url), ageBucket: p.ageBucket || "unknown", pinned: Boolean(p.pinned) };
    });
    // During Pass 1 ("today"), only send today/unknown posts; previous-day posts stay unseen for Pass 2 ("previous").
    var eligible = passMode === "today"
      ? all.filter(function (p) { return p.ageBucket !== "previous"; })
      : all;
    var fresh = eligible.filter(function (p) { return !seen[key(p.url)]; });
    if (!fresh.length) return { posts: 0, leads: 0, visible: visible, items: items };
    if (Date.now() < retryAt) return null;
    var posts = 0, leads = 0;
    try {
      for (var i = 0; i < fresh.length; i += BATCH) {
        var batch = fresh.slice(i, i + BATCH).map(function (p) { return { url: p.url, text: p.text.slice(0, MAX_TEXT), groupName: p.groupName, skip: p.skip }; });
        var res = await chrome.runtime.sendMessage({ type: "posts", posts: batch });
        if (!res || !res.ok) { retryAt = Date.now() + RETRY_MS; return posts ? { posts: posts, leads: leads, visible: visible, items: items } : null; }
        batch.forEach(function (p) { seen[key(p.url)] = true; });
        remember();
        posts += batch.length;
        leads += Math.max(0, (res.accepted || 0) - (res.skipped || 0));
        sentPosts += batch.length;
        sentLeads += Math.max(0, (res.accepted || 0) - (res.skipped || 0));
      }
    } catch {
      retryAt = Date.now() + RETRY_MS; // the extension was reloaded or the network is down: try again in a minute
      return posts ? { posts: posts, leads: leads, visible: visible, items: items } : null;
    }
    if (posts > 0 && !runAbort) touchCollectGroup("browse", leads, all[0] && all[0].groupName);
    return { posts: posts, leads: leads, visible: visible, items: items };
  }

  // One scan at a time, in order (the page watcher and a Collect run never overlap).
  function scan(expand, passMode) {
    var next = chain.then(function () { return doScan(expand === true, passMode || "all"); });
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
    var opts = runOpts || {};
    var remoteId = typeof commandId === "string" && REMOTE_CMD_ID_RE.test(commandId) ? commandId : "";
    var passMode = opts.pass === "today" || opts.pass === "previous" ? opts.pass : "all";
    var sweepContinuation = Boolean(remoteId && opts.sweepContinuation === true);
    var runGroupName = currentGroupName(opts.groupName || "");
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
      setRun({ state: "done", reason: "notgroup", posts: 0, leads: 0, pass: passMode, groupName: runGroupName });
      reportRemoteCollectResult(remoteId, "notgroup", 0, 0, false);
      return;
    }
    // The target is lead posts: posts the website's free filter keeps (adverts, long stays and chat do not count).
    var stored = await chrome.storage.local.get({ runs: {}, target: 50 });
    var storedTarget = Math.min(100, Math.max(5, parseInt(stored.target, 10) || 50));
    var target = typeof opts.maxLeads === "number" && Number.isFinite(opts.maxLeads) && opts.maxLeads >= 1
      ? Math.min(storedTarget, Math.floor(opts.maxLeads))
      : storedTarget;
    var runs = stored.runs && stored.runs.day === day() ? stored.runs : { day: day(), count: 0 };
    var chargedRun = false;
    // A multi-group 2-pass sweep pays 1 daily run on its first hop; continuation hops in the same sweep do not
    // consume extra daily runs or get artificially blocked mid-sweep.
    if (!sweepContinuation) {
      if (runs.count >= MAX_RUNS_PER_DAY) {
        setRun({ state: "done", reason: "limit", posts: 0, leads: 0, pass: passMode, groupName: runGroupName });
        reportRemoteCollectResult(remoteId, "limit", 0, 0, false);
        return;
      }
      runs.count++;
      chargedRun = true;
      chrome.storage.local.set({ runs: runs });
    }
    var read = false;
    var finalReason = "problem", finalPosts = 0, finalLeads = 0;
    clearTimeout(timer);
    runAbort = new AbortController();
    var lastPosts = sentPosts, lastLeads = sentLeads; // only posts sent after Collect was pressed count
    setRun({ state: "running", posts: 0, leads: 0, target: target, pass: passMode, groupName: runGroupName });
    try {
      var result = await window.WaydidiLeads.collect({
        scan: async function () {
          var r = await scan(true, passMode); // a Collect run taps "See more"
          if (!r) return null;
          var out = { posts: sentPosts - lastPosts, leads: sentLeads - lastLeads, visible: r.visible, items: r.items || [] };
          lastPosts = sentPosts; lastLeads = sentLeads;
          return out;
        },
        signal: runAbort.signal,
        maxLeads: target,
        pass: passMode,
        onStep: function (p) { setRun({ state: "running", posts: p.posts, leads: p.leads, target: target, pass: passMode, groupName: runGroupName }); },
      });
      read = Boolean(result.read);
      finalReason = result.reason || "end";
      finalPosts = result.posts || 0;
      finalLeads = result.leads || 0;
      setRun({ state: "done", reason: finalReason, posts: finalPosts, leads: finalLeads, target: target, pass: passMode, groupName: runGroupName, diag: window.WaydidiLeads.diagnose(document), free: chargedRun && !read });
      if (result.read === true && finalReason !== "problem" && finalReason !== "notgroup") await touchCollectGroup("run", finalLeads, runGroupName);
    } catch {
      finalReason = "problem";
      finalPosts = 0;
      finalLeads = 0;
      setRun({ state: "done", reason: "problem", posts: 0, leads: 0, pass: passMode, groupName: runGroupName, free: chargedRun });
    } finally {
      runAbort = null;
      // A run that could not read a single post (unreadable page, sending refused at once, stopped straight away) did not
      // scroll through anyone's posts, so it does not use up one of the day's runs.
      if (chargedRun && !read) await giveRunBack(runs.day);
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
      startRun(message.commandId, {
        pass: message.pass,
        groupName: message.groupName,
        sweepContinuation: message.sweepContinuation === true,
        maxLeads: message.maxLeads,
      });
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
