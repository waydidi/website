import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";

// The extension popup's Collect rotation, reply queue, and follow-up monitor (extensions/fb-leads/popup.html +
// popup.js + queue-plan.js + collect-plan.js) with a stubbed `chrome`.
const DIR = path.join(process.cwd(), "extensions", "fb-leads");
const PAGE = "https://popup.test/popup.html";
const html = readFileSync(path.join(DIR, "popup.html"), "utf8").replace(/<script src="[^"]+"><\/script>/g, "");

type Store = Record<string, unknown>;
type CollectGroupRow = { key: string; name: string; lastCollectedAt: number | null; lastLeads: number; enabled: boolean };
type OpenExtra = {
  postedToday?: number;
  dailyCap?: number;
  activeTab?: { id?: number; url: string; title?: string } | null;
};

async function open(
  page: Page,
  store: Store,
  groups: { key: string; name: string; waiting: number; hot?: number }[],
  replyGroupsExtra: OpenExtra = {},
) {
  await page.route(PAGE, (route) => route.fulfill({ contentType: "text/html", body: html }));
  await page.addInitScript(({ store, groups, replyGroupsExtra }) => {
    const data: Record<string, unknown> = JSON.parse(JSON.stringify(store));
    const listeners: ((c: unknown) => void)[] = [];
    const w = window as unknown as { sent: unknown[]; data: typeof data; chrome: unknown };
    w.sent = []; w.data = data;

    const getCollect = (): CollectGroupRow[] => (Array.isArray(data.collectGroups) ? (data.collectGroups as CollectGroupRow[]) : []);
    const getOrderMode = (): string => (data.collectOrderMode === "stalest" ? "stalest" : "custom");
    const getPlan = () => (window as unknown as {
      WaydidiCollectPlan?: {
        orderedCollectGroups: (list: CollectGroupRow[], mode: string) => CollectGroupRow[];
        addCollectGroupsFromInput: (list: CollectGroupRow[], input: string) => {
          groups: CollectGroupRow[];
          addedCount: number;
          skippedDuplicates: number;
          invalidCount: number;
          truncatedCount: number;
          error: string | null;
        };
        moveCollectGroup: (list: CollectGroupRow[], key: string, delta: number) => { groups: CollectGroupRow[]; changed: boolean };
      };
    }).WaydidiCollectPlan;
    const orderedCollect = (list: CollectGroupRow[]): CollectGroupRow[] => {
      const p = getPlan();
      return p ? p.orderedCollectGroups(list, getOrderMode()) : list.slice();
    };
    const notify = (patch: Record<string, unknown>) => {
      Object.assign(data, JSON.parse(JSON.stringify(patch)));
      setTimeout(() => listeners.forEach((l) => l(patch)));
    };

    w.chrome = {
      runtime: {
        lastError: undefined,
        sendMessage: (
          m: { type: string; key?: string; name?: string; enabled?: boolean; input?: string; direction?: "up" | "down" },
          cb?: (r: unknown) => void,
        ) => {
          w.sent.push(m);
          let reply: unknown = { ok: true };
          if (m.type === "reply-groups") {
            const { activeTab: _unused, ...quotaExtra } = replyGroupsExtra;
            void _unused;
            reply = { ok: true, groups, ...quotaExtra };
          } else if (m.type === "collect-list") {
            reply = { ok: true, groups: JSON.parse(JSON.stringify(orderedCollect(getCollect()))), orderMode: getOrderMode() };
          } else if (m.type === "collect-add" && m.key) {
            const cur = getCollect().slice();
            const exists = cur.some((g) => g.key.toLowerCase() === m.key!.toLowerCase());
            if (!exists) cur.push({ key: m.key, name: m.name || m.key, lastCollectedAt: null, lastLeads: 0, enabled: true });
            notify({ collectGroups: cur });
            reply = { ok: true, added: !exists, groups: JSON.parse(JSON.stringify(orderedCollect(cur))) };
          } else if (m.type === "collect-add-bulk") {
            const p = getPlan();
            const res = p
              ? p.addCollectGroupsFromInput(getCollect(), String(m.input ?? ""))
              : { groups: getCollect(), addedCount: 0, skippedDuplicates: 0, invalidCount: 0, truncatedCount: 0, error: "Unavailable" };
            if (res.addedCount > 0) notify({ collectGroups: res.groups });
            reply = {
              ok: !res.error || res.addedCount > 0,
              groups: JSON.parse(JSON.stringify(orderedCollect(res.groups))),
              addedCount: res.addedCount,
              skippedDuplicates: res.skippedDuplicates,
              invalidCount: res.invalidCount,
              truncatedCount: res.truncatedCount,
              error: res.error,
            };
          } else if (m.type === "collect-move" && m.key) {
            const p = getPlan();
            const delta = m.direction === "up" ? -1 : 1;
            const res = p ? p.moveCollectGroup(getCollect(), m.key, delta) : { groups: getCollect(), changed: false };
            if (res.changed) notify({ collectGroups: res.groups });
            reply = { ok: true, changed: res.changed, groups: JSON.parse(JSON.stringify(orderedCollect(res.groups))) };
          } else if (m.type === "collect-toggle" && m.key) {
            const cur = getCollect().map((g) => (g.key.toLowerCase() === m.key!.toLowerCase() ? { ...g, enabled: Boolean(m.enabled) } : g));
            notify({ collectGroups: cur });
            reply = { ok: true, groups: JSON.parse(JSON.stringify(orderedCollect(cur))) };
          } else if (m.type === "collect-remove" && m.key) {
            const cur = getCollect().filter((g) => g.key.toLowerCase() !== m.key!.toLowerCase());
            notify({ collectGroups: cur });
            reply = { ok: true, groups: JSON.parse(JSON.stringify(orderedCollect(cur))) };
          }
          if (cb) setTimeout(() => cb(reply));
        },
        openOptionsPage: () => undefined,
      },
      storage: {
        local: {
          get: (defaults: Record<string, unknown>, cb: (s: Record<string, unknown>) => void) => {
            const out: Record<string, unknown> = {};
            for (const k of Object.keys(defaults)) out[k] = k in data ? data[k] : defaults[k];
            setTimeout(() => cb(JSON.parse(JSON.stringify(out))));
          },
          set: (v: Record<string, unknown>, cb?: () => void) => {
            Object.assign(data, JSON.parse(JSON.stringify(v)));
            setTimeout(() => { listeners.forEach((l) => l(v)); if (cb) cb(); });
          },
        },
        onChanged: { addListener: (l: (c: unknown) => void) => listeners.push(l) },
      },
      tabs: {
        query: (_q: unknown, cb?: (tabs: unknown[]) => void) => {
          if (!cb) return;
          const tab = replyGroupsExtra.activeTab;
          setTimeout(() => cb(tab ? [{ id: tab.id ?? 1, url: tab.url, title: tab.title ?? "" }] : []));
        },
      },
    };
  }, { store, groups, replyGroupsExtra });
  await page.goto(PAGE);
  for (const f of ["queue-plan.js", "collect-plan.js", "popup.js"]) await page.addScriptTag({ path: path.join(DIR, f) });
}
const rows = (page: Page) => page.locator("#groups .g");
const saved = (page: Page) => page.evaluate(() => (window as unknown as { data: { replyGroups?: { groups: { key: string; on: boolean }[]; per: number } } }).data.replyGroups);

