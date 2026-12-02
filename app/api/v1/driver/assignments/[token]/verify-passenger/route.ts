import { env } from "cloudflare:workers";
import { z } from "zod";
import { activeAssignmentForToken } from "@/lib/driver-operations";
import { writeAuditLog } from "@/lib/modules/audit";
import { apiError, apiOk, checkMutationGuards, parseJsonBody } from "@/lib/modules/shared/api";
import type { SecurityDatabase } from "@/lib/worker-db";

const schema = z.object({
  bookingReference: z.string().trim().min(4).max(40),
  verificationMethod: z.enum(["pin", "photo", "name_match"]).default("name_match"),
  note: z.string().trim().max(240).optional(),
}).strict();

/**
 * Separates passenger verification (`passenger_verified`) from trip start (`trip_started`),
 * strictly scoped to the driver's active assignment token (blocks unrelated bookings).
 */
export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;
  const parsed = await parseJsonBody(request, schema);
  if (!parsed.ok) return parsed.response;

  const { token } = await context.params;
  const assignment = await activeAssignmentForToken(token);
  if (!assignment) {
    return apiError("UNAUTHORIZED", "Driver assignment link is invalid, expired, or revoked.", 401, { request });
  }
  // Critical Scenario #13: External driver token can NEVER act on an unrelated booking.
  if (assignment.bookingReference !== parsed.data.bookingReference.toUpperCase()) {
    return apiError("FORBIDDEN", "This driver link is not authorized for the requested booking.", 403, { request });
  }
  if (!["assigned", "going_to_standby", "standby", "passenger_verified"].includes(assignment.currentStatus)) {
    return apiError("INVALID_STATE", `Passenger verification cannot be recorded from status '${assignment.currentStatus}'.`, 409, { request });
  }

  const now = new Date().toISOString();
  const verificationId = crypto.randomUUID();
  const db = env.DB as SecurityDatabase;
  await db.batch([
    db
      .prepare(
        `INSERT INTO passenger_verifications(id,booking_reference,assignment_id,driver_id,result,attempt_number,actor,reason,created_at)
         VALUES(?,?,?,?, 'verified', 1, 'driver', ?, ?)`,
      )
      .bind(verificationId, assignment.bookingReference, assignment.id, assignment.driverId, parsed.data.verificationMethod, now),
    db
      .prepare(
        `UPDATE booking_assignments
         SET current_status = 'passenger_verified', passenger_verified_at = ?, passenger_verification_method = ?, updated_at = ?
         WHERE id = ? AND revoked_at IS NULL`,
      )
      .bind(now, parsed.data.verificationMethod, now, assignment.id),
    db
      .prepare(
        `UPDATE booking_legs
         SET operational_status = 'passenger_verified', updated_at = ?
         WHERE booking_reference = ? AND assigned_driver_id = ?`,
      )
      .bind(now, assignment.bookingReference, assignment.driverId),
  ]);

  await writeAuditLog(
    {
      actorType: "driver",
      actorId: assignment.driverId,
      action: "trip.passenger_verified",
      entityType: "booking",
      entityId: assignment.bookingReference,
      after: { assignmentId: assignment.id, method: parsed.data.verificationMethod },
      now,
    },
    db,
  ).catch(() => undefined);

  return apiOk(
    {
      verificationId,
      bookingReference: assignment.bookingReference,
      status: "passenger_verified",
      verifiedAt: now,
    },
    { request },
  );
}
