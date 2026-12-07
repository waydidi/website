import { env } from "cloudflare:workers";
import { ensureFoundationTables, logActivity } from "./activity-log";
import {
  classifyMetaErrorCode,
  WHATSAPP_BOT_BURST_1H_LIMIT,
  WHATSAPP_BOT_BURST_60S_LIMIT,
  type ExtendedDeliveryStatus,
} from "./whatsapp-rules";

// WhatsApp Meta Anti-Ban Shield runtime state: recipient guards (opt-out, undeliverable, cooldowns),
// global error-code circuit breaker (131048), per-user bot burst cap, and suppressed delivery tracking.

type Stmt = {
  bind: (...v: unknown[]) => Stmt;
  first: <T>() => Promise<T | null>;
  all: <T>() => Promise<{ results: T[] }>;
  run: () => Promise<{ meta?: { changes?: number } }>;
};
type Db = { prepare: (sql: string) => Stmt; batch: (s: Stmt[]) => Promise<unknown> };
const db = () => env.DB as unknown as Db;

export const GLOBAL_CIRCUIT_KEY = "whatsapp_global";

let readyForDb: Db | null = null;
let readyPromise: Promise<void> | null = null;

let wave2ReadyForDb: Db | null = null;
let wave2ReadyPromise: Promise<void> | null = null;

/**
 * Idempotent bootstrap matching drizzle/0148_whatsapp_wave2_multimodal_quotes.sql so Wave 2
 * multimodal & multi-leg/hourly quote columns work safely before remote D1 migrations run.
 */
export function ensureWave2Tables(): Promise<void> {
  const current = db();
  if (wave2ReadyForDb === current && wave2ReadyPromise) return wave2ReadyPromise;
  wave2ReadyForDb = current;
  wave2ReadyPromise = (async () => {
    await ensureWhatsAppShieldTables();
    const alters = [
      "ALTER TABLE whatsapp_media ADD COLUMN media_category TEXT",
      "ALTER TABLE whatsapp_media ADD COLUMN status TEXT NOT NULL DEFAULT 'received'",
      "ALTER TABLE whatsapp_media ADD COLUMN file_key TEXT",
      "ALTER TABLE whatsapp_media ADD COLUMN extracted_json TEXT",
      "ALTER TABLE whatsapp_media ADD COLUMN slip_id TEXT",
      "ALTER TABLE whatsapp_media ADD COLUMN processed_at TEXT",
      "ALTER TABLE ai_quote_drafts ADD COLUMN service_type TEXT NOT NULL DEFAULT 'transfer'",
      "ALTER TABLE ai_quote_drafts ADD COLUMN city TEXT",
      "ALTER TABLE ai_quote_drafts ADD COLUMN hours INTEGER",
      "ALTER TABLE ai_quote_drafts ADD COLUMN legs_json TEXT",
      "ALTER TABLE crm_quotes ADD COLUMN service_type TEXT NOT NULL DEFAULT 'transfer'",
      "ALTER TABLE crm_quotes ADD COLUMN hours INTEGER",
      "ALTER TABLE crm_quotes ADD COLUMN legs_json TEXT",
    ];
    for (const sql of alters) {
      await current.prepare(sql).run().catch(() => undefined);
    }
  })().catch((error) => {
    wave2ReadyForDb = null;
    wave2ReadyPromise = null;
    throw error;
  });
  return wave2ReadyPromise;
}

/**
 * Idempotent bootstrap matching drizzle/0147_whatsapp_antiban_shield.sql so every anti-ban
 * guard works safely even before remote D1 migrations are applied.
 */
