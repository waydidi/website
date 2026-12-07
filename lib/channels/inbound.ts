import { scheduleNon } from "@/lib/cee/schedule";
import { sha256 } from "@/lib/security";
import {
  addBotMessage,
  addVisitorMessage,
  conversationForChannelUser,
  createConversation,
  deliverVisitorMessage,
  saveLineReplyToken,
} from "@/lib/website-chat";
import { consentConfirmationText, detectWhatsAppConsentCommand } from "@/lib/sales-ai/whatsapp-rules";
import { clearRecipientUndeliverable, setWhatsAppOptOut } from "@/lib/sales-ai/whatsapp-health";
import { CHANNEL_LABEL, showTyping, type Channel } from ".";

/** A customer message from WhatsApp or LINE: same conversation store, inbox, Telegram card and Waydidi Assistant. */
export async function receiveChannelMessage(m: {
  channel: Exclude<Channel, "web">;
  userId: string;
  messageId: string;
  text: string;
  name?: string | null;
  phone?: string | null;
  lineReplyToken?: string | null;
  deferSideEffects?: boolean;
}) {
  const text = m.text.trim().slice(0, 2000);
  if (!text) return null;
  let c = await conversationForChannelUser(m.channel, m.userId);
  // Channel chats have no browser cookie; the token hash is random and never handed out.
  c ??= await createConversation(await sha256(crypto.randomUUID()), {
    channel: m.channel,
    channelUserId: m.userId,
    name: m.name ?? null,
    phone: m.phone ?? null,
    sourceTitle: CHANNEL_LABEL[m.channel],
    topic: CHANNEL_LABEL[m.channel],
  });
  const saved = await addVisitorMessage(c, text, `${m.channel}:${m.messageId}`.slice(0, 120), {
    deferTelegram: m.deferSideEffects,
  });
  if (m.lineReplyToken) await saveLineReplyToken(c.id, m.lineReplyToken);

  if (m.channel === "whatsapp") {
    await clearRecipientUndeliverable(m.userId).catch(() => undefined);
    const consent = detectWhatsAppConsentCommand(text);
    if (consent) {
      if (!saved.duplicate) {
        await setWhatsAppOptOut(c.id, m.userId, consent === "stop", m.phone ?? c.customer_phone);
      }
      const sendConfirmation = async () => {
        if (saved.pendingDeliveryMessageId) {
          await deliverVisitorMessage(c.id, saved.pendingDeliveryMessageId).catch(() => undefined);
        }
        if (!saved.duplicate) {
          await addBotMessage(c.id, consentConfirmationText(consent, text), null, {
            bypassOptOut: consent === "stop",
          }).catch(() => undefined);
        }
      };
      if (m.deferSideEffects) {
        return { conversationId: c.id, duplicate: saved.duplicate, consent, runAfter: sendConfirmation };
      }
      await sendConfirmation();
      return { conversationId: c.id, duplicate: saved.duplicate, consent };
    }
  }

  const runAfter = async () => {
    if (m.deferSideEffects && saved.pendingDeliveryMessageId) {
      await deliverVisitorMessage(c.id, saved.pendingDeliveryMessageId).catch(() => undefined);
    }
    if (!saved.duplicate) await showTyping(m.channel, m.userId, m.messageId).catch(() => undefined);
    await scheduleNon(c.id, { backgroundOnly: Boolean(m.deferSideEffects) }).catch(() => undefined);
  };

  if (m.deferSideEffects) {
    return { conversationId: c.id, duplicate: saved.duplicate, runAfter };
  }
  await runAfter();
  return { conversationId: c.id, duplicate: saved.duplicate };
}
