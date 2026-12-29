import { and,eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookingAssignments, bookings } from "@/db/schema";
import { getWaydidiAdmin, verifyAdminKey } from "@/lib/admin";
import { ensureReliabilityTables, reliabilityDb } from "@/lib/telegram/reliability-db";
import { isJsonRequest, sameOrigin } from "@/lib/security";
import { RETIRED_VEHICLE_NAMES, VEHICLES, resolveStoredVehicleId, vehicleFitsForEdit, type VehicleId } from "@/lib/vehicles";
import { detailsChanged, parseDetails, storedReturnRoute } from "@/lib/booking-edit";

export async function DELETE(request: Request, context: { params: Promise<{ reference: string }> }) {
  const admin = await getWaydidiAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!sameOrigin(request) || !isJsonRequest(request)) return NextResponse.json({ error: "Request blocked" }, { status: 403 });
  // Deleting needs the admin password again, even with a signed-in session.
  const { password } = await request.json().catch(() => ({})) as { password?: string };
  if (!password || !(await verifyAdminKey(password))) return NextResponse.json({ error: "Incorrect admin password." }, { status: 403 });
  await ensureReliabilityTables();
  const { reference } = await context.params;
  const [booking] = await getDb().select().from(bookings).where(eq(bookings.reference, reference)).limit(1);
  if (!booking) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  if (booking.status === "binned") return NextResponse.json({ error: "Booking is already in the bin." }, { status: 409 });
  const now = new Date();
  const purgeAfter = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
  await getDb().batch([
    getDb().update(bookings).set({ status: "binned", binPreviousStatus: booking.status, binnedAt: now.toISOString(), purgeAfter, binnedBy: admin.email, updatedAt: now.toISOString() }).where(eq(bookings.reference, reference)),
    getDb().update(bookingAssignments).set({ revokedAt: now.toISOString(), updatedAt: now.toISOString() }).where(eq(bookingAssignments.bookingReference, reference)),
  ]);
  await import("@/lib/affiliates").then((m) => m.syncAffiliateCommissionOnBookingChange(reference, { status: "binned", reason: `Binned by ${admin.email}` })).catch(() => undefined);
  if (booking.status !== "cancelled") await import("@/lib/telegram/booking-changes").then((m) => m.notifyAdminBinned(reference, admin.email)).catch(() => undefined);
  return NextResponse.json({ ok: true, purgeAfter });
}

export async function POST(request: Request, context: { params: Promise<{ reference: string }> }) {
  const admin = await getWaydidiAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!sameOrigin(request) || !isJsonRequest(request)) return NextResponse.json({ error: "Request blocked" }, { status: 403 });
  await ensureReliabilityTables();
  const { reference } = await context.params;
  const input = await request.json().catch(() => null) as { action?: string } | null;
  if (input?.action !== "restore") return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  const [booking] = await getDb().select().from(bookings).where(eq(bookings.reference, reference)).limit(1);
  const archived=await reliabilityDb().prepare("SELECT 1 x FROM booking_archives WHERE booking_reference=?").bind(reference).first();
  if (archived) return NextResponse.json({error:"This booking has been archived; its financial records are retained."},{status:409});
  if (!booking || booking.status !== "binned") return NextResponse.json({ error: "Booking is not in the bin." }, { status: 404 });
  const restoredStatus = booking.binPreviousStatus || "confirmed";
  await getDb().update(bookings).set({ status: restoredStatus, binnedAt: null, purgeAfter: null, binnedBy: null, binPreviousStatus: null, updatedAt: new Date().toISOString() }).where(eq(bookings.reference, reference));
  if (restoredStatus !== "cancelled") {
    await import("@/lib/affiliates")
      .then((m) => m.syncAffiliateCommissionOnBookingChange(reference, { status: restoredStatus, restoreUnpaid: true }))
      .catch(() => undefined);
    await import("@/lib/telegram/booking-changes").then((m) => m.notifyAdminRestored(reference, admin.email)).catch(() => undefined);
  }
  return NextResponse.json({ ok: true });
}

