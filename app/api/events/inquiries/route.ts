import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { getWaydidiAdmin } from "@/lib/admin";
import { overRateLimit } from "@/lib/customer-auth";
import {
  createEventFleetInquiry,
  eventFleetInquirySchema,
  listEventFleetInquiries,
} from "@/lib/modules/corporate";
import { isJsonRequest, sameOrigin } from "@/lib/security";
import { sendCard, telegramConfigured } from "@/lib/telegram/client";
import type { SecurityDatabase } from "@/lib/worker-db";

const escHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const EVENT_TYPE_LABELS: Record<string, string> = {
  conference: "Conference / Summit",
  roadshow: "Executive Roadshow",
  wedding: "Destination Wedding",
  diplomatic: "Diplomatic Delegation",
  other: "Group Event",
};

/** Owner, operations & finance list of event fleet inquiries. */
export async function GET() {
  const admin = await getWaydidiAdmin();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (admin.role !== "owner" && admin.role !== "operations" && admin.role !== "finance") {
    return NextResponse.json(
      { ok: false, error: "Operations, finance, or owner access required." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const inquiries = await listEventFleetInquiries(env.DB as SecurityDatabase, 100);
  return NextResponse.json(
    { ok: true, inquiries },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

/** Public multi-vehicle group event fleet intake submission from /events. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return NextResponse.json(
      { ok: false, error: "Cross-site request blocked." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!isJsonRequest(request)) {
    return NextResponse.json(
      { ok: false, error: "JSON content type is required." },
      { status: 415, headers: { "Cache-Control": "no-store" } },
    );
  }

  const salt = (env as Record<string, string | undefined>).RATE_LIMIT_SALT ?? "waydidi";
  if (await overRateLimit(request, "event-fleet-inquiry", 5, 60, salt)) {
    return NextResponse.json(
      { ok: false, error: "Too many fleet inquiries from this connection. Please wait and try again." },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = eventFleetInquirySchema.safeParse(rawBody);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "");
      if (key && key !== "hp" && !(key in fieldErrors)) {
        fieldErrors[key] = issue.message;
      }
    }
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Please review your event fleet request.",
        fieldErrors,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const inquiry = await createEventFleetInquiry(
      env.DB as SecurityDatabase,
      parsed.data,
    );

    if (telegramConfigured()) {
      const mix = inquiry.vehicleMix;
      const mixParts = [
        mix.sedans ? `${mix.sedans} Sedan` : "",
        mix.suvs ? `${mix.suvs} SUV` : "",
        mix.commuters ? `${mix.commuters} Commuter` : "",
        mix.alphards ? `${mix.alphards} Alphard` : "",
      ].filter(Boolean);

      await sendCard(
        [
          "New Waydidi Event Fleet Inquiry",
          "",
          `Ref: ${escHtml(inquiry.id)}`,
          `Event: ${escHtml(inquiry.eventName)} (${escHtml(EVENT_TYPE_LABELS[inquiry.eventType] ?? inquiry.eventType)})`,
          `Venue/City: ${escHtml(inquiry.venueCity)}`,
          `Dates: ${escHtml(inquiry.startDate)} → ${escHtml(inquiry.endDate)}`,
          `Fleet (${inquiry.vehicleCount} vehicles): ${escHtml(mixParts.join(" · "))}`,
          `Coordinator: ${escHtml(inquiry.contactName)}`,
          `Email: ${escHtml(inquiry.contactEmail)}`,
          `Phone: ${escHtml(inquiry.contactPhone)}`,
          ...(inquiry.manifestNotes ? ["", escHtml(inquiry.manifestNotes.slice(0, 400))] : []),
        ].join("\n"),
      ).catch(() => undefined);
    }

    return NextResponse.json(
      { ok: true, inquiry },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Could not submit your event fleet request. Please try again shortly." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
