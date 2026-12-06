import { z } from "zod";
import {
  LedgerValidationError,
  createDriverPayoutBatch,
} from "@/lib/modules/finance/double-entry";
import {
  apiError,
  apiOk,
  checkMutationGuards,
  parseJsonBody,
  requireStaffRoleV1,
} from "@/lib/modules/shared/api";

const createBatchSchema = z
  .object({
    batchId: z.string().trim().min(3).max(80).regex(/^[A-Za-z0-9_-]+$/).optional(),
    driverId: z.string().trim().min(1).max(80),
    whtBps: z.number().int().min(0).max(1500).optional(),
    bankCode: z.string().trim().min(2).max(12).optional(),
    bankAccountNo: z.string().trim().min(4).max(40).optional(),
    bankAccountName: z.string().trim().min(1).max(120).optional(),
    items: z
      .array(
        z
          .object({
            bookingId: z.string().trim().min(1).max(64),
            amountSatang: z.number().int().min(1).max(500_000_000),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict();

export async function POST(request: Request) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;
  const auth = await requireStaffRoleV1(request, ["owner"]);
  if (!auth.ok) return auth.response;
  const parsed = await parseJsonBody(request, createBatchSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const res = await createDriverPayoutBatch({
      ...parsed.data,
      createdBy: auth.staff.id,
      ipHash: auth.ipHash,
    });
    if (!res.ok) return apiError(res.code, res.message, res.status, { request });
    return apiOk(res, { request, status: 201 });
  } catch (error) {
    if (error instanceof LedgerValidationError) {
      return apiError(error.code, error.message, 400, { request });
    }
    throw error;
  }
}