test("lists the website's groups with their counts; no Like or Send-from-Telegram boxes, an Always on note instead", async ({ page }) => {
  await open(page, {}, [{ key: "khaolak", name: "Khao Lak Community", waiting: 14 }, { key: "kata", name: "Katathani Phuket Resort group", waiting: 8 }]);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(0)).toContainText("Khao Lak Community");
  await expect(rows(page).nth(0)).toContainText("14 waiting");
  await expect(page.locator("#likeFirst, #autoPost")).toHaveCount(0);
  await expect(page.locator(".always")).toContainText("Likes the post first");
  await expect(page.locator(".always")).toContainText("ส่ง Comment");
  await expect(page.locator("#per")).toHaveValue("10");
});

test("the arrows change the order and untick leaves a group out; both are saved at once", async ({ page }) => {
  await open(page, {}, [{ key: "khaolak", name: "Khao Lak Community", waiting: 14 }, { key: "kata", name: "Katathani", waiting: 8 }, { key: "pattaya", name: "Pattaya Expats", waiting: 5 }]);
  await rows(page).nth(1).locator("button", { hasText: "▲" }).click();
  await expect(rows(page).nth(0)).toContainText("Katathani");
  await rows(page).nth(2).locator("input").uncheck();
  await expect(rows(page).nth(2)).toContainText("not in this run");
  expect(await saved(page)).toEqual({ groups: [{ key: "kata", name: "Katathani", on: true, keys: ["kata"] }, { key: "khaolak", name: "Khao Lak Community", on: true, keys: ["khaolak"] }, { key: "pattaya", name: "Pattaya Expats", on: false, keys: ["pattaya"] }], per: 10 });
  await page.locator("#per").fill("99"); await page.locator("#per").blur();
  await expect(page.locator("#per")).toHaveValue("50");
  expect((await saved(page))?.per).toBe(50);
});

test("Start saves the list before asking the queue to start; with nothing ticked it does not start", async ({ page }) => {
  await open(page, {}, [{ key: "khaolak", name: "Khao Lak Community", waiting: 14 }]);
  await rows(page).nth(0).locator("input").uncheck();
  await page.locator("#replyStart").click();
  await expect(page.locator("#reply")).toContainText("Tick at least one group first.");
  expect(await page.evaluate(() => (window as unknown as { sent: { type: string }[] }).sent.some((m) => m.type === "reply-start"))).toBe(false);
  await rows(page).nth(0).locator("input").check();
  await page.locator("#replyStart").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { sent: { type: string }[] }).sent.some((m) => m.type === "reply-start"))).toBe(true);
  expect((await saved(page))?.groups[0].on).toBe(true);
});

test("while running: the current group says Now with its count, the next says Next, nothing can be changed", async ({ page }) => {
  const groups = [{ key: "khaolak", name: "Khao Lak Community", on: true }, { key: "kata", name: "Katathani", on: true }];
  const plan = { groups: groups.map(({ key, name }) => ({ key, name })), per: 10, at: 0, count: 3, round: 1, sig: "khaolak|kata#10" };
  await open(page, { replyGroups: { groups, per: 10 }, replyRun: { active: true, plan, message: "Round 1 · Khao Lak Community 3 of 10. Next comment at 14:32." } }, [{ key: "khaolak", name: "Khao Lak Community", waiting: 11 }, { key: "kata", name: "Katathani", waiting: 8 }]);
  await expect(rows(page).nth(0)).toContainText("Now · 3 of 10 posted");
  await expect(rows(page).nth(1)).toContainText("Next · 8 waiting");
  await expect(page.locator("#groups button")).toHaveCount(0);
  await expect(page.locator("#groups input:not([disabled])")).toHaveCount(0);
  await expect(page.locator("#per")).toBeDisabled();
  await expect(page.locator("#replyStop")).toBeVisible();
});

