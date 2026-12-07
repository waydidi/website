import { env } from "cloudflare:workers";
import { getRequestExecutionContext } from "vinext/shims/request-context";
import { receiveChannelMessage } from "@/lib/channels/inbound";
import { validWhatsappSignature, whatsappConfigured } from "@/lib/channels";
import { logActivity } from "@/lib/sales-ai/activity-log";
import { recordDeliveryStatus, recordWhatsappMedia } from "@/lib/sales-ai/channel-events";
import { processWhatsAppMedia } from "@/lib/sales-ai/whatsapp-media";
import { WHATSAPP_WEBHOOK_MAX_BYTES, whatsappMediaRef } from "@/lib/sales-ai/whatsapp-rules";
import { recordCoexistenceEcho } from "@/lib/website-chat";
import { constantTimeEqual } from "@/lib/security";

// Meta WhatsApp Cloud API webhook. GET is Meta's one-time verification; POST carries messages,
// coexistence echoes, and delivery statuses. The synchronous path is strictly D1-only so Meta
// gets a fast <5s 200 OK; outbound side effects (Telegram, typing, AI schedule) run in waitUntil.
export async function GET(request: Request) {
  const url = new URL(request.url), token = (env as unknown as Record<string, string | undefined>).WHATSAPP_VERIFY_TOKEN;
  const provided = url.searchParams.get("hub.verify_token") ?? "";
  if (token && url.searchParams.get("hub.mode") === "subscribe" && constantTimeEqual(provided, token)) return new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 });
  return new Response("Forbidden", { status: 403 });
}

type Message = {
  from: string;
  id: string;
  type: string;
  text?: { body?: string };
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  location?: { latitude?: number; longitude?: number; name?: string; address?: string };
} & Record<string, unknown>;

type EchoMessage = {
  from?: string;
  to?: string;
  id?: string;
  type?: string;
  text?: { body?: string };
} & Record<string, unknown>;

type Status = { id?: string; status?: string; recipient_id?: string; errors?: { code?: number | string }[] };

type Change = {
  field?: string;
  value?: {
    metadata?: { phone_number_id?: string | number };
    contacts?: { wa_id: string; profile?: { name?: string } }[];
    messages?: Message[];
    message_echoes?: EchoMessage[];
    statuses?: Status[];
  };
};

type Payload = { object?: string; entry?: { changes?: Change[] }[] };

const MEDIA_PLACEHOLDER = (type: string) => `[${type} message. Photos, voice notes and files aren't read by Waydidi Assistant yet; please type your question.]`;

/** Reads raw text with a hard byte cap so oversized payloads are rejected with 413 before hashing. */
async function readBoundedText(request: Request, maxBytes: number): Promise<{ ok: true; text: string } | { ok: false }> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return { ok: false };
  if (!request.body) {
    const text = await request.text();
    return new TextEncoder().encode(text).byteLength > maxBytes ? { ok: false } : { ok: true, text };
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(combined) };
}

