import { NextResponse } from "next/server";
import { requirePartnerSession, toPartnerSettingsDto } from "@/lib/partner-hub";
import { NO_STORE_HEADERS } from "@/lib/partner-hub-rules";
import { isJsonRequest, sameOrigin } from "@/lib/security";

/**
 * Partner Hub "Setting" read endpoint.
 * Returns the admin-managed partner profile fields: Name, Address, Phone number, Category.
 */
export async function GET(request: Request) {
  const auth = await requirePartnerSession(request);
  if (!auth.ok) return auth.response;

  return NextResponse.json(toPartnerSettingsDto(auth.partner), { headers: NO_STORE_HEADERS });
}

/**
 * Partner profile details (Name, Address, Phone number, Category) are fixed by Waydidi admin.
 * Direct partner self-edits are rejected server-side.
 */
export async function PATCH(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json({ error: "Request blocked" }, { status: 403, headers: NO_STORE_HEADERS });
  }

  const auth = await requirePartnerSession(request);
  if (!auth.ok) return auth.response;

  return NextResponse.json(
    { error: "Partner profile details are fixed by Waydidi admin." },
    { status: 403, headers: NO_STORE_HEADERS },
  );
}
