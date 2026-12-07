import { env } from "cloudflare:workers";
import { sendWhatsappTemplate, WhatsAppApiError, whatsappConfigured } from "@/lib/channels";
import { ASSISTANT_NAME } from "@/lib/cee/name";
import { VEHICLES, type VehicleId } from "@/lib/vehicles";
import { conversationById } from "@/lib/website-chat";
import { ensureFoundationTables, logActivity } from "./activity-log";
import { customerLocale } from "./quote-rules";
import {
  checkTemplateOutboundGuards,
  ensureWhatsAppShieldTables,
  recordExtendedDeliveryStatus,
  recordWhatsAppMetaError,
} from "./whatsapp-health";

// Approved Meta WhatsApp Cloud API template catalog + guarded sending engine.
// Automatic utility triggers remain off until WHATSAPP_TEMPLATES_ENABLED="1" is explicitly set
// after Meta approves the 5 templates in WhatsApp Manager.

type Stmt = {
  bind: (...v: unknown[]) => Stmt;
  first: <T>() => Promise<T | null>;
  all: <T>() => Promise<{ results: T[] }>;
  run: () => Promise<{ meta?: { changes?: number } }>;
};
type Db = { prepare: (sql: string) => Stmt; batch: (s: Stmt[]) => Promise<unknown> };
const db = () => env.DB as unknown as Db;
const vars = () => env as unknown as Record<string, string | undefined>;
const nowIso = () => new Date().toISOString();

export type TemplateCategory = "utility" | "marketing";
export type TemplateLanguage = "en" | "th";
export type TemplateParamSpec = { key: string; label: string; placeholder: string };

export type WhatsAppTemplateSpec = {
  name:
    | "waydidi_booking_confirmed"
    | "waydidi_driver_assigned"
    | "waydidi_quote_ready"
    | "waydidi_support_reopen"
    | "waydidi_quote_followup";
  label: string;
  category: TemplateCategory;
  description: string;
  languages: readonly TemplateLanguage[];
  params: readonly TemplateParamSpec[];
  bodyPreview: Record<TemplateLanguage, string>;
};