test("daily quota progress card shows postedToday / dailyCap and highlights 60 / 60 daily limit reached", async ({ page }) => {
  await open(
    page,
    {},
    [{ key: "khaolak", name: "Khao Lak Community", waiting: 14 }],
    { postedToday: 12, dailyCap: 60 },
  );
  await expect(page.locator("#quota")).toContainText("Posted today: 12 / 60");
  await expect(page.locator("#quotaTrack")).toHaveAttribute("aria-valuenow", "12");
  await expect(page.locator("#quotaTrack")).toHaveAttribute("aria-valuemax", "60");
  await expect(page.locator("#quotaBadge")).toBeHidden();
  await expect(page.locator("#quota")).not.toHaveClass(/\breached\b/);

  // Simulate reaching the daily limit via storage update (e.g. from background.js)
  await page.evaluate(() => {
    const w = window as unknown as { chrome: { storage: { local: { set: (v: Record<string, unknown>) => void } } } };
    w.chrome.storage.local.set({ replyRun: { active: false, postedToday: 60, dailyCap: 60, message: "Done: today's comment limit is reached." } });
  });
  await expect(page.locator("#quota")).toContainText("Posted today: 60 / 60");
  await expect(page.locator("#quotaBadge")).toBeVisible();
  await expect(page.locator("#quotaBadge")).toHaveText("Daily limit reached");
  await expect(page.locator("#quota")).toHaveClass(/\breached\b/);
  await expect(page.locator("#quotaFill")).toHaveAttribute("style", /width:\s*100%/);
});

test("reply mode segmented toggle switches between telegram and direct, persists replyMode, updates Always on copy, and locks while active", async ({ page }) => {
  await open(page, {}, [{ key: "khaolak", name: "Khao Lak Community", waiting: 9 }]);
  await expect(page.locator("#modeTelegram")).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("#modeDirect")).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("#modeDesc")).toContainText("Wait for ส่ง Comment in Telegram (4s delay");
  await expect(page.locator(".always")).toContainText("Likes the post first");
  await expect(page.locator(".always")).toContainText("ส่ง Comment");
  await expect(page.locator(".shortcuts")).toContainText("Tab shortcuts: Alt+P Posted · Alt+S Skip · Alt+C Copy");

  await page.locator("#modeDirect").click();
  await expect(page.locator("#modeDirect")).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("#modeTelegram")).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("#modeDesc")).toContainText("Review & click Post in Chrome");
  await expect(page.locator(".always")).toContainText("Likes the post first");
  await expect(page.locator(".always")).toContainText("Chrome");
  await expect(page.locator(".always")).not.toContainText("ส่ง Comment");
  await expect.poll(() => page.evaluate(() => (window as unknown as { data: { replyMode?: string } }).data.replyMode)).toBe("direct");

  // Switch back to telegram
  await page.locator("#modeTelegram").click();
  await expect(page.locator("#modeTelegram")).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".always")).toContainText("ส่ง Comment");
  await expect.poll(() => page.evaluate(() => (window as unknown as { data: { replyMode?: string } }).data.replyMode)).toBe("telegram");

  // While replyRun.active is true, both mode buttons are disabled
  await page.evaluate(() => {
    const w = window as unknown as { chrome: { storage: { local: { set: (v: Record<string, unknown>) => void } } } };
    w.chrome.storage.local.set({ replyMode: "direct", replyRun: { active: true, message: "Running…" } });
  });
  await expect(page.locator("#modeTelegram")).toBeDisabled();
  await expect(page.locator("#modeDirect")).toBeDisabled();
  await expect(page.locator("#modeDirect")).toHaveAttribute("aria-checked", "true");
});

test("live nextAt countdown ticks while replyRun is active and hides when stopped or elapsed", async ({ page }) => {
  const futureNextAt = Date.now() + 222_000; // ~3m 42s from now
  await open(
    page,
    {
      replyMode: "direct",
      replyRun: {
        active: true,
        postedToday: 18,
        dailyCap: 60,
        nextAt: futureNextAt,
        message: "Round 1 · Khao Lak Community 3 of 10. Next comment at 14:32 (pause between comments).",
      },
    },
    [{ key: "khaolak", name: "Khao Lak Community", waiting: 11 }],
  );

  const countdown = page.locator("#countdown");
  await expect(countdown).toBeVisible();
  await expect(countdown).toHaveText(/^Next comment in 3m 4[0-2]s$/);
  const firstText = await countdown.textContent();
  await expect.poll(async () => countdown.textContent(), { timeout: 3000 }).not.toBe(firstText);

  // Stopping the run clears and hides the countdown immediately
  await page.evaluate(() => {
    const w = window as unknown as { chrome: { storage: { local: { set: (v: Record<string, unknown>) => void } } } };
    w.chrome.storage.local.set({ replyRun: { active: false, postedToday: 18, dailyCap: 60, nextAt: null, message: "Stopped." } });
  });
  await expect(countdown).toBeHidden();
});

