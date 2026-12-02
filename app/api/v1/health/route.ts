import { env } from "cloudflare:workers";
import { apiOk } from "@/lib/modules/shared/api";
import type { SecurityDatabase } from "@/lib/worker-db";

export async function GET(request: Request) {
  let dbOk = false;
  try {
    const row = await (env.DB as SecurityDatabase).prepare("SELECT 1 AS ok").first<{ ok: number }>();
    dbOk = row?.ok === 1;
  } catch {
    dbOk = false;
  }
  return apiOk(
    {
      version: "v1",
      status: dbOk ? "ok" : "degraded",
      database: dbOk ? "connected" : "unavailable",
      storage: (env as unknown as Record<string, unknown>).BUCKET ? "r2" : "d1_fallback",
      timestamp: new Date().toISOString(),
    },
    { request, status: dbOk ? 200 : 503 },
  );
}
