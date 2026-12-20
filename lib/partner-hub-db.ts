import { env } from "cloudflare:workers";

const BOOTSTRAP_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS partner_profiles (
    id TEXT PRIMARY KEY,
    customer_id TEXT UNIQUE,
    email TEXT NOT NULL,
    business_name TEXT NOT NULL,
    contact_name TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('hotel', 'store')),
    address TEXT NOT NULL,
    phone TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paused', 'declined')),
    commission_percent REAL NOT NULL DEFAULT 8 CHECK (commission_percent >= 0 AND commission_percent <= 50),
    discount_percent REAL NOT NULL DEFAULT 5 CHECK (discount_percent >= 0 AND discount_percent <= 50),
    referral_code TEXT NOT NULL UNIQUE,
    auto_apply_discount INTEGER NOT NULL DEFAULT 0,
    storefront_id TEXT,
    decided_at TEXT,
    decided_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uidx_partner_profiles_active_email
    ON partner_profiles(lower(email))
    WHERE status IN ('pending', 'approved', 'paused')`,
  `CREATE INDEX IF NOT EXISTS idx_partner_profiles_status
    ON partner_profiles(status, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS partner_bookings (
    booking_reference TEXT PRIMARY KEY REFERENCES bookings(reference),
    partner_id TEXT NOT NULL REFERENCES partner_profiles(id),
    attribution_via TEXT NOT NULL CHECK (attribution_via IN ('portal', 'qr', 'code', 'admin')),
    commission_minor INTEGER NOT NULL DEFAULT 0 CHECK (commission_minor >= 0),
    original_commission_minor INTEGER,
    sub_id TEXT,
    settled_at TEXT,
    payout_id TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_partner_bookings_partner
    ON partner_bookings(partner_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS partner_profile_audit (
    id TEXT PRIMARY KEY,
    partner_id TEXT NOT NULL REFERENCES partner_profiles(id),
    actor_type TEXT NOT NULL CHECK (actor_type IN ('partner', 'staff')),
    actor_id TEXT NOT NULL,
    changes_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_partner_profile_audit_partner
    ON partner_profile_audit(partner_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS partner_credentials (
    partner_id TEXT PRIMARY KEY REFERENCES partner_profiles(id) ON DELETE CASCADE,
    username TEXT,
    password_hash TEXT NOT NULL,
    password_updated_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uidx_partner_credentials_username
    ON partner_credentials(lower(username))
    WHERE username IS NOT NULL AND username != ''`,
  `CREATE TABLE IF NOT EXISTS partner_sessions (
    id TEXT PRIMARY KEY,
    partner_id TEXT NOT NULL REFERENCES partner_profiles(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    user_agent TEXT,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_used_at TEXT NOT NULL,
    revoked_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_partner_sessions_partner
    ON partner_sessions(partner_id, expires_at DESC)`,
  `CREATE TABLE IF NOT EXISTS partner_password_resets (
    id TEXT PRIMARY KEY,
    partner_id TEXT NOT NULL REFERENCES partner_profiles(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    requested_ip_hash TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_partner_password_resets_partner
    ON partner_password_resets(partner_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS partner_hub_clicks (
    partner_id TEXT NOT NULL,
    day TEXT NOT NULL,
    clicks INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (partner_id, day)
  )`,
  `CREATE TABLE IF NOT EXISTS partner_hub_subid_clicks (
    partner_id TEXT NOT NULL,
    day TEXT NOT NULL,
    sub_id TEXT NOT NULL,
    clicks INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (partner_id, day, sub_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_partner_hub_subid_clicks_p
    ON partner_hub_subid_clicks(partner_id, day)`,
] as const;

let bootstrapPromise: Promise<void> | null = null;

/**
 * Workers Builds deploys code without applying D1 migrations automatically.
 * Idempotently bootstrap additive Partner Hub tables on first use.
 */
export function ensurePartnerHubTables(): Promise<void> {
  bootstrapPromise ??= (async () => {
    await env.DB.batch(BOOTSTRAP_STATEMENTS.map((sql) => env.DB.prepare(sql)));
    await env.DB.prepare("ALTER TABLE partner_bookings ADD COLUMN original_commission_minor INTEGER").run().catch(() => undefined);
    await env.DB.prepare("ALTER TABLE partner_bookings ADD COLUMN sub_id TEXT").run().catch(() => undefined);
    await env.DB.prepare("ALTER TABLE partner_bookings ADD COLUMN payout_id TEXT").run().catch(() => undefined);
    await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_partner_bookings_payout ON partner_bookings(payout_id)").run().catch(() => undefined);
    await env.DB.prepare("ALTER TABLE partner_profiles ADD COLUMN auto_apply_discount INTEGER NOT NULL DEFAULT 0").run().catch(() => undefined);
  })().catch((err) => {
    bootstrapPromise = null;
    throw err;
  });
  return bootstrapPromise;
}
