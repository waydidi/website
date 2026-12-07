// Pure WhatsApp Cloud API rules: customer-service window, consent commands, delivery-status ordering,
// media references, Meta error-code classification, and safety limits.

/** Free-form messages are allowed only within 24 hours of the customer's latest message (Meta's rule). */
export const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Maximum accepted raw webhook payload size (256 KB) before HMAC hashing. */
export const WHATSAPP_WEBHOOK_MAX_BYTES = 256 * 1024;

/** Hard automated bot burst caps per WhatsApp conversation/recipient. */
export const WHATSAPP_BOT_BURST_60S_LIMIT = 3;
export const WHATSAPP_BOT_BURST_1H_LIMIT = 15;

/** Evaluated at send time from the stored time of the customer's latest inbound message. */
export function whatsappWindowOpen(lastInboundIso: string | null | undefined, now = Date.now()) {
  if (!lastInboundIso) return false;
  const at = Date.parse(lastInboundIso);
  // A timestamp in the future is a clock or data error: treat the window as closed.
  return Number.isFinite(at) && at <= now + 60_000 && now - at < WHATSAPP_WINDOW_MS;
}

/** Returns ISO expiration timestamp (lastInbound + 24h), or null when missing/invalid. */
export function whatsappWindowExpiresAt(lastInboundIso: string | null | undefined): string | null {
  if (!lastInboundIso) return null;
  const at = Date.parse(lastInboundIso);
  if (!Number.isFinite(at)) return null;
  return new Date(at + WHATSAPP_WINDOW_MS).toISOString();
}

export type DeliveryStatus = "sent" | "delivered" | "read" | "failed";
export type ExtendedDeliveryStatus =
  | DeliveryStatus
  | "outside_window"
  | "suppressed_opt_out"
  | "suppressed_circuit_breaker";

const RANK: Record<DeliveryStatus, number> = { sent: 1, delivered: 2, read: 3, failed: 0 };
export const isDeliveryStatus = (s: unknown): s is DeliveryStatus => typeof s === "string" && s in RANK;

/**
 * Webhook statuses can arrive late or out of order. Status only moves forward (sent -> delivered -> read);
 * "failed" applies only before the message is known to be delivered. Returns the status to store, or null.
 */
export function nextDeliveryStatus(current: DeliveryStatus | null | undefined, incoming: DeliveryStatus): DeliveryStatus | null {
  if (!current) return incoming;
  if (current === incoming) return null;
  if (incoming === "failed") return current === "sent" ? "failed" : null;
  if (current === "failed") return null;
  return RANK[incoming] > RANK[current] ? incoming : null;
}

