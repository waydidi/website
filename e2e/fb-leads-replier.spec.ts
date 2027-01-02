import { expect, test, type Page } from "@playwright/test";
import path from "node:path";

// The reply queue's page helpers (extensions/fb-leads/replier.js): find the comment box, put the draft in it, and count
// comments by the Waydidi names. These pages copy the shape of a Facebook post page with made-up content; they do not
// touch Facebook. Finding, filling and counting must never press Post or Enter: every click, Enter key and form submit
// is recorded. Only submitComment (used for a comment approved in Telegram) presses send, and only in its own composer.
const REPLIER = path.join(process.cwd(), "extensions", "fb-leads", "replier.js");
type Helpers = {
  findCommentBox: (d: Document) => HTMLElement | null;
  fillComment: (d: Document, box: HTMLElement, text: string) => Promise<string>;
  ourComments: (d: Document, names: string[], box: HTMLElement | null) => number;
};

const comment = (author: string, text: string) => `<div role="article" aria-label="Comment by ${author} 5 minutes ago"><a href="/u/1">${author}</a><div dir="auto">${text}</div></div>`;
// pasteAware: behaves like Facebook's editor, which inserts pasted text itself.
const postPage = (opts: { pasteAware?: boolean; boxText?: string; comments?: string; hiddenBox?: boolean } = {}) => `
  <div role="banner"><div contenteditable="true" role="textbox" aria-label="Search Facebook"></div></div>
  <div role="article" aria-label="Post">
    <div dir="auto">Need a driver from BKK airport to Pattaya for 4 people tomorrow</div>
    <div class="comments">${opts.comments ?? ""}</div>
    <form><div contenteditable="true" role="textbox" aria-label="Write a public comment…" style="min-height:20px;${opts.hiddenBox ? "display:none" : ""}" ${opts.pasteAware ? "data-paste-aware" : ""}>${opts.boxText ?? ""}</div>
    <button type="submit" aria-label="Post comment">Post</button></form>
  </div>`;

async function load(page: Page, html: string) {
  await page.setContent(`<!doctype html><html><body>${html}</body></html>`);
  await page.evaluate(() => {
    const w = window as unknown as { pressed: string[] };
    w.pressed = [];
    document.addEventListener("click", (e) => w.pressed.push("click:" + (e.target as HTMLElement).tagName), true);
    document.addEventListener("keydown", (e) => { if (e.key === "Enter") w.pressed.push("enter"); }, true);
    document.addEventListener("submit", (e) => { e.preventDefault(); w.pressed.push("submit"); }, true);
    const box = document.querySelector<HTMLElement>("[data-paste-aware]");
    box?.addEventListener("paste", (e) => {
      e.preventDefault();
      const text = (e as ClipboardEvent).clipboardData?.getData("text/plain") ?? "";
      box.innerText = text;
    });
  });
  await page.addScriptTag({ path: REPLIER });
}

const run = <T,>(page: Page, fn: (h: Helpers) => T) =>
  page.evaluate(`(${fn.toString()})(window.WaydidiLeads)`) as Promise<T>;

const DRAFT = "Hi! A private van from BKK airport to Pattaya takes about 2 hours.\nWe can do it door to door: waydidi.com";

test("finds the visible comment box, not the search box", async ({ page }) => {
  await load(page, postPage());
  expect(await run(page, (h) => h.findCommentBox(document)?.getAttribute("aria-label"))).toBe("Write a public comment…");
  await load(page, postPage({ hiddenBox: true }));
  expect(await run(page, (h) => h.findCommentBox(document))).toBeNull();
});

test("puts the draft in Facebook's editor as a paste, line breaks kept, and never presses Post or Enter", async ({ page }) => {
  await load(page, postPage({ pasteAware: true }));
  const out = await page.evaluate(`(async () => { const h = window.WaydidiLeads, box = h.findCommentBox(document); return { r: await h.fillComment(document, box, ${JSON.stringify(DRAFT)}), text: box.innerText, pressed: window.pressed }; })()`) as { r: string; text: string; pressed: string[] };
  expect(out.r).toBe("filled");
  expect(out.text).toBe(DRAFT);
  expect(out.pressed).toEqual([]);
});

test("an editor that ignores the paste gets the text typed in, line breaks as spaces (a typed line break can send)", async ({ page }) => {
  await load(page, postPage());
  const out = await page.evaluate(`(async () => { const h = window.WaydidiLeads, box = h.findCommentBox(document); return { r: await h.fillComment(document, box, ${JSON.stringify(DRAFT)}), text: box.textContent, pressed: window.pressed }; })()`) as { r: string; text: string; pressed: string[] };
  expect(out.r).toBe("filled");
  expect(out.text).toBe(DRAFT.replace("\n", " "));
  expect(out.pressed).toEqual([]);
});

test("a comment box that already has text is left alone", async ({ page }) => {
  await load(page, postPage({ pasteAware: true, boxText: "my own words" }));
  const out = await page.evaluate(`(async () => { const h = window.WaydidiLeads, box = h.findCommentBox(document); return { r: await h.fillComment(document, box, "draft"), text: box.textContent }; })()`) as { r: string; text: string };
  expect(out).toEqual({ r: "busy", text: "my own words" });
});

test("counts comments by the Waydidi names only, never the post holding the draft, and notices a new one", async ({ page }) => {
  await load(page, postPage({ pasteAware: true, comments: comment("Someone Else", "Try Grab") + comment("Waydidi Travel", "We did this route yesterday") }));
  const before = await page.evaluate(`(async () => { const h = window.WaydidiLeads, box = h.findCommentBox(document); await h.fillComment(document, box, "Waydidi Travel can help"); return h.ourComments(document, ["waydidi travel"], box); })()`);
  expect(before).toBe(1);
  await page.evaluate((html) => { document.querySelector(".comments")!.insertAdjacentHTML("beforeend", html); }, comment("Waydidi Travel", "Waydidi Travel can help"));
  expect(await page.evaluate(`window.WaydidiLeads.ourComments(document, ["Waydidi Travel"], window.WaydidiLeads.findCommentBox(document))`)).toBe(2);
  expect(await page.evaluate(`window.WaydidiLeads.ourComments(document, [], null)`)).toBe(0);
});

// Only for a comment approved in Telegram: submitComment presses the send button in the box's own composer.
const submit = (page: Page) => page.evaluate(`(async () => { const h = window.WaydidiLeads, box = h.findCommentBox(document); await h.fillComment(document, box, "Waydidi Travel can help"); return { how: h.submitComment(document, box), pressed: window.pressed }; })()`) as Promise<{ how: string; pressed: string[] }>;

test("submitComment presses the send button of this comment box only", async ({ page }) => {
  // Another post's composer, with its own send button, comes first on the page: it must not be pressed.
  const other = `<div role="article" aria-label="Other post"><div><div contenteditable="true" role="textbox" aria-label="Search this group"></div><div role="button" aria-label="Comment" id="other-send">x</div></div></div>`;
  await load(page, other + postPage({ pasteAware: true }));
  await page.evaluate(() => document.getElementById("other-send")!.addEventListener("click", () => (window as unknown as { pressed: string[] }).pressed.push("WRONG")));
  const out = await submit(page);
  expect(out.how).toBe("button");
  expect(out.pressed).toEqual(["click:BUTTON", "submit"]);
});

test("submitComment presses Enter in the box when there is no send button; does nothing on an empty box", async ({ page }) => {
  await load(page, `<div role="article" aria-label="Post"><div contenteditable="true" role="textbox" aria-label="Write a comment" data-paste-aware style="min-height:20px"></div></div>`);
  await page.evaluate(() => { const b = document.querySelector("[data-paste-aware]") as HTMLElement; b.addEventListener("paste", (e) => { e.preventDefault(); b.innerText = (e as ClipboardEvent).clipboardData?.getData("text/plain") ?? ""; }); });
  const out = await submit(page);
  expect(out).toEqual({ how: "enter", pressed: ["enter"] });
  await load(page, `<div role="article"><div contenteditable="true" role="textbox" aria-label="Write a comment" style="min-height:20px"></div></div>`);
  expect(await page.evaluate(`(() => { const h = window.WaydidiLeads; return { how: h.submitComment(document, h.findCommentBox(document)), pressed: window.pressed }; })()`)).toEqual({ how: "none", pressed: [] });
});

