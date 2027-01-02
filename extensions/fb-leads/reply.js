// Reply queue, inside a Facebook post tab the extension opened (or opened from the Telegram "Open in Chrome" button).
// It asks background.js for the drafted comment, puts it in the comment box and shows a small Waydidi bar. A person
// reads and edits the draft and presses Facebook's own Post button. The one exception is "Send from Telegram"
// (lead.auto): the team gets a message under the lead with ส่ง Comment (or pre-approves it on the lead card), and 4 seconds
// after approval this script presses send itself. When the comment appears (by a Waydidi name, or with the same words), it tells
// background.js, which marks the lead Posted and closes the tab.
(function () {
  "use strict";
  if (window.__waydidiReply) return;
  window.__waydidiReply = true;

  // Read now (run_at document_start): Facebook may rewrite the address once its page starts.
  var hash = /#waydidi-reply=([a-f0-9]{16})/.exec(location.hash || "");
  var hashId = hash ? hash[1] : "";
  var FIND_MS = 20000, WATCH_MS = 1500, POSTED_MS = 30000, POLL_MS = 1500, SEND_DELAY_MS = 4000; // 4 s after approval
  var LIKE_GAP_S = [2, 5]; // seconds between the Like and the comment, at random
  var AUTO_SUBMIT_GAP_S = [5, 9]; // guarded direct auto-submit countdown in seconds (random 5..9 inclusive)
  var LIKE_SETTLE_MS = 800; // short settle when post was already liked or Like button was unavailable

  function ask(message) {
    return chrome.runtime.sendMessage(message).catch(function () { return null; });
  }

  var currentGroupName = "";
  function bar(text, buttons) {
    var host = document.getElementById("waydidi-reply-bar");
    if (!host) {
      host = document.createElement("div");
      host.id = "waydidi-reply-bar";
      host.attachShadow({ mode: "open" });
      document.documentElement.appendChild(host);
    }
    var root = host.shadowRoot;
    root.innerHTML = "<style>div{position:fixed;right:16px;bottom:16px;z-index:2147483647;max-width:360px;background:#fff;color:#1c2b24;border:2px solid #1f7a4d;border-radius:12px;padding:12px 14px;font:14px/1.45 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.18)}b{color:#1f7a4d}.grp{color:#52665c;font-size:12px;display:block;margin-bottom:4px}p{margin:0 0 10px}button{font:inherit;border:0;border-radius:8px;padding:7px 12px;margin:0 6px 0 0;cursor:pointer;background:#e4ece7;color:#1c2b24}button.main{background:#1f7a4d;color:#fff}</style><div><span class=\"grp\"></span><p><b>Waydidi</b> · <span class=\"msg\"></span></p><nav></nav></div>";
    var grpEl = root.querySelector(".grp");
    if (currentGroupName) grpEl.textContent = currentGroupName;
    else grpEl.remove();
    root.querySelector(".msg").textContent = text;
    var nav = root.querySelector("nav");
    buttons.forEach(function (b) {
      var el = document.createElement("button");
      el.textContent = b.text;
      if (b.main) el.className = "main";
      el.addEventListener("click", b.run);
      nav.appendChild(el);
    });
  }
  function closeBar() { var host = document.getElementById("waydidi-reply-bar"); if (host) host.remove(); }

  // When the extension itself closes this tab (Posted, Skip, failed), Facebook would ask "Leave site?" (ออกจากเว็บไซต์ไหม)
  // because a comment is still in the box, and the tab stays open. Added at document_start, so it runs before
  // Facebook's own handler and stops it: the tab just closes, as if "ออก" was pressed. Only after done(); leaving the
  // page any other way still asks as usual.
  var closing = false;
  window.addEventListener("beforeunload", function (e) { if (closing) e.stopImmediatePropagation(); }, true);

  var finished = false, gone = 0, commentsOff = 0; // consecutive checks showing unavailable / comments-off page
  var cleanups = [];
  function onCleanup(fn) { cleanups.push(fn); }
  function cleanupAll() {
    while (cleanups.length) {
      try { cleanups.pop()(); } catch { /* ignore */ }
    }
  }
  function done(action, customMessage) {
    if (finished) return;
    finished = true;
    closing = true;
    cleanupAll();
    bar(customMessage || (action === "posted" ? "Marked as posted. Closing this tab…" : action === "auto_failed" ? "Could not post it. The team is told in Telegram. Closing this tab…" : gone >= 2 ? "This post is not available any more. Skipped. Closing this tab…" : "Skipped. Closing this tab…"), []);
    ask({ type: "reply-done", action: action });
  }
  function stop() {
    if (finished) return;
    finished = true;
    cleanupAll();
    closeBar();
    ask({ type: "reply-stop" });
  }

  function whenReady(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn, { once: true });
    else fn();
  }

  whenReady(async function () {
    var res = await ask({ type: "reply-draft", id: hashId });
    if (!res || !res.lead) {
      if (hashId && res && res.message) bar(res.message, [{ text: "Close", run: closeBar }]);
      return;
    }
    var lead = res.lead, names = (await chrome.storage.local.get({ names: ["Waydidi Travel"] })).names || [];
    if (window.WaydidiLeads && typeof window.WaydidiLeads.sanitizeComment === "function") {
      lead.comment = window.WaydidiLeads.sanitizeComment(lead.comment);
    }
    if (lead.comment && window.WaydidiLeads && typeof window.WaydidiLeads.stripPromotionalSignoff === "function") {
      lead.comment = window.WaydidiLeads.stripPromotionalSignoff(lead.comment);
    }
    currentGroupName = lead.groupName || "";
    // What happened in this tab (Like, tag, QR), for "Copy details" when something did not work on the real page.
    var results = {};
    function copyDetails() {
      var text = window.WaydidiLeads.details(document, box || window.WaydidiLeads.findCommentBox(document) || document.body, results);
      navigator.clipboard.writeText(text).then(
        function () { bar("Details copied (button labels and page shape only, no names or text). Paste them to the developer.", common); },
        function () { bar("Could not copy. Try Copy details again.", common); });
    }
    var common = [
      { text: "Posted", run: function () { done("posted"); } },
      { text: "Skip", run: function () { done("skipped"); } },
      { text: "Stop queue", run: stop },
      { text: "Copy details", run: copyDetails },
    ];
    var box = null, baseline = 0, sendBy = 0, lastText = "", likeBase = 0, sending = false;

    function waitCountdown(totalMs, onTick, onCancel) {
      if (finished) return Promise.resolve();
      return new Promise(function (resolve) {
        var endAt = Date.now() + totalMs, tick = null, end = null, settled = false;
        function clear() {
          if (tick) { clearInterval(tick); tick = null; }
          if (end) { clearTimeout(end); end = null; }
          if (!settled) { settled = true; resolve(); }
        }
        onCleanup(clear);
        if (typeof onCancel === "function") onCancel(clear);
        function render() {
          if (finished || settled) return clear();
          onTick(Math.max(0, Math.ceil((endAt - Date.now()) / 1000)));
        }
        render();
        tick = setInterval(render, 1000);
        end = setTimeout(clear, totalMs);
      });
    }

    // Send from Telegram (replyMode === "telegram"): once the comment is in the box, the team gets a message under
    // the lead with ส่ง Comment, and this tab asks every few seconds whether someone tapped it. After the tap it waits
    // SEND_DELAY_MS, presses send, and reports Posted only once the comment shows on the page. Anything that goes wrong
    // after the tap is reported as failed (the team is told to post it by hand); it is never retried by itself.
    // Until the tap, pressing Post on Facebook yourself works as usual.
    function startSendCountdown(prefix) {
      sending = true;
      ask({ type: "reply-sending" });
      waitCountdown(SEND_DELAY_MS, function (left) {
        bar(prefix + " Sending in " + left + "s…", [{ text: "Stop", run: stop }]);
      }).then(function () {
        if (finished) return;
        if (window.WaydidiLeads.submitComment(document, window.WaydidiLeads.findCommentBox(document) || box) === "none") return done("auto_failed");
        sendBy = Date.now() + POSTED_MS;
      });
    }
    function sendFromTelegram(filled, note) {
      // A Waydidi comment, or one with these words, is already here (an earlier try did post): never twice.
      if (baseline > 0 || window.WaydidiLeads.commentsLike(document, lead.comment) > 0) return done("posted");
      if (filled !== "filled") return manualBar(filled);
      ask({ type: "reply-ready" }).then(function (r) {
        if (finished) return;
        if (!r || !r.ok) return bar(r && r.off ? "Sending from Telegram is switched off on the website. Press Post on Facebook yourself." : "Telegram could not be told. Press Post on Facebook yourself.", common);
        if (r.status && r.status !== "sent") return done(r.status === "posted" ? "posted" : "skipped");
        if (r.approved === true) return startSendCountdown("Pre-approved in Telegram.");
        bar((note ? note + " " : "") + "Waiting for ส่ง Comment in Telegram. You can also press Post on Facebook yourself.", common);
        var poll = setInterval(function () {
          if (finished) return clearInterval(poll);
          ask({ type: "reply-status" }).then(function (s) {
            if (finished || !s || !s.ok) return;
            // Someone tapped Posted or Skip (ข้าม) in Telegram instead: nothing to send here.
            if (s.status !== "sent") { clearInterval(poll); return done(s.status === "posted" ? "posted" : "skipped"); }
            if (!s.approved) return;
            clearInterval(poll);
            startSendCountdown("ส่ง Comment was tapped.");
          });
        }, POLL_MS);
        onCleanup(function () { clearInterval(poll); });
      });
    }
    function manualBar(r, note) {
      if (r === "filled") bar((note ? note + " " : "") + "The draft is in the comment box. Read it, change it if needed, then press Post on Facebook yourself.", common);
      else bar(r === "busy" ? "The comment box already has text, so the draft was not added." : "The draft could not be added here.", [{ text: "Copy draft", main: true, run: copy }].concat(common));
    }

    function fill() {
      box = window.WaydidiLeads.findCommentBox(document);
      if (!box) return false;
      baseline = window.WaydidiLeads.ourComments(document, names, box);
      // Duplicate check immediately: if Waydidi (or the same comment) is already on this post, skip Like/fill/tag/QR.
      if (baseline > 0 || window.WaydidiLeads.commentsLike(document, lead.comment) > 0) {
        done("posted");
        return true;
      }
      // Filled once only: box is set above, so the watcher never tries again while the editor is still writing.
      likeFirst().then(function () {
        if (finished) return null;
        return window.WaydidiLeads.fillComment(document, box, lead.comment);
      }).then(async function (r) {
        if (finished || r === null) return;
        var extra = r === "filled" ? await tagAndPicture() : { ok: true, note: "" };
        if (finished) return;
        // No QR picture saved yet: pick it here, once (it is kept for the next comments), then carry on.
        if (extra.missing) return askForQr(r, extra.note);
        carryOn(r, extra);
      });
      return true;
    }
    // Always (owner choice): the post's own Like button is pressed; when newly liked, a random 2 to 5 seconds pass
    // before the comment is put in, like a person reading. When already liked (or unavailable), a short settle is enough.
    async function likeFirst() {
      var result = await window.WaydidiLeads.likePost(document, box);
      results.like = result;
      if (finished) return;
      if (result === "liked") {
        var seconds = LIKE_GAP_S[0] + Math.floor(Math.random() * (LIKE_GAP_S[1] - LIKE_GAP_S[0] + 1));
        await waitCountdown(seconds * 1000, function (left) {
          bar("Liked the post. Writing the comment in " + left + "s…", common);
        });
        return;
      }
      bar((result === "already" ? "The post was already liked." : "The Like button could not be pressed.") + " Writing the comment…", common);
      await new Promise(function (resolve) {
        var settled = false;
        var doneSettle = function () { if (!settled) { settled = true; resolve(); } };
        var t = setTimeout(doneSettle, LIKE_SETTLE_MS);
        onCleanup(function () { clearTimeout(t); doneSettle(); });
      });
    }
    function startDirectAutoSubmit(note) {
      // Guardrail 2: duplicate check before starting countdown (never double-post).
      if (baseline > 0 || window.WaydidiLeads.commentsLike(document, lead.comment) > 0) return done("posted");
      var seconds = AUTO_SUBMIT_GAP_S[0] + Math.floor(Math.random() * (AUTO_SUBMIT_GAP_S[1] - AUTO_SUBMIT_GAP_S[0] + 1));
      var cancelled = false, cancelTimer = null;
      function cancelAuto() {
        if (finished || cancelled) return;
        cancelled = true;
        sending = false;
        sendBy = 0;
        if (cancelTimer) { cancelTimer(); cancelTimer = null; }
        manualBar("filled", "Auto-submit cancelled.");
      }
      sending = true;
      var prefix = note ? note + " " : "";
      waitCountdown(seconds * 1000, function (left) {
        if (finished || cancelled) return;
        bar(prefix + "Auto-submitting in " + left + "s…", [
          { text: "Cancel (review)", main: true, run: cancelAuto },
          { text: "Stop queue", run: stop },
        ]);
      }, function (clearFn) { cancelTimer = clearFn; }).then(function () {
        cancelTimer = null;
        if (finished || cancelled) return;
        // Guardrail 2 (re-check right before submit): never double-post.
        if (baseline > 0 || window.WaydidiLeads.commentsLike(document, lead.comment) > 0) return done("posted");
        var how = window.WaydidiLeads.submitComment(document, window.WaydidiLeads.findCommentBox(document) || box);
        if (how === "none") {
          sending = false;
          sendBy = 0;
          return manualBar("filled", "Auto-submit could not find the Post button. Press Post on Facebook yourself.");
        }
        sendBy = Date.now() + POSTED_MS;
        bar("Submitting comment… Waiting for Facebook to show it.", common);
      });
    }
    function carryOn(r, extra) {
      // A sales comment without its QR picture is never sent by Chrome: the person adds it and presses Post. With Send
      // from Telegram on, the team is also told in Telegram (under the lead), since nobody may be watching this tab.
      if (lead.auto && !extra.ok) {
        bar(extra.note + " Add it, then press Post on Facebook yourself. Telling the team in Telegram…", common);
        return ask({ type: "reply-hand", reason: "qr" }).then(function (h) {
          if (finished) return;
          bar(extra.note + " Add it, then press Post on Facebook yourself. " + (h && h.ok ? "The team was told in Telegram." : "Telegram could not be told: " + ((h && h.message) || "no answer from the extension. Reload it in chrome://extensions.")), common);
        });
      }
      if (lead.auto) return sendFromTelegram(r, extra.note);
      if (lead.directAutoSubmit === true) {
        // Guardrail 1: only auto-submit when fill succeeded AND tag/QR checks passed.
        if (r !== "filled" || !extra.ok) return manualBar(r, extra.note);
        return startDirectAutoSubmit(extra.note);
      }
      manualBar(r, extra.note);
    }
    function askForQr(r, note) {
      var pick = function () {
        // Opened from this button press (a browser only shows a file picker after a click).
        var input = document.createElement("input");
        input.type = "file";
        input.accept = "image/png,image/jpeg,image/webp";
        input.addEventListener("change", function () {
          var file = input.files && input.files[0];
          if (!file || !/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 5 * 1024 * 1024) return bar("Choose a PNG, JPEG or WebP picture under 5 MB.", [{ text: "Choose QR picture", main: true, run: pick }].concat(common));
          var reader = new FileReader();
          reader.onload = async function () {
            await chrome.storage.local.set({ qr: { name: file.name, data: String(reader.result) } });
            bar("QR picture saved. Adding it…", []);
            results.qr = await window.WaydidiLeads.attachPicture(document, window.WaydidiLeads.findCommentBox(document) || box, file);
            var attached = results.qr === "attached";
            if (finished) return;
            carryOn(r, attached ? { ok: true, note: note } : { ok: false, note: note + " The QR picture could not be added." });
          };
          reader.readAsDataURL(file);
        });
        input.click();
      };
      bar((note ? note + " " : "") + "This is a sales comment and no QR picture is saved yet. Choose it once (for example Waydidi Resource\\Waydidi_QR.jpg); it is kept for the next comments.", [{ text: "Choose QR picture", main: true, run: pick }].concat(common));
    }

    // After the text is in: the page's name becomes a real tag (@ and Facebook's suggestion), and a sales comment (one
    // with the WhatsApp number) gets the QR picture chosen in Settings. Resolves { ok, note }: ok is false when a sales
    // comment is missing its picture; note says what could not be done.
    async function tagAndPicture() {
      var W = window.WaydidiLeads, notes = [];
      bar("Adding the page tag" + (W.isSalesComment(lead.comment) ? " and the QR picture…" : "…"), []);
      for (var i = 0; i < names.length; i++) {
        var tagged = await W.tagName(document, box, names[i]);
        results.tag = tagged;
        if (tagged === "absent") continue;
        if (tagged === "no_suggestion") notes.push("The tag for " + names[i] + " could not be added (Facebook showed no suggestion).");
        if (tagged === "not_selected") notes.push("Facebook showed " + names[i] + " but did not take the selection, so the plain name was kept. Tag it yourself if you want: type @ and pick it.");
        break;
      }
      if (!W.isSalesComment(lead.comment)) return { ok: true, note: notes.join(" ") };
      var qr = (await chrome.storage.local.get({ qr: null })).qr;
      if (!qr || !qr.data) return { ok: false, missing: true, note: notes.join(" ") };
      // Decoded here rather than fetched, so the Facebook page's own rules cannot block it.
      var parts = /^data:([^;,]+);base64,(.*)$/.exec(qr.data);
      if (!parts) return { ok: false, note: notes.concat("The QR picture in Settings could not be read. Pick it again.").join(" ") };
      var raw = atob(parts[2]), bytes = new Uint8Array(raw.length);
      for (var b = 0; b < raw.length; b++) bytes[b] = raw.charCodeAt(b);
      var file = new File([bytes], qr.name || "waydidi-qr.jpg", { type: parts[1] });
      results.qr = await W.attachPicture(document, box, file);
      if (results.qr !== "attached") return { ok: false, note: notes.concat("The QR picture could not be added (tap Copy details and send it to the developer).").join(" ") };
      return { ok: true, note: notes.join(" ") };
    }
    function copy() {
      navigator.clipboard.writeText(lead.comment).then(function () {
        bar("Draft copied. Paste it in the comment box, check it, then press Post yourself.", common);
      });
    }

    var startedAt = Date.now(), loginShown = false;
    function checkDom(fromInterval) {
      if (finished) return;
      if (!box) {
        if (fill()) return;
        if (fromInterval) {
          var W = window.WaydidiLeads || {};
          // Login or checkpoint page: never auto-skip (an expired session must not burn through the whole queue).
          if (typeof W.loginRequiredPage === "function" && W.loginRequiredPage(document)) {
            gone = 0;
            commentsOff = 0;
            if (!loginShown) {
              loginShown = true;
              bar("Facebook sign-in or checkpoint required. Sign in, then restart the reply queue.", [{ text: "Copy draft", main: true, run: copy }].concat(common));
            }
            return;
          }
          // "This content isn't available at the moment" (deleted, or only some people can see it): nothing to comment
          // on, so the lead is skipped, the tab closes and the queue goes on to the next post (owner choice). Seen on two
          // checks in a row, so a page still loading is not taken for it.
          gone = typeof W.unavailablePage === "function" && W.unavailablePage(document) ? gone + 1 : 0;
          if (gone >= 2) return done("skipped");
          // Explicit "comments are turned off" notice: fast-skip after 2 consecutive checks so a half-rendered page isn't skipped.
          commentsOff = typeof W.commentsDisabled === "function" && W.commentsDisabled(document) ? commentsOff + 1 : 0;
          if (commentsOff >= 2) return done("skipped", "Comments are turned off on this post. Skipped. Closing this tab…");
          // No comment box appeared within FIND_MS (comments may be off or page layout changed): skip automatically.
          if (Date.now() - startedAt >= FIND_MS) {
            return done("skipped", "No comment box found on this page (comments may be off). Skipped. Closing this tab…");
          }
        }
        return;
      }
      // What is in the comment box now (the person may have edited the draft). Facebook may redraw the box, so it is
      // looked up again; once the comment is sent the box is empty and the last text seen is kept.
      var now = window.WaydidiLeads.findCommentBox(document) || box, text = (now.textContent || "").trim();
      if (text && text !== lastText) { lastText = text; likeBase = window.WaydidiLeads.commentsLike(document, text); }
      // Posted: a new comment by a Waydidi name, or a new comment starting with the same words as the draft (whatever
      // Facebook name it was posted under, so a staff member's own profile works too).
      if (window.WaydidiLeads.ourComments(document, names, box) > baseline) return done("posted");
      if (lastText && window.WaydidiLeads.commentsLike(document, lastText) > likeBase) return done("posted");
      if (sendBy && Date.now() > sendBy) {
        if (lead.auto) return done("auto_failed"); // sent, but the comment never appeared
        sending = false;
        sendBy = 0;
        manualBar("filled", "Auto-submit could not confirm posting within 30s. Check Facebook and press Post or Posted yourself.");
      }
    }

    // Keyboard shortcuts on the reply tab: Alt+P (Posted), Alt+S (Skip), Alt+C (Copy draft).
    function onKeydown(e) {
      if (finished || sending || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      var k = (e.key || "").toLowerCase(), code = e.code || "";
      if (k === "p" || code === "KeyP") { e.preventDefault(); done("posted"); }
      else if (k === "s" || code === "KeyS") { e.preventDefault(); done("skipped"); }
      else if ((k === "c" || code === "KeyC") && lead && lead.comment) { e.preventDefault(); copy(); }
    }

    bar("Looking for the comment box…", [{ text: "Copy draft", run: copy }].concat(common));
    checkDom(false);
    if (!finished) {
      document.addEventListener("keydown", onKeydown);
      onCleanup(function () { document.removeEventListener("keydown", onKeydown); });

      var mutThrottle = null;
      var scheduleDomCheck = function () {
        if (finished || mutThrottle) return;
        mutThrottle = setTimeout(function () { mutThrottle = null; checkDom(false); }, 150);
      };
      var target = document.body || document.documentElement;
      if (typeof MutationObserver === "function" && target) {
        var observer = new MutationObserver(scheduleDomCheck);
        observer.observe(target, { childList: true, subtree: true });
        onCleanup(function () { observer.disconnect(); if (mutThrottle) clearTimeout(mutThrottle); });
      }
      var timer = setInterval(function () { checkDom(true); }, WATCH_MS);
      onCleanup(function () { clearInterval(timer); });
    }
  });
})();
