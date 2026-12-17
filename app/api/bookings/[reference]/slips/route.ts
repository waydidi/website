import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";
import { overRateLimit } from "@/lib/customer-auth";
import { shareIssuedAfterRevoke } from "@/lib/customer-trip-rules";
import { SLIP_MAX_BYTES, sniffSlipImage } from "@/lib/payment-slip-rules";
import { customerSlipView, slipsForBooking, submitSlip } from "@/lib/payment-slips";
import { constantTimeEqual, sameOrigin, sha256 } from "@/lib/security";
import { latestAccessRevoke } from "@/lib/trip-access";

type Params = { params: Promise<{ reference: string }> };
const noStore = { "Cache-Control": "no-store" };

async function authorizeBooking(reference: string, token: string) {
  const [booking] = await getDb().select().from(bookings).where(eq(bookings.reference, reference)).limit(1);
  const tokenHash = token ? await sha256(token) : "";
  const createdAtMs = booking ? Date.parse(booking.createdAt) : NaN;
  if (
    !booking ||
    booking.status === "binned" ||
    !Number.isFinite(createdAtMs) ||
    Date.now() - createdAtMs >= 24 * 3600000 ||
    !shareIssuedAfterRevoke(createdAtMs, await latestAccessRevoke(reference, "owner")) ||
    !token ||
    !constantTimeEqual(tokenHash, booking.accessTokenHash)
  ) {
    return null;
  }
  return booking;
}

export async function GET(request: Request, context: Params) {
  const { reference } = await context.params;
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const booking = await authorizeBooking(reference, token);
  if (!booking) return NextResponse.json({ error: "Booking not found." }, { status: 404, headers: noStore });
  return NextResponse.json({ slips: (await slipsForBooking(booking.reference)).map(customerSlipView) }, { headers: noStore });
}

/** Token-authenticated multipart upload with one `slip` image (JPEG, PNG or WebP, up to 5 MB). */
export async function POST(request: Request, context: Params) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Request blocked" }, { status: 403, headers: noStore });
  if (await overRateLimit(request, "payment-slip", 12, 60, (env as unknown as Record<string, string | undefined>).RATE_LIMIT_SALT ?? "waydidi")) {
    return NextResponse.json({ error: "Too many uploads. Please try again later." }, { status: 429, headers: noStore });
  }
  if (Number(request.headers.get("content-length") ?? 0) > SLIP_MAX_BYTES + 64 * 1024) {
    return NextResponse.json({ error: "The image must be 5 MB or smaller." }, { status: 413, headers: noStore });
  }
  const { reference } = await context.params;
  const form = await request.formData().catch(() => null);
  const rawToken = form?.get("token");
  const token = typeof rawToken === "string" && rawToken ? rawToken : (new URL(request.url).searchParams.get("token") ?? "");
  const booking = await authorizeBooking(reference, token);
  if (!booking) return NextResponse.json({ error: "Booking not found." }, { status: 404, headers: noStore });

  const file = form?.get("slip");
  if (!file || typeof file === "string") return NextResponse.json({ error: "Choose a slip image." }, { status: 400, headers: noStore });
  if (file.size > SLIP_MAX_BYTES) return NextResponse.json({ error: "The image must be 5 MB or smaller." }, { status: 413, headers: noStore });

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > SLIP_MAX_BYTES) return NextResponse.json({ error: "The image must be 5 MB or smaller." }, { status: 413, headers: noStore });
  const mime = sniffSlipImage(bytes);
  if (!mime) return NextResponse.json({ error: "Upload a JPEG, PNG or WebP image of the slip." }, { status: 415, headers: noStore });

  const result = await submitSlip({ reference: booking.reference, customerId: null, bytes, mime });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status, headers: noStore });
  return NextResponse.json({ slip: result.slip }, { headers: noStore });
}
