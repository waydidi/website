import { env } from "cloudflare:workers";
import type { SecurityDatabase } from "@/lib/worker-db";

export type DualAiRole = "CUSTOMER" | "OPS";
export type DualAiSessionStatus = "AI_ACTIVE" | "HUMAN_HANDOFF" | "CLOSED";
export type DualAiSenderType = "USER" | "AI" | "STAFF" | "TOOL";
export type KnowledgeAudience = "CUSTOMER" | "OPS" | "BOTH";

const ensuredDbs = new WeakSet<object>();

export function defaultDualAiDb(): SecurityDatabase {
  return env.DB as unknown as SecurityDatabase;
}

/**
 * Idempotent runtime schema ensure matching drizzle/0140_dual_ai_rag.sql.
 * Safe to invoke on every cold start even before `wrangler d1 migrations apply` runs.
 */
export async function ensureDualAiSchema(database: SecurityDatabase = defaultDualAiDb()) {
  if (ensuredDbs.has(database as unknown as object)) return;
  await database.batch([
    database.prepare(
      `CREATE TABLE IF NOT EXISTS ai_chat_sessions (
        id TEXT PRIMARY KEY,
        agent_role TEXT NOT NULL CHECK(agent_role IN ('CUSTOMER','OPS')),
        channel TEXT NOT NULL,
        external_user_id TEXT,
        status TEXT NOT NULL DEFAULT 'AI_ACTIVE' CHECK(status IN ('AI_ACTIVE','HUMAN_HANDOFF','CLOSED')),
        handoff_reason TEXT,
        assigned_staff_id TEXT,
        metadata_json TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    ),
    database.prepare(
      "CREATE INDEX IF NOT EXISTS idx_ai_chat_sessions_role_status ON ai_chat_sessions(agent_role, status, updated_at DESC)",
    ),
    database.prepare(
      `CREATE TABLE IF NOT EXISTS ai_chat_messages (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES ai_chat_sessions(id),
        sender_type TEXT NOT NULL CHECK(sender_type IN ('USER','AI','STAFF','TOOL')),
        content TEXT NOT NULL,
        tool_calls_json TEXT,
        tokens_used INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )`,
    ),
    database.prepare(
      "CREATE INDEX IF NOT EXISTS idx_ai_chat_messages_session_created ON ai_chat_messages(session_id, created_at)",
    ),
    database.prepare(
      `CREATE TABLE IF NOT EXISTS ai_knowledge_documents (
        id TEXT PRIMARY KEY,
        source_key TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        audience TEXT NOT NULL CHECK(audience IN ('CUSTOMER','OPS','BOTH')),
        content TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        vector_synced_at TEXT,
        updated_at TEXT NOT NULL
      )`,
    ),
    database.prepare(
      "CREATE INDEX IF NOT EXISTS idx_ai_knowledge_documents_audience_category ON ai_knowledge_documents(audience, category)",
    ),
  ]);
  ensuredDbs.add(database as unknown as object);
}
