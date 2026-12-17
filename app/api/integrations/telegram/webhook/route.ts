import { handleQuoteCallback, handleQuotePriceReply } from "@/lib/sales-ai/quote-drafts";
import { env } from "cloudflare:workers";
import { answerInGroup, assistantConfigured } from "@/lib/telegram/assistant";
import { answerJobLookup } from "@/lib/telegram/job-lookup";
import { parseJobLookup } from "@/lib/telegram/job-lookup-rules";
import { answerPdfCommand } from "@/lib/telegram/confirmation-pdf";
import { parsePdfCommand } from "@/lib/telegram/confirmation-pdf-rules";
import { handleBookingBuilder, handleBookingCallback } from "@/lib/telegram/booking-builder";
import { NextResponse } from "next/server";
import { constantTimeEqual } from "@/lib/security";
import { answerCallback, telegramCommentChatId, sendCard, sendPrivate, sendTo, telegramChatId, tg, type TelegramMessage, type TelegramUser } from "@/lib/telegram/client";
import { esc, pickKeyboard } from "@/lib/telegram/cards";
import { acknowledgeBooking, refreshBookingCard } from "@/lib/telegram/bookings";
import { askBookingQuestion, driverChoices, handleBookingAnswer, pickDriver } from "@/lib/telegram/booking-tasks";
import { waitHandover } from "@/lib/telegram/handover";
import { parseBulkCost } from "@/lib/telegram/bulk-cost-rules";
import { setCostsFromMessage } from "@/lib/telegram/bulk-cost";
import { driverGroup, handleDriverCallback, handleDriverGroupMessage, handleDriverPrivate, handleDriverTake } from "@/lib/telegram/driver-group";
import { isDriverGroupChat } from "@/lib/telegram/driver-group-rules";
import { answerPhotoLocation, isLocationQuestion } from "@/lib/telegram/photo-location";
import { postJobCompleted } from "@/lib/telegram/trip-photos";
import { handlePlacePhotoReply, handleTripBuilder, handleTripDraftCallbackRaw, handleTripEmailCallback, handleTripPackageChoice, handleTripTemplatePickCallback } from "@/lib/telegram/trip-builder";
import { verifyTripCompletion } from "@/lib/trip-completion";
import { acknowledgeEdit, approveChange, cancelBookingFromTelegram, declineChange, editKeepDriver, editNewDriver, keepBooking } from "@/lib/telegram/booking-changes";
import { postCallbackAllowed, postCommandRoute } from "@/lib/post-helper-rules";
import { handlePostCallback, handlePostCommand } from "@/lib/telegram/post-helper";
import { parseCollectCommand, parseCollectSwitchCommand, parseLeadCallback, parseReplyQueueCommand } from "@/lib/fb-leads-rules";
import { handleCollectCommand, handleCollectSwitchCommand, handleLeadApprove, handleLeadCallback, handleLeadPreApprove, handleLeadRerollAngle, handleLeadUnapprove, handleRemoteCallback, handleReplyQueueCommand } from "@/lib/telegram/fb-leads";
import { letAiAnswer } from "@/lib/cee/ask-first";
import { addStaffMessage, assign, conversationById, conversationForPrivateMessage, conversationForTelegramMessage, refreshCard, setStatus, telegramClientId } from "@/lib/website-chat";

// Telegram → Waydidi. Verified by the secret-token header, de-duplicated by update_id, and every action
// is checked against the approved Telegram admin list. Callback data is only a hint; it is re-validated here.

type Update = { update_id: number; message?: TelegramMessage; callback_query?: { id: string; from: TelegramUser; data?: string; message?: TelegramMessage } };
type Stmt = { bind: (...v: unknown[]) => Stmt; first: <T>() => Promise<T | null>; all: <T>() => Promise<{ results: T[] }>; run: () => Promise<{ meta: { changes: number } }> };
const db = () => env.DB as { prepare: (sql: string) => Stmt };
const ok = () => NextResponse.json({ ok: true });

