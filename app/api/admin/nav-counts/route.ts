import { env } from "cloudflare:workers";
import { and, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookingAssignments, bookings, journeyLegs } from "@/db/schema";
import { getWaydidiAdmin } from "@/lib/admin";
import { bangkokDate } from "@/lib/admin-overview";
import { allowedStaffRoute, type StaffRole } from "@/lib/staff-security";
import type { SecurityDatabase } from "@/lib/worker-db";

const HEADERS = { "Cache-Control": "private, no-store" };

// Matches /api/admin/chat?summary=1 unread visitor message definition.
const UNREAD_SQL = `(SELECT COUNT(*) FROM website_chat_messages m WHERE m.conversation_id=c.id AND m.sender='visitor'
  AND m.rowid>MAX(c.read_seq,COALESCE((SELECT MAX(rowid) FROM website_chat_messages WHERE conversation_id=c.id AND sender='staff' AND is_bot=0),0)))`;

async function countBookingsUnassignedSoon(at: Date): Promise<number> {
  const db = getDb();
  const today = bangkokDate(0, at);
  const tomorrow = bangkokDate(1, at);
  const soonMs = at.getTime() + 24 * 3600_000;

  // Explicit columns only: bookings is at D1's 100-column limit.
  const rows = await db.select({
    reference: bookings.reference,
    pickupDate: bookings.pickupDate,
    pickupTime: bookings.pickupTime,
    returnDate: bookings.returnDate,
    returnTime: bookings.returnTime,
  })
    .from(bookings)
    .where(and(
      eq(bookings.status, "confirmed"),
      isNull(bookings.binnedAt),
      or(
        and(gte(bookings.pickupDate, today), lte(bookings.pickupDate, tomorrow)),
        and(gte(bookings.returnDate, today), lte(bookings.returnDate, tomorrow)),
      ),
    ));

  if (!rows.length) return 0;

  const refs = rows.map((r) => r.reference);
  const activeAssignments = new Map<string, string>();
  const firstDone = new Set<string>();

  for (let i = 0; i < refs.length; i += 90) {
    const part = refs.slice(i, i + 90);
    const [assignments, completedOutbound] = await Promise.all([
      db.select({
        ref: bookingAssignments.bookingReference,
        leg: bookingAssignments.leg,
        status: bookingAssignments.currentStatus,
      })
        .from(bookingAssignments)
        .where(and(inArray(bookingAssignments.bookingReference, part), isNull(bookingAssignments.revokedAt)))
        .catch(() => []),
      db.select({ ref: journeyLegs.bookingReference })
        .from(journeyLegs)
        .where(and(
          inArray(journeyLegs.bookingReference, part),
          eq(journeyLegs.leg, "outbound"),
          inArray(journeyLegs.status, ["completed", "no_show"]),
        ))
        .catch(() => []),
    ]);
    for (const a of assignments) activeAssignments.set(`${a.ref}:${a.leg}`, a.status);
    for (const row of completedOutbound) firstDone.add(row.ref);
  }

  let count = 0;
  for (const b of rows) {
    const roundtrip = Boolean(b.returnDate && b.returnTime);
    const onReturn = roundtrip && (
      firstDone.has(b.reference)
      || activeAssignments.get(`${b.reference}:outbound`) === "completed"
      || b.pickupDate < today
    );
    const leg = onReturn ? "return" : "outbound";
    if (activeAssignments.has(`${b.reference}:${leg}`)) continue;
    const activeDate = onReturn ? b.returnDate! : b.pickupDate;
    const activeTime = onReturn ? b.returnTime! : b.pickupTime;
    const pickupMs = Date.parse(`${activeDate}T${activeTime}:00+07:00`);
    if (activeDate >= today && Number.isFinite(pickupMs) && pickupMs <= soonMs) {
      count += 1;
    }
  }
  return count;
}

async function countChatUnread(nowIso: string): Promise<number> {
  const row = await (env.DB as SecurityDatabase).prepare(
    `SELECT COALESCE(SUM(unread), 0) AS total FROM (
      SELECT ${UNREAD_SQL} AS unread
      FROM website_conversations c
      WHERE c.expires_at > ? AND c.status <> 'closed'
    ) WHERE unread > 0`,
  ).bind(nowIso).first<{ total: number }>();
  return Number(row?.total ?? 0);
}

async function countCostApprovalsPending(): Promise<number> {
  const row = await (env.DB as SecurityDatabase).prepare(
    "SELECT COUNT(*) AS n FROM supplier_cost_approvals WHERE status = 'pending'",
  ).first<{ n: number }>();
  return Number(row?.n ?? 0);
}

async function countQuotationsWaiting(nowIso: string): Promise<number> {
  const row = await (env.DB as SecurityDatabase).prepare(
    "SELECT COUNT(*) AS n FROM quotations WHERE status IN ('draft', 'pending_approval', 'sent') AND (expires_at IS NULL OR expires_at > ?)",
  ).bind(nowIso).first<{ n: number }>();
  return Number(row?.n ?? 0);
}

export async function GET() {
  const admin = await getWaydidiAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: HEADERS });

  const role = admin.role as StaffRole;
  const at = new Date();
  const nowIso = at.toISOString();

  const canBookings = allowedStaffRoute(role, "/admin/bookings", "GET");
  const canChat = allowedStaffRoute(role, "/admin/chat", "GET");
  const canCostApprovals = allowedStaffRoute(role, "/admin/cost-approvals", "GET");
  const canQuotations = allowedStaffRoute(role, "/admin/quotations", "GET");

  const [bookingsUnassignedSoon, chatUnread, costApprovalsPending, quotationsWaiting] = await Promise.all([
    canBookings ? countBookingsUnassignedSoon(at).catch(() => 0) : Promise.resolve(0),
    canChat ? countChatUnread(nowIso).catch(() => 0) : Promise.resolve(0),
    canCostApprovals ? countCostApprovalsPending().catch(() => 0) : Promise.resolve(0),
    canQuotations ? countQuotationsWaiting(nowIso).catch(() => 0) : Promise.resolve(0),
  ]);

  return NextResponse.json(
    { bookingsUnassignedSoon, chatUnread, costApprovalsPending, quotationsWaiting },
    { headers: HEADERS },
  );
}
