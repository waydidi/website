// Reads the posts that are already on screen in a Facebook group page. It only reads: no clicking, scrolling or
// requests. It returns the link and text of each post, plus the group name. It never reads who wrote a post (names
// and profile links are personal data we do not need). The server checks every link again (lib/fb-leads-rules.ts).
(function (root) {
  "use strict";

  var POST_LINK = /\/groups\/[^/?#]+\/(?:posts|permalink)\/(?:\d+|pfbid[A-Za-z0-9]+)/;
  var COMMENT = /[?&](?:reply_)?comment_id=/;
  var MIN_TEXT = 15;
  // Facebook marks a feed post in different ways depending on the version a person is shown: a numbered feed item
  // (aria-posinset), a direct child of the feed, or role="article" (which newer versions use for comments). A post is
  // the outermost of these; anything of these inside it is a comment.
  var UNIT = '[role="feed"] > div, [aria-posinset], [role="article"]';
  // These attributes have been stable for years; the last resort is the longest text in the post, outside comments.
  var MESSAGE = '[data-ad-rendering-role="story_message"], [data-ad-comet-preview="message"], [data-ad-preview="message"]';

  function groupName(doc) {
    // The joined-groups feed mixes many groups; its page title is not a group name (the server uses the group id).
    if (doc.location && /^\/groups\/(?:feed|discover|joins|search|create)(?:\/|$)/.test(doc.location.pathname)) return "";
    var name = (doc.title || "")
      .replace(/^\(\d+\+?\)\s*/, "")
      .replace(/\s*[|–-]\s*Facebook\s*$/i, "")
      .trim();
    return /^facebook$/i.test(name) ? "" : name; // a page that is still loading is titled just "Facebook"
  }

  /** The posts on the page: the outermost feed items (an item inside another one is a comment). */
  function units(doc) {
    var all = doc.querySelectorAll(UNIT), out = [];
    for (var i = 0; i < all.length; i++) {
      var parent = all[i].parentElement && all[i].parentElement.closest(UNIT);
      if (!parent) out.push(all[i]);
    }
    return out;
  }

  /**
   * Inside a comment of this post, not the post itself. Newer layout (numbered feed items): every role="article" in the
   * post is a comment. Older layout: the post is the outermost role="article" and comments are articles inside it.
   */
  function inComment(el, unit) {
    var c = el.closest('[role="article"]');
    if (!c || c === unit || !unit.contains(c)) return false;
    if (unit.matches("[aria-posinset]") || unit.querySelector("[aria-posinset]")) return true;
    var outer = c.parentElement && c.parentElement.closest('[role="article"]');
    return Boolean(outer && (outer === unit || unit.contains(outer)));
  }

  function absolute(href, doc) {
    var base = /^https?:\/\//.test(doc.baseURI || "") ? doc.baseURI : "https://www.facebook.com/";
    try { return new URL(href, base).href; } catch { return ""; }
  }

  /** The group in the page address (/groups/<id or name>/), for links built from a post number. */
  function groupKey(doc) {
    var m = doc.location && /^\/groups\/([A-Za-z0-9._-]+)\/?/.exec(doc.location.pathname);
    return m && !/^(?:feed|discover|joins|search|create)$/.test(m[1]) ? m[1] : "";
  }

  function postUrl(unit, doc) {
    var links = unit.querySelectorAll("a[href], a[data-waydidi-href]"), fromComment = "", fromPhoto = "";
    for (var i = 0; i < links.length; i++) {
      // data-waydidi-href: the address page-world.js found in the page's own data for a link Facebook keeps hidden.
      var real = links[i].getAttribute("href") || "", found = links[i].getAttribute("data-waydidi-href") || "";
      var href = POST_LINK.test(real) ? real : found || real;
      // A photo in a group post links to /photo/?fbid=…&set=gm.<post> (or pcb.<post>): the post number, as a backup.
      var set = /[?&]set=(?:gm|pcb)\.(\d{5,25})(?:&|$)/.exec(href);
      if (set && !fromPhoto && groupKey(doc)) fromPhoto = "https://www.facebook.com/groups/" + groupKey(doc) + "/posts/" + set[1] + "/";
      if (!POST_LINK.test(href)) continue;
      // A comment's link is the post's link plus ?comment_id=…: use it only when the post's own link is missing.
      if (COMMENT.test(href)) { if (!fromComment) fromComment = absolute(href.split("?")[0], doc); continue; }
      var url = absolute(href, doc);
      if (url) return url;
    }
    return fromComment || fromPhoto;
  }

  // Facebook hides a post's link: the time next to the author's name is a link with no address ("?__cft__…") until a
  // mouse moves over it, and then Facebook fills in the real address. These are the links that may be it.
  /** The small area around the author's name and time, as opposed to the post's message or buttons below it. */
  function postHeader(unit) {
    var name = unit.querySelector('[data-ad-rendering-role="profile_name"]');
    var header = name && name.closest("span[dir]") && name.closest("span[dir]").parentElement;
    return { header: header || unit, name: name };
  }

  function hiddenTimeLinks(unit) {
    var h = postHeader(unit), name = h.name, scope = h.header, out = [];
    var links = scope.querySelectorAll("a[href]");
    for (var i = 0; i < links.length; i++) {
      var href = links[i].getAttribute("href") || "";
      if (/^(?:\?|#|\/\?)/.test(href) && !links[i].closest(MESSAGE) && !(name && name.contains(links[i]))) out.push(links[i]);
    }
    return out;
  }

  var MAX_TRIES = 3;
  var tries = typeof WeakMap === "function" ? new WeakMap() : null;
  /**
   * For each post on screen whose link is hidden, asks for the address three ways (up to 3 tries per link, on later
   * screens too, since Facebook may not be ready the first time):
   * 1. a simulated mouse over the time link (Facebook fills the address on hover);
   * 2. keyboard focus on it, like pressing Tab (links must have their address for keyboard users; the browser treats
   *    focus as genuine). No scrolling, and the previous focus is put back;
   * 3. page-world.js reads the address from the page's own data and marks the link (data-waydidi-href).
   * Never clicks. Returns how many links were tried (the caller waits a moment before reading the page again).
   */
  function revealLinks(doc) {
    var list = units(doc), count = 0, win = doc.defaultView;
    if (!tries || !win) return 0;
    for (var i = 0; i < list.length; i++) {
      if (postUrl(list[i], doc) || postText(list[i]).length < MIN_TEXT) continue;
      hiddenTimeLinks(list[i]).forEach(function (a) {
        var n = tries.get(a) || 0;
        if (n >= MAX_TRIES) return;
        tries.set(a, n + 1);
        count++;
        ["pointerover", "pointerenter", "mouseover", "mouseenter", "mousemove"].forEach(function (type) {
          var Ctor = type.indexOf("pointer") === 0 && win.PointerEvent ? win.PointerEvent : win.MouseEvent;
          a.dispatchEvent(new Ctor(type, { bubbles: type !== "mouseenter" && type !== "pointerenter", cancelable: true, view: win }));
        });
        var before = doc.activeElement;
        try { a.focus({ preventScroll: true }); } catch { /* not focusable */ }
        if (before && before !== a && typeof before.focus === "function" && before !== doc.body) { try { before.focus({ preventScroll: true }); } catch { /* ignore */ } }
        else if (doc.activeElement === a) a.blur();
      });
    }
    if (count) doc.dispatchEvent(new win.CustomEvent("waydidi:reveal"));
    return count;
  }

  function postText(unit) {
    var best = "";
    function consider(el) {
      if (inComment(el, unit)) return;
      if (el.closest('a, [role="button"], [role="toolbar"], [role="navigation"]')) return;
      var text = (el.innerText || el.textContent || "").replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim()
        .replace(/(?:…|\.\.\.)?\s*(?:See more|ดูเพิ่มเติม|查看更多|显示更多|展开)\s*$/i, "").trim(); // the "See more" button's label
      if (text.length > best.length) best = text;
    }
    var marked = unit.querySelectorAll(MESSAGE);
    for (var i = 0; i < marked.length; i++) consider(marked[i]);
    if (best) return best;
    var blocks = unit.querySelectorAll('div[dir="auto"], span[dir="auto"]');
    for (var j = 0; j < blocks.length; j++) consider(blocks[j]);
    return best;
  }

  /** The posts on the page now: [{ url, text, groupName }]. Posts without a link or with very little text are left out. */
  function findPosts(doc, options) {
    var name = groupName(doc), seen = {}, posts = [], list = units(doc), names = (options && options.names) || [];
    for (var i = 0; i < list.length; i++) {
      var url = postUrl(list[i], doc), text = postText(list[i]);
      if (!url || text.length < MIN_TEXT || seen[url]) continue;
      seen[url] = true;
      var skip = pageSkip(list[i], names), post = { url: url, text: text, groupName: name };
      if (skip) post.skip = skip;
      posts.push(post);
    }
    return posts;
  }

  // The "See more" button at the end of a long post's text (English, Thai, Chinese, Russian, Korean).
  var SEE_MORE = /^(?:see more|ดูเพิ่มเติม|查看更多|显示更多|展开|ещё|еще|показать полностью|더 보기)$/i;
  var expanded = typeof WeakSet === "function" ? new WeakSet() : null;
  /**
   * Owner's choice: during a Collect run, taps the "See more" button inside each post's text once, so the whole post is
   * read (contact details and conditions are often at the end). Only a button inside the message, never a link, so it
   * opens nothing. Returns how many were tapped (the caller waits a moment before reading).
   */
  function expandPosts(doc) {
    var list = units(doc), count = 0;
    if (!expanded) return 0;
    for (var i = 0; i < list.length; i++) {
      var buttons = list[i].querySelectorAll(MESSAGE.split(", ").map(function (m) { return m + ' [role="button"]'; }).join(", ") + ', div[dir="auto"] [role="button"]');
      for (var j = 0; j < buttons.length; j++) {
        var b = buttons[j];
        if (expanded.has(b) || b.closest("a") || inComment(b, list[i]) || !SEE_MORE.test((b.textContent || "").trim())) continue;
        expanded.add(b);
        b.click();
        count++;
        break; // one per post
      }
    }
    return count;
  }

  // Facebook's note when the author or an admin closed the comments (English, Thai, Chinese, Russian, Korean).
  var COMMENTS_OFF = /turned off commenting for this post|commenting has been turned off|ปิดการแสดงความคิดเห็นสำหรับโพสต์นี้|ปิดการแสดงความคิดเห็น|关闭了(?:此帖的)?评论|已关闭评论|отключил[аи]? комментари|댓글 기능을 해제/i;
  // Minimum visible or reported comments required before drafting (OR rule: skip if admin/moderator OR < 2 comments).
  var MIN_COMMENTS = 2;
  // Facebook's small Admin/Moderator badge next to a poster's name in a group (not a comment's author). Owner's rule:
  // never collect the group's own admin/moderator posts. Checked strictly outside the post message and comments.
  var ADMIN_BADGE = /^(?:(?:group\s+)?admin|(?:group\s+)?moderator|แอดมิน|ผู้ดูแล(?:กลุ่ม)?|ผู้ช่วยผู้ดูแล|ผู้ควบคุม|管理员|管理員|版主|администратор|модератор|관리자|운영자)$/i;
  var BLOCK_OR_MSG = MESSAGE + ', [role="article"], article, div, p, h1, h2, h3, h4, ul, ol, blockquote, [contenteditable="true"]';

  function fallbackMessageEl(unit) {
    if (unit.querySelector(MESSAGE)) return null;
    var best = null, bestLen = 0;
    var blocks = unit.querySelectorAll('div[dir="auto"], span[dir="auto"]');
    for (var i = 0; i < blocks.length; i++) {
      var el = blocks[i];
      if (inComment(el, unit)) continue;
      if (el.closest('a, [role="button"], [role="toolbar"], [role="navigation"]')) continue;
      var len = (el.innerText || el.textContent || "").trim().length;
      if (len > bestLen) { bestLen = len; best = el; }
    }
    return bestLen >= MIN_TEXT ? best : null;
  }

  function isInsideMessage(el, fallbackMsg) {
    if (el.closest(MESSAGE)) return true;
    return Boolean(fallbackMsg && (el === fallbackMsg || fallbackMsg.contains(el)));
  }

  function isGroupAdminPost(unit) {
    var header = postHeader(unit).header, fallbackMsg = fallbackMessageEl(unit);
    var nodes = header.querySelectorAll("span, div, a, strong, b");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (isInsideMessage(el, fallbackMsg) || inComment(el, unit)) continue;
      for (var c = el.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3 && ADMIN_BADGE.test(String(c.nodeValue || "").replace(/\s+/g, " ").trim())) return true;
      }
      if (fallbackMsg && el.contains(fallbackMsg)) continue;
      if (el.querySelector(BLOCK_OR_MSG)) continue;
      if (ADMIN_BADGE.test((el.textContent || "").replace(/\s+/g, " ").trim())) return true;
    }
    return false;
  }

  var COMMENT_COUNT_BEFORE = /(?:^|[\s·•(])(\d{1,3}(?:[,\s\u00a0]\d{3})+|\d+(?:[.,]\d+)?)\s*(k|m|พัน|หมื่น|แสน|ล้าน|千|万|萬|тыс\.?|млн\.?)?\s*(?:comments?(?=$|[\s·•),.!?;:])|ความคิดเห็น|条评论|條評論|則留言|条回复|條回覆|комментари(?:й|я|ев))/i;
  var COMMENT_COUNT_AFTER = /댓글\s*(\d{1,3}(?:[,\s\u00a0]\d{3})+|\d+(?:[.,]\d+)?)\s*(k|m|천|만)?\s*개?/i;

  function parseCompactCount(numStr, unitStr) {
    var raw = String(numStr || "").trim();
    if (!raw) return 0;
    var u = String(unitStr || "").trim().toLowerCase();
    var mult = 1;
    if (u === "k" || u === "พัน" || u === "千" || u === "천" || /^тыс\.?$/.test(u)) mult = 1000;
    else if (u === "หมื่น" || u === "万" || u === "萬" || u === "만") mult = 10000;
    else if (u === "แสน") mult = 100000;
    else if (u === "m" || u === "ล้าน" || /^млн\.?$/.test(u)) mult = 1000000;
    var n = mult > 1
      ? parseFloat(raw.replace(/[\s\u00a0]+/g, "").replace(",", "."))
      : parseInt(raw.replace(/[,\s\u00a0]/g, ""), 10);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.round(n * mult);
  }

  function parseCommentLabel(text) {
    var s = String(text || "").replace(/\s+/g, " ").trim();
    if (!s || s.length > 100) return 0;
    var m = COMMENT_COUNT_BEFORE.exec(s);
    if (m) return parseCompactCount(m[1], m[2]);
    m = COMMENT_COUNT_AFTER.exec(s);
    if (m) return parseCompactCount(m[1], m[2]);
    return 0;
  }

  /** Number of comments on a post: max of parsed summary count (outside message/comments) and visible comment articles. */
  function commentCount(unit) {
    var parsed = 0, fallbackMsg = fallbackMessageEl(unit);
    var nodes = unit.querySelectorAll('span, div, a, [role="button"]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (isInsideMessage(el, fallbackMsg) || inComment(el, unit)) continue;
      if (el.querySelector(MESSAGE + ', [role="article"]') || (fallbackMsg && el.contains(fallbackMsg))) continue;
      var aria = el.getAttribute("aria-label");
      if (aria) {
        var fromAria = parseCommentLabel(aria);
        if (fromAria > parsed) parsed = fromAria;
      }
      var text = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (text && text.length <= 60) {
        var fromText = parseCommentLabel(text);
        if (fromText > parsed) parsed = fromText;
      }
    }
    var articles = unit.querySelectorAll('[role="article"]'), visible = 0;
    for (var j = 0; j < articles.length; j++) {
      var art = articles[j];
      if (!inComment(art, unit)) continue;
      if (art.querySelector('[contenteditable="true"]')) continue;
      visible++;
    }
    return Math.max(parsed, visible);
  }

  /**
   * Why Waydidi should not comment, from the page itself: comments are turned off, or Waydidi already commented (a
   * visible comment by one of the names in Settings) or reacted (the reaction button is already pressed by the account
   * that is browsing). Names are only compared here; they are never sent. Comments hidden behind "View more comments"
   * cannot be seen.
   */
  // Same rule as replier.js: aria-pressed decides when present ("true"/"false"); fallback only matches explicit
  // "Remove Like" / "Unlike" labels, never "Like, press and hold to change reaction" ("change" / "เปลี่ยน" / "更改").
  var LIKED_ONLY = /^(remove like|unlike)\b|เลิกถูกใจ|ยกเลิกการถูกใจ|ยกเลิกถูกใจ|取消赞|取消讚|убрать «нравится»|좋아요 취소/i;
  function liked(button) {
    var pressed = button.getAttribute("aria-pressed");
    if (pressed === "true" || pressed === "false") return pressed === "true";
    return LIKED_ONLY.test(button.getAttribute("aria-label") || "");
  }

  function pageSkip(unit, names) {
    if (COMMENTS_OFF.test(unit.textContent || "")) return "commenting_disabled";
    if (isGroupAdminPost(unit)) return "group_admin";
    var want = names.map(function (n) { return String(n).trim().toLowerCase(); }).filter(Boolean);
    if (want.length) {
      var comments = unit.querySelectorAll('[role="article"]');
      for (var i = 0; i < comments.length; i++) {
        if (comments[i] === unit) continue;
        var label = (comments[i].getAttribute("aria-label") || "").toLowerCase();
        if (want.some(function (n) { return label.indexOf(n) !== -1; })) return "already_engaged";
        var links = comments[i].querySelectorAll("a");
        for (var j = 0; j < links.length; j++) if (want.indexOf((links[j].textContent || "").trim().toLowerCase()) !== -1) return "already_engaged";
      }
    }
    var like = unit.querySelector('[data-ad-rendering-role="like_button"]');
    var button = like && like.closest('[role="button"]');
    if (button && liked(button)) return "already_engaged";
    if (commentCount(unit) < MIN_COMMENTS) return "few_comments";
    return "";
  }

  /** What the page shows, for the popup when no post can be read: posts on screen, with a post link, with text. */
  function diagnose(doc) {
    // hidden: posts whose time link has no address; hovered/focused: tries made; pageData: links found by page-world.js.
    var d = { articles: 0, withLink: 0, withText: 0, readable: 0, hidden: 0, tried: 0, pageData: 0 }, list = units(doc);
    for (var i = 0; i < list.length; i++) {
      d.articles++;
      var link = Boolean(postUrl(list[i], doc)), text = postText(list[i]).length >= MIN_TEXT;
      if (link) d.withLink++;
      if (text) d.withText++;
      if (link && text) d.readable++;
      var hidden = hiddenTimeLinks(list[i]);
      if (hidden.length) d.hidden++;
      hidden.forEach(function (a) { d.tried += tries ? tries.get(a) || 0 : 0; });
      if (list[i].querySelector("a[data-waydidi-href]")) d.pageData++;
    }
    return d;
  }

  /**
   * An anonymous outline of the feed for the developer, when posts cannot be read: element names, roles and the few
   * attributes the reader uses, link shapes with every number and id replaced, and text replaced by its length.
   * No words, names or ids leave the page.
   */
  function sample(doc) {
    var KEEP = ["role", "aria-posinset", "dir", "data-ad-rendering-role", "data-ad-comet-preview", "data-ad-preview", "data-pagelet"];
    var VALUE = { role: true, dir: true, "data-ad-rendering-role": true, "data-ad-comet-preview": true, "data-ad-preview": true, "data-pagelet": true };
    var lines = [], budget = 1500;
    function shapeHref(h) {
      return h.replace(/^https?:\/\/[^/]+/, "")
        .replace(/pfbid[A-Za-z0-9]+/g, "pfbidX")
        .replace(/\d+/g, "N")
        .replace(/\?.*$/, function (q) { return "?" + q.slice(1).split("&").map(function (kv) { return kv.split("=")[0]; }).join("&"); })
        .replace(/\/groups\/[^/?#]+/, function (g) { return /\/groups\/N$/.test(g) ? g : "/groups/NAME"; })
        .replace(/^\/(?!groups|photo|watch|reel|permalink|story|share|hashtag|profile)[^/?#]+/, "/NAME");
    }
    function walk(el, depth) {
      if (budget-- <= 0 || depth > 40) return;
      var attrs = [];
      KEEP.forEach(function (a) {
        if (el.hasAttribute(a)) attrs.push(VALUE[a] ? a + "=" + String(el.getAttribute(a)).replace(/\d+/g, "N").slice(0, 40) : a);
      });
      if (el.tagName === "A") attrs.push("href=" + shapeHref(el.getAttribute("href") || "(none)"));
      if (el.tagName === "A" && el.hasAttribute("data-waydidi-href")) attrs.push("found=" + shapeHref(el.getAttribute("data-waydidi-href")));
      var own = 0;
      for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3) own += n.textContent.trim().length;
      var kids = el.children;
      // Plain wrappers with one child and nothing of interest are folded away to keep the outline short.
      if (!attrs.length && !own && kids.length === 1 && el.tagName === "DIV") return walk(kids[0], depth);
      if (el.tagName === "SVG" || el.tagName === "svg" || el.tagName === "IMG" || el.tagName === "VIDEO") { lines.push(new Array(depth + 1).join(" ") + el.tagName.toLowerCase()); return; }
      lines.push(new Array(depth + 1).join(" ") + el.tagName.toLowerCase() + (attrs.length ? " [" + attrs.join(" ") + "]" : "") + (own ? " (text " + own + ")" : ""));
      for (var i = 0; i < kids.length; i++) walk(kids[i], depth + 1);
    }
    var feed = doc.querySelector('[role="feed"]');
    lines.push("page=" + shapeHref(doc.location ? doc.location.pathname : "") + " feed=" + Boolean(feed) + " " + JSON.stringify(diagnose(doc)));
    var list = units(doc).slice(0, 3);
    if (!list.length) list = [feed || doc.querySelector('[role="main"]') || doc.body];
    list.forEach(function (el) { walk(el, 0); lines.push("----"); });
    return lines.join("\n").slice(0, 20000);
  }

  // Personal life-update, travel-diary, family-adventure, vlog, trip-recap, photo-dump, and storytelling posts that
  // should never be sent as leads (even when they end with a casual engagement sign-off like "Who's been?" or
  // "What should we add to our bucket list?"). Kept in lockstep with lib/fb-leads-rules.ts -> isLifestyleStoryPost.
  var STORY_PRACTICAL_GUARD = new RegExp(
    [
      "\\b(?:driver|chauffeur|transfer|transfers|taxi|taxis|grab|bolt|minivan|minibus|shuttle|pick[- ]?up|drop[- ]?off|ferry|ferries|speedboat|speed\\s+boat|longtail|private\\s+(?:van|car|driver|tour|boat|transfer|trip)|day\\s*trips?|guided\\s+tours?|island\\s+tours?|boat\\s+tours?|tour\\s+(?:company|operator|guide|agency)|car\\s+rental|scooter\\s+rental|motorbike\\s+rental|rent\\s+(?:a\\s+)?(?:car|van|scooter|motorbike|bike|boat))\\b",
      "\\b(?:need|needing|looking\\s+for|book(?:ing)?|hire|hiring|want(?:ing)?|recommend|suggest|find(?:ing)?)\\b[^.!?\\n]{0,45}\\b(?:van|car|driver|taxi|tour|tours|transfer|ferry|boat|transport|ride|hotel|resort|villa|bungalow|accommodation|accomodation|stay|guide|operator|agency|company|airport|pier|ticket|tickets)\\b",
      "\\b(?:how\\s+(?:do|can|should|to)\\s+(?:(?:we|i|you)\\s+)?(?:get|go|travel|reach|book|arrange|transfer)|best\\s+way\\s+to\\s+(?:get|go|travel|reach)|(?:from|to)\\s+(?:[a-z]+\\s+){0,2}(?:airport|pier|port|station)|how\\s+far\\s+is|how\\s+long\\s+(?:does|is)\\s+(?:the\\s+)?(?:drive|ride|trip|ferry|boat|transfer)|how\\s+much\\b(?:\\s*(?:\\?|is|are|does|do|would|should|for|to|per|baht|thb|\\$|usd|eur|gbp)|(?=[\\s,.;!?]*$))|what(?:'|’)?s\\s+the\\s+(?:cost|price|rate|fare)|what\\s+is\\s+the\\s+(?:cost|price|rate|fare)|quote\\s+for|where\\s+(?:is\\s+the\\s+best|should\\s+(?:we|i)|can\\s+(?:we|i)|to)\\s+(?:stay|book|rent|exchange|get\\s+a\\s+(?:sim|taxi|ferry|ticket|visa))|best\\s+(?:family\\s+)?(?:area|beach|hotel|resort|place)\\s+to\\s+stay|itinerary\\s+(?:help|advice|check|feedback|review)|help\\s+(?:us\\s+)?(?:plan|with\\s+our\\s+itinerary|book)|visa\\s+(?:rules?|extension|run|on\\s+arrival|exempt))\\b",
      "คนขับ|รถตู้|รถรับส่ง|รับส่งสนามบิน|เหมารถ|เหมาวัน|เช่ารถ|แท็กซี่|หา(?:รถ|คนขับ|ทัวร์|ที่พัก|โรงแรม|เรือ)|จอง(?:รถ|ทัวร์|เรือ|ที่พัก|โรงแรม)|ไปยังไง|เดินทางยังไง|เดินทางอย่างไร|จากสนามบิน|ไปสนามบิน|จากท่าเรือ|ไปท่าเรือ|ราคาเท่าไหร่|ราคาเท่าไร|กี่บาท|พักแถวไหนดี|แนะนำ(?:ที่พัก|โรงแรม|คนขับ|รถ|ทัวร์|เรือ)|(?:ขอ|ใครมี|หา)\\s*รีวิว",
      "包车|接机|送机|拼车|租车|司机|一日游|船票|怎么去|怎么坐车|多少钱|求推荐(?:司机|包车|酒店|住宿|一日游|行程)|住哪里",
      "трансфер|такси|водител|экскурси|аренда\\s+авто|паром|как\\s+добраться|сколько\\s+стоит|где\\s+лучше\\s+остановиться",
      "기사님|택시|픽업|샌딩|투어|렌트카|페리|어떻게\\s*가|얼마|어디서\\s*묵",
    ].join("|"),
    "i"
  );

  var STORY_STRONG = new RegExp(
    [
      "\\b(?:round\\s+the\\s+world|around\\s+the\\s+world)\\s+(?:adventure|trip|journey|travels?|travell?ing)\\b",
      "\\b(?:the|our|my)\\s+(?:(?:round|around)\\s+the\\s+world\\s+)?(?:family\\s+)?(?:adventure|journey)\\s+continues\\b",
      "\\bfamily\\s+adventure\\s+(?:around|round)\\s+the\\s+world\\b",
      "\\b(?:life\\s+update|travel\\s+(?:diary|vlog|blog|journal)|trip\\s+recap|(?:weekly|monthly|yearly)\\s+recap|photo\\s+dump|picture\\s+dump|camera\\s+roll\\s+dump|living\\s+(?:our|my)\\s+best\\s+life)\\b",
      "\\b(?:new\\s+(?:vlog|youtube\\s+video|blog\\s+post)|vlog\\s+(?:is\\s+(?:up|live|out)|episode)|follow\\s+(?:our|my)\\s+(?:journey|adventure|travels?|story)|come\\s+along\\s+(?:with\\s+us|on\\s+(?:our|my)\\s+(?:journey|adventure)))\\b",
      "\\bjust\\s+sharing\\s+(?:our|my)\\s+(?:trip|photos?|pictures?|pics?|story|journey|adventure|memories|experience|update)\\b",
      "\\b(?:day|week|month|chapter)\\s+\\d{1,3}\\s+of\\s+(?:our|my)\\s+(?:trip|adventure|journey|travels?|(?:round|around)\\s+the\\s+world|thailand\\s+(?:trip|adventure|journey))\\b",
      "\\bmemories\\s+(?:we(?:'|’)?ll|i(?:'|’)?ll)\\s+never\\s+forget\\b",
      "บันทึกการเดินทาง|เล่าสู่กันฟัง|แชร์ประสบการณ์(?:เที่ยว|ท่องเที่ยว|ทริป)?|อัปเดตชีวิต|อัพเดตชีวิต|รีวิวทริป|รวมภาพทริป|เก็บภาพความทรงจำ|ความทรงจำดีๆ|ไดอารี่(?:การเดินทาง|ท่องเที่ยว)|บล็อกท่องเที่ยว|ติดตามการเดินทางของ(?:เรา|ผม|ฉัน)",
      "旅行日记|旅游日记|游记分享|分享一下我们的(?:旅程|旅行|行程|故事|照片)|记录一下(?:我们|我)的(?:旅程|旅行|生活)|生活更新|旅居日记|环游世界|旅行vlog|照片合集",
      "дневник\\s+путешестви|наше\\s+путешествие\\s+продолжается|кругосветн(?:ое|ого)\\s+путешестви|делюсь\\s+(?:нашим|своим)\\s+(?:путешествием|опытом|фото|впечатлениями)|итоги\\s+(?:поездки|путешествия)|фотоотч[её]т|тревел[- ]?влог",
      "여행\\s*일기|여행\\s*브이로그|세계\\s*일주|가족\\s*여행\\s*(?:기록|이야기|일기)|여행\\s*기록\\s*공유|근황\\s*공유|사진\\s*방출|잊지\\s*못할\\s*추억",
    ].join("|"),
    "i"
  );

  var STORY_HASHTAGS_STRONG = /#(?:roundtheworld|travell?ingtheworld|aroundtheworld|familyadventure|travelvlog|travelblog(?:ger)?|traveldiary|traveljournal|photodump|lifeupdate|nomadlife|digitalnomad|worldschooling|fulltimetravel|livingourbestlife|followourjourney|triprecap)\b/i;

  var STORY_NARRATIVE = [
    /\b(?:(?:adventure|journey)\s+continues|(?:off\s+to|heading\s+to|on\s+to)\s+(?:our|my)\s+next\s+(?:destination|stop|adventure|chapter)|pack(?:ing)?\s+up\s+and\s+head(?:ing)?\s+to\s+(?:our|my)\s+next)\b/i,
    /\b(?:memories\s+for\s+a\s+lifetime|making\s+(?:so\s+many\s+)?memories|new\s+places,?\s+new\s+experiences|unforgettable\s+memories)\b/i,
    /\b(?:(?:we(?:'|’)?re|i(?:'|’)?m)\s+loving\s+(?:exploring|every\s+(?:minute|moment|second)|life\s+in)|can(?:'|’)?t\s+wait\s+to\s+see\s+what\s+[^.!?\n]{1,40}\s+has\s+in\s+store|so\s+grateful\s+for\s+this\s+(?:trip|journey|adventure|life))\b/i,
    /\b(?:(?:we(?:'|’)?re|i(?:'|’)?m)\s+on\s+(?:our|my)\s+way\s*!|here\s+we\s+come\s*!|next\s+stop\s*[:.…\-–])/i,
    /\b(?:our\s+family\s+adventure|travell?ing\s+the\s+world|around\s+the\s+world|round\s+the\s+world|after\s+exploring\s+(?:the\s+)?(?:beautiful|amazing|stunning|gorgeous|lovely)|what\s+a\s+(?:trip|journey|adventure)\s*!|until\s+next\s+time)\b/i,
  ];

  var STORY_CASUAL_ASK = /\b(?:who(?:'|’)?s\s+been\s*\?|has\s+anyone\s+been\s*\?|what\s+should\s+(?:we|i)\s+add\s+to\s+(?:our|my)\s+bucket\s+list|any\s+favou?rites\s*\?|where\s+are\s+you\s+heading\s+next|drop\s+your\s+(?:pics?|photos?|favou?rites))\b/i;
  var STORY_HASHTAG_RE = /#[\p{L}\p{N}_]{2,}/gu;

  function isLifestyleStoryPost(text) {
    if (typeof text !== "string" || !text.trim()) return false;
    if (STORY_PRACTICAL_GUARD.test(text)) return false;
    if (STORY_STRONG.test(text) || STORY_HASHTAGS_STRONG.test(text)) return true;
    var hits = 0;
    for (var i = 0; i < STORY_NARRATIVE.length; i++) {
      if (STORY_NARRATIVE[i].test(text)) hits++;
    }
    if (hits >= 2) return true;
    if (hits >= 1) {
      var tags = text.match(STORY_HASHTAG_RE);
      if ((tags && tags.length >= 3) || STORY_CASUAL_ASK.test(text)) return true;
    }
    return false;
  }

  root.WaydidiLeads = Object.assign(root.WaydidiLeads || {}, {
    findPosts: findPosts,
    diagnose: diagnose,
    sample: sample,
    revealLinks: revealLinks,
    expandPosts: expandPosts,
    isGroupAdminPost: isGroupAdminPost,
    commentCount: commentCount,
    isLifestyleStoryPost: isLifestyleStoryPost,
  });
})(typeof window !== "undefined" ? window : globalThis);
