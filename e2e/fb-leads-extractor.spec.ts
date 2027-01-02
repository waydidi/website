import { expect, test } from "@playwright/test";
import path from "node:path";

// The Facebook leads browser extension (extensions/fb-leads/extractor.js) reads the posts on screen. These pages copy
// the shape of a Facebook group feed (nested comments, author links, tracking parameters, truncated text) with made-up
// content; they do not touch Facebook. Facebook changes its markup over time: when the extension stops finding posts,
// add the new shape here first.
const EXTRACTOR = path.join(process.cwd(), "extensions", "fb-leads", "extractor.js");
type Post = { url: string; text: string; groupName: string };

async function read(page: import("@playwright/test").Page, html: string, title = "(3) Koh Chang Community | Facebook"): Promise<Post[]> {
  await page.setContent(`<!doctype html><html><head><title>${title}</title></head><body>${html}</body></html>`);
  await page.addScriptTag({ path: EXTRACTOR });
  return page.evaluate(() => (window as unknown as { WaydidiLeads: { findPosts: (d: Document) => Post[] } }).WaydidiLeads.findPosts(document));
}

const post = (opts: { id: string; text: string; kind?: string; marker?: boolean }) => `
  <div role="article">
    <h2><a href="/groups/111/user/999/?__cft__[0]=AZ">Someone Else</a></h2>
    <a href="/groups/111/${opts.kind ?? "posts"}/${opts.id}/?__cft__[0]=AZabc&__tn__=%2CO%2CP-R">2h</a>
    ${opts.marker === false ? `<div dir="auto">${opts.text}</div>` : `<div data-ad-rendering-role="story_message"><div dir="auto">${opts.text}</div></div>`}
    <div role="button">Like</div>
    <div role="article">
      <a href="/groups/111/posts/${opts.id}/?comment_id=555">5m</a>
      <div dir="auto">Try the Grab app, it works fine on the island, honestly.</div>
    </div>
  </div>`;

test("reads the link, text and group name of each post, and ignores comments and authors", async ({ page }) => {
  const posts = await read(page, `<div role="feed">
    ${post({ id: "1234567890", text: "Looking for a driver from Trat airport to Koh Chang for 4 people on 20 December" })}
    ${post({ id: "pfbid02AbCdEf123456", text: "Which beach is best for kids in January? We have a 3 year old." })}
  </div>`);
  expect(posts.map((p) => p.url)).toEqual([
    "https://www.facebook.com/groups/111/posts/1234567890/?__cft__[0]=AZabc&__tn__=%2CO%2CP-R",
    "https://www.facebook.com/groups/111/posts/pfbid02AbCdEf123456/?__cft__[0]=AZabc&__tn__=%2CO%2CP-R",
  ]);
  expect(posts[0].text).toBe("Looking for a driver from Trat airport to Koh Chang for 4 people on 20 December");
  expect(posts.every((p) => p.groupName === "Koh Chang Community")).toBe(true);
  expect(JSON.stringify(posts)).not.toContain("Someone Else");
  expect(JSON.stringify(posts)).not.toContain("Grab app");
});

test("reads the permalink form and falls back to the longest text block when Facebook's markers are missing", async ({ page }) => {
  const posts = await read(page, post({ id: "777888999", kind: "permalink", marker: false, text: "Can anyone recommend a reliable van with a child seat for Bangkok to Hua Hin?" }));
  expect(posts).toHaveLength(1);
  expect(posts[0].url).toContain("/groups/111/permalink/777888999/");
  expect(posts[0].text).toContain("child seat");
});

test("leaves out posts with no link or almost no text, and a post shown twice is read once", async ({ page }) => {
  const posts = await read(page, `
    <div role="article"><div data-ad-rendering-role="story_message"><div dir="auto">A long enough post but with no link anywhere in it</div></div></div>
    <div role="article"><a href="/groups/111/posts/1000001/">1h</a><div data-ad-rendering-role="story_message"><div dir="auto">Hi</div></div></div>
    ${post({ id: "2000002", text: "Need a taxi from Pattaya to Don Mueang tomorrow morning" })}
    ${post({ id: "2000002", text: "Need a taxi from Pattaya to Don Mueang tomorrow morning" })}`);
  expect(posts.map((p) => p.url.split("?")[0])).toEqual(["https://www.facebook.com/groups/111/posts/2000002/"]);
});

test("keeps line breaks, and a page still titled just Facebook has no group name", async ({ page }) => {
  const posts = await read(page, post({ id: "3000003", text: "Hello everyone,<br><br><br><br>Need a tour guide for two days in Chiang Mai?" }), "Facebook");
  expect(posts[0].text).toBe("Hello everyone,\n\nNeed a tour guide for two days in Chiang Mai?");
  expect(posts[0].groupName).toBe("");
});

// Newer Facebook: a post is a numbered feed item (aria-posinset), not role="article"; comments are role="article".
const modern = (opts: { id: string; text: string; ownLink?: boolean }) => `
  <div><div aria-posinset="1" aria-describedby="x">
    <h3><a href="/groups/111/user/999/">Someone Else</a></h3>
    ${opts.ownLink === false ? `<a href="#">3h</a>` : `<a href="https://www.facebook.com/groups/111/posts/${opts.id}/?__cft__[0]=AZ">3h</a>`}
    <div><div dir="auto"><span>${opts.text}</span></div></div>
    <div role="button">Comment</div>
    <div role="article" aria-label="Comment by Another Person">
      <a href="/groups/111/posts/${opts.id}/?comment_id=555&__cft__[0]=AZ">1h</a>
      <div dir="auto">I used Grab last month, it was fine and cheap enough.</div>
    </div>
  </div></div>`;

