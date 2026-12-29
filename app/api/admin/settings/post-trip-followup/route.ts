import { NextResponse } from "next/server";
import { getWaydidiAdmin } from "@/lib/admin";
import {
  getPostTripFollowupStats,
  previewFollowupEmail,
  sendManualFollowupNow,
  setPostTripFollowupEnabled,
} from "@/lib/post-trip-followup";
import { isJsonRequest, sameOrigin } from "@/lib/security";

const headers = { "Cache-Control": "no-store" };

const ownerOnly = (signedIn: boolean) =>
  NextResponse.json(
    {
      error: "Only the owner can view or manage the post-trip review loop.",
      code: signedIn ? "OWNER_REQUIRED" : "SIGN_IN_REQUIRED",
    },
    { status: 403, headers },
  );

export async function GET() {
  const staff = await getWaydidiAdmin();
  if (staff?.role !== "owner") return ownerOnly(Boolean(staff));
  const data = await getPostTripFollowupStats();
  return NextResponse.json(data, { headers });
}

export async function POST(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json({ error: "Request blocked" }, { status: 403, headers });
  }
  const staff = await getWaydidiAdmin();
  if (staff?.role !== "owner") return ownerOnly(Boolean(staff));

  const body = (await request.json().catch(() => null)) as {
    action?: string;
    on?: boolean;
    bookingReference?: string;
  } | null;

  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "Choose a valid action." }, { status: 400, headers });
  }

  if (body.action === "toggle") {
    if (typeof body.on !== "boolean") {
      return NextResponse.json({ error: "Choose on or off." }, { status: 400, headers });
    }
    const updated = await setPostTripFollowupEnabled(body.on, staff.displayName);
    return NextResponse.json(updated, { headers });
  }

  if (body.action === "preview") {
    if (typeof body.bookingReference !== "string" || !body.bookingReference.trim()) {
      return NextResponse.json({ error: "Enter a booking reference." }, { status: 400, headers });
    }
    const preview = await previewFollowupEmail(body.bookingReference);
    if (!preview.ok) {
      return NextResponse.json({ error: preview.error }, { status: preview.status, headers });
    }
    return NextResponse.json(
      {
        bookingReference: preview.bookingReference,
        subject: preview.subject,
        reviewPath: preview.reviewPath,
        referralCodePreview: preview.referralCodePreview,
        htmlPreview: preview.htmlPreview,
      },
      { headers },
    );
  }

  if (body.action === "send_now") {
    if (typeof body.bookingReference !== "string" || !body.bookingReference.trim()) {
      return NextResponse.json({ error: "Enter a booking reference." }, { status: 400, headers });
    }
    const result = await sendManualFollowupNow(body.bookingReference, staff.email || staff.displayName);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.status, headers },
      );
    }
    return NextResponse.json(
      {
        ok: true,
        bookingReference: result.bookingReference,
        referralCode: result.referralCode,
        referralKind: result.referralKind,
      },
      { headers },
    );
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400, headers });
}
