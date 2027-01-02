import assert from "node:assert/strict";
import test, { after } from "node:test";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({ root, configFile: false, appType: "custom", resolve: { alias: { "@": root } }, server: { middlewareMode: true } });
after(() => vite.close());
const rules = await vite.ssrLoadModule("/lib/post-helper-rules.ts");

function loadReplier(extraGlobals = {}) {
  const sandbox = {
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Math,
    Date,
    Promise,
    Set,
    WeakSet,
    JSON,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    ...extraGlobals,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const src = readFileSync(fileURLToPath(new URL("../extensions/fb-leads/replier.js", import.meta.url)), "utf8");
  vm.runInContext(src, sandbox);
  return sandbox.WaydidiLeads;
}

test("WaydidiLeads.sanitizeComment matches server cleanComment() across Markdown, bullets, arithmetic, phone numbers, and paragraphs", () => {
  const W = loadReplier();
  assert.equal(typeof W.sanitizeComment, "function");
  const samples = [
    "**Head into Phuket Town for your wait, not the airport.** The Sino-Portuguese streets are much nicer.\n\n* Coffee on *Thalang Road*\n  * Bags stay in the car\n\nWhatsApp +66 63 206 4884",
    "# Heading\n## Sub\n__Door to door__ with `Grab` — no stress and stray **",
    "***Bold italic*** plus **A** and **B**",
    "Budget 2 * 3 = 6 and 5 * 100 = 500 THB for 4* and 5* hotels in #Phuket.\n\nRef code_a__b.",
    "",
  ];
  for (const s of samples) {
    assert.equal(W.sanitizeComment(s), rules.cleanComment(s), `parity mismatch for: ${s}`);
  }
  assert.equal(W.sanitizeComment(null), "");
  assert.equal(W.sanitizeComment(undefined), "");
});

test("WaydidiLeads.fillComment sanitizes Markdown BEFORE dispatching paste and BEFORE execCommand fallback", async () => {
  const raw = "**Head into Phuket Town for your wait, not the airport.**\n\n* Grab coffee on *Thalang Road*\n* WhatsApp +66 63 206 4884";
  const expected = "Head into Phuket Town for your wait, not the airport.\n\n- Grab coffee on Thalang Road\n- WhatsApp +66 63 206 4884";

  // 1. Paste-aware Facebook editor: ClipboardEvent receives clean plain text before box updates.
  const pasted = [];
  class FakeDataTransfer {
    constructor() { this.map = new Map(); }
    setData(k, v) { this.map.set(k, v); }
    getData(k) { return this.map.get(k) || ""; }
  }
  class FakeClipboardEvent {
    constructor(type, init) {
      this.type = type;
      this.clipboardData = init.clipboardData;
      this.defaultPrevented = false;
    }
    preventDefault() { this.defaultPrevented = true; }
  }
  const W = loadReplier({ DataTransfer: FakeDataTransfer, ClipboardEvent: FakeClipboardEvent });
  const pasteBox = {
    textContent: "",
    focus() {},
    dispatchEvent(ev) {
      ev.preventDefault();
      const val = ev.clipboardData.getData("text/plain");
      pasted.push(val);
      this.textContent = val;
    },
  };
  const pasteResult = await W.fillComment({ execCommand() { throw new Error("should not call execCommand"); } }, pasteBox, raw);
  assert.equal(pasteResult, "filled");
  assert.deepEqual(pasted, [expected]);
  assert.equal(pasteBox.textContent, expected);
  assert.doesNotMatch(pasteBox.textContent, /\*\*/);

  // 2. Fallback editor (paste not taken): execCommand("insertText") receives sanitized single-line plain text.
  const typed = [];
  const fallbackBox = {
    textContent: "",
    focus() {},
    dispatchEvent() { /* not defaultPrevented */ },
  };
  const fallbackDoc = {
    execCommand(cmd, _ui, val) {
      assert.equal(cmd, "insertText");
      typed.push(val);
      fallbackBox.textContent = val;
      return true;
    },
  };
  const fallbackResult = await W.fillComment(fallbackDoc, fallbackBox, raw);
  assert.equal(fallbackResult, "filled");
  assert.deepEqual(typed, [expected.replace(/\s*\n+\s*/g, " ")]);
  assert.doesNotMatch(fallbackBox.textContent, /\*\*/);
});

test("reply.js sanitizes lead.comment on receipt so commentsLike, fillComment, and Copy draft all receive plain text", async () => {
  const raw = "**Head into Phuket Town for your wait, not the airport.**\n\n* Coffee on *Thalang Road*\n\nWhatsApp +66 63 206 4884";
  const clean = "Head into Phuket Town for your wait, not the airport.\n\n- Coffee on Thalang Road\n\nWhatsApp +66 63 206 4884";

  const seen = { commentsLike: [], fillComment: [], copied: [] };
  const buttons = [];
  const makeEl = () => ({
    textContent: "",
    className: "",
    children: [],
    listeners: new Map(),
    appendChild(child) {
      this.children.push(child);
      buttons.push(child);
      return child;
    },
    addEventListener(evt, fn) { this.listeners.set(evt, fn); },
    remove() {},
    attachShadow() {
      const grp = makeEl();
      const msg = makeEl();
      const nav = makeEl();
      this.shadowRoot = {
        innerHTML: "",
        querySelector(sel) {
          if (sel === ".grp") return grp;
          if (sel === ".msg") return msg;
          if (sel === "nav") return nav;
          return null;
        },
      };
      return this.shadowRoot;
    },
  });

  let hostEl = null;
  const fakeBox = { textContent: "" };
  const doc = {
    readyState: "complete",
    body: makeEl(),
    documentElement: { appendChild(el) { hostEl = el; return el; } },
    getElementById(id) { return id === "waydidi-reply-bar" ? hostEl : null; },
    createElement() { return makeEl(); },
    addEventListener() {},
    removeEventListener() {},
  };

  const sandbox = {
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Math,
    Date,
    Promise,
    Set,
    WeakSet,
    JSON,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    location: { hash: "#waydidi-reply=1234567890abcdef" },
    document: doc,
    navigator: {
      clipboard: {
        writeText(t) {
          seen.copied.push(t);
          return Promise.resolve();
        },
      },
    },
    chrome: {
      runtime: {
        sendMessage(msg) {
          if (msg.type === "reply-draft") {
            return Promise.resolve({ lead: { id: "1234567890abcdef", comment: raw, groupName: "Phuket Travel", auto: false } });
          }
          return Promise.resolve({ ok: true });
        },
      },
      storage: {
        local: {
          get(defs) { return Promise.resolve({ ...defs, names: ["Waydidi Travel"] }); },
        },
      },
    },
    addEventListener() {},
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  // Load real replier.js first so reply.js calls the real WaydidiLeads.sanitizeComment().
  vm.runInContext(readFileSync(fileURLToPath(new URL("../extensions/fb-leads/replier.js", import.meta.url)), "utf8"), sandbox);
  const realSanitize = sandbox.WaydidiLeads.sanitizeComment;
  sandbox.WaydidiLeads = {
    ...sandbox.WaydidiLeads,
    sanitizeComment: realSanitize,
    findCommentBox: () => fakeBox,
    ourComments: () => 0,
    commentsLike: (_d, text) => { seen.commentsLike.push(text); return 0; },
    likePost: async () => "already",
    fillComment: async (_d, _b, text) => { seen.fillComment.push(text); return "busy"; },
  };

  vm.runInContext(readFileSync(fileURLToPath(new URL("../extensions/fb-leads/reply.js", import.meta.url)), "utf8"), sandbox);
  // Flush microtasks across both the VM realm and outer realm.
  await new Promise((r) => setTimeout(r, 20));

  assert.deepEqual(seen.commentsLike, [clean]);
  assert.deepEqual(seen.fillComment, [clean]);

  // Trigger the "Copy draft" button rendered on the reply bar.
  const copyBtn = buttons.find((b) => b.textContent === "Copy draft");
  assert.ok(copyBtn, "Copy draft button should be rendered");
  copyBtn.listeners.get("click")();
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(seen.copied, [clean]);
});