export function ensureWhatsAppShieldTables(): Promise<void> {
  const current = db();
  if (readyForDb === current && readyPromise) return readyPromise;
  readyForDb = current;
  readyPromise = (async () => {
    await ensureFoundationTables();
    await current.batch([
      current.prepare(
        `CREATE TABLE IF NOT EXISTS whatsapp_recipient_guards (
          channel_user_id TEXT PRIMARY KEY,
          opted_out INTEGER NOT NULL DEFAULT 0,
          opted_out_at TEXT,
          undeliverable INTEGER NOT NULL DEFAULT 0,
          undeliverable_at TEXT,
          marketing_cooldown_until TEXT,
          pair_cooldown_until TEXT,
          last_error_code TEXT,
          updated_at TEXT NOT NULL
        )`,
      ),
      current.prepare(
        `CREATE TABLE IF NOT EXISTS whatsapp_circuit_state (
          key TEXT PRIMARY KEY,
          tripped_until TEXT,
          error_count INTEGER NOT NULL DEFAULT 0,
          window_started_at TEXT,
          last_error_code TEXT,
          updated_at TEXT NOT NULL
        )`,
      ),
    ]);
    for (const alter of [
      "ALTER TABLE website_conversations ADD COLUMN whatsapp_opted_out INTEGER NOT NULL DEFAULT 0",
      "ALTER TABLE website_conversations ADD COLUMN whatsapp_opted_out_at TEXT",
      "ALTER TABLE website_conversations ADD COLUMN bot_pause_reason TEXT",
    ]) {
      await current.prepare(alter).run().catch(() => undefined);
    }
    const deliverySchema = await current
      .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='channel_delivery_status'")
      .first<{ sql: string | null }>()
      .catch(() => null);
    if (deliverySchema?.sql && !deliverySchema.sql.includes("suppressed_opt_out")) {
      await current.batch([
        current.prepare(
          `CREATE TABLE IF NOT EXISTS channel_delivery_status_v2 (
            channel_message_id TEXT PRIMARY KEY,
            channel TEXT NOT NULL,
            status TEXT NOT NULL CHECK(status IN ('sent','delivered','read','failed','outside_window','suppressed_opt_out','suppressed_circuit_breaker')),
            error_code TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          )`,
        ),
        current.prepare(
          `INSERT OR IGNORE INTO channel_delivery_status_v2 (channel_message_id, channel, status, error_code, created_at, updated_at)
           SELECT channel_message_id, channel, status, error_code, created_at, updated_at FROM channel_delivery_status`,
        ),
        current.prepare("DROP TABLE channel_delivery_status"),
        current.prepare("ALTER TABLE channel_delivery_status_v2 RENAME TO channel_delivery_status"),
      ]);
    }
  })().catch((error) => {
    readyForDb = null;
    readyPromise = null;
    throw error;
  });
  return readyPromise;
}

export type RecipientGuardRow = {
  channel_user_id: string;
  opted_out: number;
  opted_out_at: string | null;
  undeliverable: number;
  undeliverable_at: string | null;
  marketing_cooldown_until: string | null;
  pair_cooldown_until: string | null;
  last_error_code: string | null;
  updated_at: string;
};

export type CircuitStateRow = {
  key: string;
  tripped_until: string | null;
  error_count: number;
  window_started_at: string | null;
  last_error_code: string | null;
  updated_at: string;
};

export async function getRecipientGuard(channelUserId: string | null | undefined): Promise<RecipientGuardRow | null> {
  if (!channelUserId) return null;
  await ensureWhatsAppShieldTables();
  return db()
    .prepare("SELECT * FROM whatsapp_recipient_guards WHERE channel_user_id=?")
    .bind(channelUserId)
    .first<RecipientGuardRow>();
}

export async function isGlobalCircuitTripped(nowMs = Date.now()): Promise<{
  tripped: boolean;
  trippedUntil: string | null;
  lastErrorCode: string | null;
}> {
  await ensureWhatsAppShieldTables();
  const row = await db()
    .prepare("SELECT * FROM whatsapp_circuit_state WHERE key=?")
    .bind(GLOBAL_CIRCUIT_KEY)
    .first<CircuitStateRow>();
  const untilMs = row?.tripped_until ? Date.parse(row.tripped_until) : NaN;
  const tripped = Number.isFinite(untilMs) && untilMs > nowMs;
  return {
    tripped,
    trippedUntil: tripped ? row!.tripped_until : null,
    lastErrorCode: row?.last_error_code ?? null,
  };
}