// Admin: change the trip details (date, time, return, car class, passengers, luggage).
// The price is not recalculated. A driver who already has the job gets an updated job post.
export async function PATCH(request: Request, context: { params: Promise<{ reference: string }> }) {
  const admin = await getWaydidiAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!sameOrigin(request) || !isJsonRequest(request)) return NextResponse.json({ error: "Request blocked" }, { status: 403 });
  const { reference } = await context.params;
  const [booking] = await getDb().select().from(bookings).where(eq(bookings.reference, reference)).limit(1);
  if (!booking || booking.status === "binned") return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  if (booking.status === "cancelled") return NextResponse.json({ error: "Cancelled bookings can't be changed." }, { status: 409 });
  const input = await request.json().catch(() => ({})) as Record<string, unknown>;
  const date = /^\d{4}-\d{2}-\d{2}$/;
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  const pickupDate = String(input.pickupDate ?? ""), pickupTime = String(input.pickupTime ?? "");
  if (!date.test(pickupDate) || !time.test(pickupTime)) return NextResponse.json({ error: "Choose a valid pickup date and time." }, { status: 400 });
  // From / To (a by-the-hour booking has no drop-off to change).
  const pickup = input.pickup === undefined ? booking.pickup : String(input.pickup).trim();
  const dropoff = input.dropoff === undefined || booking.serviceType === "hourly" ? booking.dropoff : String(input.dropoff).trim();
  if (pickup.length < 2 || pickup.length > 200 || dropoff.length > 200 || (booking.serviceType !== "hourly" && dropoff.length < 2)) return NextResponse.json({ error: "Enter where the trip starts and ends." }, { status: 400 });
  const vehicle = String(input.vehicle ?? "");
  // A retired class (Comfort BMW) can only be kept as-is on a booking that already has it (id or display name).
  const storedVehicleId = resolveStoredVehicleId(booking.vehicle) ?? booking.vehicle;
  const retiredKept = vehicle === storedVehicleId && Object.hasOwn(RETIRED_VEHICLE_NAMES, vehicle);
  if (!Object.hasOwn(VEHICLES, vehicle) && !retiredKept) return NextResponse.json({ error: "Choose a car class." }, { status: 400 });
  const passengers = Number(input.passengers), luggage = Number(input.luggage);
  if (!Number.isInteger(passengers) || passengers < 1 || passengers > 30 || !Number.isInteger(luggage) || luggage < 0 || luggage > 40) return NextResponse.json({ error: "Enter the number of passengers and bags." }, { status: 400 });
  if (!vehicleFitsForEdit(vehicle, passengers, luggage, booking)) {
    const limit = Object.hasOwn(VEHICLES, vehicle) ? VEHICLES[vehicle as VehicleId] : null;
    return NextResponse.json({ error: limit ? `The ${limit.name} carries up to ${limit.passengers} passengers and ${limit.bags} bags.` : `The ${RETIRED_VEHICLE_NAMES[vehicle]} can't carry more than the original booking.` }, { status: 400 });
  }
  let returnDate = booking.returnDate, returnTime = booking.returnTime;
  if (booking.returnDate) {
    returnDate = String(input.returnDate ?? ""); returnTime = String(input.returnTime ?? "");
    if (!date.test(returnDate) || !time.test(returnTime)) return NextResponse.json({ error: "Choose a valid return date and time." }, { status: 400 });
    if (`${returnDate}T${returnTime}` <= `${pickupDate}T${pickupTime}`) return NextResponse.json({ error: "The return must be after the pickup." }, { status: 400 });
  }
  // The second trip's own From / To (sent by the second trip's card): kept empty while it is just the first trip reversed.
  let returnRoute = { returnPickup: booking.returnPickup, returnDropoff: booking.returnDropoff };
  if (booking.returnDate && (input.returnPickup !== undefined || input.returnDropoff !== undefined)) {
    const backFrom = String(input.returnPickup ?? booking.returnPickup ?? booking.dropoff).trim(), backTo = String(input.returnDropoff ?? booking.returnDropoff ?? booking.pickup).trim();
    if (backFrom.length < 2 || backFrom.length > 200 || backTo.length < 2 || backTo.length > 200) return NextResponse.json({ error: "Enter where the second trip starts and ends." }, { status: 400 });
    returnRoute = storedReturnRoute(backFrom, backTo, pickup, dropoff);
  }
  // Customer details and extras (fields left out keep their value; the price doesn't change).
  const details = parseDetails(input, booking);
  if ("error" in details) return NextResponse.json({ error: details.error }, { status: 400 });
  const changed = detailsChanged(details, booking) || booking.pickup !== pickup || booking.dropoff !== dropoff || booking.pickupDate !== pickupDate || booking.pickupTime !== pickupTime || booking.vehicle !== vehicle || booking.passengers !== passengers || booking.luggage !== luggage || booking.returnDate !== returnDate || booking.returnTime !== returnTime || (booking.returnPickup ?? null) !== returnRoute.returnPickup || (booking.returnDropoff ?? null) !== returnRoute.returnDropoff;
  if (!changed) return NextResponse.json({ ok: true, changed: false });
  // A new address drops its old map point (it no longer matches).
  const places = { pickup, dropoff, ...returnRoute, ...(pickup !== booking.pickup ? { pickupLatitude: null, pickupLongitude: null } : {}), ...(dropoff !== booking.dropoff ? { dropoffLatitude: null, dropoffLongitude: null } : {}) };
  await ensureReliabilityTables();
  const changedAt=new Date().toISOString();
  const version=booking.bookingVersion;
  // Claim the observed version first. Derived navigation and the edit commit together.
  const update=getDb().update(bookings).set({...places,...details,pickupDate,pickupTime,vehicle,passengers,luggage,returnDate,returnTime,bookingVersion:version+1,updatedAt:changedAt}).where(and(eq(bookings.reference,reference),eq(bookings.bookingVersion,version),eq(bookings.status,booking.status))).toSQL();
  const owns="EXISTS(SELECT 1 FROM bookings WHERE reference=? AND booking_version=? AND updated_at=?)";
  const [committed]=await reliabilityDb().batch([
    reliabilityDb().prepare(update.sql).bind(...update.params),
    ...(pickup!==booking.pickup || dropoff!==booking.dropoff ? [reliabilityDb().prepare(`UPDATE booking_map_links SET pickup_map_url=CASE WHEN ? THEN NULL ELSE pickup_map_url END,dropoff_map_url=CASE WHEN ? THEN NULL ELSE dropoff_map_url END,updated_at=? WHERE booking_reference=? AND ${owns}`).bind(pickup!==booking.pickup?1:0,dropoff!==booking.dropoff?1:0,changedAt,reference,reference,version+1,changedAt)] : []),
    reliabilityDb().prepare(`UPDATE dispatch_revision SET version=version+1 WHERE id=1 AND ${owns}`).bind(reference,version+1,changedAt),
  ]);
  if (!committed.meta.changes) return NextResponse.json({error:"The booking changed. Refresh and retry."},{status:409});
  console.info("Admin edited booking", { reference, admin: admin.email });
  // The confirmation PDF is made again from the new details (same reference).
  await import("@/lib/confirmation-refresh").then((m) => m.refreshStoredConfirmationPdf(reference)).catch(() => undefined);
  await import("@/lib/telegram/booking-changes").then((m) => m.notifyBookingEdited(reference, admin.displayName || admin.email, "แก้ไขโดยแอดมิน")).catch(() => undefined);
  return NextResponse.json({ ok: true, changed: true });
}
