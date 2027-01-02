// Reply queue helpers for one Facebook post page: find the comment box, put a drafted comment in it, and notice when a
// comment by one of the Waydidi names (Settings) appears. tagName turns the page's name into a real tag (it clicks
// Facebook's suggestion), attachPicture adds the QR picture to a sales comment, likePost presses the post's own Like
// button (the popup's "Like the post first"). None of these press Post, Enter or send. submitComment does, and reply.js calls it only for a comment a team member approved in Telegram. Pure page
// functions so the browser tests can run them on a copied page.
(function (root) {
  "use strict";

  var BOX_LABEL = /comment|answer|reply|ความคิดเห็น|ตอบกลับ|评论|回复|留言|комментар|댓글/i;
  var PROMO_SIGNOFF_CTA_GUARD_RE = /whats\s?app|waydidi\.com|\+66\b|\+?\d[\d\s-]{7,}\d/i;
  var PROMO_SIGNOFF_BRAND_RE = /\bwaydidi(?:\s+travel)?\b/i;
  var PROMO_SIGNOFF_PHRASE_RE = /\b(?:for\s+more\b[\s\S]{0,120}\b(?:tips?|notes?|ideas?|shortcuts?|advice|guides?|insights?)|more\s+(?:honest|real|local|thailand|travel|route)\b[\s\S]{0,120}\b(?:tips?|notes?|ideas?|shortcuts?|advice|guides?|insights?)|always\s+happy\s+to\s+share\b|(?:check\s+out|over\s+at|visit|follow|head\s+over\s+to|find\s+us\s+(?:at|on))\s+waydidi\b|(?:tips?|notes?|ideas?|shortcuts?|advice|guides?|insights?)\b[\s\S]{0,80}\b(?:at|on|over\s+at|from|with)\s+waydidi\b)/i;
  var PROMO_SIGNOFF_ENDING_BRAND_RE = /\b(?:at|over\s+at|from|by)\s+waydidi\s+travel$/i;

  function isPromotionalSignoff(segment) {
    var trimmed = String(segment || "").trim();
    if (!trimmed || trimmed.length > 260) return false;
    if (PROMO_SIGNOFF_CTA_GUARD_RE.test(trimmed)) return false;
    if (!PROMO_SIGNOFF_BRAND_RE.test(trimmed)) return false;
    if (PROMO_SIGNOFF_PHRASE_RE.test(trimmed)) return true;
    var strippedEnd = trimmed.replace(/[^\p{L}\p{N}]+$/u, "");
    return PROMO_SIGNOFF_ENDING_BRAND_RE.test(strippedEnd);
  }

  /** Strips trailing promotional Waydidi Travel info signoffs without touching WhatsApp/phone/waydidi.com CTAs. */
  function stripPromotionalSignoff(s) {
    var out = String(s || "").trim();
    if (!out) return "";
    for (var guard = 0; guard < 6; guard++) {
      var nlMatch = /\n+([^\n]+)$/.exec(out);
      if (nlMatch) {
        var nlTail = nlMatch[1].trim();
        var nlHead = out.slice(0, nlMatch.index).trim();
        if (nlHead && !/[.!?]\s+[\p{L}\p{N}]/u.test(nlTail) && isPromotionalSignoff(nlTail)) {
          out = nlHead;
          continue;
        }
      }
      var sentMatch = /^([\s\S]*[.!?])\s+([^.!?\n]*[\p{L}\p{N}][^.!?\n]*(?:[.!?]+[^\p{L}\p{N}\n]*)?)$/u.exec(out);
      if (sentMatch) {
        var sentTail = sentMatch[2].trim();
        var sentHead = sentMatch[1].trim();
        if (sentHead && isPromotionalSignoff(sentTail)) {
          out = sentHead;
          continue;
        }
      }
      break;
    }
    return out;
  }

  function norm(s) { return String(s || "").replace(/\s+/g, " ").trim().toLowerCase(); }
  function shown(el) { var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }

  /**
   * Strips Markdown formatting (**bold**, *italic*, __underline__, "* " bullets, "# " headings, `code`, stray **),
   * em dashes, and trailing promotional Waydidi Travel info signoffs before pasting into Facebook's plain-text
   * comment box, keeping paragraph breaks, phone numbers, sales CTAs, and spaced arithmetic (e.g. "2 * 3") intact.
   * Mirrors lib/post-helper-rules.ts cleanComment().
   */
  function sanitizeComment(text) {
    var plain = String(text || "")
      .replace(/\r\n?/g, "\n")
      .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
      .replace(/^[ \t]*\*[ \t]+/gm, "- ")
      .replace(/`+([^`\n]+?)`+/g, "$1")
      .replace(/\*\*\*([^\n]+?)\*\*\*/g, "$1")
      .replace(/\*\*([^\n]+?)\*\*/g, "$1")
      .replace(/\*{2,}/g, "")
      .replace(/(^|[^A-Za-z0-9_])__([^\s_\n](?:[^\n]*?[^\s_\n])?)__(?![A-Za-z0-9_])/g, "$1$2")
      .replace(/(^|[^*\w])\*([^\s*\n](?:[^*\n]*?[^\s*\n])?)\*(?![*\w])/g, "$1$2")
      .replace(/\s*—\s*/g, ", ")
      .replace(/ +,/g, ",")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n[ \t]+/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return stripPromotionalSignoff(plain);
  }

  /** The first visible comment box on the page (Facebook's editor: a contenteditable textbox labelled "Comment…"). */
  function findCommentBox(doc) {
    var boxes = doc.querySelectorAll('[contenteditable="true"]');
    for (var i = 0; i < boxes.length; i++) {
      var el = boxes[i], label = (el.getAttribute("aria-label") || "") + " " + (el.getAttribute("aria-placeholder") || "") + " " + (el.getAttribute("data-placeholder") || "");
      if (el.getAttribute("role") === "textbox" && BOX_LABEL.test(label) && shown(el)) return el;
    }
    return null;
  }

  /**
   * Puts the text in the box once, as a paste (Facebook's editor takes pastes like typed text, and a paste never sends
   * the comment). Facebook's editor takes the paste (it cancels the browser's own handling) but writes the text into
   * the box a moment later, so an empty box right after the paste does not mean it was ignored: the text is typed in
   * only when no editor took the paste, with line breaks turned into spaces because a typed line break can send a
   * comment. Never both. Then waits up to 2 seconds for the text to show. Never fills a box that already has text.
   * Resolves "filled", "busy" or "failed".
   */
  function fillComment(doc, box, text) {
    if (norm(box.textContent)) return Promise.resolve("busy");
    var clean = sanitizeComment(text);
    box.focus();
    var taken = false;
    try {
      var data = new DataTransfer();
      data.setData("text/plain", clean);
      var paste = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
      box.dispatchEvent(paste);
      taken = paste.defaultPrevented;
    } catch { /* no paste support: typed in below */ }
    if (!taken && !norm(box.textContent)) {
      try { doc.execCommand("insertText", false, clean.replace(/\s*\n+\s*/g, " ")); } catch { /* reported below */ }
    }
    var want = norm(clean).slice(0, 20), tries = 0;
    return new Promise(function (resolve) {
      (function check() {
        if (want && norm(box.textContent).indexOf(want) !== -1) return resolve("filled");
        if (++tries > 20) return resolve("failed");
        setTimeout(check, 100);
      })();
    });
  }

  /**
   * How many comments on the page are by one of the names. Only innermost articles count (a post's own article holds
   * every comment under it) and never the one holding the comment box, so the draft in the box is not counted.
   */
  function ourComments(doc, names, box) {
    var want = (names || []).map(function (n) { return norm(n); }).filter(Boolean), count = 0;
    if (!want.length) return 0;
    var list = doc.querySelectorAll('[role="article"]');
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.querySelector('[role="article"]') || (box && c.contains(box))) continue;
      var label = norm(c.getAttribute("aria-label"));
      var mine = want.some(function (n) { return label.indexOf(n) !== -1; });
      if (!mine) {
        var links = c.querySelectorAll("a");
        for (var j = 0; j < links.length && !mine; j++) mine = want.indexOf(norm(links[j].textContent)) !== -1;
      }
      if (mine) count++;
    }
    return count;
  }

  /** Letters and digits only (emoji, punctuation and spaces dropped): Facebook shows emoji as pictures with no text. */
  function letters(s) { return String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ""); }

  /**
   * How many comments on the page start with the same words as `text` (its first 30 letters and digits), by anyone.
   * This notices a posted comment whatever Facebook name it was posted under. Only innermost articles count, and never
   * one holding a comment box (the draft still waiting in the box is not a posted comment).
   */
  function commentsLike(doc, text) {
    var want = letters(text).slice(0, 30), count = 0;
    if (want.length < 15) return 0;
    var list = doc.querySelectorAll('[role="article"]');
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.querySelector('[role="article"]') || c.querySelector('[contenteditable="true"]')) continue;
      if (letters(c.textContent).indexOf(want) !== -1) count++;
    }
    return count;
  }

  var SEND_LABEL = /^(comment|post|post comment|send|reply|แสดงความคิดเห็น|ความคิดเห็น|ส่ง|โพสต์|ตอบกลับ|评论|发布|发送|回复|留言)$/i;

  /**
   * Only for a comment a team member approved in Telegram ("Post to Facebook"): presses the send button next to this
   * comment box, or, when there is none, Enter in the box (Facebook sends a comment on Enter). It looks only inside the
   * box's own composer (a few levels up), never elsewhere on the page. Resolves "button", "enter" or "none".
   */
  function submitComment(doc, box) {
    var scope = box;
    // Up to 5 levels, and never past the post (or comment) the box belongs to.
    for (var up = 0; up < 5 && scope.parentElement && scope.getAttribute("role") !== "article"; up++) {
      scope = scope.parentElement;
      var buttons = scope.querySelectorAll('[role="button"][aria-label], button[aria-label]');
      for (var i = 0; i < buttons.length; i++) {
        var b = buttons[i];
        if (SEND_LABEL.test((b.getAttribute("aria-label") || "").trim()) && b.getAttribute("aria-disabled") !== "true" && !b.disabled && shown(b)) { b.click(); return "button"; }
      }
    }
    if (!norm(box.textContent)) return "none";
    box.focus();
    ["keydown", "keypress", "keyup"].forEach(function (type) {
      box.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    });
    return "enter";
  }

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /** The text node and offset where `name` first appears in the box (case does not matter), or null. */
  function findText(box, name) {
    var want = name.toLowerCase(), walker = box.ownerDocument.createTreeWalker(box, NodeFilter.SHOW_TEXT), node;
    while ((node = walker.nextNode())) {
      var at = (node.nodeValue || "").toLowerCase().indexOf(want);
      if (at !== -1) return { node: node, at: at };
    }
    return null;
  }
  function selectText(doc, box, hit, length) {
    box.focus();
    var range = doc.createRange();
    range.setStart(hit.node, hit.at);
    range.setEnd(hit.node, hit.at + length);
    var sel = doc.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  /**
   * Turns the page's name in the comment (for example "Waydidi Travel") into a real Facebook tag, the way a person does
   * it: the name is replaced by "@" and the name typed in, then the matching suggestion in Facebook's list is clicked
   * (a suggestion, never Post). If no suggestion appears within 4 seconds, the plain name is put back. Only the first
   * time the name appears. "tagged" is reported only once the "@" is really gone (Facebook turned it into a tag).
   * Resolves "tagged", "absent" (the name is not in the comment), "no_suggestion" or "not_selected" (Facebook showed
   * the suggestion but did not take the press; the plain name is put back).
   */
  async function tagName(doc, box, name) {
    name = String(name || "").trim();
    var hit = name && findText(box, name);
    if (!hit) return "absent";
    selectText(doc, box, hit, name.length);
    await wait(150); // the editor follows the selection a moment later
    doc.execCommand("insertText", false, "@" + name);
    var tagged = function () { return !findText(box, "@" + name); }; // Facebook removes the "@" once a tag is chosen
    var seen = false;
    for (var t = 0; t < 20 && !tagged(); t++) {
      await wait(200);
      var option = suggestion(doc, name);
      if (!option) continue;
      seen = true;
      // Facebook's list ignores a bare click: press it the way a mouse does, on the spot where it is drawn.
      press(doc, option);
      await wait(400);
      if (tagged()) return "tagged";
      // Still not chosen while the list is open: Tab chooses the highlighted suggestion (unlike Enter, Tab can never
      // send the comment if the list has just closed).
      if (suggestion(doc, name)) { key(box, "Tab", 9); await wait(400); }
      if (tagged()) return "tagged";
    }
    if (tagged()) return "tagged";
    // Not chosen: put the plain name back where "@name" was typed.
    var typed = findText(box, "@" + name);
    if (typed) { selectText(doc, box, typed, name.length + 1); await wait(150); doc.execCommand("insertText", false, name); }
    return seen ? "not_selected" : "no_suggestion";
  }

  /** A visible suggestion in Facebook's list whose text has the name, or null. */
  function suggestion(doc, name) {
    var list = doc.querySelectorAll('[role="option"], [role="listbox"] li, [role="menuitem"]');
    for (var i = 0; i < list.length; i++) if (shown(list[i]) && norm(list[i].textContent).indexOf(norm(name)) !== -1) return list[i];
    return null;
  }
  /** Mouse-like press on the middle of an element: pointer and mouse down and up, then click, with coordinates. */
  function press(doc, el) {
    var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    var target = doc.elementFromPoint(x, y);
    if (!target || !el.contains(target)) target = el;
    var at = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0, view: doc.defaultView };
    ["pointerover", "pointerenter", "mouseover", "pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach(function (type) {
      var Ev = type.indexOf("pointer") === 0 && typeof PointerEvent === "function" ? PointerEvent : MouseEvent;
      target.dispatchEvent(new Ev(type, Object.assign({ pointerType: "mouse", isPrimary: true, buttons: /down/.test(type) ? 1 : 0 }, at)));
    });
  }
  function key(el, name, code) {
    ["keydown", "keyup"].forEach(function (type) { el.dispatchEvent(new KeyboardEvent(type, { key: name, code: name, keyCode: code, which: code, bubbles: true, cancelable: true })); });
  }

  var LIKE_LABEL = /^(like|ถูกใจ|赞|讚|нравится|좋아요)$/i;
  /**
   * The post's own Like button: Facebook's like_button marker inside the post the comment box belongs to (or the only
   * post on the page), else a button labelled "Like" in that post but never inside a comment under it. Or null.
   */
  function likeButton(doc, box) {
    // The page can hold other posts too (the group feed behind an opened post, "more posts" below it), and the comment
    // box is not always inside its post's article. So among all Like buttons on the page, the one nearest the comment
    // box being filled is this post's: it shares the deepest container with the box (ties: the closest one above it).
    var marked = Array.prototype.map.call(doc.querySelectorAll('[data-ad-rendering-role="like_button"]'), function (m) { return m.closest('[role="button"]') || m; });
    var best = nearest(marked.filter(shown), box);
    if (best) return best;
    var labelled = Array.prototype.filter.call(doc.querySelectorAll('[role="button"][aria-label], button[aria-label]'), function (b) {
      if (!LIKE_LABEL.test((b.getAttribute("aria-label") || "").trim()) || !shown(b)) return false;
      var a = b.parentElement && b.parentElement.closest('[role="article"]');
      return !(a && a.parentElement && a.parentElement.closest('[role="article"]')); // a comment's Like (an article inside an article)
    });
    return nearest(labelled, box);
  }
  /** The element in `list` nearest the box: the deepest container shared with it; ties go to the closest one above it. */
  function nearest(list, box) {
    var best = null, bestDepth = -1;
    list.forEach(function (el) {
      var shared = box, depth;
      while (shared && !shared.contains(el)) shared = shared.parentElement;
      if (!shared) return;
      for (depth = 0, shared = shared.parentElement; shared; shared = shared.parentElement) depth++;
      var above = Boolean(el.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING);
      // Deeper wins; at equal depth, one above the box beats one below it, and a later one above beats an earlier one.
      if (depth > bestDepth || (depth === bestDepth && above)) { best = el; bestDepth = depth; }
    });
    return best;
  }
  /**
   * Whether the post is already liked. aria-pressed, when Facebook gives it, decides alone. Otherwise only a label that
   * plainly says the Like can be removed counts ("Remove Like", "Unlike", "เลิกถูกใจ"): words like "change" are also
   * used on buttons that are not liked, and reading those as liked skipped the Like on a post that had none.
   */
  function liked(button) {
    var pressed = button.getAttribute("aria-pressed");
    if (pressed === "true" || pressed === "false") return pressed === "true";
    return LIKED_ONLY.test(button.getAttribute("aria-label") || "");
  }
  var LIKED_ONLY = /^(remove like|unlike)\b|เลิกถูกใจ|ยกเลิกการถูกใจ|ยกเลิกถูกใจ|取消赞|取消讚|убрать «нравится»|좋아요 취소/i;

  /**
   * Likes the post (the post itself, never a comment), the way a mouse does. Not pressed again when it is already
   * liked. Never presses Post or send. Resolves "liked", "already", "none" (no Like button found) or "not_taken".
   */
  async function likePost(doc, box) {
    var button = likeButton(doc, box);
    if (!button) return "none";
    if (liked(button)) return "already";
    press(doc, button);
    for (var t = 0; t < 10; t++) {
      await wait(200);
      var now = likeButton(doc, box) || button; // Facebook may redraw the button
      if (liked(now)) return "liked";
    }
    return "not_taken";
  }

  /**
   * Facebook's "This content isn't available at the moment" page (the post was deleted, or only some people can see it):
   * there is nothing to comment on. Read from the page's headings and short texts, in English, Thai and Chinese.
   */
  var UNAVAILABLE = /this content isn['’]t available|this page isn['’]t available|เนื้อหานี้ไม่พร้อมใช้งาน|เนื้อหานี้ไม่สามารถใช้งานได้|此内容暂时无法显示|目前无法查看此内容|此內容目前無法顯示|目前無法查看此內容/i;
  function unavailablePage(doc) {
    var texts = doc.querySelectorAll('h1, h2, h3, [role="heading"], span');
    for (var i = 0; i < texts.length && i < 4000; i++) {
      var t = texts[i].textContent || "";
      if (t.length < 120 && UNAVAILABLE.test(t)) return true;
    }
    return false;
  }

  /**
   * Facebook's explicit commenting-disabled notice (e.g. "John Hodge turned off commenting for this post.") in
   * English, Thai and Chinese. Returns false immediately when a visible comment box exists, and skips post bodies
   * ([data-ad-preview="message"]), innermost/labelled comment articles, and our own #waydidi-reply-bar.
   */
  var COMMENTS_DISABLED = /turned off commenting for this post|commenting has been turned off|commenting is turned off|comments are turned off|comments have been turned off|limited who can comment on this post|ปิดการแสดงความคิดเห็น|ปิดคอมเมนต์|已关闭此帖子的评论|已關閉此貼文的留言|限制了可对此帖子发表评论的用户|限制了可對此貼文留言的用戶/i;
  function commentsDisabled(doc) {
    if (!doc || findCommentBox(doc)) return false;
    var nodes = doc.querySelectorAll('div, span, p, h1, h2, h3, [role="heading"]');
    for (var i = 0; i < nodes.length && i < 4000; i++) {
      var el = nodes[i];
      var t = String(el.textContent || "").replace(/\s+/g, " ").trim();
      if (!t || t.length >= 140 || !COMMENTS_DISABLED.test(t)) continue;
      if (el.closest && (el.closest("#waydidi-reply-bar") || el.closest('[data-ad-preview="message"]'))) continue;
      if (el.querySelector && el.querySelector('#waydidi-reply-bar, [data-ad-preview="message"], [role="article"]')) continue;
      var art = el.closest && el.closest('[role="article"]');
      if (art) {
        var artLabel = norm(art.getAttribute("aria-label"));
        if (COMMENT_OR_REPLY_LABEL.test(artLabel) || !art.querySelector('[role="article"]')) continue;
      }
      return true;
    }
    return false;
  }

  /**
   * True when Facebook redirected to a sign-in or security checkpoint page (mirrors followup.js's login/checkpoint
   * boundary check so reply.js never auto-skips the queue on an expired session).
   */
  function loginRequiredPage(doc) {
    if (!doc) return false;
    var loc = (doc.defaultView && doc.defaultView.location) || doc.location;
    var pathname = String((loc && loc.pathname) || "");
    if (/\/(?:login|checkpoint)\b/i.test(pathname)) return true;
    return Boolean(doc.querySelector && doc.querySelector('form[action*="login"], input[name="pass"], a[href*="/checkpoint/"]'));
  }

  /** A sales comment: it gives Waydidi's WhatsApp number (the word WhatsApp and a phone number). */
  function isSalesComment(text) {
    return /whats\s?app/i.test(text || "") && /\+?\d[\d\s-]{7,}\d/.test(text || "");
  }

  /**
   * Adds a picture to the comment being written, as a person does with the photo button: the file is given to the
   * comment's own photo input (inside the same post), or pasted into the box when there is none. Waits up to 15
   * seconds for Facebook's preview of the picture. Never presses Post. Resolves "attached" or "failed".
   */
  async function attachPicture(doc, box, file) {
    // Facebook's photo input may sit outside the post's own article, next to the comment box: the nearest file input
    // going up from the box is this comment's (another post's composer is further away).
    var found = photoInput(box), input = found.input;
    // What is on the page before: a preview counts only when it is new (an element that was not there).
    var known = new Set(previewCandidates(doc)), before = known.size, data = new DataTransfer();
    var appeared = function () {
      var fresh = previewCandidates(doc).filter(function (el) { return !known.has(el) && underBox(el, box); });
      return fresh.length ? fresh : null;
    };
    data.items.add(file);
    lastAttach = { way: input ? "input" : "paste", levels: found.levels, accept: input ? input.getAttribute("accept") || "" : "", before: before };
    if (input) {
      input.files = data.files;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      box.focus();
      box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }
    return new Promise(function (resolve) {
      var settled = false, observer = null, throttle = null, fallback = null, timeout = null;
      var target = doc.body || doc.documentElement;
      function finish(result, seen) {
        if (settled) return;
        settled = true;
        if (observer) observer.disconnect();
        if (target) target.removeEventListener("load", scheduleCheck, true);
        if (throttle) clearTimeout(throttle);
        if (fallback) clearInterval(fallback);
        if (timeout) clearTimeout(timeout);
        lastAttach.after = previewCandidates(doc).length;
        if (seen) {
          lastAttach.seenAs = seen[0].tagName.toLowerCase();
          return resolve("attached");
        }
        lastAttach.newAnywhere = previewCandidates(doc).filter(function (el) { return !known.has(el); }).map(function (el) { return el.tagName.toLowerCase() + (underBox(el, box) ? "" : " (far)"); }).slice(0, 10);
        resolve(result);
      }
      function check() {
        if (settled) return;
        var seen = appeared();
        if (seen) finish("attached", seen);
      }
      function scheduleCheck() {
        if (settled || throttle) return;
        throttle = setTimeout(function () { throttle = null; check(); }, 60);
      }
      check();
      if (settled) return;
      if (typeof MutationObserver === "function" && target) {
        observer = new MutationObserver(scheduleCheck);
        observer.observe(target, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "style", "aria-label"] });
      }
      if (target) target.addEventListener("load", scheduleCheck, true);
      fallback = setInterval(check, 1000);
      timeout = setTimeout(function () {
        check();
        finish("failed", null);
      }, 15000);
    });
  }
  var lastAttach = null;
  var REMOVE_LABEL = /remove|delete|ลบ|นำออก|删除|移除|刪除/i;
  /** Things that can be a picture preview: pictures, picture backgrounds, and remove (×) buttons. */
  function previewCandidates(doc) {
    var out = Array.prototype.slice.call(doc.querySelectorAll("img, image, [style*='background-image']"));
    Array.prototype.forEach.call(doc.querySelectorAll('[role="button"], button'), function (b) { if (REMOVE_LABEL.test(b.getAttribute("aria-label") || "")) out.push(b); });
    return out;
  }
  /**
   * Shown where Facebook puts this comment's picture: under the comment box (Facebook shows it just below the box,
   * outside the box's own bubble), starting within its width and at most 300 px down. Pictures elsewhere (avatars,
   * other comments, another post) are not taken for it. Tiny ones (icons, emoji) do not count.
   */
  function underBox(el, box) {
    var r = el.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (r.width < 16 || r.height < 16) return false;
    return r.top >= b.top && r.top <= b.bottom + 300 && r.left >= b.left - 80 && r.left <= b.right;
  }
  /**
   * The nearest file input going up from the comment box (images preferred), within 14 levels, and how far up. Never
   * one inside another post (an article that does not hold this box), and the search stops at a level that holds a
   * second comment box (that level belongs to more than this comment).
   */
  function photoInput(box) {
    var scope = box;
    var ours = function (f) { var a = f.closest('[role="article"]'); return !a || a.contains(box); };
    for (var up = 0; up < 14 && scope.parentElement; up++) {
      scope = scope.parentElement;
      var boxes = scope.querySelectorAll('[contenteditable="true"][role="textbox"]');
      for (var k = 0; k < boxes.length; k++) if (boxes[k] !== box && BOX_LABEL.test(boxes[k].getAttribute("aria-label") || "")) return { input: null, levels: -1 };
      var inputs = Array.prototype.filter.call(scope.querySelectorAll('input[type="file"]'), ours);
      var input = inputs.filter(function (f) { return /image/.test(f.getAttribute("accept") || ""); })[0] || inputs[0];
      if (input) return { input: input, levels: up + 1 };
    }
    return { input: null, levels: -1 };
  }

  /**
   * What the extension saw around the comment box, for the developer when the Like, the tag or the QR picture does not
   * work on the real page: button labels and states, the shape of the composer, file inputs and the results. No post
   * or comment text and no names (labels of comments and posts are left out; only short button texts are kept).
   */
  function details(doc, box, results) {
    var short = function (s) { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length <= 24 ? s : "(" + s.length + " chars)"; };
    var post = box;
    while (post.parentElement && post.getAttribute("role") !== "article") post = post.parentElement;
    var likeWords = /like|ถูกใจ|赞|讚|нравится|좋아요|react|ความรู้สึก/i, buttons = [];
    var candidates = post.querySelectorAll('[role="button"], button, [data-ad-rendering-role="like_button"]');
    for (var i = 0; i < candidates.length && buttons.length < 12; i++) {
      var b = candidates[i], label = b.getAttribute("aria-label") || "", text = b.textContent || "";
      var marker = Boolean(b.matches('[data-ad-rendering-role="like_button"]') || b.querySelector('[data-ad-rendering-role="like_button"]'));
      if (!marker && !likeWords.test(label) && !likeWords.test(short(text))) continue;
      var inComment = b.parentElement && b.parentElement.closest('[role="article"]');
      buttons.push({ tag: b.tagName.toLowerCase(), role: b.getAttribute("role") || "", label: short(label), pressed: b.getAttribute("aria-pressed"), marker: marker, inComment: Boolean(inComment && inComment !== post), text: short(text), shown: shown(b) });
    }
    var chain = [], el = box;
    for (var up = 0; up < 14 && el; up++, el = el.parentElement) {
      var role = el.getAttribute && el.getAttribute("role");
      chain.push(el.tagName.toLowerCase() + (role ? "[" + role + "]" : "") + (role === "article" ? "" : el.getAttribute && el.getAttribute("aria-label") ? '"' + short(el.getAttribute("aria-label")) + '"' : "") + (el.querySelector && el.querySelector('input[type="file"]') ? " +file" : ""));
    }
    var inputs = Array.prototype.map.call(doc.querySelectorAll('input[type="file"]'), function (f) { return { accept: f.getAttribute("accept") || "", multiple: f.multiple, nearBox: photoInput(box).input === f }; });
    var options = doc.querySelectorAll('[role="option"], [role="listbox"] li, [role="menuitem"]').length;
    return JSON.stringify({
      page: (doc.location ? doc.location.pathname : "").replace(/\d+/g, "N").replace(/pfbid\w+/g, "pfbid"),
      results: results || {}, likeButtons: buttons, composer: chain, fileInputs: inputs, attach: lastAttach,
      previews: doc.querySelectorAll('img[src^="blob:"], img[src^="data:image"]').length, suggestionsOnPage: options,
    }, null, 1).slice(0, 15000);
  }

  // ---- Follow-up reply detection (v2.0, strict zero-PII, read-only except single View replies toggle) ----
  var FB_PROFILE_URL = /https?:\/\/(?:www\.|m\.|web\.)?facebook\.com\/\S+/gi;
  var COMMENT_OR_REPLY_LABEL = /comment|reply|ความคิดเห็น|การตอบกลับ|ตอบกลับ|评论|回复|回覆|комментар|ответ|댓글|답글/i;
  var REPLY_LABEL_RE = /reply|การตอบกลับ|ตอบกลับ|回复|回覆|ответ|답글/i;
  var REPLY_TO_EN = /reply\s+by\s+(.+?)\s+to\s+(.+)/i;
  var REPLY_TO_TH = /(?:การตอบกลับ|ตอบกลับ)(?:ของ|โดย)\s*(.+?)\s*(?:ถึง|ต่อ)\s*(.+)/i;
  var AUTHOR_BY_EN = /^(?:comment|reply)\s+by\s+(.+?)(?:\s+(?:\d+\s*(?:s|m|h|d|w|y|min|hr|hour|day|week|month|year|sec)|just now|yesterday|about|a\s+minute|an\s+hour)\b|$)/i;
  var AUTHOR_BY_TH = /^(?:ความคิดเห็น|การตอบกลับ|ตอบกลับ)(?:ของ|โดย)\s*(.+)/i;
  var VIEW_REPLIES_RE = /^(?:view\s+(?:all\s+|more\s+|\d+\s+)?repl(?:y|ies)|show\s+(?:all\s+|more\s+|\d+\s+)?repl(?:y|ies)|\d+\s+repl(?:y|ies)|ดูการตอบกลับ(?:\s*(?:ทั้งหมด|เพิ่มเติม|\d+))?|ดู\s*\d+\s*(?:การตอบกลับ|คำตอบ)|查看.*?(?:回复|回覆)|показать\s+ответ|답글\s*(?:\d+개\s*)?보기)/i;
  var expandedReplyToggles = typeof WeakSet === "function" ? new WeakSet() : null;

  function cleanSnippet(raw) {
    var s = String(raw || ""), stripped = "";
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if ((c >= 32 && c !== 127) || c === 9 || c === 10 || c === 13) stripped += s[i];
    }
    return stripped.replace(FB_PROFILE_URL, " ").replace(/\s+/g, " ").trim().slice(0, 400).trim();
  }

  function hasOwnComposer(el) {
    var boxes = el.querySelectorAll('[contenteditable="true"]');
    for (var i = 0; i < boxes.length; i++) {
      if (boxes[i].closest('[role="article"]') === el) return true;
    }
    return false;
  }

  function isPostArticle(el) {
    if (el.parentElement && el.parentElement.closest('[role="article"]')) return false;
    var label = norm(el.getAttribute("aria-label"));
    if (COMMENT_OR_REPLY_LABEL.test(label)) return false;
    if (el.querySelector('[data-ad-rendering-role="story_message"]') || /^post\b/.test(label)) return true;
    return Boolean(el.querySelector('[role="article"]'));
  }

  function nonLinkText(node) {
    if (!node) return "";
    if (node.nodeType === 3) return node.nodeValue || "";
    if (node.nodeType === 1 && String(node.tagName || "").toUpperCase() === "A") return "";
    var out = "", kids = node.childNodes || [];
    for (var i = 0; i < kids.length; i++) out += nonLinkText(kids[i]);
    return out;
  }

  function isLinkOnlyContainer(el) {
    if (!el || !el.querySelector || !el.querySelector("a")) return false;
    return !nonLinkText(el).trim();
  }

  /** PDPA-safe body text: only div[dir="auto"] directly owned by this comment article, never aria-label, headings, or author links. */
  function extractReplyBody(article) {
    var lp = labelParts(article);
    var nodes = article.querySelectorAll('div[dir="auto"]'), parts = [];
    for (var i = 0; i < nodes.length; i++) {
      var d = nodes[i];
      if (d.closest('[role="article"]') !== article) continue;
      if (d.closest('a, h1, h2, h3, h4, [role="heading"], [role="button"], [role="toolbar"], [role="navigation"]')) continue;
      if (d.querySelector('div[dir="auto"]')) continue;
      if (isLinkOnlyContainer(d)) continue;
      var t = (d.textContent || "").trim();
      if (!t) continue;
      if (lp.author && norm(t) === lp.author) continue;
      parts.push(t);
    }
    return cleanSnippet(parts.join(" "));
  }

  function labelParts(el) {
    var raw = String(el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
    var m = REPLY_TO_EN.exec(raw) || REPLY_TO_TH.exec(raw);
    if (m) return { author: norm(m[1]), target: norm(m[2]), raw: norm(raw) };
    m = AUTHOR_BY_EN.exec(raw) || AUTHOR_BY_TH.exec(raw);
    if (m) return { author: norm(m[1]), target: "", raw: norm(raw) };
    return { author: "", target: "", raw: norm(raw) };
  }

  function matchesAnyName(haystack, wantNames) {
    if (!haystack || !wantNames.length) return false;
    for (var i = 0; i < wantNames.length; i++) {
      if (haystack.indexOf(wantNames[i]) !== -1) return true;
    }
    return false;
  }

  function isAuthoredByWaydidi(el, wantNames) {
    if (!wantNames.length) return false;
    var lp = labelParts(el);
    if (lp.author) {
      if (matchesAnyName(lp.author, wantNames)) return true;
    } else if (!lp.target && lp.raw) {
      for (var i = 0; i < wantNames.length; i++) {
        var n = wantNames[i];
        if (lp.raw === n || lp.raw.indexOf(n + " ") === 0 || lp.raw.indexOf("by " + n) !== -1) return true;
      }
    }
    var links = el.querySelectorAll("a");
    for (var j = 0; j < links.length; j++) {
      var a = links[j];
      if (a.closest('[role="article"]') !== el) continue;
      var wrap = a.closest('div[dir="auto"]');
      if (wrap && wrap.closest('[role="article"]') === el && !isLinkOnlyContainer(wrap)) continue;
      if (wantNames.indexOf(norm(a.textContent)) !== -1) return true;
    }
    return false;
  }

  function isReplyToWaydidi(el, wantNames) {
    if (!wantNames.length) return false;
    var lp = labelParts(el);
    return Boolean(lp.target && matchesAnyName(lp.target, wantNames));
  }

  function mentionsWaydidiInBody(el, wantNames) {
    if (!wantNames.length) return false;
    var links = el.querySelectorAll('div[dir="auto"] a[href]');
    for (var i = 0; i < links.length; i++) {
      var a = links[i];
      if (a.closest('[role="article"]') !== el) continue;
      var txt = norm((a.textContent || "").replace(/^@+/, ""));
      if (wantNames.indexOf(txt) !== -1) return true;
    }
    return false;
  }

  function commentArticles(doc) {
    var list = doc.querySelectorAll('[role="article"]'), out = [];
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (hasOwnComposer(el) || isPostArticle(el)) continue;
      out.push(el);
    }
    return out;
  }

  function findWaydidiArticles(articles, wantNames, prefixLetters) {
    var mine = [];
    for (var i = 0; i < articles.length; i++) {
      var el = articles[i];
      if (isAuthoredByWaydidi(el, wantNames)) { mine.push(el); continue; }
      if (prefixLetters.length >= 20 && letters(extractReplyBody(el)).indexOf(prefixLetters) !== -1) mine.push(el);
    }
    return mine;
  }

  function threadScopeFor(w, doc) {
    var li = w.closest && w.closest("li");
    if (li && li !== doc.body) {
      var up = w, steps = 0;
      while (up && up !== li && steps <= 2) { up = up.parentElement; steps++; }
      if (up === li) return li;
    }
    var scope = w, cur = w.parentElement;
    for (var depth = 0; depth < 2 && cur && cur !== doc.body && cur !== doc.documentElement; depth++, cur = cur.parentElement) {
      if (cur.getAttribute && cur.getAttribute("role") === "article") break;
      var inside = cur.querySelectorAll('[role="article"]');
      var hasPrior = false;
      for (var i = 0; i < inside.length; i++) {
        if (inside[i] !== w && (inside[i].compareDocumentPosition(w) & 4)) { hasPrior = true; break; }
      }
      if (hasPrior) break;
      scope = cur;
    }
    return scope;
  }

  /**
   * Pure PDPA-safe follow-up reply reader: finds traveler replies to Waydidi's own comment(s) on the post.
   * Never returns commenter names, profile URLs, or aria-labels; self-excludes Waydidi's own comments and replies.
   */
  function findFollowupReplies(doc, opts) {
    opts = opts || {};
    var wantNames = (opts.names || []).map(function (n) { return norm(n); }).filter(Boolean);
    var prefixLetters = letters(opts.commentPrefix || "");
    var articles = commentArticles(doc);
    var waydidiNodes = findWaydidiArticles(articles, wantNames, prefixLetters);
    var candidates = [];
    function addCand(node) {
      if (candidates.indexOf(node) === -1) candidates.push(node);
    }

    for (var i = 0; i < waydidiNodes.length; i++) {
      var w = waydidiNodes[i];
      // 1. Nested [role="article"] directly inside Waydidi's comment node.
      var nested = w.querySelectorAll('[role="article"]');
      for (var j = 0; j < nested.length; j++) addCand(nested[j]);

      // 2. Scoped thread wrapper (up to 2 ancestor levels / enclosing <li>, stopping before unrelated prior comments).
      var scope = threadScopeFor(w, doc);
      if (scope && scope !== w) {
        var inScope = scope.querySelectorAll('[role="article"]');
        var isLiScope = scope.tagName === "LI";
        for (var k = 0; k < inScope.length; k++) {
          var n = inScope[k];
          if (n === w || !(w.compareDocumentPosition(n) & 4)) continue;
          var deeper = n.parentElement !== w.parentElement;
          var isReplyLabel = REPLY_LABEL_RE.test(n.getAttribute("aria-label") || "");
          if (isLiScope || deeper || isReplyLabel) addCand(n);
        }
      }

      // 3. Flat immediately-following sibling comment that explicitly @mentions a Waydidi name in its body.
      var idx = articles.indexOf(w);
      if (idx !== -1 && idx + 1 < articles.length) {
        var next = articles[idx + 1];
        if (mentionsWaydidiInBody(next, wantNames)) addCand(next);
      }
    }

    // 4. Explicit "Reply by <traveler> to <Waydidi>" aria-label anywhere among comment articles.
    for (var a = 0; a < articles.length; a++) {
      if (isReplyToWaydidi(articles[a], wantNames)) addCand(articles[a]);
    }

    var out = [], seenText = {};
    for (var c = 0; c < candidates.length; c++) {
      var cand = candidates[c];
      if (cand.querySelector('[contenteditable="true"]')) continue;
      if (isPostArticle(cand)) continue;
      if (isAuthoredByWaydidi(cand, wantNames)) continue;
      var body = extractReplyBody(cand);
      if (body.length < 2) continue;
      if (prefixLetters.length >= 20 && letters(body).indexOf(prefixLetters) !== -1) continue;
      var dedupKey = body.toLowerCase();
      if (seenText[dedupKey]) continue;
      seenText[dedupKey] = true;
      out.push(body);
    }
    return out;
  }

  /**
   * Expands at most one collapsed "View replies" toggle strictly inside each Waydidi comment's thread container.
   * Uses normal .click() (zero isTrusted bypass), never clicks links or Like/Reply/Post buttons.
   */
  function expandWaydidiReplies(doc, opts) {
    opts = opts || {};
    var wantNames = (opts.names || []).map(function (n) { return norm(n); }).filter(Boolean);
    var prefixLetters = letters(opts.commentPrefix || "");
    var articles = commentArticles(doc);
    var waydidiNodes = findWaydidiArticles(articles, wantNames, prefixLetters);
    var clicked = 0;
    for (var i = 0; i < waydidiNodes.length; i++) {
      var scope = threadScopeFor(waydidiNodes[i], doc) || waydidiNodes[i];
      var buttons = scope.querySelectorAll('[role="button"], button');
      for (var j = 0; j < buttons.length; j++) {
        var b = buttons[j];
        if (b.tagName === "A" || b.closest("a")) continue;
        if (expandedReplyToggles && expandedReplyToggles.has(b)) continue;
        var label = (b.textContent || b.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
        if (!VIEW_REPLIES_RE.test(label)) continue;
        if (expandedReplyToggles) expandedReplyToggles.add(b);
        b.click();
        clicked++;
        break; // max 1 toggle click per Waydidi comment
      }
    }
    return clicked;
  }

  root.WaydidiLeads = Object.assign(root.WaydidiLeads || {}, { sanitizeComment: sanitizeComment, stripPromotionalSignoff: stripPromotionalSignoff, findCommentBox: findCommentBox, fillComment: fillComment, ourComments: ourComments, commentsLike: commentsLike, submitComment: submitComment, tagName: tagName, isSalesComment: isSalesComment, unavailablePage: unavailablePage, commentsDisabled: commentsDisabled, loginRequiredPage: loginRequiredPage, attachPicture: attachPicture, likePost: likePost, details: details, findFollowupReplies: findFollowupReplies, expandWaydidiReplies: expandWaydidiReplies });
})(typeof window !== "undefined" ? window : globalThis);