test("a disabled send button is not pressed", async ({ page }) => {
  await load(page, `<div role="article" aria-label="Post"><form><div contenteditable="true" role="textbox" aria-label="Write a comment" style="min-height:20px"></div><div role="button" aria-label="Comment" aria-disabled="true">x</div></form></div>`);
  const out = await submit(page);
  expect(out.how).toBe("enter");
  expect(out.pressed).toEqual(["enter"]);
});

test("Facebook's editor writes a paste a moment later: the draft goes in once, never twice", async ({ page }) => {
  // Like Facebook: the editor takes the paste (cancels the browser's own handling) and writes the text 300 ms later.
  await load(page, postPage());
  await page.evaluate(() => {
    const b = document.querySelector('[aria-label="Write a public comment…"]') as HTMLElement;
    b.addEventListener("paste", (e) => {
      e.preventDefault();
      const text = (e as ClipboardEvent).clipboardData?.getData("text/plain") ?? "";
      setTimeout(() => { b.innerText = b.innerText.trim() ? b.innerText + text : text; }, 300);
    });
  });
  const out = await page.evaluate(`(async () => { const h = window.WaydidiLeads, box = h.findCommentBox(document); const r = await h.fillComment(document, box, ${JSON.stringify(DRAFT)}); await new Promise((ok) => setTimeout(ok, 500)); return { r, text: box.innerText, pressed: window.pressed }; })()`) as { r: string; text: string; pressed: string[] };
  expect(out.r).toBe("filled");
  expect(out.text).toBe(DRAFT);
  expect(out.pressed).toEqual([]);
});

test("an editor that took the paste but never wrote it: failed, and nothing typed in instead", async ({ page }) => {
  await load(page, postPage());
  await page.evaluate(() => { document.querySelector('[aria-label="Write a public comment…"]')!.addEventListener("paste", (e) => e.preventDefault()); });
  const out = await page.evaluate(`(async () => { const h = window.WaydidiLeads, box = h.findCommentBox(document); return { r: await h.fillComment(document, box, "Hello there, Waydidi here"), text: box.textContent }; })()`) as { r: string; text: string };
  expect(out).toEqual({ r: "failed", text: "" });
});

test("a posted comment is noticed by its words, whatever Facebook name posted it; the draft still in the box is not", async ({ page }) => {
  const draft = "Hi! 😊 Since Clark Airport is in the Philippines, the private part of your trip starts in Bangkok.";
  await load(page, postPage({ pasteAware: true, comments: comment("Someone Else", "Try Grab, it works fine") }));
  const like = (text: string) => page.evaluate(`window.WaydidiLeads.commentsLike(document, ${JSON.stringify(text)})`);
  await page.evaluate(`(async () => { const h = window.WaydidiLeads; await h.fillComment(document, h.findCommentBox(document), ${JSON.stringify(draft)}); })()`);
  expect(await like(draft)).toBe(0); // only in the comment box so far
  // Posted from a staff member's own profile; Facebook shows the emoji as a picture, so the text has none.
  await page.evaluate((html) => { document.querySelector(".comments")!.insertAdjacentHTML("beforeend", html); },
    comment("Non Staff", 'Hi! <img alt="😊" src="data:,"> Since Clark Airport is in the Philippines, the private part of your trip starts in Bangkok.'));
  expect(await like(draft)).toBe(1);
  expect(await like("Hi!")).toBe(0); // too short to tell
});

// The page's name becomes a real tag: "@" + name is typed and Facebook's suggestion is clicked (never Post).
const TAG_TEXT = "Waydidi Travel can arrange private airport pickups. WhatsApp: +66 63 206 4884";
// How the copied suggestion list takes a choice. "pointer": like Facebook, only a real pointer press with a position
// counts (a bare .click() or a mousedown without coordinates is ignored). "tab": only Tab in the box. "never": nothing.
async function tagPage(page: Page, suggest: boolean, takes: "pointer" | "tab" | "never" = "pointer") {
  await load(page, `<div role="article" aria-label="Post"><form><div contenteditable="true" role="textbox" aria-label="Write a comment" style="min-height:20px">${TAG_TEXT}</div><button type="submit" aria-label="Post comment">Post</button></form><div id="menu"></div></div>`);
  await page.evaluate(({ suggest, takes }) => {
    const box = document.querySelector('[role="textbox"]') as HTMLElement, menu = document.getElementById("menu")!;
    const choose = () => { box.innerHTML = box.innerHTML.replace("@Waydidi Travel", '<a href="/waydiditravel">Waydidi Travel</a>'); menu.innerHTML = ""; };
    // Like Facebook: typing "@" and a name shows a list of suggestions; choosing one turns it into a link.
    box.addEventListener("input", () => {
      if (suggest && box.textContent!.includes("@Waydidi Travel") && !menu.firstChild) menu.innerHTML = '<div role="listbox"><div role="option" id="opt"><span>Waydidi Travel</span><br><small>Travel company</small></div></div>';
    });
    menu.addEventListener("pointerdown", (e) => { if (takes === "pointer" && (e as PointerEvent).clientX > 0 && (e.target as HTMLElement).closest('[role="option"]')) choose(); });
    box.addEventListener("keydown", (e) => { if (takes === "tab" && e.key === "Tab" && menu.firstChild) { e.preventDefault(); choose(); } });
  }, { suggest, takes });
}

test("tagName: types @ and the page name, clicks Facebook's suggestion, never Post or Enter", async ({ page }) => {
  await tagPage(page, true);
  const out = await page.evaluate(`(async () => { const h = window.WaydidiLeads, box = h.findCommentBox(document); const r = await h.tagName(document, box, "Waydidi Travel"); return { r, html: box.innerHTML, pressed: window.pressed }; })()`) as { r: string; html: string; pressed: string[] };
  expect(out.r).toBe("tagged");
  expect(out.html).toContain('<a href="/waydiditravel">Waydidi Travel</a> can arrange');
  expect(out.html).not.toContain("@");
  expect(out.pressed.filter((p) => p === "submit" || p === "enter")).toEqual([]);
});

test("tagName: no suggestion from Facebook puts the plain name back; a comment without the name is left alone", async ({ page }) => {
  await tagPage(page, false);
  const out = await page.evaluate(`(async () => { const h = window.WaydidiLeads, box = h.findCommentBox(document); const r = await h.tagName(document, box, "Waydidi Travel"); return { r, text: box.textContent, pressed: window.pressed }; })()`) as { r: string; text: string; pressed: string[] };
  expect(out.r).toBe("no_suggestion");
  expect(out.text).toBe(TAG_TEXT);
  expect(out.pressed).toEqual([]);
  expect(await page.evaluate(`(async () => { const h = window.WaydidiLeads; return h.tagName(document, h.findCommentBox(document), "Another Page"); })()`)).toBe("absent");
});

test("isSalesComment: a comment with WhatsApp and a phone number", async ({ page }) => {
  await load(page, postPage());
  const out = await page.evaluate(`(() => { const h = window.WaydidiLeads; return [h.isSalesComment(${JSON.stringify(TAG_TEXT)}), h.isSalesComment("Message us on WhatsApp for details"), h.isSalesComment("Try the Grab app, it works fine"), h.isSalesComment("whatsapp 0632064884")]; })()`);
  expect(out).toEqual([true, false, false, true]);
});

// The QR picture: given to the comment's own photo input (inside the same post); Facebook then shows a preview.
async function picturePage(page: Page, withInput: boolean, preview = true) {
  const other = `<div role="article" aria-label="Other post"><input type="file" id="other" accept="image/*"></div>`;
  await load(page, other + `<div role="article" aria-label="Post"><form><div contenteditable="true" role="textbox" aria-label="Write a comment" style="min-height:20px">Hello</div>${withInput ? '<input type="file" id="mine" accept="image/*,video/*" style="display:none">' : ""}<div id="previews"></div><style>#previews > *, #above > *, #under > * { display:block; width:60px; height:60px }</style><button type="submit" aria-label="Post comment">Post</button></form></div>`);
  await page.evaluate(({ withInput, preview }) => {
    const show = (file: File) => { if (preview) { const img = document.createElement("img"); img.src = URL.createObjectURL(file); document.getElementById("previews")!.appendChild(img); } };
    if (withInput) document.getElementById("mine")!.addEventListener("change", (e) => show((e.target as HTMLInputElement).files![0]));
    else document.querySelector('[role="textbox"]')!.addEventListener("paste", (e) => { const f = (e as ClipboardEvent).clipboardData?.files[0]; if (f) { e.preventDefault(); show(f); } });
    document.getElementById("other")!.addEventListener("change", () => (window as unknown as { pressed: string[] }).pressed.push("WRONG INPUT"));
  }, { withInput, preview });
}
const attach = (page: Page) => page.evaluate(`(async () => { const h = window.WaydidiLeads, box = h.findCommentBox(document); const file = new File([new Uint8Array([255, 216, 255])], "Waydidi_QR.jpg", { type: "image/jpeg" }); const r = await h.attachPicture(document, box, file); const mine = document.getElementById("mine"); return { r, name: mine && mine.files[0] ? mine.files[0].name : null, previews: document.querySelectorAll("#previews img").length, pressed: window.pressed }; })()`) as Promise<{ r: string; name: string | null; previews: number; pressed: string[] }>;