/** Records or updates a delivery status entry for suppressed / failed / sent WhatsApp messages. */
export async function recordExtendedDeliveryStatus(
  channelMessageId: string,
  status: ExtendedDeliveryStatus,
  errorCode: string | null = null,
  nowIso = new Date().toISOString(),
) {
  if (!channelMessageId) return;
  await ensureWhatsAppShieldTables();
  const code = errorCode ? errorCode.slice(0, 40) : null;
  await db()
    .prepare(
      `INSERT INTO channel_delivery_status(channel_message_id,channel,status,error_code,created_at,updated_at)
       VALUES(?,'whatsapp',?,?,?,?)
       ON CONFLICT(channel_message_id) DO UPDATE SET status=excluded.status,error_code=COALESCE(excluded.error_code,channel_delivery_status.error_code),updated_at=excluded.updated_at`,
    )
    .bind(channelMessageId, status, code, nowIso, nowIso)
    .run();
}

async function alertOwnerTelegram(html: string) {
  try {
    const tg = await import("@/lib/telegram/client");
    if (tg.telegramConfigured()) await tg.sendCard(html).catch(() => undefined);
  } catch {
    /* never block or throw on owner alert */
  }
}

/**
 * Applies deterministic Meta WhatsApp error-code protections (circuit breaker, recipient cooldowns,
 * undeliverable flagging, and urgent Telegram owner alerts). Called on both sync API throws and
 * async status webhooks.
 */
