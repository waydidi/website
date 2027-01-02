import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const EXTRACTOR_SRC = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/extractor.js', import.meta.url)), 'utf8');
const CONTENT_SRC = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/content.js', import.meta.url)), 'utf8');

// Minimal zero-dependency DOM for fast Node VM execution of extensions/fb-leads/extractor.js.
class TextNode {
  constructor(value) {
    this.nodeType = 3;
    this.nodeValue = String(value);
    this.parentElement = null;
  }
  get textContent() { return this.nodeValue; }
  get nextSibling() {
    if (!this.parentElement) return null;
    const list = this.parentElement.childNodes;
    const idx = list.indexOf(this);
    return idx >= 0 && idx + 1 < list.length ? list[idx + 1] : null;
  }
}

function matchesSimple(el, part) {
  let rest = part.trim();
  if (!rest) return false;
  const tagMatch = /^[A-Za-z][A-Za-z0-9]*/.exec(rest);
  if (tagMatch) {
    if (el.tagName !== tagMatch[0].toUpperCase()) return false;
    rest = rest.slice(tagMatch[0].length);
  }
  const attrRe = /\[([^\]=]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/g;
  let m;
  let consumed = 0;
  while ((m = attrRe.exec(rest))) {
    consumed += m[0].length;
    const name = m[1].trim();
    const expected = m[2] ?? m[3] ?? m[4];
    if (!el.hasAttribute(name)) return false;
    if (expected !== undefined && el.getAttribute(name) !== expected) return false;
  }
  return consumed === rest.length;
}

function matchesSingleSelector(el, selector) {
  // Split into tokens preserving combinators ('>' or ' ').
  const tokens = selector.trim().split(/\s*(>)\s*|\s+/).filter(Boolean);
  let cur = el;
  let i = tokens.length - 1;
  if (!matchesSimple(cur, tokens[i])) return false;
  i--;
  while (i >= 0) {
    if (tokens[i] === '>') {
      i--;
      cur = cur.parentElement;
      if (!cur || !matchesSimple(cur, tokens[i])) return false;
      i--;
    } else {
      let p = cur.parentElement;
      while (p && !matchesSimple(p, tokens[i])) p = p.parentElement;
      if (!p) return false;
      cur = p;
      i--;
    }
  }
  return true;
}

class Element {
  constructor(tag, attrs = {}, children = []) {
    this.nodeType = 1;
    this.tagName = String(tag).toUpperCase();
    this.attrs = {};
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) this.attrs[k.toLowerCase()] = String(v);
    }
    this.parentElement = null;
    this.childNodes = [];
    for (const ch of children) this.append(ch);
  }
  append(ch) {
    if (ch === null || ch === undefined || ch === false) return;
    const node = typeof ch === 'string' ? new TextNode(ch) : ch;
    node.parentElement = this;
    this.childNodes.push(node);
  }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get firstChild() { return this.childNodes[0] || null; }
  get nextSibling() {
    if (!this.parentElement) return null;
    const list = this.parentElement.childNodes;
    const idx = list.indexOf(this);
    return idx >= 0 && idx + 1 < list.length ? list[idx + 1] : null;
  }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  get innerText() { return this.textContent; }
  hasAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name.toLowerCase()); }
  getAttribute(name) { const k = name.toLowerCase(); return k in this.attrs ? this.attrs[k] : null; }
  contains(other) {
    let cur = other;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentElement;
    }
    return false;
  }
  matches(selector) {
    return selector.split(',').some((s) => matchesSingleSelector(this, s));
  }
  closest(selector) {
    if (this.matches(selector)) return this;
    let cur = this.parentElement;
    while (cur) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }
  querySelectorAll(selector) {
    const out = [];
    const walk = (node) => {
      for (const ch of node.children) {
        if (ch.matches(selector)) out.push(ch);
        walk(ch);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

const el = (tag, attrs, ...children) => {
  if (attrs && (typeof attrs === 'string' || attrs instanceof Element || attrs instanceof TextNode || Array.isArray(attrs))) {
    const flat = [attrs, ...children].flat();
    return new Element(tag, {}, flat);
  }
  return new Element(tag, attrs || {}, children.flat());
};

function makeDoc(units, title = 'Koh Chang Community | Facebook') {
  const feed = el('div', { role: 'feed' }, ...units);
  const body = el('body', {}, feed);
  return {
    title,
    baseURI: 'https://www.facebook.com/groups/kohchangcommunity/',
    location: { href: 'https://www.facebook.com/groups/kohchangcommunity/', pathname: '/groups/kohchangcommunity/' },
    body,
    querySelectorAll: (s) => body.querySelectorAll(s),
    querySelector: (s) => body.querySelector(s),
  };
}

function loadExtractor() {
  const sandbox = { window: {}, URL, WeakMap, WeakSet, Object, Array, Number, String, Boolean, RegExp, Math };
  sandbox.window = sandbox;
  vm.runInNewContext(EXTRACTOR_SRC, sandbox, { filename: 'extractor.js' });
  return sandbox.WaydidiLeads;
}

function buildPostUnit({ id, text, badge = null, commentsLabel = null, commentsAria = null, visibleComments = 0, composerComment = false, adminComment = false, useStoryMarker = true }) {
  const profileRow = el(
    'span',
    { dir: 'ltr' },
    el('div', { 'data-ad-rendering-role': 'profile_name' }, el('h2', {}, el('a', { href: '/groups/111/user/999/' }, el('span', {}, 'Group Member')))),
    badge,
  );
  const timeRow = el('span', { dir: 'ltr' }, el('div', {}, el('a', { href: `https://www.facebook.com/groups/111/posts/${id}/` }, '2h')));
  const messageNode = useStoryMarker
    ? el('div', { dir: 'auto' }, el('div', { 'data-ad-rendering-role': 'story_message' }, el('span', { dir: 'auto' }, ...(Array.isArray(text) ? text : [text]))))
    : el('div', { dir: 'auto' }, ...(Array.isArray(text) ? text : [text]));
  const summaryNodes = [];
  if (commentsLabel !== null) summaryNodes.push(el('div', {}, el('span', {}, commentsLabel)));
  if (commentsAria !== null) summaryNodes.push(el('div', { role: 'button', 'aria-label': commentsAria }, 'Comments'));
  const commentNodes = [];
  for (let i = 0; i < visibleComments; i++) {
    commentNodes.push(el('div', { role: 'article', 'aria-label': `Comment by Person ${i + 1}` }, el('div', { dir: 'auto' }, `Helpful tip #${i + 1}`)));
  }
  if (adminComment) {
    commentNodes.push(el('div', { role: 'article', 'aria-label': 'Comment by Admin' }, el('span', {}, 'Admin'), el('div', { dir: 'auto' }, 'Welcome to the group!')));
  }
  if (composerComment) {
    commentNodes.push(el('div', { role: 'article' }, el('div', { contenteditable: 'true' }, 'Write a comment...')));
  }
  return el('div', {}, el('div', { 'aria-posinset': '1' }, el('div', {}, profileRow, timeRow, messageNode, ...summaryNodes, ...commentNodes)));
}

test('extractor.isGroupAdminPost: detects Admin/Moderator badges across EN/TH/ZH/RU/KO and SVG-wrapped badges even with 10 comments', () => {
  const wl = loadExtractor();
  assert.equal(typeof wl.isGroupAdminPost, 'function');
  assert.equal(typeof wl.commentCount, 'function');

  const badges = [
    'Admin',
    'Group admin',
    'Moderator',
    'Group moderator',
    'แอดมิน',
    'ผู้ดูแล',
    'ผู้ดูแลกลุ่ม',
    'ผู้ช่วยผู้ดูแล',
    'ผู้ควบคุม',
    '管理员',
    '管理員',
    '版主',
    'администратор',
    'модератор',
    '관리자',
    '운영자',
  ];

  const units = badges.map((label, idx) =>
    buildPostUnit({
      id: String(1000001 + idx),
      text: 'Looking for a private van from Phuket airport to Kata Beach tomorrow for 4 people',
      badge: el('span', {}, label),
      commentsLabel: '10 comments',
    }),
  );
  // SVG icon + text inside the same badge span (no <title> and with <svg><title>).
  units.push(
    buildPostUnit({
      id: '1000100',
      text: 'Looking for a private van from Phuket airport to Kata Beach tomorrow for 4 people',
      badge: el('span', {}, el('svg', { 'aria-hidden': 'true' }, el('path', { d: 'M0 0' })), 'Group admin'),
      commentsLabel: '15 comments',
    }),
    buildPostUnit({
      id: '1000101',
      text: 'Looking for a private van from Phuket airport to Kata Beach tomorrow for 4 people',
      badge: el('div', {}, el('svg', {}, el('title', {}, 'Shield')), 'Moderator'),
      commentsLabel: '20 comments',
    }),
  );

  const doc = makeDoc(units);
  const found = wl.findPosts(doc);
  assert.equal(found.length, units.length);
  for (let i = 0; i < units.length; i++) {
    assert.equal(wl.isGroupAdminPost(units[i]), true, `expected admin badge #${i} to match`);
    assert.equal(found[i].skip, 'group_admin', `admin post #${i} must skip as group_admin even with >=10 comments`);
  }
});

test('extractor.isGroupAdminPost: never false-positives on "admin"/"moderator" in post body or inside a comment', () => {
  const wl = loadExtractor();
  const units = [
    buildPostUnit({
      id: '2000001',
      text: ['Please ask ', el('span', {}, 'admin'), ' or ', el('span', {}, 'moderator'), ' about group rules, also need a taxi to Hua Hin'],
      commentsLabel: '5 comments',
      useStoryMarker: true,
    }),
    buildPostUnit({
      id: '2000002',
      text: ['Please ask ', el('span', {}, 'admin'), ' for details, need a private van from Krabi airport to Ao Nang'],
      commentsLabel: '5 comments',
      useStoryMarker: false,
    }),
    buildPostUnit({
      id: '2000003',
      text: 'Looking for a reliable driver from Trat airport to Koh Chang ferry tomorrow',
      commentsLabel: '5 comments',
      adminComment: true,
    }),
  ];
  const doc = makeDoc(units);
  const found = wl.findPosts(doc);
  assert.equal(found.length, 3);
  for (let i = 0; i < units.length; i++) {
    assert.equal(wl.isGroupAdminPost(units[i]), false, `unit #${i} must not false-positive as group admin`);
    assert.equal(found[i].skip, undefined, `unit #${i} with 5 comments must not be skipped`);
  }
});

test('extractor.commentCount & few_comments: enforces < 2 comments across EN/TH/ZH/RU/KO labels, aria-label, and visible comment articles', () => {
  const wl = loadExtractor();
  const text = 'Looking for a private driver from Bangkok airport to Pattaya tomorrow';

  const belowTwo = [
    { name: '0 comments (none)', opts: {} },
    { name: 'generic action button "Comment"', opts: { commentsLabel: 'Comment' } },
    { name: 'generic action button "Leave a comment"', opts: { commentsLabel: 'Leave a comment' } },
    { name: '1 comment', opts: { commentsLabel: '1 comment' } },
    { name: '1 ความคิดเห็น', opts: { commentsLabel: '1 ความคิดเห็น' } },
    { name: '1 条评论', opts: { commentsLabel: '1 条评论' } },
    { name: '1 條評論', opts: { commentsLabel: '1 條評論' } },
    { name: '1 則留言', opts: { commentsLabel: '1 則留言' } },
    { name: '1 条回复', opts: { commentsLabel: '1 条回复' } },
    { name: '1 комментарий', opts: { commentsLabel: '1 комментарий' } },
    { name: '댓글 1개', opts: { commentsLabel: '댓글 1개' } },
    { name: '1 visible comment + 1 composer box', opts: { visibleComments: 1, composerComment: true } },
    { name: 'body text saying "5 comments" is ignored', opts: { text: 'My post mentions 5 comments inside the message body itself' } },
  ];

  const twoOrMore = [
    { name: '2 comments', opts: { commentsLabel: '2 comments' }, want: 2 },
    { name: '1,234 comments', opts: { commentsLabel: '1,234 comments' }, want: 1234 },
    { name: '1.2K comments', opts: { commentsLabel: '1.2K comments' }, want: 1200 },
    { name: '1M comments', opts: { commentsLabel: '1M comments' }, want: 1000000 },
    { name: '2 ความคิดเห็น', opts: { commentsLabel: '2 ความคิดเห็น' }, want: 2 },
    { name: '1.2 พัน ความคิดเห็น', opts: { commentsLabel: '1.2 พัน ความคิดเห็น' }, want: 1200 },
    { name: '1.2K ความคิดเห็น', opts: { commentsLabel: '1.2K ความคิดเห็น' }, want: 1200 },
    { name: '2 条评论', opts: { commentsLabel: '2 条评论' }, want: 2 },
    { name: '1.2万 条评论', opts: { commentsLabel: '1.2万 条评论' }, want: 12000 },
    { name: '1.2萬 則留言', opts: { commentsLabel: '1.2萬 則留言' }, want: 12000 },
    { name: '2 комментария', opts: { commentsLabel: '2 комментария' }, want: 2 },
    { name: '5 комментариев', opts: { commentsLabel: '5 комментариев' }, want: 5 },
    { name: '댓글 12개', opts: { commentsLabel: '댓글 12개' }, want: 12 },
    { name: 'aria-label="3 comments"', opts: { commentsAria: '3 comments' }, want: 3 },
    { name: '2 visible comment articles', opts: { visibleComments: 2 }, want: 2 },
  ];

  const lowUnits = belowTwo.map((c, idx) => buildPostUnit({ id: String(3000001 + idx), text, ...c.opts }));
  const lowFound = wl.findPosts(makeDoc(lowUnits));
  belowTwo.forEach((c, idx) => {
    assert.ok(wl.commentCount(lowUnits[idx]) < 2, `${c.name}: expected commentCount < 2, got ${wl.commentCount(lowUnits[idx])}`);
    assert.equal(lowFound[idx].skip, 'few_comments', `${c.name}: expected skip=few_comments`);
  });

  const highUnits = twoOrMore.map((c, idx) => buildPostUnit({ id: String(4000001 + idx), text, ...c.opts }));
  const highFound = wl.findPosts(makeDoc(highUnits));
  twoOrMore.forEach((c, idx) => {
    assert.equal(wl.commentCount(highUnits[idx]), c.want, `${c.name}: exact commentCount`);
    assert.equal(highFound[idx].skip, undefined, `${c.name}: must NOT skip`);
  });
});

test('content.js: keeps few_comments posts out of chrome.storage.local.sent while preventing duplicate sends in the same session', async () => {
  const sentBatches = [];
  const store = { sent: [], names: ['Waydidi Travel'] };
  let triggerMutation = null;
  const scheduled = [];

  let currentPosts = [
    { url: 'https://www.facebook.com/groups/kohlanta/posts/5000001/', text: 'Need a driver from Krabi airport tomorrow', groupName: 'Koh Lanta', skip: 'few_comments' },
    { url: 'https://www.facebook.com/groups/kohlanta/posts/5000002/', text: 'Need a van from Phuket airport tomorrow', groupName: 'Koh Lanta' },
  ];

  const sandbox = {
    console,
    Date,
    Math,
    Promise,
    Object,
    Array,
    Number,
    String,
    Boolean,
    RegExp,
    AbortController,
    setTimeout: (fn) => { scheduled.push(fn); return scheduled.length; },
    clearTimeout: () => {},
    MutationObserver: class {
      constructor(cb) { triggerMutation = cb; }
      observe() {}
    },
    location: { href: 'https://www.facebook.com/groups/kohlanta/', pathname: '/groups/kohlanta/', hash: '' },
    document: { title: 'Koh Lanta | Facebook', body: {} },
    window: {},
    WaydidiLeads: {
      revealLinks: () => 0,
      expandPosts: () => 0,
      findPosts: () => currentPosts,
      isLifestyleStoryPost: () => false,
    },
    chrome: {
      runtime: {
        id: 'ext-test',
        onMessage: { addListener: () => {} },
        sendMessage: async (msg) => {
          if (msg.type === 'is-reply-tab') return { reply: false };
          if (msg.type === 'is-followup-tab') return { followup: false };
          if (msg.type === 'is-collect-tab') return { collect: false };
          if (msg.type === 'posts') {
            sentBatches.push(JSON.parse(JSON.stringify(msg.posts)));
            const skipped = msg.posts.filter((p) => Boolean(p.skip)).length;
            return { ok: true, accepted: msg.posts.length, skipped };
          }
          return { ok: true };
        },
      },
      storage: {
        local: {
          get: (defaults, cb) => {
            const out = {};
            for (const k of Object.keys(defaults)) out[k] = k in store ? JSON.parse(JSON.stringify(store[k])) : defaults[k];
            if (typeof cb === 'function') cb(out);
            return Promise.resolve(out);
          },
          set: (patch) => {
            Object.assign(store, JSON.parse(JSON.stringify(patch)));
            return Promise.resolve();
          },
        },
        onChanged: { addListener: () => {} },
      },
    },
  };
  sandbox.window = sandbox;
  vm.runInNewContext(CONTENT_SRC, sandbox, { filename: 'content.js' });

  const flush = async () => {
    while (scheduled.length) {
      const fn = scheduled.shift();
      await fn();
    }
    await new Promise((r) => setImmediate(r));
  };

  // Scan 1: sends both posts; only non-few_comments URL is persisted in store.sent.
  await flush();
  assert.equal(sentBatches.length, 1);
  assert.deepEqual(sentBatches[0].map((p) => [p.url, p.skip ?? '']), [
    ['https://www.facebook.com/groups/kohlanta/posts/5000001/', 'few_comments'],
    ['https://www.facebook.com/groups/kohlanta/posts/5000002/', ''],
  ]);
  assert.deepEqual(store.sent, ['https://www.facebook.com/groups/kohlanta/posts/5000002/']);

  // Scan 2 in same session (still few_comments): deferredSeen prevents duplicate send.
  triggerMutation();
  await flush();
  assert.equal(sentBatches.length, 1, 'few_comments post is not resent in the same session');

  // Scan 3 in same session: post 5000001 reaches >= 2 comments (no skip) -> sent and now persisted in store.sent!
  currentPosts = [
    { url: 'https://www.facebook.com/groups/kohlanta/posts/5000001/', text: 'Need a driver from Krabi airport tomorrow', groupName: 'Koh Lanta' },
    { url: 'https://www.facebook.com/groups/kohlanta/posts/5000002/', text: 'Need a van from Phuket airport tomorrow', groupName: 'Koh Lanta' },
  ];
  triggerMutation();
  await flush();
  assert.equal(sentBatches.length, 2);
  assert.deepEqual(sentBatches[1].map((p) => [p.url, p.skip ?? '']), [
    ['https://www.facebook.com/groups/kohlanta/posts/5000001/', ''],
  ]);
  assert.deepEqual(store.sent.sort(), [
    'https://www.facebook.com/groups/kohlanta/posts/5000001/',
    'https://www.facebook.com/groups/kohlanta/posts/5000002/',
  ]);
});