test("attachPicture: the QR goes to this comment's photo input, Facebook shows the preview, nothing is sent", async ({ page }) => {
  await picturePage(page, true);
  expect(await attach(page)).toEqual({ r: "attached", name: "Waydidi_QR.jpg", previews: 1, pressed: [] });
});

test("attachPicture: with no photo input the picture is pasted into the box", async ({ page }) => {
  await picturePage(page, false);
  expect(await attach(page)).toEqual({ r: "attached", name: null, previews: 1, pressed: [] });
});

test("attachPicture: no preview within 15 seconds is reported as failed", async ({ page }) => {
  test.setTimeout(30_000);
  await picturePage(page, true, false);
  expect((await attach(page)).r).toBe("failed");
});

// The real page: the QR was added, but Facebook showed it in other ways than one more blob picture.
async function previewPage(page: Page, show: string) {
  await load(page, `<div role="article" aria-label="Other post"><div id="above"></div></div><div role="article" aria-label="Post"><img id="old" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="><form><div contenteditable="true" role="textbox" aria-label="Write a comment" style="min-height:20px">Hello</div><input type="file" id="mine" accept="image/*" style="display:none"><div id="previews"></div><style>#previews > *, #above > *, #under > * { display:block; width:60px; height:60px }</style></form></div>`);
  await page.evaluate((show) => {
    document.getElementById("mine")!.addEventListener("change", (e) => {
      const url = URL.createObjectURL((e.target as HTMLInputElement).files![0]), box = document.getElementById("previews")!;
      setTimeout(() => {
        if (show === "background") { const d = document.createElement("div"); d.style.backgroundImage = `url("${url}")`; box.appendChild(d); }
        if (show === "remove") { const b = document.createElement("div"); b.setAttribute("role", "button"); b.setAttribute("aria-label", "Remove photo"); box.appendChild(b); }
        if (show === "swap") { document.getElementById("old")!.remove(); const img = document.createElement("img"); img.src = url; box.appendChild(img); }
        if (show === "https") { const img = document.createElement("img"); img.src = "https://example.com/avatar.jpg"; document.getElementById("above")!.appendChild(img); }
      }, show === "remove" ? 12_000 : 300);
    });
  }, show);
}
for (const show of ["background", "swap", "remove"]) {
  test(`attachPicture: a preview shown as ${show} counts as attached`, async ({ page }) => {
    test.setTimeout(30_000);
    await previewPage(page, show);
    expect((await attach(page)).r).toBe("attached");
  });
}
test("attachPicture: a picture loading in another post (an avatar) is not taken for the QR", async ({ page }) => {
  test.setTimeout(30_000);
  await previewPage(page, "https");
  expect((await attach(page)).r).toBe("failed");
});

// The real page (Facebook, November 2026): the preview is an https picture with a × button, shown below the comment's
// bubble, outside the bubble and its form.
test("attachPicture: Facebook's preview below the comment bubble (https picture, outside the form) counts as attached", async ({ page }) => {
  await load(page, `<div role="article" aria-label="Post"><div class="bubble"><form><div contenteditable="true" role="textbox" aria-label="Write a comment" style="min-height:40px">Hello</div><input type="file" id="mine" accept="image/*" style="display:none"></form></div><div id="under"></div></div><style>#previews > *, #above > *, #under > * { display:block; width:60px; height:60px }</style>`);
  await page.evaluate(() => {
    document.getElementById("mine")!.addEventListener("change", () => setTimeout(() => {
      const img = document.createElement("img"); img.src = "https://scontent.example.com/qr.jpg"; document.getElementById("under")!.appendChild(img);
      const x = document.createElement("div"); x.setAttribute("role", "button"); x.setAttribute("aria-label", "Remove photo"); document.getElementById("under")!.appendChild(x);
    }, 500));
  });
  expect(await attach(page)).toEqual({ r: "attached", name: "Waydidi_QR.jpg", previews: 0, pressed: [] });
});

const runTag = (page: Page) => page.evaluate(`(async () => { const h = window.WaydidiLeads, box = h.findCommentBox(document); const r = await h.tagName(document, box, "Waydidi Travel"); return { r, html: box.innerHTML, text: box.textContent, pressed: window.pressed }; })()`) as Promise<{ r: string; html: string; text: string; pressed: string[] }>;

test("tagName: a list that ignores a bare click (like Facebook) still takes the mouse-like press on the suggestion", async ({ page }) => {
  await tagPage(page, true, "pointer");
  // A bare click, as the first version sent, is ignored by this list.
  await page.evaluate(() => { document.querySelector('[role="textbox"]')!.textContent += ""; });
  const out = await runTag(page);
  expect(out.r).toBe("tagged");
  expect(out.html).toContain('<a href="/waydiditravel">Waydidi Travel</a> can arrange');
  expect(out.pressed.filter((p) => p === "submit" || p === "enter")).toEqual([]);
});

test("tagName: when the press is not taken, Tab chooses the suggestion (never Enter)", async ({ page }) => {
  await tagPage(page, true, "tab");
  const out = await runTag(page);
  expect(out.r).toBe("tagged");
  expect(out.html).toContain('<a href="/waydiditravel">Waydidi Travel</a>');
  expect(out.pressed.filter((p) => p === "submit" || p === "enter")).toEqual([]);
});

test("tagName: a suggestion that takes nothing is reported, the plain name is put back, and nothing is sent", async ({ page }) => {
  test.setTimeout(30_000);
  await tagPage(page, true, "never");
  const out = await runTag(page);
  expect(out.r).toBe("not_selected");
  expect(out.text).toBe(TAG_TEXT);
  expect(out.pressed.filter((p) => p === "submit" || p === "enter")).toEqual([]);
});

// Like the post first: only the post's own Like button, pressed like a mouse; a comment's Like is never touched.
async function likePageFor(page: Page, opts: { marker?: boolean; alreadyLiked?: boolean; takes?: boolean } = {}) {
  const { marker = true, alreadyLiked = false, takes = true } = opts;
  const postLike = marker
    ? `<div role="button" aria-label="${alreadyLiked ? "Remove Like" : "Like"}" id="postLike"><span data-ad-rendering-role="like_button">Like</span></div>`
    : `<div role="button" aria-label="${alreadyLiked ? "Remove Like" : "Like"}" id="postLike">Like</div>`;
  await load(page, `<div role="article" aria-label="Post"><div dir="auto">Need a van to Pattaya</div>${postLike}
    <div class="comments"><div role="article" aria-label="Comment by Someone"><div dir="auto">Try Grab</div><div role="button" aria-label="Like" id="commentLike">Like</div></div></div>
    <form><div contenteditable="true" role="textbox" aria-label="Write a comment" style="min-height:20px"></div><button type="submit" aria-label="Post comment">Post</button></form></div>`);
  await page.evaluate((takes) => {
    const w = window as unknown as { pressed: string[] };
    // Like Facebook: only a real pointer press with a position counts; the button then shows it is pressed.
    document.getElementById("postLike")!.addEventListener("pointerdown", (e) => {
      if (takes && (e as PointerEvent).clientX > 0) { const b = document.getElementById("postLike")!; b.setAttribute("aria-label", "Remove Like"); b.setAttribute("aria-pressed", "true"); }
    });
    document.getElementById("commentLike")!.addEventListener("click", () => w.pressed.push("COMMENT LIKE"));
  }, takes);
}
const like = (page: Page) => page.evaluate(`(async () => { const h = window.WaydidiLeads; const r = await h.likePost(document, h.findCommentBox(document)); return { r, label: document.getElementById("postLike").getAttribute("aria-label"), pressed: window.pressed.filter((p) => p !== "click:DIV" && p !== "click:SPAN") }; })()`) as Promise<{ r: string; label: string; pressed: string[] }>;

