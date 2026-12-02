import { listAuditLogs, listSensitiveAccess } from "@/lib/modules/audit";
import { listOwnerLoginHistory } from "@/lib/modules/identity/owner-security";
import { apiOk, parseCursorLimit, requireOwnerV1 } from "@/lib/modules/shared/api";

export async function GET(request: Request) {
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const url = new URL(request.url);
  const { limit, cursor } = parseCursorLimit(url, 50, 100);
  const action = url.searchParams.get("action")?.trim() || null;
  const entityType = url.searchParams.get("entityType")?.trim() || null;
  const [audit, sensitiveAccess, loginHistory] = await Promise.all([
    listAuditLogs({ limit, cursor, action, entityType }),
    cursor ? Promise.resolve([]) : listSensitiveAccess(30),
    cursor ? Promise.resolve([]) : listOwnerLoginHistory(auth.owner.id, 30),
  ]);
  return apiOk(
    {
      items: audit.items,
      sensitiveAccess,
      loginHistory,
    },
    { request, nextCursor: audit.nextCursor },
  );
}
