import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { getWaydidiAdmin } from "@/lib/admin";
import {
  buildMonthlyCorporateInvoiceSummary,
  extractBearerToken,
  formatMonthlyCorporateInvoiceCsv,
  invoiceQuerySchema,
  verifyConstantTimeToken,
} from "@/lib/modules/corporate";
import type { SecurityDatabase } from "@/lib/worker-db";

/**
 * Owner / Finance consolidated monthly Thai VAT invoice export (JSON or formula-escaped CSV).
 * Query parameters:
 *   - month=YYYY-MM (required)
 *   - company=<company name, 13-digit Thai Tax ID, or cost center> (optional)
 *   - format=json|csv (optional, default json)
 */
export async function GET(request: Request) {
  const admin = await getWaydidiAdmin();
  if (admin) {
    if (admin.role !== "owner" && admin.role !== "finance") {
      return NextResponse.json(
        { ok: false, error: "Owner or finance access required." },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
  } else {
    const bearer = extractBearerToken(request.headers.get("authorization"));
    const configuredToken = (env as Record<string, string | undefined>).CORPORATE_INVOICE_API_TOKEN;
    if (!verifyConstantTimeToken(bearer, configuredToken)) {
      return NextResponse.json(
        { ok: false, error: "Unauthorized" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }
  }

  const url = new URL(request.url);
  const rawFormat = (url.searchParams.get("format") ?? "json").trim().toLowerCase();
  const parsed = invoiceQuerySchema.safeParse({
    month: url.searchParams.get("month") ?? "",
    company: url.searchParams.get("company") ?? "",
    format: rawFormat,
  });

  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid invoice query parameters.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const summary = await buildMonthlyCorporateInvoiceSummary(
      env.DB as SecurityDatabase,
      {
        month: parsed.data.month,
        company: parsed.data.company,
      },
    );

    if (parsed.data.format === "csv") {
      const csv = formatMonthlyCorporateInvoiceCsv(summary);
      const safeFilename = `waydidi-corporate-vat-${parsed.data.month}.csv`;
      return new Response(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${safeFilename}"`,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    return NextResponse.json(
      { ok: true, invoice: summary },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Could not generate monthly VAT invoice summary." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