export const MEDIA_KINDS = ["image", "document", "audio", "video", "sticker"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export type MediaRef = { kind: MediaKind; mediaId: string; mimeType: string | null; sha256: string | null; caption: string | null };

type RawMedia = { id?: unknown; mime_type?: unknown; sha256?: unknown; caption?: unknown };
const MEDIA_ID = /^[A-Za-z0-9_-]{1,128}$/;
const MIME = /^[a-z]+\/[a-z0-9.+-]{1,80}(?:;\s*[a-z0-9=._ -]{1,60})?$/i;
const SHA = /^[A-Za-z0-9+/=_-]{16,100}$/;

/** A media message as a validated reference (nothing is downloaded). Unknown or malformed parts become null. */
export function whatsappMediaRef(msg: { type?: unknown } & Record<string, unknown>): MediaRef | null {
  const kind = MEDIA_KINDS.find((k) => k === msg.type);
  if (!kind) return null;
  const m = (msg[kind] ?? {}) as RawMedia;
  if (typeof m.id !== "string" || !MEDIA_ID.test(m.id)) return null;
  const mimeType = typeof m.mime_type === "string" && MIME.test(m.mime_type) ? m.mime_type.toLowerCase() : null;
  const sha256 = typeof m.sha256 === "string" && SHA.test(m.sha256) ? m.sha256 : null;
  const caption = typeof m.caption === "string" && m.caption.trim() ? m.caption.trim().slice(0, 1000) : null;
  return { kind, mediaId: m.id, mimeType, sha256, caption };
}

/** ASSISTANT_DISABLED_CHANNELS="whatsapp,line": channels where Waydidi Assistant must not answer (staff replies still work). */
export function disabledChannels(value: string | undefined | null): Set<string> {
  return new Set((value ?? "").split(",").map((s) => s.trim().toLowerCase()).filter((s) => ["web", "whatsapp", "line"].includes(s)));
}

export type WhatsAppConsentCommand = "stop" | "start" | null;

const STOP_COMMANDS = new Set([
  "stop",
  "unsubscribe",
  "opt out",
  "optout",
  "no more messages",
  "stop messages",
  "stop promotions",
  "หยุด",
  "หยุดส่ง",
  "หยุดรับโปรโมชัน",
  "หยุดรับโปรโมชั่น",
  "ยกเลิกข้อความ",
  "ไม่รับข้อความ",
  "ไม่รับข่าวสาร",
  "退订",
  "退訂",
  "停止",
  "取消订阅",
  "取消訂閱",
  "不要再发",
  "不要再發",
]);

const START_COMMANDS = new Set([
  "start",
  "resume",
  "subscribe",
  "เริ่มใหม่",
  "เปิดข้อความ",
  "开始",
  "開始",
  "恢复",
  "恢復",
  "重新订阅",
  "重新訂閱",
]);

/**
 * Pure deterministic EN/TH/ZH opt-out (`stop`) and re-opt-in (`start`) detector.
 * Matches only standalone explicit consent commands so ordinary sentences like
 * "Can we stop at a coffee shop?" never trigger a false opt-out.
 */
export function detectWhatsAppConsentCommand(text: string | null | undefined): WhatsAppConsentCommand {
  if (typeof text !== "string") return null;
  const normalized = text
    .trim()
    .replace(/^[\s"'`.,!?。！？、:;()[\]-]+|[\s"'`.,!?。！？、:;()[\]-]+$/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
  if (!normalized || normalized.length > 40) return null;
  if (STOP_COMMANDS.has(normalized)) return "stop";
  if (START_COMMANDS.has(normalized)) return "start";
  return null;
}

/** One short localized confirmation message for STOP / START consent commands. */
export function consentConfirmationText(command: "stop" | "start", originalText: string): string {
  const isThai = /[\u0E00-\u0E7F]/.test(originalText);
  const isChinese = !isThai && /[\u4E00-\u9FFF]/.test(originalText);
  if (command === "stop") {
    if (isThai) return "รับทราบค่ะ เราหยุดส่งข้อความอัตโนมัติให้แล้ว หากต้องการติดต่อเรื่องรถรับส่งอีกครั้ง พิมพ์ START หรือ เริ่มใหม่ ได้ทุกเมื่อค่ะ";
    if (isChinese) return "好的，我们已停止向您发送自动消息。如需再次咨询接送服务，随时回复 START 或 开始 即可。";
    return "Understood, we have stopped automated messages. Reply START anytime if you would like help with a transfer again.";
  }
  if (isThai) return "เปิดรับข้อความอีกครั้งเรียบร้อยแล้วค่ะ แจ้งเส้นทางหรือรายละเอียดการเดินทางได้เลยค่ะ";
  if (isChinese) return "已重新开启消息服务，欢迎随时发送您的行程需求。";
  return "Welcome back, automated messages are enabled again. How can we help with your trip in Thailand?";
}

export type MetaErrorKind =
  | "spam_quality_warning"
  | "marketing_frequency_cap"
  | "marketing_experiment_block"
  | "undeliverable"
  | "pair_rate_limit"
  | "throughput_rate_limit"
  | "outside_window"
  | "unknown";

export type MetaErrorAction = {
  code: string;
  kind: MetaErrorKind;
  retryable: boolean;
  alertOwner: boolean;
  tripThreshold?: number;
  tripWindowMs?: number;
  tripDurationMs?: number;
  marketingCooldownMs?: number;
  pairCooldownMs?: number;
  markUndeliverable?: boolean;
};

/** Classifies Meta WhatsApp Cloud API error codes into deterministic circuit-breaker / cooldown actions. */
export function classifyMetaErrorCode(code: string | number | null | undefined): MetaErrorAction {
  const normalized = code == null ? "" : String(code).trim();
  switch (normalized) {
    case "131048":
      return {
        code: "131048",
        kind: "spam_quality_warning",
        retryable: false,
        alertOwner: true,
        tripThreshold: 2,
        tripWindowMs: 15 * 60_000,
        tripDurationMs: 60 * 60_000,
      };
    case "131049":
      return {
        code: "131049",
        kind: "marketing_frequency_cap",
        retryable: false,
        alertOwner: false,
        marketingCooldownMs: 48 * 3_600_000,
      };
    case "130472":
      return {
        code: "130472",
        kind: "marketing_experiment_block",
        retryable: false,
        alertOwner: false,
        marketingCooldownMs: 30 * 86_400_000,
      };
    case "131026":
      return {
        code: "131026",
        kind: "undeliverable",
        retryable: false,
        alertOwner: false,
        markUndeliverable: true,
      };
    case "131056":
      return {
        code: "131056",
        kind: "pair_rate_limit",
        retryable: false,
        alertOwner: false,
        pairCooldownMs: 120_000,
      };
    case "130429":
      return {
        code: "130429",
        kind: "throughput_rate_limit",
        retryable: true,
        alertOwner: false,
      };
    case "131047":
      return {
        code: "131047",
        kind: "outside_window",
        retryable: false,
        alertOwner: false,
      };
    default:
      return {
        code: normalized || "unknown",
        kind: "unknown",
        retryable: false,
        alertOwner: false,
      };
  }
}