async function approved(user: TelegramUser | undefined) {
  if (!user || user.is_bot) return null;
  return db().prepare("SELECT display_name,staff_id FROM telegram_admins WHERE telegram_user_id=? AND enabled=1").bind(String(user.id)).first<{ display_name: string; staff_id: string | null }>();
}

export async function POST(request: Request) {
  const secret = String(env.TELEGRAM_WEBHOOK_SECRET ?? "");
  const given = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (secret.length < 16 || !constantTimeEqual(given, secret)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const update = await request.json().catch(() => null) as Update | null;
  if (!update || typeof update.update_id !== "number") return ok();

  // Claim failed deliveries again; an in-flight delivery has a five-minute lease.
  const fresh = await db().prepare(`INSERT INTO telegram_events(update_id,event_type,processing_status,processed_at) VALUES(?,?,'received',?)
    ON CONFLICT(update_id) DO UPDATE SET processing_status='received',processed_at=excluded.processed_at
    WHERE telegram_events.processing_status='failed' OR (telegram_events.processing_status='received' AND telegram_events.processed_at<?)`)
    .bind(update.update_id, update.callback_query ? "callback" : update.message ? "message" : "other", new Date().toISOString(), new Date(Date.now()-5*60000).toISOString()).run();
  if (!fresh.meta.changes) {
    const existing = await db().prepare("SELECT processing_status FROM telegram_events WHERE update_id=?").bind(update.update_id).first<{processing_status:string}>();
    return existing?.processing_status === "done" ? ok() : NextResponse.json({error:"Delivery is still processing."},{status:503});
  }

  try {
    if (update.callback_query) await handleCallback(update.callback_query);
    else if (update.message) await handleMessage(update.message);
    await db().prepare("UPDATE telegram_events SET processing_status='done' WHERE update_id=?").bind(update.update_id).run();
  } catch (error) {
    await db().prepare("UPDATE telegram_events SET processing_status='failed' WHERE update_id=?").bind(update.update_id).run();
    console.error("telegram webhook failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({error:"Delivery failed. Please retry."},{status:503});
  }
  return ok();
}

async function handleCallback(q: NonNullable<Update["callback_query"]>) {
  // A driver's buttons in their private chat with the bot (sign-up and confirming a job).
  if (q.message?.chat.type === "private" && (q.data ?? "").startsWith("dj_")) return handleDriverCallback(q);
  // «รับงาน» on a job in the driver group: the first tap gets the job.
  if (isDriverGroupChat(driverGroup(), String(q.message?.chat.id ?? ""))) return (q.data ?? "").startsWith("dj_take:") ? handleDriverTake(q) : answerCallback(q.id);
  // ✅ Posted / ⏭ Skip under a Facebook lead: only in the Comment group, by any person there (not a bot).
  if ((q.data ?? "").startsWith("fl_")) {
    const lead = parseLeadCallback(q.data ?? ""), chat = String(q.message?.chat.id ?? "");
    if (!lead || !telegramCommentChatId() || chat !== telegramCommentChatId() || q.from.is_bot) return answerCallback(q.id, "This button doesn't work here.", true);
    const member = await approved(q.from);
    const who = { name: member?.display_name ?? q.from.first_name ?? "member", telegramUserId: String(q.from.id), isTeam: Boolean(member) };
    // Post to Facebook / Pre-approve / Unapprove: only the Waydidi team may approve a comment that Chrome then posts.
    if (lead.action === "approve") return handleLeadApprove(lead.id, who, q.id, chat, q.message?.message_id);
    if (lead.action === "pre_approve") return handleLeadPreApprove(lead.id, who, q.id, chat, q.message?.message_id);
    if (lead.action === "unapprove") return handleLeadUnapprove(lead.id, who, q.id, chat, q.message?.message_id);
    if (lead.action === "angle") return handleLeadRerollAngle(lead.id, who, q.id, chat, q.message?.message_id);
    return handleLeadCallback(lead.action, lead.id, { name: who.name, telegramUserId: who.telegramUserId }, q.id, chat, q.message?.message_id);
  }
  // Buttons under a comment draft: in the Comment group (or the Admin group until one is set up).
  if ((q.data ?? "").startsWith("ph_") && postCallbackAllowed(String(q.message?.chat.id ?? ""), telegramChatId(), telegramCommentChatId())) {
    const member = await approved(q.from);
    // In the Comment group any member may use the buttons (saving knowledge is for the team only); in the Admin group only the team.
    if (!member && (q.from.is_bot || String(q.message?.chat.id) === telegramChatId())) return answerCallback(q.id, `You're not on the Waydidi Telegram team yet. Ask the owner to add your Telegram ID: ${q.from.id}`, true);
    const [phAction, phId] = (q.data ?? "").split(":");
    return handlePostCallback(phAction, phId ?? "", member?.display_name ?? q.from.first_name ?? "member", q.id, q.message?.message_id, String(q.message?.chat.id), { id: String(q.from.id), isTeam: Boolean(member) });
  }
  // Facebook Leads remote control buttons (fbrc_start / fbrc_stop / fbrc_status): Comment group OR Admin group, team only.
  if ((q.data ?? "").startsWith("fbrc_")) {
    const chat = String(q.message?.chat.id ?? ""), commentChat = telegramCommentChatId();
    if (chat !== telegramChatId() && (!commentChat || chat !== commentChat)) return answerCallback(q.id, "This button doesn't work here.", true);
    const member = await approved(q.from);
    if (!member) return answerCallback(q.id, `You're not on the Waydidi Telegram team yet. Ask the owner to add your Telegram ID: ${q.from.id}`, true);
    return handleRemoteCallback(q.data ?? "", { name: member.display_name, telegramUserId: String(q.from.id) }, q.id, chat, q.message?.message_id, { existingText: q.message?.text });
  }
  if (String(q.message?.chat.id ?? "") !== telegramChatId()) return answerCallback(q.id, "This chat isn't connected to Waydidi.", true);
  const admin = await approved(q.from);
  if (!admin) return answerCallback(q.id, `You're not on the Waydidi Telegram team yet. Ask the owner to add your Telegram ID: ${q.from.id}`, true);
  // Quote drafts from the assistant: owner only, checked again inside (decision D13).
  if ((q.data ?? "").startsWith("sq_")) { const a = await handleQuoteCallback(q.data ?? "", q.from, q.message?.message_id ?? null); return answerCallback(q.id, a.text, Boolean(a.alert)); }
  // /add_trip v2 draft quick-edits (tpd_*), 2-step email itinerary (tpe_*), and city-list picks (tpt_*): route raw q.data before 3-segment split.
  if ((q.data ?? "").startsWith("tpd_")) return handleTripDraftCallbackRaw(q.data ?? "", admin, q);
  if ((q.data ?? "").startsWith("tpe_")) return handleTripEmailCallback(q.data ?? "", admin, q);
  if ((q.data ?? "").startsWith("tpt_")) return handleTripTemplatePickCallback(q.data ?? "", admin, q);
  const [action, target, extra] = (q.data ?? "").split(":");
  if (!target || target.length > 60) return answerCallback(q.id, "Unknown action.");
  // A package choice under a /add_trip question (the team member is checked above).
  if (action === "tp_pkg") return handleTripPackageChoice(q, admin);
  // "สร้างการจอง" / "ยกเลิก" under a /add_booking draft (the team member is checked above).
  if (action === "bkb_ok" || action === "bkb_no") return handleBookingCallback(action, target, extra ?? "", { name: admin.display_name }, q);
  if (action === "bkb_done") return answerCallback(q.id);
  const who = { name: admin.display_name, staffId: admin.staff_id, telegramUserId: String(q.from.id) };

  if (action === "trip_done") {
    // An admin checked the driver's Drop photo: the job is completed and the driver's page says so.
    const done = await verifyTripCompletion(target, `telegram:${admin.display_name}`);
    if (done.result === "invalid") return answerCallback(q.id, "This job can't be completed from here any more. Open the booking to check it.", true);
    if (q.message) await tg("editMessageReplyMarkup", { chat_id: telegramChatId(), message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: `✅ Completed · ${admin.display_name}`, callback_data: `trip_done:${target}` }]] } }).catch(() => undefined);
    if (done.reference) await refreshBookingCard(done.reference).catch(() => undefined);
    // The same Completed job message (route, driver, photos) as when the driver's photos complete it, in both groups.
    if (done.result === "done" && done.reference) await postJobCompleted(done.reference, done.leg ?? "outbound").catch((error) => console.error("Telegram completed job message failed", error));
    return answerCallback(q.id, done.result === "done" ? "Job completed ✓" : "Already completed.");
  }
  if (action === "bk_pmap" || action === "bk_dmap") {
    await askBookingQuestion(target, action === "bk_pmap" ? "pickup_map" : "dropoff_map", q.from,q.id);
    return answerCallback(q.id, "Paste the Google Maps share link.");
  }
  if (action === "bk_cost" || action === "bk_rcost" || action === "bk_drv") {
    const taken = await db().prepare("SELECT acknowledged_by FROM telegram_booking_cards WHERE booking_reference=?").bind(target).first<{ acknowledged_by: string | null }>();
    if (!taken?.acknowledged_by) return answerCallback(q.id, "Assign the booking first.", true);
    await askBookingQuestion(target, action === "bk_rcost" ? "return_cost" : action === "bk_cost" ? "cost" : "driver_name", q.from,q.id);
    return answerCallback(q.id, (action === "bk_cost" || action === "bk_rcost") ? "Type the driver cost." : "Answer the driver questions one by one.");
  }
  if (action === "bk_dl" || action === "bk_dp" || action === "bk_dx") {
    const card = await db().prepare("SELECT acknowledged_by,driver_done FROM telegram_booking_cards WHERE booking_reference=?").bind(target).first<{ acknowledged_by: string | null; driver_done: number }>();
    if (!card?.acknowledged_by) return answerCallback(q.id, "Assign the booking first.", true);
    if (card.driver_done) { await refreshBookingCard(target); return answerCallback(q.id, "A driver is already set.", true); }
    if (action === "bk_dx") { await refreshBookingCard(target); return answerCallback(q.id); }
    if (action === "bk_dl") {
      const drivers = await driverChoices();
      if (!drivers.length) return answerCallback(q.id, "No active drivers yet. Use Add outsource driver.", true);
      const rows = drivers.map((d) => [{ text: d.full_name.slice(0, 40), callback_data: `bk_dp:${target}:${d.id}` }]);
      await tg("editMessageReplyMarkup", { chat_id: q.message!.chat.id, message_id: q.message!.message_id, reply_markup: { inline_keyboard: [...rows, [{ text: "Back", callback_data: `bk_dx:${target}` }]] } }).catch(() => undefined);
      return answerCallback(q.id, "Choose a driver.");
    }
    const picked = extra ? await pickDriver(target, extra, admin.display_name, refreshBookingCard) : false;
    return answerCallback(q.id, picked ? "Driver assigned." : "Couldn't assign that driver (see the message in the group).", !picked);
  }
  if (action === "noop") return answerCallback(q.id);
  if (action === "bk_cancel") return answerCallback(q.id, await cancelBookingFromTelegram(target, admin.display_name, extra), true);
  if (action === "bk_keep") return answerCallback(q.id, await keepBooking(target, admin.display_name, extra), true);
  if (action === "chg_ok") return answerCallback(q.id, await approveChange(target, admin.display_name), true);
  if (action === "chg_no") return answerCallback(q.id, await declineChange(target, admin.display_name), true);
  // A booking that already has a driver was edited: Assign to me, then «คนขับปัจจุบัน» or «คนขับใหม่».
  if (action === "edit_ack") return answerCallback(q.id, await acknowledgeEdit(target, admin.display_name), true);
  if (action === "edit_cur") return answerCallback(q.id, await editKeepDriver(target, admin.display_name), true);
  if (action === "edit_new") return answerCallback(q.id, await editNewDriver(target, admin.display_name, q.from), true);
  if (action === "booking_assign") {
    const done = await acknowledgeBooking(target, admin.display_name);
    return answerCallback(q.id, done ? "Booking is yours." : "Someone already took this booking.");
  }
  const c = await conversationById(target);
  if (!c) return answerCallback(q.id, "That conversation no longer exists.", true);
  switch (action) {
    case "chat_assign": {
      const done = await assign(c.id, who, false);
      // On a "Needs a person" card: drop its buttons and say who took it.
      if (q.message && q.message.message_id !== c.telegram_message_id) await tg("editMessageReplyMarkup", { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: done ? `Taken by ${admin.display_name}` : `Taken by ${c.assigned_name}`, callback_data: "noop:x" }]] } }).catch(() => undefined);
      return answerCallback(q.id, done ? "Assigned to you." : `Already assigned to ${c.assigned_name}.`);
    }
    case "chat_ai": {
      const done = await letAiAnswer(c.id);
      return answerCallback(q.id, done ? "Waydidi Assistant (AI) will answer." : c.assigned_name ? `Already assigned to ${c.assigned_name}.` : "Someone already chose.");
    }
    case "chat_wait": return answerCallback(q.id, await waitHandover(c.id, admin.display_name), true);
    case "chat_pending": await setStatus(c.id, "pending"); return answerCallback(q.id, "Marked pending.");
    case "chat_open": await setStatus(c.id, "open"); return answerCallback(q.id, "Marked open.");
    case "chat_close": await setStatus(c.id, "closed"); return answerCallback(q.id, "Closed.");
    case "chat_reopen": await setStatus(c.id, "open"); return answerCallback(q.id, "Reopened.");
    // "Let other assign": show the team as buttons on this card; "ct" assigns the one picked.
    case "chat_pick": {
      const team = (await db().prepare("SELECT telegram_user_id,display_name FROM telegram_admins WHERE enabled=1 ORDER BY display_name LIMIT 20").all<{ telegram_user_id: string; display_name: string }>()).results;
      if (!team.length) return answerCallback(q.id, "Add people under Admin → Website chat → Telegram team first.", true);
      if (q.message) await tg("editMessageReplyMarkup", { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: pickKeyboard(c.id, team) } }).catch(() => undefined);
      return answerCallback(q.id, "Choose who should take this chat.");
    }
    case "ct": {
      const member = await db().prepare("SELECT telegram_user_id,display_name,staff_id FROM telegram_admins WHERE telegram_user_id=? AND enabled=1").bind(extra ?? "").first<{ telegram_user_id: string; display_name: string; staff_id: string | null }>();
      if (!member) return answerCallback(q.id, "That person isn't on the team any more.", true);
      await assign(c.id, { name: member.display_name, staffId: member.staff_id, telegramUserId: member.telegram_user_id }, true);
      return answerCallback(q.id, `Assigned to ${member.display_name}.`);
    }
    case "chat_cancel": await refreshCard(c.id, true).catch(() => undefined); return answerCallback(q.id);
    case "chat_reply": {
      // force_reply opens Telegram's reply box on the tapper's phone, so the answer is linked to this chat.
      const hi = q.from?.first_name ? ` ${esc(q.from.first_name)},` : "";
      const prompt = await tg<TelegramMessage>("sendMessage", { chat_id: telegramChatId(), parse_mode: "HTML",
        text: `${hi} type your answer to <b>${esc(c.public_id)}</b> · ${esc(c.customer_name || "Website visitor")} and send it.`,
        reply_markup: { force_reply: true, selective: true, input_field_placeholder: `Answer ${c.public_id}` },
        ...(c.telegram_message_id ? { reply_parameters: { message_id: c.telegram_message_id, allow_sending_without_reply: true } } : {}) });
      await db().prepare("INSERT OR IGNORE INTO telegram_reply_prompts(telegram_message_id,conversation_id,created_at,telegram_user_id) VALUES(?,?,?,?)").bind(prompt.message_id, c.id, new Date().toISOString(), q.from ? String(q.from.id) : null).run();
      return answerCallback(q.id);
    }
    default: return answerCallback(q.id, "Unknown action.");
  }
}

