import { NextResponse } from "next/server";
import { z } from "zod";
import { getWaydidiAdmin } from "@/lib/admin";
import { backfillAttractionsChunk, getBulkOverview, importCustomChunk, importStarterChunk } from "@/lib/attractions-bulk";
import { MAX_BULK_CHUNK } from "@/lib/attractions-bulk-rules";
import { PLACE_AREAS } from "@/lib/place-taxonomy";
import { isJsonRequest, sameOrigin } from "@/lib/security";

const noStore = { "Cache-Control": "no-store" };

const bulkBodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("import_starter"),
    keys: z.array(z.string().trim().min(1).max(80)).min(1).max(MAX_BULK_CHUNK),
    enrichWithGoogle: z.boolean().optional().default(true),
  }),
  z.object({
    action: z.literal("import_custom"),
    area: z.enum(PLACE_AREAS),
    names: z.array(z.string().trim().min(1).max(160)).min(1).max(MAX_BULK_CHUNK),
    enrichWithGoogle: z.boolean().optional().default(true),
  }),
  z.object({
    action: z.literal("backfill"),
    ids: z.array(z.string().trim().min(1).max(80)).min(1).max(MAX_BULK_CHUNK),
  }),
]);

// Admin: 14-city starter catalog status + missing location/hours backfill summary.
export async function GET() {
  if (!(await getWaydidiAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await getBulkOverview(), { headers: noStore });
}

// Admin: chunked starter import, custom paste import, or missing-field backfill (max 8 items per request).
export async function POST(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) return NextResponse.json({ error: "Request blocked" }, { status: 403 });
  if (!(await getWaydidiAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = bulkBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json({ error: `${issue?.path?.join(".") || "Request"}: ${issue?.message ?? "check the bulk request."}` }, { status: 400 });
  }

  const body = parsed.data;
  if (body.action === "import_starter") {
    const result = await importStarterChunk({ keys: body.keys, enrichWithGoogle: body.enrichWithGoogle });
    return NextResponse.json(result, { headers: noStore });
  }
  if (body.action === "import_custom") {
    const result = await importCustomChunk({ area: body.area, names: body.names, enrichWithGoogle: body.enrichWithGoogle });
    return NextResponse.json(result, { headers: noStore });
  }
  const result = await backfillAttractionsChunk({ ids: body.ids });
  return NextResponse.json(result, { headers: noStore });
}
