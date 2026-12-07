import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { getWaydidiAdmin } from "@/lib/admin";
import { overRateLimit } from "@/lib/customer-auth";
import {
  corporateInquirySchema,
  createCorporateAccountInquiry,
  listCorporateAccounts,
} from "@/lib/modules/corporate";
import { isJsonRequest, sameOrigin } from "@/lib/security";
import { sendCard, telegramConfigured } from "@/lib/telegram/client";
import type { SecurityDatabase } from "@/lib/worker-db";

const escHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Owner & finance view of corporate onboarding applications. */
export async function GET() {
  const admin = await getWaydidiAdmin();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (admin.role !== "owner" && admin.role !== "finance") {
    return NextResponse.json(
      { ok: false, error: "Owner or finance access required." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const accounts = await listCorporateAccounts(env.DB as SecurityDatabase, 100);
  return NextResponse.json(
    { ok: true, accounts },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

/** Public corporate onboarding form submission from /corporate. */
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
  if (await overRateLimit(request, "corporate-inquiry", 5, 60, salt)) {
    return NextResponse.json(
      { ok: false, error: "Too many corporate applications from this connection. Please wait and try again." },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = corporateInquirySchema.safeParse(rawBody);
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
        error: parsed.error.issues[0]?.message ?? "Please check the corporate application form.",
        fieldErrors,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const inquiry = await createCorporateAccountInquiry(
      env.DB as SecurityDatabase,
      parsed.data,
    );

    if (telegramConfigured()) {
      await sendCard(
        [
          "New Waydidi Corporate Account Inquiry",
          "",
          `Ref: ${escHtml(inquiry.id)}`,
          `Company: ${escHtml(inquiry.companyName)}`,
          `Thai Tax ID: ${escHtml(inquiry.taxId)}`,
          `Contact: ${escHtml(inquiry.contactName)}`,
          `Email: ${escHtml(inquiry.contactEmail)}`,
          `Phone: ${escHtml(inquiry.contactPhone)}`,
          `Est. Rides/Mo: ${escHtml(inquiry.monthlyRidesEstimate)}`,
          `Billing Cycle: ${escHtml(inquiry.billingCycle)}`,
        ].join("\n"),
      ).catch(() => undefined);
    }

    return NextResponse.json(
      { ok: true, inquiry },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Could not save your corporate inquiry. Please try again shortly." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