test("guided group rotation: due count, staleness order, + Add this group validation, and key-only actions", async ({ page }) => {
  const now = Date.now();
  const seeded: CollectGroupRow[] = [
    { key: "freshgrp", name: "Krabi Travelers", lastCollectedAt: now - 2 * 3600_000, lastLeads: 5, enabled: true },
    { key: "stalegrp", name: "Phuket Travel Tips", lastCollectedAt: now - 18 * 3600_000, lastLeads: 9, enabled: true },
    { key: "nevergrp", name: "Khao Lak Community", lastCollectedAt: null, lastLeads: 0, enabled: true },
    { key: "offgrp", name: "Paused Expats", lastCollectedAt: now - 30 * 3600_000, lastLeads: 1, enabled: false },
  ];

  await open(
    page,
    { collectGroups: seeded, collectOrderMode: "stalest" },
    [{ key: "khaolak", name: "Khao Lak Community", waiting: 10 }],
    { activeTab: { url: "https://www.facebook.com/groups/chiangmai_travel/?sorting_setting=CHRONOLOGICAL", title: "(4) Chiang Mai Travelers | Facebook" } },
  );

  // Due count includes only enabled stale/never groups (nevergrp + stalegrp = 2).
  await expect(page.locator("#collectDue")).toHaveText("2 due");
  await expect(page.locator("#collectDue")).toHaveClass(/\bdue\b/);

  // Sorted order: Never collected -> >= 12h stale -> fresh -> disabled.
  const cRows = page.locator("#collectGroups .cg");
  await expect(cRows).toHaveCount(4);
  await expect(cRows.nth(0)).toContainText("Khao Lak Community");
  await expect(cRows.nth(0).locator(".cg-age")).toHaveText("Never collected");
  await expect(cRows.nth(0).locator(".cg-age")).toHaveClass(/\bstale\b/);

  await expect(cRows.nth(1)).toContainText("Phuket Travel Tips");
  await expect(cRows.nth(1).locator(".cg-age")).toHaveText("Last collected: 18h ago · 9 leads");
  await expect(cRows.nth(1).locator(".cg-age")).toHaveClass(/\bstale\b/);

  await expect(cRows.nth(2)).toContainText("Krabi Travelers");
  await expect(cRows.nth(2).locator(".cg-age")).toHaveText("Last collected: 2h ago · 5 leads");
  await expect(cRows.nth(2).locator(".cg-age")).not.toHaveClass(/\bstale\b/);

  await expect(cRows.nth(3)).toContainText("Paused Expats");
  await expect(cRows.nth(3)).toHaveClass(/\boff\b/);

  // + Add this group is enabled on a new valid /groups/<key>/ tab, strips notification prefix and " | Facebook", then disables once added.
  await expect(page.locator("#collectAdd")).toBeEnabled();
  await page.locator("#collectAdd").click();
  await expect(cRows).toHaveCount(5);
  await expect(page.locator("#collectDue")).toHaveText("3 due");
  await expect(page.locator("#collectAdd")).toBeDisabled();
  const addMsg = await page.evaluate(() => (window as unknown as { sent: Record<string, unknown>[] }).sent.find((m) => m.type === "collect-add"));
  expect(addMsg).toEqual({ type: "collect-add", key: "chiangmai_travel", name: "Chiang Mai Travelers" });

  // Open next group sends collect-open-next with no URL.
  await page.locator("#collectNext").click();
  const nextMsg = await page.evaluate(() => (window as unknown as { sent: Record<string, unknown>[] }).sent.find((m) => m.type === "collect-open-next"));
  expect(nextMsg).toEqual({ type: "collect-open-next" });

  // Direct open (↗) sends ONLY { type: "collect-open-group", key } (never constructs a URL in popup.js).
  await cRows.nth(0).locator(".cg-open").click();
  const openMsg = await page.evaluate(() => (window as unknown as { sent: Record<string, unknown>[] }).sent.find((m) => m.type === "collect-open-group"));
  expect(openMsg).toEqual({ type: "collect-open-group", key: "chiangmai_travel" });
  expect(openMsg).not.toHaveProperty("url");

  // Toggle enabled sends collect-toggle with key only; Remove (×) sends collect-remove with key only.
  await cRows.nth(0).locator('input[type="checkbox"]').uncheck();
  const toggleMsg = await page.evaluate(() => (window as unknown as { sent: Record<string, unknown>[] }).sent.find((m) => m.type === "collect-toggle"));
  expect(toggleMsg).toEqual({ type: "collect-toggle", key: "chiangmai_travel", enabled: false });

  await cRows.filter({ hasText: "Paused Expats" }).locator(".cg-remove").click();
  const removeMsg = await page.evaluate(() => (window as unknown as { sent: Record<string, unknown>[] }).sent.find((m) => m.type === "collect-remove"));
  expect(removeMsg).toEqual({ type: "collect-remove", key: "offgrp" });
  await expect(cRows).toHaveCount(4);
});

test("+ Add this group is disabled when the active tab is not a Facebook group or is already tracked", async ({ page }) => {
  await open(
    page,
    { collectGroups: [{ key: "khaolak", name: "Khao Lak Community", lastCollectedAt: null, lastLeads: 0, enabled: true }] },
    [],
    { activeTab: { url: "https://www.facebook.com/groups/feed/", title: "Groups | Facebook" } },
  );
  await expect(page.locator("#collectAdd")).toBeDisabled();

  await open(
    page,
    { collectGroups: [{ key: "khaolak", name: "Khao Lak Community", lastCollectedAt: null, lastLeads: 0, enabled: true }] },
    [],
    { activeTab: { url: "https://www.facebook.com/groups/khaolak/", title: "Khao Lak Community - Facebook" } },
  );
  await expect(page.locator("#collectAdd")).toBeDisabled();
});

test("reply queue shows ⚡ N hot badge only when g.hot > 0", async ({ page }) => {
  await open(page, {}, [
    { key: "khaolak", name: "Khao Lak Community", waiting: 14, hot: 2 },
    { key: "kata", name: "Katathani", waiting: 8, hot: 0 },
    { key: "pattaya", name: "Pattaya Expats", waiting: 5 },
  ]);

  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).nth(0).locator(".hot-pill")).toHaveText("⚡ 2 hot");
  await expect(rows(page).nth(1).locator(".hot-pill")).toHaveCount(0);
  await expect(rows(page).nth(2).locator(".hot-pill")).toHaveCount(0);
});

test("follow-up monitor toggles Check follow-ups / Stop and renders live followupRun.message", async ({ page }) => {
  await open(page, {}, [{ key: "khaolak", name: "Khao Lak Community", waiting: 4 }]);

  await expect(page.locator("#followupStart")).toBeVisible();
  await expect(page.locator("#followupStop")).toBeHidden();
  await page.locator("#followupStart").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { sent: { type: string }[] }).sent.some((m) => m.type === "followup-start"))).toBe(true);

  await page.evaluate(() => {
    const w = window as unknown as { chrome: { storage: { local: { set: (v: Record<string, unknown>) => void } } } };
    w.chrome.storage.local.set({ followupRun: { active: true, checked: 3, total: 12, found: 1, message: "Checked 3 of 12 · 1 new reply" } });
  });
  await expect(page.locator("#followupStart")).toBeHidden();
  await expect(page.locator("#followupStop")).toBeVisible();
  await expect(page.locator("#followupStatus")).toHaveText("Checked 3 of 12 · 1 new reply");

  await page.locator("#followupStop").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { sent: { type: string }[] }).sent.some((m) => m.type === "followup-stop"))).toBe(true);

  await page.evaluate(() => {
    const w = window as unknown as { chrome: { storage: { local: { set: (v: Record<string, unknown>) => void } } } };
    w.chrome.storage.local.set({ followupRun: { active: false, checked: 12, total: 12, found: 2, message: "Done: checked 12 of 12 · 2 new replies" } });
  });
  await expect(page.locator("#followupStart")).toBeVisible();
  await expect(page.locator("#followupStop")).toBeHidden();
  await expect(page.locator("#followupStatus")).toHaveText("Done: checked 12 of 12 · 2 new replies");
});

