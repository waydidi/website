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
    const notify = (patch: Record<string, unknown>) => {
      Object.assign(data, JSON.parse(JSON.stringify(patch)));
      setTimeout(() => listeners.forEach((l) => l(patch)));
    };

    w.chrome = {
      runtime: {
        lastError: undefined,
        sendMessage: (m: { type: string; key?: string; name?: string; enabled?: boolean }, cb?: (r: unknown) => void) => {
          w.sent.push(m);
          let reply: unknown = { ok: true };
          if (m.type === "reply-groups") {
            const { activeTab: _unused, ...quotaExtra } = replyGroupsExtra;
            void _unused;
            reply = { ok: true, groups, ...quotaExtra };
          } else if (m.type === "collect-list") {
            reply = { ok: true, groups: JSON.parse(JSON.stringify(getCollect())) };
          } else if (m.type === "collect-add" && m.key) {
            const cur = getCollect().slice();
            const exists = cur.some((g) => g.key.toLowerCase() === m.key!.toLowerCase());
            if (!exists) cur.push({ key: m.key, name: m.name || m.key, lastCollectedAt: null, lastLeads: 0, enabled: true });
            notify({ collectGroups: cur });
            reply = { ok: true, added: !exists, groups: JSON.parse(JSON.stringify(cur)) };
          } else if (m.type === "collect-toggle" && m.key) {
            const cur = getCollect().map((g) => (g.key.toLowerCase() === m.key!.toLowerCase() ? { ...g, enabled: Boolean(m.enabled) } : g));
            notify({ collectGroups: cur });
            reply = { ok: true, groups: JSON.parse(JSON.stringify(cur)) };
          } else if (m.type === "collect-remove" && m.key) {
            const cur = getCollect().filter((g) => g.key.toLowerCase() !== m.key!.toLowerCase());
            notify({ collectGroups: cur });
            reply = { ok: true, groups: JSON.parse(JSON.stringify(cur)) };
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
  await expect(page.locator("#modeDesc")).toContainText("Wait for ส่ง Comment in Telegram (15s delay)");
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
    { collectGroups: seeded },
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
