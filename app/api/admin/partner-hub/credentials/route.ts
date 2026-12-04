import { NextResponse } from "next/server";
import { getWaydidiAdmin } from "@/lib/admin";
import { adminSetPartnerCredentials, listAdminPartnersWithCredentials } from "@/lib/partner-hub-auth";
import { adminSetPartnerCredentialsSchema } from "@/lib/partner-hub-auth-rules";
import { NO_STORE_HEADERS, formatZodError } from "@/lib/partner-hub-rules";
import { isJsonRequest, sameOrigin } from "@/lib/security";

function isAuthorizedRole(role: string): boolean {
  return role === "owner" || role === "operations";
}

/**
 * Staff endpoint to inspect Partner Hub accounts and credential status (never returns password hashes).
 */
export async function GET() {
  const admin = await getWaydidiAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401, headers: NO_STORE_HEADERS });
  }
  if (!isAuthorizedRole(admin.role)) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403, headers: NO_STORE_HEADERS });
  }

  const partners = await listAdminPartnersWithCredentials();
  return NextResponse.json({ partners }, { headers: NO_STORE_HEADERS });
}

/**
 * Staff endpoint to issue/reset a Business Partner's Partner ID, password, or approval status.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json({ error: "Request blocked." }, { status: 403, headers: NO_STORE_HEADERS });
  }

  const admin = await getWaydidiAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401, headers: NO_STORE_HEADERS });
  }
  if (!isAuthorizedRole(admin.role)) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403, headers: NO_STORE_HEADERS });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = adminSetPartnerCredentialsSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400, headers: NO_STORE_HEADERS });
  }

  const result = await adminSetPartnerCredentials(admin.id, parsed.data);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status, headers: NO_STORE_HEADERS });
  }

  return NextResponse.json(result, { headers: NO_STORE_HEADERS });
}
