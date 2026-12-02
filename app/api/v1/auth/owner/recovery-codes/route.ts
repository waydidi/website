import { env } from "cloudflare:workers";
import { z } from "zod";
import { generateOwnerRecoveryCodes } from "@/lib/modules/identity/owner-security";
import { apiError, apiOk, checkMutationGuards, parseJsonBody, requireOwnerV1 } from "@/lib/modules/shared/api";
import { acceptedTotpStep, decryptMfa, type StaffAccount } from "@/lib/staff-security";
import type { SecurityDatabase } from "@/lib/worker-db";

const schema = z.object({
  totpCode: z.string().regex(/^\d{6}$/),
}).strict();

export async function POST(request: Request) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const secret = (env as unknown as Record<string, string | undefined>).WAYDIDI_ADMIN_SESSION_SECRET ?? "";
  if (secret.length < 32) return apiError("SERVICE_UNAVAILABLE", "Owner session secret is not configured.", 503, { request });
  const parsed = await parseJsonBody(request, schema);
  if (!parsed.ok) return parsed.response;
  const account = await (env.DB as SecurityDatabase)
    .prepare("SELECT * FROM staff_accounts WHERE id = ? AND active = 1 AND role = 'owner'")
    .bind(auth.owner.id)
    .first<StaffAccount>();
  if (!account?.mfa_secret) return apiError("FORBIDDEN", "MFA enrollment required.", 403, { request });
  const step = await acceptedTotpStep(await decryptMfa(account.mfa_secret, secret), parsed.data.totpCode);
  if (step === null || step <= account.last_totp_step) {
    return apiError("INVALID_MFA", "Enter a fresh six-digit authenticator code.", 401, { request });
  }
  const claimed = await (env.DB as SecurityDatabase)
    .prepare("UPDATE staff_accounts SET last_totp_step = ? WHERE id = ? AND last_totp_step < ?")
    .bind(step, account.id, step)
    .run();
  if (!claimed.meta?.changes) return apiError("MFA_REPLAYED", "Authenticator code already used.", 409, { request });
  const recoveryCodes = await generateOwnerRecoveryCodes(account.id, auth.ipHash);
  return apiOk({ recoveryCodes, note: "Store these 10 single-use codes securely. They will not be shown again." }, { request });
}