test("newer layout: numbered feed items are posts, role=article inside them are comments", async ({ page }) => {
  const posts = await read(page, `<div role="feed">${modern({ id: "4000004", text: "Looking for a private driver from Krabi airport to Ao Nang for 5 people" })}</div>`);
  expect(posts).toHaveLength(1);
  expect(posts[0].url).toContain("/groups/111/posts/4000004/");
  expect(posts[0].text).toBe("Looking for a private driver from Krabi airport to Ao Nang for 5 people");
  expect(JSON.stringify(posts)).not.toContain("Grab");
  expect(JSON.stringify(posts)).not.toContain("Someone Else");
});

test("newer layout: when the post's own link is hidden, the link of one of its comments gives the post", async ({ page }) => {
  const posts = await read(page, `<div role="feed">${modern({ id: "5000005", ownLink: false, text: "Which ferry to Koh Lanta is best with a lot of luggage?" })}</div>`);
  expect(posts.map((p) => p.url)).toEqual(["https://www.facebook.com/groups/111/posts/5000005/"]);
});

test("the page sample for the developer has the structure but no words, names or ids", async ({ page }) => {
  await read(page, `<div role="feed">${modern({ id: "6000006", text: "Secret words about my trip to Phang Nga with Somchai" })}</div>`);
  const sample = await page.evaluate(() => (window as unknown as { WaydidiLeads: { sample: (d: Document) => string } }).WaydidiLeads.sample(document));
  expect(sample).toContain("aria-posinset");
  expect(sample).toContain("href=/groups/N/posts/N/?__cft__[N]");
  expect(sample).toMatch(/\(text \d+\)/);
  for (const secret of ["Secret", "Somchai", "Someone", "Grab", "6000006", "999", "Another Person"]) expect(sample).not.toContain(secret);
});

test("older layout with wrappers: the post is the outermost article inside a feed item; nested articles are comments", async ({ page }) => {
  const posts = await read(page, `<div role="feed"><div><div>${post({ id: "7000007", text: "Need a minivan from Hua Hin to Bangkok airport next Friday, any tips?" })}</div></div></div>`);
  expect(posts).toHaveLength(1);
  expect(posts[0].text).toBe("Need a minivan from Hua Hin to Bangkok airport next Friday, any tips?");
  expect(posts[0].url).toContain("/groups/111/posts/7000007/");
});

// A copy of the real group layout sent by the owner's "Copy page sample" (November 2026): a numbered post, the author's
// name in profile_name, the time as a link with no address ("?__cft__…") until a mouse moves over it, the message in
// story_message ending with a "See more" button, and photo links carrying set=gm.<post>. Made-up content.
const GROUP_PAGE = "https://www.facebook.com/groups/kohchangcommunity/";
const real = (o: { id: string; text?: string; fills?: boolean; photo?: boolean }) => `
  <div><div aria-posinset="1"><div>
    <div><blockquote><span dir="auto"><span>reacted</span></span></blockquote><div role="button"></div></div>
    <div>
      <span><span><span><a role="link" href="/groups/111/user/999/?__cft__[0]=AZ&__tn__=R">avatar</a></span></span></span>
      <div>
        <span dir="ltr"><div data-ad-rendering-role="profile_name"><h2><span><a role="link" href="/groups/111/user/999/?__cft__[0]=AZ&__tn__=R"><b><span>Someone Else</span></b></a></span></h2></div></span>
        <span dir="ltr"><div><span><span><span><a class="ts" ${o.fills === false ? "" : `data-post="${o.id}"`} role="link" href="?__cft__[0]=AZ&__tn__=%2CO%2CP-R"><span><span>2</span><span>h</span></span></a></span></span></span></div></span>
      </div>
    </div>
    <div>${o.text === undefined ? "" : `<div dir="auto"><div data-ad-rendering-role="story_message"><span dir="auto"><span>${o.text}</span> <div role="button">See more</div></span></div></div>`}
      ${o.photo ? `<div><a role="link" href="/photo/?fbid=888&set=gm.${o.id}&idorvanity=111&__cft__[0]=AZ"><img alt=""></a></div>` : ""}
    </div>
  </div></div></div>`;
// route.fulfill's contentType sends no charset, so without this the browser can guess the wrong one for non-Latin
// text (found via a real failure testing Thai/Chinese admin badges: they rendered garbled and so never matched).
const realPage = (posts: string) => `<!doctype html><meta charset="utf-8"><title>Koh Chang Community | Facebook</title><div role="feed">
  <div><div role="button"><div>Sort group feed by</div><h2 dir="auto"><span dir="auto">New posts</span></h2></div></div>${posts}</div>
  <script>document.addEventListener("mouseover", (e) => { const a = e.target.closest && e.target.closest("a.ts"); if (a && a.dataset.post) a.setAttribute("href", "https://www.facebook.com/groups/111/posts/" + a.dataset.post + "/?__cft__[0]=AZ"); }, true);
  window.__clicks = 0; document.addEventListener("click", () => window.__clicks++, true);</script>`;
type Leads = { findPosts: (d: Document) => Post[]; revealLinks: (d: Document) => number; diagnose: (d: Document) => Record<string, number> };
async function openReal(page: import("@playwright/test").Page, posts: string) {
  await page.unroute(GROUP_PAGE).catch(() => undefined);
  await page.route(GROUP_PAGE, (route) => route.fulfill({ contentType: "text/html", body: realPage(posts) }));
  await page.goto(GROUP_PAGE);
  await page.addScriptTag({ path: EXTRACTOR });
}

test("real layout: a hidden time link is revealed by a hover, then the post is read without the See more label", async ({ page }) => {
  await openReal(page, real({ id: "8000008", text: "Looking for a taxi from Trat airport to the Koh Chang ferry for 3 people on Monday" }));
  const before = await page.evaluate(() => { const w = (window as unknown as { WaydidiLeads: Leads }).WaydidiLeads; return { posts: w.findPosts(document), d: w.diagnose(document) }; });
  expect(before.posts).toEqual([]);
  expect(before.d).toMatchObject({ withLink: 0, withText: 1 });
  const after = await page.evaluate(() => { const w = (window as unknown as { WaydidiLeads: Leads }).WaydidiLeads; const n = w.revealLinks(document); return { n, posts: w.findPosts(document) }; });
  expect(after.n).toBe(1);
  expect(after.posts).toHaveLength(1);
  expect(after.posts[0].url).toContain("/groups/111/posts/8000008/");
  expect(after.posts[0].text).toBe("Looking for a taxi from Trat airport to the Koh Chang ferry for 3 people on Monday");
  expect(after.posts[0].groupName).toBe("Koh Chang Community");
  expect(JSON.stringify(after.posts)).not.toContain("Someone Else");
});

