import { z } from "zod";
import { createLineJobOffer } from "@/lib/modules/dispatch/line-dispatch";
import { apiError, apiOk, checkMutationGuards, parseJsonBody, requireOwnerV1 } from "@/lib/modules/shared/api";

const schema = z.object({
  bookingReference: z.string().trim().min(4).max(40),
  bookingLegId: z.string().trim().min(4).max(80),
  lineGroupId: z.string().trim().min(4).max(120),
  timeoutMinutes: z.number().int().min(5).max(1440).optional(),
}).strict();

export async function POST(request: Request) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const parsed = await parseJsonBody(request, schema);
  if (!parsed.ok) return parsed.response;
  const res = await createLineJobOffer({
    ...parsed.data,
    ownerId: auth.owner.id,
    ipHash: auth.ipHash,
  });
  if (!res.ok) return apiError(res.code, res.message, res.status, { request });
  return apiOk(res, { request, status: 201 });
}
