import { env } from "cloudflare:workers";
import { eq, lt } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "@/db";
import { partnerProfiles, partnerSessions } from "@/db/schema";
import { sendPartnerPasswordResetEmail } from "@/lib/affiliate-emails";
import { cookieValue } from "@/lib/booking-management";
import {
  DUMMY_PARTNER_PASSWORD_HASH,
  PARTNER_PASSWORD_RESET_INVALID_ERROR,
  PARTNER_PASSWORD_RESET_TOKEN_REGEX,
  PARTNER_PASSWORD_RESET_TTL_MINUTES,
  PARTNER_REMEMBER_SECONDS,
  PARTNER_SESSION_COOKIE,
  PARTNER_SESSION_SECONDS,
  generatePasswordResetToken,
  hashPartnerPassword,
  normalizePartnerAccount,
  partnerPasswordSchema,
  verifyPartnerPassword,
  type AdminSetPartnerCredentialsInput,
} from "@/lib/partner-hub-auth-rules";
import { ensurePartnerHubTables } from "@/lib/partner-hub-db";
import type { PartnerStatus } from "@/lib/partner-hub-rules";
import { secureToken, sha256 } from "@/lib/security";
import { SITE_URL } from "@/lib/site";

export type PartnerProfileRow = typeof partnerProfiles.$inferSelect;

export type PartnerSessionContext = {
  sessionId: string;
  partner: PartnerProfileRow;
  username: string | null;
};

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

type JoinedPartnerSessionRow = {
  session_id: string;
  expires_at: string;
  created_at: string;
  last_used_at: string;
  username: string | null;
  id: string;
  customer_id: string | null;
  email: string;
  business_name: string;
  contact_name: string;
  category: string;
  address: string;
  phone: string;
  status: string;
  commission_percent: number;
  discount_percent: number;
  auto_apply_discount?: number | null;
  referral_code: string;
  storefront_id: string | null;
  decided_at: string | null;
  decided_by: string | null;
  profile_created_at: string;
  profile_updated_at: string;
};

function mapJoinedPartnerRow(row: JoinedPartnerSessionRow): PartnerProfileRow {
  return {
    id: row.id,
    customerId: row.customer_id,
    email: row.email,
    businessName: row.business_name,
    contactName: row.contact_name,
    category: row.category,
    address: row.address,
    phone: row.phone,
    status: row.status,
    commissionPercent: row.commission_percent,
    discountPercent: row.discount_percent,
    autoApplyDiscount: Number(row.auto_apply_discount ?? 0),
    referralCode: row.referral_code,
    storefrontId: row.storefront_id,
    decidedAt: row.decided_at,
    decidedBy: row.decided_by,
    createdAt: row.profile_created_at,
    updatedAt: row.profile_updated_at,
  };
}

export async function partnerForSessionToken(token: string): Promise<PartnerSessionContext | null> {
  if (!/^[a-f0-9]{48,128}$/.test(token)) return null;
  await ensurePartnerHubTables();
  const tokenHash = await sha256(token);
  const now = new Date();
  const nowIso = now.toISOString();

  const row = (await env.DB
    .prepare(
      `SELECT
         s.id AS session_id,
         s.expires_at,
         s.created_at,
         s.last_used_at,
         c.username,
         p.id,
         p.customer_id,
         p.email,
         p.business_name,
         p.contact_name,
         p.category,
         p.address,
         p.phone,
         p.status,
         p.commission_percent,
         p.discount_percent,
         p.auto_apply_discount,
         p.referral_code,
         p.storefront_id,
         p.decided_at,
         p.decided_by,
         p.created_at AS profile_created_at,
         p.updated_at AS profile_updated_at
       FROM partner_sessions s
       JOIN partner_profiles p ON p.id = s.partner_id
       LEFT JOIN partner_credentials c ON c.partner_id = p.id
       WHERE s.token_hash = ?
         AND s.revoked_at IS NULL
         AND s.expires_at > ?
       LIMIT 1`,
    )
    .bind(tokenHash, nowIso)
    .first()) as JoinedPartnerSessionRow | null;

  if (!row) return null;

  const lastUsedMs = Date.parse(row.last_used_at);
  if (!Number.isFinite(lastUsedMs) || now.getTime() - lastUsedMs > HOUR_MS) {
    const lifetimeMs = Date.parse(row.expires_at) - Date.parse(row.created_at);
    const isRememberSession = Number.isFinite(lifetimeMs) && lifetimeMs > DAY_MS;
    if (isRememberSession && now.getTime() - lastUsedMs > DAY_MS) {
      const nextExpiry = new Date(now.getTime() + PARTNER_REMEMBER_SECONDS * 1000).toISOString();
      await env.DB
        .prepare("UPDATE partner_sessions SET last_used_at = ?, expires_at = ? WHERE id = ? AND revoked_at IS NULL")
        .bind(nowIso, nextExpiry, row.session_id)
        .run()
        .catch(() => undefined);
    } else {
      await env.DB
        .prepare("UPDATE partner_sessions SET last_used_at = ? WHERE id = ? AND revoked_at IS NULL")
        .bind(nowIso, row.session_id)
        .run()
        .catch(() => undefined);
    }
  }

  return {
    sessionId: row.session_id,
    partner: mapJoinedPartnerRow(row),
    username: row.username ?? null,
  };
}