test("likePost: presses the post's own Like button (Facebook's marker), never a comment's, never Post", async ({ page }) => {
  await likePageFor(page);
  expect(await like(page)).toEqual({ r: "liked", label: "Remove Like", pressed: [] });
});

test("likePost: without Facebook's marker, the post's Like button by its label; a comment's Like is skipped", async ({ page }) => {
  await likePageFor(page, { marker: false });
  expect(await like(page)).toEqual({ r: "liked", label: "Remove Like", pressed: [] });
});

test("likePost: an already-liked post is not pressed again (pressing would remove the Like)", async ({ page }) => {
  await likePageFor(page, { alreadyLiked: true });
  expect(await like(page)).toEqual({ r: "already", label: "Remove Like", pressed: [] });
});

test("likePost: a press Facebook does not take is reported; no Like button at all is reported too", async ({ page }) => {
  await likePageFor(page, { takes: false });
  expect((await like(page)).r).toBe("not_taken");
  await load(page, postPage());
  expect(await page.evaluate(`(async () => { const h = window.WaydidiLeads; return h.likePost(document, h.findCommentBox(document)); })()`)).toBe("none");
});

test("likePost: a Like button whose label also says 'change' is not read as already liked; aria-pressed decides when given", async ({ page }) => {
  await load(page, `<div role="article" aria-label="Post"><div role="button" aria-label="Like, press and hold to change reaction" id="postLike"><span data-ad-rendering-role="like_button">Like</span></div>
    <form><div contenteditable="true" role="textbox" aria-label="Write a comment" style="min-height:20px"></div></form></div>`);
  await page.evaluate(() => {
    document.getElementById("postLike")!.addEventListener("pointerdown", (e) => {
      if ((e as PointerEvent).clientX > 0) document.getElementById("postLike")!.setAttribute("aria-pressed", "true");
    });
  });
  expect(await page.evaluate(`(async () => { const h = window.WaydidiLeads; return h.likePost(document, h.findCommentBox(document)); })()`)).toBe("liked");
  // aria-pressed="false" wins over a label that sounds liked.
  await load(page, `<div role="article" aria-label="Post"><div role="button" aria-label="Remove Like" aria-pressed="false" id="postLike"><span data-ad-rendering-role="like_button">Like</span></div>
    <form><div contenteditable="true" role="textbox" aria-label="Write a comment" style="min-height:20px"></div></form></div>`);
  expect(await page.evaluate(`(async () => { const h = window.WaydidiLeads; return h.likePost(document, h.findCommentBox(document)); })()`)).toBe("not_taken");
});

test("attachPicture: Facebook's photo input outside the post's article (next to the composer) is found and used", async ({ page }) => {
  await load(page, `<div class="dialog"><div role="article" aria-label="Post"><div dir="auto">Need a van</div></div>
    <div class="composer"><div><div contenteditable="true" role="textbox" aria-label="Write a comment" style="min-height:20px">Hello</div></div>
    <input type="file" id="mine" accept="image/*,image/heif,image/heic,video/*" multiple style="display:none"></div><div id="previews"></div><style>#previews > *, #above > *, #under > * { display:block; width:60px; height:60px }</style></div>`);
  await page.evaluate(() => {
    document.getElementById("mine")!.addEventListener("change", (e) => {
      const img = document.createElement("img"); img.src = URL.createObjectURL((e.target as HTMLInputElement).files![0]); document.getElementById("previews")!.appendChild(img);
    });
  });
  expect(await attach(page)).toEqual({ r: "attached", name: "Waydidi_QR.jpg", previews: 1, pressed: [] });
});

test("details for the developer: button labels and page shape, no post text, comment text or names", async ({ page }) => {
  await likePageFor(page);
  const text = await page.evaluate(`(async () => { const h = window.WaydidiLeads, box = h.findCommentBox(document); await h.likePost(document, box); return h.details(document, box, { like: "liked", qr: "failed" }); })()`) as string;
  const d = JSON.parse(text);
  expect(d.results).toEqual({ like: "liked", qr: "failed" });
  expect(d.likeButtons.some((b: { marker: boolean; inComment: boolean }) => b.marker && !b.inComment)).toBe(true);
  expect(d.likeButtons.some((b: { inComment: boolean }) => b.inComment)).toBe(true);
  expect(d.composer[0]).toContain('div[textbox]"Write a comment"');
  for (const secret of ["Need a van to Pattaya", "Try Grab", "Someone"]) expect(text).not.toContain(secret);
});

test("likePost: another post earlier on the page is already liked; this post's Like (nearest the comment box) is the one pressed", async ({ page }) => {
  // Like the real page: an already-liked post from the feed comes first; the opened post's comment box is not inside
  // its article.
  const likeBtn = (id: string, label: string, pressed: string) => `<div role="button" aria-label="${label}" aria-pressed="${pressed}" id="${id}"><span data-ad-rendering-role="like_button">Like</span></div>`;
  await load(page, `<div class="feed"><div role="article" aria-label="Older post"><div dir="auto">Older post text</div>${likeBtn("feedLike", "Like", "true")}</div></div>
    <div class="dialog"><div role="article" aria-label="Post"><div dir="auto">Need a van to Pattaya</div>${likeBtn("postLike", "Like", "false")}</div>
      <div class="composer"><div contenteditable="true" role="textbox" aria-label="Write a comment" style="min-height:20px"></div></div></div>
    <div class="more"><div role="article" aria-label="More post">${likeBtn("moreLike", "Like", "false")}</div></div>`);
  await page.evaluate(() => {
    const w = window as unknown as { pressed: string[] };
    for (const id of ["feedLike", "moreLike"]) document.getElementById(id)!.addEventListener("pointerdown", () => w.pressed.push("WRONG " + id));
    document.getElementById("postLike")!.addEventListener("pointerdown", (e) => { if ((e as PointerEvent).clientX > 0) document.getElementById("postLike")!.setAttribute("aria-pressed", "true"); });
  });
  const out = await page.evaluate(`(async () => { const h = window.WaydidiLeads; const r = await h.likePost(document, h.findCommentBox(document)); return { r, mine: document.getElementById("postLike").getAttribute("aria-pressed"), wrong: window.pressed.filter((p) => p.startsWith("WRONG")) }; })()`);
  expect(out).toEqual({ r: "liked", mine: "true", wrong: [] });
});

// Facebook's page for a deleted post, or one only some people can see: the lead is skipped and the queue goes on.
test("unavailablePage: Facebook's 'content isn't available' page is recognised (English, Thai, Chinese); a normal post is not", async ({ page }) => {
  const check = async (html: string) => { await load(page, html); return page.evaluate(`window.WaydidiLeads.unavailablePage(document)`); };
  expect(await check(`<div><span>This content isn't available at the moment</span><span>When this happens, it's usually because the owner only shared it with a small group of people.</span><a>Go to Feed</a></div>`)).toBe(true);
  expect(await check(`<h2>This content isn’t available right now</h2>`)).toBe(true);
  expect(await check(`<span>เนื้อหานี้ไม่พร้อมใช้งานในขณะนี้</span>`)).toBe(true);
  expect(await check(`<span>此内容暂时无法显示</span>`)).toBe(true);
  expect(await check(postPage())).toBe(false);
  // A comment quoting the words is long text inside a post, not Facebook's page.
  expect(await check(`<div role="article"><span>Someone wrote that this content isn't available at the moment for them, but it works for me if you scroll down and refresh the page twice</span></div>`)).toBe(false);
});

const REPLY_SCRIPT = path.join(process.cwd(), "extensions", "fb-leads", "reply.js");

async function loadReplyTab(page: Page, html: string, opts: {
  lead: { id: string; comment: string; groupName?: string; auto: boolean; directAutoSubmit?: boolean };
  names?: string[];
}) {
  await page.setContent(`<!doctype html><html><body>${html}</body></html>`);
  await page.evaluate(({ lead, names }) => {
    const w = window as unknown as {
      __sent: Array<{ type: string; action?: string }>;
      __copied: string[];
      __likeClicks: number;
      chrome: unknown;
    };
    w.__sent = [];
    w.__copied = [];
    w.__likeClicks = 0;
    document.getElementById("likeBtn")?.addEventListener("pointerdown", () => { w.__likeClicks++; });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: (t: string) => { w.__copied.push(t); return Promise.resolve(); } },
    });
    w.chrome = {
      runtime: {
        sendMessage: (m: { type: string; action?: string }) => {
          w.__sent.push(m);
          if (m.type === "reply-draft") return Promise.resolve({ lead });
          if (m.type === "reply-ready") return Promise.resolve({ ok: true });
          if (m.type === "reply-status") return Promise.resolve({ ok: true, status: "sent", approved: false });
          return Promise.resolve({ ok: true });
        },
      },
      storage: {
        local: {
          get: (defs: Record<string, unknown>) => Promise.resolve(Object.assign({}, defs, { names })),
          set: () => Promise.resolve(),
        },
      },
    };
  }, { lead: opts.lead, names: opts.names ?? ["Waydidi Travel"] });
  await page.addScriptTag({ path: REPLIER });
  await page.addScriptTag({ path: REPLY_SCRIPT });
}

