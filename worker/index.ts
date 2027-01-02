import type { SecurityDatabase } from "../lib/worker-db";
import { adminGate, adminHopPage, ADMIN_HOP_PARAM } from "../lib/admin-gate";
import { allowedStaffRoute, readCookie, staffForToken, STAFF_COOKIE } from "../lib/staff-security";
import { LEGACY_HOSTS, SITE_URL } from "../lib/site";
import {
  buildEdgeCacheUrl,
  clientCacheControlForEdgeResponse,
  currentBuildId,
  edgeTtl,
  isHtmlContentType,
  mayFillEdgeCache,
} from "../lib/edge-cache";
import { languageDelivery } from "../lib/language-delivery";
import { localizePublicHtml } from "../lib/language-html";
import { activePublicLanguages, publicLanguagePath } from "../lib/language-urls";
import { openInMaintenance } from "../lib/maintenance-paths";
/** Cloudflare Worker entry point for the vinext-starter template. */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";
import { DurableObject } from "cloudflare:workers";
import { WAIT_MS } from "../lib/cee/schedule";

/**
 * One per chat. Each new customer message pushes the alarm 5 s later; the alarm runs Waydidi Assistant with no
 * 30 s request limit, and Cloudflare runs one alarm at a time per chat.
 */
export class NonChat extends DurableObject {
  async fetch(request: Request) {
    await this.ctx.storage.put("conversationId", await request.text());
    await this.ctx.storage.setAlarm(Date.now() + WAIT_MS);
    return new Response("scheduled");
  }
  async alarm() {
    const id = await this.ctx.storage.get("conversationId") as string | undefined;
    if (id) {
      const { runCee } = await import("../lib/cee/bot");
      await runCee(id);
    }
  }
}