export async function recordWhatsAppMetaError(input: {
  code: string | number | null | undefined;
  channelUserId?: string | null;
  conversationId?: string | null;
  messageId?: string | null;
  source: "send" | "webhook_status";
  now?: Date;
}) {
  await ensureWhatsAppShieldTables();
  const action = classifyMetaErrorCode(input.code);
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  if (action.kind === "spam_quality_warning") {
    const existing = await db()
      .prepare("SELECT * FROM whatsapp_circuit_state WHERE key=?")
      .bind(GLOBAL_CIRCUIT_KEY)
      .first<CircuitStateRow>();
    const windowMs = action.tripWindowMs ?? 15 * 60_000;
    const withinWindow =
      existing?.window_started_at &&
      Number.isFinite(Date.parse(existing.window_started_at)) &&
      nowMs - Date.parse(existing.window_started_at) <= windowMs;
    const nextCount = withinWindow ? (existing?.error_count ?? 0) + 1 : 1;
    const windowStart = withinWindow ? existing!.window_started_at! : nowIso;
    const shouldTrip = nextCount >= (action.tripThreshold ?? 2);
    const trippedUntil = shouldTrip
      ? new Date(nowMs + (action.tripDurationMs ?? 60 * 60_000)).toISOString()
      : existing?.tripped_until ?? null;

    await db()
      .prepare(
        `INSERT INTO whatsapp_circuit_state(key,tripped_until,error_count,window_started_at,last_error_code,updated_at)
         VALUES(?,?,?,?,?,?)
         ON CONFLICT(key) DO UPDATE SET
           tripped_until=excluded.tripped_until,
           error_count=excluded.error_count,
           window_started_at=excluded.window_started_at,
           last_error_code=excluded.last_error_code,
           updated_at=excluded.updated_at`,
      )
      .bind(GLOBAL_CIRCUIT_KEY, trippedUntil, nextCount, windowStart, action.code, nowIso)
      .run();

    await logActivity({
      event: "security",
      status: "error",
      actor: "whatsapp",
      channel: "whatsapp",
      conversationId: input.conversationId ?? null,
      summary: shouldTrip
        ? `WhatsApp quality warning 131048 (${nextCount}x in 15m): global automated circuit breaker tripped until ${trippedUntil}`
        : `WhatsApp quality warning 131048 (${nextCount}x in 15m): check WhatsApp Manager immediately`,
      detail: { errorCode: action.code, source: input.source, errorCount: nextCount, tripped: shouldTrip, trippedUntil },
    });

    await alertOwnerTelegram(
      shouldTrip
        ? `<b>🚨 WhatsApp quality warning (131048) — Circuit breaker ON</b>\nMeta reported spam/quality limit ${nextCount} times within 15 minutes. Automated WhatsApp bot replies are paused until <code>${trippedUntil}</code>. Check WhatsApp Manager immediately.`
        : `<b>⚠️ WhatsApp quality warning (131048)</b>\nMeta returned spam/quality warning 131048. Check WhatsApp Manager quality rating immediately (a second occurrence within 15 min will trip the automated circuit breaker).`,
    );
    return { action, tripped: shouldTrip, trippedUntil };
  }

  if (action.marketingCooldownMs && input.channelUserId) {
    const until = new Date(nowMs + action.marketingCooldownMs).toISOString();
    await db()
      .prepare(
        `INSERT INTO whatsapp_recipient_guards(channel_user_id,marketing_cooldown_until,last_error_code,updated_at)
         VALUES(?,?,?,?)
         ON CONFLICT(channel_user_id) DO UPDATE SET
           marketing_cooldown_until=CASE
             WHEN whatsapp_recipient_guards.marketing_cooldown_until IS NULL OR excluded.marketing_cooldown_until > whatsapp_recipient_guards.marketing_cooldown_until
             THEN excluded.marketing_cooldown_until ELSE whatsapp_recipient_guards.marketing_cooldown_until END,
           last_error_code=excluded.last_error_code,
           updated_at=excluded.updated_at`,
      )
      .bind(input.channelUserId, until, action.code, nowIso)
      .run();
    await logActivity({
      event: "send_failed",
      status: "error",
      actor: "whatsapp",
      channel: "whatsapp",
      conversationId: input.conversationId ?? null,
      summary: `WhatsApp error ${action.code}: marketing cooldown set until ${until}`,
      detail: { errorCode: action.code, source: input.source, marketingCooldownUntil: until },
    });
    return { action, tripped: false, trippedUntil: null };
  }

  if (action.markUndeliverable && input.channelUserId) {
    await db()
      .prepare(
        `INSERT INTO whatsapp_recipient_guards(channel_user_id,undeliverable,undeliverable_at,last_error_code,updated_at)
         VALUES(?,1,?,?,?)
         ON CONFLICT(channel_user_id) DO UPDATE SET
           undeliverable=1,
           undeliverable_at=excluded.undeliverable_at,
           last_error_code=excluded.last_error_code,
           updated_at=excluded.updated_at`,
      )
      .bind(input.channelUserId, nowIso, action.code, nowIso)
      .run();
    return { action, tripped: false, trippedUntil: null };
  }

  if (action.pairCooldownMs && input.channelUserId) {
    const until = new Date(nowMs + action.pairCooldownMs).toISOString();
    await db()
      .prepare(
        `INSERT INTO whatsapp_recipient_guards(channel_user_id,pair_cooldown_until,last_error_code,updated_at)
         VALUES(?,?,?,?)
         ON CONFLICT(channel_user_id) DO UPDATE SET
           pair_cooldown_until=CASE
             WHEN whatsapp_recipient_guards.pair_cooldown_until IS NULL OR excluded.pair_cooldown_until > whatsapp_recipient_guards.pair_cooldown_until
             THEN excluded.pair_cooldown_until ELSE whatsapp_recipient_guards.pair_cooldown_until END,
           last_error_code=excluded.last_error_code,
           updated_at=excluded.updated_at`,
      )
      .bind(input.channelUserId, until, action.code, nowIso)
      .run();
    await logActivity({
      event: "send_failed",
      status: "error",
      actor: "whatsapp",
      channel: "whatsapp",
      conversationId: input.conversationId ?? null,
      summary: `WhatsApp pair rate limit 131056: cooldown set until ${until}`,
      detail: { errorCode: action.code, source: input.source, pairCooldownUntil: until },
    });
    return { action, tripped: false, trippedUntil: null };
  }

  if (action.kind === "throughput_rate_limit") {
    await logActivity({
      event: "send_failed",
      status: "error",
      actor: "whatsapp",
      channel: "whatsapp",
      conversationId: input.conversationId ?? null,
      summary: "WhatsApp transient throughput rate limit (130429); backing off without tight retry",
      detail: { errorCode: action.code, source: input.source, transient: true },
    });
    return { action, tripped: false, trippedUntil: null };
  }

  if (action.kind === "outside_window") {
    if (input.messageId) await recordExtendedDeliveryStatus(input.messageId, "outside_window", action.code, nowIso);
    await logActivity({
      event: "send_suppressed",
      status: "suppressed",
      actor: "whatsapp",
      channel: "whatsapp",
      conversationId: input.conversationId ?? null,
      summary: "WhatsApp reported 131047 (outside 24h customer-service window)",
      detail: { errorCode: action.code, source: input.source },
    });
    return { action, tripped: false, trippedUntil: null };
  }

  return { action, tripped: false, trippedUntil: null };
}

