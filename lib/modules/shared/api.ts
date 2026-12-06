import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { getWaydidiAdmin, type AdminUser } from "@/lib/admin";
import { customerFromRequest } from "@/lib/customer-auth";
import { isJsonRequest, sameOrigin, sha256 } from "@/lib/security";
import type { SecurityDatabase } from "@/lib/worker-db";

export type ApiMeta = {
  requestId: string;
  nextCursor?: string | null;
};

export function requestIdFrom(request?: Request) {
  return request?.headers.get("cf-ray") || crypto.randomUUID();
}

export function apiOk<T>(data: T, init?: { status?: number; request?: Request; nextCursor?: string | null; headers?: HeadersInit }) {
  const meta: ApiMeta = { requestId: requestIdFrom(init?.request) };
  if (init?.nextCursor !== undefined) meta.nextCursor = init.nextCursor;
  return NextResponse.json(
    { ok: true, data, meta },
    {
      status: init?.status ?? 200,
      headers: { "Cache-Control": "no-store", ...(init?.headers ?? {}) },
    },
  );
}

export function apiError(
  code: string,
  message: string,
  status = 400,
  init?: { request?: Request; details?: Record<string, unknown> },
) {
  return NextResponse.json(
    {
      ok: false,
      error: { code, message, ...(init?.details ? { details: init.details } : {}) },
      meta: { requestId: requestIdFrom(init?.request) },
    },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function parseJsonBody<T extends z.ZodTypeAny>(
  request: Request,
  schema: T,
): Promise<{ ok: true; data: z.infer<T> } | { ok: false; response: NextResponse }> {
  const raw = await request.json().catch(() => null);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      response: apiError("VALIDATION_ERROR", "Invalid request body.", 400, {
        request,
        details: { issues: parsed.error.issues.slice(0, 10).map((i) => ({ path: i.path.join("."), message: i.message })) },
      }),
    };
  }
  return { ok: true, data: parsed.data };
}

export function checkMutationGuards(request: Request, options?: { allowBearer?: boolean }) {
  const hasBearer = Boolean(options?.allowBearer && /^Bearer\s+[a-f0-9]{48,128}$/i.test(request.headers.get("authorization") ?? ""));
  if (!hasBearer && !sameOrigin(request)) {
    return apiError("FORBIDDEN", "Cross-origin mutation blocked.", 403, { request });
  }
  if (!isJsonRequest(request)) {
    return apiError("VALIDATION_ERROR", "JSON content type is required.", 400, { request });
  }
  return null;
}

export async function clientIpHash(request: Request) {
  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const salt = (env as unknown as Record<string, string | undefined>).RATE_LIMIT_SALT
    || (env as unknown as Record<string, string | undefined>).WAYDIDI_ADMIN_SESSION_SECRET
    || "local-dev-salt";
  return (await sha256(`ip:${salt}:${ip}`)).slice(0, 32);
}

export type StaffRoleV1 = "owner" | "finance" | "operations" | "editor" | "support";

/** Role-based staff guard for /api/v1/admin/* endpoints (matches standard { ok, error, meta } envelope). */
export async function requireStaffRoleV1(
  request: Request,
  allowedRoles: readonly StaffRoleV1[],
): Promise<{ ok: true; staff: AdminUser; ipHash: string } | { ok: false; response: NextResponse }> {
  const admin = await getWaydidiAdmin();
  if (!admin) return { ok: false, response: apiError("UNAUTHENTICATED", "Staff sign-in required.", 401, { request }) };
  if (!allowedRoles.includes(admin.role as StaffRoleV1)) {
    return { ok: false, response: apiError("FORBIDDEN", "Insufficient role for this resource.", 403, { request }) };
  }
  return { ok: true, staff: admin, ipHash: await clientIpHash(request) };
}

/** Strict Single-Owner guard for all /api/v1/admin/* and /api/v1/auth/owner/* endpoints. */
export async function requireOwnerV1(request: Request): Promise<{ ok: true; owner: AdminUser; ipHash: string } | { ok: false; response: NextResponse }> {
  const admin = await getWaydidiAdmin();
  if (!admin) return { ok: false, response: apiError("UNAUTHENTICATED", "Owner sign-in required.", 401, { request }) };
  if (admin.role !== "owner") return { ok: false, response: apiError("FORBIDDEN", "Single-owner access required.", 403, { request }) };
  return { ok: true, owner: admin, ipHash: await clientIpHash(request) };
}

export type CustomerV1 = {
  id: string;
  email: string;
  name: string | null;
  surname: string | null;
  phone: string | null;
  transport: "cookie" | "bearer";
};

/**
 * Dual-transport Customer Auth (Web HttpOnly cookie OR Native App Authorization: Bearer <token>).
 * Prepares /api/v1 for Phase 5 React Native / Expo apps without changing web sessions.
 */
export async function resolveCustomerV1(request: Request): Promise<CustomerV1 | null> {
  const authHeader = request.headers.get("authorization") ?? "";
  const bearerMatch = /^Bearer\s+([a-f0-9]{48,128})$/i.exec(authHeader.trim());
  if (bearerMatch) {
    const tokenHash = await sha256(bearerMatch[1]);
    const now = new Date().toISOString();
    const row = await (env.DB as SecurityDatabase)
      .prepare(
        `SELECT c.id, c.email, c.name, c.surname, c.phone
         FROM customer_sessions s
         JOIN customers c ON c.id = s.customer_id
         WHERE s.token_hash = ? AND s.expires_at > ?`,
      )
      .bind(tokenHash, now)
      .first<{ id: string; email: string; name: string | null; surname: string | null; phone: string | null }>();
    if (!row) return null;
    await (env.DB as SecurityDatabase)
      .prepare("UPDATE customer_sessions SET last_used_at = ? WHERE token_hash = ?")
      .bind(now, tokenHash)
      .run()
      .catch(() => undefined);
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      surname: row.surname,
      phone: row.phone,
      transport: "bearer",
    };
  }
  const web = await customerFromRequest(request);
  if (!web) return null;
  return {
    id: web.customer.id,
    email: web.customer.email,
    name: web.customer.name ?? null,
    surname: web.customer.surname ?? null,
    phone: web.customer.phone ?? null,
    transport: "cookie",
  };
}

export function parseCursorLimit(url: URL, defaultLimit = 50, maxLimit = 100) {
  const rawLimit = Number(url.searchParams.get("limit") ?? defaultLimit);
  const limit = Number.isInteger(rawLimit) && rawLimit >= 1 ? Math.min(rawLimit, maxLimit) : defaultLimit;
  const cursor = url.searchParams.get("cursor")?.trim() || null;
  return { limit, cursor };
}
