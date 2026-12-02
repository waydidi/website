import { env } from "cloudflare:workers";
import type { SecurityDatabase } from "@/lib/worker-db";

export type AuditActorType = "owner" | "customer" | "driver" | "system" | "ai" | "webhook";

export type AuditLogInput = {
  actorType: AuditActorType;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  metadata?: Record<string, unknown> | null;
  ipHash?: string | null;
  now?: string;
};

export type AuditLogRow = {
  id: string;
  actor_type: AuditActorType;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  before_json: string | null;
  after_json: string | null;
  metadata_json: string | null;
  ip_hash: string | null;
  created_at: string;
};

const db = () => env.DB as SecurityDatabase;

let ready = false;
export async function ensureAuditTables(database: SecurityDatabase = db()) {
  if (ready && database === db()) return;
  await database.batch([
    database.prepare(
      `CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        actor_type TEXT NOT NULL CHECK(actor_type IN ('owner','customer','driver','system','ai','webhook')),
        actor_id TEXT,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        before_json TEXT,
        after_json TEXT,
        metadata_json TEXT,
        ip_hash TEXT,
        created_at TEXT NOT NULL
      )`,
    ),
    database.prepare("CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC)"),
    database.prepare("CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id, created_at DESC)"),
    database.prepare("CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action, created_at DESC)"),
  ]);
  if (database === db()) ready = true;
}

const REDACT_KEYS = /(password|secret|token|authorization|cookie|key|tax_id|account_number|bank_account)/i;

function sanitize(value: unknown, depth = 0): unknown {
  if (depth > 4 || value == null) return value ?? null;
  if (typeof value === "string") return value.slice(0, 1000);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => sanitize(item, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = REDACT_KEYS.test(k) ? "[redacted]" : sanitize(v, depth + 1);
    }
    return out;
  }
  return String(value).slice(0, 200);
}

/** Writes one immutable audit log entry. Never logs secret values. */
export async function writeAuditLog(input: AuditLogInput, database: SecurityDatabase = db()) {
  await ensureAuditTables(database);
  const id = crypto.randomUUID();
  const createdAt = input.now ?? new Date().toISOString();
  await database
    .prepare(
      `INSERT INTO audit_logs(id,actor_type,actor_id,action,entity_type,entity_id,before_json,after_json,metadata_json,ip_hash,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .bind(
      id,
      input.actorType,
      input.actorId ?? null,
      input.action.slice(0, 100),
      input.entityType.slice(0, 60),
      input.entityId.slice(0, 120),
      input.before === undefined ? null : JSON.stringify(sanitize(input.before)),
      input.after === undefined ? null : JSON.stringify(sanitize(input.after)),
      input.metadata ? JSON.stringify(sanitize(input.metadata)) : null,
      input.ipHash ?? null,
      createdAt,
    )
    .run();
  return id;
}

export async function listAuditLogs(
  options: { limit?: number; cursor?: string | null; action?: string | null; entityType?: string | null } = {},
  database: SecurityDatabase = db(),
) {
  await ensureAuditTables(database);
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  const where: string[] = [];
  const params: unknown[] = [];
  if (options.cursor) {
    where.push("created_at < ?");
    params.push(options.cursor);
  }
  if (options.action) {
    where.push("action = ?");
    params.push(options.action);
  }
  if (options.entityType) {
    where.push("entity_type = ?");
    params.push(options.entityType);
  }
  const sql = `SELECT * FROM audit_logs${where.length ? ` WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC LIMIT ?`;
  const { results } = await database.prepare(sql).bind(...params, limit + 1).all<AuditLogRow>();
  const hasMore = results.length > limit;
  const items = hasMore ? results.slice(0, limit) : results;
  return {
    items,
    nextCursor: hasMore ? items[items.length - 1]?.created_at ?? null : null,
  };
}

export type SensitiveAccessRow = {
  id: string;
  staff_id: string;
  staff_role: string;
  action: string;
  record_type: string;
  record_id: string;
  reason: string | null;
  created_at: string;
};

export async function listSensitiveAccess(limit = 50, database: SecurityDatabase = db()) {
  try {
    const { results } = await database
      .prepare("SELECT id,staff_id,staff_role,action,record_type,record_id,reason,created_at FROM sensitive_access_log ORDER BY created_at DESC LIMIT ?")
      .bind(Math.min(Math.max(limit, 1), 100))
      .all<SensitiveAccessRow>();
    return results;
  } catch {
    return [];
  }
}
