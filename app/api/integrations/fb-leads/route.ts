import { readIngest } from "@/lib/fb-leads-rules";
import { collectorAuthorized, fbLeadsOn, queueLeads } from "@/lib/telegram/fb-leads";

// Collectors (email forward, browser extension) send Facebook group posts here:
// POST {"posts":[{"url":"https://www.facebook.com/groups/<g>/posts/<p>/","text":"…","groupName":"…","images":[...]}]}
// with "Authorization: Bearer <FB_LEADS_INGEST_TOKEN>". Posts are only queued; the cron drafts and sends them.
// Not found while FB_LEADS_ENABLED is off. Post text and images are never logged.
const MAX_INGEST_BYTES = 1_600_000;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (!fbLeadsOn()) return new Response("Not found", { status: 404 });
  if (!collectorAuthorized(request)) return json({ error: "Unauthorized" }, 401);
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_INGEST_BYTES) return json({ error: "Too large." }, 413);
  const raw = await request.text();
  if (raw.length > MAX_INGEST_BYTES || new TextEncoder().encode(raw).length > MAX_INGEST_BYTES) return json({ error: "Too large." }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json({ error: "Invalid JSON." }, 400); }
  const read = readIngest(body);
  if ("error" in read) return json({ error: read.error }, 400);
  try {
    const { accepted, duplicates, skipped } = await queueLeads(read.posts);
    return json({ accepted, duplicates, skipped, rejected: read.rejected });
  } catch (error) {
    console.error("fb leads ingest failed", error instanceof Error ? error.message : "unknown");
    return json({ error: "Please retry." }, 503);
  }
}
