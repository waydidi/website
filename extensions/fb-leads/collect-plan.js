// Guided group rotation for Collect (pure, no Chrome calls, so it is unit-tested on its own).
// Enforces strict Facebook group key and URL validation so navigation can never be redirected off-origin or traverse paths.
(function (root) {
  "use strict";

  var MAX_COLLECT_GROUPS = 50;
  var MAX_GROUP_NAME = 120;
  var STALE_MS = 12 * 3600000;
  var GROUP_KEY_RE = /^[A-Za-z0-9._-]{1,100}$/;
  var RESERVED_GROUPS = /^(?:feed|discover|joins|search|create|notifications|requests|settings|about)$/i;
  var FOLLOWUP_POST_URL_RE = /^https:\/\/www\.facebook\.com\/groups\/([A-Za-z0-9._-]{1,100})\/posts\/(\d{5,25}|pfbid[A-Za-z0-9]{10,100})\/$/;
  var PASTE_FB_HOSTS = { "www.facebook.com": true, "web.facebook.com": true, "m.facebook.com": true, "facebook.com": true };
  var PROTOCOL_LESS_FB_RE = /^(?:(?:www|web|m)\.)?facebook\.com\//i;
  var BARE_HOST_PREFIX_RE = /^(?:www|web|m)\./i;
  var BARE_HOST_TLD_RE = /\.(?:com|net|org|io|co|gov|edu|app|dev|xyz|biz|info|ly|me|tv|gg|ai|uk|th|de|fr|jp|cn|ru|au|ca|sg|in)$/i;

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

  function extractGroupKeyFromUrl(rawUrl) {
    if (typeof rawUrl !== "string" || rawUrl.length > 2000) return "";
    var u;
    try { u = new URL(rawUrl); } catch { return ""; }
    if (u.protocol !== "https:" || (u.hostname !== "www.facebook.com" && u.hostname !== "web.facebook.com")) return "";
    var parts = u.pathname.split("/").filter(Boolean);
    if (parts[0] !== "groups" || !parts[1]) return "";
    return validGroupKey(parts[1]);
  }

  function extractGroupKeyFromPastedToken(rawToken) {
    if (typeof rawToken !== "string") return "";
    var token = rawToken.trim();
    if (!token || token.length > 2000) return "";
    if (/^https:\/\//i.test(token) || PROTOCOL_LESS_FB_RE.test(token)) {
      var candidate = /^https:\/\//i.test(token) ? token : "https://" + token;
      var u;
      try { u = new URL(candidate); } catch { return ""; }
      if (u.protocol !== "https:" || !PASTE_FB_HOSTS[u.hostname] || u.username || u.password || u.port) return "";
      var parts = u.pathname.split("/").filter(Boolean);
      if (parts[0] !== "groups" || !parts[1]) return "";
      return validGroupKey(parts[1]);
    }
    if (/[/:\\?#@^~]/.test(token)) return "";
    if (BARE_HOST_PREFIX_RE.test(token) || BARE_HOST_TLD_RE.test(token)) return "";
    return validGroupKey(token);
  }

  function splitGroupInputTokens(rawText) {
    var chunks = rawText.split(/\s+/).filter(Boolean);
    var tokens = [];
    for (var i = 0; i < chunks.length; i++) {
      var chunk = chunks[i];
      if (/^(?:data|javascript|vbscript|blob|file):/i.test(chunk)) {
        tokens.push(chunk);
      } else {
        var parts = chunk.split(",");
        for (var j = 0; j < parts.length; j++) {
          if (parts[j]) tokens.push(parts[j]);
        }
      }
    }
    return tokens;
  }

  function parseCollectGroupInputsInternal(rawText) {
    if (typeof rawText !== "string") return { keys: [], invalid: [], duplicateCount: 0 };
    var tokens = splitGroupInputTokens(rawText);
    var keys = [], invalid = [], seen = {}, duplicateCount = 0;
    for (var i = 0; i < tokens.length; i++) {
      var key = extractGroupKeyFromPastedToken(tokens[i]);
      if (!key) {
        invalid.push(tokens[i]);
        continue;
      }
      var lk = key.toLowerCase();
      if (seen[lk]) {
        duplicateCount++;
        continue;
      }
      seen[lk] = true;
      keys.push(key);
    }
    return { keys: keys, invalid: invalid, duplicateCount: duplicateCount };
  }

  function parseCollectGroupInputs(rawText) {
    var parsed = parseCollectGroupInputsInternal(rawText);
    return { keys: parsed.keys, invalid: parsed.invalid };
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

  /** Returns custom array order when orderMode === "custom", otherwise stalest-first sort order. */
  function orderedCollectGroups(groups, orderMode) {
    if (orderMode === "custom") return sanitizeCollectGroups(groups);
    return sortCollectGroups(groups);
  }

  function nextCollectGroupExcluding(groups, excludedKeys, opts) {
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
    if (opts && opts.orderMode === "custom") return eligible[0] || null;
    return sortCollectGroups(eligible)[0] || null;
  }

  function nextCollectGroup(groups, opts) {
    return nextCollectGroupExcluding(groups, null, opts);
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

  function addCollectGroupsFromInput(list, rawText) {
    var clean = sanitizeCollectGroups(list);
    var parsed = parseCollectGroupInputsInternal(rawText);
    var existing = {};
    for (var i = 0; i < clean.length; i++) existing[clean[i].key.toLowerCase()] = true;

    var addedCount = 0;
    var skippedDuplicates = parsed.duplicateCount;
    var invalidCount = parsed.invalid.length;
    var truncatedCount = 0;

    for (var j = 0; j < parsed.keys.length; j++) {
      var key = parsed.keys[j];
      var lk = key.toLowerCase();
      if (existing[lk]) {
        skippedDuplicates++;
        continue;
      }
      if (clean.length >= MAX_COLLECT_GROUPS) {
        truncatedCount++;
        continue;
      }
      existing[lk] = true;
      clean.push({ key: key, name: key, lastCollectedAt: null, lastLeads: 0, enabled: true });
      addedCount++;
    }

    var error = null;
    if (parsed.keys.length === 0 && invalidCount === 0) {
      error = "Paste at least one Facebook group URL or key.";
    } else if (addedCount === 0 && truncatedCount > 0) {
      error = "Limit reached (50 groups).";
    } else if (addedCount === 0 && skippedDuplicates === 0 && invalidCount > 0) {
      error = "No valid Facebook group URLs found.";
    }

    return {
      groups: clean,
      addedCount: addedCount,
      skippedDuplicates: skippedDuplicates,
      invalidCount: invalidCount,
      truncatedCount: truncatedCount,
      error: error,
    };
  }

  function moveCollectGroup(list, rawKey, delta) {
    var clean = sanitizeCollectGroups(list);
    var key = validGroupKey(rawKey);
    var step = typeof delta === "number" && Number.isFinite(delta) ? Math.trunc(delta) : 0;
    if (!key || !step) return { groups: clean, changed: false };
    var lk = key.toLowerCase();
    var idx = -1;
    for (var i = 0; i < clean.length; i++) {
      if (clean[i].key.toLowerCase() === lk) { idx = i; break; }
    }
    if (idx === -1) return { groups: clean, changed: false };
    var targetIdx = Math.max(0, Math.min(clean.length - 1, idx + step));
    if (targetIdx === idx) return { groups: clean, changed: false };
    var next = clean.slice();
    var moved = next.splice(idx, 1)[0];
    next.splice(targetIdx, 0, moved);
    return { groups: next, changed: true };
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
    STALE_MS: STALE_MS,
    validGroupKey: validGroupKey,
    cleanGroupName: cleanGroupName,
    buildCollectGroupUrl: buildCollectGroupUrl,
    extractGroupKeyFromUrl: extractGroupKeyFromUrl,
    parseCollectGroupInputs: parseCollectGroupInputs,
    validFollowupPostUrl: validFollowupPostUrl,
    canonicalPostUrl: canonicalPostUrl,
    sanitizeCollectGroups: sanitizeCollectGroups,
    sortCollectGroups: sortCollectGroups,
    orderedCollectGroups: orderedCollectGroups,
    nextCollectGroup: nextCollectGroup,
    nextCollectGroupExcluding: nextCollectGroupExcluding,
    isStale: isStale,
    countDue: countDue,
    formatAge: formatAge,
    upsertCollectGroup: upsertCollectGroup,
    touchExistingCollectGroup: touchExistingCollectGroup,
    addCollectGroup: addCollectGroup,
    addCollectGroupsFromInput: addCollectGroupsFromInput,
    moveCollectGroup: moveCollectGroup,
    toggleCollectGroup: toggleCollectGroup,
    removeCollectGroup: removeCollectGroup,
  };
})(typeof self !== "undefined" ? self : typeof window !== "undefined" ? window : globalThis);
