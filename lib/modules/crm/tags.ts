import { env } from "cloudflare:workers";
import { COMMITTED_SQL } from "@/lib/booking-status";
import type { SecurityDatabase } from "@/lib/worker-db";

const db = () => env.DB as SecurityDatabase;

export async function ensureCrmTagTables(database: SecurityDatabase = db()) {
  await database.batch([
    database.prepare("CREATE TABLE IF NOT EXISTS crm_tags (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, color TEXT NOT NULL DEFAULT '#FF8A05', created_at TEXT NOT NULL)"),
    database.prepare("CREATE TABLE IF NOT EXISTS crm_contact_tags (contact_id TEXT NOT NULL, tag_id TEXT NOT NULL REFERENCES crm_tags(id), created_at TEXT NOT NULL, PRIMARY KEY(contact_id, tag_id))"),
  ]);
}

export async function createCrmTag(name: string, color = "#FF8A05", database: SecurityDatabase = db()) {
  await ensureCrmTagTables(database);
  const trimmed = name.trim().slice(0, 60);
  const existing = await database.prepare("SELECT id, name, color FROM crm_tags WHERE lower(name) = lower(?)").bind(trimmed).first<{ id: string; name: string; color: string }>();
  if (existing) return existing;
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await database.prepare("INSERT INTO crm_tags(id,name,color,created_at) VALUES(?,?,?,?)").bind(id, trimmed, color, now).run();
  return { id, name: trimmed, color };
}

export async function assignTagToContact(contactId: string, tagId: string, database: SecurityDatabase = db()) {
  await ensureCrmTagTables(database);
  await database
    .prepare("INSERT OR IGNORE INTO crm_contact_tags(contact_id,tag_id,created_at) VALUES(?,?,?)")
    .bind(contactId, tagId, new Date().toISOString())
    .run();
}

export async function listCrmTags(database: SecurityDatabase = db()) {
  await ensureCrmTagTables(database);
  const { results } = await database.prepare("SELECT id, name, color, created_at FROM crm_tags ORDER BY name ASC").all();
  return results;
}

/** Computes Customer Lifetime Value in integer satang from committed bookings. */
export async function customerLifetimeValueMinor(customerEmail: string, database: SecurityDatabase = db()) {
  const row = await database
    .prepare(
      `SELECT COUNT(*) AS booking_count, COALESCE(SUM(CAST(ROUND(total * 100) AS INTEGER)), 0) AS lifetime_value_minor
       FROM bookings
       WHERE lower(customer_email) = lower(?) AND status IN (${COMMITTED_SQL}) AND binned_at IS NULL`,
    )
    .bind(customerEmail.trim())
    .first<{ booking_count: number; lifetime_value_minor: number }>();
  return {
    bookingCount: row?.booking_count ?? 0,
    lifetimeValueMinor: row?.lifetime_value_minor ?? 0,
  };
}