async function handlePrivate(m: TelegramMessage) {
  const text = (m.text ?? "").trim(), chatId = String(m.chat.id);
  const admin = await approved(m.from);
  if (text === "/start" || text.startsWith("/start ")) {
    await sendPrivate(chatId, admin ? `Hi ${esc(admin.display_name)}. Chats assigned to you will arrive here. Just type to answer the customer.` : `Hi! Your Telegram ID is <code>${m.from?.id ?? "unknown"}</code>. Ask the Waydidi owner to add you to the Telegram team.`).catch(() => undefined);
    return;
  }
  if (!admin || !text || text.startsWith("/")) return;
  const saved = await db().prepare("SELECT conversation_id FROM website_chat_messages WHERE client_id=? AND sender='staff' LIMIT 1").bind(telegramClientId(chatId, m.message_id)).first<{ conversation_id: string }>();
  const conversationId = saved?.conversation_id ?? await conversationForPrivateMessage(chatId, m.reply_to_message?.message_id ?? null);
  if (!conversationId) { await sendPrivate(chatId, "No chat to answer yet. Chats assigned to you will appear here.").catch(() => undefined); return; }
  if (text.length > 2000) { await sendPrivate(chatId, "Not sent: replies can be up to 2,000 characters.", m.message_id).catch(() => undefined); return; }
  const result = await addStaffMessage(conversationId, text, { name: admin.display_name, staffId: admin.staff_id, telegramUserId: String(m.from!.id) }, "telegram", m.message_id, chatId);
  // Normal one-to-one feel: no "sent" receipts, only a note if something went wrong.
  if ("error" in result) await sendPrivate(chatId, `Not sent: ${esc(result.error ?? "")}`, m.message_id).catch(() => undefined);
}