/** Auto-clears recipient `undeliverable` flag (131026) once the customer sends a fresh inbound WhatsApp message. */
export async function clearRecipientUndeliverable(channelUserId: string | null | undefined) {
  if (!channelUserId) return;
  await ensureWhatsAppShieldTables();
  await db()
    .prepare(
      "UPDATE whatsapp_recipient_guards SET undeliverable=0,undeliverable_at=NULL,updated_at=? WHERE channel_user_id=? AND undeliverable=1",
    )
    .bind(new Date().toISOString(), channelUserId)
    .run();
}

/** Persists WhatsApp STOP (opt-out) or START (re-opt-in) state across conversation, recipient guard & CRM contact. */
export async function setWhatsAppOptOut(
  conversationId: string,
  channelUserId: string,
  optedOut: boolean,
  phone?: string | null,
  now = new Date(),
) {
  await ensureWhatsAppShieldTables();
  const nowIso = now.toISOString();
  if (optedOut) {
    await db().batch([
      db()
        .prepare(
          `UPDATE website_conversations
           SET whatsapp_opted_out=1,whatsapp_opted_out_at=?,bot_paused=1,bot_pause_reason='opted_out',bot_thinking_at=NULL,updated_at=?
           WHERE id=?`,
        )
        .bind(nowIso, nowIso, conversationId),
      db()
        .prepare(
          `INSERT INTO whatsapp_recipient_guards(channel_user_id,opted_out,opted_out_at,updated_at)
           VALUES(?,1,?,?)
           ON CONFLICT(channel_user_id) DO UPDATE SET opted_out=1,opted_out_at=excluded.opted_out_at,updated_at=excluded.updated_at`,
        )
        .bind(channelUserId, nowIso, nowIso),
    ]);
    const cleanPhone = (phone ?? `+${channelUserId}`).trim();
    const digits = channelUserId.replace(/\D/g, "");
    await db()
      .prepare(
        "UPDATE crm_contacts SET marketing_opt_in=0,updated_at=? WHERE phone=? OR phone=? OR REPLACE(REPLACE(phone,'+',''),' ','')=?",
      )
      .bind(nowIso, cleanPhone, `+${digits}`, digits)
      .run()
      .catch(() => undefined);
    await logActivity({
      event: "mode_change",
      status: "ok",
      actor: "whatsapp",
      channel: "whatsapp",
      conversationId,
      summary: "Customer opted out via WhatsApp STOP; automated messages paused",
      detail: { optedOut: true, reason: "opted_out" },
    });
  } else {
    await db().batch([
      db()
        .prepare(
          `UPDATE website_conversations
           SET whatsapp_opted_out=0,bot_paused=0,bot_pause_reason=CASE WHEN bot_pause_reason='opted_out' THEN NULL ELSE bot_pause_reason END,updated_at=?
           WHERE id=?`,
        )
        .bind(nowIso, conversationId),
      db()
        .prepare(
          `INSERT INTO whatsapp_recipient_guards(channel_user_id,opted_out,opted_out_at,updated_at)
           VALUES(?,0,NULL,?)
           ON CONFLICT(channel_user_id) DO UPDATE SET opted_out=0,updated_at=excluded.updated_at`,
        )
        .bind(channelUserId, nowIso),
    ]);
    const cleanPhone = (phone ?? `+${channelUserId}`).trim();
    const digits = channelUserId.replace(/\D/g, "");
    await db()
      .prepare(
        "UPDATE crm_contacts SET marketing_opt_in=1,updated_at=? WHERE phone=? OR phone=? OR REPLACE(REPLACE(phone,'+',''),' ','')=?",
      )
      .bind(nowIso, cleanPhone, `+${digits}`, digits)
      .run()
      .catch(() => undefined);
    await logActivity({
      event: "mode_change",
      status: "ok",
      actor: "whatsapp",
      channel: "whatsapp",
      conversationId,
      summary: "Customer re-enabled automated WhatsApp messages via START",
      detail: { optedOut: false },
    });
  }
}

export type OutboundGuardResult =
  | { allowed: true }
  | {
      allowed: false;
      status: "suppressed_opt_out" | "suppressed_circuit_breaker";
      errorCode: string;
      reason: string;
    };