test("reply.js: duplicate comment already on post calls reply-done posted immediately without liking or typing", async ({ page }) => {
  await loadReplyTab(page, `<div role="article" aria-label="Post">
    <div dir="auto">Need a driver from BKK to Pattaya</div>
    <div role="button" aria-label="Like" aria-pressed="false" id="likeBtn"><span data-ad-rendering-role="like_button">Like</span></div>
    <div class="comments">${comment("Waydidi Travel", "Hi! We can help with a private van.")}</div>
    <form><div contenteditable="true" role="textbox" aria-label="Write a comment" style="min-height:20px" id="box"></div></form>
  </div>`, {
    lead: { id: "1111111111111111", comment: "Hi! Private transfer available.", groupName: "Phuket Travel", auto: true },
  });
  await expect.poll(async () => {
    return page.evaluate(() => (window as unknown as { __sent: Array<{ type: string; action?: string }> }).__sent.filter((m) => m.type === "reply-done"));
  }, { timeout: 2000 }).toEqual([{ type: "reply-done", action: "posted" }]);
  const state = await page.evaluate(() => ({
    likeClicks: (window as unknown as { __likeClicks: number }).__likeClicks,
    boxText: document.getElementById("box")!.textContent,
    sentTypes: (window as unknown as { __sent: Array<{ type: string }> }).__sent.map((m) => m.type),
  }));
  expect(state.likeClicks).toBe(0);
  expect(state.boxText).toBe("");
  expect(state.sentTypes).not.toContain("reply-ready");
});

test("reply.js: already-liked post in direct mode skips 5-12s wait, shows groupName, skips Telegram polling, and supports Alt+P/S/C", async ({ page }) => {
  const start = Date.now();
  await loadReplyTab(page, `<div role="article" aria-label="Post">
    <div dir="auto">Looking for a taxi from Krabi airport to Ao Nang</div>
    <div role="button" aria-label="Like" aria-pressed="true" id="likeBtn"><span data-ad-rendering-role="like_button">Like</span></div>
    <form><div contenteditable="true" role="textbox" aria-label="Write a comment" style="min-height:20px" id="box"></div></form>
  </div>`, {
    lead: { id: "2222222222222222", comment: "Hi! Private sedan takes about 40 minutes.", groupName: "Krabi Travel", auto: false },
  });
  await expect.poll(() => page.evaluate(() => document.getElementById("box")!.textContent?.trim()), { timeout: 3000 }).toContain("Private sedan");
  expect(Date.now() - start).toBeLessThan(3500);
  const barInfo = await page.evaluate(() => {
    const root = document.getElementById("waydidi-reply-bar")!.shadowRoot!;
    return {
      grp: root.querySelector(".grp")?.textContent ?? "",
      msg: root.querySelector(".msg")?.textContent ?? "",
      sentTypes: (window as unknown as { __sent: Array<{ type: string }> }).__sent.map((m) => m.type),
    };
  });
  expect(barInfo.grp).toBe("Krabi Travel");
  expect(barInfo.msg).toContain("press Post on Facebook yourself");
  expect(barInfo.sentTypes).not.toContain("reply-ready");

  // Alt+C copies the draft; Alt+S skips; subsequent Alt+P is ignored once finished.
  await page.keyboard.press("Alt+c");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __copied: string[] }).__copied)).toEqual(["Hi! Private sedan takes about 40 minutes."]);
  await page.keyboard.press("Alt+s");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __sent: Array<{ type: string; action?: string }> }).__sent.filter((m) => m.type === "reply-done"))).toEqual([{ type: "reply-done", action: "skipped" }]);
  await page.keyboard.press("Alt+p");
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => (window as unknown as { __sent: Array<{ type: string; action?: string }> }).__sent.filter((m) => m.type === "reply-done"))).toEqual([{ type: "reply-done", action: "skipped" }]);
});

test("reply.js: MutationObserver catches delayed comment box and newly posted comment quickly", async ({ page }) => {
  await loadReplyTab(page, `<div role="article" aria-label="Post" id="post">
    <div dir="auto">Best route from Phuket to Khao Lak?</div>
    <div role="button" aria-label="Like" aria-pressed="true"><span data-ad-rendering-role="like_button">Like</span></div>
    <div class="comments" id="comments"></div>
    <div id="composerSlot"></div>
  </div>`, {
    lead: { id: "3333333333333333", comment: "About 90 minutes north along Route 4.", groupName: "Khao Lak", auto: false },
  });
  // Insert comment box 120ms after load (well before 1500ms fallback interval).
  await page.waitForTimeout(120);
  await page.evaluate(() => {
    document.getElementById("composerSlot")!.innerHTML = '<form><div contenteditable="true" role="textbox" aria-label="Write a comment" style="min-height:20px" id="box"></div></form>';
  });
  await expect.poll(() => page.evaluate(() => document.getElementById("box")?.textContent?.trim() ?? ""), { timeout: 2500 }).toContain("Route 4");

  // Simulate user posting the comment -> MutationObserver should mark posted quickly (<800ms).
  const t0 = Date.now();
  await page.evaluate(() => {
    document.getElementById("box")!.textContent = "";
    document.getElementById("comments")!.innerHTML = '<div role="article" aria-label="Comment by Waydidi Travel just now"><a href="/u/1">Waydidi Travel</a><div dir="auto">About 90 minutes north along Route 4.</div></div>';
  });
  await expect.poll(() => page.evaluate(() => (window as unknown as { __sent: Array<{ type: string; action?: string }> }).__sent.filter((m) => m.type === "reply-done")), { timeout: 1000 }).toEqual([{ type: "reply-done", action: "posted" }]);
  expect(Date.now() - t0).toBeLessThan(1000);
});

// ---- v2.0 Follow-up reply detection (findFollowupReplies, expandWaydidiReplies, followup.js) ----
const FOLLOWUP_SCRIPT = path.join(process.cwd(), "extensions", "fb-leads", "followup.js");

