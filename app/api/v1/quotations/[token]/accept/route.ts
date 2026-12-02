import { z } from "zod";
import { acceptQuotationToBooking } from "@/lib/modules/quotations";
import { apiError, apiOk, checkMutationGuards, parseJsonBody, resolveCustomerV1 } from "@/lib/modules/shared/api";

const schema = z.object({
  optionId: z.string().min(1).max(80),
  paymentMethod: z.enum(["stripe", "cash", "transfer"]).default("stripe"),
  customerPhone: z.string().trim().min(5).max(40).optional(),
  passengers: z.array(z.object({
    fullName: z.string().trim().min(1).max(120),
    phone: z.string().trim().max(40).nullable().optional(),
    nationality: z.string().trim().max(60).nullable().optional(),
    isLead: z.boolean().optional(),
  })).max(30).optional(),
}).strict();

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  const guard = checkMutationGuards(request, { allowBearer: true });
  if (guard) return guard;
  const parsed = await parseJsonBody(request, schema);
  if (!parsed.ok) return parsed.response;
  const customer = await resolveCustomerV1(request);
  const { token } = await context.params;
  const result = await acceptQuotationToBooking({
    token,
    optionId: parsed.data.optionId,
    paymentMethod: parsed.data.paymentMethod,
    customerId: customer?.id ?? null,
    customerPhone: parsed.data.customerPhone ?? customer?.phone ?? null,
    passengers: parsed.data.passengers,
  });
  if (!result.ok) return apiError(result.code, result.message, result.status, { request });
  return apiOk(result, { request, status: result.alreadyConverted ? 200 : 201 });
}