test("real layout: revealing never clicks or scrolls, gives focus back, and stops once the link is found", async ({ page }) => {
  await openReal(page, real({ id: "8100008", text: "Which pier is best for the ferry to Koh Chang with a car?" }) + real({ id: "8200008" }));
  const out = await page.evaluate(() => {
    const w = (window as unknown as { WaydidiLeads: Leads; __clicks: number }); const y = scrollY;
    const first = w.WaydidiLeads.revealLinks(document), second = w.WaydidiLeads.revealLinks(document);
    return { first, second, clicks: w.__clicks, focus: document.activeElement === document.body, moved: scrollY !== y };
  });
  expect(out).toEqual({ first: 1, second: 0, clicks: 0, focus: true, moved: false }); // the post with no text is not hovered
});

test("real layout: when hovering does not fill the link, a photo's set=gm.<post> gives the post link", async ({ page }) => {
  await openReal(page, real({ id: "8300008", fills: false, photo: true, text: "Anyone know a good songthaew driver on Koh Chang? Photos of the area" }));
  const posts = await page.evaluate(() => { const w = (window as unknown as { WaydidiLeads: Leads }).WaydidiLeads; w.revealLinks(document); return w.findPosts(document); });
  expect(posts.map((p) => p.url)).toEqual(["https://www.facebook.com/groups/kohchangcommunity/posts/8300008/"]);
});

// Page checks on the copy of the real layout: comments turned off, Waydidi already commented or reacted, "See more".
const unitWith = (id: string, inner: string) => `<div><div aria-posinset="1"><div>
  <span dir="ltr"><div data-ad-rendering-role="profile_name"><h2><a href="/groups/111/user/999/"><span>Someone Else</span></a></h2></div></span>
  <span dir="ltr"><div><a class="ts" href="https://www.facebook.com/groups/111/posts/${id}/">2h</a></div></span>
  ${inner}</div></div></div>`;
const msg = (text: string, seeMore = "") => `<div dir="auto"><div data-ad-rendering-role="story_message"><span dir="auto"><span class="t">${text}</span>${seeMore}</span></div></div>`;
type PageLeads = { findPosts: (d: Document, o?: { names: string[] }) => (Post & { skip?: string })[]; expandPosts: (d: Document) => number };
const leadsOn = (page: import("@playwright/test").Page, names: string[]) =>
  page.evaluate((n) => (window as unknown as { WaydidiLeads: PageLeads }).WaydidiLeads.findPosts(document, { names: n }), names);

test("page checks: comments turned off, a comment by one of our names, or our reaction already pressed", async ({ page }) => {
  await openReal(page, [
    unitWith("9000001", msg("Need a driver from Trat airport tomorrow for 3 people") + `<div><span>The author turned off commenting for this post.</span></div>`),
    unitWith("9000002", msg("Which ferry pier is best for Koh Chang with a car?") + `<div><span>2 comments</span></div><div role="article" aria-label="Comment by Waydidi Travel 1 hour ago"><a href="/groups/111/user/1/">Waydidi Travel</a><div dir="auto">The Centrepoint pier is easiest.</div></div>`),
    unitWith("9000003", msg("Any tips for a family day trip to Koh Wai please?") + `<div><span>2 comments</span></div><div role="article"><a href="/groups/111/user/2/">Narubordee Naowarat</a><div dir="auto">Go early, the sea is calmer in the morning.</div></div>`),
    unitWith("9000004", msg("Best seafood restaurant near Lonely Beach anyone?") + `<div><span>2 comments</span></div><div><div role="button" aria-label="Remove Like"><div data-ad-rendering-role="like_button"></div></div></div>`),
    unitWith("9000005", msg("Looking for a taxi from Koh Chang ferry to Bangkok on Friday") + `<div><span>2 comments</span></div><div role="article" aria-label="Comment by Somebody"><a href="/groups/111/user/3/">Somebody</a><div dir="auto">Try the minibus at the pier.</div></div><div><div role="button" aria-label="Like"><div data-ad-rendering-role="like_button"></div></div></div>`),
  ].join(""));
  const posts = await leadsOn(page, ["Waydidi Travel", "Narubordee Naowarat"]);
  expect(posts.map((p) => [p.url.split("/posts/")[1], p.skip ?? ""])).toEqual([
    ["9000001/", "commenting_disabled"], ["9000002/", "already_engaged"], ["9000003/", "already_engaged"], ["9000004/", "already_engaged"], ["9000005/", ""],
  ]);
  expect(JSON.stringify(posts)).not.toMatch(/Waydidi Travel|Narubordee|Somebody|Someone Else/); // names are compared, never sent
  // Without our names, only the page facts count (comments off, reaction pressed).
  expect((await leadsOn(page, [])).map((p) => p.skip ?? "")).toEqual(["commenting_disabled", "", "", "already_engaged", ""]);
});

