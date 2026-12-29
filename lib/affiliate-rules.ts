// Pure affiliate attribution, fraud prevention, tier, payout allocation, and date rules.
// Kept free of cloudflare:workers / database imports so unit tests run directly with `node --test`.

export const REF_COOKIE = "wd_ref";
export const REF_SUB_COOKIE = "wd_ref_sub";
export const REF_DAYS = 30;
export const DEFAULT_COMMISSION = 8;
export const DEFAULT_DISCOUNT = 5;
export const PAYOUT_HOLD_DAYS = 14;
export const DEFAULT_MIN_PAYOUT_THB = 1000;
export const MIN_PAYOUT_MIN_THB = 500;
export const MIN_PAYOUT_MAX_THB = 50_000;

export const PAYOUT_METHODS = ["promptpay", "thai_bank", "wise"] as const;
export type PayoutMethod = (typeof PAYOUT_METHODS)[number];

export const WHT_ENTITY_TYPES = ["thai_individual", "thai_company", "foreign_no_wht"] as const;
export type WhtEntityType = (typeof WHT_ENTITY_TYPES)[number];

export function defaultWhtBpsForEntity(entity: WhtEntityType): number {
  return entity === "foreign_no_wht" ? 0 : 300;
}

/** Normalize a Thai 13-digit Tax ID / National ID (strips hyphens/spaces), returning null if invalid. */
export function normalizeThaiTaxId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  return /^\d{13}$/.test(digits) ? digits : null;
}

/** Mask an account number or tax ID using only its stored last 4 characters. */
export function maskSecretTail(last4: string | null | undefined, dots = 6): string {
  const tail = (last4 ?? "").trim();
  if (!tail) return "";
  return `${"•".repeat(dots)}${tail.slice(-4)}`;
}

export const TIERS = [
  { id: "starter", name: "Starter", rides: 0, bonus: 0 },
  { id: "silver", name: "Silver", rides: 10, bonus: 2 },
  { id: "gold", name: "Gold", rides: 30, bonus: 4 },
] as const;

export function tierFor(completedRides: number) {
  const rides = Math.max(0, Math.floor(completedRides));
  const i = TIERS.reduce((best, t, idx) => (rides >= t.rides ? idx : best), 0);
  return {
    tier: TIERS[i],
    next: TIERS[i + 1] ?? null,
    ridesToNext: TIERS[i + 1] ? TIERS[i + 1].rides - rides : 0,
  };
}

export function effectiveRate(a: { commission_percent: number }, completedRides: number) {
  return a.commission_percent + tierFor(completedRides).tier.bonus;
}

export const cleanSlug = (v: string) => v.trim().toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40);
export const cleanCode = (v: string) => v.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
export const isSlug = (v: string) => /^[a-z0-9][a-z0-9-]{1,39}$/.test(v);

/** Normalize an incoming `?ref=` query value (case-insensitive) into a safe cookie/lookup value, or null. */
export function normalizeRefParam(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9-]{1,40}$/.test(normalized) ? normalized : null;
}

/** Dash-insensitive lowercase key used when matching `?ref=` against Partner Hub referral codes (e.g. WD-ABC123). */
export function normalizeRefKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Normalize a SubID / campaign tag (`?subid=`, `sub_id`, or `utm_campaign`) into a safe 1..40 char lowercase tag, or null. */
export function normalizeSubId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^[a-z0-9][a-z0-9_-]{0,39}$/i.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

/** Read and normalize the remembered SubID from the `wd_ref_sub` cookie. */
export function subIdFromRequest(request: Request): string | null {
  const m = (request.headers.get("cookie") ?? "").match(/(?:^|;\s*)wd_ref_sub=([A-Za-z0-9_-]{1,40})(?:;|$)/);
  return m ? normalizeSubId(m[1]) : null;
}

/** Resolve SubID from a landing URL containing `?ref=` (`subid` -> `sub_id` -> `utm_campaign`). */
export function resolveSubIdFromUrl(url: URL): string | null {
  const candidate =
    url.searchParams.get("subid") ??
    url.searchParams.get("sub_id") ??
    url.searchParams.get("utm_campaign");
  return normalizeSubId(candidate);
}

