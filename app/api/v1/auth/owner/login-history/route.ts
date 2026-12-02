import { listOwnerLoginHistory } from "@/lib/modules/identity/owner-security";
import { apiOk, parseCursorLimit, requireOwnerV1 } from "@/lib/modules/shared/api";

export async function GET(request: Request) {
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const { limit } = parseCursorLimit(new URL(request.url), 50, 100);
  const items = await listOwnerLoginHistory(auth.owner.id, limit);
  return apiOk({ items }, { request });
}
