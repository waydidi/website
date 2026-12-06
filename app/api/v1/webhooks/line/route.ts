import { env } from "cloudflare:workers";
import { handleLineDriverPostback, verifyLineDriverSignature } from "@/lib/modules/dispatch/line-dispatch";
import { handleWaterfallPostback } from "@/lib/modules/dispatch/waterfall";
import { apiError, apiOk } from "@/lib/modules/shared/api";

type LineWebhookEvent = {
  type?: string;
  webhookEventId?: string;
  replyToken?: string;
  source?: { type?: string; userId?: string; groupId?: string; roomId?: string };
  postback?: { data?: string };
};

function parseWaterfallPostbackData(raw: string): { action: "wf_accept" | "wf_decline"; offerId: string } | null {
  const params = new URLSearchParams(raw.trim());
  const action = params.get("action");
  const offerId = params.get("offerId") || params.get("offer_id") || "";
  if (!offerId || !/^[a-zA-Z0-9-]{4,80}$/.test(offerId)) return null;
  if (action === "wf_accept" || action === "accept_job") return { action: "wf_accept", offerId };
  if (action === "wf_decline" || action === "decline_job") return { action: "wf_decline", offerId };
  return null;
}

/**
 * POST /api/v1/webhooks/line
 * Verifies X-Line-Signature (HMAC-SHA256, timing-safe), deduplicates webhookEventId,
 * and handles both V2 waterfall postbacks (wf_accept / wf_decline) and Stage 3 wd_job postbacks.
 */
export async function POST(request: Request) {
  const vars = env as unknown as Record<string, string | undefined>;
  const secret = vars.LINE_CHANNEL_SECRET || vars.LINE_DRIVER_CHANNEL_SECRET || "";
  if (!secret) {
    return apiError("SERVICE_UNAVAILABLE", "LINE webhook secret is not configured.", 503, { request });
  }

  const rawBody = await request.text();
  const validSig = await verifyLineDriverSignature(rawBody, request.headers.get("x-line-signature"), secret);
  if (!validSig) {
    return apiError("UNAUTHORIZED", "Invalid LINE webhook signature.", 401, { request });
  }

  let payload: { events?: LineWebhookEvent[] };
  try {
    payload = JSON.parse(rawBody || "{}") as { events?: LineWebhookEvent[] };
  } catch {
    return apiError("VALIDATION_ERROR", "Invalid JSON payload.", 400, { request });
  }

  const outcomes: Array<Record<string, unknown>> = [];
  for (const event of payload.events ?? []) {
    if (event.type !== "postback" || !event.postback?.data || !event.source?.userId) continue;

    // 1. V2 Waterfall postbacks: action=wf_accept&offerId=... | action=wf_decline&offerId=...
    const wf = parseWaterfallPostbackData(event.postback.data);
    if (wf) {
      const result = await handleWaterfallPostback({
        action: wf.action,
        offerId: wf.offerId,
        lineUserId: event.source.userId,
        replyToken: event.replyToken ?? null,
        webhookEventId: event.webhookEventId ?? null,
      });
      outcomes.push({ kind: "waterfall", offerId: wf.offerId, action: wf.action, ...result });
      continue;
    }

    // 2. Existing Stage 3 postbacks: wd_job:(accept|reject):<offerId>
    const stage3 = /^wd_job:(accept|reject):([a-zA-Z0-9-]+)$/.exec(event.postback.data.trim());
    if (stage3) {
      const action = stage3[1] as "accept" | "reject";
      const offerId = stage3[2];
      const result = await handleLineDriverPostback({
        action,
        offerId,
        lineUserId: event.source.userId,
        lineGroupId: event.source.groupId ?? null,
        webhookEventId: event.webhookEventId ?? null,
      });
      outcomes.push({ kind: "stage3", offerId, action, ...result });
    }
  }

  return apiOk({ processed: outcomes.length, outcomes }, { request });
}
