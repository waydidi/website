import { env } from "cloudflare:workers";
import { z } from "zod";
import { bindDriverLineAccount } from "@/lib/modules/dispatch/waterfall";
import {
  apiError,
  apiOk,
  checkMutationGuards,
  clientIpHash,
  parseJsonBody,
} from "@/lib/modules/shared/api";
import type { SecurityDatabase } from "@/lib/worker-db";

const bindLineSchema = z
  .object({
    idToken: z.string().trim().min(20).max(4000),
    phone: z.string().trim().min(9).max(24),
  })
  .strict();

async function allowBindAttempt(db: SecurityDatabase, ipHash: string, nowMs = Date.now()): Promise<boolean> {
  await db
    .prepare(
      "CREATE TABLE IF NOT EXISTS security_rate_windows (fingerprint TEXT NOT NULL, window INTEGER NOT NULL, attempts INTEGER NOT NULL, PRIMARY KEY(fingerprint,window))",
    )
    .run();
  const window = Math.floor(nowMs / 900_000);
  const row = await db
    .prepare(
      "INSERT INTO security_rate_windows(fingerprint,window,attempts) VALUES(?,?,1) ON CONFLICT(fingerprint,window) DO UPDATE SET attempts=attempts+1 WHERE attempts<? RETURNING attempts",
    )
    .bind(`driver_bind_line:${ipHash}`, window, 10)
    .first();
  return Boolean(row);
}

/**
 * POST /api/v1/drivers/bind-line
 * Public LIFF endpoint: verifies LINE LIFF ID token server-side and binds verified `sub`
 * to an active driver matching the normalized Thai phone number. Never accepts raw lineUserId.
 */
export async function POST(request: Request) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;

  const ipHash = await clientIpHash(request);
  const allowed = await allowBindAttempt(env.DB as unknown as SecurityDatabase, ipHash);
  if (!allowed) {
    return apiError("RATE_LIMITED", "Too many verification attempts. Please try again in 15 minutes.", 429, { request });
  }

  const parsed = await parseJsonBody(request, bindLineSchema);
  if (!parsed.ok) return parsed.response;

  const result = await bindDriverLineAccount({
    idToken: parsed.data.idToken,
    phone: parsed.data.phone,
    ipHash,
  });
  if (!result.ok) {
    return apiError(result.code, result.message, result.status, { request });
  }
  return apiOk(
    {
      bound: result.bound,
      alreadyBound: result.alreadyBound,
      driver: result.driver,
    },
    { request },
  );
}