interface Env {
  ASSETS?: { fetch(request: Request): Promise<Response> };
  DB: SecurityDatabase; // D1 binding; queries go through getDb() in db/index.ts
  AERODATABOX_KEY?: string;
  IMAGES?: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

// Image security config. SVG sources with .svg extension auto-skip the
// optimization endpoint on the client side (served directly, no proxy).
// To route SVGs through the optimizer (with security headers), set
// dangerouslyAllowSVG: true in next.config.js and uncomment below:
// const imageConfig: ImageConfig = { dangerouslyAllowSVG: true };

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const languagesEnabled = (env as unknown as Record<string, unknown>).PUBLIC_LANGUAGE_URLS === "1";
    // hreflang and language-sitemap URLs are a separate switch: they go live only once translations are ready.
    const sitemapLanguageUrls = (env as unknown as Record<string, unknown>).SITEMAP_LANGUAGE_URLS === "1";
    const rawLanguageCodes = String((env as unknown as Record<string, unknown>).PUBLIC_LANGUAGE_CODES ?? "").trim() || undefined;
    const activeLangs = activePublicLanguages(rawLanguageCodes);
    const delivery = languageDelivery(request, languagesEnabled, activeLangs);
    if (languagesEnabled && !delivery.valid) return withSecurityHeaders(new Response("Not found", {status:404}), url);
    // Page visits on alternate hostnames move to the primary domain. API and
    // webhook calls (Telegram, LINE, WhatsApp) keep working there until they are re-pointed.
    if (LEGACY_HOSTS.includes(url.hostname) && (request.method === "GET" || request.method === "HEAD") && !url.pathname.startsWith("/api/")) {
      return Response.redirect(new URL(url.pathname + url.search, SITE_URL).toString(), 301);
    }
    let accessPath:string;
    try { accessPath=decodeURIComponent(url.pathname).replace(/\/+/g,"/"); } catch { return new Response("Invalid path",{status:400}); }
    if ((request.method === "GET" || request.method === "HEAD") && /^\/affiliates?\/?$/i.test(accessPath)) {
      return Response.redirect(new URL(`/partners${url.search}`, SITE_URL).toString(), 301);
    }
    const shortLinkMatch =
      request.method === "GET" || request.method === "HEAD"
        ? accessPath.match(/^\/(?:go|p)\/([A-Za-z0-9-]{2,41})\/?$/i)
        : null;
    if (shortLinkMatch) {
      const target = new URL("/", SITE_URL);
      target.searchParams.set("ref", shortLinkMatch[1].toLowerCase());
      for (const key of ["subid", "sub_id", "utm_source", "utm_medium", "utm_campaign", "pickup", "dropoff", "rebook"]) {
        const val = url.searchParams.get(key);
        if (val !== null) target.searchParams.set(key, val);
      }
      return new Response(null, {
        status: 302,
        headers: { Location: target.toString(), "Cache-Control": "no-store" },
      });
    }
    // Edge-gate staff AI endpoints before Next.js while keeping /api/v1/ai/customer/* public.
    const aiOpsApi = accessPath === "/api/v1/ai/ops" || accessPath.startsWith("/api/v1/ai/ops/");
    const aiKnowledgeSyncApi = accessPath === "/api/v1/ai/knowledge/sync";
    const aiSessionResumeApi = /^\/api\/v1\/admin\/ai\/sessions\/[^/]+\/resume$/.test(accessPath);
    if (aiOpsApi || aiKnowledgeSyncApi || aiSessionResumeApi) {
      const staff = await staffForToken(env.DB, readCookie(request, STAFF_COOKIE));
      if (!staff) {
        return withSecurityHeaders(
          Response.json(
            { ok: false, error: { code: "UNAUTHENTICATED", message: "Staff sign-in required." } },
            { status: 401, headers: { "Cache-Control": "no-store" } },
          ),
          url,
        );
      }
      const allowed = aiKnowledgeSyncApi
        ? staff.role === "owner"
        : aiOpsApi
          ? ["owner", "operations", "finance"].includes(staff.role)
          : ["owner", "operations", "support"].includes(staff.role);
      if (!allowed) {
        return withSecurityHeaders(
          Response.json(
            { ok: false, error: { code: "FORBIDDEN", message: "Your staff role does not permit this action." } },
            { status: 403, headers: { "Cache-Control": "no-store" } },
          ),
          url,
        );
      }
      return withSecurityHeaders(await handler.fetch(languagesEnabled ? delivery.request : request, env, ctx), url);
    }
    const adminLanding = accessPath === "/admin";
    const ownerV1Api = accessPath.startsWith("/api/v1/admin/") || accessPath.startsWith("/api/v1/auth/owner/");
    if (adminLanding || ownerV1Api || (accessPath.startsWith("/api/admin/") && accessPath !== "/api/admin/session") || accessPath.startsWith("/admin/")) {
      const staff = await staffForToken(env.DB, readCookie(request, STAFF_COOKIE));
      if (!staff) {
        if (ownerV1Api) return withSecurityHeaders(Response.json({ ok: false, error: { code: "UNAUTHENTICATED", message: "Owner sign-in required." } }, { status: 401, headers: { "Cache-Control": "no-store" } }), url);
        // A link tapped outside the site (Telegram "Open booking") arrives without the Strict staff cookie: one hop through the site, then sign-in.
        const gate = adminGate({ method: request.method, accept: request.headers.get("accept"), secFetchSite: request.headers.get("sec-fetch-site"), hopped: url.searchParams.has(ADMIN_HOP_PARAM) });
        if (gate === "hop") {
          const again = new URL(url); again.searchParams.set(ADMIN_HOP_PARAM, "1");
          return withSecurityHeaders(new Response(adminHopPage(again.pathname + again.search), { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }), url);
        }
        if (gate === "sign-in" && !adminLanding) return withSecurityHeaders(new Response(null, { status: 302, headers: { Location: "/admin", "Cache-Control": "no-store" } }), url);
        // The landing page renders its own sign-in form once cookie recovery is exhausted.
        if (gate === "json401") return withSecurityHeaders(Response.json({error:"Staff sign-in required."},{status:401}),url);
      }
      const financeV1ReadApi =
        (request.method === "GET" || request.method === "HEAD") &&
        (accessPath === "/api/v1/admin/ledger/driver-payables" ||
          accessPath === "/api/v1/admin/ledger/profit-summary" ||
          accessPath === "/api/v1/admin/payouts/export");
      if (staff && ownerV1Api && staff.role !== "owner" && !(financeV1ReadApi && staff.role === "finance")) {
        return withSecurityHeaders(Response.json({ ok: false, error: { code: "FORBIDDEN", message: financeV1ReadApi ? "Owner or finance access required." : "Single-owner access required." } }, { status: 403, headers: { "Cache-Control": "no-store" } }), url);
      }
      // /admin redirects signed-in non-operations roles to their own workspace.
      if (staff && !adminLanding && !ownerV1Api && !allowedStaffRoute(staff.role,accessPath,request.method)) return withSecurityHeaders(Response.json({error:"Your staff role does not permit this action."},{status:403}),url);
    }

