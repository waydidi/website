import { env } from "cloudflare:workers";
import { z } from "zod";
import { runCustomerChat } from "@/lib/ai/agents/customer/agent";
import {
  apiError,
  apiOk,
  checkMutationGuards,
  clientIpHash,
  parseJsonBody,
} from "@/lib/modules/shared/api";
import type { SecurityDatabase } from "@/lib/worker-db";

const customerChatSchema = z
  .object({
    sessionId: z.string().trim().min(4).max(80).optional(),
    channel: z.enum(["web", "whatsapp", "line"]).optional().default("web"),
    externalUserId: z.string().trim().min(1).max(120).optional(),
    message: z.string().trim().min(1).max(2000),
    locale: z.string().trim().min(2).max(16).optional(),
  })
  .strict();

async function consumeRateWindow(
  db: SecurityDatabase,
  fingerprint: string,
  limit: number,
  windowMs = 900_000,
  nowMs = Date.now(),
): Promise<boolean> {
  await db
    .prepare(
      "CREATE TABLE IF NOT EXISTS security_rate_windows (fingerprint TEXT NOT NULL, window INTEGER NOT NULL, attempts INTEGER NOT NULL, PRIMARY KEY(fingerprint,window))",
    )
    .run();
  const window = Math.floor(nowMs / windowMs);
  const row = await db
    .prepare(
      "INSERT INTO security_rate_windows(fingerprint,window,attempts) VALUES(?,?,1) ON CONFLICT(fingerprint,window) DO UPDATE SET attempts=attempts+1 WHERE attempts<? RETURNING attempts",
    )
    .bind(fingerprint, window, limit)
    .first();
  return Boolean(row);
}

/**
 * POST /api/v1/ai/customer/chat
 * Public customer AI endpoint: rate-limited per IP and per session, strict Zod validation,
 * customer-only RAG & tools, and strict silence while HUMAN_HANDOFF is active.
 */
export async function POST(request: Request) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;

  const db = env.DB as unknown as SecurityDatabase;
  const ipHash = await clientIpHash(request);

  const ipAllowed = await consumeRateWindow(db, `ai_customer_ip:${ipHash}`, 20);
  if (!ipAllowed) {
    return apiError("RATE_LIMITED", "Too many chat requests. Please wait a few minutes and try again.", 429, {
      request,
    });
  }

  const parsed = await parseJsonBody(request, customerChatSchema);
  if (!parsed.ok) return parsed.response;

  if (parsed.data.sessionId) {
    const sessionAllowed = await consumeRateWindow(db, `ai_customer_session:${parsed.data.sessionId}`, 30);
    if (!sessionAllowed) {
      return apiError("RATE_LIMITED", "Session message rate limit reached. Please wait a few minutes.", 429, {
        request,
      });
    }
  }

  const result = await runCustomerChat({
    sessionId: parsed.data.sessionId,
    channel: parsed.data.channel,
    externalUserId: parsed.data.externalUserId,
    message: parsed.data.message,
    locale: parsed.data.locale,
    ipHash,
  });

  if (!result.ok) {
    return apiError(result.code, result.message, result.status, { request });
  }

  return apiOk(
    {
      sessionId: result.sessionId,
      status: result.status,
      handoffActive: result.handoffActive,
      reply: result.reply,
      toolCalls: result.toolCalls,
      sources: result.sources,
      tokensUsed: result.tokensUsed,
    },
    { request },
  );
}