/** Signed-in Business Partner for Server Components and pages. */
export async function currentPartnerSession(): Promise<PartnerSessionContext | null> {
  const token = (await cookies()).get(PARTNER_SESSION_COOKIE)?.value ?? "";
  return partnerForSessionToken(token);
}

/** Signed-in Business Partner for Route Handlers. */
export async function partnerSessionFromRequest(request: Request): Promise<PartnerSessionContext | null> {
  return partnerForSessionToken(cookieValue(request, PARTNER_SESSION_COOKIE));
}

type CredentialLookupRow = {
  password_hash: string | null;
  username: string | null;
  id: string;
  customer_id: string | null;
  email: string;
  business_name: string;
  contact_name: string;
  category: string;
  address: string;
  phone: string;
  status: string;
  commission_percent: number;
  discount_percent: number;
  auto_apply_discount?: number | null;
  referral_code: string;
  storefront_id: string | null;
  decided_at: string | null;
  decided_by: string | null;
  created_at: string;
  updated_at: string;
};

export type PartnerAuthResult =
  | { ok: true; partner: PartnerProfileRow; username: string | null }
  | { ok: false; reason: "invalid_credentials" }
  | { ok: false; reason: "not_approved"; status: PartnerStatus };

export async function authenticatePartnerCredentials(
  account: string,
  password: string,
): Promise<PartnerAuthResult> {
  await ensurePartnerHubTables();
  const normalized = normalizePartnerAccount(account);

  const row = (await env.DB
    .prepare(
      `SELECT
         c.password_hash,
         c.username,
         p.id,
         p.customer_id,
         p.email,
         p.business_name,
         p.contact_name,
         p.category,
         p.address,
         p.phone,
         p.status,
         p.commission_percent,
         p.discount_percent,
         p.auto_apply_discount,
         p.referral_code,
         p.storefront_id,
         p.decided_at,
         p.decided_by,
         p.created_at,
         p.updated_at
       FROM partner_profiles p
       LEFT JOIN partner_credentials c ON c.partner_id = p.id
       WHERE lower(p.email) = ? OR lower(c.username) = ?
       ORDER BY
         CASE p.status WHEN 'approved' THEN 0 WHEN 'pending' THEN 1 WHEN 'paused' THEN 2 ELSE 3 END,
         p.created_at DESC
       LIMIT 1`,
    )
    .bind(normalized, normalized)
    .first()) as CredentialLookupRow | null;

  // Always run PBKDF2 verification so timing does not leak account existence.
  const passwordValid = await verifyPartnerPassword(password, row?.password_hash ?? DUMMY_PARTNER_PASSWORD_HASH);
  if (!row || !row.password_hash || !passwordValid) {
    return { ok: false, reason: "invalid_credentials" };
  }

  if (row.status !== "approved") {
    return { ok: false, reason: "not_approved", status: row.status as PartnerStatus };
  }

  return {
    ok: true,
    username: row.username ?? null,
    partner: {
      id: row.id,
      customerId: row.customer_id,
      email: row.email,
      businessName: row.business_name,
      contactName: row.contact_name,
      category: row.category,
      address: row.address,
      phone: row.phone,
      status: row.status,
      commissionPercent: row.commission_percent,
      discountPercent: row.discount_percent,
      autoApplyDiscount: Number(row.auto_apply_discount ?? 0),
      referralCode: row.referral_code,
      storefrontId: row.storefront_id,
      decidedAt: row.decided_at,
      decidedBy: row.decided_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
  };
}

export async function createPartnerSession(
  partnerId: string,
  userAgent: string | null,
  remember = false,
): Promise<{ token: string; sessionId: string; maxAgeSeconds: number }> {
  await ensurePartnerHubTables();
  const token = secureToken();
  const sessionId = crypto.randomUUID();
  const now = new Date();
  const nowIso = now.toISOString();
  const maxAgeSeconds = remember ? PARTNER_REMEMBER_SECONDS : PARTNER_SESSION_SECONDS;
  const expiresAt = new Date(now.getTime() + maxAgeSeconds * 1000).toISOString();

  await getDb().delete(partnerSessions).where(lt(partnerSessions.expiresAt, nowIso));
  await getDb().insert(partnerSessions).values({
    id: sessionId,
    partnerId,
    tokenHash: await sha256(token),
    userAgent: userAgent?.slice(0, 200) ?? null,
    expiresAt,
    createdAt: nowIso,
    lastUsedAt: nowIso,
    revokedAt: null,
  });

  return { token, sessionId, maxAgeSeconds };
}

export async function revokePartnerSessionByToken(token: string): Promise<void> {
  if (!/^[a-f0-9]{48,128}$/.test(token)) return;
  await ensurePartnerHubTables();
  const now = new Date().toISOString();
  const tokenHash = await sha256(token);
  await env.DB
    .prepare("UPDATE partner_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL")
    .bind(now, tokenHash)
    .run();
}

export async function changePartnerPassword(
  partnerId: string,
  currentSessionId: string,
  currentPassword: string,
  newPassword: string,
): Promise<{ ok: true } | { ok: false; error: string; status: 400 | 401 }> {
  await ensurePartnerHubTables();
  const cred = (await env.DB
    .prepare("SELECT password_hash FROM partner_credentials WHERE partner_id = ? LIMIT 1")
    .bind(partnerId)
    .first()) as { password_hash: string } | null;

  const valid = await verifyPartnerPassword(currentPassword, cred?.password_hash ?? DUMMY_PARTNER_PASSWORD_HASH);
  if (!cred || !valid) {
    return { ok: false, status: 401, error: "Current password is incorrect." };
  }

  const nextHash = await hashPartnerPassword(newPassword);
  const now = new Date().toISOString();

  await env.DB.batch([
    env.DB
      .prepare(
        "UPDATE partner_credentials SET password_hash = ?, password_updated_at = ?, updated_at = ? WHERE partner_id = ?",
      )
      .bind(nextHash, now, now, partnerId),
    env.DB
      .prepare(
        "UPDATE partner_sessions SET revoked_at = ? WHERE partner_id = ? AND id != ? AND revoked_at IS NULL",
      )
      .bind(now, partnerId, currentSessionId),
    env.DB
      .prepare(
        "INSERT INTO partner_profile_audit (id, partner_id, actor_type, actor_id, changes_json, created_at) VALUES (?, ?, 'partner', ?, ?, ?)",
      )
      .bind(crypto.randomUUID(), partnerId, partnerId, JSON.stringify({ passwordChanged: true }), now),
  ]);

  return { ok: true };
}

/**
 * Self-service password reset request (anti-enumeration).
 * Only sends an email when an approved Partner Hub account matches by email or username.
 * Stores ONLY SHA-256(token) with a 30-minute TTL and invalidates prior unused tokens.
 */
export async function requestPartnerPasswordReset(
  account: string,
  ipHash: string | null = null,
): Promise<{ ok: true }> {
  await ensurePartnerHubTables();
  const normalized = normalizePartnerAccount(account);
  if (!normalized) return { ok: true };

  const row = (await env.DB
    .prepare(
      `SELECT p.id, p.business_name, p.email
       FROM partner_profiles p
       LEFT JOIN partner_credentials c ON c.partner_id = p.id
       WHERE p.status = 'approved'
         AND (lower(p.email) = ? OR lower(c.username) = ?)
       ORDER BY p.created_at DESC
       LIMIT 1`,
    )
    .bind(normalized, normalized)
    .first()) as { id: string; business_name: string; email: string } | null;

  if (!row || !row.email) {
    return { ok: true };
  }

  const token = generatePasswordResetToken();
  const tokenHash = await sha256(token);
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + PARTNER_PASSWORD_RESET_TTL_MINUTES * 60_000).toISOString();

  await env.DB.batch([
    env.DB
      .prepare("UPDATE partner_password_resets SET used_at = ? WHERE partner_id = ? AND used_at IS NULL")
      .bind(nowIso, row.id),
    env.DB
      .prepare(
        `INSERT INTO partner_password_resets (
           id, partner_id, token_hash, expires_at, used_at, requested_ip_hash, created_at
         ) VALUES (?, ?, ?, ?, NULL, ?, ?)`,
      )
      .bind(crypto.randomUUID(), row.id, tokenHash, expiresAt, ipHash, nowIso),
  ]);

  await sendPartnerPasswordResetEmail({
    partnerId: row.id,
    businessName: row.business_name,
    email: row.email,
    resetUrl: `${SITE_URL}/partner/reset-password?token=${token}`,
    expiresMinutes: PARTNER_PASSWORD_RESET_TTL_MINUTES,
  }).catch(() => false);

  return { ok: true };
}

