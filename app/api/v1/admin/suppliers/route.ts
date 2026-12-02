import { z } from "zod";
import { createTransportSupplier, listTransportSuppliers } from "@/lib/modules/suppliers";
import { apiOk, checkMutationGuards, parseCursorLimit, parseJsonBody, requireOwnerV1 } from "@/lib/modules/shared/api";

const schema = z.object({
  name: z.string().trim().min(2).max(120),
  legalName: z.string().trim().max(160).nullable().optional(),
  contactName: z.string().trim().max(100).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  email: z.string().trim().email().max(254).nullable().optional(),
  lineGroupId: z.string().trim().max(120).nullable().optional(),
  lineUserId: z.string().trim().max(120).nullable().optional(),
  serviceAreas: z.array(z.string().max(80)).max(30).optional(),
}).strict();

export async function GET(request: Request) {
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const { limit } = parseCursorLimit(new URL(request.url), 100, 200);
  return apiOk({ items: await listTransportSuppliers(limit) }, { request });
}

export async function POST(request: Request) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const parsed = await parseJsonBody(request, schema);
  if (!parsed.ok) return parsed.response;
  const created = await createTransportSupplier({ ...parsed.data, ownerId: auth.owner.id, ipHash: auth.ipHash });
  return apiOk(created, { request, status: 201 });
}
