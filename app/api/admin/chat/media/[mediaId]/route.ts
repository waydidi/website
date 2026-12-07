import { env } from "cloudflare:workers";
import { getWaydidiAdmin } from "@/lib/admin";
import { getFile } from "@/lib/file-store";
import { ensureWave2Tables } from "@/lib/sales-ai/whatsapp-health";

const allowed = (role: string) => ["owner", "support", "operations"].includes(role);
const INLINE_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Admin-only proxy for archived WhatsApp media attachments stored in R2. */
export async function GET(_request: Request, { params }: { params: Promise<{ mediaId: string }> }) {
  const staff = await getWaydidiAdmin();
  if (!staff || !allowed(staff.role)) {
    return Response.json({ error: "Support staff access required." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  const { mediaId } = await params;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(mediaId)) {
    return Response.json({ error: "Invalid media id." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  await ensureWave2Tables();
  const row = (await env.DB.prepare("SELECT file_key, mime_type FROM whatsapp_media WHERE media_id=? LIMIT 1")
    .bind(mediaId)
    .first()) as { file_key: string | null; mime_type: string | null } | null;
  if (!row?.file_key) {
    return Response.json({ error: "Media file not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  let body: ReadableStream | ArrayBuffer | null = null;
  let mime = (row.mime_type ?? "").split(";")[0].trim().toLowerCase() || "application/octet-stream";

  const bucket = (env as unknown as {
    BUCKET?: { get: (key: string) => Promise<{ body: ReadableStream; httpMetadata?: { contentType?: string } } | null> };
  }).BUCKET;
  if (bucket) {
    const obj = await bucket.get(row.file_key);
    if (obj) {
      body = obj.body;
      mime = obj.httpMetadata?.contentType ?? mime;
    }
  }
  if (!body) {
    const stored = await getFile(row.file_key).catch(() => null);
    if (stored) {
      body = stored.body;
      mime = stored.contentType ?? mime;
    }
  }
  if (!body) {
    return Response.json({ error: "Media file unavailable." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  const disposition = INLINE_IMAGE_MIMES.has(mime) ? "inline" : `attachment; filename="${mediaId}"`;
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": mime,
      "Content-Disposition": disposition,
      "Content-Security-Policy": "default-src 'none'",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=300",
    },
  });
}
