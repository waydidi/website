import { z } from "zod";
import { listOwnerSessions, revokeOwnerSessions } from "@/lib/modules/identity/owner-security";
import { apiOk, checkMutationGuards, parseJsonBody, requireOwnerV1 } from "@/lib/modules/shared/api";
import { sha256 } from "@/lib/security";
import { readCookie, STAFF_COOKIE } from "@/lib/staff-security";

export async function GET(request: Request) {
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const rawToken = readCookie(request, STAFF_COOKIE);
  const currentHash = rawToken ? await sha256(rawToken) : null;
  const sessions = await listOwnerSessions(auth.owner.id, currentHash);
  return apiOk({ sessions }, { request });
}

const revokeSchema = z.object({
  scope: z.enum(["single", "other", "all"]).default("other"),
  sessionId: z.string().regex(/^[a-f0-9]{16}$/).optional(),
});

export async function DELETE(request: Request) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const parsed = await parseJsonBody(request, revokeSchema);
  if (!parsed.ok) return parsed.response;
  const rawToken = readCookie(request, STAFF_COOKIE);
  const currentHash = rawToken ? await sha256(rawToken) : null;
  const revokedCount = await revokeOwnerSessions(auth.owner.id, {
    sessionPrefix: parsed.data.scope === "single" ? parsed.data.sessionId : undefined,
    exceptTokenHash: parsed.data.scope === "other" ? currentHash : undefined,
    ipHash: auth.ipHash,
  });
  return apiOk({ revokedCount }, { request });
}
