import { env } from "cloudflare:workers";
import { z } from "zod";
import { changeOwnerPassword } from "@/lib/modules/identity/owner-security";
import { apiError, apiOk, checkMutationGuards, parseJsonBody, requireOwnerV1 } from "@/lib/modules/shared/api";
import { sha256 } from "@/lib/security";
import { readCookie, STAFF_COOKIE } from "@/lib/staff-security";

const schema = z.object({
  currentPassword: z.string().min(8).max(200),
  newPassword: z.string().min(14).max(200),
  totpCode: z.string().regex(/^\d{6}$/),
}).strict();

export async function POST(request: Request) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const secret = (env as unknown as Record<string, string | undefined>).WAYDIDI_ADMIN_SESSION_SECRET ?? "";
  if (secret.length < 32) return apiError("SERVICE_UNAVAILABLE", "Owner session secret is not configured.", 503, { request });
  const parsed = await parseJsonBody(request, schema);
  if (!parsed.ok) return parsed.response;
  const rawToken = readCookie(request, STAFF_COOKIE);
  const currentTokenHash = rawToken ? await sha256(rawToken) : null;
  const result = await changeOwnerPassword({
    ownerId: auth.owner.id,
    currentPassword: parsed.data.currentPassword,
    newPassword: parsed.data.newPassword,
    totpCode: parsed.data.totpCode,
    currentTokenHash,
    sessionSecret: secret,
    ipHash: auth.ipHash,
  });
  if (!result.ok) return apiError(result.code, result.message, result.status, { request });
  return apiOk({ revokedOtherSessions: result.revokedOtherSessions }, { request });
}
