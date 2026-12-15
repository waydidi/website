// Popup. Wrapped in a function so its names cannot clash with browser globals such as window.stop.
(function () {
  "use strict";
  var enabled = document.getElementById("enabled"), collect = document.getElementById("collect"), stopButton = document.getElementById("stop");
  var target = document.getElementById("target"), targetLabel = document.getElementById("targetLabel"), collectAutoSwitch = document.getElementById("collectAutoSwitch");
  var targetModeLeads = document.getElementById("targetModeLeads"), targetModePosts = document.getElementById("targetModePosts");
  var REASONS = {
    enough: "Done: reached your lead target.",
    looked: "Stopped: looked at 1,000 posts in this run without reaching the target (safety stop).",
    end: "Done: reached the end of the feed (the page stopped loading more posts).",
    time: "Done: the time limit for one run was reached.",
    steps: "Done: the screen limit for one run was reached.",
    unreadable: "Stopped: no post on this page could be read. Facebook may have changed its layout.",
    hidden: "Stopped: this tab stayed hidden too long (over 2 minutes). A quick check elsewhere is fine.",
    left: "Stopped: you left the group.",
    touched: "Stopped: you used the page.",
    stopped: "Stopped.",
    problem: "Stopped: posts could not be sent. See the message above.",
    limit: "No runs left today.",
    notgroup: "Open a Facebook group page first.",
    no_groups: "Add an enabled group to Group rotation first, or open a Facebook group page.",
    rotation_done: "Done: collected all enabled groups.",
    busy: "Another task is already running.",
    paused: "Collection is paused.",
  };

  var DAILY_COLLECT_CAP = 20;
  var SHORT_REASONS = {
    enough: "Reached target",
    looked: "1,000-post cap",
    end: "End of feed",
    time: "Time limit",
    steps: "Scroll limit",
    unreadable: "Posts unreadable",
    hidden: "Tab hidden",
    left: "Left group",
    touched: "Page used",
    stopped: "Stopped",
    problem: "Send error",
    limit: "Daily limit",
    rotation_done: "Completed",
    busy: "Busy",
    paused: "Paused",
  };
  var runGroupsBox = document.getElementById("runGroups");

  function clampCollectTarget(raw) {
    return Math.min(100, Math.max(5, parseInt(raw, 10) || 50));
  }
  function shortReasonLabel(reason) {
    if (!reason) return "Done";
    return SHORT_REASONS[reason] || String(reason);
  }
  function reasonToneClass(reason) {
    if (reason === "enough" || reason === "rotation_done") return " ok";
    if (reason === "limit" || reason === "looked" || reason === "time" || reason === "steps" || reason === "hidden" || reason === "problem" || reason === "unreadable") return " warn";
    return "";
  }
  function renderRunGroups(run, targetMode) {
    if (!runGroupsBox) return;
    runGroupsBox.textContent = "";
    var list = run && run.state === "done" && Array.isArray(run.groupsSummary) ? run.groupsSummary : [];
    if (!list.length) {
      runGroupsBox.hidden = true;
      return;
    }
    var hasTarget = typeof run.target === "number" && run.target > 0;
    var postsMode = targetMode === "posts";
    list.forEach(function (g) {
      if (!g || typeof g !== "object") return;
      var row = el("div", "rg-row");
      var head = el("div", "rg-head");
      var groupName = String(g.name || "Group");
      var nameEl = el("span", "rg-name", groupName);
      nameEl.title = groupName;
      var reasonKey = typeof g.reason === "string" ? g.reason : "";
      var reasonEl = el("span", "rg-reason" + reasonToneClass(reasonKey), shortReasonLabel(reasonKey));
      if (REASONS[reasonKey]) reasonEl.title = REASONS[reasonKey];
      head.appendChild(nameEl);
      head.appendChild(reasonEl);

      var leadsNum = Number(g.leads) || 0;
      var postsNum = Number(g.posts) || 0;
      var metaText = postsMode
        ? postsNum + (hasTarget ? "/" + run.target : "") + " posts · " + leadsNum + " leads"
        : leadsNum + (hasTarget ? "/" + run.target : "") + " leads · " + postsNum + " posts";
      var metaEl = el("div", "rg-meta", metaText);

      row.appendChild(head);
      row.appendChild(metaEl);
      runGroupsBox.appendChild(row);
    });
    runGroupsBox.hidden = !runGroupsBox.childNodes.length;
  }

  var collectDue = document.getElementById("collectDue"), collectAdd = document.getElementById("collectAdd"), collectNext = document.getElementById("collectNext");
  var collectPaste = document.getElementById("collectPaste"), collectPasteAdd = document.getElementById("collectPasteAdd");
  var collectGroupsBox = document.getElementById("collectGroups"), collectNote = document.getElementById("collectNote");
  var replyStart = document.getElementById("replyStart"), replyStop = document.getElementById("replyStop");
  var groupsBox = document.getElementById("groups"), per = document.getElementById("per");
  var quotaBox = document.getElementById("quota"), quotaCount = document.getElementById("quotaCount");
  var quotaBadge = document.getElementById("quotaBadge"), quotaTrack = document.getElementById("quotaTrack"), quotaFill = document.getElementById("quotaFill");
  var modeTelegram = document.getElementById("modeTelegram"), modeDirect = document.getElementById("modeDirect"), modeDesc = document.getElementById("modeDesc");
  var alwaysSend = document.getElementById("alwaysSend"), countdownEl = document.getElementById("countdown");
  var followupStart = document.getElementById("followupStart"), followupStop = document.getElementById("followupStop"), followupStatus = document.getElementById("followupStatus");
  var Plan = window.WaydidiPlan;
  var CollectPlan = window.WaydidiCollectPlan;
  var DEFAULT_DAILY_CAP = 60;
  var MODE_COPY = {
    telegram: {
      desc: "Wait for ส่ง Comment in Telegram (4s delay; pre-approved sends auto)",
      always: "Sends 4 seconds after someone taps ส่ง Comment or pre-approves in Telegram (pre-approved leads send automatically after 4 seconds). Keep this browser open and signed in to the Facebook account that comments.",
    },
    direct: {
      desc: "Review & click Post in Chrome (faster, no 4s wait)",
      always: "Fills the drafted comment in Chrome for direct review and posting (no 4s Telegram wait). Keep this browser open and signed in to the Facebook account that comments.",
    },
  };
  // The group list: saved order and ticks (chrome.storage "replyGroups"), merged with the groups the website says have
  // comments waiting. Changes are saved at once; Start uses what is saved.
  var rows = [], waiting = null, waitingNote = "", running = false, plan = null;
  var replyMode = "telegram", serverQuota = { postedToday: null, dailyCap: null };
  var nextAt = null, countdownTimer = null;
  var collectGroups = [], activeTab = null, autoSwitchOn = false;
  var collectTargetMode = "leads", collectOrderMode = "custom", isCollectingNow = false;
  var switchRun = null, switchTimer = null;

  function normalizeTargetMode(raw) { return raw === "posts" ? "posts" : "leads"; }
  function normalizeOrderMode(raw) { return raw === "stalest" ? "stalest" : "custom"; }

  function drawCollectTargetMode() {
    var postsMode = collectTargetMode === "posts";
    if (targetModeLeads) {
      targetModeLeads.setAttribute("aria-checked", postsMode ? "false" : "true");
      targetModeLeads.disabled = isCollectingNow;
    }
    if (targetModePosts) {
      targetModePosts.setAttribute("aria-checked", postsMode ? "true" : "false");
      targetModePosts.disabled = isCollectingNow;
    }
    if (targetLabel) {
      targetLabel.textContent = postsMode ? "Total posts to collect" : "Lead posts to collect";
    }
  }

  function setCollectTargetMode(next) {
    if (isCollectingNow) return;
    var mode = normalizeTargetMode(next);
    if (mode === collectTargetMode) return;
    collectTargetMode = mode;
    drawCollectTargetMode();
    chrome.storage.local.set({ collectTargetMode: mode });
  }

  if (targetModeLeads && targetModePosts) {
    [targetModeLeads, targetModePosts].forEach(function (btn) {
      btn.addEventListener("click", function () { setCollectTargetMode(btn.getAttribute("data-target-mode")); });
      btn.addEventListener("keydown", function (e) {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        var next = btn === targetModeLeads ? targetModePosts : targetModeLeads;
        setCollectTargetMode(next.getAttribute("data-target-mode"));
        next.focus();
      });
    });
  }

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }

  function cleanTabTitle(title, fallbackKey) {
    var cleaned = String(title || "")
      .replace(/^\(\d+\+?\)\s*/, "")
      .replace(/\s*[|\-–—]\s*Facebook\s*$/i, "")
      .trim();
    return cleaned && !/^facebook$/i.test(cleaned) ? cleaned : fallbackKey;
  }

  function applyCollectGroups(list) {
    collectGroups = CollectPlan ? CollectPlan.orderedCollectGroups(list, collectOrderMode) : [];
    drawCollectRotation();
  }

  function updateCollectButtonLabel() {
    var tabKey = CollectPlan && activeTab && activeTab.url ? CollectPlan.extractGroupKeyFromUrl(activeTab.url) : "";
    var hasEnabledGroup = Boolean(CollectPlan && CollectPlan.nextCollectGroup(collectGroups, { orderMode: collectOrderMode }));
    collect.textContent = !tabKey && autoSwitchOn && hasEnabledGroup ? "Collect rotation" : "Collect from this group";
  }

  function drawCollectRotation() {
    if (!CollectPlan || !collectGroupsBox) return;
    var now = Date.now();
    var ordered = CollectPlan.orderedCollectGroups(collectGroups, collectOrderMode);
    var due = CollectPlan.countDue(ordered, now);
    collectDue.textContent = due + " due";
    collectDue.className = "due-pill" + (due > 0 ? " due" : "");

    var tabKey = activeTab && activeTab.url ? CollectPlan.extractGroupKeyFromUrl(activeTab.url) : "";
    var alreadyAdded = Boolean(tabKey && ordered.some(function (g) { return g.key.toLowerCase() === tabKey.toLowerCase(); }));
    collectAdd.disabled = isCollectingNow || !tabKey || alreadyAdded;
    collectAdd.title = !tabKey ? "Open a Facebook group page first" : alreadyAdded ? "This group is already in rotation" : "Add this Facebook group to rotation";

    if (collectPaste) collectPaste.disabled = isCollectingNow;
    if (collectPasteAdd) collectPasteAdd.disabled = isCollectingNow;

    var next = CollectPlan.nextCollectGroup(ordered, { orderMode: collectOrderMode });
    collectNext.disabled = !next;
    collectNext.title = next
      ? "Open " + next.name + (collectOrderMode === "custom" ? " (next in order)" : " (chronological)")
      : "Add an enabled group below first";
    updateCollectButtonLabel();

    collectGroupsBox.textContent = "";
    if (!ordered.length) {
      var empty = el("div", "hint", "Open a Facebook group and click + Add this group.");
      empty.style.padding = "6px 8px";
      collectGroupsBox.appendChild(empty);
      return;
    }

    var isCustom = collectOrderMode === "custom";
    var enabledOrder = 0;

    ordered.forEach(function (g, idx) {
      var row = el("div", "cg" + (g.enabled ? "" : " off"));
      var box = el("input");
      box.type = "checkbox";
      box.checked = g.enabled;
      box.disabled = isCollectingNow;
      box.setAttribute("aria-label", "Include " + g.name + " in rotation");
      box.addEventListener("change", function () {
        collectNote.textContent = "";
        chrome.runtime.sendMessage({ type: "collect-toggle", key: g.key, enabled: box.checked }, function (res) {
          if (!chrome.runtime.lastError && res && res.ok && Array.isArray(res.groups)) applyCollectGroups(res.groups);
        });
      });
      row.appendChild(box);

      if (isCustom) {
        row.appendChild(el("span", "cg-n", g.enabled ? String(++enabledOrder) : "–"));
      }

      var info = el("div", "cg-info");
      var nameEl = el("span", "cg-name", g.name);
      nameEl.title = g.name;
      var stale = g.enabled && CollectPlan.isStale(g.lastCollectedAt, now);
      var ageText = CollectPlan.formatAge(g.lastCollectedAt, now, g.lastLeads);
      var ageEl = el("span", "cg-age" + (stale ? " stale" : ""), ageText);
      ageEl.title = ageText;
      info.appendChild(nameEl);
      info.appendChild(ageEl);
      row.appendChild(info);

      var actions = el("div", "cg-actions");
      if (isCustom) {
        var upBtn = el("button", "cg-btn cg-move cg-up", "▲");
        upBtn.type = "button";
        upBtn.title = "Move " + g.name + " up";
        upBtn.setAttribute("aria-label", "Move " + g.name + " up");
        upBtn.disabled = isCollectingNow || idx === 0;
        upBtn.addEventListener("click", function () {
          collectNote.textContent = "";
          chrome.runtime.sendMessage({ type: "collect-move", key: g.key, direction: "up" }, function (res) {
            if (!chrome.runtime.lastError && res && res.ok && Array.isArray(res.groups)) applyCollectGroups(res.groups);
          });
        });

        var downBtn = el("button", "cg-btn cg-move cg-down", "▼");
        downBtn.type = "button";
        downBtn.title = "Move " + g.name + " down";
        downBtn.setAttribute("aria-label", "Move " + g.name + " down");
        downBtn.disabled = isCollectingNow || idx === ordered.length - 1;
        downBtn.addEventListener("click", function () {
          collectNote.textContent = "";
          chrome.runtime.sendMessage({ type: "collect-move", key: g.key, direction: "down" }, function (res) {
            if (!chrome.runtime.lastError && res && res.ok && Array.isArray(res.groups)) applyCollectGroups(res.groups);
          });
        });

        actions.appendChild(upBtn);
        actions.appendChild(downBtn);
      }

      var openBtn = el("button", "cg-btn cg-open", "↗");
      openBtn.type = "button";
      openBtn.title = "Open " + g.name;
      openBtn.setAttribute("aria-label", "Open " + g.name);
      openBtn.addEventListener("click", function () {
        collectNote.textContent = "";
        chrome.runtime.sendMessage({ type: "collect-open-group", key: g.key }, function (res) {
          if (!chrome.runtime.lastError && res && !res.ok && res.error) collectNote.textContent = res.error;
        });
      });

      var removeBtn = el("button", "cg-btn cg-remove", "×");
      removeBtn.type = "button";
      removeBtn.title = "Remove " + g.name;
      removeBtn.setAttribute("aria-label", "Remove " + g.name);
      removeBtn.disabled = isCollectingNow;
      removeBtn.addEventListener("click", function () {
        collectNote.textContent = "";
        chrome.runtime.sendMessage({ type: "collect-remove", key: g.key }, function (res) {
          if (!chrome.runtime.lastError && res && res.ok && Array.isArray(res.groups)) applyCollectGroups(res.groups);
        });
      });

      actions.appendChild(openBtn);
      actions.appendChild(removeBtn);
      row.appendChild(actions);
      collectGroupsBox.appendChild(row);
    });
  }

  function loadCollectGroups() {
    if (!CollectPlan) return;
    chrome.runtime.sendMessage({ type: "collect-list" }, function (res) {
      if (!chrome.runtime.lastError && res && res.ok && Array.isArray(res.groups)) {
        if (res.orderMode) collectOrderMode = normalizeOrderMode(res.orderMode);
        if (res.groups.length || !collectGroups.length) applyCollectGroups(res.groups);
      }
    });
  }

  function submitBulkPaste() {
    if (!CollectPlan || !collectPaste || isCollectingNow) return;
    var raw = collectPaste.value;
    collectNote.textContent = "";
    chrome.runtime.sendMessage({ type: "collect-add-bulk", input: raw }, function (res) {
      if (chrome.runtime.lastError || !res) return;
      if (Array.isArray(res.groups)) applyCollectGroups(res.groups);
      if (!res.ok) {
        collectNote.textContent = res.error || "Could not add group URLs.";
        return;
      }
      var added = typeof res.addedCount === "number" ? res.addedCount : 0;
      var dupes = typeof res.skippedDuplicates === "number" ? res.skippedDuplicates : 0;
      var invalid = typeof res.invalidCount === "number" ? res.invalidCount : 0;
      var truncated = typeof res.truncatedCount === "number" ? res.truncatedCount : 0;
      if (added > 0) collectPaste.value = "";
      if (res.error && added === 0) {
        collectNote.textContent = res.error;
        return;
      }
      var parts = [];
      parts.push(added > 0 ? "Added " + added + " " + (added === 1 ? "group" : "groups") : "No new groups added");
      if (dupes > 0) parts.push(dupes + " " + (dupes === 1 ? "duplicate" : "duplicates") + " skipped");
      if (invalid > 0) parts.push(invalid + " invalid");
      if (truncated > 0) parts.push(truncated + " over limit");
      collectNote.textContent = parts.join(" · ");
    });
  }

  if (collectPasteAdd) {
    collectPasteAdd.addEventListener("click", submitBulkPaste);
  }
  if (collectPaste) {
    collectPaste.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        submitBulkPaste();
      }
    });
  }

  function refreshActiveTab() {
    if (!CollectPlan) return;
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      activeTab = (tabs && tabs[0]) || null;
      drawCollectRotation();
    });
  }

  if (collectAdd) {
    collectAdd.addEventListener("click", function () {
      if (!CollectPlan || !activeTab || !activeTab.url) return;
      var key = CollectPlan.extractGroupKeyFromUrl(activeTab.url);
      if (!key) return;
      var name = cleanTabTitle(activeTab.title, key);
      collectNote.textContent = "";
      chrome.runtime.sendMessage({ type: "collect-add", key: key, name: name }, function (res) {
        if (chrome.runtime.lastError || !res) return;
        if (!res.ok && res.error) collectNote.textContent = res.error;
        if (Array.isArray(res.groups)) applyCollectGroups(res.groups);
      });
    });
  }

  if (collectNext) {
    collectNext.addEventListener("click", function () {
      collectNote.textContent = "";
      chrome.runtime.sendMessage({ type: "collect-open-next" }, function (res) {
        if (!chrome.runtime.lastError && res && !res.ok && res.error) collectNote.textContent = res.error;
      });
    });
  }

  function normalizeMode(raw) { return raw === "direct" ? "direct" : "telegram"; }
  function drawMode() {
    var direct = replyMode === "direct";
    modeTelegram.setAttribute("aria-checked", direct ? "false" : "true");
    modeDirect.setAttribute("aria-checked", direct ? "true" : "false");
    modeTelegram.disabled = running;
    modeDirect.disabled = running;
    modeDesc.textContent = MODE_COPY[replyMode].desc;
    alwaysSend.textContent = MODE_COPY[replyMode].always;
  }
  function setMode(next) {
    if (running) return;
    var mode = normalizeMode(next);
    if (mode === replyMode) return;
    replyMode = mode;
    drawMode();
    chrome.storage.local.set({ replyMode: mode });
  }
  [modeTelegram, modeDirect].forEach(function (btn) {
    btn.addEventListener("click", function () { setMode(btn.getAttribute("data-mode")); });
    btn.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      var next = btn === modeTelegram ? modeDirect : modeTelegram;
      setMode(next.getAttribute("data-mode"));
      next.focus();
    });
  });

  function drawQuota(r, today) {
    var cap = typeof r.dailyCap === "number" && r.dailyCap > 0 ? r.dailyCap
      : typeof serverQuota.dailyCap === "number" && serverQuota.dailyCap > 0 ? serverQuota.dailyCap
      : DEFAULT_DAILY_CAP;
    var posted = typeof r.postedToday === "number" ? Math.max(0, r.postedToday)
      : typeof serverQuota.postedToday === "number" ? Math.max(0, serverQuota.postedToday)
      : r.day === today && typeof r.posted === "number" ? Math.max(0, r.posted)
      : 0;
    var pct = Math.min(100, Math.round((posted / cap) * 100));
    var reached = posted >= cap;
    quotaCount.textContent = posted + " / " + cap;
    quotaFill.style.width = pct + "%";
    quotaTrack.setAttribute("aria-valuemax", String(cap));
    quotaTrack.setAttribute("aria-valuenow", String(posted));
    quotaBadge.hidden = !reached;
    quotaBox.className = "quota" + (reached ? " reached" : "");
  }

  function stopCountdown() {
    if (countdownTimer !== null) { clearInterval(countdownTimer); countdownTimer = null; }
  }
  function formatCountdown(ms) {
    var sec = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m > 0 ? "Next comment in " + m + "m " + String(s).padStart(2, "0") + "s" : "Next comment in " + s + "s";
  }
  function updateCountdown() {
    if (!running || !nextAt || nextAt <= Date.now()) {
      stopCountdown();
      countdownEl.hidden = true;
      countdownEl.textContent = "";
      return;
    }
    countdownEl.hidden = false;
    countdownEl.textContent = formatCountdown(nextAt - Date.now());
  }
  function syncCountdown(active, ts) {
    nextAt = active && typeof ts === "number" && ts > Date.now() ? ts : null;
    updateCountdown();
    if (nextAt && countdownTimer === null) countdownTimer = setInterval(updateCountdown, 1000);
  }
  window.addEventListener("pagehide", stopCountdown);

  function saveGroups(then) {
    chrome.storage.local.set({ replyGroups: { groups: rows.map(function (g) { return { key: g.key, name: g.name, on: g.on, keys: g.keys }; }), per: Plan.perOf(per.value) } }, then);
  }
  function drawGroups() {
    groupsBox.textContent = "";
    if (!rows.length) { groupsBox.appendChild(el("div", "hint", waitingNote || (waiting ? "No drafted comments are waiting in any group." : "Loading…"))).style.padding = "6px 8px"; return; }
    var now = running && plan ? Plan.current(plan) : null, n = 0;
    var ticked = rows.filter(function (g) { return g.on; }), nowAt = now ? ticked.findIndex(function (g) { return g.key === now.key; }) : -1;
    var next = nowAt >= 0 && ticked.length > 1 ? ticked[(nowAt + 1) % ticked.length] : null;
    rows.forEach(function (g, i) {
      var row = el("label", "g" + (g.on ? "" : " off") + (now && now.key === g.key ? " now" : ""));
      var box = el("input"); box.type = "checkbox"; box.checked = g.on; box.disabled = running;
      box.addEventListener("change", function () { g.on = box.checked; saveGroups(); drawGroups(); });
      row.appendChild(box);
      row.appendChild(el("span", "n", g.on ? String(++n) : "–"));
      var name = el("span", "name", g.name);
      var left = g.waiting + " waiting";
      var sub = now && now.key === g.key ? "▶ Now · " + plan.count + " of " + plan.per + " posted" : next && next.key === g.key ? "Next · " + left : g.on ? left : left + " · not in this run";
      var meta = el("small");
      meta.appendChild(el("span", "", sub));
      if (typeof g.hot === "number" && g.hot > 0) {
        meta.appendChild(el("span", "hot-pill", "⚡ " + g.hot + " hot"));
      }
      name.appendChild(meta);
      row.appendChild(name);
      if (!running) {
        [["▲", -1], ["▼", 1]].forEach(function (m) {
          var b = el("button", "move", m[0]); b.type = "button"; b.title = m[1] < 0 ? "Earlier" : "Later";
          b.disabled = i + m[1] < 0 || i + m[1] >= rows.length;
          b.addEventListener("click", function (e) { e.preventDefault(); var j = i + m[1], t = rows[i]; rows[i] = rows[j]; rows[j] = t; saveGroups(); drawGroups(); });
          row.appendChild(b);
        });
      }
      groupsBox.appendChild(row);
    });
  }
  function loadGroups() {
    chrome.runtime.sendMessage({ type: "reply-groups" }, function (res) {
      if (chrome.runtime.lastError || !res) { waiting = []; waitingNote = "Could not load the groups. Reload the extension in chrome://extensions."; }
      else if (!res.ok) { waiting = []; waitingNote = res.message; }
      else {
        waiting = res.groups; waitingNote = "";
        if (typeof res.postedToday === "number") serverQuota.postedToday = res.postedToday;
        if (typeof res.dailyCap === "number") serverQuota.dailyCap = res.dailyCap;
      }
      chrome.storage.local.get({ replyGroups: {} }, function (s) {
        rows = Plan.mergeGroups((s.replyGroups || {}).groups, waiting);
        drawGroups();
        renderReply();
      });
    });
  }
  per.addEventListener("change", function () { per.value = Plan.perOf(per.value); saveGroups(); });

  function renderReply() {
    chrome.storage.local.get({ replyRun: {}, replyGroups: {}, replyMode: "telegram" }, function (s) {
      var r = s.replyRun || {}, d = new Date(), two = function (x) { return String(x).padStart(2, "0"); };
      var today = d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate());
      running = Boolean(r.active); plan = r.plan && r.plan.groups && r.plan.groups.length ? r.plan : null;
      replyMode = normalizeMode(s.replyMode);
      replyStart.hidden = running; replyStop.hidden = !running;
      per.disabled = running;
      if (document.activeElement !== per) per.value = Plan.perOf((s.replyGroups || {}).per);
      document.getElementById("reply").textContent = (r.message || "") + (r.day === today && r.posted ? " Posted today through the queue: " + r.posted + "." : "");
      drawQuota(r, today);
      drawMode();
      syncCountdown(running, r.nextAt);
      drawGroups();
    });
  }
  replyStart.addEventListener("click", function () {
    if (rows.length && !rows.some(function (g) { return g.on; })) { document.getElementById("reply").textContent = "Tick at least one group first."; return; }
    saveGroups(function () { chrome.runtime.sendMessage({ type: "reply-start" }); });
  });
  loadGroups();
  replyStop.addEventListener("click", function () { chrome.runtime.sendMessage({ type: "reply-stop" }); });

  if (followupStart) {
    followupStart.addEventListener("click", function () { chrome.runtime.sendMessage({ type: "followup-start" }); });
  }
  if (followupStop) {
    followupStop.addEventListener("click", function () { chrome.runtime.sendMessage({ type: "followup-stop" }); });
  }

  function renderFollowup(f) {
    var run = f || {};
    var active = Boolean(run.active);
    if (followupStart) followupStart.hidden = active;
    if (followupStop) followupStop.hidden = !active;
    if (followupStatus) {
      followupStatus.textContent = run.message || "";
      followupStatus.className = "followup-status" + (active ? " active" : "");
    }
  }

  function stopSwitchCountdown() {
    if (switchTimer !== null) { clearInterval(switchTimer); switchTimer = null; }
  }
  function formatSwitchText(r) {
    var sec = typeof r.nextAt === "number" ? Math.max(0, Math.ceil((r.nextAt - Date.now()) / 1000)) : 0;
    var groupNum = typeof r.groupIndex === "number" && r.groupIndex > 0 ? r.groupIndex : 1;
    var nextName = r.nextGroupName ? String(r.nextGroupName) : "next group";
    return "Group " + groupNum + " done · Switching to " + nextName + " in " + sec + "s…";
  }
  function updateSwitchCountdown() {
    if (!switchRun || switchRun.state !== "switching" || Date.now() - switchRun.at >= 5 * 60000) {
      stopSwitchCountdown();
      return;
    }
    document.getElementById("run").textContent = formatSwitchText(switchRun);
  }
  function syncSwitchCountdown(active, r) {
    if (!active || !r) {
      switchRun = null;
      stopSwitchCountdown();
      return;
    }
    switchRun = r;
    updateSwitchCountdown();
    if (switchTimer === null) switchTimer = setInterval(updateSwitchCountdown, 1000);
  }
  window.addEventListener("pagehide", stopSwitchCountdown);

  function render() {
    renderReply();
    chrome.storage.local.get({ enabled: true, problem: "", stats: {}, run: null, target: 50, collectTargetMode: "leads", collectOrderMode: "custom", collectAutoSwitch: false, collectGroups: null, followupRun: {} }, function (s) {
      enabled.checked = s.enabled;
      if (document.activeElement !== target) target.value = s.target;
      collectTargetMode = normalizeTargetMode(s.collectTargetMode);
      collectOrderMode = normalizeOrderMode(s.collectOrderMode);
      autoSwitchOn = Boolean(s.collectAutoSwitch);
      if (collectAutoSwitch) collectAutoSwitch.checked = autoSwitchOn;
      document.getElementById("problem").textContent = s.problem || "";
      var n = s.stats || {};
      var d = new Date(), two = function (x) { return String(x).padStart(2, "0"); };
      var today = d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate());
      document.getElementById("stats").textContent = n.day === today
        ? "Today: " + (n.accepted - n.skipped) + " new posts sent, " + n.skipped + " ignored (not a request, an advert or a long stay), " + n.duplicates + " already known."
        : "Nothing sent yet today.";
      var run = s.run;
      var isFreshRun = Boolean(run && typeof run.at === "number" && Date.now() - run.at < 5 * 60000);
      var isSwitching = Boolean(isFreshRun && run.state === "switching");
      var isCollecting = Boolean(isFreshRun && (run.state === "running" || run.state === "switching"));
      isCollectingNow = isCollecting;
      collect.hidden = isCollecting; stopButton.hidden = !isCollecting;
      target.disabled = isCollecting;
      if (collectAutoSwitch) collectAutoSwitch.disabled = isCollecting;
      drawCollectTargetMode();
      if (isSwitching) {
        syncSwitchCountdown(true, run);
        renderRunGroups(null, collectTargetMode);
      } else {
        syncSwitchCountdown(false, null);
        var runTargetMode = normalizeTargetMode((run && run.targetMode) || collectTargetMode);
        // Leads are posts the website's free filter keeps; the rest of the posts looked at were ignored.
        // While running: "7 of 50 leads" (or "18 of 50 posts · 4 leads" in posts mode).
        var progress = "";
        if (run) {
          if (runTargetMode === "posts") {
            progress = isCollecting
              ? run.posts + (run.target ? " of " + run.target : "") + " posts · " + run.leads + " leads"
              : run.posts + " posts" + (run.target ? " (target " + run.target + ")" : "") + " · " + run.leads + " leads";
          } else {
            var leadText = isCollecting
              ? run.leads + (run.target ? " of " + run.target : "") + " leads"
              : run.leads + " leads" + (run.target ? " (target " + run.target + ")" : "");
            progress = leadText + " · " + run.posts + " posts looked at · " + Math.max(0, run.posts - run.leads) + " ignored";
          }
        }
        var text = "";
        if (run) {
          if (isCollecting) {
            text = "Collecting… " + progress;
          } else if (typeof run.groupsCount === "number" && run.groupsCount >= 2) {
            text = "Done: collected " + run.groupsCount + " groups (" + run.leads + " leads · " + run.posts + " posts looked at).";
            if (run.reason === "limit") text += " Daily limit reached.";
            else if (run.reason && run.reason !== "rotation_done" && run.reason !== "enough" && run.reason !== "end" && REASONS[run.reason]) text += " " + REASONS[run.reason];
          } else {
            var doneLabel = runTargetMode === "posts" && run.reason === "enough"
              ? "Done: reached your post target."
              : (REASONS[run.reason] || "Done.");
            text = doneLabel + (run.posts ? " " + progress + "." : "");
          }
        }
        if (run && !isCollecting && run.free) text += " This run did not count towards today's " + DAILY_COLLECT_CAP + ".";
        if (run && !isCollecting && run.diag && (run.reason === "unreadable" || run.reason === "end") && run.posts === 0) {
          text += " On the page: " + run.diag.articles + " posts, " + run.diag.withLink + " with a post link, " + run.diag.withText + " with text" +
            (run.diag.hidden !== undefined ? ", " + run.diag.hidden + " hidden links, " + run.diag.tried + " tries, " + run.diag.pageData + " found in page data" : "") + ".";
        }
        document.getElementById("run").textContent = text;
        renderRunGroups(!isCollecting ? run : null, runTargetMode);
      }
      if (Array.isArray(s.collectGroups)) applyCollectGroups(s.collectGroups);
      else drawCollectRotation();
      renderFollowup(s.followupRun);
    });
  }

  target.addEventListener("change", function () {
    var value = clampCollectTarget(target.value);
    target.value = String(value);
    chrome.storage.local.set({ target: value });
  });
  if (collectAutoSwitch) {
    collectAutoSwitch.addEventListener("change", function () {
      autoSwitchOn = collectAutoSwitch.checked;
      updateCollectButtonLabel();
      chrome.storage.local.set({ collectAutoSwitch: autoSwitchOn });
    });
  }
  enabled.addEventListener("change", function () { chrome.storage.local.set({ enabled: enabled.checked }); });
  document.getElementById("settings").addEventListener("click", function () { chrome.runtime.openOptionsPage(); });

  var FB_URL = /^https:\/\/(?:www|web)\.facebook\.com\//;
  // Any tab left open from before the extension's last reload has no content script (reloading kills the old one),
  // so the first message to it fails. When that happens on a Facebook tab, the scripts are injected again on the
  // spot (host_permissions in the manifest cover facebook.com, so this needs no click gesture) and the message is
  // retried once; content.js and page-world.js each guard against running twice.
  function withTab(onReady) {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      var tab = tabs && tabs[0];
      if (!tab || !tab.id) return onReady(null);
      onReady(tab);
    });
  }
  function reinject(tab, then) {
    if (!FB_URL.test(tab.url || "")) return then(false);
    chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["extractor.js", "runner.js", "collect-plan.js", "content.js"] }, function () {
      if (chrome.runtime.lastError) return then(false);
      chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["page-world.js"], world: "MAIN" }, function () {
        then(!chrome.runtime.lastError);
      });
    });
  }
  function sendToTab(tab, message, callback) {
    chrome.tabs.sendMessage(tab.id, message, function (res) {
      if (!chrome.runtime.lastError) return callback(res);
      reinject(tab, function (ok) {
        if (!ok) return callback(undefined, true);
        chrome.tabs.sendMessage(tab.id, message, function (res2) { callback(res2, Boolean(chrome.runtime.lastError)); });
      });
    });
  }

  // The outline has no words, names or ids: only the page's structure and link shapes, so it is safe to paste in a chat.
  document.getElementById("sample").addEventListener("click", function () {
    var note = document.getElementById("sampleNote");
    withTab(function (tab) {
      if (!tab) return;
      sendToTab(tab, { type: "sample" }, function (res, failed) {
        if (failed || !res || !res.sample) { note.textContent = "Open a Facebook group page first."; return; }
        navigator.clipboard.writeText(res.sample).then(
          function () { note.textContent = "Copied (no words, names or ids). Paste it to the developer."; },
          function () { note.textContent = "Could not copy. Try again."; });
      });
    });
  });
  collect.addEventListener("click", function () {
    var targetValue = clampCollectTarget(target.value);
    var mode = normalizeTargetMode(targetModePosts && targetModePosts.getAttribute("aria-checked") === "true" ? "posts" : collectTargetMode);
    target.value = String(targetValue);
    collectTargetMode = mode;
    chrome.storage.local.set({ target: targetValue, collectTargetMode: mode });
    chrome.runtime.sendMessage({ type: "collect-start", target: targetValue, targetMode: mode });
  });
  stopButton.addEventListener("click", function () { chrome.runtime.sendMessage({ type: "collect-stop" }); });
  chrome.storage.onChanged.addListener(render);
  loadCollectGroups();
  refreshActiveTab();
  render();
})();
