import { ensureReliabilityTables, reliabilityDb, rememberTelegramRoute } from "./telegram/reliability-db";
import { env } from "cloudflare:workers";
import { SITE_URL } from "@/lib/site";
import { deliverToChannel, WhatsAppApiError } from "@/lib/channels";
import { ensureFoundationTables, logActivity } from "@/lib/sales-ai/activity-log";
import { whatsappWindowOpen, type ExtendedDeliveryStatus } from "@/lib/sales-ai/whatsapp-rules";
import {
  checkBotOutboundGuards,
  ensureWave2Tables,
  ensureWhatsAppShieldTables,
  recordExtendedDeliveryStatus,
  recordWhatsAppMetaError,
} from "@/lib/sales-ai/whatsapp-health";
import { ASSISTANT_NAME } from "@/lib/cee/name";
import { editCard, sendCard, sendPrivate, sendPreparedTelegram, telegramChatId as teamTelegramChatId, telegramConfigured, TelegramDeliveryError } from "@/lib/telegram/client";
import { ensureTelegramMessages, readTelegramMessage, freezeTelegramMessage, ownsTelegramMessage, telegramMessageGuard, telegramMessageOutcome, purgeTelegramMessages, type PreparedTelegram } from "@/lib/telegram/message-store";
import { telegramBudgetExpired, telegramNextAttempt, TELEGRAM_MAX_AGE_MS } from "@/lib/telegram/outbox-rules";
import { chatLinkedStatements } from "@/lib/telegram/acknowledgment-db";
import { extractRefFromText, normalizeRefParam, normalizeSubId } from "@/lib/affiliate-rules";
import { botEcho, conversationCard, conversationKeyboard, customerMessage, esc, staffEcho, type CardConversation, type ChatStatus } from "@/lib/telegram/cards";

// One canonical support conversation, stored in D1. The website widget, the admin inbox and Telegram
// are three views of the same rows; nothing is routed by name, only by conversation id.

type Stmt = { bind: (...v: unknown[]) => Stmt; first: <T>() => Promise<T | null>; all: <T>() => Promise<{ results: T[] }>; run: () => Promise<{ meta: { changes: number } }> };
const db = () => env.DB as { prepare: (sql: string) => Stmt; batch: (s: Stmt[]) => Promise<unknown> };

export type Conversation = CardConversation & {
  token_hash: string; expires_at: string; customer_id: string | null; telegram_message_id: number | null;
  assigned_staff_id: string | null; assigned_telegram_user_id: string | null; last_message_at: string | null; updated_at: string;
  bot_paused?: number; bot_state?: string | null; bot_thinking_at?: string | null; channel?: string; channel_user_id?: string | null;
  bot_lock_until?: string | null; telegram_card_at?: string | null; line_reply_token?: string | null; line_reply_token_at?: string | null;
  whatsapp_opted_out?: number; whatsapp_opted_out_at?: string | null; bot_pause_reason?: string | null;
  ref_slug?: string | null; ref_sub_id?: string | null;
};
export type WhatsAppMediaItem = {
  media_id: string;
  kind: string;
  mime_type: string | null;
  media_category: string | null;
  status: string;
  has_file: boolean;
  preview_url: string | null;
  slip_id: string | null;
  slip_review_url: "/admin/payments";
  extracted: Record<string, unknown> | null;
};

export type ChatMessage = {
  id: string; sender: "visitor" | "staff"; sender_name: string | null; is_bot?: number; card_json?: string | null;
  body: string; created_at: string; client_id: string | null; telegram_status: string | null;
  channel_message_id?: string | null;
  delivery_status?: ExtendedDeliveryStatus | null;
  delivery_error_code?: string | null;
  delivery_updated_at?: string | null;
  media?: WhatsAppMediaItem[];
};
export type Staffer = { name: string; staffId?: string | null; telegramUserId?: string | null };

export const STATUSES: ChatStatus[] = ["open", "pending", "closed"];
export const MESSAGE_COLUMNS = "id,sender,is_bot,card_json,COALESCE(sender_name,CASE WHEN sender='staff' THEN 'Waydidi team' END) sender_name,body,created_at,client_id,telegram_status,channel_message_id";
const adminUrl = (id: string) => `${SITE_URL}/admin/chat?id=${encodeURIComponent(id)}`;
const nowIso = () => new Date().toISOString();

export const conversationById = (id: string) => db().prepare("SELECT * FROM website_conversations WHERE id=?").bind(id).first<Conversation>();
export const conversationByTokenHash = (hash: string) => db().prepare("SELECT * FROM website_conversations WHERE token_hash=? AND expires_at>?").bind(hash, nowIso()).first<Conversation>();