test("collectAutoSwitch toggle defaults unchecked, persists to storage, syncs live on Telegram updates, and disables while collecting or switching", async ({ page }) => {
  await open(page, {}, []);
  const toggle = page.locator("#collectAutoSwitch");
  const targetInput = page.locator("#target");
  await expect(toggle).toBeVisible();
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toBeEnabled();
  await expect(targetInput).toHaveValue("50");

  await toggle.check();
  await expect.poll(() => page.evaluate(() => (window as unknown as { data: { collectAutoSwitch?: boolean } }).data.collectAutoSwitch)).toBe(true);
  await toggle.uncheck();
  await expect.poll(() => page.evaluate(() => (window as unknown as { data: { collectAutoSwitch?: boolean } }).data.collectAutoSwitch)).toBe(false);

  // Simulate Telegram /collect_switch 35 syncing both target and collectAutoSwitch via storage change
  await page.evaluate(() => {
    const w = window as unknown as { chrome: { storage: { local: { set: (v: Record<string, unknown>) => void } } } };
    w.chrome.storage.local.set({ target: 35, collectAutoSwitch: true });
  });
  await expect(targetInput).toHaveValue("35");
  await expect(toggle).toBeChecked();

  // Simulate Telegram /collect_switch off preserving target
  await page.evaluate(() => {
    const w = window as unknown as { chrome: { storage: { local: { set: (v: Record<string, unknown>) => void } } } };
    w.chrome.storage.local.set({ collectAutoSwitch: false });
  });
  await expect(toggle).not.toBeChecked();
  await expect(targetInput).toHaveValue("35");

  // Disabled while run.state === "running" and while run.state === "switching"
  await page.evaluate(() => {
    const w = window as unknown as { chrome: { storage: { local: { set: (v: Record<string, unknown>) => void } } } };
    w.chrome.storage.local.set({ run: { state: "running", posts: 12, leads: 4, target: 35, at: Date.now() } });
  });
  await expect(toggle).toBeDisabled();
  await expect(targetInput).toBeDisabled();
  await expect(page.locator("#collect")).toBeHidden();
  await expect(page.locator("#stop")).toBeVisible();

  await page.evaluate(() => {
    const w = window as unknown as { chrome: { storage: { local: { set: (v: Record<string, unknown>) => void } } } };
    w.chrome.storage.local.set({ run: { state: "switching", groupIndex: 1, nextGroupName: "Phuket Travel Tips", nextAt: Date.now() + 35_000, posts: 80, leads: 35, at: Date.now() } });
  });
  await expect(toggle).toBeDisabled();
  await expect(targetInput).toBeDisabled();
});

test("smart Collect button shows Collect rotation on non-group tab with auto-switch ON and sends collect-start without notgroup error", async ({ page }) => {
  const enabledGroup: CollectGroupRow[] = [{ key: "khaolak", name: "Khao Lak Community", lastCollectedAt: null, lastLeads: 0, enabled: true }];
  await open(
    page,
    { collectAutoSwitch: true, collectGroups: enabledGroup },
    [],
    { activeTab: { url: "https://example.com/", title: "Example" } },
  );

  const collectBtn = page.locator("#collect");
  await expect(collectBtn).toHaveText("Collect rotation");
  await collectBtn.click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { sent: { type: string }[] }).sent.some((m) => m.type === "collect-start"))).toBe(true);
  await expect(page.locator("#run")).not.toContainText("Open a Facebook group page first.");

  // Toggling auto-switch off restores the default label
  await page.locator("#collectAutoSwitch").uncheck();
  await expect(collectBtn).toHaveText("Collect from this group");

  // On a valid Facebook group tab, label stays 'Collect from this group' even with auto-switch ON
  await open(
    page,
    { collectAutoSwitch: true, collectGroups: enabledGroup },
    [],
    { activeTab: { url: "https://www.facebook.com/groups/khaolak/", title: "Khao Lak Community | Facebook" } },
  );
  await expect(page.locator("#collect")).toHaveText("Collect from this group");
  await page.locator("#collect").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { sent: { type: string }[] }).sent.some((m) => m.type === "collect-start"))).toBe(true);

  // On a non-group tab with auto-switch ON but zero enabled groups, label stays 'Collect from this group'
  await open(
    page,
    { collectAutoSwitch: true, collectGroups: [{ key: "offgrp", name: "Paused", lastCollectedAt: null, lastLeads: 0, enabled: false }] },
    [],
    { activeTab: { url: "https://example.com/", title: "Example" } },
  );
  await expect(page.locator("#collect")).toHaveText("Collect from this group");
});

