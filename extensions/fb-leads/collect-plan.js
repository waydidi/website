// Guided group rotation for Collect (pure, no Chrome calls, so it is unit-tested on its own).
// Enforces strict Facebook group key and URL validation so navigation can never be redirected off-origin or traverse paths.
(function (root) {
  "use strict";

  var MAX_COLLECT_GROUPS = 50;
  var MAX_SWEEP_GROUPS = 10;
  var MAX_SWEEP_HOPS = 20;
  var PASS_TODAY = "today";
  var PASS_PREVIOUS = "previous";
  var PASS_ALL = "all";
  var MAX_GROUP_NAME = 120;
  var STALE_MS = 12 * 3600000;
  var GROUP_KEY_RE = /^[A-Za-z0-9._-]{1,100}$/;
  var RESERVED_GROUPS = /^(?:feed|discover|joins|search|create|notifications|requests|settings|about)$/i;
  var FOLLOWUP_POST_URL_RE = /^https:\/\/www\.facebook\.com\/groups\/([A-Za-z0-9._-]{1,100})\/posts\/(\d{5,25}|pfbid[A-Za-z0-9]{10,100})\/$/;

  function validGroupKey(raw) {
    if (typeof raw !== "string") return "";
    var key = raw.trim();
    if (!GROUP_KEY_RE.test(key)) return "";
    if (key === "." || key === ".." || key.indexOf("..") !== -1) return "";
    if (RESERVED_GROUPS.test(key)) return "";
    return key;
  }

  function cleanGroupName(raw, fallbackKey) {
    var s = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, MAX_GROUP_NAME).trim() : "";
    return s || fallbackKey;
  }

  function buildCollectGroupUrl(rawKey) {
    var key = validGroupKey(rawKey);
    if (!key) return null;
    return "https://www.facebook.com/groups/" + encodeURIComponent(key) + "/?sorting_setting=CHRONOLOGICAL";
  }

  function isChronologicalGroupUrl(rawUrl) {
    if (typeof rawUrl !== "string" || rawUrl.length > 2000) return false;
    var u;
    try { u = new URL(rawUrl); } catch { return false; }
    if (u.protocol !== "https:" || (u.hostname !== "www.facebook.com" && u.hostname !== "web.facebook.com")) return false;
    var parts = u.pathname.split("/").filter(Boolean);
    if (parts.length !== 2 || parts[0] !== "groups" || !validGroupKey(parts[1])) return false;
    return u.searchParams.get("sorting_setting") === "CHRONOLOGICAL";
  }

  function extractGroupKeyFromUrl(rawUrl) {
    if (typeof rawUrl !== "string" || rawUrl.length > 2000) return "";
    var u;
    try { u = new URL(rawUrl); } catch { return ""; }
    if (u.protocol !== "https:" || (u.hostname !== "www.facebook.com" && u.hostname !== "web.facebook.com")) return "";
    var parts = u.pathname.split("/").filter(Boolean);
    if (parts[0] !== "groups" || !parts[1]) return "";
    return validGroupKey(parts[1]);
  }

  function validFollowupPostUrl(rawUrl) {
    if (typeof rawUrl !== "string" || rawUrl.length > 2000) return null;
    var clean = rawUrl.split("#")[0];
    var m = FOLLOWUP_POST_URL_RE.exec(clean);
    if (!m || !validGroupKey(m[1])) return null;
    return clean;
  }

  function canonicalPostUrl(rawUrl) {
    if (typeof rawUrl !== "string" || rawUrl.length > 2000) return null;
    var u;
    try { u = new URL(rawUrl); } catch { return null; }
    if (u.protocol !== "https:" || (u.hostname !== "www.facebook.com" && u.hostname !== "web.facebook.com" && u.hostname !== "m.facebook.com")) return null;
    var parts = u.pathname.split("/").filter(Boolean);
    if (parts[0] !== "groups" || !parts[1]) return null;
    var key = validGroupKey(parts[1]);
    if (!key) return null;
    var postKey = "";
    if ((parts[2] === "posts" || parts[2] === "permalink") && parts[3]) postKey = parts[3];
    else {
      var multi = u.searchParams.get("multi_permalinks");
      if (multi) postKey = multi.split(",")[0].trim();
    }
    if (!/^(?:\d{5,25}|pfbid[A-Za-z0-9]{10,100})$/.test(postKey)) return null;
    return "https://www.facebook.com/groups/" + key + "/posts/" + postKey + "/";
  }

  function sanitizeCollectGroups(list) {
    if (!Array.isArray(list)) return [];
    var out = [], seen = {};
    for (var i = 0; i < list.length && out.length < MAX_COLLECT_GROUPS; i++) {
      var g = list[i];
      if (!g || typeof g !== "object") continue;
      var key = validGroupKey(g.key);
      if (!key) continue;
      var lk = key.toLowerCase();
      if (seen[lk]) continue;
      seen[lk] = true;
      var ts = typeof g.lastCollectedAt === "number" && Number.isFinite(g.lastCollectedAt) && g.lastCollectedAt >= 0 ? g.lastCollectedAt : null;
      var leads = typeof g.lastLeads === "number" && Number.isFinite(g.lastLeads) && g.lastLeads > 0 ? Math.floor(g.lastLeads) : 0;
      out.push({
        key: key,
        name: cleanGroupName(g.name, key),
        lastCollectedAt: ts,
        lastLeads: leads,
        enabled: g.enabled !== false,
      });
    }
    return out;
  }

  /** Deterministic display order: enabled -> Never collected -> stalest timestamp -> name -> key. */
  function sortCollectGroups(groups) {
    return sanitizeCollectGroups(groups).sort(function (a, b) {
      if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
      var aNever = a.lastCollectedAt === null, bNever = b.lastCollectedAt === null;
      if (aNever !== bNever) return aNever ? -1 : 1;
      if (!aNever && a.lastCollectedAt !== b.lastCollectedAt) return a.lastCollectedAt - b.lastCollectedAt;
      return a.name.localeCompare(b.name) || a.key.localeCompare(b.key);
    });
  }

  function nextCollectGroupExcluding(groups, excludedKeys) {
    var skip = {};
    if (Array.isArray(excludedKeys)) {
      for (var i = 0; i < excludedKeys.length; i++) {
        var k = validGroupKey(excludedKeys[i]);
        if (k) skip[k.toLowerCase()] = true;
      }
    }
    var eligible = sanitizeCollectGroups(groups).filter(function (g) {
      return g.enabled && !skip[g.key.toLowerCase()];
    });
    if (!eligible.length) return null;
    return sortCollectGroups(eligible)[0] || null;
  }

  function nextCollectGroup(groups) {
    return nextCollectGroupExcluding(groups, null);
  }

  function shouldUseTwoPass(groups, activeKey, autoSwitch) {
    if (!autoSwitch) return false;
    var clean = sanitizeCollectGroups(groups), unique = {}, count = 0;
    for (var i = 0; i < clean.length; i++) {
      if (!clean[i].enabled) continue;
      var k = clean[i].key.toLowerCase();
      if (!unique[k]) { unique[k] = true; count++; }
    }
    var ak = validGroupKey(activeKey);
    if (ak && !unique[ak.toLowerCase()]) { unique[ak.toLowerCase()] = true; count++; }
    return count >= 2;
  }

  function normalizeKeyList(list) {
    var out = [], seen = {};
    if (!Array.isArray(list)) return out;
    for (var i = 0; i < list.length; i++) {
      var k = validGroupKey(list[i]);
      if (!k) continue;
      var lk = k.toLowerCase();
      if (!seen[lk]) { seen[lk] = true; out.push(k); }
    }
    return out;
  }

  /**
   * Pure two-pass multi-group sweep planner:
   * Pass 1 ("today") sweeps every enabled group first for today's new posts.
   * Pass 2 ("previous") rolls through groups that stopped Pass 1 with "today_done" to collect previous-day posts.
   */
  function nextTwoPassStep(groups, state) {
    var clean = sanitizeCollectGroups(groups);
    var st = state || {};
    var maxGroups = typeof st.maxGroups === "number" && Number.isFinite(st.maxGroups) && st.maxGroups > 0
      ? Math.floor(st.maxGroups)
      : MAX_SWEEP_GROUPS;
    var pass = st.pass === PASS_TODAY || st.pass === PASS_PREVIOUS || st.pass === PASS_ALL ? st.pass : PASS_TODAY;
    var pass1Visited = normalizeKeyList(st.pass1Visited);
    var previousQueue = normalizeKeyList(st.previousQueue);
    var pass2Visited = normalizeKeyList(st.pass2Visited);
    var pass2Set = {};
    for (var i = 0; i < pass2Visited.length; i++) pass2Set[pass2Visited[i].toLowerCase()] = true;

    var byKey = {};
    for (var j = 0; j < clean.length; j++) byKey[clean[j].key.toLowerCase()] = clean[j];

    function pickNextPrevious() {
      for (var p = 0; p < previousQueue.length; p++) {
        var qKey = previousQueue[p], lk = qKey.toLowerCase();
        if (pass2Set[lk]) continue;
        var g = byKey[lk];
        if (g && !g.enabled) continue;
        return {
          pass: PASS_PREVIOUS,
          group: g || { key: qKey, name: qKey, lastCollectedAt: null, lastLeads: 0, enabled: true },
        };
      }
      return null;
    }

    if (pass === PASS_TODAY) {
      if (pass1Visited.length < maxGroups) {
        var nextToday = nextCollectGroupExcluding(clean, pass1Visited);
        if (nextToday) return { pass: PASS_TODAY, group: nextToday };
      }
      return pickNextPrevious();
    }
    if (pass === PASS_PREVIOUS) return pickNextPrevious();
    if (pass1Visited.length < maxGroups) {
      var nextAll = nextCollectGroupExcluding(clean, pass1Visited);
      if (nextAll) return { pass: PASS_ALL, group: nextAll };
    }
    return null;
  }

  function isStale(lastCollectedAt, now) {
    if (lastCollectedAt == null) return true;
    var ref = typeof now === "number" && Number.isFinite(now) ? now : Date.now();
    return Math.max(0, ref - lastCollectedAt) >= STALE_MS;
  }

  function countDue(groups, now) {
    var clean = sanitizeCollectGroups(groups), count = 0;
    for (var i = 0; i < clean.length; i++) {
      if (clean[i].enabled && isStale(clean[i].lastCollectedAt, now)) count++;
    }
    return count;
  }

  function formatAge(lastCollectedAt, now, lastLeads) {
    if (lastCollectedAt == null) return "Never collected";
    var ref = typeof now === "number" && Number.isFinite(now) ? now : Date.now();
    var elapsed = Math.max(0, ref - lastCollectedAt);
    var label;
    if (elapsed < 60000) label = "Last collected: just now";
    else if (elapsed < 3600000) label = "Last collected: " + Math.floor(elapsed / 60000) + "m ago";
    else if (elapsed < 86400000) label = "Last collected: " + Math.floor(elapsed / 3600000) + "h ago";
    else label = "Last collected: " + Math.floor(elapsed / 86400000) + "d ago";
    var leads = typeof lastLeads === "number" && Number.isFinite(lastLeads) && lastLeads > 0 ? Math.floor(lastLeads) : 0;
    return leads > 0 ? label + " · " + leads + " leads" : label;
  }

  function upsertCollectGroup(list, opts) {
    var clean = sanitizeCollectGroups(list);
    var key = validGroupKey(opts && opts.key);
    if (!key) return { groups: clean, changed: false };
    var now = typeof opts.now === "number" && Number.isFinite(opts.now) ? opts.now : Date.now();
    var leads = typeof opts.leads === "number" && Number.isFinite(opts.leads) && opts.leads > 0 ? Math.floor(opts.leads) : 0;
    var lk = key.toLowerCase();
    for (var i = 0; i < clean.length; i++) {
      if (clean[i].key.toLowerCase() === lk) {
        var nextName = opts.name && String(opts.name).trim() ? cleanGroupName(opts.name, clean[i].name) : clean[i].name;
        clean[i] = Object.assign({}, clean[i], { name: nextName, lastCollectedAt: now, lastLeads: leads });
        return { groups: clean, changed: true };
      }
    }
    if (clean.length >= MAX_COLLECT_GROUPS) return { groups: clean, changed: false };
    clean.push({ key: key, name: cleanGroupName(opts.name, key), lastCollectedAt: now, lastLeads: leads, enabled: true });
    return { groups: clean, changed: true };
  }

  function touchExistingCollectGroup(list, opts) {
    var clean = sanitizeCollectGroups(list);
    var key = validGroupKey(opts && opts.key);
    if (!key) return { groups: clean, changed: false };
    var now = typeof opts.now === "number" && Number.isFinite(opts.now) ? opts.now : Date.now();
    var leads = typeof opts.leads === "number" && Number.isFinite(opts.leads) && opts.leads > 0 ? Math.floor(opts.leads) : 0;
    var lk = key.toLowerCase();
    for (var i = 0; i < clean.length; i++) {
      if (clean[i].key.toLowerCase() === lk) {
        var nextName = opts.name && String(opts.name).trim() ? cleanGroupName(opts.name, clean[i].name) : clean[i].name;
        clean[i] = Object.assign({}, clean[i], {
          name: nextName,
          lastCollectedAt: now,
          lastLeads: leads > 0 ? leads : clean[i].lastLeads,
        });
        return { groups: clean, changed: true };
      }
    }
    return { groups: clean, changed: false };
  }

  function addCollectGroup(list, opts) {
    var clean = sanitizeCollectGroups(list);
    var key = validGroupKey(opts && opts.key);
    if (!key) return { groups: clean, added: false, error: "Invalid group." };
    var lk = key.toLowerCase();
    for (var i = 0; i < clean.length; i++) {
      if (clean[i].key.toLowerCase() === lk) return { groups: clean, added: false };
    }
    if (clean.length >= MAX_COLLECT_GROUPS) return { groups: clean, added: false, error: "Limit reached (50 groups)." };
    clean.push({ key: key, name: cleanGroupName(opts && opts.name, key), lastCollectedAt: null, lastLeads: 0, enabled: true });
    return { groups: clean, added: true };
  }

  function toggleCollectGroup(list, rawKey, enabled) {
    var clean = sanitizeCollectGroups(list);
    var key = validGroupKey(rawKey);
    if (!key) return { groups: clean, changed: false };
    var lk = key.toLowerCase();
    for (var i = 0; i < clean.length; i++) {
      if (clean[i].key.toLowerCase() === lk) {
        clean[i] = Object.assign({}, clean[i], { enabled: Boolean(enabled) });
        return { groups: clean, changed: true };
      }
    }
    return { groups: clean, changed: false };
  }

  function removeCollectGroup(list, rawKey) {
    var clean = sanitizeCollectGroups(list);
    var key = validGroupKey(rawKey);
    if (!key) return { groups: clean, changed: false };
    var lk = key.toLowerCase();
    var next = clean.filter(function (g) { return g.key.toLowerCase() !== lk; });
    return { groups: next, changed: next.length !== clean.length };
  }

  root.WaydidiCollectPlan = {
    MAX_COLLECT_GROUPS: MAX_COLLECT_GROUPS,
    MAX_SWEEP_GROUPS: MAX_SWEEP_GROUPS,
    MAX_SWEEP_HOPS: MAX_SWEEP_HOPS,
    PASS_TODAY: PASS_TODAY,
    PASS_PREVIOUS: PASS_PREVIOUS,
    PASS_ALL: PASS_ALL,
    STALE_MS: STALE_MS,
    validGroupKey: validGroupKey,
    cleanGroupName: cleanGroupName,
    buildCollectGroupUrl: buildCollectGroupUrl,
    isChronologicalGroupUrl: isChronologicalGroupUrl,
    extractGroupKeyFromUrl: extractGroupKeyFromUrl,
    validFollowupPostUrl: validFollowupPostUrl,
    canonicalPostUrl: canonicalPostUrl,
    sanitizeCollectGroups: sanitizeCollectGroups,
    sortCollectGroups: sortCollectGroups,
    nextCollectGroup: nextCollectGroup,
    nextCollectGroupExcluding: nextCollectGroupExcluding,
    shouldUseTwoPass: shouldUseTwoPass,
    nextTwoPassStep: nextTwoPassStep,
    isStale: isStale,
    countDue: countDue,
    formatAge: formatAge,
    upsertCollectGroup: upsertCollectGroup,
    touchExistingCollectGroup: touchExistingCollectGroup,
    addCollectGroup: addCollectGroup,
    toggleCollectGroup: toggleCollectGroup,
    removeCollectGroup: removeCollectGroup,
  };
})(typeof self !== "undefined" ? self : typeof window !== "undefined" ? window : globalThis);