test("page checks: a post by the group's own Admin or Moderator is skipped across languages (even with 10+ comments); mentioning \"admin\" in the text is not", async ({ page }) => {
  const adminUnit = (id: string, badgeHtml: string) => `<div><div aria-posinset="1"><div>
    <span dir="ltr"><div data-ad-rendering-role="profile_name"><h2><a href="/groups/111/user/5/"><span>Group Owner</span></a></h2></div>${badgeHtml}</span>
    <span dir="ltr"><div><a class="ts" href="https://www.facebook.com/groups/111/posts/${id}/">1h</a></div></span>
    ${msg("Reminder: the monthly meetup is this Saturday at the pier")}
    <div><span>10 comments</span></div></div></div></div>`;
  await openReal(page, [
    adminUnit("9500001", "<span>Admin</span>"),
    adminUnit("9500002", "<span>แอดมิน</span>"),
    adminUnit("9500003", "<span>管理员</span>"),
    adminUnit("9500005", `<span><svg aria-hidden="true" width="12" height="12"><path d="M0 0"></path></svg>Group moderator</span>`),
    adminUnit("9500006", "<span>ผู้ช่วยผู้ดูแล</span>"),
    adminUnit("9500007", "<span>модератор</span>"),
    adminUnit("9500008", "<span>관리자</span>"),
    unitWith("9500004", msg("Please contact the admin or moderator team if your post was removed, otherwise any tips for Bang Bao?") + `<div><span>5 comments</span></div>`),
  ].join(""));
  const posts = await leadsOn(page, []);
  expect(posts.map((p) => [p.url.split("/posts/")[1], p.skip ?? ""])).toEqual([
    ["9500001/", "group_admin"],
    ["9500002/", "group_admin"],
    ["9500003/", "group_admin"],
    ["9500005/", "group_admin"],
    ["9500006/", "group_admin"],
    ["9500007/", "group_admin"],
    ["9500008/", "group_admin"],
    ["9500004/", ""],
  ]);
});

test("page checks: posts with fewer than 2 comments skip as few_comments; 2+ comments or 2+ visible comment articles pass", async ({ page }) => {
  await openReal(page, [
    unitWith("9510001", msg("Looking for a private driver from Phuket airport to Kata tomorrow") + `<div><div role="button">Comment</div></div>`),
    unitWith("9510002", msg("Looking for a private driver from Phuket airport to Karon tomorrow") + `<div><span>1 comment</span></div>`),
    unitWith("9510003", msg("แนะนำคนขับรถจากสนามบินภูเก็ตไปป่าตองหน่อยค่ะ") + `<div><span>1 ความคิดเห็น</span></div>`),
    unitWith("9510004", msg("Need a minivan from BKK airport to Pattaya on Friday") + `<div><span>2 comments</span></div>`),
    unitWith("9510005", msg("แนะนำรถตู้จากสนามบินไปพัทยาหน่อยครับ") + `<div><span>2 ความคิดเห็น</span></div>`),
    unitWith("9510006", msg("Best ferry from Krabi to Koh Lanta with kids?") + `<div><span>1.2K comments</span></div>`),
    unitWith("9510007", msg("Any good seafood spots near White Sand Beach?") +
      `<div role="article" aria-label="Comment by A"><div dir="auto">Try Nong Bua!</div></div>` +
      `<div role="article" aria-label="Comment by B"><div dir="auto">Yes, Nong Bua is great.</div></div>`),
  ].join(""));
  const posts = await leadsOn(page, []);
  expect(posts.map((p) => [p.url.split("/posts/")[1], p.skip ?? ""])).toEqual([
    ["9510001/", "few_comments"],
    ["9510002/", "few_comments"],
    ["9510003/", "few_comments"],
    ["9510004/", ""],
    ["9510005/", ""],
    ["9510006/", ""],
    ["9510007/", ""],
  ]);
});

test('"See more" is tapped once per post (a button in the message, never a link), then the whole post is read', async ({ page }) => {
  await openReal(page, [
    unitWith("9100001", msg("Luxury Private Pool Villas for Yearly Rental", `… <div role="button" class="more">See more</div>`)),
    unitWith("9100002", msg("Need a van from Pattaya to Koh Chang", `… <a href="/groups/111/posts/9100002/" role="button">See more</a>`)),
  ].join("") + `<script>document.addEventListener("click", (e) => { const b = e.target.closest && e.target.closest(".more"); if (b) { b.closest("span[dir]").querySelector(".t").textContent += " 📞 Tel +66 64 456 0999 LINE ID: @villas"; b.remove(); } });</script>`);
  const out = await page.evaluate(() => {
    const w = (window as unknown as { WaydidiLeads: PageLeads; __clicks: number });
    const first = w.WaydidiLeads.expandPosts(document), second = w.WaydidiLeads.expandPosts(document);
    return { first, second, url: location.href, posts: w.WaydidiLeads.findPosts(document, { names: [] }) };
  });
  expect([out.first, out.second]).toEqual([1, 0]); // the link-styled "See more" is not tapped; nothing twice
  expect(out.url).toBe(GROUP_PAGE); // nothing opened
  expect(out.posts[0].text).toContain("LINE ID: @villas");
  expect(out.posts[0].text).not.toMatch(/See more\s*$/);
});

// Hidden links on real Facebook did not fill on a simulated hover (owner's run, 7 Nov 2026: 9 posts, 0 with a link).
// The reader now also retries, focuses the time link, and reads the address from the page's own data (page-world.js).
const PAGE_WORLD = path.join(process.cwd(), "extensions", "fb-leads", "page-world.js");
const hiddenUnit = (id: string, text: string) => `<div><div aria-posinset="1" data-id="${id}"><div>
  <span dir="ltr"><div data-ad-rendering-role="profile_name"><h2><a href="/groups/111/user/999/"><span>Someone</span></a></h2></div></span>
  <span dir="ltr"><div><a class="hid" role="link" tabindex="0" href="?__cft__[0]=AZ&__tn__=R"><span>2</span><span>h</span></a></div></span>
  <div dir="auto"><div data-ad-rendering-role="story_message"><span dir="auto"><span>${text}</span></span></div></div></div></div></div>`;
type Reveal = { revealLinks: (d: Document) => number; findPosts: (d: Document) => Post[]; diagnose: (d: Document) => Record<string, number> };
const run2 = (page: import("@playwright/test").Page) => page.evaluate(async () => {
  const w = (window as unknown as { WaydidiLeads: Reveal }).WaydidiLeads;
  const tried = [w.revealLinks(document)];
  await new Promise((r) => setTimeout(r, 50));
  let posts = w.findPosts(document);
  if (!posts.length) { tried.push(w.revealLinks(document)); await new Promise((r) => setTimeout(r, 50)); posts = w.findPosts(document); }
  return { tried, posts, focus: document.activeElement === document.body, d: w.diagnose(document) };
});

