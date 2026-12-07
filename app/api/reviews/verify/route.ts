import { env } from "cloudflare:workers";
import { z } from "zod";
import { overRateLimit } from "@/lib/customer-auth";
import { getVerifiedBookingPreview } from "@/lib/modules/reviews";
import {
  apiError,
  apiOk,
  checkMutationGuards,
  parseJsonBody,
} from "@/lib/modules/shared/api";

const VerifyBookingSchema = z.object({
  bookingReference: z.string().trim().min(4).max(64),
  token: z.string().trim().max(128).optional(),
  accessToken: z.string().trim().max(128).optional(),
  email: z.string().trim().email().max(254).optional(),
});

function rateLimitSalt(): string {
  const vars = env as unknown as Record<string, string | undefined>;
  return vars.RATE_LIMIT_SALT || vars.WAYDIDI_ADMIN_SESSION_SECRET || "waydidi-reviews-verify-salt";
}

export async function POST(request: Request) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;

  if (await overRateLimit(request, "reviews_verify", 25, 60, rateLimitSalt())) {
    return apiError(
      "RATE_LIMITED",
      "Too many verification attempts. Please try again later.",
      429,
      { request },
    );
  }

  const parsed = await parseJsonBody(request, VerifyBookingSchema);
  if (!parsed.ok) return parsed.response;

  const result = await getVerifiedBookingPreview(parsed.data);
  if (!result.ok) {
    return apiError(result.code, result.message, result.status, { request });
  }

  return apiOk({ booking: result.preview }, { request });
}
