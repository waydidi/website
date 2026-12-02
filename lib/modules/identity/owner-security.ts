import { env } from "cloudflare:workers";
import { writeAuditLog } from "@/lib/modules/audit";
import { sha256 } from "@/lib/security";
import { acceptedTotpStep, decryptMfa, hashStaffPassword, verifyStaffPassword, type StaffAccount } from "@/lib/staff-security";
import type { SecurityDatabase } from "@/lib/worker-db";

export type LoginOutcome = "success" | "bad_password" | "bad_mfa" | "recovery_code" | "locked" | "revoked" | "logout";

export type OwnerLoginRow = {
  id: string;
  owner_id: string | null;
  username_attempted: string;
  outcome: LoginOutcome;
  ip_hash: string;
  country: string | null;
  user_agent: string | null;
  suspicious: number;
  created_at: string;
};

export type OwnerSessionRow = {
  token_hash: string;
  staff_id: string;
  expires_at: string;
  last_used_at: string;
  revoked_at: string | null;
  created_at: string;
};

const db = () => env.DB as SecurityDatabase;

let ready = false;
export async function ensureOwnerSecurityTables(database: SecurityDatabase = db()) {
  if (ready && database === db()) return;
  await database.batch([
    database.prepare(
      `CREATE TABLE IF NOT EXISTS owner_recovery_codes (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL REFERENCES staff_accounts(id),
        code_hash TEXT NOT NULL UNIQUE,
        used_at TEXT,
        created_at TEXT NOT NULL
      )`,
    ),
    database.prepare("CREATE INDEX IF NOT EXISTS idx_owner_recovery_codes_owner ON owner_recovery_codes(owner_id, used_at)"),
    database.prepare(
      `CREATE TABLE IF NOT EXISTS owner_login_history (
        id TEXT PRIMARY KEY,
        owner_id TEXT REFERENCES staff_accounts(id),
        username_attempted TEXT NOT NULL,
        outcome TEXT NOT NULL CHECK(outcome IN ('success','bad_password','bad_mfa','recovery_code','locked','revoked','logout')),
        ip_hash TEXT NOT NULL,
        country TEXT,
        user_agent TEXT,
        suspicious INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )`,
    ),
    database.prepare("CREATE INDEX IF NOT EXISTS idx_owner_login_history_created ON owner_login_history(created_at DESC)"),
  ]);
  if (database === db()) ready = true;
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateReadableCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  const chars = Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
  return `${chars.slice(0, 5)}-${chars.slice(5)}`;
}

