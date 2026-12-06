import { isSupportedExportBank } from "@/lib/modules/finance/bank-csv";
import { exportPayoutBatchCsv } from "@/lib/modules/finance/double-entry";
import { apiError, requireStaffRoleV1 } from "@/lib/modules/shared/api";

export async function GET(request: Request) {
  const auth = await requireStaffRoleV1(request, ["owner", "finance"]);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const batchId = url.searchParams.get("batch_id")?.trim() ?? "";
  const bank = (url.searchParams.get("bank")?.trim() ?? "").toUpperCase();
  const utf8Bom = url.searchParams.get("bom") === "1";

  if (!batchId || batchId.length > 80 || !/^[A-Za-z0-9_-]+$/.test(batchId)) {
    return apiError("VALIDATION_ERROR", "Query parameter batch_id is required.", 400, { request });
  }
  if (!isSupportedExportBank(bank)) {
    return apiError("VALIDATION_ERROR", "Query parameter bank must be one of KBANK, KTB, or BAY.", 400, { request });
  }

  const res = await exportPayoutBatchCsv({
    batchId,
    bank,
    actorId: auth.staff.id,
    actorRole: auth.staff.role,
    ipHash: auth.ipHash,
    utf8Bom,
  });
  if (!res.ok) return apiError(res.code, res.message, res.status, { request });

  return new Response(res.csv, {
    status: 200,
    headers: {
      "Content-Type": res.contentType,
      "Content-Disposition": `attachment; filename="${res.filename}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
