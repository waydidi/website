import { z } from "zod";
import { getWaydidiAdmin } from "@/lib/admin";
import { RESUME_ALLOWED_ROLES, resumeAiSession } from "@/lib/ai/agents/customer/agent";
import {
  apiError,
  apiOk,
  checkMutationGuards,
  clientIpHash,
} from "@/lib/modules/shared/api";

const resumeBodySchema = z
  .object({
    note: z.string().trim().min(1).max(1000).optional(),
  })
  .strict();

/**
 * POST /api/v1/admin/ai/sessions/[id]/resume
 * Staff endpoint (owner, operations, support) transitioning a HUMAN_HANDOFF session
 * back to AI_ACTIVE and logging an immutable audit entry.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const admin = await getWaydidiAdmin();
  if (!admin) {
    return apiError("UNAUTHENTICATED", "Staff sign-in required.", 401, { request });
  }
  if (!RESUME_ALLOWED_ROLES.has(admin.role)) {
    return apiError("FORBIDDEN", "Your staff role is not permitted to resume AI sessions.", 403, {
      request,
    });
  }

  const guard = checkMutationGuards(request);
  if (guard) return guard;

  const { id } = await context.params;
  const sessionId = (id ?? "").trim();
  if (!sessionId || sessionId.length > 80) {
    return apiError("VALIDATION_ERROR", "Invalid session ID.", 400, { request });
  }

  const rawText = await request.text().catch(() => "");
  let note: string | undefined;
  if (rawText.trim()) {
    let rawJson: unknown;
    try {
      rawJson = JSON.parse(rawText);
    } catch {
      return apiError("VALIDATION_ERROR", "Invalid JSON body.", 400, { request });
    }
    const parsed = resumeBodySchema.safeParse(rawJson);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid request body.", 400, {
        request,
        details: {
          issues: parsed.error.issues.slice(0, 10).map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
      });
    }
    note = parsed.data.note;
  }

  const ipHash = await clientIpHash(request);
  const result = await resumeAiSession({
    sessionId,
    staffId: admin.id,
    staffRole: admin.role,
    note,
    ipHash,
  });

  if (!result.ok) {
    return apiError(result.code, result.message, result.status, { request });
  }

  return apiOk({ session: result.session }, { request });
}