test("findFollowupReplies & expandWaydidiReplies: detects nested replies after Waydidi's comment, ignores unrelated comments, and expands 1 toggle without touching Post/Like/Reply", async ({ page }) => {
  await load(page, `
    <div role="article" aria-label="Post">
      <div data-ad-rendering-role="story_message"><div dir="auto">Need a van from BKK airport to Pattaya tomorrow</div></div>
      <div role="button" aria-label="Like" id="postLike">Like</div>
      <ul class="comments">
        <li>
          <div role="article" aria-label="Comment by Unrelated User 1 hour ago">
            <a href="https://www.facebook.com/unrelated.person">Unrelated User</a>
            <div dir="auto">Try taking the bus from Ekkamai</div>
            <div role="button" id="unrelatedToggle">View 2 replies</div>
          </div>
        </li>
        <li id="waydidiThread">
          <div role="article" aria-label="Comment by Waydidi Travel 25 minutes ago">
            <a href="https://www.facebook.com/waydiditravel">Waydidi Travel</a>
            <div dir="auto">Hi! A private van from BKK airport to Pattaya takes around 2 hours door to door.</div>
            <div role="button" aria-label="Like" id="commentLike">Like</div>
            <div role="button" aria-label="Reply" id="commentReply">Reply</div>
          </div>
          <div class="nested-replies" id="nestedReplies">
            <div role="article" aria-label="Reply by Jane Traveler to Waydidi Travel 10 minutes ago">
              <a href="https://www.facebook.com/jane.traveler.88">Jane Traveler</a>
              <div dir="auto">How much for 6 passengers with luggage tomorrow morning?</div>
            </div>
            <div role="button" id="viewMoreBtn">View 1 reply</div>
          </div>
        </li>
      </ul>
      <form>
        <div contenteditable="true" role="textbox" aria-label="Write a public comment…" style="min-height:20px"></div>
        <button type="submit" aria-label="Post comment" id="postSubmit">Post</button>
      </form>
    </div>
  `);

  await page.evaluate(() => {
    const w = window as unknown as { __badClicks: string[]; __toggleClicks: number };
    w.__badClicks = [];
    w.__toggleClicks = 0;
    for (const id of ["postLike", "commentLike", "commentReply", "postSubmit", "unrelatedToggle"]) {
      document.getElementById(id)!.addEventListener("click", () => w.__badClicks.push(id));
    }
    document.getElementById("viewMoreBtn")!.addEventListener("click", () => {
      w.__toggleClicks++;
      const el = document.createElement("div");
      el.setAttribute("role", "article");
      el.setAttribute("aria-label", "Reply by Bob Passenger to Waydidi Travel 2 minutes ago");
      el.innerHTML = '<a href="https://www.facebook.com/bob.passenger">Bob Passenger</a><div dir="auto">Do you have child seats available as well?</div>';
      document.getElementById("nestedReplies")!.appendChild(el);
    });
  });

  const before = await page.evaluate(() => {
    const h = (window as unknown as { WaydidiLeads: { findFollowupReplies: (d: Document, o: { names: string[]; commentPrefix: string }) => string[] } }).WaydidiLeads;
    return h.findFollowupReplies(document, { names: ["Waydidi Travel"], commentPrefix: "Hi! A private van from BKK airport to Pattaya takes around 2 hours" });
  });
  expect(before).toEqual(["How much for 6 passengers with luggage tomorrow morning?"]);

  const afterExpand = await page.evaluate(() => {
    const h = (window as unknown as {
      WaydidiLeads: {
        expandWaydidiReplies: (d: Document, o: { names: string[]; commentPrefix: string }) => number;
        findFollowupReplies: (d: Document, o: { names: string[]; commentPrefix: string }) => string[];
      };
    }).WaydidiLeads;
    const opts = { names: ["Waydidi Travel"], commentPrefix: "Hi! A private van from BKK airport to Pattaya takes around 2 hours" };
    const clicked1 = h.expandWaydidiReplies(document, opts);
    const clicked2 = h.expandWaydidiReplies(document, opts); // WeakSet prevents double-clicking same toggle
    return {
      clicked1,
      clicked2,
      replies: h.findFollowupReplies(document, opts),
      badClicks: (window as unknown as { __badClicks: string[] }).__badClicks,
      toggleClicks: (window as unknown as { __toggleClicks: number }).__toggleClicks,
    };
  });

  expect(afterExpand.clicked1).toBe(1);
  expect(afterExpand.clicked2).toBe(0);
  expect(afterExpand.toggleClicks).toBe(1);
  expect(afterExpand.badClicks).toEqual([]);
  expect(afterExpand.replies).toEqual([
    "How much for 6 passengers with luggage tomorrow morning?",
    "Do you have child seats available as well?",
  ]);
});

test("findFollowupReplies: self-excludes Waydidi comments/replies by configured names and commentPrefix", async ({ page }) => {
  const prefix = "Hi! We can arrange a private airport transfer from Suvarnabhumi directly to your hotel.";
  await load(page, `
    <div role="article" aria-label="Post">
      <div data-ad-rendering-role="story_message"><div dir="auto">Looking for a BKK airport pickup</div></div>
      <ul class="comments">
        <li>
          <div role="article" aria-label="Comment by Staff Profile 20 minutes ago">
            <a href="https://www.facebook.com/staff.profile">Staff Profile</a>
            <div dir="auto">${prefix} Feel free to message us anytime.</div>
          </div>
          <div class="nested">
            <div role="article" aria-label="Reply by Waydidi Travel to Staff Profile 15 minutes ago">
              <a href="https://www.facebook.com/waydiditravel">Waydidi Travel</a>
              <div dir="auto">We also include flight tracking and meet and greet!</div>
            </div>
            <div role="article" aria-label="Reply by Staff Alias to Waydidi Travel 12 minutes ago">
              <a href="https://www.facebook.com/staff.alias">Staff Alias</a>
              <div dir="auto">${prefix}</div>
            </div>
            <div role="article" aria-label="Reply by Real Guest to Waydidi Travel 5 minutes ago">
              <a href="https://www.facebook.com/real.guest">Real Guest</a>
              <div dir="auto">Great, what is the fixed price for 2 adults to Hua Hin?</div>
            </div>
          </div>
        </li>
      </ul>
    </div>
  `);

  const replies = await page.evaluate((commentPrefix) => {
    const h = (window as unknown as { WaydidiLeads: { findFollowupReplies: (d: Document, o: { names: string[]; commentPrefix: string }) => string[] } }).WaydidiLeads;
    return h.findFollowupReplies(document, { names: ["Waydidi Travel"], commentPrefix });
  }, prefix);

  expect(replies).toEqual(["Great, what is the fixed price for 2 adults to Hua Hin?"]);
});

test("findFollowupReplies: strict zero-PII — author names in aria-label and profile hrefs never leak into snippets", async ({ page }) => {
  await load(page, `
    <div role="article" aria-label="Post">
      <div data-ad-rendering-role="story_message"><div dir="auto">Transfer from Phuket airport to Khao Lak?</div></div>
      <ul class="comments">
        <li>
          <div role="article" aria-label="Comment by Waydidi Travel 30 minutes ago">
            <a href="https://www.facebook.com/waydiditravel">Waydidi Travel</a>
            <div dir="auto">Private sedan or SUV available with meet and greet at HKT.</div>
          </div>
          <div class="nested">
            <div role="article" aria-label="Reply by Alice SecretSurname to Waydidi Travel 4 minutes ago">
              <a href="https://www.facebook.com/alice.secret.99123">Alice SecretSurname</a>
              <div dir="auto">Can you pick us up at 11pm? Check https://www.facebook.com/alice.secret.99123 for flight details.</div>
            </div>
          </div>
        </li>
      </ul>
    </div>
  `);

  const replies = await page.evaluate(() => {
    const h = (window as unknown as { WaydidiLeads: { findFollowupReplies: (d: Document, o: { names: string[]; commentPrefix: string }) => string[] } }).WaydidiLeads;
    return h.findFollowupReplies(document, { names: ["Waydidi Travel"], commentPrefix: "Private sedan or SUV available" });
  });

  expect(replies).toHaveLength(1);
  expect(replies[0]).toBe("Can you pick us up at 11pm? Check for flight details.");
  for (const pii of ["Alice", "SecretSurname", "alice.secret", "facebook.com"]) {
    expect(replies[0]).not.toContain(pii);
  }
});

test("findFollowupReplies: Comet link-wrapped and heading author nodes never leak PII and still self-exclude Waydidi replies", async ({ page }) => {
  await load(page, `
    <div role="article" aria-label="Post">
      <div data-ad-rendering-role="story_message"><div dir="auto">Private van from BKK to Hua Hin for 6 people?</div></div>
      <ul class="comments">
        <li>
          <div role="article" aria-label="Comment 30 minutes ago">
            <div dir="auto"><a href="https://www.facebook.com/waydidi">Waydidi Travel</a></div>
            <div dir="auto">Hi! We run private vans from BKK airport to Hua Hin every day.</div>
          </div>
          <div class="nested">
            <div role="article" aria-label="Reply by Alice SecretSurname to Waydidi Travel 5 minutes ago">
              <div dir="auto"><a href="https://www.facebook.com/alice.secret">Alice SecretSurname</a></div>
              <div role="heading" aria-level="3"><div dir="auto">Alice SecretSurname</div></div>
              <div dir="auto">How much for 6 people to Hua Hin?</div>
            </div>
            <div role="article" aria-label="Reply 1 minute ago">
              <div dir="auto"><a href="https://www.facebook.com/waydidi">Waydidi Travel</a></div>
              <div dir="auto">We can quote a fixed rate including tolls and fuel.</div>
            </div>
          </div>
        </li>
      </ul>
    </div>
  `);

  const replies = await page.evaluate(() => {
    const h = (window as unknown as { WaydidiLeads: { findFollowupReplies: (d: Document, o: { names: string[]; commentPrefix: string }) => string[] } }).WaydidiLeads;
    return h.findFollowupReplies(document, { names: ["Waydidi Travel"], commentPrefix: "Hi! We run private vans from BKK airport" });
  });

  expect(replies).toEqual(["How much for 6 people to Hua Hin?"]);
  for (const forbidden of ["Alice", "SecretSurname", "alice.secret", "fixed rate"]) {
    expect(replies[0]).not.toContain(forbidden);
  }
});