/**
 * Enforces all pre-send automated bot guards for WhatsApp:
 * 1) Opt-out suppression
 * 2) Global 131048 circuit breaker
 * 3) Recipient undeliverable (131026) or pair cooldown (131056)
 * 4) Per-conversation/recipient bot burst cap (max 3/60s, max 15/hour)
 */
export async function checkBotOutboundGuards(
  conversationId: string,
  channelUserId: string | null | undefined,
  currentMessageId: string,
  now = new Date(),
): Promise<OutboundGuardResult> {
  await ensureWhatsAppShieldTables();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  const conv = await db()
    .prepare("SELECT whatsapp_opted_out,public_id FROM website_conversations WHERE id=?")
    .bind(conversationId)
    .first<{ whatsapp_opted_out?: number; public_id?: string | null }>();
  const guard = await getRecipientGuard(channelUserId);

  if (conv?.whatsapp_opted_out === 1 || guard?.opted_out === 1) {
    return {
      allowed: false,
      status: "suppressed_opt_out",
      errorCode: "opted_out",
      reason: "Automated WhatsApp message blocked: customer opted out (STOP)",
    };
  }

  const circuit = await isGlobalCircuitTripped(nowMs);
  if (circuit.tripped) {
    return {
      allowed: false,
      status: "suppressed_circuit_breaker",
      errorCode: circuit.lastErrorCode ?? "131048",
      reason: `Automated WhatsApp message blocked: global circuit breaker active until ${circuit.trippedUntil}`,
    };
  }

  if (guard?.undeliverable === 1) {
    return {
      allowed: false,
      status: "suppressed_circuit_breaker",
      errorCode: "131026",
      reason: "Automated WhatsApp message blocked: recipient previously marked undeliverable (131026)",
    };
  }

  if (guard?.pair_cooldown_until && Date.parse(guard.pair_cooldown_until) > nowMs) {
    return {
      allowed: false,
      status: "suppressed_circuit_breaker",
      errorCode: "131056",
      reason: `Automated WhatsApp message blocked: pair rate-limit cooldown until ${guard.pair_cooldown_until}`,
    };
  }

  // Per-user automated bot burst cap: count already-delivered bot messages in the last 60s and 1h.
  const since60s = new Date(nowMs - 60_000).toISOString();
  const since1h = new Date(nowMs - 3_600_000).toISOString();
  const counts = channelUserId
    ? await db()
        .prepare(
          `SELECT
             SUM(CASE WHEN m.created_at >= ? THEN 1 ELSE 0 END) AS last60s,
             COUNT(*) AS last1h
           FROM website_chat_messages m
           JOIN website_conversations c ON c.id = m.conversation_id
           WHERE c.channel = 'whatsapp'
             AND (c.id = ? OR c.channel_user_id = ?)
             AND m.is_bot = 1
             AND m.id <> ?
             AND m.created_at >= ?
             AND COALESCE(m.channel_message_id, '') NOT LIKE 'suppressed_%'
             AND COALESCE(m.channel_message_id, '') <> 'outside_window'`,
        )
        .bind(since60s, conversationId, channelUserId, currentMessageId, since1h)
        .first<{ last60s: number | null; last1h: number | null }>()
    : await db()
        .prepare(
          `SELECT
             SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS last60s,
             COUNT(*) AS last1h
           FROM website_chat_messages
           WHERE conversation_id = ?
             AND is_bot = 1
             AND id <> ?
             AND created_at >= ?
             AND COALESCE(channel_message_id, '') NOT LIKE 'suppressed_%'
             AND COALESCE(channel_message_id, '') <> 'outside_window'`,
        )
        .bind(since60s, conversationId, currentMessageId, since1h)
        .first<{ last60s: number | null; last1h: number | null }>();

  const sent60s = Number(counts?.last60s ?? 0);
  const sent1h = Number(counts?.last1h ?? 0);
  if (sent60s >= WHATSAPP_BOT_BURST_60S_LIMIT || sent1h >= WHATSAPP_BOT_BURST_1H_LIMIT) {
    await db()
      .prepare("UPDATE website_conversations SET bot_paused=1,bot_pause_reason='burst_cap',bot_thinking_at=NULL,updated_at=? WHERE id=?")
      .bind(nowIso, conversationId)
      .run();
    const detailText =
      sent60s >= WHATSAPP_BOT_BURST_60S_LIMIT
        ? `${sent60s} bot messages in 60s (cap ${WHATSAPP_BOT_BURST_60S_LIMIT})`
        : `${sent1h} bot messages in 1h (cap ${WHATSAPP_BOT_BURST_1H_LIMIT})`;
    await logActivity({
      event: "security",
      status: "suppressed",
      actor: "system",
      channel: "whatsapp",
      conversationId,
      summary: `WhatsApp bot burst cap tripped (${detailText}); bot paused`,
      detail: { sent60s, sent1h, reason: "burst_cap" },
    });
    await alertOwnerTelegram(
      `<b>⚠️ WhatsApp bot burst cap tripped</b>\nChat <b>${conv?.public_id ?? conversationId}</b> hit ${detailText}. Waydidi Assistant has been paused for this chat.`,
    );
    return {
      allowed: false,
      status: "suppressed_circuit_breaker",
      errorCode: "burst_cap",
      reason: `Automated WhatsApp message blocked: burst cap tripped (${detailText})`,
    };
  }

  return { allowed: true };
}