export function normalizeRecoveryCode(raw: string) {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Replaces all unused recovery codes for the Owner and returns 10 plaintext single-use codes once. */
export async function generateOwnerRecoveryCodes(ownerId: string, ipHash?: string | null, database: SecurityDatabase = db()) {
  await ensureOwnerSecurityTables(database);
  const now = new Date().toISOString();
  const plaintextCodes: string[] = [];
  const statements = [
    database.prepare("DELETE FROM owner_recovery_codes WHERE owner_id = ?").bind(ownerId),
  ];
  for (let i = 0; i < 10; i++) {
    const code = generateReadableCode();
    plaintextCodes.push(code);
    const hash = await sha256(`recovery:${ownerId}:${normalizeRecoveryCode(code)}`);
    statements.push(
      database
        .prepare("INSERT INTO owner_recovery_codes(id,owner_id,code_hash,created_at) VALUES(?,?,?,?)")
        .bind(crypto.randomUUID(), ownerId, hash, now),
    );
  }
  await database.batch(statements);
  await writeAuditLog(
    {
      actorType: "owner",
      actorId: ownerId,
      action: "owner.recovery_codes.rotated",
      entityType: "owner_account",
      entityId: ownerId,
      metadata: { count: plaintextCodes.length },
      ipHash,
      now,
    },
    database,
  );
  return plaintextCodes;
}

/** Atomically consumes a single-use MFA backup recovery code. Returns true only on first valid use. */
export async function consumeOwnerRecoveryCode(ownerId: string, rawCode: string, database: SecurityDatabase = db()) {
  await ensureOwnerSecurityTables(database);
  const normalized = normalizeRecoveryCode(rawCode);
  if (normalized.length < 8 || normalized.length > 20) return false;
  const hash = await sha256(`recovery:${ownerId}:${normalized}`);
  const now = new Date().toISOString();
  const res = await database
    .prepare("UPDATE owner_recovery_codes SET used_at = ? WHERE owner_id = ? AND code_hash = ? AND used_at IS NULL")
    .bind(now, ownerId, hash)
    .run();
  return Boolean(res.meta?.changes);
}

/** Records an Owner login/auth attempt and flags suspicious logins (new country or repeated failures). */
export async function recordOwnerLogin(
  input: {
    ownerId?: string | null;
    usernameAttempted: string;
    outcome: LoginOutcome;
    ipHash: string;
    country?: string | null;
    userAgent?: string | null;
    now?: string;
  },
  database: SecurityDatabase = db(),
) {
  await ensureOwnerSecurityTables(database);
  const now = input.now ?? new Date().toISOString();
  let suspicious = 0;
  if (input.outcome === "bad_password" || input.outcome === "bad_mfa") {
    const thirtyMinAgo = new Date(Date.parse(now) - 30 * 60_000).toISOString();
    const recentFails = await database
      .prepare(
        "SELECT COUNT(*) AS n FROM owner_login_history WHERE outcome IN ('bad_password','bad_mfa') AND created_at > ? AND (ip_hash = ? OR username_attempted = ?)",
      )
      .bind(thirtyMinAgo, input.ipHash, input.usernameAttempted.toLowerCase())
      .first<{ n: number }>();
    if ((recentFails?.n ?? 0) >= 4) suspicious = 1;
  } else if ((input.outcome === "success" || input.outcome === "recovery_code") && input.ownerId && input.country) {
    const prior = await database
      .prepare("SELECT country FROM owner_login_history WHERE owner_id = ? AND outcome IN ('success','recovery_code') AND country IS NOT NULL ORDER BY created_at DESC LIMIT 1")
      .bind(input.ownerId)
      .first<{ country: string }>();
    if (prior && prior.country !== input.country) suspicious = 1;
  }
  const id = crypto.randomUUID();
  await database
    .prepare(
      `INSERT INTO owner_login_history(id,owner_id,username_attempted,outcome,ip_hash,country,user_agent,suspicious,created_at)
       VALUES(?,?,?,?,?,?,?,?,?)`,
    )
    .bind(
      id,
      input.ownerId ?? null,
      input.usernameAttempted.slice(0, 100).toLowerCase(),
      input.outcome,
      input.ipHash,
      input.country?.slice(0, 16) ?? null,
      input.userAgent?.slice(0, 240) ?? null,
      suspicious,
      now,
    )
    .run();
  return { id, suspicious: Boolean(suspicious) };
}

export async function listOwnerLoginHistory(ownerId: string, limit = 50, database: SecurityDatabase = db()) {
  await ensureOwnerSecurityTables(database);
  const { results } = await database
    .prepare("SELECT * FROM owner_login_history WHERE owner_id = ? OR owner_id IS NULL ORDER BY created_at DESC LIMIT ?")
    .bind(ownerId, Math.min(Math.max(limit, 1), 100))
    .all<OwnerLoginRow>();
  return results;
}

export async function listOwnerSessions(ownerId: string, currentTokenHash: string | null, database: SecurityDatabase = db()) {
  const now = new Date().toISOString();
  const { results } = await database
    .prepare("SELECT token_hash, staff_id, expires_at, last_used_at, revoked_at, created_at FROM staff_sessions WHERE staff_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY last_used_at DESC LIMIT 50")
    .bind(ownerId, now)
    .all<OwnerSessionRow>();
  return results.map((s) => ({
    id: s.token_hash.slice(0, 16),
    isCurrent: currentTokenHash ? s.token_hash === currentTokenHash : false,
    createdAt: s.created_at,
    lastUsedAt: s.last_used_at,
    expiresAt: s.expires_at,
  }));
}

export async function revokeOwnerSessions(
  ownerId: string,
  options: { sessionPrefix?: string; exceptTokenHash?: string | null; ipHash?: string | null },
  database: SecurityDatabase = db(),
) {
  const now = new Date().toISOString();
  let changes = 0;
  if (options.sessionPrefix) {
    const res = await database
      .prepare("UPDATE staff_sessions SET revoked_at = ? WHERE staff_id = ? AND token_hash LIKE ? AND revoked_at IS NULL")
      .bind(now, ownerId, `${options.sessionPrefix}%`)
      .run();
    changes = res.meta?.changes ?? 0;
  } else if (options.exceptTokenHash) {
    const res = await database
      .prepare("UPDATE staff_sessions SET revoked_at = ? WHERE staff_id = ? AND token_hash <> ? AND revoked_at IS NULL")
      .bind(now, ownerId, options.exceptTokenHash)
      .run();
    changes = res.meta?.changes ?? 0;
  } else {
    const res = await database
      .prepare("UPDATE staff_sessions SET revoked_at = ? WHERE staff_id = ? AND revoked_at IS NULL")
      .bind(now, ownerId)
      .run();
    changes = res.meta?.changes ?? 0;
  }
  await writeAuditLog(
    {
      actorType: "owner",
      actorId: ownerId,
      action: "owner.sessions.revoked",
      entityType: "owner_account",
      entityId: ownerId,
      metadata: { revokedCount: changes, scope: options.sessionPrefix ? "single" : options.exceptTokenHash ? "other" : "all" },
      ipHash: options.ipHash,
      now,
    },
    database,
  );
  return changes;
}

export async function changeOwnerPassword(
  input: {
    ownerId: string;
    currentPassword: string;
    newPassword: string;
    totpCode: string;
    currentTokenHash?: string | null;
    sessionSecret: string;
    ipHash?: string | null;
  },
  database: SecurityDatabase = db(),
): Promise<{ ok: true; revokedOtherSessions: number } | { ok: false; status: number; code: string; message: string }> {
  if (input.newPassword.length < 14 || input.newPassword.length > 200) {
    return { ok: false, status: 400, code: "WEAK_PASSWORD", message: "Use a new password of at least 14 characters." };
  }
  if (input.newPassword === input.currentPassword) {
    return { ok: false, status: 400, code: "PASSWORD_REUSED", message: "Choose a password different from your current one." };
  }
  const account = await database
    .prepare("SELECT * FROM staff_accounts WHERE id = ? AND active = 1 AND role = 'owner'")
    .bind(input.ownerId)
    .first<StaffAccount>();
  if (!account || !account.mfa_secret) {
    return { ok: false, status: 404, code: "NOT_FOUND", message: "Owner account not found." };
  }
  if (!(await verifyStaffPassword(input.currentPassword, account.password_hash))) {
    return { ok: false, status: 401, code: "INVALID_CREDENTIALS", message: "Current password is incorrect." };
  }
  const secret = await decryptMfa(account.mfa_secret, input.sessionSecret);
  const step = await acceptedTotpStep(secret, input.totpCode);
  if (step === null || step <= account.last_totp_step) {
    return { ok: false, status: 401, code: "INVALID_MFA", message: "Enter a fresh six-digit authenticator code." };
  }
  const nextHash = await hashStaffPassword(input.newPassword);
  const now = new Date().toISOString();
  const res = await database.batch([
    database
      .prepare("UPDATE staff_accounts SET password_hash = ?, last_totp_step = ? WHERE id = ? AND last_totp_step < ?")
      .bind(nextHash, step, account.id, step),
    input.currentTokenHash
      ? database
          .prepare("UPDATE staff_sessions SET revoked_at = ? WHERE staff_id = ? AND token_hash <> ? AND revoked_at IS NULL")
          .bind(now, account.id, input.currentTokenHash)
      : database
          .prepare("UPDATE staff_sessions SET revoked_at = ? WHERE staff_id = ? AND revoked_at IS NULL")
          .bind(now, account.id),
  ]);
  if (!res[0].meta?.changes) {
    return { ok: false, status: 409, code: "MFA_REPLAYED", message: "Authenticator code was already used." };
  }
  const revokedOtherSessions = res[1].meta?.changes ?? 0;
  await writeAuditLog(
    {
      actorType: "owner",
      actorId: account.id,
      action: "owner.password.changed",
      entityType: "owner_account",
      entityId: account.id,
      metadata: { revokedOtherSessions },
      ipHash: input.ipHash,
      now,
    },
    database,
  );
  return { ok: true, revokedOtherSessions };
}