export const WHATSAPP_TEMPLATES: readonly WhatsAppTemplateSpec[] = [
  {
    name: "waydidi_booking_confirmed",
    label: "Booking confirmed",
    category: "utility",
    description: "Confirm a booked Waydidi transfer with reference, route, pickup time, and vehicle.",
    languages: ["en", "th"],
    params: [
      { key: "booking_ref", label: "Booking reference", placeholder: "WD-482910" },
      { key: "route", label: "Route", placeholder: "BKK Airport to Hilton Pattaya" },
      { key: "pickup_datetime", label: "Pickup date & time", placeholder: "15 Dec 2026 at 14:30" },
      { key: "vehicle", label: "Vehicle", placeholder: "Comfort SUV" },
    ],
    bodyPreview: {
      en: "Your Waydidi transfer {{1}} is confirmed.\nRoute: {{2}}\nPickup: {{3}}\nVehicle: {{4}}\nWe will share your driver details before pickup. Reply here anytime if your plans change.",
      th: "ยืนยันการจองรถ Waydidi หมายเลข {{1}} เรียบร้อยแล้วค่ะ\nเส้นทาง: {{2}}\nวันและเวลารับ: {{3}}\nประเภทรถ: {{4}}\nทีมงานจะส่งข้อมูลคนขับให้ก่อนเวลานัดรับ สามารถตอบกลับแชทนี้ได้ทุกเมื่อค่ะ",
    },
  },
  {
    name: "waydidi_driver_assigned",
    label: "Driver assigned",
    category: "utility",
    description: "Share assigned driver name, vehicle/plate, and pickup meeting point.",
    languages: ["en", "th"],
    params: [
      { key: "booking_ref", label: "Booking reference", placeholder: "WD-482910" },
      { key: "driver_name", label: "Driver name", placeholder: "Somchai Jaidee" },
      { key: "car_model_plate", label: "Car & plate", placeholder: "Toyota Fortuner (1กข 4829)" },
      { key: "meeting_info", label: "Meeting point", placeholder: "Gate 3 arrivals with Waydidi sign" },
    ],
    bodyPreview: {
      en: "Driver assigned for booking {{1}}.\nDriver: {{2}}\nVehicle: {{3}}\nMeeting point: {{4}}\nSafe travels with Waydidi. Reply here if you need any help.",
      th: "แจ้งข้อมูลคนขับสำหรับการจอง {{1}} ค่ะ\nคนขับ: {{2}}\nรถและทะเบียน: {{3}}\nจุดนัดพบ: {{4}}\nขอให้เดินทางโดยสวัสดิภาพกับ Waydidi หากต้องการความช่วยเหลือตอบกลับแชทนี้ได้เลยค่ะ",
    },
  },
  {
    name: "waydidi_quote_ready",
    label: "Quote ready",
    category: "utility",
    description: "Deliver a customer-requested quote link outside the 24-hour service window.",
    languages: ["en", "th"],
    params: [
      { key: "route", label: "Trip route", placeholder: "BKK Airport to Pattaya" },
      { key: "price_thb", label: "Price (THB)", placeholder: "1,800" },
      { key: "quote_url", label: "Quote link", placeholder: "https://waydidi.com/quote/..." },
    ],
    bodyPreview: {
      en: "Your requested Waydidi quote is ready.\nTrip: {{1}}\nFixed price: THB {{2}} (per private car)\nView and confirm here: {{3}}",
      th: "ใบเสนอราคาที่คุณสอบถามกับ Waydidi พร้อมแล้วค่ะ\nเส้นทาง: {{1}}\nราคาเหมาจ่ายต่อคัน: {{2}} บาท\nตรวจสอบและยืนยันการจองได้ที่ลิงก์นี้: {{3}}",
    },
  },
  {
    name: "waydidi_support_reopen",
    label: "Reopen support chat",
    category: "utility",
    description: "Follow up on an existing support request once the 24-hour WhatsApp window has closed.",
    languages: ["en", "th"],
    params: [
      { key: "customer_name", label: "Customer name", placeholder: "Alex" },
      { key: "topic_summary", label: "Topic summary", placeholder: "your Phuket airport pickup inquiry" },
    ],
    bodyPreview: {
      en: "Hi {{1}}, this is the Waydidi support team following up on {{2}}. Please reply to this message whenever you are ready to continue.",
      th: "สวัสดีค่ะคุณ {{1}} ทีมงาน Waydidi ขอติดตามเรื่อง {{2}} ค่ะ สามารถตอบกลับข้อความนี้ได้ทุกเมื่อที่สะดวกค่ะ",
    },
  },
  {
    name: "waydidi_quote_followup",
    label: "Quote follow-up (Marketing)",
    category: "marketing",
    description: "Gentle reminder for an open quote (strictly opt-out & marketing cooldown gated; includes Quick Reply opt-out).",
    languages: ["en", "th"],
    params: [
      { key: "customer_name", label: "Customer name", placeholder: "Alex" },
      { key: "route", label: "Route", placeholder: "BKK Airport to Pattaya" },
      { key: "quote_url", label: "Quote link", placeholder: "https://waydidi.com/quote/..." },
    ],
    bodyPreview: {
      en: "Hi {{1}}, your private car quote for {{2}} with Waydidi is still available. Book online in one tap here: {{3}}",
      th: "สวัสดีค่ะคุณ {{1}} ใบเสนอราคารถส่วนตัวเส้นทาง {{2}} จาก Waydidi ยังสามารถจองได้อยู่นะคะ กดจองออนไลน์ได้ที่นี่เลยค่ะ: {{3}}",
    },
  },
] as const;

export const whatsappTemplatesEnabled = () => vars().WHATSAPP_TEMPLATES_ENABLED === "1";

export function findTemplateSpec(name: string | null | undefined): WhatsAppTemplateSpec | null {
  if (!name) return null;
  return WHATSAPP_TEMPLATES.find((t) => t.name === name) ?? null;
}

/**
 * Meta Cloud API rejects newlines, tabs, and >4 consecutive spaces inside template text parameters.
 * Strips control whitespace, collapses repeated spaces, trims, and caps to 160 characters.
 */
export function sanitizeTemplateParam(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const cleaned = String(value)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 160);
  return cleaned.length > 0 ? cleaned : null;
}

