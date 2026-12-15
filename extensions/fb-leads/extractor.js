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

  /** The posts on the page now: [{ url, text, groupName, ageBucket, pinned }]. Posts without a link or with very little text are left out. */
  function findPosts(doc, options) {
    var name = groupName(doc), seen = {}, posts = [], list = units(doc);
    var names = (options && options.names) || [];
    var nowMs = options && typeof options.nowMs === "number" && Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
    for (var i = 0; i < list.length; i++) {
      var url = postUrl(list[i], doc), text = postText(list[i]);
      if (!url || text.length < MIN_TEXT || seen[url]) continue;
      seen[url] = true;
      var skip = pageSkip(list[i], names);
      var post = {
        url: url,
        text: text,
        groupName: name,
        ageBucket: postAgeBucket(list[i], nowMs),
        pinned: isPinnedPost(list[i]),
      };
      if (skip) post.skip = skip;
      posts.push(post);
    }
    return posts;
  }

  // Multilingual relative & calendar timestamp classification (EN, TH, ZH, RU, KO).
  // Pure helper: returns "today" (< 24h / today), "previous" (yesterday or earlier), or "unknown".
  var MONTHS = {
    jan: 1, "jan.": 1, january: 1, "ม.ค.": 1, "มกราคม": 1, "янв": 1, "янв.": 1, "января": 1, "январь": 1,
    feb: 2, "feb.": 2, february: 2, "ก.พ.": 2, "กุมภาพันธ์": 2, "фев": 2, "фев.": 2, "февраля": 2, "февраль": 2,
    mar: 3, "mar.": 3, march: 3, "มี.ค.": 3, "มีนาคม": 3, "мар": 3, "мар.": 3, "марта": 3, "март": 3,
    apr: 4, "apr.": 4, april: 4, "เม.ย.": 4, "เมษายน": 4, "апр": 4, "апр.": 4, "апреля": 4, "апрель": 4,
    may: 5, "may.": 5, "พ.ค.": 5, "พฤษภาคม": 5, "май": 5, "мая": 5,
    jun: 6, "jun.": 6, june: 6, "มิ.ย.": 6, "มิถุนายน": 6, "июн": 6, "июн.": 6, "июня": 6, "июнь": 6,
    jul: 7, "jul.": 7, july: 7, "ก.ค.": 7, "กรกฎาคม": 7, "июл": 7, "июл.": 7, "июля": 7, "июль": 7,
    aug: 8, "aug.": 8, august: 8, "ส.ค.": 8, "สิงหาคม": 8, "авг": 8, "авг.": 8, "августа": 8, "август": 8,
    sep: 9, "sep.": 9, sept: 9, "sept.": 9, september: 9, "ก.ย.": 9, "กันยายน": 9, "сен": 9, "сен.": 9, "сент": 9, "сент.": 9, "сентября": 9, "сентябрь": 9,
    oct: 10, "oct.": 10, october: 10, "ต.ค.": 10, "ตุลาคม": 10, "окт": 10, "окт.": 10, "октября": 10, "октябрь": 10,
    nov: 11, "nov.": 11, november: 11, "พ.ย.": 11, "พฤศจิกายน": 11, "ноя": 11, "ноя.": 11, "ноября": 11, "ноябрь": 11,
    dec: 12, "dec.": 12, december: 12, "ธ.ค.": 12, "ธันวาคม": 12, "дек": 12, "дек.": 12, "декабря": 12, "декабрь": 12,
  };
  var INVISIBLE_RE = /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g;
  var EDGE_PUNCT_RE = /^[\s·•|,\-–—]+|[\s·•|,\-–—]+$/g;
  var JUST_NOW_RE = /^(?:just now|now|เมื่อสักครู่|สักครู่|ตอนนี้|刚刚|剛剛|刚才|剛才|только что|сейчас|방금(?:\s*전)?)$/i;
  var TODAY_WORD_RE = /^(?:today|วันนี้|今天|сегодня|오늘)(?:[\s,]+(?:at|เวลา|в|上午|下午|오전|오후)?[\s\d:apmAPM.น]+)?$/i;
  var YESTERDAY_WORD_RE = /^(?:yesterday|เมื่อวาน(?:นี้)?|昨天|昨日|вчера|어제)(?:[\s,]+(?:at|เวลา|в|上午|下午|오전|오후)?[\s\d:apmAPM.น]+)?$/i;
  var SUB_HOUR_RE = /^(?:about\s+)?(\d{1,4})\s*(?:s|sec|secs|second|seconds|วิ|วินาที|秒|с|сек\.?|секунд[аыу]?|초|m|min|mins|minute|minutes|น\.|นาที|分钟|分鐘|分|мин\.?|минут[аыу]?|분)(?:\s*(?:ago|ที่แล้ว|前|назад|전))?$/i;
  var ONE_UNIT_TODAY_RE = /^(?:(?:about\s+)?(?:a|an)\s+(?:second|sec|minute|min|hour|hr)(?:\s+ago)?|(?:минуту|час)\s+назад)$/i;
  var HOURS_RE = /^(?:about\s+)?(\d{1,3})\s*(?:h|hr|hrs|hour|hours|ชม\.?|ชั่วโมง|小时|小時|时|ч\.?|час(?:а|ов)?|시간)(?:\s*(?:ago|ที่แล้ว|前|назад|전))?$/i;
  var ONE_UNIT_PREV_RE = /^(?:(?:about\s+)?(?:a|an)\s+(?:day|week|month|year)(?:\s+ago)?|(?:день|неделю|месяц|год)\s+назад)$/i;
  var DAYS_PLUS_RE = /^(?:about\s+)?(\d{1,4})\s*(?:d|day|days|w|wk|wks|week|weeks|mo|mos|month|months|y|yr|yrs|year|years|วัน|สัปดาห์|เดือน|ปี|天|日|周|週|星期|个月|個月|年|д\.?|дн\.?|день|дня|дней|нед\.?|недел[иьюя]|мес\.?|месяц(?:а|ев)?|г\.?|год(?:а)?|лет|일|주|개월|달|년)(?:\s*(?:ago|ที่แล้ว|前|назад|전))?$/i;
  var TIME_SUFFIX_RE = /(?:[\s,]+(?:at|เวลา|в)\s+\d{1,2}[:.]\d{2}(?:\s*(?:am|pm|น\.?))?|[\s,]+(?:上午|下午|오전|오후)\s*\d{1,2}[:.]\d{2}|[\s,]+\d{1,2}:\d{2}(?:\s*(?:am|pm))?)$/i;
  var ISO_DATE_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
  var ZH_DATE_RE = /^(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*日$/;
  var KO_DATE_RE = /^(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일$/;
  var DAY_MONTH_RE = /^(\d{1,2})\s+([^\d\s,]+?)(?:[\s,]+(?:พ\.ศ\.?\s*)?(\d{4})(?:\s*г\.?)?)?$/i;
  var MONTH_DAY_RE = /^([A-Za-z.]+)\s+(\d{1,2})(?:[\s,]+(\d{4}))?$/i;

  function compareCalendarDate(year, month, day, nowMs) {
    if (month < 1 || month > 12 || day < 1 || day > 31) return "unknown";
    var ref = typeof nowMs === "number" && Number.isFinite(nowMs) ? new Date(nowMs) : new Date();
    var curYear = ref.getFullYear(), curMonth = ref.getMonth() + 1, curDay = ref.getDate();
    if (year !== null) {
      var y = year >= 2400 ? year - 543 : year; // Thai Buddhist Era (พ.ศ.) -> CE
      if (y < 2000 || y > curYear + 1) return "unknown";
      var targetNum = y * 10000 + month * 100 + day;
      var curNum = curYear * 10000 + curMonth * 100 + curDay;
      if (targetNum === curNum) return "today";
      return targetNum < curNum ? "previous" : "unknown";
    }
    return month === curMonth && day === curDay ? "today" : "previous";
  }

  function classifyPostAge(label, nowMs) {
    if (typeof label !== "string") return "unknown";
    var s = label
      .replace(INVISIBLE_RE, "")
      .replace(/\u00A0/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(EDGE_PUNCT_RE, "")
      .trim();
    if (!s || s.length > 64) return "unknown";

    if (JUST_NOW_RE.test(s) || TODAY_WORD_RE.test(s) || SUB_HOUR_RE.test(s) || ONE_UNIT_TODAY_RE.test(s)) return "today";
    var hm = HOURS_RE.exec(s);
    if (hm) {
      var hrs = parseInt(hm[1], 10);
      return Number.isFinite(hrs) && hrs < 24 ? "today" : "previous";
    }
    if (YESTERDAY_WORD_RE.test(s) || ONE_UNIT_PREV_RE.test(s)) return "previous";
    var dm = DAYS_PLUS_RE.exec(s);
    if (dm && parseInt(dm[1], 10) >= 1) return "previous";

    var datePart = s.replace(TIME_SUFFIX_RE, "").replace(/[\s,]+$/, "");
    var m;
    if ((m = ISO_DATE_RE.exec(datePart))) {
      return compareCalendarDate(parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10), nowMs);
    }
    if ((m = ZH_DATE_RE.exec(datePart)) || (m = KO_DATE_RE.exec(datePart))) {
      return compareCalendarDate(m[1] ? parseInt(m[1], 10) : null, parseInt(m[2], 10), parseInt(m[3], 10), nowMs);
    }
    if ((m = DAY_MONTH_RE.exec(datePart))) {
      var mon = MONTHS[m[2].toLowerCase()];
      if (mon) return compareCalendarDate(m[3] ? parseInt(m[3], 10) : null, mon, parseInt(m[1], 10), nowMs);
    }
    if ((m = MONTH_DAY_RE.exec(datePart))) {
      var mon2 = MONTHS[m[1].toLowerCase()];
      if (mon2) return compareCalendarDate(m[3] ? parseInt(m[3], 10) : null, mon2, parseInt(m[2], 10), nowMs);
    }
    return "unknown";
  }

  function visibleTimeText(el) {
    if (!el) return "";
    if (!el.childNodes || !el.childNodes.length) return el.textContent || "";
    var parts = [];
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 3) {
        parts.push(n.textContent || "");
      } else if (n.nodeType === 1) {
        if (n.getAttribute && n.getAttribute("aria-hidden") === "true") continue;
        parts.push(visibleTimeText(n));
      }
    }
    return parts.join("");
  }

  function classifyNodeTimestamp(el, nowMs) {
    if (!el) return "unknown";
    var attrs = [el.getAttribute && el.getAttribute("aria-label"), el.getAttribute && el.getAttribute("title")];
    for (var i = 0; i < attrs.length; i++) {
      if (!attrs[i]) continue;
      var c = classifyPostAge(attrs[i], nowMs);
      if (c !== "unknown") return c;
    }
    if (el.querySelectorAll) {
      var labeled = el.querySelectorAll("[aria-label], abbr[title], time, [title]");
      for (var j = 0; j < labeled.length; j++) {
        var sub = labeled[j];
        var v = (sub.getAttribute && (sub.getAttribute("aria-label") || sub.getAttribute("title"))) || sub.textContent || "";
        var sc = classifyPostAge(v, nowMs);
        if (sc !== "unknown") return sc;
      }
    }
    var vis = visibleTimeText(el);
    var vc = classifyPostAge(vis, nowMs);
    if (vc !== "unknown") return vc;
    return classifyPostAge(el.textContent || "", nowMs);
  }

  /**
   * Reads only the post's displayed timestamp bucket ("today" | "previous" | "unknown") from header metadata.
   * Never reads author names or profile links (strict zero-PII extraction).
   */
  function postAgeBucket(unit, nowMs) {
    var h = postHeader(unit), name = h.name, scope = h.header;
    var links = scope.querySelectorAll("a[href], a[data-waydidi-href]");
    for (var i = 0; i < links.length; i++) {
      var a = links[i];
      if (inComment(a, unit) || a.closest(MESSAGE) || (name && name.contains(a))) continue;
      var real = a.getAttribute("href") || "", found = a.getAttribute("data-waydidi-href") || "";
      var href = POST_LINK.test(real) ? real : found || real;
      var isPostLink = POST_LINK.test(href) && !COMMENT.test(href);
      var isHiddenTime = /^(?:\?|#|\/\?)/.test(real);
      if (!isPostLink && !isHiddenTime) continue;
      var bucket = classifyNodeTimestamp(a, nowMs);
      if (bucket !== "unknown") return bucket;
    }
    var nodes = scope.querySelectorAll("abbr[title], time, span, a");
    for (var j = 0; j < nodes.length; j++) {
      var el = nodes[j];
      if (inComment(el, unit) || el.closest(MESSAGE) || (name && name.contains(el))) continue;
      if (el.closest('[role="button"], [role="toolbar"]')) continue;
      if (el.tagName !== "ABBR" && el.tagName !== "TIME" && el.children && el.children.length > 0 && !el.getAttribute("aria-label") && !el.getAttribute("title")) continue;
      var b = classifyNodeTimestamp(el, nowMs);
      if (b !== "unknown") return b;
    }
    return "unknown";
  }

  // Pinned / Featured group announcement labels (EN, TH, ZH, RU, KO). Checked only outside post message & comments.
  var PINNED_LABEL = /^(?:pinned(?:\s+post)?|featured(?:\s+post)?|โพสต์ที่ปักหมุด|ปักหมุด|ที่ปักหมุด|โพสต์แนะนำ|เนื้อหาแนะนำ|置顶(?:帖|帖子)?|置頂(?:帖|帖子)?|精选(?:帖|帖子)?|精選(?:帖|帖子)?|закреплено|закрепл[её]нная\s+публикация|закрепл[её]нный\s+пост|рекомендуемое|избранное|고정됨|고정(?:된)?\s*게시물|추천\s*게시물)$/i;

  function isPinnedLabel(label) {
    if (typeof label !== "string") return false;
    var s = label
      .replace(INVISIBLE_RE, "")
      .replace(/\u00A0/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(EDGE_PUNCT_RE, "")
      .trim();
    return Boolean(s && s.length <= 48 && PINNED_LABEL.test(s));
  }

  function isPinnedPost(unit) {
    var name = postHeader(unit).name;
    var nodes = unit.querySelectorAll("span, div, a, [aria-label]");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (inComment(el, unit) || el.closest(MESSAGE) || (name && name.contains(el))) continue;
      var aria = el.getAttribute && el.getAttribute("aria-label");
      if (aria && isPinnedLabel(aria)) return true;
      if (!el.children || el.children.length === 0) {
        if (isPinnedLabel(el.textContent || "")) return true;
      }
    }
    return false;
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
  // Facebook's small "Admin" badge next to a poster's name in a group (not a comment's author). Owner's rule: never
  // collect the group's own admin posts. A leaf element whose OWN text is exactly this (not a longer sentence that
  // happens to contain the word), so a post merely mentioning "the admin" in its message is never mistaken for one.
  var ADMIN_BADGE = /^(?:admin|แอดมิน|ผู้ดูแล(?:กลุ่ม)?|管理员|管理員)$/i;
  function isGroupAdminPost(unit) {
    var header = postHeader(unit).header, nodes = header.querySelectorAll("span, div, a");
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].children.length) continue;
      if (ADMIN_BADGE.test((nodes[i].textContent || "").trim())) return true;
    }
    return false;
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

  root.WaydidiLeads = Object.assign(root.WaydidiLeads || {}, {
    findPosts: findPosts,
    diagnose: diagnose,
    sample: sample,
    revealLinks: revealLinks,
    expandPosts: expandPosts,
    classifyPostAge: classifyPostAge,
    isPinnedLabel: isPinnedLabel,
  });
})(typeof window !== "undefined" ? window : globalThis);
