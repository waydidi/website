import { getFile } from "@/lib/file-store";
import { PROMOTION_IMAGE_NAME_RE } from "@/lib/promotion-content";

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!PROMOTION_IMAGE_NAME_RE.test(name)) return new Response("Not found", { status: 404 });
  const object = await getFile(`promotions/${name}`);
  if (!object) return new Response("Not found", { status: 404 });
  return new Response(object.body, {
    headers: {
      "Content-Type": object.contentType ?? "image/jpeg",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