export async function POST(request: Request) {
  if (!whatsappConfigured()) return new Response("Not configured", { status: 404 });
  const bounded = await readBoundedText(request, WHATSAPP_WEBHOOK_MAX_BYTES);
  if (!bounded.ok) return new Response("Payload Too Large", { status: 413 });
  const raw = bounded.text;
  if (!(await validWhatsappSignature(raw, request.headers.get("x-hub-signature-256")))) return new Response("Bad signature", { status: 401 });
  let payload: Payload;
  try { payload = JSON.parse(raw || "{}"); } catch { return new Response("Invalid JSON", { status: 400 }); }

  if (payload.object !== "whatsapp_business_account") {
    await logActivity({
      event: "security",
      status: "skipped",
      actor: "whatsapp",
      channel: "whatsapp",
      summary: `Ignored webhook payload with unexpected object: ${String(payload.object ?? "missing").slice(0, 60)}`,
    });
    return new Response("ok", { status: 200 });
  }

  const configuredPhoneId = (env as unknown as Record<string, string | undefined>).WHATSAPP_PHONE_NUMBER_ID;
  const deferredTasks: Array<() => Promise<void>> = [];
  let failed = false;
  const fail = (what: string) => (e: unknown) => {
    failed = true;
    console.error(`whatsapp ${what} failed`, e instanceof Error ? e.message : "unknown");
  };

  for (const change of payload.entry?.flatMap((e) => e.changes ?? []) ?? []) {
    const v = change.value;
    const incomingPhoneId = v?.metadata?.phone_number_id != null ? String(v.metadata.phone_number_id) : null;
    if (configuredPhoneId && incomingPhoneId && incomingPhoneId !== configuredPhoneId) {
      await logActivity({
        event: "security",
        status: "skipped",
        actor: "whatsapp",
        channel: "whatsapp",
        summary: `Ignored webhook change for mismatched phone_number_id (${incomingPhoneId})`,
        detail: { incomingPhoneId },
      });
      continue;
    }

    if (change.field === "smb_message_echoes" || Array.isArray(v?.message_echoes)) {
      for (const echo of v?.message_echoes ?? []) {
        if (typeof echo.id !== "string" || typeof echo.to !== "string") continue;
        const echoMedia = whatsappMediaRef(echo);
        const echoText =
          echo.text?.body ??
          (echoMedia?.caption ? `${echoMedia.caption}\n[${echo.type ?? "media"} sent from WhatsApp App]` : `[${echo.type ?? "message"} sent from WhatsApp App]`);
        await recordCoexistenceEcho({ userId: echo.to, echoId: echo.id, text: echoText }).catch(fail("echo"));
      }
    }

    for (const msg of v?.messages ?? []) {
      if (typeof msg.id !== "string" || typeof msg.from !== "string") continue;
      const name = v?.contacts?.find((c) => c.wa_id === msg.from)?.profile?.name ?? null;
      const pin = msg.location?.latitude !== undefined && msg.location.longitude !== undefined
        ? `📍 My location: ${msg.location.latitude.toFixed(5)},${msg.location.longitude.toFixed(5)}${msg.location.name || msg.location.address ? ` (${[msg.location.name, msg.location.address].filter(Boolean).join(", ")})` : ""}` : null;
      const media = whatsappMediaRef(msg);
      const text = pin ?? msg.text?.body ?? msg.button?.text ?? msg.interactive?.button_reply?.title ?? msg.interactive?.list_reply?.title
        ?? (media?.caption ? `${media.caption}\n${MEDIA_PLACEHOLDER(msg.type)}` : MEDIA_PLACEHOLDER(msg.type));
      const saved = await receiveChannelMessage({
        channel: "whatsapp",
        userId: msg.from,
        messageId: msg.id,
        text,
        name,
        phone: `+${msg.from}`,
        deferSideEffects: true,
      }).catch(fail("inbound"));
      if (!saved) continue;
      await logActivity({
        event: "inbound_message",
        status: "ok",
        actor: "whatsapp",
        channel: "whatsapp",
        conversationId: saved.conversationId,
        dedupeKey: `wa-in:${msg.id}`,
        summary: `Customer message (${msg.type})`,
        detail: { type: msg.type },
      });
      if (media) await recordWhatsappMedia(media, msg.id, saved.conversationId).catch(fail("media"));
      if ((media && !saved.duplicate) || saved.runAfter) {
        deferredTasks.push(async () => {
          if (media && !saved.duplicate) {
            await processWhatsAppMedia({
              ref: media,
              channelMessageId: msg.id,
              conversationId: saved.conversationId,
            }).catch((e) => console.error("whatsapp media processing failed", e instanceof Error ? e.message : "unknown"));
          }
          if (saved.runAfter) await saved.runAfter();
        });
      }
    }

    for (const s of v?.statuses ?? []) {
      if (typeof s.id !== "string" || typeof s.status !== "string") continue;
      const code = s.errors?.[0]?.code;
      const recipientId = typeof s.recipient_id === "string" ? s.recipient_id : null;
      await recordDeliveryStatus(s.id, s.status, code == null ? null : String(code), recipientId).catch(fail("status"));
    }
  }

  if (deferredTasks.length) {
    const bg = Promise.allSettled(deferredTasks.map((fn) => fn()));
    const ctx = getRequestExecutionContext();
    if (ctx) ctx.waitUntil(bg);
    else await bg;
  }

  return new Response(failed ? "Retry later" : "ok", { status: failed ? 503 : 200 });
}
