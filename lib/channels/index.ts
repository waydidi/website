import { env } from "cloudflare:workers";

// WhatsApp (Meta Cloud API) and LINE (Messaging API): the same chat, Waydidi Assistant and inbox as the website;
// these are only the doors in and out. Keys live in Cloudflare secrets, never in the code.

export type Channel = "web" | "whatsapp" | "line";
const vars = () => env as unknown as Record<string, string | undefined>;
export const CHANNEL_LABEL: Record<Channel, string> = { web: "Website", whatsapp: "WhatsApp", line: "LINE" };

export const whatsappConfigured = () => Boolean(vars().WHATSAPP_TOKEN && vars().WHATSAPP_PHONE_NUMBER_ID && vars().WHATSAPP_APP_SECRET && vars().WHATSAPP_VERIFY_TOKEN);
export const lineConfigured = () => Boolean(vars().LINE_CHANNEL_ACCESS_TOKEN && vars().LINE_CHANNEL_SECRET);

export const DEFAULT_WHATSAPP_GRAPH_VERSION = "v23.0";

export class WhatsAppApiError extends Error {
  readonly code: string | null;
  readonly subcode: string | null;
  readonly httpStatus: number;
  constructor(
    message: string,
    opts: { code?: number | string | null; subcode?: number | string | null; httpStatus: number },
  ) {
    super(message);
    this.name = "WhatsAppApiError";
    this.code = opts.code != null ? String(opts.code) : null;
    this.subcode = opts.subcode != null ? String(opts.subcode) : null;
    this.httpStatus = opts.httpStatus;
  }
}

