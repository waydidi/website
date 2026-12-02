import { z } from "zod";
import { approveSupplierCost, listSupplierCostApprovals, proposeSupplierCost, rejectSupplierCost } from "@/lib/modules/suppliers";
import { apiError, apiOk, checkMutationGuards, parseCursorLimit, parseJsonBody, requireOwnerV1 } from "@/lib/modules/shared/api";

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("propose"),
    bookingReference: z.string().trim().min(4).max(40),
    bookingLegId: z.string().trim().min(4).max(80),
    supplierId: z.string().max(80).nullable().optional(),
    driverId: z.string().max(80).nullable().optional(),
    costMinor: z.number().int().min(0).max(500_000_000),
    notes: z.string().max(400).nullable().optional(),
  }).strict(),
  z.object({
    action: z.literal("approve"),
    approvalId: z.string().trim().min(4).max(80),
  }).strict(),
  z.object({
    action: z.literal("reject"),
    approvalId: z.string().trim().min(4).max(80),
    reason: z.string().trim().min(2).max(300),
  }).strict(),
]);

export async function GET(request: Request) {
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const { limit } = parseCursorLimit(new URL(request.url), 50, 100);
  return apiOk({ items: await listSupplierCostApprovals(limit) }, { request });
}

export async function POST(request: Request) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const parsed = await parseJsonBody(request, postSchema);
  if (!parsed.ok) return parsed.response;

  if (parsed.data.action === "propose") {
    const res = await proposeSupplierCost({
      ...parsed.data,
      proposedByActorType: "owner",
      proposedByActorId: auth.owner.id,
      ipHash: auth.ipHash,
    });
    if (!res.ok) return apiError(res.code, res.message, res.status, { request });
    return apiOk(res, { request, status: 201 });
  }
  if (parsed.data.action === "approve") {
    const res = await approveSupplierCost({
      approvalId: parsed.data.approvalId,
      actorType: "owner",
      ownerId: auth.owner.id,
      ipHash: auth.ipHash,
    });
    if (!res.ok) return apiError(res.code, res.message, res.status, { request });
    return apiOk(res, { request });
  }
  const res = await rejectSupplierCost({
    approvalId: parsed.data.approvalId,
    ownerId: auth.owner.id,
    reason: parsed.data.reason,
    ipHash: auth.ipHash,
  });
  if (!res.ok) return apiError(res.code, res.message, res.status, { request });
  return apiOk(res, { request });
}
