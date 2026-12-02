import { z } from "zod";
import { executeOwnerPayoutBatch } from "@/lib/modules/finance/ledger";
import { apiError, apiOk, checkMutationGuards, parseJsonBody, requireOwnerV1 } from "@/lib/modules/shared/api";

const schema = z.object({
  idempotencyKey: z.string().trim().min(8).max(120),
  payeeType: z.enum(["driver", "supplier", "agency", "affiliate", "storefront"]),
  payeeId: z.string().trim().min(1).max(80),
  whtBps: z.number().int().min(0).max(1500).optional(),
  transferReference: z.string().trim().max(120).nullable().optional(),
  items: z.array(z.object({
    sourceType: z.enum(["cost_approval", "expense", "commission"]),
    sourceId: z.string().trim().min(1).max(80),
    bookingReference: z.string().max(40).nullable().optional(),
    bookingLegId: z.string().max(80).nullable().optional(),
    amountMinor: z.number().int().min(1).max(500_000_000),
  })).min(1).max(100),
}).strict();

export async function POST(request: Request) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const parsed = await parseJsonBody(request, schema);
  if (!parsed.ok) return parsed.response;
  const res = await executeOwnerPayoutBatch({
    ...parsed.data,
    actorType: "owner",
    ownerId: auth.owner.id,
    ipHash: auth.ipHash,
  });
  if (!res.ok) return apiError(res.code, res.message, res.status, { request });
  return apiOk(res, { request, status: res.duplicate ? 200 : 201 });
}
