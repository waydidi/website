import { getQuotationByToken } from "@/lib/modules/quotations";
import { apiError, apiOk } from "@/lib/modules/shared/api";

export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const found = await getQuotationByToken(token);
  if (!found) return apiError("NOT_FOUND", "Quotation not found.", 404, { request });
  return apiOk(
    {
      quoteNumber: found.quote.quote_number,
      title: found.quote.title,
      currency: found.quote.currency,
      version: found.quote.version,
      status: found.expired && found.quote.status === "sent" ? "expired" : found.quote.status,
      expired: found.expired,
      expiresAt: found.quote.expires_at,
      convertedBookingReference: found.quote.converted_booking_reference,
      notes: found.quote.notes,
      options: found.options,
      legs: found.legs,
    },
    { request },
  );
}