export function validateTemplateSend(input: {
  templateName: unknown;
  language: unknown;
  params: unknown;
}):
  | { ok: true; spec: WhatsAppTemplateSpec; language: TemplateLanguage; orderedParams: string[]; renderedBody: string }
  | { ok: false; error: string } {
  const spec = typeof input.templateName === "string" ? findTemplateSpec(input.templateName.trim()) : null;
  if (!spec) return { ok: false, error: "Choose a valid approved WhatsApp template." };
  const lang = typeof input.language === "string" ? input.language.trim().toLowerCase() : "";
  if (!spec.languages.includes(lang as TemplateLanguage)) {
    return { ok: false, error: `Unsupported template language. Choose one of: ${spec.languages.join(", ")}.` };
  }
  const language = lang as TemplateLanguage;
  const rawParams = input.params;
  const orderedParams: string[] = [];

  if (Array.isArray(rawParams)) {
    if (rawParams.length !== spec.params.length) {
      return { ok: false, error: `Template ${spec.name} requires ${spec.params.length} parameters.` };
    }
    for (let i = 0; i < spec.params.length; i++) {
      const cleaned = sanitizeTemplateParam(rawParams[i]);
      if (!cleaned) return { ok: false, error: `Missing or empty template parameter: ${spec.params[i].label}.` };
      orderedParams.push(cleaned);
    }
  } else if (rawParams && typeof rawParams === "object") {
    const record = rawParams as Record<string, unknown>;
    for (const param of spec.params) {
      const cleaned = sanitizeTemplateParam(record[param.key]);
      if (!cleaned) return { ok: false, error: `Missing or empty template parameter: ${param.label}.` };
      orderedParams.push(cleaned);
    }
  } else {
    return { ok: false, error: "Provide template parameters." };
  }

  let renderedBody = spec.bodyPreview[language];
  orderedParams.forEach((val, idx) => {
    renderedBody = renderedBody.replaceAll(`{{${idx + 1}}}`, val);
  });

  return { ok: true, spec, language, orderedParams, renderedBody };
}

export type SendTemplateResult =
  | { ok: true; messageId: string; channelMessageId: string; deliveryStatus: "sent" }
  | {
      ok: false;
      status: number;
      error: string;
      code?: string;
      deliveryStatus?: "failed" | "suppressed_opt_out" | "suppressed_circuit_breaker";
      messageId?: string;
    };

/**
 * Validates, anti-ban checks, sends, and persists an approved WhatsApp template message for a conversation.
 */
