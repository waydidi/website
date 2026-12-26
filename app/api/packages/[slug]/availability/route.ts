import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { overRateLimit } from "@/lib/customer-auth";
import { packageBySlug, packageMonthAvailability, PackageSelectionError } from "@/lib/packages";

const NO_STORE = { "Cache-Control": "no-store" } as const;

// Customer (read-only): monthly bookable dates, start times, and closure reasons for a published package.
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  if (await overRateLimit(request, "package-availability", 60, 15, env.RATE_LIMIT_SALT ?? "waydidi")) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a few minutes." },
      { status: 429, headers: NO_STORE },
    );
  }
  const { slug } = await params;
  const pkg = await packageBySlug(slug, true);
  if (!pkg) {
    return NextResponse.json({ error: "This trip isn't available." }, { status: 404, headers: NO_STORE });
  }
  const url = new URL(request.url);
  const month = url.searchParams.get("month")?.trim() ?? "";
  const variantId = url.searchParams.get("variantId")?.trim() || undefined;
  try {
    const availability = await packageMonthAvailability(pkg, month, variantId);
    return NextResponse.json(availability, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof PackageSelectionError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status, headers: NO_STORE },
      );
    }
    console.error("package availability failed", error);
    return NextResponse.json(
      { error: "Could not load availability right now. Please try again." },
      { status: 503, headers: NO_STORE },
    );
  }
}
