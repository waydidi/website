import { env } from "cloudflare:workers";
import { COLLECT_TARGET_DEFAULT, DRAFTING_TIMEOUT_MIN, FOLLOWUP_ACCEPT_DAYS, FOLLOWUP_WINDOW_DAYS, HOT_LEAD_PRIORITY, LEAD_KEEP_DAYS, MAX_ATTEMPTS, MAX_COLLECT_RUNS_PER_DAY, MAX_FOLLOWUPS_PER_LEAD, REMOTE_CMD_COLLECT_MAX_MIN, REMOTE_CMD_COLLECT_STALE_MIN, REMOTE_CMD_PENDING_TTL_MIN, REMOTE_CMD_REPLY_STALE_MIN, REMOTE_CMD_RETENTION_DAYS, REMOTE_CMD_SPAM_MAX, REMOTE_CMD_SPAM_WINDOW_MIN, REMOTE_ONLINE_WINDOW_SEC, REPLY_CLAIM_MIN, autoPostEnabled, claimableRemoteKinds, dailyLimit, followupMonitorEnabled, hotLeadTag, isHotLead, isLead, leadPriority, leadsEnabled, mergeReplyGroups, noSalesPitch, normalisedText, parseCollectCommand, parseCollectSwitchCommand, parseRemoteCallback, parseReplyQueueCommand, reliability, remoteFailText, replyCrossGapSec, replyDailyCap, replyGapMin, replyQueueEnabled, replyTabUrl, screenPost, silentNormalLeads, thaiDayStart, thaiStamp, type FollowupLead, type IncomingPost, type LeadAction, type RemoteClientState, type RemoteCommandKind, type RemoteCommandRequest, type RemoteCompleteReason, type ReplyGroup, type ReplyRequest } from "@/lib/fb-leads-rules";
import { constantTimeEqual } from "@/lib/security";
import { assistantFailure, safeFailureLogDetail } from "@/lib/assistant-error-rules";
import { esc } from "@/lib/telegram/cards";
import { TelegramDeliveryError, answerCallback, editIn, sendTo, telegramCommentChatId, type InlineKeyboard, type TelegramMessage } from "@/lib/telegram/client";
import { assistantUsage } from "@/lib/telegram/assistant";
import { draftForPost, postHelperOn, sortForLead, type Draft, type DraftOptions } from "@/lib/telegram/post-helper";
import { cleanComment, countWords, isPsychologyTheory, stripPromotionalSignoff, type KeptFact, type PsychologyTheory, type Routed, type TheoryStatsMap } from "@/lib/post-helper-rules";

// Facebook group leads: posts sent in by a collector are queued here, drafted by the same writer as /c (the owner's
// playbook in Admin → Writing assistant, web facts checked), and sent to the Comment group as two messages: the
// comment alone, then the group, the post link and the checks with Posted / Skip. Nothing is ever posted on Facebook.
// Off until FB_LEADS_ENABLED=true (lib/fb-leads-rules → leadsEnabled).
type Stmt = { bind: (...v: unknown[]) => { first: <T>() => Promise<T | null>; all: <T>() => Promise<{ results: T[] }>; run: () => Promise<{ meta: { changes: number } }> } };
type Db = { prepare: (sql: string) => Stmt };
const db = () => env.DB as unknown as Db;
const vars = () => env as unknown as Record<string, string | undefined>;
export const fbLeadsOn = () => leadsEnabled(vars());
export const replyQueueOn = () => replyQueueEnabled(vars());
export const autoPostOn = () => autoPostEnabled(vars());
export const followupMonitorOn = () => followupMonitorEnabled(vars());

/** The collector token (FB_LEADS_INGEST_TOKEN) in "Authorization: Bearer <token>", compared in constant time. */
export function collectorAuthorized(request: Request) {
  const token = String(vars().FB_LEADS_INGEST_TOKEN ?? "");
  const given = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1]?.trim() ?? "";
  return Boolean(given) && constantTimeEqual(given, token);
}

let ready: Promise<unknown> | null = null;
/** Same tables as drizzle/0120_fb_leads.sql (Workers Builds does not apply migrations). */
export function ensureLeadTables() {
  return (ready ??= (async () => {
    for (const sql of [
      "CREATE TABLE IF NOT EXISTS fb_leads (id TEXT PRIMARY KEY, group_key TEXT NOT NULL, group_name TEXT NOT NULL, post_key TEXT NOT NULL, post_url TEXT NOT NULL, post_text TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('queued','drafting','drafted','sent','posted','skipped','not_lead','failed')), attempts INTEGER NOT NULL DEFAULT 0, reply_type TEXT, reliable INTEGER, comment TEXT, details_html TEXT, keyboard_json TEXT, draft_id TEXT, comment_message_id INTEGER, link_message_id INTEGER, marked_by TEXT, marked_by_id TEXT, marked_at TEXT, drafted_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(group_key, post_key))",
      "CREATE INDEX IF NOT EXISTS fb_leads_status ON fb_leads(status, created_at)",
      "CREATE INDEX IF NOT EXISTS fb_leads_drafted ON fb_leads(drafted_at)",
      "CREATE INDEX IF NOT EXISTS fb_leads_group ON fb_leads(group_key, status)",
    ]) await db().prepare(sql).bind().run();
    // Added later (drizzle/0121_fb_leads_targeting.sql): why a post was skipped, how strong a lead it is, and its
    // text fingerprint (the same question copied into several groups is collected once).
    for (const col of ["skip_reason TEXT", "priority INTEGER NOT NULL DEFAULT 0", "text_hash TEXT", "routed_json TEXT"])
      await db().prepare(`ALTER TABLE fb_leads ADD COLUMN ${col}`).bind().run().catch(() => undefined);
    // Added later (drizzle/0123_fb_leads_reply_queue.sql): when the extension's reply queue opened this lead in a tab.
    // Who approved "Post to Facebook" in Telegram, and when (same file).
    // And the ส่ง Comment message under the lead while its comment waits in Chrome (drizzle/0124_fb_leads_send_from_telegram.sql).
    for (const col of ["reply_claimed_at TEXT", "post_approved_by TEXT", "post_approved_at TEXT", "ready_message_id INTEGER", "hand_reason TEXT"])
      await db().prepare(`ALTER TABLE fb_leads ADD COLUMN ${col}`).bind().run().catch(() => undefined);
    // Added later (drizzle/0157_fb_leads_comment_telemetry.sql): closed-loop comment telemetry (zero PII).
    for (const col of ["comment_archetype TEXT", "comment_has_price INTEGER NOT NULL DEFAULT 0", "comment_word_count INTEGER NOT NULL DEFAULT 0", "price_guard_hit INTEGER NOT NULL DEFAULT 0"])
      await db().prepare(`ALTER TABLE fb_leads ADD COLUMN ${col}`).bind().run().catch(() => undefined);
    // Added later (drizzle/0158_fb_leads_psychology_theory.sql): multi-theory tracking & selection mode (zero PII).
    for (const col of ["psychology_theory TEXT", "selection_mode TEXT"])
      await db().prepare(`ALTER TABLE fb_leads ADD COLUMN ${col}`).bind().run().catch(() => undefined);
    for (const sql of [
      "CREATE INDEX IF NOT EXISTS fb_leads_queue ON fb_leads(status, priority, created_at)",
      "CREATE INDEX IF NOT EXISTS fb_leads_text ON fb_leads(text_hash, created_at)",
      "CREATE INDEX IF NOT EXISTS fb_leads_marked ON fb_leads(status, marked_at)",
      "CREATE INDEX IF NOT EXISTS fb_leads_group_created ON fb_leads(group_key, created_at)",
      "CREATE INDEX IF NOT EXISTS fb_leads_archetype_status ON fb_leads(comment_archetype, status)",
      "CREATE INDEX IF NOT EXISTS fb_leads_theory_status ON fb_leads(psychology_theory, status)",
      "CREATE INDEX IF NOT EXISTS fb_leads_group_theory ON fb_leads(group_key, psychology_theory, status)",
      // Added later (drizzle/0152_fb_leads_followups.sql): traveler replies detected under Waydidi comments (zero PII).
      "CREATE TABLE IF NOT EXISTS fb_lead_followups (id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id TEXT NOT NULL, reply_hash TEXT NOT NULL, reply_snippet TEXT NOT NULL, telegram_message_id INTEGER, created_at TEXT NOT NULL, UNIQUE(lead_id, reply_hash))",
      "CREATE INDEX IF NOT EXISTS fb_lead_followups_lead ON fb_lead_followups(lead_id, created_at)",
      "CREATE INDEX IF NOT EXISTS fb_lead_followups_created ON fb_lead_followups(created_at)",
      // Added later (drizzle/0154_fb_leads_remote_commands.sql): Telegram remote control commands & Chrome heartbeats (zero PII).
      "CREATE TABLE IF NOT EXISTS fb_leads_remote_commands (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('collect_next','collect_group','reply_start','reply_stop')), group_key TEXT, chat_id TEXT NOT NULL, reply_message_id INTEGER, status_message_id INTEGER, requested_by TEXT NOT NULL, requested_by_id TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','claimed','completed','failed','expired')), client_id TEXT, result_json TEXT, expires_at TEXT NOT NULL, claimed_at TEXT, completed_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
      "CREATE INDEX IF NOT EXISTS fb_leads_rc_status_exp ON fb_leads_remote_commands(status, expires_at, created_at)",
      "CREATE INDEX IF NOT EXISTS fb_leads_rc_kind_status ON fb_leads_remote_commands(kind, status, created_at)",
      "CREATE INDEX IF NOT EXISTS fb_leads_rc_created ON fb_leads_remote_commands(created_at)",
      "CREATE TABLE IF NOT EXISTS fb_leads_remote_clients (client_id TEXT PRIMARY KEY, last_seen_at TEXT NOT NULL, active_state TEXT NOT NULL CHECK(active_state IN ('idle','collecting','replying','followup','paused')), active_command_id TEXT, collect_runs_today INTEGER NOT NULL DEFAULT 0, collect_groups_enabled INTEGER NOT NULL DEFAULT 0, reply_active INTEGER NOT NULL DEFAULT 0, reply_mode TEXT NOT NULL DEFAULT 'telegram' CHECK(reply_mode IN ('telegram','direct')), updated_at TEXT NOT NULL)",
      "CREATE INDEX IF NOT EXISTS fb_leads_clients_seen ON fb_leads_remote_clients(last_seen_at)",
      // Added later (drizzle/0155_fb_leads_remote_settings.sql): singleton /collect_switch settings (zero PII, never purged).
      "CREATE TABLE IF NOT EXISTS fb_leads_remote_settings (id INTEGER PRIMARY KEY CHECK(id = 1), collect_auto_switch INTEGER NOT NULL DEFAULT 0 CHECK(collect_auto_switch IN (0, 1)), collect_target INTEGER NOT NULL DEFAULT 50 CHECK(collect_target BETWEEN 5 AND 100), revision INTEGER NOT NULL DEFAULT 0, updated_by TEXT, updated_at TEXT NOT NULL)",
    ])
      await db().prepare(sql).bind().run();
    for (const col of ["collect_auto_switch INTEGER", "collect_target INTEGER", "settings_revision INTEGER NOT NULL DEFAULT 0"])
      await db().prepare(`ALTER TABLE fb_leads_remote_clients ADD COLUMN ${col}`).bind().run().catch(() => undefined);
    await cleanupQueuedSignoffs().catch(() => undefined);
  })().catch((e) => { ready = null; throw e; }));
}

/**
 * Idempotently strips promotional Waydidi Travel info signoffs from currently queued ('drafted'/'sent') comments in D1.
 * Leaves posted/skipped/not_lead rows and real sales CTAs (WhatsApp/phone/waydidi.com) untouched.
 */
export async function cleanupQueuedSignoffs(now = new Date()) {
  const { results } = await db()
    .prepare("SELECT id, comment FROM fb_leads WHERE status IN ('drafted','sent') AND comment LIKE '%Waydidi%' LIMIT 500")
    .bind()
    .all<{ id: string; comment: string }>();
  const at = now.toISOString();
  let cleaned = 0;
  for (const row of results) {
    const next = stripPromotionalSignoff(row.comment);
    if (!next || next === row.comment) continue;
    const res = await db()
      .prepare("UPDATE fb_leads SET comment=?,comment_word_count=?,updated_at=? WHERE id=? AND status IN ('drafted','sent')")
      .bind(next, countWords(next), at, row.id)
      .run();
    cleaned += res.meta.changes;
  }
  return { scanned: results.length, cleaned };
}