test("during run.state === switching: Stop is visible, Collect is hidden, countdown ticks live, and Stop sends collect-stop", async ({ page }) => {
  const nextAt = Date.now() + 34_000;
  await open(
    page,
    {
      collectAutoSwitch: true,
      run: {
        state: "switching",
        groupIndex: 1,
        nextGroupName: "Phuket Travel Tips",
        nextAt,
        posts: 85,
        leads: 50,
        at: Date.now(),
      },
    },
    [],
  );

  await expect(page.locator("#collect")).toBeHidden();
  await expect(page.locator("#stop")).toBeVisible();
  await expect(page.locator("#target")).toBeDisabled();
  await expect(page.locator("#collectAutoSwitch")).toBeDisabled();

  const runEl = page.locator("#run");
  await expect(runEl).toHaveText(/^Group 1 done · Switching to Phuket Travel Tips in 3[2-4]s…$/);
  const firstText = await runEl.textContent();
  await expect.poll(async () => runEl.textContent(), { timeout: 3000 }).not.toBe(firstText);

  await page.locator("#stop").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { sent: { type: string }[] }).sent.some((m) => m.type === "collect-stop"))).toBe(true);
});

test("multi-group done summary and new collect stop reasons render clearly in #run", async ({ page }) => {
  await open(
    page,
    {
      collectAutoSwitch: true,
      run: { state: "done", reason: "rotation_done", groupsCount: 3, leads: 100, posts: 259, at: Date.now() },
    },
    [],
  );

  const runEl = page.locator("#run");
  await expect(page.locator("#collect")).toBeVisible();
  await expect(page.locator("#stop")).toBeHidden();
  await expect(page.locator("#collectAutoSwitch")).toBeEnabled();
  await expect(runEl).toHaveText("Done: collected 3 groups (100 leads · 259 posts looked at).");

  // Daily limit reached during multi-group rotation
  await page.evaluate(() => {
    const w = window as unknown as { chrome: { storage: { local: { set: (v: Record<string, unknown>) => void } } } };
    w.chrome.storage.local.set({ run: { state: "done", reason: "limit", groupsCount: 4, leads: 120, posts: 310, at: Date.now() } });
  });
  await expect(runEl).toHaveText("Done: collected 4 groups (120 leads · 310 posts looked at). Daily limit reached.");

  // Stopped early after 2 groups
  await page.evaluate(() => {
    const w = window as unknown as { chrome: { storage: { local: { set: (v: Record<string, unknown>) => void } } } };
    w.chrome.storage.local.set({ run: { state: "done", reason: "stopped", groupsCount: 2, leads: 42, posts: 98, at: Date.now() } });
  });
  await expect(runEl).toHaveText("Done: collected 2 groups (42 leads · 98 posts looked at). Stopped.");

  // New human-readable reason copy for no_groups
  await page.evaluate(() => {
    const w = window as unknown as { chrome: { storage: { local: { set: (v: Record<string, unknown>) => void } } } };
    w.chrome.storage.local.set({ run: { state: "done", reason: "no_groups", posts: 0, leads: 0, at: Date.now() } });
  });
  await expect(runEl).toHaveText("Add an enabled group to Group rotation first, or open a Facebook group page.");
});

test("popup locks Collect target to Lead posts only and ignores legacy posts-mode storage", async ({ page }) => {
  await open(page, { collectTargetMode: "posts" }, []);

  // Old Collect target segmented toggle is removed; Reply mode toggle stays intact
  await expect(page.locator("#collectTargetMode")).toHaveCount(0);
  await expect(page.locator("#targetModeLeads")).toHaveCount(0);
  await expect(page.locator("#targetModePosts")).toHaveCount(0);
  await expect(page.locator("#targetLabel")).toHaveText("Lead posts to collect");
  await expect(page.locator("#replyMode")).toBeVisible();

  // Legacy posts-mode running state still renders leads-only progress
  await page.evaluate(() => {
    const w = window as unknown as { chrome: { storage: { local: { set: (v: Record<string, unknown>) => void } } } };
    w.chrome.storage.local.set({
      collectTargetMode: "posts",
      run: { state: "running", targetMode: "posts", posts: 18, leads: 4, target: 50, at: Date.now() },
    });
  });
  await expect(page.locator("#target")).toBeDisabled();
  await expect(page.locator("#run")).toHaveText("Collecting… 4 of 50 leads · 18 posts looked at · 14 ignored");

  // Legacy posts-mode done state still renders leads-only done copy and per-group summary
  await page.evaluate(() => {
    const w = window as unknown as { chrome: { storage: { local: { set: (v: Record<string, unknown>) => void } } } };
    w.chrome.storage.local.set({
      collectTargetMode: "posts",
      run: {
        state: "done",
        reason: "enough",
        targetMode: "posts",
        posts: 50,
        leads: 11,
        target: 50,
        at: Date.now(),
        groupsSummary: [{ name: "Phuket Travel Tips", leads: 11, posts: 50, reason: "enough" }],
      },
    });
  });
  await expect(page.locator("#target")).toBeEnabled();
  await expect(page.locator("#run")).toHaveText("Done: reached your lead target. 11 leads (target 50) · 50 posts looked at · 39 ignored.");
  await expect(page.locator("#runGroups .rg-meta")).toHaveText("11/50 leads · 50 posts");
});

test("bulk paste Facebook group URLs adds multiple groups, reports duplicates/invalid entries, clears textarea, and locks while collecting", async ({ page }) => {
  await open(
    page,
    { collectGroups: [{ key: "khaolak", name: "Khao Lak Community", lastCollectedAt: null, lastLeads: 0, enabled: true }] },
    [],
  );

  const paste = page.locator("#collectPaste");
  const pasteAdd = page.locator("#collectPasteAdd");
  const note = page.locator("#collectNote");
  const cRows = page.locator("#collectGroups .cg");

  await paste.fill([
    "https://www.facebook.com/groups/phuket_travel/",
    "https://m.facebook.com/groups/krabi_tips/?sorting_setting=CHRONOLOGICAL",
    "https://www.facebook.com/groups/khaolak/",
    "https://evil.example.com/groups/nope",
  ].join("\n"));
  await pasteAdd.click();

  await expect(cRows).toHaveCount(3);
  await expect(paste).toHaveValue("");
  await expect(note).toHaveText("Added 2 groups · 1 duplicate skipped · 1 invalid");

  const bulkMsg = await page.evaluate(() => (window as unknown as { sent: Record<string, unknown>[] }).sent.find((m) => m.type === "collect-add-bulk"));
  expect(bulkMsg).toBeTruthy();

  // Ctrl+Enter submits and reports error when only invalid input is provided (does not clear invalid text)
  await paste.fill("https://notfacebook.test/groups/foo");
  await paste.press("Control+Enter");
  await expect(note).toContainText("No valid Facebook group URLs found.");
  await expect(paste).toHaveValue("https://notfacebook.test/groups/foo");

  // Disabled while collecting
  await page.evaluate(() => {
    const w = window as unknown as { chrome: { storage: { local: { set: (v: Record<string, unknown>) => void } } } };
    w.chrome.storage.local.set({ run: { state: "running", posts: 5, leads: 1, target: 50, at: Date.now() } });
  });
  await expect(paste).toBeDisabled();
  await expect(pasteAdd).toBeDisabled();
});

