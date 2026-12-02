import type { SecurityDatabase } from "@/lib/worker-db";
import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { getWaydidiAdmin } from "@/lib/admin";
import { writeAuditLog } from "@/lib/modules/audit";
import { sameOrigin, isJsonRequest } from "@/lib/security";

export async function GET() {
  const admin = await getWaydidiAdmin();
  if (admin?.role !== "owner") return NextResponse.json({ error: "Owner access required." }, { status: 403 });
  const { results } = await (env.DB as SecurityDatabase)
    .prepare("SELECT id,username,email,display_name,role,active,mfa_secret IS NOT NULL AS enrolled FROM staff_accounts ORDER BY username")
    .all();
  return NextResponse.json({ staff: results, singleOwnerMode: true }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) return NextResponse.json({ error: "Request blocked." }, { status: 403 });
  const admin = await getWaydidiAdmin();
  if (admin?.role !== "owner") return NextResponse.json({ error: "Owner access required." }, { status: 403 });
  const input = (await request.json().catch(() => null)) as { action?: string; id?: string } | null;
  const now = new Date().toISOString();
  if (input?.action === "revoke") {
    const targetId = input.id ?? admin.id;
    await (env.DB as SecurityDatabase).prepare("UPDATE staff_sessions SET revoked_at=? WHERE staff_id=?").bind(now, targetId).run();
    await writeAuditLog({ actorType: "owner", actorId: admin.id, action: "owner.sessions.revoked", entityType: "owner_account", entityId: targetId, now }).catch(() => undefined);
    return NextResponse.json({ ok: true });
  }
  if (input?.action === "disable" && input.id && input.id !== admin.id) {
    await (env.DB as SecurityDatabase).batch([
      (env.DB as SecurityDatabase).prepare("UPDATE staff_accounts SET active=0 WHERE id=? AND role<>'owner'").bind(input.id),
      (env.DB as SecurityDatabase).prepare("UPDATE staff_sessions SET revoked_at=? WHERE staff_id=?").bind(now, input.id),
    ]);
    await writeAuditLog({ actorType: "owner", actorId: admin.id, action: "legacy_staff.disabled", entityType: "staff_account", entityId: input.id, now }).catch(() => undefined);
    return NextResponse.json({ ok: true });
  }
  // Single-owner model: creating internal staff accounts is prohibited.
  if (input?.action === "create") {
    return NextResponse.json(
      { error: "Single-owner policy: creating internal staff accounts is disabled." },
      { status: 403 },
    );
  }
  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
