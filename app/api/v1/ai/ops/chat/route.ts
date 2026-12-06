import { z } from "zod";
import { getWaydidiAdmin } from "@/lib/admin";
import { OPS_AI_ALLOWED_ROLES, runOpsChat } from "@/lib/ai/agents/ops/agent";
import {
  apiError,
  apiOk,
  checkMutationGuards,
  clientIpHash,
  parseJsonBody,
} from "@/lib/modules/shared/api";

const opsChatSchema = z
  .object({
    sessionId: z.string().trim().min(4).max(80).optional(),
    message: z.string().trim().min(1).max(4000),
  })
  .strict();

/**
 * POST /api/v1/ai/ops/chat
 * Staff-only Ops & Finance AI endpoint (owner, operations, finance).
 * Strictly read-only/advisory tools, OPS+BOTH RAG, and audit logged.
 */
export async function POST(request: Request) {
  const admin = await getWaydidiAdmin();
  if (!admin) {
    return apiError("UNAUTHENTICATED", "Staff sign-in required.", 401, { request });
  }
  if (!OPS_AI_ALLOWED_ROLES.has(admin.role)) {
    return apiError("FORBIDDEN", "Ops AI access is restricted to owner, operations, and finance staff.", 403, {
      request,
    });
  }

  const guard = checkMutationGuards(request);
  if (guard) return guard;

  const parsed = await parseJsonBody(request, opsChatSchema);
  if (!parsed.ok) return parsed.response;

  const ipHash = await clientIpHash(request);
  const result = await runOpsChat({
    sessionId: parsed.data.sessionId,
    staffId: admin.id,
    staffRole: admin.role,
    message: parsed.data.message,
    ipHash,
  });

  if (!result.ok) {
    return apiError(result.code, result.message, result.status, { request });
  }

  return apiOk(
    {
      sessionId: result.sessionId,
      status: result.status,
      reply: result.reply,
      toolCalls: result.toolCalls,
      sources: result.sources,
      ragMode: result.ragMode,
      tokensUsed: result.tokensUsed,
    },
    { request },
  );
}