export async function sendConversationTemplate(input: {
  conversationId: string;
  templateName: unknown;
  language: unknown;
  params: unknown;
  actor: string;
  senderName: string;
  staffId?: string | null;
  isBot?: boolean;
  activePaidBookingOverride?: boolean;
  dedupeKey?: string | null;
}): Promise<SendTemplateResult> {
  await ensureWhatsAppShieldTables();
  await ensureFoundationTables();

  const c = await conversationById(input.conversationId);
  if (!c) return { ok: false, status: 404, error: "Conversation not found." };
  if ((c.channel ?? "web") !== "whatsapp" || !c.channel_user_id) {
    return { ok: false, status: 400, error: "WhatsApp templates can only be sent to WhatsApp conversations." };
  }

  const validated = validateTemplateSend({
    templateName: input.templateName,
    language: input.language,
    params: input.params,
  });
  if (!validated.ok) return { ok: false, status: 400, error: validated.error };

  const { spec, language, orderedParams, renderedBody } = validated;
  const guard = await checkTemplateOutboundGuards({
    conversationId: c.id,
    channelUserId: c.channel_user_id,
    category: spec.category,
    activePaidBookingOverride: Boolean(input.activePaidBookingOverride),
  });

  const now = nowIso();
  const messageId = crypto.randomUUID();
  const isBot = input.isBot ? 1 : 0;

  if (!guard.allowed) {
    const marker = `${guard.status}:${messageId}`;
    await db().batch([
      db()
        .prepare(
          `INSERT INTO website_chat_messages(id,conversation_id,sender,body,staff_id,created_at,sender_name,is_bot,channel_message_id,telegram_status)
           VALUES(?,?,'staff',?,?,?,?,?,?,'skipped')`,
        )
        .bind(messageId, c.id, renderedBody, input.staffId ?? null, now, input.senderName, isBot, marker),
      db().prepare("UPDATE website_conversations SET updated_at=?,last_message_at=? WHERE id=?").bind(now, now, c.id),
    ]);
    await recordExtendedDeliveryStatus(marker, guard.status, guard.errorCode, now);
    await logActivity({
      event: "send_suppressed",
      status: "suppressed",
      actor: input.actor,
      channel: "whatsapp",
      conversationId: c.id,
      dedupeKey: input.dedupeKey ? `${input.dedupeKey}:suppressed` : `${guard.status}:${messageId}`,
      summary: `${spec.name} suppressed: ${guard.reason}`,
      detail: { template: spec.name, category: spec.category, language, status: guard.status, errorCode: guard.errorCode },
    });
    return {
      ok: false,
      status: guard.status === "suppressed_opt_out" ? 403 : 429,
      error: guard.reason,
      code: guard.errorCode,
      deliveryStatus: guard.status,
      messageId,
    };
  }

  if (!whatsappConfigured()) {
    return { ok: false, status: 503, error: "WhatsApp Cloud API is not configured." };
  }

  await db().batch([
    db()
      .prepare(
        `INSERT INTO website_chat_messages(id,conversation_id,sender,body,staff_id,created_at,sender_name,is_bot,telegram_status)
         VALUES(?,?,'staff',?,?,?,?,?,'skipped')`,
      )
      .bind(messageId, c.id, renderedBody, input.staffId ?? null, now, input.senderName, isBot),
    db().prepare("UPDATE website_conversations SET updated_at=?,last_message_at=? WHERE id=?").bind(now, now, c.id),
  ]);

  try {
    const sentId = await sendWhatsappTemplate({
      to: c.channel_user_id,
      templateName: spec.name,
      language,
      bodyParams: orderedParams,
    });
    const storedId = sentId ?? `tpl:${messageId}`;
    await db().prepare("UPDATE website_chat_messages SET channel_message_id=? WHERE id=?").bind(storedId, messageId).run();
    await recordExtendedDeliveryStatus(storedId, "sent", null, now);
    await logActivity({
      event: "template_sent",
      status: "ok",
      actor: input.actor,
      channel: "whatsapp",
      conversationId: c.id,
      dedupeKey: input.dedupeKey ?? `wa-tpl:${messageId}`,
      summary: `Sent WhatsApp ${spec.category} template ${spec.name} (${language})`,
      detail: { template: spec.name, category: spec.category, language, channelMessageId: storedId },
    });
    return { ok: true, messageId, channelMessageId: storedId, deliveryStatus: "sent" };
  } catch (error) {
    const marker = `failed:${messageId}`;
    const errCode = error instanceof WhatsAppApiError ? error.code : null;
    const errMsg = error instanceof Error ? error.message : "WhatsApp template send failed.";
    await db().prepare("UPDATE website_chat_messages SET channel_message_id=? WHERE id=?").bind(marker, messageId).run();
    await recordExtendedDeliveryStatus(marker, "failed", errCode, now);
    if (error instanceof WhatsAppApiError && error.code) {
      await recordWhatsAppMetaError({
        code: error.code,
        channelUserId: c.channel_user_id,
        conversationId: c.id,
        messageId: marker,
        source: "send",
      }).catch(() => undefined);
    }
    await logActivity({
      event: "send_failed",
      status: "error",
      actor: input.actor,
      channel: "whatsapp",
      conversationId: c.id,
      summary: `WhatsApp template ${spec.name} failed${errCode ? ` (error ${errCode})` : ""}: ${errMsg}`,
      detail: { template: spec.name, category: spec.category, language, errorCode: errCode },
    });
    return {
      ok: false,
      status: 502,
      error: errMsg,
      ...(errCode ? { code: errCode } : {}),
      deliveryStatus: "failed",
      messageId,
    };
  }
}

/** Finds the active WhatsApp conversation linked to a booking via chat payment links, CRM quotes, CRM sources, or phone. */
export async function findWhatsAppConversationForBooking(
  reference: string,
  customerPhone?: string | null,
): Promise<{ id: string; channel_user_id: string } | null> {
  const now = nowIso();
  const fromLink = await db()
    .prepare(
      `SELECT c.id, c.channel_user_id
       FROM chat_payment_links l
       JOIN website_conversations c ON c.id = l.conversation_id
       WHERE l.booking_reference = ? AND c.channel = 'whatsapp' AND c.channel_user_id IS NOT NULL AND c.expires_at > ?
       ORDER BY l.created_at DESC LIMIT 1`,
    )
    .bind(reference, now)
    .first<{ id: string; channel_user_id: string }>()
    .catch(() => null);
  if (fromLink) return fromLink;

  const fromQuote = await db()
    .prepare(
      `SELECT c.id, c.channel_user_id
       FROM crm_quotes q
       JOIN crm_sources s ON s.contact_id = q.contact_id AND s.kind = 'chat'
       JOIN website_conversations c ON c.id = s.source_id
       WHERE q.booking_reference = ? AND c.channel = 'whatsapp' AND c.channel_user_id IS NOT NULL AND c.expires_at > ?
       ORDER BY c.last_message_at DESC LIMIT 1`,
    )
    .bind(reference, now)
    .first<{ id: string; channel_user_id: string }>()
    .catch(() => null);
  if (fromQuote) return fromQuote;

  const fromCrm = await db()
    .prepare(
      `SELECT c.id, c.channel_user_id
       FROM crm_sources sb
       JOIN crm_sources sc ON sc.contact_id = sb.contact_id AND sc.kind = 'chat'
       JOIN website_conversations c ON c.id = sc.source_id
       WHERE sb.kind = 'booking' AND sb.source_id = ? AND c.channel = 'whatsapp' AND c.channel_user_id IS NOT NULL AND c.expires_at > ?
       ORDER BY c.last_message_at DESC LIMIT 1`,
    )
    .bind(reference, now)
    .first<{ id: string; channel_user_id: string }>()
    .catch(() => null);
  if (fromCrm) return fromCrm;

  const digits = (customerPhone ?? "").replace(/\D/g, "");
  if (digits.length >= 8) {
    const byPhone = await db()
      .prepare(
        `SELECT id, channel_user_id
         FROM website_conversations
         WHERE channel = 'whatsapp' AND channel_user_id = ? AND expires_at > ?
         ORDER BY last_message_at DESC LIMIT 1`,
      )
      .bind(digits, now)
      .first<{ id: string; channel_user_id: string }>()
      .catch(() => null);
    if (byPhone) return byPhone;
  }

  return null;
}