test("followup.js: renders Shadow DOM status bar with Stop button and stays strictly read-only", async ({ page }) => {
  const URL = "https://www.facebook.com/groups/phuket/posts/1234567890/#waydidi-followup=4444444444444444";
  const pageHtml = `<!doctype html><html><body>
    <div role="article" aria-label="Post">
      <div data-ad-rendering-role="story_message"><div dir="auto">Need a driver to Krabi</div></div>
      <div role="button" aria-label="Like" id="likeBtn">Like</div>
      <ul class="comments">
        <li>
          <div role="article" aria-label="Comment by Waydidi Travel 15 minutes ago">
            <a href="https://www.facebook.com/waydiditravel">Waydidi Travel</a>
            <div dir="auto">We run private transfers from Phuket to Krabi daily.</div>
            <div role="button" aria-label="Reply" id="replyBtn">Reply</div>
          </div>
          <div class="nested">
            <div role="article" aria-label="Reply by Somchai Secret to Waydidi Travel 3 minutes ago">
              <a href="https://www.facebook.com/somchai.secret">Somchai Secret</a>
              <div dir="auto">Yes please quote for 4 adults next Friday.</div>
            </div>
          </div>
        </li>
      </ul>
      <form><div contenteditable="true" role="textbox" aria-label="Write a comment" style="min-height:20px"></div><button type="submit" aria-label="Post comment" id="postBtn">Post</button></form>
    </div>
  </body></html>`;

  await page.route("https://www.facebook.com/**", (route) => route.fulfill({ contentType: "text/html", body: pageHtml }));
  await page.addInitScript(() => {
    const w = window as unknown as {
      __sent: Array<{ type: string; id?: string; snippet?: string; status?: string }>;
      __unsafeClicks: string[];
      chrome: unknown;
    };
    w.__sent = [];
    w.__unsafeClicks = [];
    w.chrome = {
      runtime: {
        sendMessage: (m: { type: string; id?: string; snippet?: string; status?: string }) => {
          w.__sent.push(m);
          if (m.type === "is-followup-tab") {
            return Promise.resolve({
              followup: true,
              lead: { id: "4444444444444444", url: "https://www.facebook.com/groups/phuket/posts/1234567890/", groupName: "Phuket", commentPrefix: "We run private transfers" },
            });
          }
          return Promise.resolve({ ok: true });
        },
      },
      storage: {
        local: {
          get: (defs: Record<string, unknown>) => Promise.resolve(Object.assign({}, defs, { names: ["Waydidi Travel"] })),
        },
      },
    };
  });

  await page.goto(URL);
  await page.evaluate(() => {
    const w = window as unknown as { __unsafeClicks: string[] };
    for (const id of ["likeBtn", "replyBtn", "postBtn"]) {
      document.getElementById(id)!.addEventListener("click", () => w.__unsafeClicks.push(id));
    }
  });
  await page.addScriptTag({ path: REPLIER });
  await page.addScriptTag({ path: FOLLOWUP_SCRIPT });

  // Shadow DOM bar appears immediately with exact copy and working Stop button.
  await expect.poll(() => page.evaluate(() => {
    const host = document.getElementById("waydidi-followup-bar");
    return host?.shadowRoot?.textContent?.replace(/\s+/g, " ").trim() ?? "";
  })).toContain("Waydidi · Checking replies on your comment…");

  await page.evaluate(() => {
    const btn = document.getElementById("waydidi-followup-bar")!.shadowRoot!.querySelector("button")!;
    btn.click();
  });

  await expect.poll(() => page.evaluate(() => ({
    barExists: Boolean(document.getElementById("waydidi-followup-bar")),
    stopped: (window as unknown as { __sent: Array<{ type: string }> }).__sent.some((m) => m.type === "followup-stop"),
    unsafeClicks: (window as unknown as { __unsafeClicks: string[] }).__unsafeClicks,
  }))).toEqual({ barExists: false, stopped: true, unsafeClicks: [] });

  // Second check: let active pass complete naturally -> reports zero-PII followup-hit + followup-done with zero Post/Like/Reply clicks.
  await page.reload();
  await page.evaluate(() => {
    const w = window as unknown as { __unsafeClicks: string[] };
    for (const id of ["likeBtn", "replyBtn", "postBtn"]) {
      document.getElementById(id)!.addEventListener("click", () => w.__unsafeClicks.push(id));
    }
  });
  await page.addScriptTag({ path: REPLIER });
  await page.addScriptTag({ path: FOLLOWUP_SCRIPT });

  await expect.poll(() => page.evaluate(() => (window as unknown as { __sent: Array<{ type: string }> }).__sent.some((m) => m.type === "followup-done")), { timeout: 9000 }).toBe(true);
  const completed = await page.evaluate(() => ({
    sent: (window as unknown as { __sent: Array<{ type: string; id?: string; snippet?: string; status?: string }> }).__sent,
    unsafeClicks: (window as unknown as { __unsafeClicks: string[] }).__unsafeClicks,
    barExists: Boolean(document.getElementById("waydidi-followup-bar")),
  }));
  expect(completed.barExists).toBe(false);
  expect(completed.unsafeClicks).toEqual([]);
  const hit = completed.sent.find((m) => m.type === "followup-hit");
  expect(hit).toEqual({ type: "followup-hit", id: "4444444444444444", snippet: "Yes please quote for 4 adults next Friday." });
  expect(JSON.stringify(hit)).not.toContain("Somchai");
  expect(completed.sent.find((m) => m.type === "followup-done")).toMatchObject({ type: "followup-done", status: "ok" });
});

test("commentsDisabled: recognises EN/TH/ZH banners (including modal footer), ignores post body, comment articles, reply bar, and visible comment box", async ({ page }) => {
  const check = async (html: string) => {
    await load(page, html);
    return page.evaluate(`window.WaydidiLeads.commentsDisabled(document)`);
  };

  // Positive: Facebook modal footer banner ("John Hodge turned off commenting for this post.") outside comment articles & post body.
  expect(await check(`
    <div role="dialog" aria-label="John Hodge's Post">
      <div role="article" aria-label="Post">
        <div data-ad-preview="message"><div dir="auto">Just sharing a sunset photo from Phuket!</div></div>
      </div>
      <div class="modal-footer">
        <span>John Hodge turned off commenting for this post.</span>
      </div>
    </div>
  `)).toBe(true);

  // Positive: EN / TH / ZH variants.
  for (const notice of [
    "Commenting has been turned off for this post.",
    "Commenting is turned off",
    "Comments are turned off",
    "Comments have been turned off.",
    "John Hodge limited who can comment on this post.",
    "เจ้าของโพสต์ปิดการแสดงความคิดเห็นสำหรับโพสต์นี้",
    "ปิดคอมเมนต์แล้ว",
    "John 已关闭此帖子的评论",
    "John 已關閉此貼文的留言",
    "John 限制了可对此帖子发表评论的用户",
    "John 限制了可對此貼文留言的用戶",
  ]) {
    expect(await check(`<div class="banner"><span>${notice}</span></div>`), `should detect: ${notice}`).toBe(true);
  }

  // Negative: visible comment box present alongside a banner -> false.
  expect(await check(`
    ${postPage()}
    <div class="banner"><span>John Hodge turned off commenting for this post.</span></div>
  `)).toBe(false);

  // Negative: phrase appears ONLY inside [data-ad-preview="message"] (post body) -> false.
  expect(await check(`
    <div role="dialog">
      <div role="article" aria-label="Post">
        <div data-ad-preview="message"><div dir="auto"><span>Why did admin say commenting is turned off on my last post?</span></div></div>
      </div>
    </div>
  `)).toBe(false);

  // Negative: phrase appears ONLY inside a labelled comment [role="article"] -> false.
  expect(await check(`
    <div role="article" aria-label="Post">
      <div data-ad-preview="message"><div dir="auto">Need a taxi from BKK to Pattaya</div></div>
      <div class="comments">
        <div role="article" aria-label="Comment by Jane 5 minutes ago">
          <div dir="auto"><span>Looks like they turned off commenting for this post earlier</span></div>
        </div>
      </div>
    </div>
  `)).toBe(false);

  // Negative: phrase appears ONLY inside an unlabelled innermost comment [role="article"] -> false.
  expect(await check(`
    <div role="article" aria-label="Post">
      <div class="comments">
        <div role="article"><span>comments are turned off</span></div>
      </div>
    </div>
  `)).toBe(false);

  // Negative: phrase appears ONLY inside our own #waydidi-reply-bar -> false.
  expect(await check(`
    <div id="waydidi-reply-bar"><span>Comments are turned off on this post.</span></div>
  `)).toBe(false);
});

