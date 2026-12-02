import { z } from "zod";
import { updateQuotation } from "@/lib/modules/quotations";
import { apiError, apiOk, checkMutationGuards, parseJsonBody, requireOwnerV1 } from "@/lib/modules/shared/api";

const updateSchema = z.object({
  title: z.string().trim().min(2).max(180).optional(),
  expiresAt: z.string().datetime({ offset: true }).optional(),
  notes: z.string().max(1000).nullable().optional(),
  approveAndSend: z.boolean().optional(),
  options: z.array(z.object({
    vehicleClass: z.string().trim().min(2).max(60),
    label: z.string().trim().min(2).max(120),
    priceMinor: z.number().int().min(0).max(500_000_000),
    discountMinor: z.number().int().min(0).max(500_000_000).optional(),
    additionalChargesMinor: z.number().int().min(0).max(500_000_000).optional(),
    inclusions: z.array(z.string().max(120)).max(20).optional(),
    recommended: z.boolean().optional(),
  })).min(1).max(10).optional(),
  legs: z.array(z.object({
    legType: z.enum(["transfer", "return", "hourly", "tour_day", "multi_stop"]),
    serviceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    serviceTime: z.string().regex(/^\d{2}:\d{2}$/),
    pickupLabel: z.string().trim().min(2).max(300),
    dropoffLabel: z.string().trim().min(2).max(300),
    passengers: z.number().int().min(1).max(30).optional(),
    luggage: z.number().int().min(0).max(40).optional(),
    notes: z.string().max(400).nullable().optional(),
  })).min(1).max(15).optional(),
}).strict();

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const parsed = await parseJsonBody(request, updateSchema);
  if (!parsed.ok) return parsed.response;
  const { id } = await context.params;
  const result = await updateQuotation(id, { ...parsed.data, ownerId: auth.owner.id, ipHash: auth.ipHash });
  if (!result.ok) return apiError(result.code, result.message, result.status, { request });
  return apiOk(result, { request });
}