/** One short id per group post (fits Telegram's 64-byte button data), the same every time the post is sent in. */
export async function leadId(groupKey: string, postKey: string) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${groupKey}/${postKey}`)));
  return [...hash.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Queues posts; a post already sent in (same group and post) is ignored, so collectors may send the same post again.
 * A post that failed is queued again when it is sent in again. A post that asks or needs nothing (photos, chat), an
 * advert or promotion, or a search for a long stay (a month or more) is stored as "not a lead" at once, with no AI
 * cost and no message (lib/fb-leads-rules → screenPost).
 */
/** The sorter answer stored when the post arrived, or none (then drafting sorts it). Written by queueLeads only. */
function storedRouted(json: string | null | undefined): Routed | undefined {
  if (!json) return undefined;
  try { const r = JSON.parse(json) as Routed; return r && typeof r.topic === "string" && typeof r.replyType === "string" ? r : undefined; } catch { return undefined; }
}

type Sorter = (text: string, groupName: string) => Promise<{ routed: Routed; skipReason: string }>;
const SORT_AT_ONCE = 4;

/** The AI sorter for arriving posts, while the assistant is on and this month's budget allows; otherwise none. */
async function arrivalSorter(): Promise<Sorter | null> {
  if (!postHelperOn()) return null;
  const usage = await assistantUsage();
  return usage.usd + 0.05 < usage.capUsd ? (text, groupName) => sortForLead(text, groupName) : null;
}

/**
 * Queues posts; a post already sent in (same group and post) is ignored, so collectors may send the same post again.
 * A post that failed is queued again when it is sent in again. Each new post is checked, in order:
 * 1. free: what the extension saw on the page, the word rules (lib/fb-leads-rules → screenPost), a copy from another group;
 * 2. the AI sorter (about US$0.0003), straight away, so the collector learns at once how many real leads it found and
 *    a Collect run counts only those. Its answer is stored and reused when drafting. If it fails or the budget is
 *    reached, the post stays queued and is sorted at drafting time instead.
 * A skipped post is stored as "not a lead" with its reason, and gets no message.
 */
export async function queueLeads(posts: IncomingPost[], now = new Date(), deps: { sort?: Sorter | null } = {}) {
  await ensureLeadTables();
  const at = now.toISOString(), since = new Date(now.getTime() - CROSS_POST_DAYS * 86_400_000).toISOString();
  type Checked = { p: IncomingPost; id: string; hash: string; reason: string | null; routed: Routed | null };
  const withId = await Promise.all(posts.map(async (p) => ({ p, id: await leadId(p.groupKey, p.postKey) })));
  const existingById = new Map<string, { status: string; skipReason: string | null }>();
  const uniqueIds = [...new Set(withId.map((x) => x.id))];
  for (let i = 0; i < uniqueIds.length; i += 80) {
    const chunk = uniqueIds.slice(i, i + 80);
    const { results } = await db().prepare(`SELECT id, status, skip_reason FROM fb_leads WHERE id IN (${chunk.map(() => "?").join(",")})`).bind(...chunk).all<{ id: string; status: string; skip_reason: string | null }>();
    for (const row of results) existingById.set(row.id, { status: row.status, skipReason: row.skip_reason });
  }
  const fresh: Checked[] = [];
  const seenInBatch = new Set<string>();
  for (const { p, id } of withId) {
    if (seenInBatch.has(id)) continue;
    seenInBatch.add(id);
    const existing = existingById.get(id);
    const promotable = existing?.status === "not_lead" && existing.skipReason === "few_comments" && !p.skip;
    if (existing && existing.status !== "failed" && !promotable) continue; // already here: no AI, counted as a duplicate
    const screen = screenPost(p.text), hash = await textHash(p.text);
    let reason: string | null = p.skip ?? (screen.queue ? null : screen.reason);
    if (!reason && await db().prepare("SELECT 1 AS x FROM fb_leads WHERE text_hash=? AND group_key<>? AND created_at>=? LIMIT 1").bind(hash, p.groupKey, since).first()) reason = "cross_posted";
    fresh.push({ p, id, hash, reason, routed: null });
  }

  const toSort = fresh.filter((c) => !c.reason);
  const sort = toSort.length ? (deps.sort !== undefined ? deps.sort : await arrivalSorter()) : null;
  for (let i = 0; sort && i < toSort.length; i += SORT_AT_ONCE) {
    await Promise.all(toSort.slice(i, i + SORT_AT_ONCE).map(async (c) => {
      try { const s = await sort(c.p.text, c.p.groupName); c.routed = s.routed; if (s.skipReason) c.reason = s.skipReason; }
      catch (error) { console.error("fb lead sort failed", error instanceof Error ? error.message : "unknown"); } // sorted at drafting instead
    }));
  }

  let accepted = 0, skipped = 0;
  for (const c of fresh) {
    const p = c.p, routedJson = c.routed ? JSON.stringify(c.routed) : null;
    const res = await db().prepare("INSERT OR IGNORE INTO fb_leads(id,group_key,group_name,post_key,post_url,post_text,status,skip_reason,priority,text_hash,routed_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(group_key,post_key) DO UPDATE SET status=excluded.status,skip_reason=excluded.skip_reason,priority=excluded.priority,text_hash=excluded.text_hash,routed_json=excluded.routed_json,attempts=0,post_text=excluded.post_text,group_name=excluded.group_name,updated_at=excluded.updated_at WHERE fb_leads.status='failed' OR (fb_leads.status='not_lead' AND fb_leads.skip_reason='few_comments' AND (excluded.skip_reason IS NULL OR excluded.skip_reason<>'few_comments'))")
      .bind(c.id, p.groupKey, p.groupName, p.postKey, p.url, p.text, c.reason ? "not_lead" : "queued", c.reason, c.reason ? 0 : leadPriority(p.text), c.hash, routedJson, at, at).run();
    accepted += res.meta.changes;
    if (res.meta.changes && c.reason) skipped++;
  }
  return { accepted, duplicates: posts.length - accepted, skipped };
}
const CROSS_POST_DAYS = 7;
const sha256Hex = async (text: string, bytes = 12) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].slice(0, bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
const textHash = (text: string) => sha256Hex(normalisedText(text), 12);

type Lead = { id: string; group_key: string; group_name: string; post_url: string; post_text: string; routed_json?: string | null; status: string; attempts: number; priority?: number | null; reply_type?: string | null; skip_reason?: string | null; reliable: number | null; comment: string | null; details_html: string | null; keyboard_json: string | null; draft_id?: string | null; comment_archetype?: string | null; psychology_theory?: string | null; selection_mode?: string | null; comment_message_id: number | null; link_message_id: number | null; marked_by: string | null; marked_at: string | null; post_approved_by?: string | null; post_approved_at?: string | null; ready_message_id?: number | null; reply_claimed_at?: string | null };
const COLS = "id,group_key,group_name,post_url,post_text,routed_json,status,attempts,priority,reply_type,skip_reason,reliable,comment,details_html,keyboard_json,draft_id,comment_archetype,psychology_theory,selection_mode,comment_message_id,link_message_id,marked_by,marked_at,post_approved_by,post_approved_at,ready_message_id,reply_claimed_at";
const getLead = (id: string) => db().prepare(`SELECT ${COLS} FROM fb_leads WHERE id=?`).bind(id).first<Lead>();
const isLeadHot = (lead: Lead) => isHotLead({ priority: lead.priority, replyType: lead.reply_type, postText: lead.post_text, skipReason: lead.skip_reason });

const STATUS_LINE = { posted: "✅ Posted", skipped: "⏭ Skipped" } as const;
/**
 * The second message, kept short (owner's choice): the group, the post link and "Check before posting · <type>".
 * One more line only when it matters: why it is not ready to post, or who marked it Posted / Skipped.
 * The full checks (sources, dates) stay stored in details_html; they are not shown.
 */
function linkMessage(lead: Lead) {
  const paragraphs = (lead.details_html ?? "").split("\n\n");
  const type = paragraphs.find((p) => p.startsWith("<b>Check before posting</b>")) ?? "<b>Check before posting</b>";
  const notReady = lead.reliable === 0 ? paragraphs.find((p) => p.startsWith("⚠️ Not ready to post:"))?.split(". ")[0] ?? "⚠️ Not ready to post" : "";
  const lines = [type, ...(notReady ? [notReady] : [])];
  if (lead.marked_by && (lead.status === "posted" || lead.status === "skipped")) lines.push(`<b>${STATUS_LINE[lead.status]}</b> by ${esc(lead.marked_by)} · ${esc(thaiStamp(new Date(lead.marked_at ?? Date.now())))}`);
  else if (lead.status === "sent" && lead.post_approved_at && lead.post_approved_by) lines.push(`✅ <b>อนุมัติรอส่ง</b> โดย ${esc(lead.post_approved_by)} · ${esc(thaiStamp(new Date(lead.post_approved_at)))}`);
  const hotPrefix = isLeadHot(lead) ? `⚡ <b>HOT LEAD</b> · ${esc(hotLeadTag(lead.post_text))}\n` : "";
  return `${hotPrefix}📌 <b>${esc(lead.group_name)}</b>\n${esc(lead.post_url)}\n\n${lines.join("\n")}`;
}
/** Only two buttons, without emoji (owner's choice); once someone taps one, the buttons are removed. */
/**
 * Only two buttons normally (owner's choice: no Open post, Search again or Wrong or outdated). One exception: when
 * this question has come up often enough that draftForPost already offers "Save as knowledge" (so the next repeat,
 * from a lead or from /c, skips the search), that single button is kept too — without it, a question that only ever
 * arrives as automatic leads could never be saved, and the owner would have to paste it into /c by hand to save it.
 */
function linkKeyboard(lead: Lead): InlineKeyboard {
  if (lead.status !== "sent") return [];
  const rows: InlineKeyboard = [];
  if (autoPostOn() && lead.reliable !== 0) {
    if (!lead.post_approved_at) {
      rows.push([{ text: "✅ อนุมัติส่ง", callback_data: `fl_pre:${lead.id}` }, { text: "Skip", callback_data: `fl_skip:${lead.id}` }]);
    } else {
      rows.push([{ text: "ยกเลิกอนุมัติ", callback_data: `fl_unpre:${lead.id}` }, { text: "Skip", callback_data: `fl_skip:${lead.id}` }]);
    }
    rows.push([{ text: "Posted", callback_data: `fl_posted:${lead.id}` }, { text: "Open in Chrome", url: replyTabUrl(lead.post_url, lead.id) }]);
  } else {
    rows.push([{ text: "Posted", callback_data: `fl_posted:${lead.id}` }, { text: "Skip", callback_data: `fl_skip:${lead.id}` }]);
    // With the reply queue on, one more button opens the post in the browser that has the extension, which puts the
    // comment in Facebook's comment box for a person to check and post. Only for drafts that are ready to post.
    if (replyQueueOn() && lead.reliable !== 0) rows.push([{ text: "Open in Chrome", url: replyTabUrl(lead.post_url, lead.id) }]);
  }
  if (!lead.post_approved_at) {
    rows.push([{ text: "🎲 Try another angle", callback_data: `fl_angle:${lead.id}` }]);
  }
  const saveRow = (JSON.parse(lead.keyboard_json ?? "[]") as InlineKeyboard).find((row) => row.some((b) => (b.callback_data ?? "").startsWith("ph_save:")));
  if (saveRow) rows.push(saveRow.map((b) => ({ ...b, text: b.text.replace(/^💾\s*/, "") }))); // no emoji, to match Posted/Skip
  return rows;
}

type Deps = { draft?: (text: string, options: DraftOptions) => Promise<Draft>; send?: (chatId: string, text: string, keyboard?: InlineKeyboard, replyTo?: number, quote?: string, opts?: { silent?: boolean }) => Promise<TelegramMessage>; now?: () => Date };

/**
 * Sends a drafted lead: message 1 is the comment alone (always silent), message 2 the link and checks (audible for
 * hot leads, optionally muted for normal leads via FB_LEADS_SILENT_NORMAL=true). Each message id is saved as soon
 * as it is sent, so a retry after a Telegram error never sends the same message twice.
 */
async function deliver(id: string, deps: Deps) {
  const send = deps.send ?? sendTo, chat = telegramCommentChatId(), now = () => (deps.now ?? (() => new Date()))().toISOString();
  let lead = await getLead(id);
  if (!lead || lead.status !== "drafted") return false;
  if (!lead.comment_message_id) {
    const m = await send(chat, esc(lead.comment ?? ""), undefined, undefined, undefined, { silent: true });
    await db().prepare("UPDATE fb_leads SET comment_message_id=?,updated_at=? WHERE id=? AND comment_message_id IS NULL").bind(m.message_id, now(), id).run();
  }
  lead = { ...lead, status: "sent" };
  const silentLink = !isLeadHot(lead) && silentNormalLeads(vars());
  const m = await send(chat, linkMessage(lead), linkKeyboard(lead), undefined, undefined, silentLink ? { silent: true } : undefined);
  await db().prepare("UPDATE fb_leads SET link_message_id=?,status='sent',updated_at=? WHERE id=? AND status='drafted'").bind(m.message_id, now(), id).run();
  return true;
}

type RawTheoryStatRow = { theory: string | null; posted: number; followups: number };

function toTheoryStatsMap(rows: RawTheoryStatRow[]): TheoryStatsMap {
  const map: TheoryStatsMap = {};
  for (const r of rows) {
    if (isPsychologyTheory(r.theory)) {
      map[r.theory] = { posted: Number(r.posted) || 0, followups: Number(r.followups) || 0 };
    }
  }
  return map;
}

/** Reads per-theory posted & distinct-lead followup stats for Phase 3 winner weighting (group + global). */
async function readTheoryStats(groupKey: string): Promise<{ groupStats: TheoryStatsMap; globalStats: TheoryStatsMap }> {
  const baseJoin = `
    FROM fb_leads l
    LEFT JOIN (SELECT lead_id, COUNT(*) AS hits FROM fb_lead_followups GROUP BY lead_id) f ON f.lead_id = l.id
    WHERE l.status = 'posted' AND l.psychology_theory IS NOT NULL AND l.psychology_theory <> ''
  `;
  const select = `SELECT l.psychology_theory AS theory, COUNT(*) AS posted, SUM(CASE WHEN COALESCE(f.hits, 0) > 0 THEN 1 ELSE 0 END) AS followups`;
  const [groupRes, globalRes] = await Promise.all([
    db().prepare(`${select} ${baseJoin} AND l.group_key=? GROUP BY l.psychology_theory`).bind(groupKey).all<RawTheoryStatRow>(),
    db().prepare(`${select} ${baseJoin} GROUP BY l.psychology_theory`).bind().all<RawTheoryStatRow>(),
  ]);
  return {
    groupStats: toTheoryStatsMap(groupRes.results),
    globalStats: toTheoryStatsMap(globalRes.results),
  };
}

/** Drafts one claimed lead and stores the result. A social post is closed as "not a lead" without a message. */
async function draftLead(lead: Lead, deps: Deps) {
  // Social posts stop after sorting, non-time-sensitive booking requests skip web search, and time-sensitive / info /
  // adjacent leads get up to 2 web searches.
  // "No agents, please" posts get a helpful comment with no sales pitch.
  // The group the post came from: the comment answers for its place (a Koh Chang group gets Koh Chang answers).
  // The group's latest comments, archetypes & theories, so closings and 2D (Theory x Archetype) rotate per group.
  const [{ results: recent }, { groupStats, globalStats }] = await Promise.all([
    db().prepare("SELECT comment, comment_archetype, psychology_theory FROM fb_leads WHERE group_key=? AND id<>? AND comment IS NOT NULL AND comment<>'' ORDER BY created_at DESC LIMIT 30")
      .bind(lead.group_key, lead.id).all<{ comment: string; comment_archetype: string | null; psychology_theory: string | null }>(),
    readTheoryStats(lead.group_key),
  ]);
  const routed = storedRouted(lead.routed_json);
  const options: DraftOptions = {
    leadsOnly: true,
    maxSearches: 2,
    noSearchForBookings: true,
    noSalesPitch: noSalesPitch(lead.post_text),
    groupKey: lead.group_key,
    groupName: lead.group_name,
    routed,
    recentComments: recent.map((r) => r.comment),
    recentArchetypes: recent.map((r) => r.comment_archetype).filter((a): a is string => Boolean(a)),
    recentTheories: recent.map((r) => r.psychology_theory).filter((t): t is string => Boolean(t)),
    recentPairs: recent.map((r) => ({ theory: r.psychology_theory, archetype: r.comment_archetype })),
    groupTheoryStats: groupStats,
    globalTheoryStats: globalStats,
  };
  const draft = await (deps.draft ?? ((text: string, o: DraftOptions) => draftForPost(text, {}, o)))(lead.post_text, options);
  const at = (deps.now ?? (() => new Date()))().toISOString();
  // The AI sorter's verdict (chat, an advert, news, a giveaway, bait, a meme, spam, not Thailand) gets no message.
  const skip = draft.skipReason || (draft.advert ? "advert" : !isLead(draft.replyType) ? "chat" : "");
  if (skip) {
    await db().prepare("UPDATE fb_leads SET status='not_lead',skip_reason=?,reply_type=?,draft_id=?,updated_at=? WHERE id=? AND status='drafting'").bind(skip, skip === "advert" ? "advert" : draft.replyType, draft.id, at, lead.id).run();
    return false;
  }
  const check = reliability({ ...draft, timeSensitive: draft.timeSensitive ?? routed?.timeSensitive });
  const commentText = draft.parts[0] ? unescapeHtml(draft.parts[0]) : "";
  const wordCount = typeof draft.wordCount === "number" ? draft.wordCount : countWords(commentText);
  const hasPrice = draft.hasPrice ? 1 : 0;
  const priceGuardHit = draft.priceGuardTriggered || (draft.unverifiedPrices && draft.unverifiedPrices.length > 0) ? 1 : 0;
  const details = `${check.reliable ? "" : `⚠️ Not ready to post: ${esc(check.reason)}. Check the facts yourself or tap Search again.\n\n`}${draft.parts.slice(1).join("\n\n")}`;
  await db().prepare("UPDATE fb_leads SET status='drafted',reply_type=?,reliable=?,comment=?,details_html=?,keyboard_json=?,draft_id=?,comment_archetype=?,psychology_theory=?,selection_mode=?,comment_has_price=?,comment_word_count=?,price_guard_hit=?,updated_at=? WHERE id=? AND status='drafting'")
    .bind(draft.replyType, check.reliable ? 1 : 0, commentText, details, JSON.stringify(draft.keyboard), draft.id, draft.archetype ?? null, draft.psychologyTheory ?? null, draft.selectionMode ?? null, hasPrice, wordCount, priceGuardHit, at, lead.id).run();
  return true;
}
const unescapeHtml = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&");

/**
 * Cron (every minute): sends drafts not yet delivered, then drafts a few queued posts within the daily limit
 * (FB_LEADS_DAILY_LIMIT) and the assistant's monthly budget. A draft that keeps failing is marked failed.
 */
export async function processLeads(deps: Deps & { batch?: number } = {}) {
  if (!fbLeadsOn()) return { drafted: 0, sent: 0 };
  await ensureLeadTables();
  const now = (deps.now ?? (() => new Date()))(), at = now.toISOString();
  // A draft that stopped half-way (the Worker was stopped) goes back to the queue, or fails after 3 tries.
  const stuck = new Date(now.getTime() - DRAFTING_TIMEOUT_MIN * 60_000).toISOString();
  await db().prepare("UPDATE fb_leads SET status=CASE WHEN attempts>=? THEN 'failed' ELSE 'queued' END,updated_at=? WHERE status='drafting' AND updated_at<?").bind(MAX_ATTEMPTS, at, stuck).run();

  let sent = 0, drafted = 0;
  const { results: waiting } = await db().prepare("SELECT id FROM fb_leads WHERE status='drafted' ORDER BY priority DESC, created_at LIMIT 5").bind().all<{ id: string }>();
  for (const w of waiting) {
    try { if (await deliver(w.id, deps)) sent++; } catch (error) { console.error("fb lead delivery failed", error instanceof Error ? error.message : "unknown"); return { drafted, sent }; }
  }

  if (!postHelperOn() && !deps.draft) return { drafted, sent };
  if (!deps.draft) { const usage = await assistantUsage(); if (usage.usd + 0.05 >= usage.capUsd) return { drafted, sent }; }
  const limit = dailyLimit(vars().FB_LEADS_DAILY_LIMIT), dayStart = thaiDayStart(now);
  const { results: queued } = await db().prepare(`SELECT ${COLS} FROM fb_leads WHERE status='queued' ORDER BY priority DESC, created_at, rowid LIMIT ?`).bind(deps.batch ?? 3).all<Lead>();
  for (const lead of queued) {
    // The claim and the daily limit are one statement, so two runs at once cannot pass the limit or draft a post twice.
    const claim = await db().prepare("UPDATE fb_leads SET status='drafting',attempts=attempts+1,drafted_at=?,updated_at=? WHERE id=? AND status='queued' AND (SELECT COUNT(*) FROM fb_leads WHERE drafted_at>=?)<?")
      .bind(at, at, lead.id, dayStart, limit).run();
    if (!claim.meta.changes) break;
    try {
      if (await draftLead(lead, deps)) { drafted++; if (await deliver(lead.id, deps)) sent++; }
    } catch (error) {
      // A failed draft goes back to the queue (failed after 3 tries); a failed send stays "drafted" and is sent next run.
      const budget = error instanceof Error && error.message === "ASSISTANT_BUDGET_REACHED";
      const failure = assistantFailure(error);
      console.error("fb lead draft failed", budget ? "budget" : failure.code, safeFailureLogDetail(error));
      const left = await db().prepare("UPDATE fb_leads SET status=CASE WHEN attempts>=? THEN 'failed' ELSE 'queued' END,updated_at=? WHERE id=? AND status='drafting' RETURNING status").bind(MAX_ATTEMPTS, at, lead.id).first<{ status: string }>();
      // After the last try the team is told why (never the post text), so a broken key or an empty account is noticed.
      if (left?.status === "failed") await (deps.send ?? sendTo)(telegramCommentChatId(), `⚠️ Couldn't draft a comment for a post in <b>${esc(lead.group_name)}</b>: ${esc(budget ? "the assistant has reached this month's spending limit." : failure.reason)}
