import { env } from "cloudflare:workers";
import { ACCOUNT_COOKIE } from "@/lib/customer-account";
import { apiError, apiOk, resolveCustomerV1 } from "@/lib/modules/shared/api";
import { sameOrigin, sha256 } from "@/lib/security";
import { readCookie } from "@/lib/staff-security";
import type { SecurityDatabase } from "@/lib/worker-db";

export async function GET(request: Request) {
  const customer = await resolveCustomerV1(request);
  if (!customer) return apiError("UNAUTHENTICATED", "Customer sign-in required.", 401, { request });
  return apiOk({ customer }, { request });
}

export async function DELETE(request: Request) {
  const customer = await resolveCustomerV1(request);
  if (!customer) return apiError("UNAUTHENTICATED", "Customer sign-in required.", 401, { request });
  if (customer.transport === "cookie" && !sameOrigin(request)) {
    return apiError("FORBIDDEN", "Cross-origin mutation blocked.", 403, { request });
  }
  const url = new URL(request.url);
  const revokeAll = url.searchParams.get("all") === "1";
  if (revokeAll) {
    await (env.DB as SecurityDatabase)
      .prepare("DELETE FROM customer_sessions WHERE customer_id = ?")
      .bind(customer.id)
      .run();
  } else {
    const authHeader = request.headers.get("authorization") ?? "";
    const bearer = /^Bearer\s+([a-f0-9]{48,128})$/i.exec(authHeader.trim())?.[1];
    const token = bearer ?? readCookie(request, ACCOUNT_COOKIE);
    if (token) {
      await (env.DB as SecurityDatabase)
        .prepare("DELETE FROM customer_sessions WHERE token_hash = ?")
        .bind(await sha256(token))
        .run();
    }
  }
  const res = apiOk({ revoked: true, scope: revokeAll ? "all" : "current" }, { request });
  if (customer.transport === "cookie") {
    res.cookies.set(ACCOUNT_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
  }
  return res;
}
