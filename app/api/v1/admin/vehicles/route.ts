import { z } from "zod";
import { createVehicle, listVehicles } from "@/lib/modules/suppliers";
import { apiOk, checkMutationGuards, parseCursorLimit, parseJsonBody, requireOwnerV1 } from "@/lib/modules/shared/api";

const schema = z.object({
  supplierId: z.string().max(80).nullable().optional(),
  driverId: z.string().max(80).nullable().optional(),
  vehicleClass: z.string().trim().min(2).max(60),
  plateNumber: z.string().trim().min(2).max(30),
  plateProvince: z.string().trim().max(60).nullable().optional(),
  make: z.string().trim().max(60).nullable().optional(),
  model: z.string().trim().max(60).nullable().optional(),
  year: z.number().int().min(1990).max(2040).nullable().optional(),
  seatCapacity: z.number().int().min(1).max(50).optional(),
  luggageCapacity: z.number().int().min(0).max(50).optional(),
  insuranceExpiresAt: z.string().max(32).nullable().optional(),
  registrationExpiresAt: z.string().max(32).nullable().optional(),
}).strict();

export async function GET(request: Request) {
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const { limit } = parseCursorLimit(new URL(request.url), 100, 200);
  return apiOk({ items: await listVehicles(limit) }, { request });
}

export async function POST(request: Request) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const parsed = await parseJsonBody(request, schema);
  if (!parsed.ok) return parsed.response;
  const created = await createVehicle({ ...parsed.data, ownerId: auth.owner.id, ipHash: auth.ipHash });
  return apiOk(created, { request, status: 201 });
}