${esc(lead.post_url)}
Send the post in again to retry.`).catch(() => undefined);
    }
  }
  return { drafted, sent };
}

/**
 * Marks a lead Posted or Skipped. The first mark wins (guarded WHERE status='sent'), so a Telegram tap and the
 * extension at the same moment cannot both count; the Telegram link message is updated to show who marked it.
 */
async function markLead(action: LeadAction, id: string, who: { name: string; telegramUserId: string }, at: Date, edit: { chatId?: string; messageId?: number } = {}) {
  const res = await db().prepare(
    action === "skipped"
      ? "UPDATE fb_leads SET status=?,marked_by=?,marked_by_id=?,marked_at=?,reply_claimed_at=NULL,post_approved_by=NULL,post_approved_at=NULL,updated_at=? WHERE id=? AND status='sent'"
      : "UPDATE fb_leads SET status=?,marked_by=?,marked_by_id=?,marked_at=?,reply_claimed_at=NULL,updated_at=? WHERE id=? AND status='sent'",
  )
    .bind(action, who.name.slice(0, 80), who.telegramUserId, at.toISOString(), at.toISOString(), id).run();
  const lead = await getLead(id);
  const target = lead?.link_message_id ?? edit.messageId;
  if (res.meta.changes && lead && target) await editIn(edit.chatId ?? telegramCommentChatId(), target, linkMessage(lead), linkKeyboard(lead)).catch(() => undefined);
  // A ส่ง Comment message under the lead shows the result too and loses its buttons.
  if (res.meta.changes && lead) await showReady(lead, action === "posted" ? "posted" : "skipped");
  return { changed: res.meta.changes > 0, lead };
}

/** Posted / Skip under a lead. A later tap is told who marked it. The webhook checks the chat and the person first. */
export async function handleLeadCallback(action: LeadAction, id: string, who: { name: string; telegramUserId: string }, queryId: string, chatId: string, messageId: number | undefined, at = new Date()) {
  await ensureLeadTables();
  const { changed, lead } = await markLead(action, id, who, at, { chatId, messageId });
  if (!lead) return answerCallback(queryId, "This lead was not found.", true);
  if (!changed) return answerCallback(queryId, lead.marked_by ? `Already marked ${lead.status} by ${lead.marked_by}.` : "This lead can't be marked now.", true);
  await answerCallback(queryId, action === "posted" ? "Marked as posted. Thank you!" : "Skipped.");
}

/** Seconds Chrome waits after approval before it presses send. */
export const SEND_DELAY_SECONDS = 4;
type ReadyState = "waiting" | "approved" | "posted" | "skipped" | "failed" | "closed" | "hand_qr";
/**
 * The message under a lead while its comment waits in Chrome (send from Telegram, FB_LEADS_AUTO_POST_ENABLED). Staff
 * text, so in Thai. Only the waiting message has buttons: ส่ง Comment and ข้าม.
 */
function readyMessage(lead: Lead, state: ReadyState): { text: string; keyboard: InlineKeyboard } {
  const where = `${esc(lead.group_name)}\n${esc(lead.post_url)}`;
  const hotPrefix = isLeadHot(lead) ? "⚡ <b>HOT LEAD</b> · " : "";
  const text = {
    waiting: `${hotPrefix}📝 <b>วางคอมเมนต์ใน Chrome แล้ว รอส่ง</b> · ${where}\n\n${esc(lead.comment ?? "")}\n\nกด <b>ส่ง Comment</b> แล้ว Chrome จะส่งใน ${SEND_DELAY_SECONDS} วินาที`,
    approved: `⏳ <b>${esc(lead.post_approved_by ?? "")} กดส่งแล้ว</b> · Chrome จะส่งใน ${SEND_DELAY_SECONDS} วินาที · ${where}`,
    posted: `✅ <b>โพสต์บน Facebook แล้ว</b> จาก Chrome · ${where}`,
    skipped: `⏭ <b>ข้ามแล้ว</b> · ${where}`,
    failed: `⚠️ <b>Chrome ส่งคอมเมนต์ไม่ได้</b> กรุณาโพสต์เอง · ${where}`,
    closed: `⏹ <b>ปิดแท็บแล้ว ยังไม่ได้ส่ง</b> ลีดกลับเข้าคิว · ${where}`,
    hand_qr: `⚠️ <b>แนบรูป QR ใน Chrome ไม่ได้</b> Chrome จะไม่ส่งเอง · ${where}\n\nคอมเมนต์อยู่ในช่องคอมเมนต์ใน Chrome แล้ว กรุณาแนบรูป QR เองแล้วกดโพสต์บน Facebook`,
  }[state];
  const keyboard: InlineKeyboard = state === "waiting" ? [[{ text: "ส่ง Comment", callback_data: `fl_go:${lead.id}` }, { text: "ข้าม", callback_data: `fl_skip:${lead.id}` }]] : [];
  return { text, keyboard };
}
async function showReady(lead: Lead, state: ReadyState) {
  if (!lead.ready_message_id) return;
  const m = readyMessage(lead, state);
  await editIn(telegramCommentChatId(), lead.ready_message_id, m.text, m.keyboard).catch(() => undefined);
}

/**
 * ส่ง Comment under a comment waiting in Chrome (off until FB_LEADS_AUTO_POST_ENABLED=true): a team member approves
 * it and Chrome presses send SEND_DELAY_SECONDS later. Team members only (the webhook passes isTeam); the first tap
 * wins; only while the comment is really waiting in an open tab.
 */
export async function handleLeadApprove(id: string, who: { name: string; telegramUserId: string; isTeam: boolean }, queryId: string, chatId: string, messageId: number | undefined, at = new Date()) {
  if (!autoPostOn()) return answerCallback(queryId, "การส่งจาก Telegram ปิดอยู่", true);
  if (!who.isTeam) return answerCallback(queryId, `เฉพาะทีม Waydidi เท่านั้นที่กดส่งได้ ขอให้เจ้าของเพิ่ม Telegram ID ของคุณ: ${who.telegramUserId}`, true);
  await ensureLeadTables();
  const lapsed = new Date(at.getTime() - REPLY_CLAIM_MIN * 60_000).toISOString();
  const res = await db().prepare("UPDATE fb_leads SET post_approved_by=?,post_approved_at=?,updated_at=? WHERE id=? AND status='sent' AND ready_message_id IS NOT NULL AND hand_reason IS NULL AND reply_claimed_at>=? AND post_approved_at IS NULL")
    .bind(who.name.slice(0, 80), at.toISOString(), at.toISOString(), id, lapsed).run();
  const lead = await getLead(id);
  if (!lead) return answerCallback(queryId, "ไม่พบลีดนี้", true);
  if (!res.meta.changes) return answerCallback(queryId, lead.post_approved_by ? `${lead.post_approved_by} กดส่งไปแล้ว` : "ตอนนี้ส่งลีดนี้ไม่ได้ (แท็บใน Chrome ปิดไปแล้ว หรือมีคนกดไปแล้ว)", true);
  await answerCallback(queryId, `กดส่งแล้ว Chrome จะส่งใน ${SEND_DELAY_SECONDS} วินาที`);
  const m = readyMessage(lead, "approved"), target = lead.ready_message_id ?? messageId;
  if (target) await editIn(chatId, target, m.text, m.keyboard).catch(() => undefined);
}

/**
 * Batch pre-approve directly on the lead card in Telegram (FB_LEADS_AUTO_POST_ENABLED): team members only, first tap
 * wins. Chrome prioritizes pre-approved leads and sends them automatically after SEND_DELAY_SECONDS once ready.
 */
export async function handleLeadPreApprove(id: string, who: { name: string; telegramUserId: string; isTeam: boolean }, queryId: string, chatId: string, messageId: number | undefined, at = new Date()) {
  if (!autoPostOn()) return answerCallback(queryId, "การส่งจาก Telegram ปิดอยู่", true);
  if (!who.isTeam) return answerCallback(queryId, `เฉพาะทีม Waydidi เท่านั้นที่อนุมัติส่งได้ ขอให้เจ้าของเพิ่ม Telegram ID ของคุณ: ${who.telegramUserId}`, true);
  await ensureLeadTables();
  const res = await db().prepare("UPDATE fb_leads SET post_approved_by=?,post_approved_at=?,updated_at=? WHERE id=? AND status='sent' AND reliable=1 AND hand_reason IS NULL AND post_approved_at IS NULL")
    .bind(who.name.slice(0, 80), at.toISOString(), at.toISOString(), id).run();
  const lead = await getLead(id);
  if (!lead) return answerCallback(queryId, "ไม่พบลีดนี้", true);
  if (!res.meta.changes) {
    return answerCallback(queryId, lead.post_approved_by ? `${lead.post_approved_by} อนุมัติไปแล้ว` : "ตอนนี้อนุมัติลีดนี้ไม่ได้", true);
  }
  await answerCallback(queryId, "อนุมัติแล้ว เข้าคิวส่งอัตโนมัติใน Chrome");
  const target = lead.link_message_id ?? messageId;
  if (target) await editIn(chatId, target, linkMessage(lead), linkKeyboard(lead)).catch(() => undefined);
  // If the tab is already open waiting, update the waiting message so Chrome picks it up immediately.
  const lapsed = new Date(at.getTime() - REPLY_CLAIM_MIN * 60_000).toISOString();
  if (lead.ready_message_id && lead.reply_claimed_at && lead.reply_claimed_at >= lapsed) {
    await showReady(lead, "approved");
  }
}

/**
 * Cancel a pre-approval before Chrome claims the lead. Once Chrome has opened the post (reply_claimed_at IS NOT NULL),
 * refuses and tells the user to Skip or close the tab.
 */
export async function handleLeadUnapprove(id: string, who: { name: string; telegramUserId: string; isTeam: boolean }, queryId: string, chatId: string, messageId: number | undefined, at = new Date()) {
  if (!autoPostOn()) return answerCallback(queryId, "การส่งจาก Telegram ปิดอยู่", true);
  if (!who.isTeam) return answerCallback(queryId, `เฉพาะทีม Waydidi เท่านั้นที่ยกเลิกอนุมัติได้ ขอให้เจ้าของเพิ่ม Telegram ID ของคุณ: ${who.telegramUserId}`, true);
  await ensureLeadTables();
  const res = await db().prepare("UPDATE fb_leads SET post_approved_by=NULL,post_approved_at=NULL,updated_at=? WHERE id=? AND status='sent' AND post_approved_at IS NOT NULL AND reply_claimed_at IS NULL")
    .bind(at.toISOString(), id).run();
  const lead = await getLead(id);
  if (!lead) return answerCallback(queryId, "ไม่พบลีดนี้", true);
  if (!res.meta.changes) {
    if (lead.status === "sent" && lead.post_approved_at && lead.reply_claimed_at) {
      return answerCallback(queryId, "Chrome กำลังเปิดโพสต์นี้อยู่แล้ว กรุณากดข้ามหรือปิดแท็บ", true);
    }
    return answerCallback(queryId, "ตอนนี้ยกเลิกการอนุมัติไม่ได้", true);
  }
  await answerCallback(queryId, "ยกเลิกการอนุมัติแล้ว");
  const target = lead.link_message_id ?? messageId;
  if (target) await editIn(chatId, target, linkMessage(lead), linkKeyboard(lead)).catch(() => undefined);
}

/**
 * One-tap "🎲 Try another angle" (`fl_angle:<id>`): re-drafts an unapproved, unclaimed sent lead using a different
 * psychology theory with zero web searches, updating fb_leads and editing both Telegram messages in place.
 */
export async function handleLeadRerollAngle(
  id: string,
  who: { name: string; telegramUserId: string; isTeam: boolean },
  queryId: string,
  chatId: string,
  messageId: number | undefined,
  at = new Date(),
  deps: Deps = {},
) {
  if (!who.isTeam) return answerCallback(queryId, `เฉพาะทีม Waydidi เท่านั้นที่เปลี่ยนมุมมองได้ ขอให้เจ้าของเพิ่ม Telegram ID ของคุณ: ${who.telegramUserId}`, true);
  await ensureLeadTables();
  const lead = await getLead(id);
  if (!lead) return answerCallback(queryId, "ไม่พบลีดนี้", true);
  if (lead.status !== "sent") {
    return answerCallback(queryId, lead.marked_by ? `ลีดนี้ถูกทำเครื่องหมาย ${lead.status} โดย ${lead.marked_by} แล้ว` : "ตอนนี้เปลี่ยนมุมมองลีดนี้ไม่ได้", true);
  }
  if (lead.post_approved_at) {
    return answerCallback(queryId, "ลีดนี้ได้รับอนุมัติรอส่งแล้ว กรุณายกเลิกอนุมัติก่อนเปลี่ยนมุมมอง", true);
  }
  if (lead.reply_claimed_at) {
    return answerCallback(queryId, "Chrome กำลังเปิดโพสต์นี้อยู่แล้ว กรุณาปิดแท็บก่อนเปลี่ยนมุมมอง", true);
  }

  type CachedDraftRow = { routed_json: string; facts_json: string; mode: string; tried_theories_json: string | null };
  const cachedDraft = lead.draft_id
    ? await db().prepare("SELECT routed_json, facts_json, mode, tried_theories_json FROM post_helper_drafts WHERE id=?")
        .bind(lead.draft_id).first<CachedDraftRow>().catch(() => null)
    : null;

  const triedList: PsychologyTheory[] = [];
  if (cachedDraft?.tried_theories_json) {
    try {
      const parsed = JSON.parse(cachedDraft.tried_theories_json) as unknown[];
      if (Array.isArray(parsed)) {
        for (const t of parsed) if (isPsychologyTheory(t) && !triedList.includes(t)) triedList.push(t);
      }
    } catch { /* ignore */ }
  }
  if (isPsychologyTheory(lead.psychology_theory)) {
    const idx = triedList.indexOf(lead.psychology_theory);
    if (idx >= 0) triedList.splice(idx, 1);
    triedList.push(lead.psychology_theory);
  }

  let preloadedFacts: { facts: KeptFact[]; mode: "saved" | "fresh" | "nosearch" } = { facts: [], mode: "nosearch" };
  if (cachedDraft) {
    let parsedFacts: KeptFact[] = [];
    try {
      const f = JSON.parse(cachedDraft.facts_json) as KeptFact[];
      if (Array.isArray(f)) parsedFacts = f;
    } catch { /* ignore */ }
    const mode: "saved" | "fresh" | "nosearch" = cachedDraft.mode === "saved" || cachedDraft.mode === "fresh" ? cachedDraft.mode : "nosearch";
    preloadedFacts = { facts: parsedFacts, mode };
  }

  const routed = storedRouted(lead.routed_json) ?? storedRouted(cachedDraft?.routed_json);
  const { results: recent } = await db().prepare(
    "SELECT comment, comment_archetype, psychology_theory FROM fb_leads WHERE group_key=? AND id<>? AND comment IS NOT NULL AND comment<>'' ORDER BY created_at DESC LIMIT 30",
  ).bind(lead.group_key, lead.id).all<{ comment: string; comment_archetype: string | null; psychology_theory: string | null }>();

  await answerCallback(queryId, "กำลังสร้างมุมมองใหม่…");
  const options: DraftOptions = {
    leadsOnly: true,
    maxSearches: 0,
    noSearchForBookings: true,
    noSalesPitch: noSalesPitch(lead.post_text),
    groupKey: lead.group_key,
    groupName: lead.group_name,
    routed,
    preloadedFacts,
    recentComments: recent.map((r) => r.comment),
    recentArchetypes: recent.map((r) => r.comment_archetype).filter((a): a is string => Boolean(a)),
    recentTheories: recent.map((r) => r.psychology_theory).filter((t): t is string => Boolean(t)),
    recentPairs: recent.map((r) => ({ theory: r.psychology_theory, archetype: r.comment_archetype })),
    excludeTheories: triedList,
    forceReroll: true,
  };

  let draft: Draft;
  try {
    draft = await (deps.draft ?? ((text: string, o: DraftOptions) => draftForPost(text, {}, o)))(lead.post_text, options);
  } catch (error) {
    const failure = assistantFailure(error);
    console.error("fb lead angle reroll failed", failure.code, safeFailureLogDetail(error));
    return;
  }

  const check = reliability({ ...draft, timeSensitive: draft.timeSensitive ?? routed?.timeSensitive });
  const commentText = draft.parts[0] ? unescapeHtml(draft.parts[0]) : "";
  if (!commentText) return;
  const wordCount = typeof draft.wordCount === "number" ? draft.wordCount : countWords(commentText);
  const hasPrice = draft.hasPrice ? 1 : 0;
  const priceGuardHit = draft.priceGuardTriggered || (draft.unverifiedPrices && draft.unverifiedPrices.length > 0) ? 1 : 0;
  const details = `${check.reliable ? "" : `⚠️ Not ready to post: ${esc(check.reason)}. Check the facts yourself or tap Search again.\n\n`}${draft.parts.slice(1).join("\n\n")}`;
  const nowIso = at.toISOString();

  const res = await db().prepare(
    "UPDATE fb_leads SET comment=?,details_html=?,keyboard_json=?,draft_id=?,comment_archetype=?,psychology_theory=?,selection_mode='reroll',comment_has_price=?,comment_word_count=?,price_guard_hit=?,reliable=?,updated_at=? WHERE id=? AND status='sent' AND post_approved_at IS NULL AND reply_claimed_at IS NULL",
  ).bind(
    commentText,
    details,
    JSON.stringify(draft.keyboard),
    draft.id,
    draft.archetype ?? null,
    draft.psychologyTheory ?? null,
    hasPrice,
    wordCount,
    priceGuardHit,
    check.reliable ? 1 : 0,
    nowIso,
    id,
  ).run();

  if (!res.meta.changes) return;
  const updated = await getLead(id);
  if (!updated) return;
  if (updated.comment_message_id) {
    await editIn(chatId, updated.comment_message_id, esc(updated.comment ?? "")).catch(() => undefined);
  }
  const linkTarget = updated.link_message_id ?? messageId;
  if (linkTarget) {
    await editIn(chatId, linkTarget, linkMessage(updated), linkKeyboard(updated)).catch(() => undefined);
  }
}

export type ReplyLead = { id: string; url: string; comment: string; groupName: string; preApproved: boolean; reliable: boolean };
export type ReplyQuota = { postedToday: number; dailyCap: number };
export type ReplyAnswer =
  | ({ lead: ReplyLead } & ReplyQuota)
  | ({ groups: ReplyGroup[] } & ReplyQuota)
  | { leads: FollowupLead[] }
  | ({ wait: "limit" | "empty" } & ReplyQuota)
  | ({ wait: "gap"; retryAt: string; scope?: "global" | "group" } & ReplyQuota)
  | { done: "ready"; approved: boolean }
  | { done: "posted" | "skipped" | "released" | "failed" | "notified" | "duplicate" | "capped" }
  | { status: string; approved: boolean }
  | { error: "already_marked" | "not_found" | "off" };
const EXTENSION = { name: "Chrome extension", telegramUserId: "extension" };

/**
 * The extension's reply queue (off until FB_LEADS_REPLY_QUEUE_ENABLED=true).
 * - next: hands out one lead that was sent to Telegram, is ready to post and is not open in another tab (strongest and
 *   newest first; only from one Facebook group, by any of its addresses, when "groups" is given), or the one asked for by id (the Telegram
 *   "Open in Chrome" button). "empty" with a group means that group has nothing ready.
 * - groups: the groups with leads ready to post, and how many each, for the popup's group order. The daily cap
 *   (FB_LEADS_REPLY_DAILY_CAP) and the gap since the last posted comment (FB_LEADS_REPLY_GAP_MIN) are checked in the
 *   same statement as the claim, so two browsers at once cannot pass either. A claim lapses after REPLY_CLAIM_MIN.
 * - posted / skipped: same as the Telegram buttons; the first mark wins.
 * - release: the tab was closed without posting; the lead goes back to the queue.
 * - ready / status (send from Telegram, FB_LEADS_AUTO_POST_ENABLED): the comment is in Chrome's comment box; the team
 *   gets a message under the lead with ส่ง Comment, and Chrome asks every few seconds whether it was tapped.
 * - auto_failed: Chrome could not send an approved comment; the team is told to post it by hand.
 * Nothing here posts on Facebook: a person presses Post there, or taps ส่ง Comment and Chrome presses it.
 */
export async function replyQueue(req: ReplyRequest, now = new Date()): Promise<ReplyAnswer> {
  await ensureLeadTables();
  const at = now.toISOString();
  if (req.action === "followups") {
    if (!followupMonitorOn()) return { error: "off" };
    const since = new Date(now.getTime() - FOLLOWUP_WINDOW_DAYS * 86_400_000).toISOString();
    const { results } = await db().prepare("SELECT id, post_url, group_name, marked_at, comment FROM fb_leads WHERE status='posted' AND marked_at>=? AND link_message_id IS NOT NULL ORDER BY marked_at DESC LIMIT ?")
      .bind(since, req.limit).all<{ id: string; post_url: string; group_name: string; marked_at: string; comment: string | null }>();
    return {
      leads: results.map((r) => ({
        id: r.id,
        url: r.post_url.split("#")[0],
        groupName: r.group_name,
        postedAt: r.marked_at,
        commentPrefix: (r.comment ?? "").replace(/\s+/g, " ").trim().slice(0, 80),
      })),
    };
  }
  if (req.action === "followup_hit") {
    if (!followupMonitorOn()) return { error: "off" };
    const lead = await getLead(req.id);
    if (!lead) return { error: "not_found" };
    const acceptSince = new Date(now.getTime() - FOLLOWUP_ACCEPT_DAYS * 86_400_000).toISOString();
    if (lead.status !== "posted" || !lead.marked_at || lead.marked_at < acceptSince) return { error: "already_marked" };
    const countRow = await db().prepare("SELECT COUNT(*) AS n FROM fb_lead_followups WHERE lead_id=?").bind(req.id).first<{ n: number }>();
    if (Number(countRow?.n ?? 0) >= MAX_FOLLOWUPS_PER_LEAD) return { done: "capped" };
    const norm = normalisedText(req.snippet) || req.snippet.trim().toLowerCase();
    const replyHash = await sha256Hex(`${req.id}:${norm}`, 12);
    const ins = await db().prepare("INSERT OR IGNORE INTO fb_lead_followups (lead_id, reply_hash, reply_snippet, created_at) VALUES (?, ?, ?, ?)")
      .bind(req.id, replyHash, req.snippet, at).run();
    if (!ins.meta.changes) return { done: "duplicate" };
    const url = lead.post_url.split("#")[0];
    const alertText = `💬 <b>New reply on your comment</b> · <b>${esc(lead.group_name)}</b>\n\n<blockquote>${esc(req.snippet)}</blockquote>\n\n${esc(url)}`;
    const keyboard: InlineKeyboard = [[{ text: "Open in Chrome", url }]];
    try {
      const sent = await sendTo(telegramCommentChatId(), alertText, keyboard, lead.link_message_id ?? undefined);
      await db().prepare("UPDATE fb_lead_followups SET telegram_message_id=? WHERE lead_id=? AND reply_hash=?").bind(sent.message_id, req.id, replyHash).run();
    } catch (error) {
      if (error instanceof TelegramDeliveryError && error.retryable) {
        await db().prepare("DELETE FROM fb_lead_followups WHERE lead_id=? AND reply_hash=? AND telegram_message_id IS NULL").bind(req.id, replyHash).run().catch(() => undefined);
      }
      throw error;
    }
    return { done: "notified" };
  }
  if (req.action === "release") {
    // The tab was closed without posting: back in the queue; a waiting ส่ง Comment message says so and loses its buttons.
    const before = await getLead(req.id);
    const res = await db().prepare("UPDATE fb_leads SET reply_claimed_at=NULL,ready_message_id=NULL,hand_reason=NULL,post_approved_by=NULL,post_approved_at=NULL,updated_at=? WHERE id=? AND status='sent'").bind(at, req.id).run();
    if (res.meta.changes && before) {
      if (before.post_approved_at && before.link_message_id) {
        const after = await getLead(req.id);
        if (after?.link_message_id) await editIn(telegramCommentChatId(), after.link_message_id, linkMessage(after), linkKeyboard(after)).catch(() => undefined);
      }
      await showReady(before, "closed");
    }
    return { done: "released" };
  }
  if (req.action === "posted" || req.action === "skipped") {
    const { changed, lead } = await markLead(req.action, req.id, EXTENSION, now);
    if (!lead) return { error: "not_found" };
    if (!changed) return { error: "already_marked" };
    // A comment posted from Chrome is announced under the lead, so the team sees it (an edit to an older message is
    // easy to miss): the ส่ง Comment message is updated when there is one (markLead), otherwise a new message.
    if (req.action === "posted" && !lead.ready_message_id) {
      await sendTo(telegramCommentChatId(), `✅ <b>Posted on Facebook</b> from Chrome · ${esc(lead.group_name)}\n${esc(lead.post_url)}`, undefined, lead.link_message_id ?? undefined)
        .catch((error) => console.error("fb lead posted notice failed", error instanceof Error ? error.message : "unknown"));
    }
    return { done: req.action };
  }
  if (req.action === "needs_hand") {
    // Send from Telegram, but Chrome cannot send this one itself (the QR picture could not be added): the team is told
    // under the lead, so a person finishes it. Once per open tab; the message later shows Posted / Skipped like the
    // ส่ง Comment message (it is kept in ready_message_id), and it has no ส่ง Comment button.
    if (!autoPostOn()) return { error: "off" };
    const res = await db().prepare("UPDATE fb_leads SET reply_claimed_at=?,hand_reason=?,updated_at=? WHERE id=? AND status='sent' AND reply_claimed_at IS NOT NULL").bind(at, req.reason, at, req.id).run();
    const lead = await getLead(req.id);
    if (!lead) return { error: "not_found" };
    if (!res.meta.changes) return { error: "already_marked" };
    const m = readyMessage(lead, "hand_qr");
    if (lead.ready_message_id) await editIn(telegramCommentChatId(), lead.ready_message_id, m.text, m.keyboard).catch(() => undefined);
    else {
      const sent = await sendTo(telegramCommentChatId(), m.text, m.keyboard, lead.link_message_id ?? undefined);
      await db().prepare("UPDATE fb_leads SET ready_message_id=? WHERE id=? AND ready_message_id IS NULL").bind(sent.message_id, req.id).run();
    }
    return { done: "notified" };
  }
  if (req.action === "ready" || req.action === "status") {
    if (!autoPostOn()) return { error: "off" };
    // Chrome is still on it: the claim is renewed, so a comment waiting for ส่ง Comment is not handed to another tab.
    const res = await db().prepare("UPDATE fb_leads SET reply_claimed_at=?,updated_at=? WHERE id=? AND status='sent' AND reply_claimed_at IS NOT NULL").bind(at, at, req.id).run();
    const lead = await getLead(req.id);
    if (!lead) return { error: "not_found" };
    if (req.action === "status" || !res.meta.changes) return { status: lead.status, approved: lead.status === "sent" && Boolean(lead.post_approved_at) };
    // ready: the comment is in the box. The team is told under the lead, with ส่ง Comment (once per tab; a reload of
    // the same tab updates the same message).
    const m = readyMessage(lead, lead.post_approved_at ? "approved" : "waiting");
    if (lead.ready_message_id) await editIn(telegramCommentChatId(), lead.ready_message_id, m.text, m.keyboard).catch(() => undefined);
    else {
      const sent = await sendTo(telegramCommentChatId(), m.text, m.keyboard, lead.link_message_id ?? undefined);
      await db().prepare("UPDATE fb_leads SET ready_message_id=? WHERE id=? AND ready_message_id IS NULL").bind(sent.message_id, req.id).run();
    }
    return { done: "ready", approved: Boolean(lead.post_approved_at) };
  }
  if (req.action === "auto_failed") {
    // Chrome could not send it (the comment never appeared, or the tab was closed after ส่ง Comment). The approval is
    // cleared, so it is never retried by itself, and the team is told to post it by hand.
    const before = await getLead(req.id);
    const res = await db().prepare("UPDATE fb_leads SET post_approved_by=NULL,post_approved_at=NULL,reply_claimed_at=NULL,ready_message_id=NULL,hand_reason=NULL,updated_at=? WHERE id=? AND status='sent' AND (post_approved_at IS NOT NULL OR ready_message_id IS NOT NULL)").bind(at, req.id).run();
    if (!before) return { error: "not_found" };
    if (!res.meta.changes) return { error: "already_marked" };
    if (before.post_approved_at && before.link_message_id) {
      const after = await getLead(req.id);
      if (after?.link_message_id) await editIn(telegramCommentChatId(), after.link_message_id, linkMessage(after), linkKeyboard(after)).catch(() => undefined);
    }
    if (before.ready_message_id) await showReady(before, "failed");
    else await sendTo(telegramCommentChatId(), `⚠️ <b>Chrome ส่งคอมเมนต์ไม่ได้</b> กรุณาโพสต์เอง · ${esc(before.group_name)}\n${esc(before.post_url)}`, undefined, before.link_message_id ?? undefined).catch(() => undefined);
    return { done: "failed" };
  }
  const cap = replyDailyCap(vars().FB_LEADS_REPLY_DAILY_CAP);
  const sameGroupGapMs = replyGapMin(vars().FB_LEADS_REPLY_GAP_MIN) * 60_000;
  const crossGroupGapMs = Math.min(sameGroupGapMs, replyCrossGapSec(vars().FB_LEADS_REPLY_CROSS_GAP_SEC) * 1000);
  const dayStart = thaiDayStart(now);
  const sameGapStart = new Date(now.getTime() - sameGroupGapMs).toISOString();
  const crossGapStart = new Date(now.getTime() - crossGroupGapMs).toISOString();
  const lapsed = new Date(now.getTime() - REPLY_CLAIM_MIN * 60_000).toISOString();
  const open = "status='sent' AND reliable=1 AND COALESCE(comment,'')<>'' AND (reply_claimed_at IS NULL OR reply_claimed_at<?)";
  const postedStats = () => db().prepare("SELECT COUNT(*) AS n, MAX(marked_at) AS last FROM fb_leads WHERE status='posted' AND marked_at>=?").bind(dayStart).first<{ n: number; last: string | null }>();
  if (req.action === "groups") {
    // The groups with comments ready to post and not open in a tab, for the popup's group order. Each address is named
    // by its newest lead; addresses with the same name are one group (mergeReplyGroups).
    const [{ results }, posted] = await Promise.all([
      db().prepare(`SELECT group_key AS key, (SELECT n.group_name FROM fb_leads n WHERE n.group_key=fb_leads.group_key ORDER BY n.created_at DESC LIMIT 1) AS name, COUNT(*) AS waiting, SUM(CASE WHEN priority >= ? AND reply_type IN ('sales','adjacent') THEN 1 ELSE 0 END) AS hot FROM fb_leads WHERE ${open} GROUP BY group_key LIMIT 100`).bind(HOT_LEAD_PRIORITY, lapsed).all<{ key: string; name: string | null; waiting: number; hot: number }>(),
      postedStats(),
    ]);
    return { groups: mergeReplyGroups(results).slice(0, 50), postedToday: Number(posted?.n ?? 0), dailyCap: cap };
  }
  const groups = req.action === "next" && !req.id ? req.groups ?? [] : [];
  const groupPlaceholders = groups.map(() => "?").join(",");
  const sameGroupMatch = "(p.group_key=fb_leads.group_key OR (COALESCE(TRIM(p.group_name),'')<>'' AND LOWER(TRIM(p.group_name))=LOWER(TRIM(fb_leads.group_name))))";
  const sameGroupAliasMatch = groups.length
    ? `(p.group_key IN (${groupPlaceholders}) OR (COALESCE(TRIM(p.group_name),'')<>'' AND LOWER(TRIM(p.group_name))=LOWER(TRIM(fb_leads.group_name))))`
    : sameGroupMatch;
  const pickOrder = "ORDER BY CASE WHEN post_approved_at IS NOT NULL THEN 1 ELSE 0 END DESC, priority DESC, created_at DESC LIMIT 1";
  const pick = req.id
    ? `SELECT id FROM fb_leads WHERE id=? AND ${open}`
    : groups.length
      ? `SELECT id FROM fb_leads WHERE ${open} AND group_key IN (${groupPlaceholders}) ${pickOrder}`
      : `SELECT id FROM fb_leads WHERE ${open} AND NOT EXISTS (SELECT 1 FROM fb_leads p WHERE p.status='posted' AND ${sameGroupMatch} AND p.marked_at>?) ${pickOrder}`;
  const pickBinds = req.id ? [req.id, lapsed] : groups.length ? [lapsed, ...groups] : [lapsed, sameGapStart];
  const sameGroupClause = `AND NOT EXISTS (SELECT 1 FROM fb_leads p WHERE p.status='posted' AND ${sameGroupAliasMatch} AND p.marked_at>?)`;
  const sameGroupBinds = groups.length ? [...groups, sameGapStart] : [sameGapStart];
  // The claim, daily cap, global cross-group floor, and same-group cooldown are one atomic statement.
  // Pre-approvals (ready_message_id IS NULL) are preserved across claim; stale/lapsed tabs (ready_message_id IS NOT NULL) start clean.
  const claimed = await db().prepare(`UPDATE fb_leads SET reply_claimed_at=?,post_approved_by=CASE WHEN ready_message_id IS NULL THEN post_approved_by ELSE NULL END,post_approved_at=CASE WHEN ready_message_id IS NULL THEN post_approved_at ELSE NULL END,ready_message_id=NULL,hand_reason=NULL,updated_at=? WHERE id=(${pick}) AND ${open}
      AND (SELECT COUNT(*) FROM fb_leads WHERE status='posted' AND marked_at>=?)<?
      AND NOT EXISTS (SELECT 1 FROM fb_leads WHERE status='posted' AND marked_at>?)
      ${sameGroupClause}
      RETURNING id,post_url,comment,group_name,post_approved_at`)
    .bind(at, at, ...pickBinds, lapsed, dayStart, cap, crossGapStart, ...sameGroupBinds)
    .first<{ id: string; post_url: string; comment: string; group_name: string; post_approved_at: string | null }>();
  const posted = await postedStats();
  const postedToday = Number(posted?.n ?? 0);
  if (claimed) return { lead: { id: claimed.id, url: replyTabUrl(claimed.post_url, claimed.id), comment: cleanComment(claimed.comment), groupName: claimed.group_name, preApproved: Boolean(claimed.post_approved_at), reliable: true }, postedToday, dailyCap: cap };
  // Nothing claimed: say why, so the extension waits, switches groups, or stops.
  if (postedToday >= cap) return { wait: "limit", postedToday, dailyCap: cap };
  if (posted?.last && posted.last > crossGapStart) return { wait: "gap", scope: "global", retryAt: new Date(new Date(posted.last).getTime() + crossGroupGapMs).toISOString(), postedToday, dailyCap: cap };
  let groupLast: string | null = null;
  if (req.id) {
    const row = await db().prepare("SELECT MAX(p.marked_at) AS last FROM fb_leads t JOIN fb_leads p ON p.status='posted' AND (p.group_key=t.group_key OR (COALESCE(TRIM(p.group_name),'')<>'' AND LOWER(TRIM(p.group_name))=LOWER(TRIM(t.group_name)))) AND p.marked_at>? WHERE t.id=? AND t.status='sent' AND t.reliable=1 AND COALESCE(t.comment,'')<>'' AND (t.reply_claimed_at IS NULL OR t.reply_claimed_at<?)")
      .bind(sameGapStart, req.id, lapsed).first<{ last: string | null }>();
    groupLast = row?.last ?? null;
  } else if (groups.length) {
    const row = await db().prepare(`SELECT MAX(p.marked_at) AS last FROM fb_leads t JOIN fb_leads p ON p.status='posted' AND (p.group_key IN (${groupPlaceholders}) OR (COALESCE(TRIM(p.group_name),'')<>'' AND LOWER(TRIM(p.group_name))=LOWER(TRIM(t.group_name)))) AND p.marked_at>? WHERE t.group_key IN (${groupPlaceholders}) AND t.status='sent' AND t.reliable=1 AND COALESCE(t.comment,'')<>'' AND (t.reply_claimed_at IS NULL OR t.reply_claimed_at<?)`)
      .bind(...groups, sameGapStart, ...groups, lapsed).first<{ last: string | null }>();
    groupLast = row?.last ?? null;
  } else {
    const row = await db().prepare("SELECT MIN(g.last_posted) AS last FROM (SELECT t.group_key, MAX(p.marked_at) AS last_posted FROM fb_leads t JOIN fb_leads p ON p.status='posted' AND (p.group_key=t.group_key OR (COALESCE(TRIM(p.group_name),'')<>'' AND LOWER(TRIM(p.group_name))=LOWER(TRIM(t.group_name)))) AND p.marked_at>? WHERE t.status='sent' AND t.reliable=1 AND COALESCE(t.comment,'')<>'' AND (t.reply_claimed_at IS NULL OR t.reply_claimed_at<?) GROUP BY t.group_key) g")
      .bind(sameGapStart, lapsed).first<{ last: string | null }>();
    groupLast = row?.last ?? null;
  }
  if (groupLast) return { wait: "gap", scope: "group", retryAt: new Date(new Date(groupLast).getTime() + sameGroupGapMs).toISOString(), postedToday, dailyCap: cap };
  return { wait: "empty", postedToday, dailyCap: cap };
}

/** Cron (hourly): post text and comments are cleared after 90 days; remote commands/clients expire and purge after 30 days. */
export async function purgeOldLeads(now = new Date()) {
  await ensureLeadTables();
  const before = new Date(now.getTime() - LEAD_KEEP_DAYS * 86_400_000).toISOString();
  const remoteBefore = new Date(now.getTime() - REMOTE_CMD_RETENTION_DAYS * 86_400_000).toISOString();
  // A post still waiting by then is closed as failed (there is no text left to draft from).
  await db().prepare("UPDATE fb_leads SET post_text='',comment=NULL,details_html=NULL,keyboard_json=NULL,status=CASE WHEN status IN ('queued','drafting','drafted') THEN 'failed' ELSE status END WHERE created_at<? AND post_text!=''").bind(before).run();
  await db().prepare("UPDATE fb_lead_followups SET reply_snippet='' WHERE created_at<? AND reply_snippet!=''").bind(before).run();
  await cleanupRemoteCommands(now).catch(() => undefined);
  await db().prepare("DELETE FROM fb_leads_remote_commands WHERE created_at<?").bind(remoteBefore).run();
  await db().prepare("DELETE FROM fb_leads_remote_clients WHERE last_seen_at<?").bind(remoteBefore).run();
}

// ---- Telegram remote control for the Chrome extension (fb_leads_remote_commands / fb_leads_remote_clients) ----

type RemoteCommandRow = {
  id: string;
  kind: RemoteCommandKind;
  group_key: string | null;
  chat_id: string;
  reply_message_id: number | null;
  status_message_id: number | null;
  requested_by: string;
  requested_by_id: string;
  status: string;
  client_id: string | null;
  result_json: string | null;
  expires_at: string;
  claimed_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

type RemoteClientRow = {
  client_id: string;
  last_seen_at: string;
  active_state: RemoteClientState;
  active_command_id: string | null;
  collect_runs_today: number;
  collect_groups_enabled: number;
  reply_active: number;
  reply_mode: "telegram" | "direct";
  collect_auto_switch: number | null;
  collect_target: number | null;
  settings_revision: number | null;
  updated_at: string;
};

type RemoteSettingsRow = {
  collect_auto_switch: number;
  collect_target: number;
  revision: number;
  updated_by: string | null;
  updated_at: string;
};

export type RemoteSettings = {
  collectAutoSwitch: boolean;
  collectTarget: number;
  revision: number;
  updatedAt: string | null;
};

export type RemoteDeps = {
  now?: () => Date;
  send?: (chatId: string, text: string, keyboard?: InlineKeyboard, replyTo?: number) => Promise<TelegramMessage>;
  edit?: (chatId: string, messageId: number, text: string, keyboard?: InlineKeyboard) => Promise<unknown>;
  answer?: (queryId: string, text?: string, alert?: boolean) => Promise<unknown>;
  existingText?: string;
};

const REPLY_QUEUE_CARD_TITLE = "Facebook Leads · Reply Queue";

function randomRemoteId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function remoteKindLabel(kind: RemoteCommandKind, groupKey?: string | null): string {
  if (kind === "collect_group") return groupKey ? `Collect (${groupKey})` : "Collect";
  if (kind === "collect_next") return "Collect (next group)";
  if (kind === "reply_start") return "Start Reply Queue";
  return "Stop Reply Queue";
}

function collectStopReasonLabel(reason: RemoteCompleteReason | undefined): string {
  switch (reason) {
    case "enough": return "target reached";
    case "end": return "end of feed";
    case "looked": return "no new posts";
    case "touched": return "paused (scrolled by user)";
    case "hidden": return "paused (tab hidden)";
    case "left": return "paused (left group page)";
    case "stopped": return "stopped";
    case "steps": return "step limit reached";
    case "time": return "time limit reached";
    case "rotation_done": return "all enabled groups collected";
    case "limit": return `daily limit reached (${MAX_COLLECT_RUNS_PER_DAY} runs/day)`;
    case "unreadable": return "stopped (page unreadable)";
    case "login_required": return "stopped (Facebook login required)";
    case "tab_closed": return "stopped (tab closed)";
    case "timeout": return "stopped (timed out loading next group)";
    case "error": return "stopped (unexpected error)";
    default: return "finished";
  }
}

function replyQueueKeyboard(): InlineKeyboard {
  return [
    [
      { text: "▶ Start Reply Queue", callback_data: "fbrc_start" },
      { text: "⏹ Stop", callback_data: "fbrc_stop" },
    ],
    [{ text: "↻ Refresh Status", callback_data: "fbrc_status" }],
  ];
}

function collectDoneKeyboard(): InlineKeyboard | undefined {
  if (!replyQueueOn()) return undefined;
  return [[
    { text: "▶ Start Reply Queue", callback_data: "fbrc_start" },
    { text: "↻ Status", callback_data: "fbrc_status" },
  ]];
}

function formatAgeLabel(ageSec: number | null): string {
  if (ageSec === null) return "never";
  if (ageSec < 60) return `${ageSec}s ago`;
  const mins = Math.floor(ageSec / 60);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 48) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

async function latestRemoteClient(): Promise<RemoteClientRow | null> {
  return db()
    .prepare("SELECT * FROM fb_leads_remote_clients ORDER BY last_seen_at DESC LIMIT 1")
    .bind()
    .first<RemoteClientRow>();
}

async function readRemoteSettings(): Promise<RemoteSettings> {
  const row = await db()
    .prepare("SELECT collect_auto_switch,collect_target,revision,updated_by,updated_at FROM fb_leads_remote_settings WHERE id=1")
    .bind()
    .first<RemoteSettingsRow>();
  if (!row) {
    return { collectAutoSwitch: false, collectTarget: COLLECT_TARGET_DEFAULT, revision: 0, updatedAt: null };
  }
  return {
    collectAutoSwitch: Boolean(row.collect_auto_switch),
    collectTarget: Number(row.collect_target) || COLLECT_TARGET_DEFAULT,
    revision: Number(row.revision) || 0,
    updatedAt: row.updated_at || null,
  };
}

function clientOnlineInfo(client: RemoteClientRow | null, now: Date) {
  if (!client) return { online: false, ageSec: null as number | null };
  const ms = Date.parse(client.last_seen_at);
  if (!Number.isFinite(ms)) return { online: false, ageSec: null as number | null };
  const ageSec = Math.max(0, Math.floor((now.getTime() - ms) / 1000));
  return { online: ageSec <= REMOTE_ONLINE_WINDOW_SEC, ageSec };
}

/** Lazy pending TTL expiry + stale-claim failure (never re-queues a claimed command). */
export async function cleanupRemoteCommands(now = new Date(), deps: RemoteDeps = {}) {
  await ensureLeadTables();
  const at = now.toISOString();
  const send = deps.send ?? ((chatId: string, text: string, keyboard?: InlineKeyboard, replyTo?: number) => sendTo(chatId, text, keyboard, replyTo));

  const { results: expired } = await db()
    .prepare("UPDATE fb_leads_remote_commands SET status='expired',completed_at=?,updated_at=? WHERE status='pending' AND expires_at<=? RETURNING id,kind,group_key,chat_id,reply_message_id")
    .bind(at, at, at)
    .all<Pick<RemoteCommandRow, "id" | "kind" | "group_key" | "chat_id" | "reply_message_id">>();

  for (const cmd of expired) {
    await send(
      cmd.chat_id,
      `⏳ <b>${esc(remoteKindLabel(cmd.kind, cmd.group_key))} expired</b> after ${REMOTE_CMD_PENDING_TTL_MIN} min (Chrome did not pick it up). Make sure Chrome is open with "Allow Telegram remote commands" enabled in Settings.`,
      undefined,
      cmd.reply_message_id ?? undefined,
    ).catch(() => undefined);
  }

  const replyStale = new Date(now.getTime() - REMOTE_CMD_REPLY_STALE_MIN * 60_000).toISOString();
  const collectStale = new Date(now.getTime() - REMOTE_CMD_COLLECT_STALE_MIN * 60_000).toISOString();
  const collectMax = new Date(now.getTime() - REMOTE_CMD_COLLECT_MAX_MIN * 60_000).toISOString();

  const { results: lost } = await db()
    .prepare(`UPDATE fb_leads_remote_commands
      SET status='failed',result_json='{"reason":"client_lost"}',completed_at=?,updated_at=?
      WHERE status='claimed' AND (
        (kind IN ('reply_start','reply_stop') AND updated_at<?)
        OR (kind IN ('collect_next','collect_group') AND (updated_at<? OR claimed_at<?))
      )
      RETURNING id,kind,group_key,chat_id,reply_message_id`)
    .bind(at, at, replyStale, collectStale, collectMax)
    .all<Pick<RemoteCommandRow, "id" | "kind" | "group_key" | "chat_id" | "reply_message_id">>();

  for (const cmd of lost) {
    await send(
      cmd.chat_id,
      `⚠️ <b>${esc(remoteKindLabel(cmd.kind, cmd.group_key))} stopped</b>: lost connection to Chrome while running. Check Chrome before retrying.`,
      undefined,
      cmd.reply_message_id ?? undefined,
    ).catch(() => undefined);
  }

  return { expired: expired.length, lost: lost.length };
}

async function replyQueueQuotaAndWaiting(now: Date) {
  const cap = replyDailyCap(vars().FB_LEADS_REPLY_DAILY_CAP);
  const dayStart = thaiDayStart(now);
  const lapsed = new Date(now.getTime() - REPLY_CLAIM_MIN * 60_000).toISOString();
  const [waitingRow, postedRow] = await Promise.all([
    db()
      .prepare("SELECT COUNT(*) AS n FROM fb_leads WHERE status='sent' AND reliable=1 AND COALESCE(comment,'')<>'' AND (reply_claimed_at IS NULL OR reply_claimed_at<?)")
      .bind(lapsed)
      .first<{ n: number }>(),
    db()
      .prepare("SELECT COUNT(*) AS n FROM fb_leads WHERE status='posted' AND marked_at>=?")
      .bind(dayStart)
      .first<{ n: number }>(),
  ]);
  return {
    waiting: Number(waitingRow?.n ?? 0),
    postedToday: Number(postedRow?.n ?? 0),
    dailyCap: cap,
  };
}

async function buildReplyQueueCard(now: Date): Promise<{ text: string; keyboard: InlineKeyboard }> {
  const [client, stats, activeCmds] = await Promise.all([
    latestRemoteClient(),
    replyQueueQuotaAndWaiting(now),
    db()
      .prepare("SELECT id,kind,group_key,status FROM fb_leads_remote_commands WHERE status IN ('pending','claimed') ORDER BY created_at ASC LIMIT 5")
      .bind()
      .all<Pick<RemoteCommandRow, "id" | "kind" | "group_key" | "status">>(),
  ]);
  const { online, ageSec } = clientOnlineInfo(client, now);
  const statusLine = online && client
    ? `🟢 Chrome online (${ageSec}s ago · ${esc(client.active_state)})`
    : `🔴 Chrome offline (last seen ${formatAgeLabel(ageSec)})`;
  const lines = [
    `💬 <b>${REPLY_QUEUE_CARD_TITLE}</b>`,
    statusLine,
    `📋 Waiting drafts: <b>${stats.waiting}</b>`,
    `📊 Posted today: <b>${stats.postedToday} / ${stats.dailyCap}</b>`,
  ];
  if (client && online) {
    lines.push(`⚙️ Reply Queue: <b>${client.reply_active ? "Active" : "Idle"}</b> (${esc(client.reply_mode)})`);
  }
  if (activeCmds.results.length) {
    const items = activeCmds.results.map((c) => `${esc(remoteKindLabel(c.kind, c.group_key))} [${esc(c.status)}]`).join(", ");
    lines.push(`⏳ Active commands: ${items}`);
  }
  return { text: lines.join("\n"), keyboard: replyQueueKeyboard() };
}

/**
 * Backend handler for POST /api/integrations/fb-leads/commands (poll, complete, fail).
 * Atomic claim & idempotent terminal updates; escapes all Telegram text with esc().
 */
export async function remoteCommandApi(req: RemoteCommandRequest, deps: RemoteDeps = {}) {
  await ensureLeadTables();
  const now = (deps.now ?? (() => new Date()))(), at = now.toISOString();
  const send = deps.send ?? ((chatId: string, text: string, keyboard?: InlineKeyboard, replyTo?: number) => sendTo(chatId, text, keyboard, replyTo));
  const edit = deps.edit ?? ((chatId: string, messageId: number, text: string, keyboard?: InlineKeyboard) => editIn(chatId, messageId, text, keyboard));

  if (req.action === "poll") {
    const autoSwitchCol = req.collectAutoSwitch === undefined ? null : (req.collectAutoSwitch ? 1 : 0);
    const targetCol = req.collectTarget ?? null;
    const revCol = req.settingsRevision ?? null;
    await db()
      .prepare(`INSERT INTO fb_leads_remote_clients(client_id,last_seen_at,active_state,active_command_id,collect_runs_today,collect_groups_enabled,reply_active,reply_mode,collect_auto_switch,collect_target,settings_revision,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,COALESCE(?,0),?)
        ON CONFLICT(client_id) DO UPDATE SET
          last_seen_at=excluded.last_seen_at,
          active_state=excluded.active_state,
          active_command_id=excluded.active_command_id,
          collect_runs_today=excluded.collect_runs_today,
          collect_groups_enabled=excluded.collect_groups_enabled,
          reply_active=excluded.reply_active,
          reply_mode=excluded.reply_mode,
          collect_auto_switch=COALESCE(excluded.collect_auto_switch, fb_leads_remote_clients.collect_auto_switch),
          collect_target=COALESCE(excluded.collect_target, fb_leads_remote_clients.collect_target),
          settings_revision=CASE WHEN ? IS NOT NULL THEN ? ELSE fb_leads_remote_clients.settings_revision END,
          updated_at=excluded.updated_at`)
      .bind(
        req.clientId,
        at,
        req.state,
        req.activeCommandId,
        req.runsToday,
        req.groupsEnabled,
        req.replyActive ? 1 : 0,
        req.replyMode,
        autoSwitchCol,
        targetCol,
        revCol,
        at,
        revCol,
        revCol,
      )
      .run();

    // Renew active command heartbeat lease before stale cleanup (hard 120-min ceiling still enforced in cleanup).
    if (req.activeCommandId) {
      await db()
        .prepare("UPDATE fb_leads_remote_commands SET updated_at=? WHERE id=? AND client_id=? AND status='claimed'")
        .bind(at, req.activeCommandId, req.clientId)
        .run();
    }

    await cleanupRemoteCommands(now, deps);
    const settings = await readRemoteSettings();

    const kinds = claimableRemoteKinds(req.state);
    if (!kinds.length) {
      return { ok: true as const, command: null, settings, serverTime: at };
    }
    const placeholders = kinds.map(() => "?").join(",");
    const claimed = await db()
      .prepare(`UPDATE fb_leads_remote_commands
        SET status='claimed',client_id=?,claimed_at=?,updated_at=?
        WHERE id=(
          SELECT id FROM fb_leads_remote_commands
          WHERE status='pending' AND expires_at>? AND kind IN (${placeholders})
          ORDER BY CASE WHEN kind='reply_stop' THEN 0 ELSE 1 END, created_at ASC
          LIMIT 1
        ) AND status='pending'
        RETURNING id,kind,group_key,created_at`)
      .bind(req.clientId, at, at, at, ...kinds)
      .first<{ id: string; kind: RemoteCommandKind; group_key: string | null; created_at: string }>();

    return {
      ok: true as const,
      command: claimed ? { id: claimed.id, kind: claimed.kind, groupKey: claimed.group_key } : null,
      settings,
      serverTime: at,
    };
  }

  if (req.action === "progress") {
    const updated = await db()
      .prepare(`UPDATE fb_leads_remote_commands
        SET updated_at=?
        WHERE id=? AND client_id=? AND status='claimed'
        RETURNING id,kind,group_key,chat_id,reply_message_id,status_message_id`)
      .bind(at, req.id, req.clientId)
      .first<Pick<RemoteCommandRow, "id" | "kind" | "group_key" | "chat_id" | "reply_message_id" | "status_message_id">>();

    if (!updated) {
      const existing = await db()
        .prepare("SELECT status FROM fb_leads_remote_commands WHERE id=?")
        .bind(req.id)
        .first<{ status: string }>();
      if (!existing) return { error: "not_found" as const };
      return { error: "conflict" as const };
    }

    await db()
      .prepare("UPDATE fb_leads_remote_clients SET last_seen_at=?,updated_at=? WHERE client_id=?")
      .bind(at, at, req.clientId)
      .run();

    if (updated.status_message_id) {
      const groupLabel = req.groupName || req.groupKey;
      const reasonLabel = collectStopReasonLabel(req.reason);
      const lines = [
        "🔄 <b>Collect rotation in progress</b>",
        `Finished group <b>${req.groupIndex}</b>: ${esc(groupLabel)} — <b>${req.leads}</b> leads (${req.posts} posts · ${esc(reasonLabel)})`,
      ];
      if (req.nextGroupName) {
        lines.push(`⏳ Switching to <b>${esc(req.nextGroupName)}</b>…`);
      }
      await edit(updated.chat_id, updated.status_message_id, lines.join("\n")).catch(() => undefined);
    }
    return { ok: true as const };
  }

  if (req.action === "complete") {
    const resultJson = JSON.stringify(req.result);
    const updated = await db()
      .prepare(`UPDATE fb_leads_remote_commands
        SET status='completed',result_json=?,completed_at=?,updated_at=?
        WHERE id=? AND client_id=? AND status='claimed'
        RETURNING id,kind,group_key,chat_id,reply_message_id,status_message_id,requested_by`)
      .bind(resultJson, at, at, req.id, req.clientId)
      .first<Pick<RemoteCommandRow, "id" | "kind" | "group_key" | "chat_id" | "reply_message_id" | "status_message_id" | "requested_by">>();

    if (!updated) {
      const existing = await db()
        .prepare("SELECT status FROM fb_leads_remote_commands WHERE id=?")
        .bind(req.id)
        .first<{ status: string }>();
      if (!existing) return { error: "not_found" as const };
      if (existing.status === "completed") return { ok: true as const, alreadyDone: true as const };
      return { error: "conflict" as const };
    }

    const r = req.result;
    if (updated.kind === "collect_next" || updated.kind === "collect_group") {
      await db()
        .prepare(`UPDATE fb_leads_remote_clients
          SET active_command_id=NULL,
              active_state=CASE WHEN active_state='paused' THEN 'paused' WHEN reply_active=1 THEN 'replying' ELSE 'idle' END,
              last_seen_at=?,
              updated_at=?
          WHERE client_id=?`)
        .bind(at, at, req.clientId)
        .run();
      if (r.groups && r.groups.length >= 2) {
        const totalPosts = r.posts ?? r.groups.reduce((sum, g) => sum + g.posts, 0);
        const totalLeads = r.leads ?? r.groups.reduce((sum, g) => sum + g.leads, 0);
        const lines = [`✅ <b>Collect rotation finished</b> · ${r.groups.length} groups`];
        r.groups.forEach((g, idx) => {
          const gName = g.groupName || g.groupKey;
          const gReason = collectStopReasonLabel(g.reason);
          lines.push(`${idx + 1}. ${esc(gName)} — <b>${g.leads}</b> leads (${g.posts} posts · ${esc(gReason)})`);
        });
        lines.push(`Total: <b>${totalPosts}</b> posts read · <b>${totalLeads}</b> leads found`);
        lines.push(`Status: ${esc(collectStopReasonLabel(r.reason))}`);
        await send(updated.chat_id, lines.join("\n"), collectDoneKeyboard(), updated.reply_message_id ?? undefined).catch(() => undefined);
      } else {
        const groupLabel = r.groupName || r.groupKey || updated.group_key || "Facebook group";
        const posts = r.posts ?? 0;
        const leads = r.leads ?? 0;
        const reasonLabel = collectStopReasonLabel(r.reason);
        const lines = [
          `✅ <b>Collect finished</b> · ${esc(groupLabel)}`,
          `Posts read: <b>${posts}</b> · Leads found: <b>${leads}</b>`,
          `Status: ${esc(reasonLabel)}`,
        ];
        await send(updated.chat_id, lines.join("\n"), collectDoneKeyboard(), updated.reply_message_id ?? undefined).catch(() => undefined);
      }
    } else {
      const stats = await replyQueueQuotaAndWaiting(now);
      const postedToday = r.postedToday ?? stats.postedToday;
      const dailyCap = r.dailyCap ?? stats.dailyCap;
      const active = r.replyActive ?? (updated.kind === "reply_start");
      await db()
        .prepare(`UPDATE fb_leads_remote_clients
          SET reply_active=?,
              active_state=CASE
                WHEN ?=1 THEN 'replying'
                WHEN active_state='paused' THEN 'paused'
                WHEN active_command_id IS NOT NULL THEN 'collecting'
                ELSE 'idle'
              END,
              last_seen_at=?,
              updated_at=?
          WHERE client_id=?`)
        .bind(active ? 1 : 0, active ? 1 : 0, at, at, req.clientId)
        .run();
      const lines = [
        updated.kind === "reply_start"
          ? `✅ <b>Reply Queue ${active ? "started" : "checked"}</b>`
          : "⏹ <b>Reply Queue stopped</b>",
        `State: <b>${active ? "Active" : "Stopped"}</b> · Posted today: <b>${postedToday} / ${dailyCap}</b>`,
      ];
      if (r.message) lines.push(esc(r.message));
      const kb = replyQueueOn() ? replyQueueKeyboard() : undefined;
      if (updated.status_message_id) {
        const card = await buildReplyQueueCard(now);
        await edit(updated.chat_id, updated.status_message_id, `${card.text}\n\n${lines.join("\n")}`, kb).catch(async () => {
          await send(updated.chat_id, lines.join("\n"), kb, updated.reply_message_id ?? undefined).catch(() => undefined);
        });
      } else {
        await send(updated.chat_id, lines.join("\n"), kb, updated.reply_message_id ?? undefined).catch(() => undefined);
      }
    }
    return { ok: true as const };
  }

  // action === "fail"
  const resultJson = JSON.stringify({ reason: req.reason, ...(req.message ? { message: req.message } : {}) });
  const updated = await db()
    .prepare(`UPDATE fb_leads_remote_commands
      SET status='failed',result_json=?,completed_at=?,updated_at=?
      WHERE id=? AND client_id=? AND status='claimed'
      RETURNING id,kind,group_key,chat_id,reply_message_id,requested_by`)
    .bind(resultJson, at, at, req.id, req.clientId)
    .first<Pick<RemoteCommandRow, "id" | "kind" | "group_key" | "chat_id" | "reply_message_id" | "requested_by">>();

  if (!updated) {
    const existing = await db()
      .prepare("SELECT status FROM fb_leads_remote_commands WHERE id=?")
      .bind(req.id)
      .first<{ status: string }>();
    if (!existing) return { error: "not_found" as const };
    if (existing.status === "failed") return { ok: true as const, alreadyDone: true as const };
    return { error: "conflict" as const };
  }

  if (updated.kind === "collect_next" || updated.kind === "collect_group") {
    await db()
      .prepare(`UPDATE fb_leads_remote_clients
        SET active_command_id=NULL,
            active_state=CASE WHEN active_state='paused' THEN 'paused' WHEN reply_active=1 THEN 'replying' ELSE 'idle' END,
            last_seen_at=?,
            updated_at=?
        WHERE client_id=?`)
      .bind(at, at, req.clientId)
      .run();
  }

  const label = remoteKindLabel(updated.kind, updated.group_key);
  await send(
    updated.chat_id,
    `⚠️ <b>${esc(label)} failed</b>: ${esc(remoteFailText(req.reason))}`,
    undefined,
    updated.reply_message_id ?? undefined,
  ).catch(() => undefined);
  return { ok: true as const };
}

async function remoteSpamExceeded(now: Date): Promise<boolean> {
  const cutoff = new Date(now.getTime() - REMOTE_CMD_SPAM_WINDOW_MIN * 60_000).toISOString();
  const row = await db()
    .prepare("SELECT COUNT(*) AS n FROM fb_leads_remote_commands WHERE created_at>?")
    .bind(cutoff)
    .first<{ n: number }>();
  return Number(row?.n ?? 0) >= REMOTE_CMD_SPAM_MAX;
}

/** Handles /collect and /collect <fb-group-link> in Comment or Admin group (team-only auth verified by webhook). */
export async function handleCollectCommand(
  text: string,
  chatId: string,
  replyMessageId: number,
  who: { name: string; telegramUserId: string },
  deps: RemoteDeps = {},
): Promise<boolean> {
  const parsed = parseCollectCommand(text);
  if (!parsed) return false;
  const send = deps.send ?? ((c: string, t: string, kb?: InlineKeyboard, r?: number) => sendTo(c, t, kb, r));
  if (!fbLeadsOn()) {
    await send(chatId, "Facebook leads is switched off on the website (FB_LEADS_ENABLED).", undefined, replyMessageId).catch(() => undefined);
    return true;
  }
  if ("error" in parsed) {
    await send(chatId, `⚠️ ${esc(parsed.error)}`, undefined, replyMessageId).catch(() => undefined);
    return true;
  }

  await ensureLeadTables();
  const now = (deps.now ?? (() => new Date()))(), at = now.toISOString();
  await cleanupRemoteCommands(now, deps);

  if (await remoteSpamExceeded(now)) {
    await send(chatId, `⚠️ Too many remote commands (max ${REMOTE_CMD_SPAM_MAX} per ${REMOTE_CMD_SPAM_WINDOW_MIN} minutes). Wait a bit and try again.`, undefined, replyMessageId).catch(() => undefined);
    return true;
  }

  const activeCollect = await db()
    .prepare("SELECT id,status FROM fb_leads_remote_commands WHERE kind IN ('collect_next','collect_group') AND ((status='pending' AND expires_at>?) OR status='claimed') LIMIT 1")
    .bind(at)
    .first<{ id: string; status: string }>();
  if (activeCollect) {
    await send(chatId, "⏳ A Collect command is already pending or running in Chrome. Wait for it to finish.", undefined, replyMessageId).catch(() => undefined);
    return true;
  }

  const client = await latestRemoteClient();
  const { online, ageSec } = clientOnlineInfo(client, now);
  if (online && client?.active_state === "paused") {
    await send(chatId, "⚠️ Chrome extension is paused. Unpause it in Chrome first.", undefined, replyMessageId).catch(() => undefined);
    return true;
  }

  const id = randomRemoteId();
  const expiresAt = new Date(now.getTime() + REMOTE_CMD_PENDING_TTL_MIN * 60_000).toISOString();
  const groupKey = parsed.kind === "collect_group" ? parsed.groupKey : null;
  await db()
    .prepare(`INSERT INTO fb_leads_remote_commands(id,kind,group_key,chat_id,reply_message_id,status_message_id,requested_by,requested_by_id,status,expires_at,created_at,updated_at)
      VALUES(?,?,?,?,?,NULL,?,?,'pending',?,?,?)`)
    .bind(id, parsed.kind, groupKey, chatId, replyMessageId, who.name.slice(0, 80), who.telegramUserId, expiresAt, at, at)
    .run();

  let receipt: TelegramMessage | undefined;
  if (online) {
    const targetText = groupKey ? ` for <code>${esc(groupKey)}</code>` : " (next group in rotation)";
    receipt = await send(chatId, `🚀 <b>Queued Collect</b>${targetText}. Chrome will pick it up within ~30s.`, undefined, replyMessageId).catch(() => undefined);
  } else {
    const seen = ageSec === null ? "never" : formatAgeLabel(ageSec);
    receipt = await send(
      chatId,
      `⏳ Queued (expires in ${REMOTE_CMD_PENDING_TTL_MIN} min), but Chrome was last seen ${esc(seen)}. Keep Chrome open with 'Allow Telegram remote commands' enabled in Settings.`,
      undefined,
      replyMessageId,
    ).catch(() => undefined);
  }
  if (parsed.kind === "collect_next" && receipt && typeof receipt.message_id === "number") {
    await db()
      .prepare("UPDATE fb_leads_remote_commands SET status_message_id=? WHERE id=?")
      .bind(receipt.message_id, id)
      .run()
      .catch(() => undefined);
  }
  return true;
}

/** Handles /collect_switch [5-100 | on | off] in Comment or Admin group (team-only auth verified by webhook). */
export async function handleCollectSwitchCommand(
  text: string,
  chatId: string,
  replyMessageId: number,
  who: { name: string; telegramUserId: string },
  deps: RemoteDeps = {},
): Promise<boolean> {
  const parsed = parseCollectSwitchCommand(text);
  if (!parsed) return false;
  const send = deps.send ?? ((c: string, t: string, kb?: InlineKeyboard, r?: number) => sendTo(c, t, kb, r));
  if (!fbLeadsOn()) {
    await send(chatId, "Facebook leads is switched off on the website (FB_LEADS_ENABLED).", undefined, replyMessageId).catch(() => undefined);
    return true;
  }
  if ("error" in parsed) {
    await send(chatId, `⚠️ ${esc(parsed.error)}`, undefined, replyMessageId).catch(() => undefined);
    return true;
  }

  await ensureLeadTables();
  const now = (deps.now ?? (() => new Date()))(), at = now.toISOString();

  if (parsed.action === "set") {
    const targetVal = parsed.target ?? null;
    await db()
      .prepare(`INSERT INTO fb_leads_remote_settings(id,collect_auto_switch,collect_target,revision,updated_by,updated_at)
        VALUES(1,?,?,1,?,?)
        ON CONFLICT(id) DO UPDATE SET
          collect_auto_switch=excluded.collect_auto_switch,
          collect_target=CASE WHEN ? IS NOT NULL THEN ? ELSE fb_leads_remote_settings.collect_target END,
          revision=fb_leads_remote_settings.revision + 1,
          updated_by=excluded.updated_by,
          updated_at=excluded.updated_at`)
      .bind(
        parsed.autoSwitch ? 1 : 0,
        targetVal ?? COLLECT_TARGET_DEFAULT,
        who.name.slice(0, 80),
        at,
        targetVal,
        targetVal,
      )
      .run();
  }

  const [settings, client] = await Promise.all([readRemoteSettings(), latestRemoteClient()]);
  const { online, ageSec } = clientOnlineInfo(client, now);

  let autoSwitchLine = `Auto-switch: <b>${settings.collectAutoSwitch ? "ON" : "OFF"}</b>`;
  if (
    online
    && client
    && (client.settings_revision ?? 0) >= settings.revision
    && client.collect_auto_switch !== null
    && client.collect_auto_switch !== undefined
  ) {
    const localAuto = Boolean(client.collect_auto_switch);
    const localTarget = client.collect_target ?? settings.collectTarget;
    if (localAuto !== settings.collectAutoSwitch || localTarget !== settings.collectTarget) {
      autoSwitchLine += ` (Chrome local: ${localAuto ? "ON" : "OFF"}, ${localTarget} leads/group)`;
    }
  }

  const dayStart = thaiDayStart(now);
  const runsLine = client && client.last_seen_at >= dayStart
    ? `Remaining daily runs: <b>${Math.max(0, MAX_COLLECT_RUNS_PER_DAY - (client.collect_runs_today ?? 0))} / ${MAX_COLLECT_RUNS_PER_DAY}</b>`
    : `Remaining daily runs: unknown (Chrome last seen ${esc(formatAgeLabel(ageSec))})`;

  const syncLine = online && client
    ? `🟢 Chrome online (${ageSec}s ago)`
    : "🔴 Chrome offline (will apply when Chrome reconnects)";

  const header = parsed.action === "set"
    ? "⚙️ <b>Collect auto-switch updated</b>"
    : "⚙️ <b>Collect auto-switch settings</b>";

  const lines = [
    header,
    autoSwitchLine,
    `Per-group limit: <b>${settings.collectTarget}</b> lead posts/group`,
    runsLine,
    syncLine,
    "Usage: /collect_switch 50 · /collect_switch on · /collect_switch off",
  ];
  await send(chatId, lines.join("\n"), undefined, replyMessageId).catch(() => undefined);
  return true;
}

/** Handles /reply_queue in Comment or Admin group (team-only auth verified by webhook). */
export async function handleReplyQueueCommand(
  text: string,
  chatId: string,
  replyMessageId: number,
  deps: RemoteDeps = {},
): Promise<boolean> {
  if (!parseReplyQueueCommand(text)) return false;
  const send = deps.send ?? ((c: string, t: string, kb?: InlineKeyboard, r?: number) => sendTo(c, t, kb, r));
  if (!fbLeadsOn() || !replyQueueOn()) {
    await send(chatId, "Reply Queue is switched off on the website (FB_LEADS_REPLY_QUEUE_ENABLED).", undefined, replyMessageId).catch(() => undefined);
    return true;
  }
  await ensureLeadTables();
  const now = (deps.now ?? (() => new Date()))();
  await cleanupRemoteCommands(now, deps);
  const card = await buildReplyQueueCard(now);
  await send(chatId, card.text, card.keyboard, replyMessageId).catch(() => undefined);
  return true;
}

/** Handles fbrc_start / fbrc_stop / fbrc_status inline callbacks in Comment or Admin group (team-only auth verified by webhook). */
export async function handleRemoteCallback(
  rawData: string,
  who: { name: string; telegramUserId: string },
  queryId: string,
  chatId: string,
  messageId: number | undefined,
  deps: RemoteDeps = {},
) {
  const answer = deps.answer ?? answerCallback;
  const send = deps.send ?? ((c: string, t: string, kb?: InlineKeyboard, r?: number) => sendTo(c, t, kb, r));
  const edit = deps.edit ?? ((c: string, mid: number, t: string, kb?: InlineKeyboard) => editIn(c, mid, t, kb));

  const action = parseRemoteCallback(rawData);
  if (!action) return answer(queryId, "Unknown action.", true);
  if (!fbLeadsOn() || !replyQueueOn()) {
    return answer(queryId, "Reply Queue is switched off on the website (FB_LEADS_REPLY_QUEUE_ENABLED).", true);
  }

  await ensureLeadTables();
  const now = (deps.now ?? (() => new Date()))(), at = now.toISOString();
  await cleanupRemoteCommands(now, deps);

  const isStatusCard = Boolean(messageId && deps.existingText && deps.existingText.includes(REPLY_QUEUE_CARD_TITLE));

  if (action === "status") {
    const card = await buildReplyQueueCard(now);
    if (isStatusCard && messageId) {
      await edit(chatId, messageId, card.text, card.keyboard).catch(async () => {
        await send(chatId, card.text, card.keyboard, messageId).catch(() => undefined);
      });
    } else {
      await send(chatId, card.text, card.keyboard, messageId).catch(() => undefined);
    }
    return answer(queryId, "Status refreshed.");
  }

  if (await remoteSpamExceeded(now)) {
    return answer(queryId, `Too many remote commands (max ${REMOTE_CMD_SPAM_MAX} per ${REMOTE_CMD_SPAM_WINDOW_MIN} min). Wait a bit.`, true);
  }

  const client = await latestRemoteClient();
  const { online, ageSec } = clientOnlineInfo(client, now);
  if (online && client?.active_state === "paused") {
    return answer(queryId, "Chrome extension is paused. Unpause it in Chrome first.", true);
  }

  if (action === "start") {
    const [existingStart, pendingStop, activeCollect] = await Promise.all([
      db()
        .prepare("SELECT id FROM fb_leads_remote_commands WHERE kind='reply_start' AND ((status='pending' AND expires_at>?) OR status='claimed') LIMIT 1")
        .bind(at)
        .first<{ id: string }>(),
      db()
        .prepare("SELECT id FROM fb_leads_remote_commands WHERE kind='reply_stop' AND ((status='pending' AND expires_at>?) OR status='claimed') LIMIT 1")
        .bind(at)
        .first<{ id: string }>(),
      db()
        .prepare("SELECT id FROM fb_leads_remote_commands WHERE kind IN ('collect_next','collect_group') AND status='claimed' LIMIT 1")
        .bind()
        .first<{ id: string }>(),
    ]);
    if (existingStart) return answer(queryId, "Reply Queue start is already queued or running.", true);
    if (online && client?.reply_active === 1 && !pendingStop) return answer(queryId, "Reply Queue is already active in Chrome.", true);
    if (activeCollect) return answer(queryId, "Collect is currently running in Chrome. Wait for it to finish first.", true);
  } else {
    const existingStop = await db()
      .prepare("SELECT id FROM fb_leads_remote_commands WHERE kind='reply_stop' AND ((status='pending' AND expires_at>?) OR status='claimed') LIMIT 1")
      .bind(at)
      .first<{ id: string }>();
    if (existingStop) return answer(queryId, "Reply Queue stop is already queued or running.", true);
  }

  const kind: RemoteCommandKind = action === "start" ? "reply_start" : "reply_stop";
  const id = randomRemoteId();
  const expiresAt = new Date(now.getTime() + REMOTE_CMD_PENDING_TTL_MIN * 60_000).toISOString();
  await db()
    .prepare(`INSERT INTO fb_leads_remote_commands(id,kind,group_key,chat_id,reply_message_id,status_message_id,requested_by,requested_by_id,status,expires_at,created_at,updated_at)
      VALUES(?,?,NULL,?,?,?,?,?,'pending',?,?,?)`)
    .bind(id, kind, chatId, messageId ?? null, isStatusCard ? messageId ?? null : null, who.name.slice(0, 80), who.telegramUserId, expiresAt, at, at)
    .run();

  if (online) {
    await send(
      chatId,
      kind === "reply_start"
        ? "🚀 <b>Queued Start Reply Queue</b>. Chrome will pick it up within ~30s."
        : "⏹ <b>Queued Stop Reply Queue</b>. Chrome will stop within ~30s.",
      undefined,
      messageId,
    ).catch(() => undefined);
    return answer(queryId, kind === "reply_start" ? "Queued Start Reply Queue." : "Queued Stop Reply Queue.");
  }

  const seen = ageSec === null ? "never" : formatAgeLabel(ageSec);
  await send(
    chatId,
    `⏳ Queued (expires in ${REMOTE_CMD_PENDING_TTL_MIN} min), but Chrome was last seen ${esc(seen)}. Keep Chrome open with 'Allow Telegram remote commands' enabled in Settings.`,
    undefined,
    messageId,
  ).catch(() => undefined);
  return answer(queryId, "Queued (Chrome offline — expires in 10 min).");
}
