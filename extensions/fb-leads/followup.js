// Follow-up reply monitor content script (v2.0).
// Mode A (#waydidi-followup=<id>): user-triggered check tab; shows Shadow DOM status bar with Stop, optionally expands
// one collapsed "View replies" toggle inside Waydidi's own comment thread, reports anonymous reply body text only.
// Mode B (passive): on a user-opened post matching a cached recent posted lead, runs one read-only pass (zero clicks).
// Never presses Post, Like, or Reply; never extracts or sends commenter names or profile URLs.
(function () {
  "use strict";

  if (window.__waydidiLeadsFollowup) return;
  window.__waydidiLeadsFollowup = true;

  if (/#waydidi-reply=/.test(location.hash || "")) return;

  var hashMatch = /#waydidi-followup=([a-f0-9]{16})\b/i.exec(location.hash || "");
  var hashId = hashMatch ? hashMatch[1].toLowerCase() : "";
  var stopped = false;

  function ask(msg) {
    try {
      return chrome.runtime.sendMessage(msg).catch(function () { return null; });
    } catch {
      return Promise.resolve(null);
    }
  }

  function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function showBar(text, onStop) {
    var host = document.getElementById("waydidi-followup-bar");
    if (!host) {
      host = document.createElement("div");
      host.id = "waydidi-followup-bar";
      host.attachShadow({ mode: "open" });
      document.documentElement.appendChild(host);
    }
    var root = host.shadowRoot;
    root.innerHTML = "<style>div{position:fixed;right:16px;bottom:16px;z-index:2147483647;max-width:360px;background:#fff;color:#1c2b24;border:2px solid #1f7a4d;border-radius:12px;padding:12px 14px;font:14px/1.45 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.18)}b{color:#1f7a4d}p{margin:0 0 10px}button{font:inherit;border:0;border-radius:8px;padding:7px 12px;cursor:pointer;background:#e4ece7;color:#1c2b24}</style><div><p><b>Waydidi</b> · <span class=\"msg\"></span></p><nav><button type=\"button\">Stop</button></nav></div>";
    root.querySelector(".msg").textContent = text;
    root.querySelector("button").addEventListener("click", onStop);
  }

  function closeBar() {
    var host = document.getElementById("waydidi-followup-bar");
    if (host) host.remove();
  }

  function isBlockedPage(doc) {
    if (window.WaydidiLeads && window.WaydidiLeads.unavailablePage && window.WaydidiLeads.unavailablePage(doc)) return true;
    if (/\/(?:login|checkpoint)/i.test(location.pathname || "")) return true;
    return Boolean(doc.querySelector('form[action*="login"], input[name="pass"], a[href*="/checkpoint/"]'));
  }

  function mergeUnique(a, b) {
    var out = [], seen = {};
    a.concat(b).forEach(function (s) {
      var k = String(s || "").toLowerCase();
      if (!k || seen[k]) return;
      seen[k] = true;
      out.push(s);
    });
    return out;
  }

  async function runActive(lead) {
    if (!window.WaydidiLeads || !window.WaydidiLeads.findFollowupReplies) {
      await ask({ type: "followup-done", status: "ok", found: 0 });
      return;
    }
    showBar("Checking replies on your comment…", function () {
      stopped = true;
      closeBar();
      ask({ type: "followup-stop" });
    });

    await wait(3000 + Math.floor(Math.random() * 2000));
    if (stopped) return;
    if (isBlockedPage(document)) {
      closeBar();
      await ask({ type: "followup-done", status: "blocked" });
      return;
    }

    var stored = await chrome.storage.local.get({ names: ["Waydidi Travel"] });
    var names = Array.isArray(stored.names) ? stored.names : ["Waydidi Travel"];
    var opts = { names: names, commentPrefix: lead.commentPrefix || "" };
    var snippets = window.WaydidiLeads.findFollowupReplies(document, opts);

    if (window.WaydidiLeads.expandWaydidiReplies && !stopped) {
      var clicked = window.WaydidiLeads.expandWaydidiReplies(document, opts);
      if (clicked > 0) {
        await wait(1500);
        if (stopped) return;
        snippets = mergeUnique(snippets, window.WaydidiLeads.findFollowupReplies(document, opts));
      }
    }
    if (stopped) return;

    for (var i = 0; i < snippets.length; i++) {
      if (stopped) return;
      await ask({ type: "followup-hit", id: lead.id, snippet: snippets[i] });
    }
    closeBar();
    await ask({ type: "followup-done", status: "ok", found: snippets.length });
  }

  async function runPassive() {
    if (!window.WaydidiLeads || !window.WaydidiLeads.findFollowupReplies) return;
    var looksLikePost = /\/groups\/[^/]+\/(?:posts|permalink)\//.test(location.pathname || "") || /[?&]multi_permalinks=/.test(location.search || "");
    if (!looksLikePost) return;
    var match = await ask({ type: "followup-passive-match", url: location.href });
    if (!match || !match.lead || !match.lead.id) return;
    await wait(3000);
    if (isBlockedPage(document)) return;
    var stored = await chrome.storage.local.get({ names: ["Waydidi Travel"] });
    var names = Array.isArray(stored.names) ? stored.names : ["Waydidi Travel"];
    var snippets = window.WaydidiLeads.findFollowupReplies(document, { names: names, commentPrefix: match.lead.commentPrefix || "" });
    for (var i = 0; i < snippets.length; i++) {
      await ask({ type: "followup-hit", id: match.lead.id, snippet: snippets[i] });
    }
  }

  (async function start() {
    var tabState = await ask({ type: "is-followup-tab", id: hashId });
    if (tabState && tabState.followup && tabState.lead && tabState.lead.id) {
      await runActive(tabState.lead);
      return;
    }
    if (hashId) return; // stale #waydidi-followup= tab without active run: do nothing
    await runPassive();
  })();
})();
