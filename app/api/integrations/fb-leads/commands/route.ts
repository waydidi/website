import { REMOTE_CMD_BODY_MAX, readRemoteCommandRequest } from "@/lib/fb-leads-rules";
import { collectorAuthorized, fbLeadsOn, remoteCommandApi } from "@/lib/telegram/fb-leads";

// Dedicated Telegram remote-control API for the Waydidi Facebook Leads Chrome extension.
// Works whenever FB_LEADS_ENABLED=true (even when FB_LEADS_REPLY_QUEUE_ENABLED is off, so /collect stays available).
// Auth: Authorization: Bearer <FB_LEADS_INGEST_TOKEN>. Never logs tokens or raw payloads.
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (!fbLeadsOn()) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!collectorAuthorized(request)) return json({ error: "Unauthorized" }, 401);
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > REMOTE_CMD_BODY_MAX) return json({ error: "Too large." }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }
  const req = readRemoteCommandRequest(body);
  if ("error" in req) return json({ error: req.error }, 400);
  try {
    const answer = await remoteCommandApi(req);
    return json(answer, "error" in answer ? (answer.error === "not_found" ? 404 : 409) : 200);
  } catch (error) {
    console.error("fb leads remote commands failed", error instanceof Error ? error.message : "unknown");
    return json({ error: "Please retry." }, 503);
  }
}
