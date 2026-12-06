import { z } from "zod";
import {
  LedgerValidationError,
  markPayoutPaid,
} from "@/lib/modules/finance/double-entry";
import {
  apiError,
  apiOk,
  checkMutationGuards,
  parseJsonBody,
  requireStaffRoleV1,
} from "@/lib/modules/shared/api";

const markPaidSchema = z
  .object({
    slipUrl: z
      .string()
      .trim()
      .max(400)
      .refine((v) => !v || /^https?:\/\//i.test(v) || v.startsWith("/"), "Invalid slip URL.")
      .nullable()
      .optional(),
    referenceId: z.string().trim().max(120).nullable().optional(),
  })
  .strict();

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;
  const auth = await requireStaffRoleV1(request, ["owner"]);
  if (!auth.ok) return auth.response;

  const { id } = await params;
  if (!id || id.length > 80) {
    return apiError("VALIDATION_ERROR", "Invalid payout id.", 400, { request });
  }

  const parsed = await parseJsonBody(request, markPaidSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const res = await markPayoutPaid({
      payoutId: id,
      slipUrl: parsed.data.slipUrl ?? null,
      referenceId: parsed.data.referenceId ?? null,
      createdBy: auth.staff.id,
      ipHash: auth.ipHash,
    });
    if (!res.ok) return apiError(res.code, res.message, res.status, { request });
    return apiOk(res, { request });
  } catch (error) {
    if (error instanceof LedgerValidationError) {
      return apiError(error.code, error.message, 400, { request });
    }
    throw error;
  }
}