/**
 * Complete a self-service Partner Hub password reset using a single-use token.
 * Atomically consumes the token (requiring changes === 1) before updating password,
 * revoking all active partner_sessions, and recording a non-secret audit entry.
 */
export async function completePartnerPasswordReset(
  token: string,
  newPassword: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const passwordParsed = partnerPasswordSchema.safeParse(newPassword);
  if (!passwordParsed.success) {
    return {
      ok: false,
      error: passwordParsed.error.issues[0]?.message ?? "Password does not meet requirements.",
    };
  }

  const trimmedToken = token.trim();
  if (!PARTNER_PASSWORD_RESET_TOKEN_REGEX.test(trimmedToken)) {
    return { ok: false, error: PARTNER_PASSWORD_RESET_INVALID_ERROR };
  }

  await ensurePartnerHubTables();
  const tokenHash = await sha256(trimmedToken);
  const nowIso = new Date().toISOString();

  const row = (await env.DB
    .prepare(
      `SELECT r.id AS reset_id, r.partner_id, r.expires_at, r.used_at, c.username
       FROM partner_password_resets r
       JOIN partner_profiles p ON p.id = r.partner_id
       LEFT JOIN partner_credentials c ON c.partner_id = r.partner_id
       WHERE r.token_hash = ?
         AND p.status = 'approved'
       LIMIT 1`,
    )
    .bind(tokenHash)
    .first()) as {
    reset_id: string;
    partner_id: string;
    expires_at: string;
    used_at: string | null;
    username: string | null;
  } | null;

  if (!row || row.used_at !== null || row.expires_at <= nowIso) {
    return { ok: false, error: PARTNER_PASSWORD_RESET_INVALID_ERROR };
  }

  // Atomic single-use claim: concurrent double-submits race here and strictly one gets changes === 1.
  const claim = (await env.DB
    .prepare(
      `UPDATE partner_password_resets
       SET used_at = ?
       WHERE id = ?
         AND used_at IS NULL
         AND expires_at > ?
         AND EXISTS (SELECT 1 FROM partner_profiles WHERE id = partner_password_resets.partner_id AND status = 'approved')`,
    )
    .bind(nowIso, row.reset_id, nowIso)
    .run()) as { meta?: { changes?: number } };

  if ((claim.meta?.changes ?? 0) !== 1) {
    return { ok: false, error: PARTNER_PASSWORD_RESET_INVALID_ERROR };
  }

  const nextHash = await hashPartnerPassword(passwordParsed.data);
  const completedAt = new Date().toISOString();

  await env.DB.batch([
    env.DB
      .prepare(
        `INSERT INTO partner_credentials (
           partner_id, username, password_hash, password_updated_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(partner_id) DO UPDATE SET
           password_hash = excluded.password_hash,
           password_updated_at = excluded.password_updated_at,
           updated_at = excluded.updated_at`,
      )
      .bind(row.partner_id, row.username ?? null, nextHash, completedAt, completedAt, completedAt),
    env.DB
      .prepare("UPDATE partner_sessions SET revoked_at = ? WHERE partner_id = ? AND revoked_at IS NULL")
      .bind(completedAt, row.partner_id),
    env.DB
      .prepare(
        "INSERT INTO partner_profile_audit (id, partner_id, actor_type, actor_id, changes_json, created_at) VALUES (?, ?, 'partner', ?, ?, ?)",
      )
      .bind(
        crypto.randomUUID(),
        row.partner_id,
        row.partner_id,
        JSON.stringify({ passwordResetViaEmail: true }),
        completedAt,
      ),
  ]);

  return { ok: true };
}

