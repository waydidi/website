import { acceptQuote, checkoutQuote, CrmError } from "@/lib/crm";
import { refFromRequest, subIdFromRequest } from "@/lib/affiliates";
import { sameOrigin, isJsonRequest } from "@/lib/security";
export async function POST(request: Request, { params }: {
    params: Promise<{
        token: string;
    }>;
}) {
    if (!sameOrigin(request) || !isJsonRequest(request))
        return Response.json({ error: 'Request blocked' }, { status: 403 });
    try {
        const { token } = await params;
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown> | null;
        if (body && body.action === "checkout") {
            if (body.paymentMethod === "cash") {
                return Response.json(
                    {
                        code: "CASH_PAYMENT_UNAVAILABLE",
                        error: "Cash payment is not available on the website. Please choose Wise, Revolut, or Thai bank transfer / PromptPay.",
                    },
                    { status: 400, headers: { 'Cache-Control': 'no-store' } },
                );
            }
            const cookieAttribution = { refSlug: refFromRequest(request), subId: subIdFromRequest(request) };
            return Response.json(await checkoutQuote(token, body, new URL(request.url).origin, cookieAttribution), { headers: { 'Cache-Control': 'no-store' } });
        }
        return Response.json(await acceptQuote(token), { headers: { 'Cache-Control': 'no-store' } });
    }
    catch (e) {
        return Response.json({ error: e instanceof CrmError ? e.message : 'Quote changed. Please refresh.' }, { status: e instanceof CrmError ? e.status : 409, headers: { 'Cache-Control': 'no-store' } });
    }
}
