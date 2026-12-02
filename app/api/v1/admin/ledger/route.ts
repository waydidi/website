import { getLedgerSummary } from "@/lib/modules/finance/ledger";
import { apiOk, requireOwnerV1 } from "@/lib/modules/shared/api";

export async function GET(request: Request) {
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const summary = await getLedgerSummary();
  return apiOk(summary, { request });
}