/** WD_chat_DDMMYYYYHHMM in Bangkok time. */
export function chatIdFor(iso: string) {
  const d = new Date(Date.parse(iso) + 7 * 3600_000), p = (n: number) => String(n).padStart(2, "0");
  return `WD_chat_${p(d.getUTCDate())}${p(d.getUTCMonth() + 1)}${d.getUTCFullYear()}${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
}

const convRefColsReady = new WeakMap<object, Promise<void>>();
export function ensureConversationRefColumns() {
  const key = env.DB as unknown as object;
  const hit = convRefColsReady.get(key);
  if (hit) return hit;
  const p = (async () => {
    await db().prepare("ALTER TABLE website_conversations ADD COLUMN ref_slug TEXT").run().catch(() => undefined);
    await db().prepare("ALTER TABLE website_conversations ADD COLUMN ref_sub_id TEXT").run().catch(() => undefined);
  })();
  convRefColsReady.set(key, p);
  return p;
}

export async function setConversationRef(conversationId: string, refSlug: string | null | undefined, refSubId?: string | null) {
  const normalizedRef = normalizeRefParam(refSlug);
  if (!normalizedRef) return false;
  const normalizedSub = normalizeSubId(refSubId);
  await ensureConversationRefColumns();
  await db()
    .prepare("UPDATE website_conversations SET ref_slug=?,ref_sub_id=?,updated_at=? WHERE id=?")
    .bind(normalizedRef, normalizedSub, nowIso(), conversationId)
    .run()
    .catch(() => undefined);
  return true;
}

export async function createConversation(tokenHash: string, context: { customerId?: string | null; name?: string | null; email?: string | null; phone?: string | null; sourceUrl?: string | null; sourceTitle?: string | null; topic?: string | null; country?: string | null; channel?: string; channelUserId?: string | null; refSlug?: string | null; refSubId?: string | null }) {
  const id = crypto.randomUUID(), now = nowIso();
  for (let attempt = 0; attempt < 20; attempt++) {
    // Display id from the Bangkok start time, e.g. WD_chat_180820261024 = 18 Aug 2026, 10:24.
    // A second chat in the same minute gets _2, _3… It never grants access — the cookie token does.
    const publicId = `${chatIdFor(now)}${attempt ? `_${attempt + 1}` : ""}`;
    try {
      await db().prepare(`INSERT INTO website_conversations(id,token_hash,expires_at,created_at,updated_at,public_id,status,customer_id,customer_name,customer_email,customer_phone,source_url,source_title,topic,last_message_at,customer_country,channel,channel_user_id)
        VALUES(?,?,?,?,?,?,'open',?,?,?,?,?,?,?,?,?,?,?)`).bind(id, tokenHash, new Date(Date.now() + 30 * 86400000).toISOString(), now, now, publicId,
        context.customerId ?? null, context.name ?? null, context.email ?? null, context.phone ?? null, context.sourceUrl ?? null, context.sourceTitle ?? null, context.topic ?? null, now, context.country ?? null, context.channel ?? "web", context.channelUserId ?? null).run();
      if (context.refSlug) {
        await setConversationRef(id, context.refSlug, context.refSubId).catch(() => undefined);
      }
      // "Ask me first" (Admin → Website chat): the AI waits until someone chooses in Telegram.
      await import("@/lib/cee/ask-first").then((m) => m.gateNewConversation(id)).catch(() => false);
      return (await conversationById(id))!;
    } catch (error) { if (!/UNIQUE/i.test(String(error)) || attempt === 19) throw error; }
  }
  throw new Error("CHAT_CREATE_FAILED");
}

export const messagesFor = (conversationId: string, afterRowid = 0, limit = 200) =>
  db().prepare(`SELECT rowid AS seq,${MESSAGE_COLUMNS} FROM website_chat_messages WHERE conversation_id=? AND rowid>? ORDER BY rowid ${afterRowid > 0 ? "ASC" : "DESC"} LIMIT ?`).bind(conversationId, afterRowid, limit).all<ChatMessage & { seq: number }>().then((r) => afterRowid > 0 ? r.results : r.results.reverse());

/** Admin inbox view: attaches latest WhatsApp delivery status/error metadata and media extractions per message. */
export async function messagesWithDeliveryFor(conversationId: string, afterRowid = 0, limit = 200) {
  await ensureFoundationTables();
  await ensureWave2Tables();
  const rows = (
    await db()
      .prepare(
        `SELECT m.rowid AS seq,
                m.id, m.sender, m.is_bot, m.card_json,
                COALESCE(m.sender_name, CASE WHEN m.sender='staff' THEN 'Waydidi team' END) sender_name,
                m.body, m.created_at, m.client_id, m.telegram_status, m.channel_message_id,
                d.status AS delivery_status,
                d.error_code AS delivery_error_code,
                d.updated_at AS delivery_updated_at
         FROM website_chat_messages m
         LEFT JOIN channel_delivery_status d ON d.channel_message_id = m.channel_message_id
         WHERE m.conversation_id=? AND m.rowid>?
         ORDER BY m.rowid ${afterRowid > 0 ? "ASC" : "DESC"}
         LIMIT ?`,
      )
      .bind(conversationId, afterRowid, limit)
      .all<ChatMessage & { seq: number }>()
  ).results;
  const mediaRows = (
    await db()
      .prepare(
        `SELECT media_id, channel_message_id, kind, mime_type, media_category, status, file_key, extracted_json, slip_id
         FROM whatsapp_media
         WHERE conversation_id=?
         ORDER BY received_at ASC`,
      )
      .bind(conversationId)
      .all<{
        media_id: string;
        channel_message_id: string;
        kind: string;
        mime_type: string | null;
        media_category: string | null;
        status: string | null;
        file_key: string | null;
        extracted_json: string | null;
        slip_id: string | null;
      }>()
      .catch(() => ({ results: [] }))
  ).results;
  const mediaByMsg = new Map<string, WhatsAppMediaItem[]>();
  for (const r of mediaRows) {
    let extracted: Record<string, unknown> | null = null;
    if (r.extracted_json) {
      try {
        const parsed = JSON.parse(r.extracted_json) as unknown;
        if (parsed && typeof parsed === "object") extracted = parsed as Record<string, unknown>;
      } catch {
        extracted = null;
      }
    }
    const item: WhatsAppMediaItem = {
      media_id: r.media_id,
      kind: r.kind,
      mime_type: r.mime_type ?? null,
      media_category: r.media_category ?? null,
      status: r.status ?? "received",
      has_file: Boolean(r.file_key),
      preview_url: r.file_key ? `/api/admin/chat/media/${encodeURIComponent(r.media_id)}` : null,
      slip_id: r.slip_id ?? null,
      slip_review_url: "/admin/payments",
      extracted,
    };
    const bucket = mediaByMsg.get(r.channel_message_id) ?? [];
    bucket.push(item);
    mediaByMsg.set(r.channel_message_id, bucket);
  }
  const ordered = afterRowid > 0 ? rows : rows.reverse();
  return ordered.map((m) => {
    let deliveryStatus: ExtendedDeliveryStatus | null = m.delivery_status ?? null;
    if (!deliveryStatus && m.channel_message_id) {
      if (m.channel_message_id === "outside_window") deliveryStatus = "outside_window";
      else if (m.channel_message_id.startsWith("suppressed_opt_out")) deliveryStatus = "suppressed_opt_out";
      else if (m.channel_message_id.startsWith("suppressed_circuit_breaker")) deliveryStatus = "suppressed_circuit_breaker";
      else if (m.channel_message_id === "failed" || m.channel_message_id.startsWith("failed:")) deliveryStatus = "failed";
      else if (m.sender === "staff") deliveryStatus = "sent";
    }
    const waInboundId = m.client_id?.startsWith("whatsapp:") ? m.client_id.slice("whatsapp:".length) : null;
    const attached = (m.channel_message_id ? mediaByMsg.get(m.channel_message_id) : undefined) ?? (waInboundId ? mediaByMsg.get(waInboundId) : undefined);
    return {
      ...m,
      channel_message_id: m.channel_message_id ?? null,
      delivery_status: deliveryStatus,
      delivery_error_code: m.delivery_error_code ?? null,
      delivery_updated_at: m.delivery_updated_at ?? null,
      ...(attached?.length ? { media: attached } : {}),
    };
  });
}

/** Customer message. Saved first; Telegram delivery is attempted afterwards and never loses the message. */
export async function addVisitorMessage(
  c: Conversation,
  body: string,
  clientId: string | null,
  options: { deferTelegram?: boolean } = {},
) {
  const now = nowIso(), id = crypto.randomUUID();
  const [inserted] = await db().batch([db().prepare(`INSERT INTO website_chat_messages(id,conversation_id,sender,body,created_at,client_id,telegram_status)
    VALUES(?,?,'visitor',?,?,?,?) ON CONFLICT(conversation_id,client_id) DO NOTHING`).bind(id, c.id, body, now, clientId, "pending"),
    db().prepare("UPDATE website_conversations SET updated_at=?,last_message_at=?,status=CASE WHEN status='closed' THEN 'open' ELSE status END WHERE id=? AND EXISTS(SELECT 1 FROM website_chat_messages WHERE id=?)").bind(now, now, c.id, id),
  ]) as { meta: { changes: number } }[];
  if (!inserted.meta.changes) {
    // A lost response can leave the saved message pending. Retrying the same client ID
    // recovers its notification as well as deduplicating the customer message.
    const saved = await db().prepare("SELECT id FROM website_chat_messages WHERE conversation_id=? AND client_id=? AND telegram_status IN ('pending','failed')").bind(c.id, clientId).first<{ id: string }>();
    if (saved && !options.deferTelegram) await deliverVisitorMessage(c.id, saved.id).catch(() => undefined);
    return { duplicate: true as const, pendingDeliveryMessageId: saved?.id ?? null };
  }
  // Capture explicit partner attribution tags (e.g. "Ref: #mint", "[ref:mint] subid=wa1") across WhatsApp, LINE, and website chat.
  const extractedRef = extractRefFromText(body);
  if (extractedRef) {
    await setConversationRef(c.id, extractedRef.ref, extractedRef.subId).catch(() => undefined);
  }
  if (!options.deferTelegram) await deliverVisitorMessage(c.id, id).catch(() => undefined);
  return { duplicate: false as const, id, pendingDeliveryMessageId: id };
}

/** Sends (or re-sends) one customer message to Telegram. Safe to call again for messages that failed. */
export async function deliverVisitorMessage(conversationId: string, messageId: string) {
  return deliverChatMessage(conversationId, messageId, false);
}

export async function deliverBotMessage(conversationId: string, messageId: string) {
  return deliverChatMessage(conversationId, messageId, true);
}

async function deliverChatMessage(conversationId: string, messageId: string, bot: boolean) {
  await ensureReliabilityTables();
  const store=reliabilityDb();
  await ensureTelegramMessages(store,"chat");
  const c=await conversationById(conversationId);
  const m=await db().prepare("SELECT body,created_at,telegram_status,sender,is_bot FROM website_chat_messages WHERE id=? AND conversation_id=?").bind(messageId,conversationId).first<{body:string;created_at:string;telegram_status:string|null;sender:string;is_bot:number}>();
  if(!c || !m || m.telegram_status && !["pending","failed"].includes(m.telegram_status))return;
  if(bot ? m.sender!=="staff" || !m.is_bot || (c.channel??"web")!=="web" : m.sender!=="visitor")return;
  const attempt=await db().prepare("SELECT attempts FROM telegram_chat_delivery_attempts WHERE message_id=?").bind(messageId).first<{attempts:number}>();
  const attempts=attempt?.attempts??0;
  if(telegramBudgetExpired({attempts,created_at:m.created_at})){
    await store.batch([
      store.prepare("UPDATE website_chat_messages SET telegram_status='dead_letter' WHERE id=? AND (telegram_status IN ('pending','failed') OR telegram_status IS NULL)").bind(messageId),
      store.prepare("DELETE FROM telegram_chat_card_claims WHERE message_id=? AND EXISTS(SELECT 1 FROM website_chat_messages WHERE id=? AND telegram_status='dead_letter')").bind(messageId,messageId),
    ]);return;
  }
  let prepared:PreparedTelegram|null;
  try{prepared=await readTelegramMessage(store,"chat",messageId);}
  catch{await db().prepare("UPDATE website_chat_messages SET telegram_status='uncertain' WHERE id=? AND (telegram_status IN ('pending','failed') OR telegram_status IS NULL)").bind(messageId).run();return;}
  if(!prepared && attempts>0){await db().prepare("UPDATE website_chat_messages SET telegram_status='uncertain' WHERE id=? AND (telegram_status IN ('pending','failed') OR telegram_status IS NULL)").bind(messageId).run();return;}
  const schedule=await db().prepare("SELECT next_attempt_at FROM telegram_chat_payloads WHERE id=?").bind(messageId).first<{next_attempt_at:string|null}>();
  if(schedule?.next_attempt_at && schedule.next_attempt_at>nowIso())return;
  if(!telegramConfigured())return;
  if(c.expires_at<=nowIso() || c.status==="closed" || (c.channel??"web")!=="web" && !c.assigned_name && await nonAnswering(c)){
    await store.batch([
      store.prepare("UPDATE website_chat_messages SET telegram_status='skipped' WHERE id=? AND (telegram_status IN ('pending','failed') OR telegram_status IS NULL)").bind(messageId),
      store.prepare("DELETE FROM telegram_chat_card_claims WHERE message_id=? AND EXISTS(SELECT 1 FROM website_chat_messages WHERE id=? AND telegram_status='skipped')").bind(messageId,messageId),
    ]);return;
  }
  const claimId=crypto.randomUUID(),attemptedAt=nowIso(),root=!c.telegram_message_id;
  // Only one message may create a conversation's first card. Unknown outcomes keep
  // that claim until the owner reviews them; a different message cannot blindly repost.
  const rootClaim=store.prepare(`INSERT INTO telegram_chat_card_claims(conversation_id,message_id,claim_id,attempted_at)
    SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM website_conversations WHERE id=? AND telegram_message_id IS NULL)
    AND EXISTS(SELECT 1 FROM website_chat_messages WHERE id=? AND (telegram_status IN ('pending','failed') OR telegram_status IS NULL))
    ON CONFLICT(conversation_id) DO UPDATE SET claim_id=excluded.claim_id,attempted_at=excluded.attempted_at
    WHERE telegram_chat_card_claims.message_id=excluded.message_id`).bind(c.id,messageId,claimId,attemptedAt,c.id,messageId);
  const results=await store.batch([
    ...(root?[rootClaim]:[]),
    store.prepare(`INSERT INTO telegram_chat_delivery_attempts(message_id,claim_id,attempted_at)
      SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM website_chat_messages WHERE id=? AND (telegram_status IN ('pending','failed') OR telegram_status IS NULL))
      AND (?=0 OR EXISTS(SELECT 1 FROM telegram_chat_card_claims WHERE conversation_id=? AND message_id=? AND claim_id=?))
      AND NOT EXISTS(SELECT 1 FROM telegram_chat_payloads WHERE id=? AND next_attempt_at>?)
      ON CONFLICT(message_id) DO UPDATE SET claim_id=excluded.claim_id,attempted_at=excluded.attempted_at,attempts=telegram_chat_delivery_attempts.attempts+1
      WHERE telegram_chat_delivery_attempts.attempts=?`)
      .bind(messageId,claimId,attemptedAt,messageId,root?1:0,c.id,messageId,claimId,messageId,attemptedAt,attempts),
    store.prepare("UPDATE website_chat_messages SET telegram_status='processing' WHERE id=? AND EXISTS(SELECT 1 FROM telegram_chat_delivery_attempts WHERE message_id=? AND claim_id=?)").bind(messageId,messageId,claimId),
  ]);
  if(!results[root?1:0].meta.changes)return;
  const lease={kind:"chat" as const,id:messageId,claim:claimId};
  let telegramId:number|null=null,actualDestination:string|null=null,status="sent",errorCode:string|null=null,retryAfter=0,group=false;
  try{
    if(!prepared){
      const non=await nonAnswering(c),dm=c.assigned_name?await assigneeTelegramId(c):null;
      const groupPayload={chat_id:teamTelegramChatId(),text:root?conversationCard(c,{body:m.body,created_at:m.created_at,from:bot?`${ASSISTANT_NAME} (AI)`:"visitor"},true,non):bot?botEcho(c.public_id,m.body):customerMessage(c.public_id,c.customer_name,m.body),parse_mode:"HTML",disable_web_page_preview:true,
        ...(root?{reply_markup:{inline_keyboard:conversationKeyboard(c,adminUrl(c.id),non)}}:{reply_parameters:{message_id:c.telegram_message_id,allow_sending_without_reply:true}})};
      prepared=await freezeTelegramMessage(store,lease,{primary:dm?{chat_id:dm,text:bot?botEcho(c.public_id,m.body):esc(m.body.slice(0,4000)),parse_mode:"HTML"}:groupPayload,...(dm?{fallback:groupPayload}:{}),context:{group:teamTelegramChatId(),staffId:c.assigned_staff_id,telegramUser:c.assigned_telegram_user_id,assignedName:c.assigned_name,root,dm:Boolean(dm)}});
    }
    if(!prepared || !await ownsTelegramMessage(store,lease))return;
    const fresh=await conversationById(c.id),dm=fresh?.assigned_name?await assigneeTelegramId(fresh):null;
    if(!fresh || fresh.expires_at<=nowIso() || fresh.status==="closed" || prepared.context.group!==teamTelegramChatId() || prepared.context.staffId!==fresh.assigned_staff_id || prepared.context.telegramUser!==fresh.assigned_telegram_user_id || prepared.context.assignedName!==fresh.assigned_name || Boolean(prepared.context.root)!==!fresh.telegram_message_id || prepared.context.dm && prepared.primary.chat_id!==dm){
      status="uncertain";errorCode="Conversation routing changed; review before resending";
    }else if(!await ownsTelegramMessage(store,lease))return;
    else{
      actualDestination=String(prepared.primary.chat_id);
      await db().prepare("UPDATE telegram_chat_delivery_attempts SET destination=? WHERE message_id=? AND claim_id=?").bind(actualDestination,messageId,claimId).run();
      if(!await ownsTelegramMessage(store,lease))return;
      let sent;
      try{sent=await sendPreparedTelegram(prepared.primary);group=!prepared.context.dm;}
      catch(error){
        // A flood hold or ambiguous response must not trigger a second destination.
        if(!prepared.fallback || !(error instanceof TelegramDeliveryError && error.retryable && !error.retryAfterMs && error.message!=="Telegram: rate limited"))throw error;
        if(!await ownsTelegramMessage(store,lease))return;
        actualDestination=String(prepared.fallback.chat_id);
        await db().prepare("UPDATE telegram_chat_delivery_attempts SET destination=? WHERE message_id=? AND claim_id=?").bind(actualDestination,messageId,claimId).run();
        if(!await ownsTelegramMessage(store,lease))return;
        sent=await sendPreparedTelegram(prepared.fallback);group=true;
      }
      telegramId=sent.message_id;
    }
  }catch(error){
    status=telegramId===null && error instanceof TelegramDeliveryError && error.retryable?"failed":"uncertain";
    errorCode=error instanceof TelegramDeliveryError?error.message:"Delivery outcome unknown; check Telegram";
    retryAfter=error instanceof TelegramDeliveryError?error.retryAfterMs:0;
  }
  const next=telegramNextAttempt(attempts+1,retryAfter);
  if(status==="failed" && (telegramBudgetExpired({attempts:attempts+1,created_at:m.created_at}) || Date.parse(next)>=Date.parse(m.created_at)+TELEGRAM_MAX_AGE_MS))status="dead_letter";
  const guard=telegramMessageGuard(lease),statements=[telegramMessageOutcome(store,lease,status==="failed"?next:null,telegramId,errorCode)];
  if(telegramId && actualDestination)statements.push(...chatLinkedStatements(store,{conversationId:c.id,destination:actualDestination,messageId:telegramId,group,root:Boolean(prepared?.context.root)},guard));
  if(status==="sent" || status==="dead_letter")statements.push(store.prepare(`DELETE FROM telegram_chat_card_claims WHERE message_id=? AND claim_id=? AND ${guard.sql}`).bind(messageId,claimId,...guard.values));
  statements.push(store.prepare(`UPDATE website_chat_messages SET telegram_status=?,telegram_message_id=CASE WHEN ?=1 THEN ? ELSE telegram_message_id END WHERE id=? AND ${guard.sql}`).bind(status,group?1:0,telegramId,messageId,...guard.values));
  const saved=await store.batch(statements);
  if(saved[saved.length-1].meta.changes && status==="sent" && group && !prepared?.context.root)await refreshCard(c.id).catch(()=>undefined);
}


/** Retries customer messages and website bot replies with definite failed/pending delivery. */
export async function retryFailedTelegram(limit = 20) {
  // An interrupted send may have reached Telegram. Surface it for review, never blindly repeat it.
  await ensureReliabilityTables();
  await purgeTelegramMessages(reliabilityDb(),"chat");
  await db().prepare("UPDATE website_chat_messages SET telegram_status='uncertain' WHERE telegram_status='processing' AND COALESCE((SELECT attempted_at FROM telegram_chat_delivery_attempts a WHERE a.message_id=website_chat_messages.id),created_at)<?").bind(new Date(Date.now()-120000).toISOString()).run();
  const rows = (await db().prepare("SELECT m.id,m.conversation_id,m.is_bot FROM website_chat_messages m LEFT JOIN telegram_chat_payloads p ON p.id=m.id WHERE (m.sender='visitor' OR (m.sender='staff' AND m.is_bot=1)) AND m.telegram_status IN ('failed','pending') AND m.created_at<? AND (p.next_attempt_at IS NULL OR p.next_attempt_at<=?) AND NOT EXISTS(SELECT 1 FROM telegram_chat_card_claims r JOIN website_conversations c ON c.id=r.conversation_id WHERE r.conversation_id=m.conversation_id AND r.message_id<>m.id AND c.telegram_message_id IS NULL) ORDER BY m.rowid LIMIT ?")
    .bind(new Date(Date.now() - 60000).toISOString(),nowIso(), limit).all<{ id: string; conversation_id: string; is_bot: number }>()).results;
  let ok = 0;
  for (const r of rows) { try { await deliverChatMessage(r.conversation_id, r.id, Boolean(r.is_bot)); if((await db().prepare("SELECT telegram_status FROM website_chat_messages WHERE id=?").bind(r.id).first<{telegram_status:string}>())?.telegram_status==="sent")ok++; } catch { /* the lease is recovered without blindly resending */ } }
  return ok;
}

export const telegramClientId = (chatId: string | undefined, messageId: number) => chatId ? `telegram:${chatId}:${messageId}` : `telegram:${messageId}`;

/**
 * Staff reply from the dashboard or Telegram. The first replier of an unassigned conversation becomes
 * its owner; an assigned conversation is never silently taken over.
 */
export async function addStaffMessage(conversationId: string, body: string, who: Staffer, origin: "dashboard" | "telegram", telegramMessageId?: number, telegramChatId?: string) {
  const c = await conversationById(conversationId);
  if (!c || c.expires_at <= nowIso()) return { error: "Conversation expired or unavailable." };
  const clientId = origin === "telegram" && telegramMessageId != null ? telegramClientId(telegramChatId, telegramMessageId) : null;
  if (clientId) {
    const existing = await db().prepare("SELECT id FROM website_chat_messages WHERE conversation_id=? AND client_id=?").bind(c.id, clientId).first<{ id: string }>();
    if (existing) { await toChannel(c, existing.id, body); return { id: existing.id }; }
  }
  if (!c.assigned_name) await assign(c.id, who, false);
  await ensureWhatsAppShieldTables();
  const now = nowIso(), id = crypto.randomUUID();
  // Check ownership in the insert itself: assignment can change between requests.
  const [inserted] = await db().batch([db().prepare(`INSERT INTO website_chat_messages(id,conversation_id,sender,body,staff_id,created_at,sender_name,telegram_message_id,telegram_status,client_id)
    SELECT ?,?,'staff',?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM website_conversations WHERE id=? AND expires_at>? AND ((? IS NOT NULL AND assigned_staff_id=?) OR (? IS NOT NULL AND assigned_telegram_user_id=?)))
    ON CONFLICT(conversation_id,client_id) DO NOTHING`).bind(id, c.id, body, who.staffId ?? null, now, who.name, telegramMessageId ?? null, origin === "telegram" ? "sent" : null, clientId,
      c.id, now, who.staffId ?? null, who.staffId ?? null, who.telegramUserId ?? null, who.telegramUserId ?? null),
    db().prepare("UPDATE website_conversations SET bot_paused=1,bot_pause_reason=CASE WHEN bot_pause_reason='opted_out' THEN 'opted_out' ELSE 'staff_reply' END,updated_at=?,last_message_at=?,status=CASE WHEN status='closed' THEN 'open' ELSE status END WHERE id=? AND EXISTS(SELECT 1 FROM website_chat_messages WHERE id=?)").bind(now, now, c.id, id),
  ]) as { meta: { changes: number } }[];
  if (!inserted.meta.changes) {
    if (clientId) {
      const duplicate = await db().prepare("SELECT id FROM website_chat_messages WHERE conversation_id=? AND client_id=?").bind(c.id, clientId).first<{ id: string }>();
      if (duplicate) return { id: duplicate.id };
    }
    return { error: "Another admin is handling this chat. Assign it to yourself before replying." };
  }
  await toChannel(c, id, body);
  if (origin === "dashboard" && telegramConfigured() && c.telegram_message_id) {
    try {
      const sent = await sendCard(staffEcho(c.public_id, who.name, body), undefined, c.telegram_message_id);
      await rememberTelegramRoute(teamTelegramChatId(), sent.message_id, c.id);
      await db().prepare("UPDATE website_chat_messages SET telegram_status='sent',telegram_message_id=? WHERE id=?").bind(sent.message_id, id).run();
    } catch { await db().prepare("UPDATE website_chat_messages SET telegram_status='failed' WHERE id=?").bind(id).run(); }
  }
  await refreshCard(c.id).catch(() => undefined);
  return { id };
}

/**
 * Waydidi Assistant's reply: shown as "Waydidi Assistant", never assigns the conversation, mirrored to Telegram.
 * onlyWhileNonActive (Waydidi Assistant's own answers): the insert itself checks that no person has taken the chat,
 * Waydidi Assistant isn't paused and the chat isn't closed, so a takeover at any moment before the insert stops the reply.
 * System notices (payment received, "thanks for waiting", idle nudges) leave it off and are always sent.
 */
export async function addBotMessage(
  conversationId: string,
  rawBody: string,
  card?: object | null,
  options: { onlyWhileNonActive?: boolean; bypassOptOut?: boolean } = {},
) {
  const body = plainText(rawBody);
  const c = await conversationById(conversationId);
  if (!c) return null;
  const now = nowIso(), id = crypto.randomUUID();
  const website = (c.channel ?? "web") === "web";
  const insert = await db().prepare(`INSERT INTO website_chat_messages(id,conversation_id,sender,body,created_at,sender_name,is_bot,card_json,telegram_status)
    SELECT ?,?,'staff',?,?,?,1,?,? WHERE ?=0 OR EXISTS(SELECT 1 FROM website_conversations WHERE id=? AND status<>'closed' AND assigned_name IS NULL AND COALESCE(bot_paused,0)=0)`)
    .bind(id, c.id, body, now, ASSISTANT_NAME, card ? JSON.stringify(card) : null, website ? "pending" : "skipped", options.onlyWhileNonActive ? 1 : 0, c.id).run();
  if (!insert.meta.changes) {
    await logActivity({ event: "send_suppressed", status: "suppressed", actor: "assistant", channel: c.channel ?? "web", conversationId: c.id,
      summary: "Waydidi Assistant's reply was not sent: a staff member took over, Waydidi Assistant was paused or the chat closed while it was answering" });
    return null;
  }
  await db().prepare("UPDATE website_conversations SET updated_at=?,last_message_at=? WHERE id=?").bind(now, now, c.id).run();
  await toChannel(c, id, body, { isBot: true, bypassOptOut: options.bypassOptOut });
  if (website) await deliverBotMessage(c.id, id).catch(() => undefined);
  return id;
}

/**
 * Meta Coexistence echo: owner/staff replied directly from the WhatsApp Business App.
 * Persists the message as human staff (never re-sending to WhatsApp) and pauses the AI bot immediately.
 */
export async function recordCoexistenceEcho(input: { userId: string; echoId: string; text: string }) {
  await ensureWhatsAppShieldTables();
  const c = await conversationForChannelUser("whatsapp", input.userId);
  if (!c) return { recorded: false as const, duplicate: false as const, conversationId: null };
  const now = nowIso();
  const id = crypto.randomUUID();
  const clientId = `whatsapp:echo:${input.echoId}`.slice(0, 120);
  const body = input.text.trim().slice(0, 2000) || "[WhatsApp Business App message]";
  const [inserted] = (await db().batch([
    db()
      .prepare(
        `INSERT INTO website_chat_messages(id,conversation_id,sender,body,created_at,sender_name,is_bot,channel_message_id,client_id,telegram_status)
         VALUES(?,?,'staff',?,?,'WhatsApp App',0,?,?,'skipped')
         ON CONFLICT(conversation_id,client_id) DO NOTHING`,
      )
      .bind(id, c.id, body, now, input.echoId, clientId),
    db()
      .prepare(
        `UPDATE website_conversations
         SET bot_paused=1,bot_pause_reason='coexistence_app_reply',bot_thinking_at=NULL,updated_at=?,last_message_at=CASE WHEN EXISTS(SELECT 1 FROM website_chat_messages WHERE id=?) THEN ? ELSE last_message_at END
         WHERE id=?`,
      )
      .bind(now, id, now, c.id),
  ])) as { meta: { changes: number } }[];

  const duplicate = !inserted.meta.changes;
  if (!duplicate) {
    await logActivity({
      event: "mode_change",
      status: "ok",
      actor: "whatsapp_app",
      channel: "whatsapp",
      conversationId: c.id,
      dedupeKey: `wa-echo:${input.echoId}`,
      summary: "Staff replied from WhatsApp Business App (coexistence echo); Waydidi Assistant paused",
      detail: { reason: "coexistence_app_reply", echoId: input.echoId },
    });
  }
  return { recorded: true as const, duplicate, conversationId: c.id };
}

/** WhatsApp/LINE copy of a reply. A failure is noted on the message, never lost on the website. */
async function toChannel(
  c: Conversation,
  messageId: string,
  body: string,
  options: { isBot?: boolean; bypassOptOut?: boolean } = {},
) {
  if (!c.channel || c.channel === "web") return;
  const delivered = await db().prepare("SELECT channel_message_id FROM website_chat_messages WHERE id=?").bind(messageId).first<{ channel_message_id: string | null }>();
  if (delivered?.channel_message_id && delivered.channel_message_id !== "failed") return;
  try {
    let token: string | null = null;
    if (c.channel === "line") {
      // Claim the customer's latest reply token once (atomic), if it is still fresh.
      const fresh = new Date(Date.now() - 50000).toISOString();
      const row = await db().prepare("SELECT line_reply_token t FROM website_conversations WHERE id=? AND line_reply_token IS NOT NULL AND line_reply_token_at>?").bind(c.id, fresh).first<{ t: string }>();
      if (row && (await db().prepare("UPDATE website_conversations SET line_reply_token=NULL WHERE id=? AND line_reply_token=?").bind(c.id, row.t).run()).meta.changes) token = row.t;
    }
    if (c.channel === "whatsapp") {
      await ensureWhatsAppShieldTables();
      // Meta allows free-form messages only within 24 hours of the customer's latest message, checked now (at send time).
      const last = await db().prepare("SELECT MAX(created_at) at FROM website_chat_messages WHERE conversation_id=? AND sender='visitor'").bind(c.id).first<{ at: string | null }>();
      if (!whatsappWindowOpen(last?.at)) {
        await db().prepare("UPDATE website_chat_messages SET channel_message_id='outside_window' WHERE id=?").bind(messageId).run();
        await recordExtendedDeliveryStatus("outside_window", "outside_window", "131047");
        await logActivity({ event: "send_suppressed", status: "suppressed", actor: "system", channel: "whatsapp", conversationId: c.id, dedupeKey: `outside-window:${messageId}`,
          summary: "WhatsApp message not sent: more than 24 hours since the customer's last message (an approved template is needed)" });
        return;
      }
      if (options.isBot && !options.bypassOptOut) {
        const guard = await checkBotOutboundGuards(c.id, c.channel_user_id, messageId);
        if (!guard.allowed) {
          const marker = `${guard.status}:${messageId}`;
          await db().prepare("UPDATE website_chat_messages SET channel_message_id=? WHERE id=?").bind(marker, messageId).run();
          await recordExtendedDeliveryStatus(marker, guard.status, guard.errorCode);
          await logActivity({
            event: "send_suppressed",
            status: "suppressed",
            actor: "system",
            channel: "whatsapp",
            conversationId: c.id,
            dedupeKey: `${guard.status}:${messageId}`,
            summary: guard.reason,
            detail: { status: guard.status, errorCode: guard.errorCode },
          });
          return;
        }
      }
    }
    const sentId = await deliverToChannel(c.channel, c.channel_user_id, body, token);
    const storedId = sentId ?? "sent";
    await db().prepare("UPDATE website_chat_messages SET channel_message_id=? WHERE id=?").bind(storedId, messageId).run();
    if (c.channel === "whatsapp" && sentId) {
      const ts = nowIso();
      await ensureFoundationTables();
      await db()
        .prepare("INSERT OR IGNORE INTO channel_delivery_status(channel_message_id,channel,status,error_code,created_at,updated_at) VALUES(?,'whatsapp','sent',NULL,?,?)")
        .bind(sentId, ts, ts)
        .run()
        .catch(() => undefined);
    }
  } catch (error) {
    if (c.channel === "whatsapp" && error instanceof WhatsAppApiError) {
      const marker = `failed:${messageId}`;
      await db().prepare("UPDATE website_chat_messages SET channel_message_id=? WHERE id=?").bind(marker, messageId).run();
      await recordExtendedDeliveryStatus(marker, "failed", error.code);
      await recordWhatsAppMetaError({
        code: error.code,
        channelUserId: c.channel_user_id,
        conversationId: c.id,
        messageId: marker,
        source: "send",
      }).catch(() => undefined);
    } else {
      await db().prepare("UPDATE website_chat_messages SET channel_message_id='failed' WHERE id=?").bind(messageId).run();
    }
    console.error("channel delivery failed", error instanceof Error ? error.message : "unknown");
  }
}

/** Marks Waydidi Assistant as working on a reply, so the website can show "Waydidi Assistant is typing…". */
export const setBotThinking = (conversationId: string, on: boolean) =>
  db().prepare("UPDATE website_conversations SET bot_thinking_at=? WHERE id=?").bind(on ? nowIso() : null, conversationId).run();

/** Keeps LINE's free reply token for the customer's newest message. */
export const saveLineReplyToken = (conversationId: string, token: string) =>
  db().prepare("UPDATE website_conversations SET line_reply_token=?,line_reply_token_at=? WHERE id=?").bind(token, nowIso(), conversationId).run();

/** Latest WhatsApp/LINE conversation for this customer (reopened by a new message). */
export const conversationForChannelUser = (channel: string, userId: string) =>
  db().prepare("SELECT * FROM website_conversations WHERE channel=? AND channel_user_id=? AND expires_at>? ORDER BY created_at DESC LIMIT 1").bind(channel, userId, nowIso()).first<Conversation>();

/** Stops (or resumes) Waydidi Assistant in one conversation. */
export async function pauseBot(conversationId: string, paused: boolean, state?: string, reason?: string | null) {
  await ensureWhatsAppShieldTables();
  await db()
    .prepare("UPDATE website_conversations SET bot_paused=?,bot_state=COALESCE(?,bot_state),bot_pause_reason=? WHERE id=?")
    .bind(paused ? 1 : 0, state ?? null, paused ? (reason ?? "manual") : null, conversationId)
    .run();
}

/** The assignee's Telegram ID: set when assigned from Telegram, or linked to their admin login. */
export async function assigneeTelegramId(c: Conversation) {
  if (c.assigned_telegram_user_id) {
    const enabled = await db().prepare("SELECT telegram_user_id FROM telegram_admins t WHERE telegram_user_id=? AND enabled=1 AND (staff_id IS NULL OR EXISTS(SELECT 1 FROM staff_accounts s WHERE s.id=t.staff_id AND s.active=1))").bind(c.assigned_telegram_user_id).first<{telegram_user_id:string}>();
    return enabled?.telegram_user_id ?? null;
  }
  if (!c.assigned_staff_id) return null;
  const row = await db().prepare("SELECT telegram_user_id FROM telegram_admins WHERE staff_id=? AND enabled=1 LIMIT 1").bind(c.assigned_staff_id).first<{ telegram_user_id: string }>();
  return row?.telegram_user_id ?? null;
}
const rememberPrivate = (chatId: string, messageId: number, conversationId: string) =>
  db().prepare("INSERT OR IGNORE INTO telegram_dm_messages(chat_id,message_id,conversation_id,created_at) VALUES(?,?,?,?)").bind(chatId, messageId, conversationId, nowIso()).run();

/** Which chat a private message answers: the one it replies to, else the latest one sent to this person. */
export async function conversationForPrivateMessage(chatId: string, replyToId: number | null) {
  if (replyToId) {
    const r = await db().prepare("SELECT conversation_id FROM telegram_dm_messages WHERE chat_id=? AND message_id=?").bind(chatId, replyToId).first<{ conversation_id: string }>();
    if (r) return r.conversation_id;
  }
  const latest = await db().prepare("SELECT conversation_id FROM telegram_dm_messages WHERE chat_id=? ORDER BY created_at DESC,rowid DESC LIMIT 1").bind(chatId).first<{ conversation_id: string }>();
  return latest?.conversation_id ?? null;
}

/** "Chat WD-… has been assigned to …" in the group, and the chat so far in the assignee's private chat. */
async function announceAssignment(conversationId: string) {
  if (!telegramConfigured()) return;
  const c = await conversationById(conversationId);
  if (!c?.assigned_name) return;
  const name = c.assigned_name.replace(/[<>&]/g, "");
  await sendCard(`Chat <b>${c.public_id}</b> has been assigned to <b>${name}</b>.`, undefined, c.telegram_message_id ?? undefined).catch(() => undefined);
  const dm = await assigneeTelegramId(c);
  if (!dm) return;
  const recent = (await messagesFor(c.id, 0, 200)).slice(-6).map((m) => `${m.sender === "visitor" ? "Customer" : (m.sender_name ?? "Waydidi").replace(/[<>&]/g, "")}: ${m.body.replace(/[<>&]/g, "").slice(0, 300)}`).join("\n");
  try {
    const sent = await sendPrivate(dm, `<b>${c.public_id}</b> is yours · ${(c.customer_name ?? "Website visitor").replace(/[<>&]/g, "")}\n\n${recent}\n\n<i>New messages from this customer will come here. Just type to answer.</i>`);
    await rememberPrivate(dm, sent.message_id, c.id);
  } catch {
    await sendCard(`Couldn't message <b>${name}</b> privately. Open the Waydidi bot and tap <b>Start</b> once; until then this chat's messages stay in the group.`, undefined, c.telegram_message_id ?? undefined).catch(() => undefined);
  }
}

/** Assigns a conversation. With force=false it only claims an unassigned one. */
export async function assign(conversationId: string, who: Staffer, force: boolean) {
  const now = nowIso();
  const result = await db().prepare(`UPDATE website_conversations SET assigned_staff_id=?,assigned_telegram_user_id=?,assigned_name=?,assigned_at=?,updated_at=?
    WHERE id=? ${force ? "" : "AND assigned_name IS NULL"}`).bind(who.staffId ?? null, who.telegramUserId ?? null, who.name, now, now, conversationId).run();
  if (result.meta.changes) { await pauseBot(conversationId, true); await refreshCard(conversationId, true).catch(() => undefined); await announceAssignment(conversationId).catch(() => undefined); }
  return result.meta.changes > 0;
}

export async function setStatus(conversationId: string, status: ChatStatus) {
  const now = nowIso();
  const result = await db().prepare("UPDATE website_conversations SET status=?,updated_at=?,closed_at=CASE WHEN ?='closed' THEN ? ELSE closed_at END WHERE id=?").bind(status, now, status, now, conversationId).run();
  if (result.meta.changes) await refreshCard(conversationId, true).catch(() => undefined);
  return result.meta.changes > 0;
}

/** Re-renders the Telegram card so status and assignment stay in sync instead of posting duplicates. */
export async function refreshCard(conversationId: string, force = false) {
  if (!telegramConfigured()) return;
  const c = await conversationById(conversationId);
  if (!c?.telegram_message_id) return;
  // New messages already arrive as replies under the card, so the card itself is refreshed at most
  // every 30 s for them; status and assignment changes (force) update it straight away.
  const now = Date.now();
  if (!force && c.telegram_card_at && now - Date.parse(c.telegram_card_at) < 30000) return;
  await db().prepare("UPDATE website_conversations SET telegram_card_at=? WHERE id=?").bind(new Date(now).toISOString(), c.id).run();
  const last = await db().prepare("SELECT sender,COALESCE(sender_name,'Waydidi team') name,body,created_at FROM website_chat_messages WHERE conversation_id=? ORDER BY rowid DESC LIMIT 1").bind(c.id).first<{ sender: string; name: string; body: string; created_at: string }>();
  const non = await nonAnswering(c);
  await editCard(c.telegram_message_id, conversationCard(c, last ? { body: last.body, created_at: last.created_at, from: last.sender === "visitor" ? "visitor" : last.name } : null, false, non), conversationKeyboard(c, adminUrl(c.id), non));
}

/** Finds the conversation a Telegram reply belongs to: the card, any mirrored message, or a "Reply" prompt. */
export async function conversationForTelegramMessage(messageId: number, chatId = teamTelegramChatId()) {
  if (chatId !== teamTelegramChatId()) return null;
  await ensureReliabilityTables();
  const mapped = await reliabilityDb().prepare("SELECT conversation_id FROM telegram_message_routes WHERE chat_id=? AND message_id=?").bind(chatId,messageId).first<{conversation_id:string}>();
  if (mapped) return mapped.conversation_id;
  // Legacy group cards/prompts are group-only. Inbound private staff IDs must never be used here.
  const rows = (await db().prepare(`SELECT id FROM website_conversations WHERE telegram_message_id=?1
    UNION SELECT conversation_id FROM website_chat_messages WHERE telegram_message_id=?1 AND
      (sender='visitor' OR is_bot=1 OR (sender='staff' AND (client_id IS NULL OR client_id LIKE ?2)))
    UNION SELECT conversation_id FROM telegram_reply_prompts WHERE telegram_message_id=?1 LIMIT 2`).bind(messageId, `telegram:${chatId}:%`).all<{id:string}>()).results;
  return rows.length === 1 ? rows[0].id : null;
}

/** True while Waydidi Assistant (the AI) is handling this chat: switched on, not paused, not handed to a person. */
export async function nonAnswering(c: Conversation) {
  if (c.status === "closed" || c.assigned_name || c.bot_paused) return false;
  if (!(env as unknown as Record<string, unknown>).ANTHROPIC_API_KEY) return false;
  const row = await db().prepare("SELECT value FROM app_settings WHERE key='cee_enabled'").first<{ value: string }>().catch(() => null);
  return row?.value !== "0";
}

/** Waydidi Assistant writes plain text: markdown bold, headings and bullet marks are removed if they slip through. */
export const plainText = (t: string) => t
  .replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1")
  .replace(/^#{1,6}\s+/gm, "").replace(/^[ \t]*[•\-*][ \t]+/gm, "");
