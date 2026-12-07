import { env } from "cloudflare:workers";
import { apiOk, requireOwnerV1 } from "@/lib/modules/shared/api";

/** Unified Owner Integrations Health — reports boolean configuration readiness only (zero secret values). */
export async function GET(request: Request) {
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const vars = env as unknown as Record<string, unknown>;
  const has = (key: string) => Boolean(typeof vars[key] === "string" && (vars[key] as string).trim().length > 0);
  return apiOk(
    {
      integrations: {
        stripe: { configured: has("STRIPE_SECRET_KEY") && has("STRIPE_WEBHOOK_SECRET") },
        lineCustomer: { configured: has("LINE_CHANNEL_SECRET") && has("LINE_CHANNEL_ACCESS_TOKEN") },
        lineDriverDispatch: {
          configured: (has("LINE_DRIVER_CHANNEL_SECRET") || has("LINE_CHANNEL_SECRET")) && has("LINE_CHANNEL_ACCESS_TOKEN"),
          dedicatedChannel: has("LINE_DRIVER_CHANNEL_SECRET"),
        },
        lineLiff: { configured: has("LINE_LIFF_ID") },
        googleMaps: { browserKey: has("GOOGLE_MAPS_BROWSER_KEY"), serverKey: has("GOOGLE_MAPS_SERVER_KEY") },
        emailResend: { configured: has("RESEND_API_KEY") && has("BOOKING_FROM_EMAIL") },
        whatsapp: { configured: has("WHATSAPP_TOKEN") && has("WHATSAPP_PHONE_NUMBER_ID") && has("WHATSAPP_APP_SECRET") },
        telegram: { configured: has("TELEGRAM_BOT_TOKEN") && has("TELEGRAM_WEBHOOK_SECRET") },
        objectStorageR2: { bound: Boolean(vars.BUCKET), mode: vars.BUCKET ? "r2" : "d1_fallback" },
        security: {
          piiEncryptionKey: has("PII_ENCRYPTION_KEY"),
          turnstile: has("TURNSTILE_SITE_KEY") && has("TURNSTILE_SECRET_KEY"),
          dedicatedTripPinSecret: has("WAYDIDI_TRIP_PIN_SECRET"),
          slipAutoApproveDisabled: vars.WAYDIDI_SLIP_AUTO_APPROVE !== "1",
        },
        ai: { anthropicConfigured: has("ANTHROPIC_API_KEY") },
      },
      checkedAt: new Date().toISOString(),
    },
    { request },
  );
}