test("custom group order renders 1 -> 2 -> 3 badges, next-in-order tooltip, and reorders via ▲ / ▼ collect-move", async ({ page }) => {
  const now = Date.now();
  const seeded: CollectGroupRow[] = [
    { key: "freshgrp", name: "Krabi Travelers", lastCollectedAt: now - 1 * 3600_000, lastLeads: 3, enabled: true },
    { key: "offgrp", name: "Paused Expats", lastCollectedAt: null, lastLeads: 0, enabled: false },
    { key: "stalegrp", name: "Phuket Travel Tips", lastCollectedAt: now - 20 * 3600_000, lastLeads: 9, enabled: true },
    { key: "nevergrp", name: "Khao Lak Community", lastCollectedAt: null, lastLeads: 0, enabled: true },
  ];

  await open(page, { collectGroups: seeded }, []);
  const cRows = page.locator("#collectGroups .cg");
  await expect(cRows).toHaveCount(4);

  // Preserves exact custom array order (NOT stalest-first) with numbered badges 1, –, 2, 3
  await expect(cRows.nth(0)).toContainText("Krabi Travelers");
  await expect(cRows.nth(0).locator(".cg-n")).toHaveText("1");
  await expect(cRows.nth(0).locator(".cg-up")).toBeDisabled();
  await expect(cRows.nth(0).locator(".cg-down")).toBeEnabled();

  await expect(cRows.nth(1)).toContainText("Paused Expats");
  await expect(cRows.nth(1).locator(".cg-n")).toHaveText("–");

  await expect(cRows.nth(2)).toContainText("Phuket Travel Tips");
  await expect(cRows.nth(2).locator(".cg-n")).toHaveText("2");

  await expect(cRows.nth(3)).toContainText("Khao Lak Community");
  await expect(cRows.nth(3).locator(".cg-n")).toHaveText("3");
  await expect(cRows.nth(3).locator(".cg-down")).toBeDisabled();

  // Open next group tooltip reflects custom order
  await expect(page.locator("#collectNext")).toHaveAttribute("title", "Open Krabi Travelers (next in order)");

  // Move row 2 (Phuket Travel Tips) up via ▲ -> sends collect-move and updates order
  await cRows.nth(2).locator(".cg-up").click();
  await expect(cRows.nth(1)).toContainText("Phuket Travel Tips");
  await expect(cRows.nth(1).locator(".cg-n")).toHaveText("2");
  await expect(cRows.nth(2)).toContainText("Paused Expats");
  await expect(cRows.nth(2).locator(".cg-n")).toHaveText("–");

  const moveMsg = await page.evaluate(() => (window as unknown as { sent: Record<string, unknown>[] }).sent.find((m) => m.type === "collect-move"));
  expect(moveMsg).toEqual({ type: "collect-move", key: "stalegrp", direction: "up" });

  // Move row 1 (Phuket Travel Tips) up again to position 1 -> Open next group updates to Phuket Travel Tips
  await cRows.nth(1).locator(".cg-up").click();
  await expect(cRows.nth(0)).toContainText("Phuket Travel Tips");
  await expect(cRows.nth(0).locator(".cg-n")).toHaveText("1");
  await expect(page.locator("#collectNext")).toHaveAttribute("title", "Open Phuket Travel Tips (next in order)");

  // Reorder buttons lock while collecting
  await page.evaluate(() => {
    const w = window as unknown as { chrome: { storage: { local: { set: (v: Record<string, unknown>) => void } } } };
    w.chrome.storage.local.set({ run: { state: "running", posts: 8, leads: 2, target: 50, at: Date.now() } });
  });
  await expect(cRows.nth(0).locator(".cg-down")).toBeDisabled();
  await expect(cRows.nth(1).locator(".cg-up")).toBeDisabled();
});

test("Collect click reads live unblurred target, clamps 5..100, persists leads mode, and forwards targetMode: 'leads'", async ({ page }) => {
  await open(page, { target: 50, collectTargetMode: "posts" }, []);

  // Type 30 directly into #target WITHOUT blurring, then click Collect immediately
  const targetInput = page.locator("#target");
  await targetInput.focus();
  await targetInput.fill("30");
  await page.locator("#collect").click();

  const startMsgs = await page.evaluate(() =>
    (window as unknown as { sent: Record<string, unknown>[] }).sent.filter((m) => m.type === "collect-start"),
  );
  expect(startMsgs).toHaveLength(1);
  expect(startMsgs[0]).toEqual({ type: "collect-start", target: 30, targetMode: "leads" });
  await expect.poll(() => page.evaluate(() => (window as unknown as { data: { target?: number; collectTargetMode?: string } }).data)).toMatchObject({
    target: 30,
    collectTargetMode: "leads",
  });

  // Out-of-range low value 2 without blur -> clamps to 5
  await targetInput.focus();
  await targetInput.fill("2");
  await page.locator("#collect").click();
  await expect(targetInput).toHaveValue("5");

  // Out-of-range high value 250 without blur -> clamps to 100 and keeps targetMode: "leads"
  await targetInput.focus();
  await targetInput.fill("250");
  await page.locator("#collect").click();

  const allStarts = await page.evaluate(() =>
    (window as unknown as { sent: Record<string, unknown>[] }).sent.filter((m) => m.type === "collect-start"),
  );
  expect(allStarts).toHaveLength(3);
  expect(allStarts[1]).toEqual({ type: "collect-start", target: 5, targetMode: "leads" });
  expect(allStarts[2]).toEqual({ type: "collect-start", target: 100, targetMode: "leads" });
  await expect(targetInput).toHaveValue("100");
  await expect.poll(() => page.evaluate(() => (window as unknown as { data: { target?: number; collectTargetMode?: string } }).data)).toMatchObject({
    target: 100,
    collectTargetMode: "leads",
  });
});