    // MCP endpoints stay strictly gated on MCP_PUBLIC and uncached; /llms.txt and /llms-full.txt
    // are public and edge-cached (1800s, separated by MCP_PUBLIC) after checking maintenance.
    const isMcpEndpoint = accessPath === "/mcp" || accessPath === "/.well-known/mcp.json";
    const isLlmsEndpoint = accessPath === "/llms.txt" || accessPath === "/llms-full.txt";
    if (isMcpEndpoint || isLlmsEndpoint) {
      const mcpPublic = (env as Env & { MCP_PUBLIC?: string }).MCP_PUBLIC === "1";
      if (isMcpEndpoint && !mcpPublic) return withSecurityHeaders(new Response(null, { status: 404 }), url);
      if (await maintenanceOn(env)) {
        return withSecurityHeaders(
          isLlmsEndpoint
            ? new Response("Waydidi is temporarily unavailable for maintenance.\n", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": "*", "Retry-After": "3600", "Cache-Control": "no-store" } })
            : Response.json({ error: "Waydidi is temporarily unavailable for maintenance." }, { status: 503, headers: { "Access-Control-Allow-Origin": "*", "Retry-After": "3600", "Cache-Control": "no-store" } }),
          url,
        );
      }
      const llmsCache =
        isLlmsEndpoint && request.method === "GET"
          ? (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default
          : undefined;
      const llmsCacheKey = llmsCache
        ? `${url.origin}${accessPath}?__wd_build=${encodeURIComponent(currentBuildId())}&__wd_mcp_public=${mcpPublic ? "1" : "0"}`
        : null;
      if (llmsCache && llmsCacheKey) {
        const hit = await llmsCache.match(llmsCacheKey).catch(() => undefined);
        if (hit) {
          const out = new Response(hit.body, hit);
          out.headers.set("Cache-Control", "public, max-age=300, s-maxage=1800, must-revalidate");
          out.headers.set("X-Waydidi-Edge-Cache", "HIT");
          return withSecurityHeaders(out, url);
        }
      }
      // With PUBLIC_LANGUAGE_URLS on, languageDelivery already moved the POST body into delivery.request.
      const res = await handler.fetch(languagesEnabled ? delivery.request : request, env, ctx);
      if (llmsCache && llmsCacheKey && res.status === 200 && !res.headers.has("Set-Cookie") && mayFillEdgeCache(request)) {
        const copy = new Response(res.clone().body, res);
        copy.headers.set("Cache-Control", "public, max-age=300, s-maxage=1800");
        copy.headers.delete("X-Waydidi-Edge-Cache");
        ctx.waitUntil(llmsCache.put(llmsCacheKey, copy).catch(() => undefined));
        const out = new Response(res.body, res);
        out.headers.set("Cache-Control", "public, max-age=300, s-maxage=1800, must-revalidate");
        out.headers.set("X-Waydidi-Edge-Cache", "MISS");
        return withSecurityHeaders(out, url);
      }
      return withSecurityHeaders(res, url);
    }

    // Maintenance mode (Admin → Settings): visitors see the maintenance page. Staff who are signed in,
    // admin, driver and customer trip/itinerary/payment links, the APIs (webhooks) and files keep working (lib/maintenance-paths.ts).
    if ((request.method === "GET" || request.method === "HEAD") && !openInMaintenance(accessPath) && await maintenanceOn(env)) {
      const staff = readCookie(request, STAFF_COOKIE) ? await staffForToken(env.DB, readCookie(request, STAFF_COOKIE)).catch(() => null) : null;
      if (!staff) {
        const page = await handler.fetch(new Request(new URL("/maintenance", url.origin), { headers: request.headers }), env, ctx);
        const res = new Response(page.body, { status: 503, headers: page.headers });
        res.headers.set("Cache-Control", "no-store");
        res.headers.set("Retry-After", "3600");
        return withSecurityHeaders(res, url);
      }
    }

    // The old hand-translated /th and /zh pages: same page in English, shown in that language by the AI translator.
    const old = url.pathname.match(/^\/(th|zh)(\/.*)?$/);
    if (!languagesEnabled && old && request.method === "GET") {
      const to = new URL((old[2] || "/") + url.search, url.origin);
      return new Response(null, { status: 301, headers: { Location: to.toString(), "Set-Cookie": `waydidi-lang=${old[1]}; Path=/; Max-Age=31536000; SameSite=Lax` } });
    }

    if (url.pathname === "/_vinext/image") {
      // Without the ASSETS binding (not set on this deployment) the optimizer can't read
      // files, so send the browser to the original image instead of failing with a 500.
      if (!env.ASSETS) {
        const src = (url.searchParams.get("url") ?? "").replaceAll("\\", "/");
        if (!src.startsWith("/") || src.startsWith("//")) return new Response("Bad image URL", { status: 400 });
        return Response.redirect(new URL(src, url.origin).toString(), 302);
      }
      const assets = env.ASSETS;
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      return handleImageOptimization(request, {
        fetchAsset: (path) => assets.fetch(new Request(new URL(path, request.url))),
        transformImage: env.IMAGES ? async (body, { width, format, quality }) => {
          const result = await env.IMAGES!.input(body).transform(width > 0 ? { width } : {}).output({ format, quality });
          return result.response();
        } : undefined,
      }, allowedWidths);
    }

    // Public, same-for-everyone responses are kept at the edge so most visitors never
    // wait for the database: public pages and the blog 5 min (saving a post clears the
    // blog), tour packages 2 min, public data feeds 1–5 min. See lib/edge-cache.ts.
    const ttl = request.method === "GET" ? edgeTtl(url) : 0;
    // Build-scoped cache URL ensures every deploy immediately bypasses pre-deploy HTML in caches.default.
    const cacheUrl = buildEdgeCacheUrl(url, {
      languagesEnabled,
      sitemapLanguageUrls,
      rawLanguageCodes,
      activeLangs,
      transferRoutePages: (env as unknown as Record<string, unknown>).TRANSFER_ROUTE_PAGES === "1",
    });
    const edgeCache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
    const cookieHeader = request.headers.get("cookie") ?? "";
    const hasPartnerCookie = /(?:^|;\s*)(?:wd_store|wd_ref)=[^;]+/.test(cookieHeader);
    if (ttl && edgeCache && !hasPartnerCookie) {
      const hit = await edgeCache.match(cacheUrl.toString()).catch(() => undefined);
      if (hit) {
        const out = new Response(hit.body, hit);
        out.headers.set(
          "Cache-Control",
          clientCacheControlForEdgeResponse(out.headers.get("content-type"), ttl, out.headers.get("cache-control"), "HIT"),
        );
        out.headers.set("X-Waydidi-Edge-Cache", "HIT");
        return withSecurityHeaders(out, url);
      }
    }
    let response = await handler.fetch(languagesEnabled ? delivery.request : request, env, ctx);
    if (languagesEnabled && delivery.valid && publicLanguagePath(delivery.path)) {
      response = await localizePublicHtml(response, {lang:delivery.lang,path:delivery.path,origin:SITE_URL,activeLangs,emitAlternates:sitemapLanguageUrls},
        async (lang,texts) => (await import("../lib/site-translate")).cachedTranslations(lang,texts));
    }
    // Affiliate or Partner Hub link (?ref=mint&subid=ig-bio): remember partner + SubID for 30 days and count non-bot, non-prefetch, deduplicated clicks asynchronously.
    const rawRef = request.method === "GET" && !accessPath.startsWith("/api/") && !accessPath.startsWith("/admin") ? url.searchParams.get("ref") : null;
    if (rawRef && response.status === 200) {
      const affiliatesMod = await import("../lib/affiliates").catch(() => null);
      const normalizedRef = affiliatesMod?.normalizeRefParam?.(rawRef) ?? null;
      if (
        normalizedRef &&
        !affiliatesMod!.isBotUserAgent(request.headers.get("user-agent")) &&
        !affiliatesMod!.isPrefetchRequest(request.headers)
      ) {
        const aff = await affiliatesMod!.affiliateBySlug(normalizedRef).catch(() => null);
        const hubPartner = aff ? null : await import("../lib/partner-hub").then((m) => m.approvedPartnerByRef(normalizedRef)).catch(() => null);
        if (aff || hubPartner) {
          const cookieRef = aff ? aff.slug : normalizedRef;
          const subId = affiliatesMod!.resolveSubIdFromUrl(url);
          const existingRef = affiliatesMod!.refFromRequest(request);
          const existingSub = affiliatesMod!.subIdFromRequest(request);
          response = new Response(response.body, response);
          const secureAttr = url.protocol === "https:" ? "; Secure" : "";
          response.headers.append("Set-Cookie", `wd_ref=${cookieRef}; Path=/; Max-Age=${30 * 86400}; SameSite=Lax; HttpOnly${secureAttr}`);
          if (subId) {
            response.headers.append("Set-Cookie", `wd_ref_sub=${subId}; Path=/; Max-Age=${30 * 86400}; SameSite=Lax; HttpOnly${secureAttr}`);
          } else {
            response.headers.append("Set-Cookie", `wd_ref_sub=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly${secureAttr}`);
          }
          if (aff && (existingRef !== aff.slug || (subId && existingSub !== subId))) {
            ctx.waitUntil(affiliatesMod!.countClick(aff.slug, subId).catch(() => undefined));
          } else if (hubPartner && (existingRef !== cookieRef || (subId && existingSub !== subId))) {
            ctx.waitUntil(
              import("../lib/affiliate-analytics")
                .then((m) => m.countPartnerHubClick(hubPartner.id, subId))
                .catch(() => undefined),
            );
          }
        }
      }
    }
    // Co-branded QR storefront link (/s/<slug> or /?store=<slug>): count daily QR scan and remember store for 30 days.
    const storeRoutePath = languagesEnabled && delivery.valid ? delivery.path : accessPath;
    const storePathMatch = request.method === "GET" ? storeRoutePath.match(/^\/s\/([a-z0-9-]{2,40})\/?$/i) : null;
    const storeParam = request.method === "GET" && storeRoutePath === "/" ? url.searchParams.get("store") : null;
    const storeCandidate = (storePathMatch?.[1] ?? storeParam ?? "").trim().toLowerCase();
    if (storeCandidate && /^[a-z0-9-]{2,40}$/.test(storeCandidate) && response.status === 200) {
      const matchedStore = await import("../lib/storefront").then((m) => m.recordStorefrontScan(storeCandidate)).catch(() => null);
      if (matchedStore) {
        response = new Response(response.body, response);
        const secureAttr = url.protocol === "https:" ? "; Secure" : "";
        response.headers.append("Set-Cookie", `wd_store=${matchedStore.slug}; Path=/; Max-Age=${30 * 86400}; SameSite=Lax; HttpOnly${secureAttr}`);
      }
    }
    if (ttl && edgeCache && response.status === 200 && !response.headers.has("Set-Cookie") && mayFillEdgeCache(request)) {
      const copy = new Response(response.clone().body, response);
      copy.headers.set("Cache-Control", `public, max-age=0, s-maxage=${ttl}`);
      copy.headers.delete("X-Waydidi-Edge-Cache");
      ctx.waitUntil(edgeCache.put(cacheUrl.toString(), copy).catch(() => undefined));
      response = new Response(response.body, response);
      response.headers.set(
        "Cache-Control",
        clientCacheControlForEdgeResponse(response.headers.get("content-type"), ttl, response.headers.get("cache-control"), "MISS"),
      );
      response.headers.set("X-Waydidi-Edge-Cache", "MISS");
    } else if (ttl && response.status === 200 && isHtmlContentType(response.headers.get("content-type"))) {
      response = new Response(response.body, response);
      if (!/\b(?:no-store|private)\b/i.test(response.headers.get("cache-control") ?? "")) {
        response.headers.set("Cache-Control", "no-store, must-revalidate");
      }
      response.headers.set("X-Waydidi-Edge-Cache", "BYPASS");
    }
    return withSecurityHeaders(response, url);
  },
  async scheduled(controller: { scheduledTime: number; cron?: string }, _env: Env, ctx: ExecutionContext): Promise<void> {
    if (new Date(controller.scheduledTime).getUTCMinutes() === 0) ctx.waitUntil(import("../lib/booking-funnel-db").then(m => m.purgeBookingFunnel(_env.DB, new Date(controller.scheduledTime))).catch(() => console.error("Booking funnel retention failed")));
    if (new Date(controller.scheduledTime).getUTCMinutes() === 0) ctx.waitUntil(import("../lib/sales-ai/activity-log").then(m => m.purgeActivity(new Date(controller.scheduledTime))).catch(() => console.error("AI activity retention failed")));
    if (new Date(controller.scheduledTime).getUTCMinutes() === 0) ctx.waitUntil(import("../lib/sales-ai/quote-drafts").then(m => m.purgeQuoteDrafts(new Date(controller.scheduledTime))).catch(() => console.error("Quote draft retention failed")));
    if (new Date(controller.scheduledTime).getUTCMinutes() === 0) ctx.waitUntil(import("../lib/web-monitoring-db").then(m => m.purgeWebMonitoring(_env.DB, new Date(controller.scheduledTime))).catch(() => console.error("Web monitoring retention failed")));
    ctx.waitUntil(import("../lib/telegram/trip-photos").then(m=>m.recoverTripNotifications()).catch(()=>console.error("Telegram trip notification recovery failed")));
    ctx.waitUntil(import("../lib/cancellation-requests").then(m=>m.recoverCancellationCards()).catch(()=>console.error("Cancellation notification recovery failed")));
    ctx.waitUntil(import("../lib/telegram/outbox").then(m=>m.retryTelegramOutbox()).catch(()=>console.error("Telegram notification recovery failed")));
    ctx.waitUntil(import("../lib/website-chat").then(m => m.retryFailedTelegram()).catch(() => console.error("Telegram chat retry failed")));
    ctx.waitUntil(import("../lib/telegram/assignments").then(m => m.retryAssignmentTelegram()).catch(() => console.error("Telegram assignment retry failed")));
    // Every minute: chat check-ins ("Are you still with us?") and ending website chats idle for 30 minutes.
    if (controller.cron === "* * * * *") {
      ctx.waitUntil(import("../lib/chat-idle").then(async (m) => { const at = new Date(controller.scheduledTime); await m.sendIdleNudges(at); await m.closeIdleChats(at); await import("../lib/telegram/handover").then((h) => h.remindWaiting(at)); }).catch((e) => console.error("chat check-in failed", e)));
      ctx.waitUntil(import("../lib/telegram/driver-group").then(async m => {await m.recoverDriverGroup();await m.reopenLapsedSignups(new Date(controller.scheduledTime));}).catch((e) => console.error("driver group sign-up check failed", e)));
      // Every 30 minutes: thank-you coupons for members whose invited friend has completed a ride.
      ctx.waitUntil(import("../lib/referrals").then((m) => m.referralRewardsIfDue(new Date(controller.scheduledTime))).catch((e) => console.error("referral rewards failed", e)));
      // "Ask me first": chats nobody chose for within the wait are given to Waydidi Assistant.
      ctx.waitUntil(import("../lib/cee/ask-first").then((m) => m.releaseWaitingChats(new Date(controller.scheduledTime))).catch((e) => console.error("ask-first release failed", e)));
      // The "/" command menu in the team group (registered once, again only when the list changes).
      ctx.waitUntil(import("../lib/telegram/commands").then((m) => m.syncBotCommands()).catch((e) => console.error("telegram command menu failed", e)));
      // Post helper: saved knowledge is refreshed after 10 January and 10 July; pasted posts are kept 7 days.
      ctx.waitUntil(import("../lib/telegram/post-helper").then(async (m) => { await m.refreshKnowledgeDue(new Date(controller.scheduledTime)); if (new Date(controller.scheduledTime).getUTCMinutes() === 0) await m.purgeOldDrafts(new Date(controller.scheduledTime)); }).catch((e) => console.error("post helper upkeep failed", e)));
      // Facebook group leads (off until FB_LEADS_ENABLED=true): queued posts are drafted and sent to the Comment group;
      // post text is cleared after 90 days.
      ctx.waitUntil(import("../lib/telegram/fb-leads").then(async (m) => { await m.processLeads(); if (new Date(controller.scheduledTime).getUTCMinutes() === 0 && m.fbLeadsOn()) await m.purgeOldLeads(new Date(controller.scheduledTime)); }).catch((e) => console.error("fb leads failed", e instanceof Error ? e.message : "unknown")));
      // Once PII_ENCRYPTION_KEY is set: older bank account numbers and tax IDs are encrypted a few at a time.
      ctx.waitUntil(import("../lib/pii-backfill").then((m) => m.encryptPlainPii()).catch((e) => console.error("PII encryption backfill failed", e instanceof Error ? e.message : "unknown")));
      // The Admin group's job lists: today's at 07:00, tomorrow's at 18:00 (Bangkok time), once each.
      ctx.waitUntil(import("../lib/telegram/daily-jobs").then((m) => m.sendDailyJobs(new Date(controller.scheduledTime))).catch((e) => console.error("daily job list failed", e instanceof Error ? e.message : "unknown")));
      // A confirmed booking whose Telegram card was never posted gets one.
      ctx.waitUntil(import("../lib/telegram/bookings").then((m) => m.postMissingBookingCards(new Date(controller.scheduledTime))).catch((e) => console.error("missing booking cards failed", e)));
      // Every minute: expire 30-min LINE waterfall driver offers and trigger urgent multicast + Telegram ops alert.
      ctx.waitUntil(import("../lib/modules/dispatch/waterfall").then((m) => m.sweepExpiredWaterfallOffers(new Date(controller.scheduledTime))).catch((e) => console.error("waterfall dispatch sweep failed", e)));
      return;
    }
    ctx.waitUntil(import("../lib/trip-evidence").then(m=>m.cleanupTripEvidence()).catch(()=>console.error("Evidence retention cleanup failed")));
    // Every 5 minutes: journeys whose Stand by, Pick up and Drop photos are all in but not yet completed.
    ctx.waitUntil(import("../lib/evidence-auto-complete").then(m=>m.completeFilledJourneys()).catch((e)=>console.error("Evidence auto-complete sweep failed", e)));
    ctx.waitUntil(import("../lib/booking-bin").then(m=>m.purgeExpiredBookings()).catch(()=>console.error("Booking archive sweep failed")));
    // Every 5 minutes: live AeroDataBox flight tracking sweep for confirmed airport pickups within 12h.
    ctx.waitUntil(
      import("../lib/modules/flight-tracking/aerodatabox")
        .then((m) =>
          m.sweepUpcomingFlights(_env as unknown as Record<string, unknown>, {
            scheduledAt: new Date(controller.scheduledTime),
          }),
        )
        .catch((e) => console.error("Flight tracking sweep failed", e instanceof Error ? e.message : "unknown")),
    );
    ctx.waitUntil(
      import("../lib/operations-automation")
        .then((m) => m.runOperationsAutomation(new Date(controller.scheduledTime)))
        .catch((e) => console.error("Operations automation failed", e)),
    );
  },
};

let maintenanceCache = { on: false, at: 0 };
/** Read from D1 at most every 20 seconds per worker. */
async function maintenanceOn(env: Env) {
  if (Date.now() - maintenanceCache.at < 20_000) return maintenanceCache.on;
  const row = await (env.DB as unknown as { prepare: (s: string) => { first: <T>() => Promise<T | null> } }).prepare("SELECT value FROM site_settings WHERE key='maintenance'").first<{ value: string }>().catch(() => null);
  maintenanceCache = { on: row?.value === "on", at: Date.now() };
  return maintenanceCache.on;
}

function withSecurityHeaders(response: Response, url: URL) {
    const secured = new Response(response.body, response);
    // Index the sole live origin; keep other workers.dev previews out of search.
    if (url.hostname.endsWith(".workers.dev") && url.hostname !== new URL(SITE_URL).hostname) secured.headers.set("X-Robots-Tag", "noindex, nofollow");
    secured.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    secured.headers.set("X-Content-Type-Options", "nosniff");
    // Only the chromeless partner quote widget (/embed/quote) may be framed by third-party sites;
    // every other route remains strictly fail-closed against clickjacking.
    const isEmbedQuote = url.pathname === "/embed/quote";
    if (isEmbedQuote) {
      secured.headers.delete("X-Frame-Options");
    } else {
      secured.headers.set("X-Frame-Options", "DENY");
    }
    secured.headers.set("Referrer-Policy", /^\/(trip|driver|partner|reviews\/submit)(\/|$)/.test(url.pathname) ? "no-referrer" : "strict-origin-when-cross-origin");
    if (/^\/partner(\/|$)/.test(url.pathname)) {
      secured.headers.set("Cache-Control", "no-store, private");
    }
    secured.headers.set("Permissions-Policy", "camera=(self), microphone=(), geolocation=(self)");
    // LINE's LIFF SDK and its API are allowed on /liff and /driver/bind-line pages only.
    const liff = /^\/(liff|driver\/bind-line)(\/|$)/.test(url.pathname);
    const csp = "default-src 'self'; img-src 'self' data: blob: https://*.google-analytics.com https://www.googletagmanager.com https://tile.openstreetmap.org https://maps.gstatic.com https://maps.googleapis.com https://*.googleusercontent.com https://upload.wikimedia.org; style-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://fonts.googleapis.com; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com https://static.cloudflareinsights.com https://cdnjs.cloudflare.com https://maps.googleapis.com https://maps.gstatic.com https://www.googletagmanager.com; connect-src 'self' https://api.open-meteo.com https://challenges.cloudflare.com https://cloudflareinsights.com https://router.project-osrm.org https://maps.googleapis.com https://*.googleapis.com https://maps.gstatic.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com; font-src 'self' data: https://fonts.gstatic.com; frame-src https://challenges.cloudflare.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
    let finalCsp = liff
      ? csp.replace("script-src 'self' 'unsafe-inline'", "script-src 'self' 'unsafe-inline' https://static.line-scdn.net").replace("connect-src 'self'", "connect-src 'self' https://api.line.me https://liff.line.me https://access.line.me https://*.line-scdn.net")
      : csp;
    if (isEmbedQuote) {
      finalCsp = finalCsp.replace("frame-ancestors 'none'", "frame-ancestors *");
    }
    secured.headers.set("Content-Security-Policy", finalCsp);
    return secured;
}

export default worker;