// Graph API version: WHATSAPP_GRAPH_VERSION (e.g. "v23.0") pins a newer supported version without a code change.
const graph = () => `https://graph.facebook.com/${/^v\d{1,3}\.\d{1,2}$/.test(vars().WHATSAPP_GRAPH_VERSION ?? "") ? vars().WHATSAPP_GRAPH_VERSION : DEFAULT_WHATSAPP_GRAPH_VERSION}`;
async function whatsapp(body: Record<string, unknown>, timeoutMs = 10000) {
  const res = await fetch(`${graph()}/${vars().WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST", signal: AbortSignal.timeout(timeoutMs),
    headers: { Authorization: `Bearer ${vars().WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", ...body }),
  });
  const out = await res.json().catch(() => ({})) as {
    messages?: { id: string }[];
    error?: { message?: string; code?: number | string; error_subcode?: number | string };
  };
  if (!res.ok) {
    throw new WhatsAppApiError(`WhatsApp: ${out.error?.message ?? res.status}`, {
      code: out.error?.code ?? null,
      subcode: out.error?.error_subcode ?? null,
      httpStatus: res.status,
    });
  }
  return out.messages?.[0]?.id ?? null;
}
async function line(path: string, body: Record<string, unknown>) {
  const res = await fetch(`https://api.line.me/v2/bot/${path}`, {
    method: "POST", signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${vars().LINE_CHANNEL_ACCESS_TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`LINE: ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`);
}

/** Sends a staff or Waydidi Assistant message to the customer's WhatsApp/LINE. Website chats need nothing. */
export async function deliverToChannel(channel: string | null | undefined, userId: string | null | undefined, text: string, lineReplyToken?: string | null) {
  if (!userId) return null;
  if (channel === "whatsapp" && whatsappConfigured())
    // WhatsApp allows free-form replies within 24 hours of the customer's last message.
    return whatsapp({ to: userId, type: "text", text: { body: text.slice(0, 4096), preview_url: true } });
  if (channel === "line" && lineConfigured()) {
    // A reply token (free, single use, about a minute old at most) is tried first; push counts against the plan's quota.
    if (lineReplyToken) { try { await line("message/reply", { replyToken: lineReplyToken, messages: [{ type: "text", text: text.slice(0, 5000) }] }); return "line-reply"; } catch { /* expired: push instead */ } }
    await line("message/push", { to: userId, messages: [{ type: "text", text: text.slice(0, 5000) }] }); return "line-push";
  }
  return null;
}

/** "Typing…" on the customer's phone while Waydidi Assistant works (and marks their message read on WhatsApp). */
export async function showTyping(channel: string, userId: string, messageId: string | null) {
  if (channel === "whatsapp" && whatsappConfigured() && messageId) await whatsapp({ status: "read", message_id: messageId, typing_indicator: { type: "text" } }, 3000);
  if (channel === "line" && lineConfigured()) await line("chat/loading/start", { chatId: userId, loadingSeconds: 20 });
}

/** Sends a pre-approved Meta WhatsApp template message (Utility or Marketing). */
export async function sendWhatsappTemplate(input: {
  to: string;
  templateName: string;
  language: string;
  bodyParams: string[];
}) {
  if (!whatsappConfigured()) throw new WhatsAppApiError("WhatsApp is not configured.", { httpStatus: 503 });
  const components = input.bodyParams.length
    ? [{ type: "body", parameters: input.bodyParams.map((text) => ({ type: "text", text })) }]
    : [];
  return whatsapp({
    to: input.to,
    type: "template",
    template: {
      name: input.templateName,
      language: { code: input.language },
      ...(components.length ? { components } : {}),
    },
  });
}

export type WhatsAppMediaMeta = {
  url: string;
  mime_type?: string;
  sha256?: string;
  file_size?: number;
};

/** Looks up Meta's temporary authenticated download URL and metadata for an inbound WhatsApp media id. */
export async function fetchWhatsappMediaMeta(mediaId: string): Promise<WhatsAppMediaMeta> {
  if (!whatsappConfigured()) throw new WhatsAppApiError("WhatsApp is not configured.", { httpStatus: 503 });
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(mediaId)) throw new WhatsAppApiError("Invalid WhatsApp media id.", { httpStatus: 400 });
  const res = await fetch(`${graph()}/${encodeURIComponent(mediaId)}`, {
    method: "GET",
    signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${vars().WHATSAPP_TOKEN}` },
  });
  const out = (await res.json().catch(() => ({}))) as WhatsAppMediaMeta & {
    error?: { message?: string; code?: number | string; error_subcode?: number | string };
  };
  if (!res.ok || typeof out.url !== "string" || !out.url) {
    throw new WhatsAppApiError(`WhatsApp media lookup: ${out.error?.message ?? res.status}`, {
      code: out.error?.code ?? null,
      subcode: out.error?.error_subcode ?? null,
      httpStatus: res.status,
    });
  }
  return out;
}

export async function lineDisplayName(userId: string) {
  if (!lineConfigured()) return null;
  const res = await fetch(`https://api.line.me/v2/bot/profile/${encodeURIComponent(userId)}`, { headers: { Authorization: `Bearer ${vars().LINE_CHANNEL_ACCESS_TOKEN}` }, signal: AbortSignal.timeout(5000) }).catch(() => null);
  return res?.ok ? ((await res.json()) as { displayName?: string }).displayName ?? null : null;
}

const enc = new TextEncoder();
async function hmac(secret: string, body: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(body)));
}
const same = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
/** Meta signs webhooks with X-Hub-Signature-256: "sha256=<hex>". */
export async function validWhatsappSignature(body: string, header: string | null) {
  const secret = vars().WHATSAPP_APP_SECRET;
  if (!secret || !header) return false;
  const hex = [...await hmac(secret, body)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return same(header, `sha256=${hex}`);
}
/** LINE signs webhooks with x-line-signature: base64 HMAC-SHA256. */
export async function validLineSignature(body: string, header: string | null) {
  const secret = vars().LINE_CHANNEL_SECRET;
  if (!secret || !header) return false;
  return same(header, btoa(String.fromCharCode(...await hmac(secret, body))));
}
