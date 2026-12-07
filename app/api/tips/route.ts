import { env } from "cloudflare:workers";
import { z } from "zod";
import { overRateLimit } from "@/lib/customer-auth";
import { createDriverTip } from "@/lib/modules/reviews";
import {
  apiError,
  apiOk,
  checkMutationGuards,
  clientIpHash,
  parseJsonBody,
} from "@/lib/modules/shared/api";
import { safeOrigin } from "@/lib/security";

const CreateTipSchema = z.object({
  bookingReference: z.string().trim().min(4).max(64),
  token: z.string().trim().max(128).optional(),
  accessToken: z.string().trim().max(128).optional(),
  email: z.string().trim().email().max(254).optional(),
  amountMinor: z.number().finite().optional(),
  amountThb: z.number().finite().optional(),
  currency: z.string().trim().max(10).optional(),
});

function rateLimitSalt(): string {
  const vars = env as unknown as Record<string, string | undefined>;
  return vars.RATE_LIMIT_SALT || vars.WAYDIDI_ADMIN_SESSION_SECRET || "waydidi-tips-salt";
}

export async function POST(request: Request) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;

  if (await overRateLimit(request, "driver_tips", 20, 60, rateLimitSalt())) {
    return apiError(
      "RATE_LIMITED",
      "Too many tip attempts. Please try again shortly.",
      429,
      { request },
    );
  }

  const parsed = await parseJsonBody(request, CreateTipSchema);
  if (!parsed.ok) return parsed.response;

  const { amountMinor: rawMinor, amountThb: rawThb, currency, ...auth } = parsed.data;

  // Reject ambiguous or non-integer amounts fail-closed.
  let amountMinor: number;
  if (rawMinor !== undefined) {
    if (!Number.isSafeInteger(rawMinor)) {
      return apiError("INVALID_TIP_AMOUNT", "Tip amount must be a whole integer in satang.", 400, {
        request,
      });
    }
    amountMinor = rawMinor;
  } else if (rawThb !== undefined) {
    if (!Number.isSafeInteger(rawThb)) {
      return apiError("INVALID_TIP_AMOUNT", "Tip amount must be a whole Baht amount.", 400, {
        request,
      });
    }
    amountMinor = rawThb * 100;
  } else {
    return apiError("INVALID_TIP_AMOUNT", "Choose a tip amount between ฿50 and ฿5,000.", 400, {
      request,
    });
  }

  const ipHash = await clientIpHash(request);
  const result = await createDriverTip({
    ...auth,
    amountMinor,
    currency,
    origin: safeOrigin(request),
    ipHash,
  });

  if (!result.ok) {
    return apiError(result.code, result.message, result.status, {
      request,
      details: result.details,
    });
  }

  return apiOk(
    {
      tipId: result.tipId,
      bookingReference: result.bookingReference,
      driverId: result.driverId,
      amountMinor: result.amountMinor,
      amountThb: result.amountThb,
      currency: result.currency,
      status: result.tipStatus,
      stripeSessionId: result.stripeSessionId,
      checkoutUrl: result.checkoutUrl,
    },
    { status: 201, request },
  );
}