test("hidden link: filled when the time link gets keyboard focus; focus is given back", async ({ page }) => {
  await openReal(page, hiddenUnit("7100001", "Need a minivan from Trat airport to the ferry on Monday") +
    `<script>document.addEventListener("focusin", (e) => { const a = e.target.closest && e.target.closest("a.hid"); if (a) a.setAttribute("href", "https://www.facebook.com/groups/111/posts/7100001/"); });</script>`);
  const out = await run2(page);
  expect(out.posts.map((p) => p.url)).toEqual(["https://www.facebook.com/groups/111/posts/7100001/"]);
  expect(out.focus).toBe(true);
});

test("hidden link: Facebook not ready on the first hover, filled on a later try (at most 3 tries per link)", async ({ page }) => {
  await openReal(page, hiddenUnit("7200001", "Which ferry to Koh Kood is best with luggage?") +
    `<script>let n = 0; document.addEventListener("mouseover", (e) => { const a = e.target.closest && e.target.closest("a.hid"); if (a && ++n === 2) a.setAttribute("href", "/groups/111/posts/7200001/"); }, true);</script>`);
  const out = await run2(page);
  expect(out.tried).toEqual([1, 1]);
  expect(out.posts.map((p) => p.url)).toEqual(["https://www.facebook.com/groups/111/posts/7200001/"]);
  const more = await page.evaluate(() => { const w = (window as unknown as { WaydidiLeads: Reveal }).WaydidiLeads; return [w.revealLinks(document), w.revealLinks(document)]; });
  expect(more).toEqual([0, 0]); // found: no more tries
});

test("hidden link: read from the page's own data, never from another post higher up", async ({ page }) => {
  await openReal(page, hiddenUnit("7300001", "Looking for a driver from Pattaya to Bangkok airport tomorrow") + hiddenUnit("7300002", "Best seafood restaurant on Koh Samet anyone?") +
    `<script>
      // Like React: each link's internal data leads up through the post to the feed (which lists other posts).
      const feed = { memoizedProps: { edges: [{ url: "https://www.facebook.com/groups/111/posts/9999999/" }] }, return: null };
      document.querySelectorAll("[aria-posinset]").forEach((unit) => {
        const id = unit.dataset.id, a = unit.querySelector("a.hid");
        const postFiber = { memoizedProps: id === "7300001" ? { story: { url: "https://www.facebook.com/groups/111/posts/" + id + "/" } } : { feedback: { post_id: id } }, stateNode: unit, return: feed };
        a.__reactFiber$test = { memoizedProps: { className: "x" }, stateNode: a, return: { memoizedProps: { tracking: "abc" }, return: postFiber } };
      });
      // A post with no address of its own must not get the feed's.
      document.querySelector("[role=feed]").insertAdjacentHTML("beforeend", ${JSON.stringify("<div><div aria-posinset='3' data-id='x'><span dir='ltr'><div data-ad-rendering-role='profile_name'><h2><a href='/u'>P</a></h2></div></span><span dir='ltr'><a class='hid3' href='?__cft__[0]=AZ'>1h</a></span><div dir='auto'><div data-ad-rendering-role='story_message'><span>Any tips for a day on Koh Larn please?</span></div></div></div></div>")});
      const u3 = document.querySelector("[data-id=x]"); document.querySelector("a.hid3").__reactFiber$test = { memoizedProps: {}, return: { memoizedProps: {}, stateNode: u3, return: feed } };
    </script>`);
  await page.addScriptTag({ path: PAGE_WORLD });
  const out = await run2(page);
  expect(out.posts.map((p) => p.url).sort()).toEqual(["https://www.facebook.com/groups/111/posts/7300001/", "https://www.facebook.com/groups/kohchangcommunity/posts/7300002/"]);
  expect(JSON.stringify(out.posts)).not.toContain("9999999");
  expect(out.d).toMatchObject({ withText: 3, withLink: 2, pageData: 2, hidden: 3 }); // all 3 time links stay hidden; 2 recovered from page data
});

// content.js (the collector) in a tab the reply queue opened: the posts Facebook shows around the post being answered
// must not be sent to Waydidi, or they come back to Telegram as new leads. Other group tabs are collected as before.
async function runCollector(page: import("@playwright/test").Page, opts: { replyTab: boolean; hash?: boolean }) {
  await page.addInitScript((replyTab) => {
    const w = window as unknown as { __msgs: { type: string }[]; chrome: unknown };
    w.__msgs = [];
    const store = { sent: [], names: ["Waydidi Travel"] };
    w.chrome = {
      runtime: { id: "x", onMessage: { addListener() {} }, sendMessage: (m: { type: string }) => { w.__msgs.push(m); return Promise.resolve(m.type === "is-reply-tab" ? { reply: replyTab } : { ok: true, accepted: 1, skipped: 0 }); } },
      storage: { local: { get: (d: object, cb?: (r: object) => void) => { const r = Object.assign({}, d, store); if (cb) cb(r); return Promise.resolve(r); }, set: () => Promise.resolve() }, onChanged: { addListener() {} } },
    };
  }, opts.replyTab);
  await openReal(page, real({ id: "8400008", text: "Looking for a taxi from Trat airport to the Koh Chang ferry for 3 people on Monday" }));
  if (opts.hash) await page.evaluate(() => { location.hash = "waydidi-reply=0123456789abcdef"; });
  for (const f of ["runner.js", "content.js"]) await page.addScriptTag({ path: path.join(process.cwd(), "extensions", "fb-leads", f) });
  await page.waitForTimeout(3500); // content.js scans 1.5 s after the page settles
  return page.evaluate(() => (window as unknown as { __msgs: { type: string }[] }).__msgs.map((m) => m.type));
}