/**
 * Extract explicit partner referral attribution from WhatsApp or chat message text.
 * Supports `Ref: #mint`, `Ref: mint`, `[ref:mint]`, `ref=mint`, `?ref=mint&subid=ig-bio`,
 * and optional `subid=tag` / `sub_id=tag` / `subid:tag` markers.
 */
export function extractRefFromText(text: string | null | undefined): { ref: string; subId: string | null } | null {
  if (!text) return null;
  const trimmed = text.trim();
  if (!trimmed) return null;

  const refMatch =
    trimmed.match(/\[\s*ref\s*[:=]\s*#?([a-z0-9][a-z0-9-]{1,40})\s*\]/i) ??
    trimmed.match(/(?:^|[\s(?&])ref\s*[:=]\s*#?([a-z0-9][a-z0-9-]{1,40})(?=$|[\s)\].,;!?&/#])/i);
  if (!refMatch) return null;
  const ref = normalizeRefParam(refMatch[1]);
  if (!ref) return null;

  const subMatch =
    trimmed.match(/\[\s*sub_?id\s*[:=]\s*([a-z0-9][a-z0-9_-]{0,39})\s*\]/i) ??
    trimmed.match(/(?:^|[\s(?&])sub_?id\s*[:=]\s*([a-z0-9][a-z0-9_-]{0,39})(?=$|[\s)\].,;!?&])/i);
  const subId = subMatch ? normalizeSubId(subMatch[1]) : null;
  return { ref, subId };
}

/** Bangkok calendar date cutoff for the 14-day post-ride refund hold (`pickup_date <= cutoff` is mature/payable). */
export function payoutHoldCutoffDate(nowMs = Date.now(), holdDays = PAYOUT_HOLD_DAYS): string {
  return bangkokDaysAgo(holdDays, nowMs);
}

/** True when a completed booking's pickup date is on or before the 14-day refund hold cutoff. */
export function isBookingPastHold(
  pickupDate: string | null | undefined,
  nowMs = Date.now(),
  holdDays = PAYOUT_HOLD_DAYS,
): boolean {
  if (!pickupDate || !/^\d{4}-\d{2}-\d{2}$/.test(pickupDate)) return false;
  return pickupDate <= payoutHoldCutoffDate(nowMs, holdDays);
}

const BOT_UA_RE =
  /(?:facebookexternalhit|facebot|twitterbot|linkedinbot|telegrambot|slackbot|discordbot|line-poker|whatsapp\/|applebot|googlebot|bingbot|bingpreview|duckduckbot|baiduspider|yandex|slurp|petalbot|bytespider|ahrefsbot|semrushbot|mj12bot|dotbot|gptbot|claudebot|anthropic-ai|ccbot|oai-searchbot|perplexitybot|headlesschrome|lighthouse|pagespeed|gtmetrix|pingdom|uptimerobot|statuscake|mediapartners|ia_archiver|exabot|sogou|crawler|spider|scraper|\bbot\b|^curl\/|^wget\/|python-requests|go-http-client|axios\/|node-fetch|undici)/i;

/**
 * Detect automated crawlers, link-preview fetchers, and headless monitors.
 * Preserves real in-app human browsers (LINE, Facebook FBAN/FBAV, Instagram).
 */
export function isBotUserAgent(userAgent: string | null | undefined): boolean {
  const ua = (userAgent ?? "").trim();
  if (!ua) return true;
  return BOT_UA_RE.test(ua);
}

/** Detect browser prefetch / prerender requests that should not inflate affiliate clicks or set cookies. */
export function isPrefetchRequest(headers: Pick<Headers, "get">): boolean {
  for (const name of ["purpose", "sec-purpose", "x-purpose", "x-moz"]) {
    const val = headers.get(name);
    if (val && /\b(prefetch|prerender|preview)\b/i.test(val)) return true;
  }
  if (headers.get("next-router-prefetch") === "1") return true;
  return false;
}

/**
 * Canonicalize an email for self-referral checks:
 * - Lowercase & trim
 * - Strip `+alias` tags from the local part across all domains
 * - Normalize `googlemail.com` -> `gmail.com` and strip `.` dots from Gmail local parts
 */
export function normalizeEmailForSelfReferral(email: string | null | undefined): string {
  const trimmed = (email ?? "").trim().toLowerCase();
  const at = trimmed.lastIndexOf("@");
  if (at <= 0 || at === trimmed.length - 1) return trimmed;
  let local = trimmed.slice(0, at);
  let domain = trimmed.slice(at + 1);
  if (domain === "googlemail.com") domain = "gmail.com";
  const plus = local.indexOf("+");
  if (plus > 0) local = local.slice(0, plus);
  if (domain === "gmail.com") local = local.replace(/\./g, "");
  return `${local}@${domain}`;
}

const phoneTail = (phone: string | null | undefined) => (phone ?? "").replace(/\D/g, "").slice(-9);

/** Prevent partners from earning commissions on their own bookings (including Gmail dot/+alias and signed-in account email). */
export function isSelfReferralMatch(
  partner: { email?: string | null; phone?: string | null },
  customer: { email?: string | null; phone?: string | null; accountEmail?: string | null },
): boolean {
  const partnerEmail = normalizeEmailForSelfReferral(partner.email);
  if (partnerEmail) {
    const checkoutEmail = normalizeEmailForSelfReferral(customer.email);
    const signedInEmail = normalizeEmailForSelfReferral(customer.accountEmail);
    if ((checkoutEmail && checkoutEmail === partnerEmail) || (signedInEmail && signedInEmail === partnerEmail)) {
      return true;
    }
  }
  const partnerPhone = phoneTail(partner.phone);
  const customerPhone = phoneTail(customer.phone);
  if (partnerPhone.length >= 8 && customerPhone.length >= 8 && partnerPhone === customerPhone) {
    return true;
  }
  return false;
}

/**
 * Build candidate slug and promo code for a new affiliate application.
 * Fixes double-digit suffix bug: if the requested base already ends with a digit (e.g. `ALEXTHAI5`),
 * attempt 0 keeps `ALEXTHAI5` instead of producing `ALEXTHAI55`.
 */
export function buildCandidateSlugAndCode(
  wanted: string,
  name: string,
  attempt: number,
  defaultDiscount = DEFAULT_DISCOUNT,
): { slug: string; code: string } {
  const rawBase = cleanSlug(wanted) || cleanSlug(name.replace(/\s+/g, "-")) || "partner";
  const base = rawBase.replace(/^-+|-+$/g, "").slice(0, 30) || "partner";
  const slug = attempt === 0 ? base : `${base}-${attempt + 1}`;
  const stem = cleanCode(base).slice(0, 14) || "PARTNER";
  let code: string;
  if (attempt === 0) {
    code = /\d$/.test(stem) ? cleanCode(stem) : cleanCode(`${stem.slice(0, 12)}${defaultDiscount}`);
  } else {
    code = /\d$/.test(stem)
      ? cleanCode(`${stem.slice(0, 12)}${attempt + 1}`)
      : cleanCode(`${stem.slice(0, 11)}${attempt + 1}${defaultDiscount}`);
  }
  return { slug, code };
}

export const affiliateDiscount = (fare: number, percent: number) =>
  Math.max(0, Math.round((fare * percent) / 100));

export const affiliateCommission = (fareAfterDiscount: number, percent: number) =>
  Math.max(0, Math.round((fareAfterDiscount * percent) / 100));

const BANGKOK_OFFSET_MS = 7 * 3_600_000;

export function bangkokNowIso(nowMs = Date.now()): string {
  return new Date(nowMs + BANGKOK_OFFSET_MS).toISOString();
}

export function bangkokToday(nowMs = Date.now()): string {
  return bangkokNowIso(nowMs).slice(0, 10);
}

export function bangkokDaysAgo(days: number, nowMs = Date.now()): string {
  return new Date(nowMs + BANGKOK_OFFSET_MS - days * 86_400_000).toISOString().slice(0, 10);
}

export function bangkokMonthStart(nowMs = Date.now()): string {
  return `${bangkokNowIso(nowMs).slice(0, 7)}-01`;
}

/** ISO UTC timestamp representing `YYYY-MM-01T00:00:00+07:00` for SQL comparisons against UTC ISO `created_at`. */
export function bangkokMonthStartUtcIso(nowMs = Date.now()): string {
  const monthStart = bangkokMonthStart(nowMs);
  return new Date(`${monthStart}T00:00:00+07:00`).toISOString();
}

/** Only active and paused partners may view their signed dashboard; applied and declined partners are blocked. */
export function isDashboardAccessibleStatus(status: string | null | undefined): boolean {
  return status === "active" || status === "paused";
}

/** Plain Edit cannot activate an `applied` partner; approval must go through the Approve workflow. */
export function canAdminEditAffiliateTransition(currentStatus: string, requestedStatus: string): boolean {
  if (currentStatus === "applied" && requestedStatus === "active") return false;
  return true;
}

/** Explicit customer-typed promo/partner code takes precedence over a passive `wd_store` cookie. */
export function shouldSkipPassiveStorefront(
  explicitStoreSlug: string | null | undefined,
  promoCode: string | null | undefined,
): boolean {
  return Boolean(!explicitStoreSlug && promoCode && promoCode.trim().length > 0);
}

/** Prevent passive `?ref=` link attribution from stacking with a member `FRIEND...` or guest `RIDE...` share code. */
export function shouldDropPassiveLinkForReferral(
  promoId: string | null | undefined,
  via: "link" | "code" | null | undefined,
): boolean {
  return Boolean(via === "link" && promoId && (promoId.startsWith("referral:") || promoId.startsWith("posttrip:")));
}

/**
 * Determine whether a passive `?ref=` link should automatically apply the partner's discount.
 * Strict anti-stacking: never triggers when the customer explicitly supplied any promo/referral code.
 */
export function shouldAutoApplyLinkDiscount(input: {
  hasExplicitPromoCode: boolean;
  autoApplyDiscount: boolean | number | null | undefined;
  discountPercent: number | null | undefined;
}): boolean {
  if (input.hasExplicitPromoCode) return false;
  if (!input.autoApplyDiscount) return false;
  return Number(input.discountPercent ?? 0) > 0;
}

/** Calculate proportional or full commission clawback (in whole THB, non-negative) when a booking is refunded. */
export function computeRefundClawbackThb(
  originalCommissionThb: number,
  refundedMinor: number,
  originalMinor: number,
): number {
  if (!Number.isFinite(originalCommissionThb) || originalCommissionThb <= 0) return 0;
  if (!Number.isFinite(refundedMinor) || refundedMinor <= 0) return 0;
  if (!Number.isFinite(originalMinor) || originalMinor <= 0 || refundedMinor >= originalMinor) {
    return Math.round(originalCommissionThb);
  }
  return Math.min(Math.round(originalCommissionThb), Math.round((originalCommissionThb * refundedMinor) / originalMinor));
}

export type PayoutAllocationItem = {
  sourceType: "commission";
  sourceId: string;
  bookingReference: string | null;
  amountMinor: number;
};

/**
 * Build strictly positive `payout_items` (required by `payout_items.amount_minor > 0` CHECK constraint)
 * whose sum equals `rawGrossMinor + adjustmentsMinor`, applying any negative clawback adjustments first.
 */
export function allocatePayoutItemsWithClawbacks(
  rows: ReadonlyArray<{ bookingReference: string; commissionThb: number }>,
  adjustments: ReadonlyArray<{ id: string; bookingReference: string | null; amountThb: number }>,
):
  | {
      ok: true;
      grossMinor: number;
      rawGrossMinor: number;
      adjustmentsMinor: number;
      items: PayoutAllocationItem[];
      settledBookingRefs: string[];
      settledAdjustmentIds: string[];
    }
  | {
      ok: false;
      reason: "EMPTY" | "NET_NON_POSITIVE";
      rawGrossThb: number;
      adjustmentsThb: number;
    } {
  const payableRows = rows.filter((r) => Number.isFinite(r.commissionThb) && r.commissionThb > 0);
  const rawGrossThb = payableRows.reduce((sum, r) => sum + Math.round(r.commissionThb), 0);
  const adjustmentsThb = adjustments.reduce((sum, a) => sum + Math.round(a.amountThb), 0);

  if (payableRows.length === 0 && adjustmentsThb <= 0) {
    return { ok: false, reason: "EMPTY", rawGrossThb, adjustmentsThb };
  }

  const netGrossThb = rawGrossThb + adjustmentsThb;
  if (netGrossThb <= 0) {
    return { ok: false, reason: "NET_NON_POSITIVE", rawGrossThb, adjustmentsThb };
  }

  let remainingClawbackMinor = adjustments
    .filter((a) => a.amountThb < 0)
    .reduce((sum, a) => sum + Math.round(-a.amountThb) * 100, 0);

  const items: PayoutAllocationItem[] = [];

  for (const row of payableRows) {
    let minor = Math.round(row.commissionThb) * 100;
    if (remainingClawbackMinor > 0) {
      const deduct = Math.min(minor, remainingClawbackMinor);
      minor -= deduct;
      remainingClawbackMinor -= deduct;
    }
    if (minor > 0) {
      items.push({
        sourceType: "commission",
        sourceId: `aff:${row.bookingReference}`,
        bookingReference: row.bookingReference,
        amountMinor: minor,
      });
    }
  }

  for (const adj of adjustments) {
    if (adj.amountThb <= 0) continue;
    let minor = Math.round(adj.amountThb) * 100;
    if (remainingClawbackMinor > 0) {
      const deduct = Math.min(minor, remainingClawbackMinor);
      minor -= deduct;
      remainingClawbackMinor -= deduct;
    }
    if (minor > 0) {
      items.push({
        sourceType: "commission",
        sourceId: `aff-adj:${adj.id}`,
        bookingReference: adj.bookingReference,
        amountMinor: minor,
      });
    }
  }

  const grossMinor = items.reduce((sum, item) => sum + item.amountMinor, 0);
  if (items.length === 0 || grossMinor <= 0) {
    return { ok: false, reason: "NET_NON_POSITIVE", rawGrossThb, adjustmentsThb };
  }

  return {
    ok: true,
    grossMinor,
    rawGrossMinor: rawGrossThb * 100,
    adjustmentsMinor: adjustmentsThb * 100,
    items,
    settledBookingRefs: payableRows.map((r) => r.bookingReference),
    settledAdjustmentIds: adjustments.map((a) => a.id),
  };
}

// ---- Wave 3 (P2): Performance Analytics, Zero-PII CSV Statements & S2S Postback SSRF Guard ----

export const ANALYTICS_RANGES = ["7d", "30d", "90d", "all"] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

export function parseAnalyticsRange(raw: string | null | undefined): AnalyticsRange {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "7d" || v === "30d" || v === "90d" || v === "all") return v;
  return "30d";
}

export function analyticsRangeDays(range: AnalyticsRange): number | null {
  if (range === "7d") return 7;
  if (range === "30d") return 30;
  if (range === "90d") return 90;
  return null;
}

export type AnalyticsKpis = {
  clicks: number;
  bookings: number;
  completedBookings: number;
  conversionRatePct: number;
  epcThb: number;
  aovThb: number;
  grossSalesThb: number;
  commissionThb: number;
};

export function computeAnalyticsKpis(input: {
  clicks: number;
  bookings: number;
  completedBookings: number;
  grossSalesThb: number;
  commissionThb: number;
}): AnalyticsKpis {
  const clicks = Math.max(0, Math.round(Number(input.clicks) || 0));
  const bookings = Math.max(0, Math.round(Number(input.bookings) || 0));
  const completedBookings = Math.max(0, Math.round(Number(input.completedBookings) || 0));
  const grossSalesThb = Math.max(0, Math.round(Number(input.grossSalesThb) || 0));
  const commissionThb = Math.max(0, Math.round(Number(input.commissionThb) || 0));

  const conversionRatePct = clicks > 0 ? Math.round((bookings / clicks) * 1000) / 10 : 0;
  const epcThb = clicks > 0 ? Math.round((commissionThb / clicks) * 100) / 100 : 0;
  const aovThb = bookings > 0 ? Math.round(grossSalesThb / bookings) : 0;

  return {
    clicks,
    bookings,
    completedBookings,
    conversionRatePct,
    epcThb,
    aovThb,
    grossSalesThb,
    commissionThb,
  };
}

/**
 * Neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`, tab, CR even after leading whitespace)
 * and escape per RFC-4180 for safe CSV download in Excel/Sheets.
 */
export function csvEscapeCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (/^\s*[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/** Short privacy-safe place label for partner statements (keeps first segment, strips long street details). */
export function shortPlaceLabel(raw: string | null | undefined): string {
  const cleaned = (raw ?? "").replace(/[\r\n\t]+/g, " ").trim();
  if (!cleaned) return "Thailand";
  const firstSegment = cleaned.split(",")[0]?.trim() || cleaned;
  return firstSegment.slice(0, 60);
}

/** Validate `month` param (`YYYY-MM`) for statements; empty defaults to current Bangkok month, invalid -> null. */
export function parseStatementMonth(raw: string | null | undefined, nowMs = Date.now()): string | null {
  if (raw === null || raw === undefined || raw.trim() === "") {
    return bangkokNowIso(nowMs).slice(0, 7);
  }
  const trimmed = raw.trim();
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(trimmed) ? trimmed : null;
}

const POSTBACK_BLOCKED_EXACT_HOSTS = new Set([
  "localhost",
  "metadata",
  "metadata.google.internal",
  "instance-data",
]);

const POSTBACK_BLOCKED_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".home.arpa",
  ".arpa",
];

/**
 * Strict SSRF validator for partner S2S postback webhook URLs:
 * - Strictly `https:`, max 500 chars, no embedded credentials, default/443 port only
 * - Blocks localhost, `.local`/`.internal`/`.home.arpa`, cloud metadata hosts,
 *   and ALL raw IPv4 (decimal/octal/hex/int) and IPv6 literals.
 */
export function validatePostbackUrl(
  raw: string | null | undefined,
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return { ok: false, error: "Postback URL is required." };
  if (trimmed.length > 500) return { ok: false, error: "Postback URL must be at most 500 characters." };

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Enter a valid HTTPS postback URL." };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Postback URL must use HTTPS." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "Postback URL must not contain credentials." };
  }
  if (parsed.port !== "" && parsed.port !== "443") {
    return { ok: false, error: "Postback URL must use the default HTTPS port (443)." };
  }

  const rawHost = parsed.hostname.toLowerCase();
  if (!rawHost || rawHost.endsWith(".")) {
    return { ok: false, error: "Enter a valid public hostname." };
  }
  if (rawHost.startsWith("[") || rawHost.includes(":")) {
    return { ok: false, error: "IPv6 literals are not allowed for postback URLs." };
  }
  if (
    POSTBACK_BLOCKED_EXACT_HOSTS.has(rawHost) ||
    POSTBACK_BLOCKED_SUFFIXES.some((suffix) => rawHost.endsWith(suffix))
  ) {
    return { ok: false, error: "Private or local hostnames are not allowed for postback URLs." };
  }

  const labels = rawHost.split(".");
  if (labels.length < 2) {
    return { ok: false, error: "Postback URL must use a public domain name." };
  }
  // Reject IPv4 literals (standard dotted decimal, octal, hex, or integer encodings)
  const lastLabel = labels[labels.length - 1];
  if (/^\d+$/.test(lastLabel) || /^0x[0-9a-f]+$/i.test(lastLabel)) {
    return { ok: false, error: "Raw IP addresses are not allowed for postback URLs." };
  }
  if (!/^[a-z]{2,63}$/.test(lastLabel)) {
    return { ok: false, error: "Postback URL must end with a valid public domain TLD." };
  }
  for (const label of labels) {
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) {
      return { ok: false, error: "Postback URL contains an invalid hostname." };
    }
  }

  return { ok: true, url: parsed.toString() };
}