test("daily free-run copy reflects 20-group cap and completed runs render per-group groupsSummary safely", async ({ page }) => {
  await open(
    page,
    {
      collectAutoSwitch: true,
      run: {
        state: "done",
        reason: "rotation_done",
        target: 30,
        targetMode: "leads",
        groupsCount: 3,
        leads: 47,
        posts: 182,
        free: true,
        at: Date.now(),
        groupsSummary: [
          { name: "Khao Lak Community", leads: 30, posts: 74, reason: "enough" },
          { name: "Phuket Travel Tips", leads: 12, posts: 88, reason: "end" },
          { name: "<img src=x onerror=alert(1)> Krabi", leads: 5, posts: 20, reason: "limit" },
        ],
      },
    },
    [],
  );

  // Free run copy reports the updated 20-run daily cap (not 4)
  await expect(page.locator("#run")).toContainText("This run did not count towards today's 20.");
  await expect(page.locator("#run")).not.toContainText("today's 4");

  // Per-group breakdown renders cleanly in #runGroups with safe textContent
  const groupRows = page.locator("#runGroups .rg-row");
  await expect(page.locator("#runGroups")).toBeVisible();
  await expect(groupRows).toHaveCount(3);

  await expect(groupRows.nth(0).locator(".rg-name")).toHaveText("Khao Lak Community");
  await expect(groupRows.nth(0).locator(".rg-reason")).toHaveText("Reached target");
  await expect(groupRows.nth(0).locator(".rg-meta")).toHaveText("30/30 leads · 74 posts");

  await expect(groupRows.nth(1).locator(".rg-name")).toHaveText("Phuket Travel Tips");
  await expect(groupRows.nth(1).locator(".rg-reason")).toHaveText("End of feed");
  await expect(groupRows.nth(1).locator(".rg-meta")).toHaveText("12/30 leads · 88 posts");

  await expect(groupRows.nth(2).locator(".rg-name")).toHaveText("<img src=x onerror=alert(1)> Krabi");
  await expect(groupRows.nth(2).locator(".rg-reason")).toHaveText("Daily limit");
  await expect(groupRows.nth(2).locator(".rg-meta")).toHaveText("5/30 leads · 20 posts");
  await expect(page.locator("#runGroups img")).toHaveCount(0);

  // Legacy posts-mode run still renders leads/target · posts
  await page.evaluate(() => {
    const w = window as unknown as { chrome: { storage: { local: { set: (v: Record<string, unknown>) => void } } } };
    w.chrome.storage.local.set({
      run: {
        state: "done",
        reason: "stopped",
        target: 40,
        targetMode: "posts",
        groupsCount: 1,
        leads: 6,
        posts: 28,
        at: Date.now(),
        groupsSummary: [{ name: "Chiang Mai Travelers", leads: 6, posts: 28, reason: "stopped" }],
      },
    });
  });
  await expect(groupRows).toHaveCount(1);
  await expect(groupRows.nth(0).locator(".rg-meta")).toHaveText("6/40 leads · 28 posts");
  await expect(groupRows.nth(0).locator(".rg-reason")).toHaveText("Stopped");

  // Hides while collecting again
  await page.evaluate(() => {
    const w = window as unknown as { chrome: { storage: { local: { set: (v: Record<string, unknown>) => void } } } };
    w.chrome.storage.local.set({
      run: { state: "running", target: 40, targetMode: "posts", leads: 1, posts: 5, at: Date.now() },
    });
  });
  await expect(page.locator("#runGroups")).toBeHidden();
});

test("directAutoSubmit checkbox defaults off, hides in Telegram mode, toggles and persists in Direct mode, updates Always on copy, and disables while running", async ({ page }) => {
  await open(page, {}, [{ key: "khaolak", name: "Khao Lak Community", waiting: 5 }]);
  await expect(page.locator("#directAutoSubmitWrap")).toBeHidden();
  await expect(page.locator("#directAutoSubmit")).not.toBeChecked();

  await page.locator("#modeDirect").click();
  await expect(page.locator("#directAutoSubmitWrap")).toBeVisible();
  await expect(page.locator("#directAutoSubmit")).not.toBeChecked();
  await expect(page.locator("#alwaysSend")).toContainText("direct review and posting");

  await page.locator("#directAutoSubmit").check();
  await expect(page.locator("#directAutoSubmit")).toBeChecked();
  await expect(page.locator("#alwaysSend")).toContainText("5–9s countdown");
  await expect(page.locator("#alwaysSend")).toContainText("Cancel anytime");
  await expect.poll(() => page.evaluate(() => (window as unknown as { data: { directAutoSubmit?: boolean } }).data.directAutoSubmit)).toBe(true);

  // Disabled while reply queue is running.
  await page.evaluate(() => {
    const w = window as unknown as { chrome: { storage: { local: { set: (v: Record<string, unknown>) => void } } } };
    w.chrome.storage.local.set({ replyMode: "direct", directAutoSubmit: true, replyRun: { active: true, message: "Running…" } });
  });
  await expect(page.locator("#directAutoSubmit")).toBeDisabled();
});