test("collector: a normal group tab sends the posts on screen", async ({ page }) => {
  expect(await runCollector(page, { replyTab: false })).toContain("posts");
});
test("collector: a reply-queue tab sends nothing (no new leads from the posts around the one being answered)", async ({ page }) => {
  expect(await runCollector(page, { replyTab: true })).not.toContain("posts");
});
test("collector: a tab opened from Telegram's Open in Chrome (#waydidi-reply) sends nothing", async ({ page }) => {
  expect(await runCollector(page, { replyTab: false, hash: true })).not.toContain("posts");
});

test("pageSkip: unliked button with 'change reaction' / Thai label is NOT marked already_engaged; aria-pressed decides when present", async ({ page }) => {
  await openReal(page, [
    unitWith("9600001", msg("Need a private taxi from Phuket airport to Kata Beach for 2 people") + `<div><span>3 comments</span></div><div><div role="button" aria-label="Like, press and hold to change reaction"><div data-ad-rendering-role="like_button"></div></div></div>`),
    unitWith("9600002", msg("Looking for a van from Bangkok to Pattaya this weekend") + `<div><span>3 comments</span></div><div><div role="button" aria-label="ถูกใจ กดค้างไว้เพื่อเปลี่ยนความรู้สึก"><div data-ad-rendering-role="like_button"></div></div></div>`),
    unitWith("9600003", msg("Any driver recommendations from Krabi airport to Ao Nang?") + `<div><span>3 comments</span></div><div><div role="button" aria-pressed="false" aria-label="Remove Like"><div data-ad-rendering-role="like_button"></div></div></div>`),
    unitWith("9600004", msg("Private car from Suvarnabhumi to Hua Hin next Tuesday") + `<div><span>3 comments</span></div><div><div role="button" aria-pressed="true" aria-label="Like"><div data-ad-rendering-role="like_button"></div></div></div>`),
    unitWith("9600005", msg("Transfer from Don Mueang to Koh Chang pier please") + `<div><span>3 comments</span></div><div><div role="button" aria-label="เลิกถูกใจ"><div data-ad-rendering-role="like_button"></div></div></div>`),
  ].join(""));
  const posts = await leadsOn(page, ["Waydidi Travel"]);
  expect(posts.map((p) => [p.url.split("/posts/")[1], p.skip ?? ""])).toEqual([
    ["9600001/", ""],
    ["9600002/", ""],
    ["9600003/", ""],
    ["9600004/", "already_engaged"],
    ["9600005/", "already_engaged"],
  ]);
});

test("page-world reveal: WeakSet skips already-checked placeholder links so posts past the first 60 links still get revealed", async ({ page }) => {
  const dummyLinks = Array.from({ length: 65 }, (_, i) => `<a class="noise" href="#noise-${i}">x</a>`).join("");
  await openReal(page, `<div><div aria-posinset="1">${dummyLinks}</div></div>` + hiddenUnit("7400001", "Looking for a driver from Phuket airport to Khao Lak tomorrow") +
    `<script>
      const unit = document.querySelector('[data-id="7400001"]');
      const a = unit.querySelector('a.hid');
      a.__reactFiber$test = { memoizedProps: {}, stateNode: a, return: { memoizedProps: { story: { url: "https://www.facebook.com/groups/111/posts/7400001/" } }, stateNode: unit, return: null } };
    </script>`);
  await page.addScriptTag({ path: PAGE_WORLD });
  // First pass consumes the first 60 noise links; second pass skips them via WeakSet and reveals post 7400001.
  const firstHref = await page.evaluate(() => {
    document.dispatchEvent(new CustomEvent("waydidi:reveal"));
    return document.querySelector('[data-id="7400001"] a.hid')!.getAttribute("data-waydidi-href");
  });
  expect(firstHref).toBeNull();
  const secondHref = await page.evaluate(() => {
    document.dispatchEvent(new CustomEvent("waydidi:reveal"));
    return document.querySelector('[data-id="7400001"] a.hid')!.getAttribute("data-waydidi-href");
  });
  expect(secondHref).toBe("https://www.facebook.com/groups/111/posts/7400001/");
});

const BODELLS_STORY = [
  "🌍❤️ THE ROUND THE WORLD ADVENTURE CONTINUES! 🇹🇭",
  "Tomorrow we're off to our next destination... KOH LANTA! 🏝️",
  "After exploring the beautiful island of Koh Lipe, it's time to pack up and head to our next stop as our family adventure around the world continues.",
  "New places, new experiences, beautiful beaches and memories we'll never forget. 😍",
  "We're loving exploring Thailand and can't wait to see what Koh Lanta has in store for us!",
  "Koh Lanta, we're on our way! 🌴🇹🇭",
  "Who's been? What should we add to our bucket list?",
  "#RoundTheWorld #KohLanta #FamilyAdventure #TheBodells #TravellingTheWorld",
].join("\n");