test("loginRequiredPage: detects login/checkpoint URLs and form markers, returns false on normal post page", async ({ page }) => {
  await load(page, postPage());
  expect(await page.evaluate(`window.WaydidiLeads.loginRequiredPage(document)`)).toBe(false);

  await load(page, `<form action="/login/device-based/regular/login/"><input name="email"><input name="pass" type="password"></form>`);
  expect(await page.evaluate(`window.WaydidiLeads.loginRequiredPage(document)`)).toBe(true);

  await load(page, `<div><a href="/checkpoint/1234567890/">Verify your account</a></div>`);
  expect(await page.evaluate(`window.WaydidiLeads.loginRequiredPage(document)`)).toBe(true);

  // URL pathname check (/login and /checkpoint) via routed page.
  await page.route("https://www.facebook.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><html><body><div>Loading…</div></body></html>" }),
  );
  await page.goto("https://www.facebook.com/login/?next=%2Fgroups%2Fphuket%2F");
  await page.addScriptTag({ path: REPLIER });
  expect(await page.evaluate(`window.WaydidiLeads.loginRequiredPage(document)`)).toBe(true);

  await page.goto("https://www.facebook.com/checkpoint/?next=%2F");
  await page.addScriptTag({ path: REPLIER });
  expect(await page.evaluate(`window.WaydidiLeads.loginRequiredPage(document)`)).toBe(true);

  await page.goto("https://www.facebook.com/groups/phuket/posts/12345/");
  await page.addScriptTag({ path: REPLIER });
  expect(await page.evaluate(`window.WaydidiLeads.loginRequiredPage(document)`)).toBe(false);
});

test("reply.js: auto-skips on a comments-off modal DOM without clicking Skip", async ({ page }) => {
  await loadReplyTab(page, `
    <div role="dialog" aria-label="John Hodge's Post">
      <div role="article" aria-label="Post">
        <div data-ad-preview="message"><div dir="auto">Looking for a private van from BKK to Hua Hin</div></div>
      </div>
      <div class="modal-footer">
        <span>John Hodge turned off commenting for this post.</span>
      </div>
    </div>
  `, {
    lead: { id: "5555555555555555", comment: "Hi! Private van takes around 3 hours.", groupName: "Hua Hin Expats", auto: false },
  });

  // Two 1500ms interval ticks (~3s) trigger the comments-off fast-skip without clicking Skip.
  await expect.poll(() =>
    page.evaluate(() => (window as unknown as { __sent: Array<{ type: string; action?: string }> }).__sent.filter((m) => m.type === "reply-done")),
  { timeout: 6000 }).toEqual([{ type: "reply-done", action: "skipped" }]);

  const msg = await page.evaluate(() => document.getElementById("waydidi-reply-bar")?.shadowRoot?.querySelector(".msg")?.textContent ?? "");
  expect(msg).toContain("Comments are turned off on this post. Skipped.");
});

test("reply.js: guarded directAutoSubmit shows 5–9s countdown with Cancel (review) that aborts auto-submit safely", async ({ page }) => {
  await loadReplyTab(page, `<div role="article" aria-label="Post">
    <div dir="auto">Best beach in Phuket?</div>
    <div role="button" aria-label="Like" aria-pressed="true"><span data-ad-rendering-role="like_button">Like</span></div>
    <form><div contenteditable="true" role="textbox" aria-label="Write a comment" style="min-height:20px" id="box"></div>
    <button type="submit" aria-label="Post comment" id="postBtn">Post</button></form>
  </div>`, {
    lead: { id: "8888888888888888", comment: "Kata is calmer for families.", groupName: "Phuket Travel", auto: false, directAutoSubmit: true },
  });

  await page.evaluate(() => {
    const w = window as unknown as { __submitted: number };
    w.__submitted = 0;
    document.getElementById("postBtn")!.addEventListener("click", (e) => { e.preventDefault(); w.__submitted++; });
  });

  await expect.poll(() =>
    page.evaluate(() => document.getElementById("waydidi-reply-bar")?.shadowRoot?.querySelector(".msg")?.textContent ?? ""),
  { timeout: 3000 }).toMatch(/Auto-submitting in [5-9]s…/);

  await page.evaluate(() => {
    const btns = Array.from(document.getElementById("waydidi-reply-bar")!.shadowRoot!.querySelectorAll("button"));
    btns.find((b) => b.textContent === "Cancel (review)")!.click();
  });

  await expect.poll(() =>
    page.evaluate(() => document.getElementById("waydidi-reply-bar")?.shadowRoot?.querySelector(".msg")?.textContent ?? ""),
  ).toContain("Auto-submit cancelled.");

  expect(await page.evaluate(() => (window as unknown as { __submitted: number }).__submitted)).toBe(0);
});

test("sanitizeComment & fillComment: strips Markdown before pasting into Facebook's editor and on execCommand fallback", async ({ page }) => {
  const raw = "**Head into Phuket Town for your wait, not the airport.** The Sino-Portuguese streets are great.\n\n* Coffee on *Thalang Road*\n* Budget 2 * 3 = 6 hrs\n\nWhatsApp +66 63 206 4884";
  const clean = "Head into Phuket Town for your wait, not the airport. The Sino-Portuguese streets are great.\n\n- Coffee on Thalang Road\n- Budget 2 * 3 = 6 hrs\n\nWhatsApp +66 63 206 4884";

  await load(page, postPage({ pasteAware: true }));
  const pasteOut = await page.evaluate(`(async () => {
    const h = window.WaydidiLeads, box = h.findCommentBox(document);
    let clipboardSeen = "";
    box.addEventListener("paste", (e) => { clipboardSeen = e.clipboardData ? e.clipboardData.getData("text/plain") : ""; }, true);
    const r = await h.fillComment(document, box, ${JSON.stringify(raw)});
    return { r, clipboardSeen, text: box.innerText, direct: h.sanitizeComment(${JSON.stringify(raw)}), pressed: window.pressed };
  })()`) as { r: string; clipboardSeen: string; text: string; direct: string; pressed: string[] };
  expect(pasteOut.r).toBe("filled");
  expect(pasteOut.direct).toBe(clean);
  expect(pasteOut.clipboardSeen).toBe(clean);
  expect(pasteOut.text).toBe(clean);
  expect(pasteOut.pressed).toEqual([]);

  // Fallback editor (paste ignored): execCommand receives sanitized plain text with newlines collapsed to spaces.
  await load(page, postPage());
  const fallbackOut = await page.evaluate(`(async () => {
    const h = window.WaydidiLeads, box = h.findCommentBox(document);
    const r = await h.fillComment(document, box, ${JSON.stringify(raw)});
    return { r, text: box.textContent, pressed: window.pressed };
  })()`) as { r: string; text: string; pressed: string[] };
  expect(fallbackOut.r).toBe("filled");
  expect(fallbackOut.text).toBe(clean.replace(/\s*\n+\s*/g, " "));
  expect(fallbackOut.text).not.toContain("**");
  expect(fallbackOut.pressed).toEqual([]);
});

test("reply.js: sanitizes lead.comment on receipt so manual Copy draft and pre-paste fill use clean plain text", async ({ page }) => {
  const raw = "**Head into Phuket Town for your wait, not the airport.**\n\n* Coffee on *Thalang Road*\n\nWhatsApp +66 63 206 4884";
  const clean = "Head into Phuket Town for your wait, not the airport.\n\n- Coffee on Thalang Road\n\nWhatsApp +66 63 206 4884";
  await loadReplyTab(page, postPage({ pasteAware: true, boxText: "existing draft" }), {
    lead: { id: "6666666666666666", comment: raw, groupName: "Phuket Travel", auto: false },
  });

  // Busy comment box shows Copy draft button; clicking it copies sanitized plain text (zero Markdown).
  await expect.poll(() =>
    page.evaluate(() => {
      const btns = document.getElementById("waydidi-reply-bar")?.shadowRoot?.querySelectorAll("button") ?? [];
      return Array.from(btns).map((b) => b.textContent);
    }),
  { timeout: 6000 }).toContain("Copy draft");

  await page.evaluate(() => {
    const btns = Array.from(document.getElementById("waydidi-reply-bar")!.shadowRoot!.querySelectorAll("button"));
    btns.find((b) => b.textContent === "Copy draft")!.click();
  });

  await expect.poll(() => page.evaluate(() => (window as unknown as { __copied: string[] }).__copied)).toEqual([clean]);
});
