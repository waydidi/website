import { env } from "cloudflare:workers";
import { handleLineDriverPostback, verifyLineDriverSignature } from "@/lib/modules/dispatch/line-dispatch";
import { apiError, apiOk } from "@/lib/modules/shared/api";

type LineWebhookEvent = {
  type?: string;
  webhookEventId?: string;
  source?: { type?: string; userId?: string; groupId?: string; roomId?: string };
  postback?: { data?: string };
};

export async function POST(request: Request) {
  const vars = env as unknown as Record<string, string | undefined>;
  const secret = vars.LINE_DRIVER_CHANNEL_SECRET || vars.LINE_CHANNEL_SECRET || "";
  if (!secret) return apiError("SERVICE_UNAVAILABLE", "LINE driver dispatch is not configured.", 503, { request });

  const rawBody = await request.text();
  const validSig = await verifyLineDriverSignature(rawBody, request.headers.get("x-line-signature"), secret);
  if (!validSig) return apiError("UNAUTHORIZED", "Invalid LINE webhook signature.", 401, { request });

  let payload: { events?: LineWebhookEvent[] };
  try {
    payload = JSON.parse(rawBody || "{}") as { events?: LineWebhookEvent[] };
  } catch {
    return apiError("VALIDATION_ERROR", "Invalid JSON payload.", 400, { request });
  }

  const outcomes: Array<Record<string, unknown>> = [];
  for (const event of payload.events ?? []) {
    if (event.type !== "postback" || !event.postback?.data || !event.source?.userId) continue;
    const match = /^wd_job:(accept|reject):([a-zA-Z0-9-]+)$/.exec(event.postback.data.trim());
    if (!match) continue;
    const action = match[1] as "accept" | "reject";
    const offerId = match[2];
    const result = await handleLineDriverPostback({
      action,
      offerId,
      lineUserId: event.source.userId,
      lineGroupId: event.source.groupId ?? null,
      webhookEventId: event.webhookEventId ?? null,
    });
    outcomes.push({ offerId, action, ...result });
  }

  return apiOk({ processed: outcomes.length, outcomes }, { request });
}