test("isLifestyleStoryPost: catches travel-diary/vlog/life-update posts and protects real transport/trip leads", async ({ page }) => {
  await page.setContent("<!doctype html><html><head><meta charset='utf-8'></head><body></body></html>");
  await page.addScriptTag({ path: EXTRACTOR });

  const results = await page.evaluate((bodells) => {
    const fn = (window as unknown as { WaydidiLeads: { isLifestyleStoryPost: (t: string) => boolean } }).WaydidiLeads.isLifestyleStoryPost;
    const stories = [
      bodells,
      "Quick photo dump from our week in Chiang Mai! Loving life in northern Thailand. Who's been? #Thailand #ChiangMai #Sunset",
      "บันทึกการเดินทางวันที่ 4 ที่เกาะลันตา น้ำใสมาก บรรยากาศดีสุดๆ ใครเคยมาแล้วบ้างครับ #เกาะลันตา #เที่ยวไทย #ทะเลใต้",
      "旅行日记第5天！今天离开丽贝岛前往兰塔岛，全家环游世界的旅程还在继续，有人去过兰塔岛吗？",
      "Дневник путешествия: наше путешествие продолжается! Кто был на Ко Ланте?",
      "태국 여행 일기 6일차! 잊지 못할 추억을 만들고 있어요! 다들 가보셨나요?",
    ];
    const realLeads = [
      "Family of 4 heading from Koh Lipe to Koh Lanta tomorrow — how do we get from the pier to our hotel or recommend a reliable private driver?",
      "Arriving in Krabi tomorrow with kids, need a private van to Ao Nang, how much?",
      "Planning 5 days in Koh Lanta next week, where is the best family area to stay and how do we get from Krabi Airport?",
      "Our family adventure in Thailand starts tomorrow! Looking for a reliable private driver from Phuket airport to Khao Lak.",
      "Visiting Phuket for the first time in January for 7 days, what should we add to our bucket list?",
    ];
    return {
      stories: stories.map((t) => fn(t)),
      realLeads: realLeads.map((t) => fn(t)),
    };
  }, BODELLS_STORY);

  expect(results.stories).toEqual([true, true, true, true, true, true]);
  expect(results.realLeads).toEqual([false, false, false, false, false]);
});

test("collector: lifestyle story posts are never sent to backend, are remembered locally, and keep visible count accurate for runner", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as {
      __msgs: { type: string; posts?: { url: string; text: string }[] }[];
      __store: { sent: string[]; names: string[]; run?: { state?: string; reason?: string; free?: boolean; posts?: number; leads?: number }; runs?: { day: string; count: number } };
      chrome: unknown;
    };
    w.__msgs = [];
    w.__store = { sent: [], names: ["Waydidi Travel"] };
    w.chrome = {
      runtime: {
        id: "x",
        onMessage: { addListener() {} },
        sendMessage: (m: { type: string; posts?: { url: string; text: string }[] }) => {
          w.__msgs.push(JSON.parse(JSON.stringify(m)));
          if (m.type === "is-reply-tab") return Promise.resolve({ reply: false });
          if (m.type === "is-followup-tab") return Promise.resolve({ followup: false });
          if (m.type === "is-collect-tab") return Promise.resolve({ collect: false });
          if (m.type === "posts") return Promise.resolve({ ok: true, accepted: (m.posts || []).length, skipped: 0 });
          return Promise.resolve({ ok: true });
        },
      },
      storage: {
        local: {
          get: (d: object, cb?: (r: object) => void) => {
            const r = Object.assign({}, d, JSON.parse(JSON.stringify(w.__store)));
            if (cb) cb(r);
            return Promise.resolve(r);
          },
          set: (patch: Record<string, unknown>) => {
            Object.assign(w.__store, JSON.parse(JSON.stringify(patch)));
            return Promise.resolve();
          },
        },
        onChanged: { addListener() {} },
      },
    };
  });

  const realLeadText = "Family of 4 heading from Koh Lipe to Koh Lanta tomorrow — how do we get from the pier to our hotel or recommend a reliable private driver?";
  await openReal(
    page,
    unitWith("9700001", msg(BODELLS_STORY.replace(/\n/g, "<br>")) + `<div><span>4 comments</span></div>`) +
      unitWith("9700002", msg(realLeadText) + `<div><span>4 comments</span></div>`),
  );
  for (const f of ["runner.js", "content.js"]) await page.addScriptTag({ path: path.join(process.cwd(), "extensions", "fb-leads", f) });
  await page.waitForTimeout(2500);

  const out = await page.evaluate(() => {
    const w = window as unknown as {
      __msgs: { type: string; posts?: { url: string; text: string }[] }[];
      __store: { sent: string[] };
    };
    const postMsgs = w.__msgs.filter((m) => m.type === "posts");
    return {
      postBatchCount: postMsgs.length,
      sentUrls: postMsgs.flatMap((m) => (m.posts || []).map((p) => p.url)),
      remembered: w.__store.sent,
    };
  });

  expect(out.postBatchCount).toBe(1);
  expect(out.sentUrls).toEqual(["https://www.facebook.com/groups/111/posts/9700002/"]);
  expect(out.remembered).toContain("https://www.facebook.com/groups/111/posts/9700001/");
  expect(out.remembered).toContain("https://www.facebook.com/groups/111/posts/9700002/");
});

