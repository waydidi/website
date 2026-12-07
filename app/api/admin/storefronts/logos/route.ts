import { NextResponse } from "next/server";
import { getWaydidiAdmin } from "@/lib/admin";
import { putFile } from "@/lib/file-store";
import { sameOrigin } from "@/lib/security";

export async function POST(request: Request) {
  const admin = await getWaydidiAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (admin.role !== "owner") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!sameOrigin(request)) return NextResponse.json({ error: "Request blocked" }, { status: 403 });

  const file = (await request.formData().catch(() => null))?.get("file");
  if (!(file instanceof File) || !file.size || file.size > 5 * 1024 * 1024) {
    return NextResponse.json(
      { error: "Choose a JPG, PNG or WebP store logo up to 5 MB." },
      { status: 400 },
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext =
    file.type === "image/jpeg" && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
      ? "jpg"
      : file.type === "image/png" &&
          bytes.length >= 8 &&
          bytes.slice(0, 8).join(",") === "137,80,78,71,13,10,26,10"
        ? "png"
        : file.type === "image/webp" &&
            bytes.length >= 12 &&
            new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" &&
            new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP"
          ? "webp"
          : null;

  if (!ext) {
    return NextResponse.json(
      { error: "The file content must be a JPG, PNG or WebP image." },
      { status: 400 },
    );
  }

  const name = `${crypto.randomUUID()}.${ext}`;
  await putFile(`storefronts/${name}`, bytes, file.type);
  return NextResponse.json(
    { url: `/api/storefront-logos/${name}` },
    { headers: { "Cache-Control": "no-store" } },
  );
}