export type AdminPartnerSummary = {
  id: string;
  businessName: string;
  contactName: string;
  email: string;
  category: string;
  status: string;
  referralCode: string;
  autoApplyDiscount: boolean;
  username: string | null;
  hasPassword: boolean;
  passwordUpdatedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export async function listAdminPartnersWithCredentials(): Promise<AdminPartnerSummary[]> {
  await ensurePartnerHubTables();
  type AdminPartnerQueryRow = {
    id: string;
    business_name: string;
    contact_name: string;
    email: string;
    category: string;
    status: string;
    referral_code: string;
    auto_apply_discount?: number | null;
    username: string | null;
    has_password: number;
    password_updated_at: string | null;
    created_at: string;
    updated_at: string;
  };
  const result = (await env.DB
    .prepare(
      `SELECT
         p.id,
         p.business_name,
         p.contact_name,
         p.email,
         p.category,
         p.status,
         p.referral_code,
         p.auto_apply_discount,
         c.username,
         CASE WHEN c.password_hash IS NOT NULL AND c.password_hash != '' THEN 1 ELSE 0 END AS has_password,
         c.password_updated_at,
         p.created_at,
         p.updated_at
       FROM partner_profiles p
       LEFT JOIN partner_credentials c ON c.partner_id = p.id
       ORDER BY p.created_at DESC
       LIMIT 200`,
    )
    .all()) as { results?: AdminPartnerQueryRow[] };

  return (result.results ?? []).map((row: AdminPartnerQueryRow) => ({
    id: row.id,
    businessName: row.business_name,
    contactName: row.contact_name,
    email: row.email,
    category: row.category,
    status: row.status,
    referralCode: row.referral_code,
    autoApplyDiscount: Boolean(row.auto_apply_discount),
    username: row.username ?? null,
    hasPassword: row.has_password === 1,
    passwordUpdatedAt: row.password_updated_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function adminSetPartnerCredentials(
  staffId: string,
  input: AdminSetPartnerCredentialsInput,
): Promise<
  | { ok: true; partnerId: string; status: string; username: string | null; autoApplyDiscount: boolean }
  | { ok: false; error: string; status: 400 | 404 | 409 }
> {
  await ensurePartnerHubTables();
  const [partner] = await getDb()
    .select()
    .from(partnerProfiles)
    .where(eq(partnerProfiles.id, input.partnerId))
    .limit(1);

  if (!partner) {
    return { ok: false, status: 404, error: "Partner profile not found." };
  }

  const existingCred = (await env.DB
    .prepare("SELECT username FROM partner_credentials WHERE partner_id = ? LIMIT 1")
    .bind(partner.id)
    .first()) as { username: string | null } | null;

  const nextUsername = input.username !== undefined ? input.username : (existingCred?.username ?? null);

  if (nextUsername) {
    const clash = (await env.DB
      .prepare("SELECT partner_id FROM partner_credentials WHERE lower(username) = ? AND partner_id != ? LIMIT 1")
      .bind(nextUsername.toLowerCase(), partner.id)
      .first()) as { partner_id: string } | null;
    if (clash) {
      return { ok: false, status: 409, error: "That partner ID is already assigned to another partner." };
    }
  }

  if (!existingCred && !input.password && input.username !== undefined) {
    return {
      ok: false,
      status: 400,
      error: "Provide a password when setting credentials for a partner for the first time.",
    };
  }

  const now = new Date().toISOString();
  const statements: ReturnType<typeof env.DB.prepare>[] = [];
  const auditChanges: Record<string, unknown> = {};
  let revokeSessions = false;

  if (input.password) {
    const passwordHash = await hashPartnerPassword(input.password);
    if (existingCred) {
      statements.push(
        env.DB
          .prepare(
            "UPDATE partner_credentials SET username = ?, password_hash = ?, password_updated_at = ?, updated_at = ? WHERE partner_id = ?",
          )
          .bind(nextUsername, passwordHash, now, now, partner.id),
      );
    } else {
      statements.push(
        env.DB
          .prepare(
            "INSERT INTO partner_credentials (partner_id, username, password_hash, password_updated_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
          )
          .bind(partner.id, nextUsername, passwordHash, now, now, now),
      );
    }
    auditChanges.passwordReset = true;
    revokeSessions = true;
  } else if (existingCred && input.username !== undefined && nextUsername !== existingCred.username) {
    statements.push(
      env.DB
        .prepare("UPDATE partner_credentials SET username = ?, updated_at = ? WHERE partner_id = ?")
        .bind(nextUsername, now, partner.id),
    );
  }

  if (input.username !== undefined && nextUsername !== (existingCred?.username ?? null)) {
    auditChanges.username = { before: existingCred?.username ?? null, after: nextUsername };
  }

  const nextStatus = input.status ?? partner.status;
  if (input.status !== undefined && input.status !== partner.status) {
    statements.push(
      env.DB
        .prepare("UPDATE partner_profiles SET status = ?, decided_at = ?, decided_by = ?, updated_at = ? WHERE id = ?")
        .bind(input.status, now, staffId, now, partner.id),
    );
    auditChanges.status = { before: partner.status, after: input.status };
    if (input.status !== "approved") {
      revokeSessions = true;
    }
  }

  const currentAutoApply = Boolean(partner.autoApplyDiscount);
  const nextAutoApply = input.autoApplyDiscount !== undefined ? input.autoApplyDiscount : currentAutoApply;
  if (input.autoApplyDiscount !== undefined && nextAutoApply !== currentAutoApply) {
    statements.push(
      env.DB
        .prepare("UPDATE partner_profiles SET auto_apply_discount = ?, updated_at = ? WHERE id = ?")
        .bind(nextAutoApply ? 1 : 0, now, partner.id),
    );
    auditChanges.autoApplyDiscount = { before: currentAutoApply, after: nextAutoApply };
  }

  if (revokeSessions) {
    statements.push(
      env.DB
        .prepare("UPDATE partner_sessions SET revoked_at = ? WHERE partner_id = ? AND revoked_at IS NULL")
        .bind(now, partner.id),
    );
  }

  if (statements.length > 0) {
    statements.push(
      env.DB
        .prepare(
          "INSERT INTO partner_profile_audit (id, partner_id, actor_type, actor_id, changes_json, created_at) VALUES (?, ?, 'staff', ?, ?, ?)",
        )
        .bind(crypto.randomUUID(), partner.id, staffId, JSON.stringify(auditChanges), now),
    );
    await env.DB.batch(statements);
  }

  return {
    ok: true,
    partnerId: partner.id,
    status: nextStatus,
    username: nextUsername,
    autoApplyDiscount: nextAutoApply,
  };
}
