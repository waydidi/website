import { z } from "zod";
import { quoteAgencyContract } from "@/lib/modules/pricing/agency-contracts";
import { apiError, apiOk, checkMutationGuards, parseJsonBody } from "@/lib/modules/shared/api";

const schema = z.object({
  agencyId: z.string().trim().min(1).max(80),
  serviceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  routeKey: z.string().trim().min(2).max(160),
  vehicleClass: z.string().trim().min(2).max(60),
}).strict();

export async function POST(request: Request) {
  const guard = checkMutationGuards(request, { allowBearer: true });
  if (guard) return guard;
  const parsed = await parseJsonBody(request, schema);
  if (!parsed.ok) return parsed.response;
  const result = await quoteAgencyContract(parsed.data);
  if (!result.ok) return apiError(result.code, result.message, 422, { request });
  return apiOk(result, { request });
}
