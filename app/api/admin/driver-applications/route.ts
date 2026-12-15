import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { driverApplications } from "@/db/schema";
import { getWaydidiAdmin } from "@/lib/admin";
import { formatDriverApplicationRef } from "@/lib/driver-application-ref";
import { sendDriverApplicationStatusEmail } from "@/lib/email";
import { isJsonRequest, sameOrigin } from "@/lib/security";

const STATUSES = ["new", "reviewed", "approved", "declined"] as const;
type ApplicationStatus = (typeof STATUSES)[number];

// Change an application's review status and optionally send an approval/decline status email.
export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Cross-site request blocked." }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "Unsupported request." }, { status: 415 });
  if (!(await getWaydidiAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const input = await request.json().catch(() => null) as { id?: unknown; status?: unknown; notifyApplicant?: unknown } | null;
  const id = typeof input?.id === "string" ? input.id : "";
  const status = typeof input?.status === "string" && (STATUSES as readonly string[]).includes(input.status)
    ? (input.status as ApplicationStatus)
    : null;
  if (!id || !status) return NextResponse.json({ error: "Choose a valid status." }, { status: 400 });
  const notifyApplicant = input?.notifyApplicant !== false;

  const db = getDb();
  const [existing] = await db
    .select({
      id: driverApplications.id,
      fullName: driverApplications.fullName,
      email: driverApplications.email,
      city: driverApplications.city,
      applicantType: driverApplications.applicantType,
      status: driverApplications.status,
    })
    .from(driverApplications)
    .where(eq(driverApplications.id, id))
    .limit(1);
  if (!existing) return NextResponse.json({ error: "Application not found." }, { status: 404 });

  await db.update(driverApplications).set({ status }).where(eq(driverApplications.id, id));
  const reference = formatDriverApplicationRef(existing.id);

  let emailSent = false;
  if (notifyApplicant && status !== existing.status && (status === "approved" || status === "declined")) {
    const delivery = await sendDriverApplicationStatusEmail({
      id: existing.id,
      reference,
      to: existing.email,
      fullName: existing.fullName,
      city: existing.city,
      applicantType: existing.applicantType,
      status,
    }).catch(() => null);
    emailSent = delivery?.status === "sent";
  }

  return NextResponse.json(
    { ok: true, reference, emailSent },
    { headers: { "Cache-Control": "no-store" } },
  );
}