async function preferredTemplateLanguage(conversationId: string): Promise<TemplateLanguage> {
  const last = await db()
    .prepare("SELECT body FROM website_chat_messages WHERE conversation_id=? AND sender='visitor' ORDER BY rowid DESC LIMIT 1")
    .bind(conversationId)
    .first<{ body: string }>()
    .catch(() => null);
  return customerLocale(last?.body) === "th" ? "th" : "en";
}

/** Fail-safe automatic Utility alert after booking confirmation (no-op unless WHATSAPP_TEMPLATES_ENABLED="1"). */
export async function notifyBookingConfirmedWhatsApp(booking: {
  reference: string;
  pickup: string;
  dropoff: string;
  pickupDate: string;
  pickupTime: string;
  vehicle: string;
  customerPhone?: string | null;
  paymentStatus?: string | null;
}) {
  if (!whatsappTemplatesEnabled() || !whatsappConfigured()) return null;
  const conv = await findWhatsAppConversationForBooking(booking.reference, booking.customerPhone);
  if (!conv) return null;
  const dedupeKey = `wa-tpl:waydidi_booking_confirmed:${booking.reference}`;
  const already = await db()
    .prepare("SELECT id FROM ai_activity_log WHERE dedupe_key=? LIMIT 1")
    .bind(dedupeKey)
    .first()
    .catch(() => null);
  if (already) return null;

  const language = await preferredTemplateLanguage(conv.id);
  const vehicleName = VEHICLES[booking.vehicle as VehicleId]?.name ?? booking.vehicle;
  return sendConversationTemplate({
    conversationId: conv.id,
    templateName: "waydidi_booking_confirmed",
    language,
    params: {
      booking_ref: booking.reference,
      route: `${booking.pickup} to ${booking.dropoff}`,
      pickup_datetime: `${booking.pickupDate} at ${booking.pickupTime}`,
      vehicle: vehicleName,
    },
    actor: "system",
    senderName: ASSISTANT_NAME,
    isBot: true,
    activePaidBookingOverride: booking.paymentStatus === "paid",
    dedupeKey,
  });
}

/** Fail-safe automatic Utility alert after driver assignment commits (no-op unless WHATSAPP_TEMPLATES_ENABLED="1"). */
export async function notifyDriverAssignedWhatsApp(input: {
  reference: string;
  assignmentId: string;
  customerPhone?: string | null;
  paymentStatus?: string | null;
  driverName: string;
  carModelPlate: string;
  meetingInfo: string;
}) {
  if (!whatsappTemplatesEnabled() || !whatsappConfigured()) return null;
  const conv = await findWhatsAppConversationForBooking(input.reference, input.customerPhone);
  if (!conv) return null;
  const dedupeKey = `wa-tpl:waydidi_driver_assigned:${input.assignmentId}`;
  const language = await preferredTemplateLanguage(conv.id);
  return sendConversationTemplate({
    conversationId: conv.id,
    templateName: "waydidi_driver_assigned",
    language,
    params: {
      booking_ref: input.reference,
      driver_name: input.driverName,
      car_model_plate: input.carModelPlate,
      meeting_info: input.meetingInfo,
    },
    actor: "system",
    senderName: ASSISTANT_NAME,
    isBot: true,
    activePaidBookingOverride: input.paymentStatus === "paid",
    dedupeKey,
  });
}