test("collector + runner: screen with only lifestyle stories sends 0 backend posts yet preserves visible > 0 so runner stays readable", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as {
      __msgs: { type: string }[];
      __store: { sent: string[]; names: string[] };
      __listener?: (msg: unknown, sender: { id: string }, sendResponse: (r: unknown) => void) => void;
      __scanResults: Array<{ posts: number; leads: number; visible: number } | null>;
      chrome: unknown;
    };
    w.__msgs = [];
    w.__store = { sent: [], names: ["Waydidi Travel"] };
    w.__scanResults = [];
    w.chrome = {
      runtime: {
        id: "x",
        onMessage: { addListener(fn: (msg: unknown, sender: { id: string }, sendResponse: (r: unknown) => void) => void) { w.__listener = fn; } },
        sendMessage: (m: { type: string }) => {
          w.__msgs.push(JSON.parse(JSON.stringify(m)));
          if (m.type === "is-reply-tab") return Promise.resolve({ reply: false });
          if (m.type === "is-followup-tab") return Promise.resolve({ followup: false });
          if (m.type === "is-collect-tab") return Promise.resolve({ collect: false });
          return Promise.resolve({ ok: true, accepted: 0, skipped: 0 });
        },
      },
      storage: {
        local: {
          get: (d: object, cb?: (r: object) => void) => {
            const r = Object.assign({}, d, JSON.parse(JSON.stringify(w.__store)));
            if (cb) cb(r);
            return Promise.resolve(r);
          },
          set: (patch: Record<string, unknown>) => {
            Object.assign(w.__store, JSON.parse(JSON.stringify(patch)));
            return Promise.resolve();
          },
        },
        onChanged: { addListener() {} },
      },
    };
  });

  await openReal(page, unitWith("9800001", msg(BODELLS_STORY.replace(/\n/g, "<br>"))));
  await page.addScriptTag({ path: path.join(process.cwd(), "extensions", "fb-leads", "runner.js") });
  // Wrap collect() with fast sleeps & low stuckSteps so the real runner executes end-to-end quickly.
  await page.evaluate(() => {
    const wl = (window as unknown as { WaydidiLeads: { collect: (o: Record<string, unknown>) => Promise<unknown> } }).WaydidiLeads;
    const origCollect = wl.collect;
    wl.collect = (opts: Record<string, unknown>) => {
      const origScan = opts.scan as () => Promise<{ posts: number; leads: number; visible: number } | null>;
      return origCollect({
        ...opts,
        stuckSteps: 2,
        blankSteps: 2,
        readMs: [1, 1],
        longReadMs: [1, 1],
        catchUpMs: [1, 1],
        sleep: () => Promise.resolve(),
        scan: async () => {
          const r = await origScan();
          (window as unknown as { __scanResults: Array<{ posts: number; leads: number; visible: number } | null> }).__scanResults.push(r);
          return r;
        },
      });
    };
  });
  await page.addScriptTag({ path: path.join(process.cwd(), "extensions", "fb-leads", "content.js") });
  await page.waitForTimeout(100);

  const runRes = await page.evaluate(async () => {
    const w = window as unknown as {
      __listener: (msg: unknown, sender: { id: string }, sendResponse: (r: unknown) => void) => void;
      __msgs: { type: string }[];
      __store: { sent: string[]; run?: { state?: string; reason?: string; free?: boolean } };
      __scanResults: Array<{ posts: number; leads: number; visible: number } | null>;
    };
    w.__listener({ type: "collect", target: 5 }, { id: "x" }, () => {});
    for (let i = 0; i < 40; i++) {
      if (w.__store.run && w.__store.run.state === "done") break;
      await new Promise((r) => setTimeout(r, 25));
    }
    return {
      postMsgs: w.__msgs.filter((m) => m.type === "posts").length,
      remembered: w.__store.sent,
      run: w.__store.run,
      scanResults: w.__scanResults,
    };
  });

  expect(runRes.postMsgs).toBe(0);
  expect(runRes.remembered).toContain("https://www.facebook.com/groups/111/posts/9800001/");
  expect(runRes.scanResults.length).toBeGreaterThanOrEqual(1);
  expect(runRes.scanResults[0]).toEqual({ posts: 0, leads: 0, visible: 1 });
  expect(runRes.run?.reason).toBe("end");
  expect(runRes.run?.free).toBe(false);
});

test("collector: few_comments posts are not persisted to chrome.storage.local.sent and are deduplicated within the same session", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as {
      __msgs: { type: string; posts?: { url: string; skip?: string }[] }[];
      __store: { sent: string[]; names: string[] };
      chrome: unknown;
    };
    w.__msgs = [];
    w.__store = { sent: [], names: ["Waydidi Travel"] };
    w.chrome = {
      runtime: {
        id: "x",
        onMessage: { addListener() {} },
        sendMessage: (m: { type: string; posts?: { url: string; skip?: string }[] }) => {
          w.__msgs.push(JSON.parse(JSON.stringify(m)));
          if (m.type === "is-reply-tab") return Promise.resolve({ reply: false });
          if (m.type === "is-followup-tab") return Promise.resolve({ followup: false });
          if (m.type === "is-collect-tab") return Promise.resolve({ collect: false });
          if (m.type === "posts") {
            const skipped = (m.posts || []).filter((p) => Boolean(p.skip)).length;
            return Promise.resolve({ ok: true, accepted: (m.posts || []).length, skipped });
          }
          return Promise.resolve({ ok: true });
        },
      },
      storage: {
        local: {
          get: (d: object, cb?: (r: object) => void) => {
            const r = Object.assign({}, d, JSON.parse(JSON.stringify(w.__store)));
            if (cb) cb(r);
            return Promise.resolve(r);
          },
          set: (patch: Record<string, unknown>) => {
            Object.assign(w.__store, JSON.parse(JSON.stringify(patch)));
            return Promise.resolve();
          },
        },
        onChanged: { addListener() {} },
      },
    };
  });

  await openReal(
    page,
    unitWith("9900001", msg("Looking for a private van from Krabi airport to Ao Nang tomorrow") + `<div><span>1 comment</span></div>`) +
      unitWith("9900002", msg("Need a driver from Phuket airport to Kata Beach on Friday") + `<div><span>3 comments</span></div>`),
  );
  for (const f of ["runner.js", "content.js"]) await page.addScriptTag({ path: path.join(process.cwd(), "extensions", "fb-leads", f) });
  await page.waitForTimeout(2200);
  // Trigger a DOM mutation to force a second scan within the same tab session.
  await page.evaluate(() => {
    const d = document.createElement("div");
    d.textContent = "ping";
    document.body.appendChild(d);
  });
  await page.waitForTimeout(2200);

  const out = await page.evaluate(() => {
    const w = window as unknown as {
      __msgs: { type: string; posts?: { url: string; skip?: string }[] }[];
      __store: { sent: string[] };
    };
    const sentPosts = w.__msgs.filter((m) => m.type === "posts").flatMap((m) => m.posts || []);
    return {
      sentPairs: sentPosts.map((p) => [p.url, p.skip ?? ""]),
      remembered: w.__store.sent,
    };
  });

  expect(out.sentPairs).toEqual([
    ["https://www.facebook.com/groups/111/posts/9900001/", "few_comments"],
    ["https://www.facebook.com/groups/111/posts/9900002/", ""],
  ]);
  expect(out.remembered).not.toContain("https://www.facebook.com/groups/111/posts/9900001/");
  expect(out.remembered).toContain("https://www.facebook.com/groups/111/posts/9900002/");
});