/**
 * Pre-send guard for approved WhatsApp templates (Utility and Marketing):
 * - Global 131048 circuit breaker, undeliverable (131026), and pair cooldown (131056) block ALL templates.
 * - Marketing templates are ALWAYS blocked when opted_out=1 (never overridable) or marketing_cooldown_until (131049/130472) is active.
 * - Utility templates are blocked when opted_out=1 UNLESS activePaidBookingOverride === true (active paid booking alerts only).
 */
export async function checkTemplateOutboundGuards(input: {
  conversationId: string;
  channelUserId: string | null | undefined;
  category: "utility" | "marketing";
  activePaidBookingOverride?: boolean;
  now?: Date;
}): Promise<OutboundGuardResult> {
  await ensureWhatsAppShieldTables();
  const nowMs = (input.now ?? new Date()).getTime();
  const conv = await db()
    .prepare("SELECT whatsapp_opted_out FROM website_conversations WHERE id=?")
    .bind(input.conversationId)
    .first<{ whatsapp_opted_out?: number }>();
  const guard = await getRecipientGuard(input.channelUserId);

  const optedOut = conv?.whatsapp_opted_out === 1 || guard?.opted_out === 1;
  if (optedOut) {
    if (input.category === "marketing" || !input.activePaidBookingOverride) {
      return {
        allowed: false,
        status: "suppressed_opt_out",
        errorCode: "opted_out",
        reason:
          input.category === "marketing"
            ? "Marketing template blocked: customer opted out (never overridable)"
            : "Utility template blocked: customer opted out (enable active paid booking override only for confirmed paid trip updates)",
      };
    }
  }

  const circuit = await isGlobalCircuitTripped(nowMs);
  if (circuit.tripped) {
    return {
      allowed: false,
      status: "suppressed_circuit_breaker",
      errorCode: circuit.lastErrorCode ?? "131048",
      reason: `Template blocked: global WhatsApp circuit breaker active until ${circuit.trippedUntil}`,
    };
  }

  if (guard?.undeliverable === 1) {
    return {
      allowed: false,
      status: "suppressed_circuit_breaker",
      errorCode: "131026",
      reason: "Template blocked: recipient previously marked undeliverable (131026)",
    };
  }

  if (guard?.pair_cooldown_until && Date.parse(guard.pair_cooldown_until) > nowMs) {
    return {
      allowed: false,
      status: "suppressed_circuit_breaker",
      errorCode: "131056",
      reason: `Template blocked: pair rate-limit cooldown active until ${guard.pair_cooldown_until}`,
    };
  }

  if (
    input.category === "marketing" &&
    guard?.marketing_cooldown_until &&
    Date.parse(guard.marketing_cooldown_until) > nowMs
  ) {
    return {
      allowed: false,
      status: "suppressed_circuit_breaker",
      errorCode: guard.last_error_code ?? "131049",
      reason: `Marketing template blocked: Meta marketing cooldown active until ${guard.marketing_cooldown_until}`,
    };
  }

  return { allowed: true };
}
