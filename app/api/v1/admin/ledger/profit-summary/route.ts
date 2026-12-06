import { getProfitSummary } from "@/lib/modules/finance/double-entry";
import { apiError, apiOk, requireStaffRoleV1 } from "@/lib/modules/shared/api";

function parseIsoParam(raw: string | null): { ok: true; value: string | null } | { ok: false } {
  if (!raw || !raw.trim()) return { ok: true, value: null };
  const trimmed = raw.trim();
  const parsed = Date.parse(trimmed);
  if (!Number.isFinite(parsed)) return { ok: false };
  return { ok: true, value: new Date(parsed).toISOString() };
}

export async function GET(request: Request) {
  const auth = await requireStaffRoleV1(request, ["owner", "finance"]);
  if (!auth.ok) return auth.response;
  const url = new URL(request.url);
  const from = parseIsoParam(url.searchParams.get("from"));
  const to = parseIsoParam(url.searchParams.get("to"));
  if (!from.ok || !to.ok) {
    return apiError("VALIDATION_ERROR", "Invalid ISO date for from/to query parameter.", 400, { request });
  }
  if (from.value && to.value && from.value > to.value) {
    return apiError("VALIDATION_ERROR", "from must be before or equal to to.", 400, { request });
  }
  const summary = await getProfitSummary({ from: from.value, to: to.value });
  return apiOk(summary, { request });
}
