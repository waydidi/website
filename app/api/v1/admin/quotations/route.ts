import { z } from "zod";
import { createQuotation, listQuotations } from "@/lib/modules/quotations";
import { apiOk, checkMutationGuards, parseCursorLimit, parseJsonBody, requireOwnerV1 } from "@/lib/modules/shared/api";

const optionSchema = z.object({
  vehicleClass: z.string().trim().min(2).max(60),
  label: z.string().trim().min(2).max(120),
  priceMinor: z.number().int().min(0).max(500_000_000),
  discountMinor: z.number().int().min(0).max(500_000_000).optional(),
  additionalChargesMinor: z.number().int().min(0).max(500_000_000).optional(),
  inclusions: z.array(z.string().max(120)).max(20).optional(),
  recommended: z.boolean().optional(),
});

const legSchema = z.object({
  legType: z.enum(["transfer", "return", "hourly", "tour_day", "multi_stop"]),
  serviceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  serviceTime: z.string().regex(/^\d{2}:\d{2}$/),
  pickupLabel: z.string().trim().min(2).max(300),
  dropoffLabel: z.string().trim().min(2).max(300),
  passengers: z.number().int().min(1).max(30).optional(),
  luggage: z.number().int().min(0).max(40).optional(),
  notes: z.string().max(400).nullable().optional(),
});

const createSchema = z.object({
  customerId: z.string().max(80).nullable().optional(),
  customerName: z.string().trim().min(1).max(120),
  customerEmail: z.string().trim().email().max(254),
  customerPhone: z.string().trim().max(40).nullable().optional(),
  agencyId: z.string().max(80).nullable().optional(),
  contractId: z.string().max(80).nullable().optional(),
  title: z.string().trim().min(2).max(180),
  expiresAt: z.string().datetime({ offset: true }),
  options: z.array(optionSchema).min(1).max(10),
  legs: z.array(legSchema).min(1).max(15),
  notes: z.string().max(1000).nullable().optional(),
  approveAndSend: z.boolean().optional(),
}).strict();

export async function GET(request: Request) {
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const { limit } = parseCursorLimit(new URL(request.url), 50, 100);
  const items = await listQuotations(limit);
  return apiOk({ items }, { request });
}

export async function POST(request: Request) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const parsed = await parseJsonBody(request, createSchema);
  if (!parsed.ok) return parsed.response;
  const created = await createQuotation({
    ...parsed.data,
    createdBy: auth.owner.id,
    ownerId: auth.owner.id,
    ipHash: auth.ipHash,
  });
  return apiOk(created, { request, status: 201 });
}
