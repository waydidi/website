import { getDriverPayablesSummary } from "@/lib/modules/finance/double-entry";
import { apiOk, requireStaffRoleV1 } from "@/lib/modules/shared/api";

export async function GET(request: Request) {
  const auth = await requireStaffRoleV1(request, ["owner", "finance"]);
  if (!auth.ok) return auth.response;
  const summary = await getDriverPayablesSummary();
  return apiOk(summary, { request });
}