async function handleMessage(m: TelegramMessage) {
  const text0 = (m.text ?? "").trim();
  // Setup helper: before TELEGRAM_CHAT_ID is set, /chatid in a group answers with that group's ID.
  if (!telegramChatId() && (text0 === "/chatid" || text0.startsWith("/chatid@"))) {
    await tg("sendMessage", { chat_id: m.chat.id, parse_mode: "HTML", reply_parameters: { message_id: m.message_id, allow_sending_without_reply: true },
      text: `This group's chat ID is <code>${m.chat.id}</code>. Add it in Cloudflare as TELEGRAM_CHAT_ID.` }).catch(() => undefined);
    return;
  }
  // Setup helper for the driver group: /chatid there answers with its ID until TELEGRAM_DRIVER_CHAT_ID (or _SOUTH) is set.
  if (telegramChatId() && String(m.chat.id) !== telegramChatId() && String(m.chat.id) !== telegramCommentChatId() && m.chat.type !== "private" && !isDriverGroupChat(driverGroup(), String(m.chat.id)) && (text0 === "/chatid" || text0.startsWith("/chatid@"))) {
    await tg("sendMessage", { chat_id: m.chat.id, parse_mode: "HTML", reply_parameters: { message_id: m.message_id, allow_sending_without_reply: true },
      text: `This group's chat ID is <code>${m.chat.id}</code>. For the driver group, add it in Cloudflare as TELEGRAM_DRIVER_CHAT_ID (the south group: TELEGRAM_DRIVER_CHAT_ID_SOUTH) and set TELEGRAM_DRIVER_JOBS=1. For the Comment group (Facebook comment drafts), add it as TELEGRAM_COMMENT_CHAT_ID.` }).catch(() => undefined);
    return;
  }
  // Private chat with the bot: drivers taking a job or signing up, otherwise the assignee answering their chats.
  if (m.chat.type === "private") { if (!await handleDriverPrivate(m)) await handlePrivate(m); return; }
  // The driver group: only "งานของฉัน" is answered (privately); nothing from the team group is ever posted there.
  if (isDriverGroupChat(driverGroup(), String(m.chat.id))) { await handleDriverGroupMessage(m); return; }
  // The Comment group: only /c, for every member of the group (each has a monthly limit).
  const commentChat = telegramCommentChatId();
  if (commentChat && String(m.chat.id) === commentChat) {
    const commentText = (m.text ?? "").trim();
    if (parseCollectCommand(commentText) !== null || parseCollectSwitchCommand(commentText) !== null || parseReplyQueueCommand(commentText)) {
      const member = await approved(m.from);
      if (!member) {
        if (!m.from?.is_bot) await sendTo(commentChat, `Only the Waydidi Telegram team can run remote commands. Your Telegram ID is <code>${m.from?.id ?? "unknown"}</code>.`, undefined, m.message_id).catch(() => undefined);
        return;
      }
      const who = { name: member.display_name, telegramUserId: String(m.from!.id) };
      if (await handleCollectCommand(commentText, commentChat, m.message_id, who)) return;
      if (await handleCollectSwitchCommand(commentText, commentChat, m.message_id, who)) return;
      await handleReplyQueueCommand(commentText, commentChat, m.message_id);
      return;
    }
    if (postCommandRoute(String(m.chat.id), telegramChatId(), commentChat, commentText) !== "run") return;
    if (!m.from || m.from.is_bot) return;
    await handlePostCommand(commentText, m.message_id, m.reply_to_message?.text ?? null, commentChat, { id: String(m.from.id) });
    return;
  }
  if (String(m.chat.id) !== telegramChatId()) return;
  const text = (m.text ?? "").trim();
  if (text === "/id" || text.startsWith("/id@")) {
    await sendCard(`Your Telegram ID is <code>${m.from?.id ?? "unknown"}</code>. Ask the Waydidi owner to add it under Admin → Chat → Telegram team.`, undefined, m.message_id);
    return;
  }
  // Answers to "Set cost" / "Add driver information" questions on booking cards.
  const teamMember = await approved(m.from);
  // Facebook Leads remote control (/collect, /collect_switch, /reply_queue): allowed in Admin group too, strictly team only.
  if (parseCollectCommand(text) !== null || parseCollectSwitchCommand(text) !== null || parseReplyQueueCommand(text)) {
    if (!teamMember) {
      if (!m.from?.is_bot) await sendCard(`Only the Waydidi Telegram team can run remote commands. Your Telegram ID is <code>${m.from?.id ?? "unknown"}</code>.`, undefined, m.message_id).catch(() => undefined);
      return;
    }
    const who = { name: teamMember.display_name, telegramUserId: String(m.from!.id) };
    if (await handleCollectCommand(text, telegramChatId(), m.message_id, who)) return;
    if (await handleCollectSwitchCommand(text, telegramChatId(), m.message_id, who)) return;
    await handleReplyQueueCommand(text, telegramChatId(), m.message_id);
    return;
  }
  // /pdf REF or /pdf name (or /pdf replying to a booking card): the booking's confirmation PDF, for the team only.
  const pdfQuery = parsePdfCommand(text);
  if (pdfQuery !== null) { await answerPdfCommand(pdfQuery, m.message_id, m.reply_to_message?.text ?? m.reply_to_message?.caption ?? null, teamMember ? null : String(m.from?.id ?? "unknown")); return; }
  // /add_booking <details> (and replies to its draft messages): a new booking typed in Telegram, saved after "สร้างการจอง".
  if (await handleBookingBuilder(m, teamMember)) return;
  // /add_trip and /add_attraction (and photos replying to a /add_attraction confirmation): smart trips and attractions from Telegram.
  if (await handleTripBuilder(m, teamMember)) return;
  if (await handlePlacePhotoReply(m, teamMember)) return;
  // /c <travel-group post>: a drafted comment with web sources, and a Waydidi price post for transport questions.
  const postRoute = teamMember ? postCommandRoute(String(m.chat.id), telegramChatId(), commentChat, text) : "ignore";
  if (postRoute === "run") { await handlePostCommand(text, m.message_id, m.reply_to_message?.text ?? null, telegramChatId(), { id: String(m.from!.id) }); return; }
  if (postRoute === "redirect") { await sendCard("Facebook comment drafts now live in the Comment group. Send /c there.", undefined, m.message_id); return; }
  if (teamMember && await handleBookingAnswer(m, teamMember.display_name, refreshBookingCard)) return;
  // A reply to an assistant quote draft's "Edit price" prompt (owner only, checked inside).
  if (await handleQuotePriceReply(m)) return;
  // "ราคา" + "REF cost" lines: driver costs for many bookings at once; each then goes to the driver group.
  const bulk = teamMember ? parseBulkCost(text) : null;
  if (bulk && teamMember) { await setCostsFromMessage(bulk, teamMember.display_name, m.message_id); return; }
  // A reply to a driver's step photo asking where it was taken: the place name and a Google Maps link.
  if (teamMember && m.reply_to_message && isLocationQuestion(text) && await answerPhotoLocation(m.reply_to_message.message_id, m.message_id)) return;
  // Customer answers: replies to a Waydidi card or prompt, or the next plain message from someone
  // who tapped "Reply" in the last 10 minutes. Anything else a team member writes is answered by the assistant.
  if (!text || (text.startsWith("/") && !parseJobLookup(text) && !/^\/ask(@\w+)?(\s|$)/i.test(text))) return;
  const saved = await db().prepare("SELECT conversation_id FROM website_chat_messages WHERE client_id=? AND sender='staff' LIMIT 1").bind(telegramClientId(String(m.chat.id), m.message_id)).first<{ conversation_id: string }>();
  let conversationId = saved?.conversation_id ?? (m.reply_to_message ? await conversationForTelegramMessage(m.reply_to_message.message_id, String(m.chat.id)) : null);
  if (!conversationId && !m.reply_to_message && m.from) {
    const recent = await db().prepare("SELECT conversation_id FROM telegram_reply_prompts WHERE telegram_user_id=? AND created_at>? ORDER BY created_at DESC LIMIT 1")
      .bind(String(m.from.id), new Date(Date.now() - 10 * 60 * 1000).toISOString()).first<{ conversation_id: string }>();
    conversationId = recent?.conversation_id ?? null;
  }
  if (!conversationId) {
    // Not a reply to a customer: a team member asking the bot something.
    const query = parseJobLookup(text);
    if (!teamMember) {
      if (query) await sendCard(`Only the Waydidi Telegram team can look up jobs. Your Telegram ID is <code>${m.from?.id ?? "unknown"}</code>.`, undefined, m.message_id);
      return;
    }
    // "assignment Tayla" / "งาน Tayla" / "job FMBNUW": the exact driver job message, instantly and free.
    if (query && await answerJobLookup(query, m.message_id, { quietWhenNone: assistantConfigured() })) return;
    // Anything else (or a lookup with no match): the assistant answers from Waydidi's data, within the asker's Admin role.
    if (!assistantConfigured()) return;
    const previous = m.reply_to_message?.from?.is_bot ? m.reply_to_message.text ?? null : null;
    await answerInGroup(text.replace(/^\/ask(@\w+)?\s*/i, "") || text, m.message_id, { name: teamMember.display_name }, previous);
    return;
  }
  const admin = await approved(m.from);
  if (!admin) {
    await sendCard(`Not sent to the customer: you're not on the Waydidi Telegram team. Your Telegram ID is <code>${m.from?.id ?? "unknown"}</code>.`, undefined, m.message_id);
    return;
  }
  if (text.length > 2000) { await sendCard("Not sent: replies can be up to 2,000 characters.", undefined, m.message_id); return; }
  const result = await addStaffMessage(conversationId, text, { name: admin.display_name, staffId: admin.staff_id, telegramUserId: String(m.from!.id) }, "telegram", m.message_id, String(m.chat.id));
  if ("error" in result) await sendCard(`${esc(result.error)}`, undefined, m.message_id);
  else if (!m.reply_to_message) await db().prepare("UPDATE telegram_reply_prompts SET telegram_user_id=NULL WHERE telegram_user_id=? AND conversation_id=? AND created_at<=(SELECT created_at FROM website_chat_messages WHERE conversation_id=? AND client_id=?)").bind(String(m.from!.id), conversationId, conversationId, telegramClientId(String(m.chat.id), m.message_id)).run();
}
