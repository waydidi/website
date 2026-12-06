import { z } from "zod";
import { offerNextWaterfallDriver } from "@/lib/modules/dispatch/waterfall";
import {
  apiError,
  apiOk,
  checkMutationGuards,
  parseJsonBody,
  requireOwnerV1,
} from "@/lib/modules/shared/api";

const waterfallTriggerSchema = z
  .object({
    bookingReference: z.string().trim().min(3).max(64),
    payoutAmountSatang: z.number().int().min(0).max(500_000_000),
    vehicleClass: z.string().trim().min(2).max(64),
    serviceArea: z.string().trim().max(80).nullable().optional(),
  })
  .strict();

export async function POST(request: Request) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const parsed = await parseJsonBody(request, waterfallTriggerSchema);
  if (!parsed.ok) return parsed.response;

  const res = await offerNextWaterfallDriver({
    bookingReference: parsed.data.bookingReference,
    payoutAmountSatang: parsed.data.payoutAmountSatang,
    vehicleClass: parsed.data.vehicleClass,
    serviceArea: parsed.data.serviceArea ?? null,
    actorId: auth.owner.id,
    ipHash: auth.ipHash,
  });
  if (!res.ok) {
    return apiError(res.code, res.message, res.status, { request });
  }
  return apiOk(res, { request, status: 201 });
}
