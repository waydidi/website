import { z } from "zod";
import { partnerPasswordSchema, partnerUsernameSchema } from "@/lib/partner-hub-auth-rules";

// Pure Partner Hub validation, commission, and PDPA masking rules.
// Kept free of runtime/database imports so unit tests run directly with `node --test`.

export const PARTNER_CATEGORIES = ["hotel", "store"] as const;
export type PartnerCategory = (typeof PARTNER_CATEGORIES)[number];

export const PARTNER_STATUSES = ["pending", "approved", "paused", "declined"] as const;
export type PartnerStatus = (typeof PARTNER_STATUSES)[number];

export const PARTNER_BOOKING_FILTERS = [
  "all",
  "upcoming",
  "confirmed",
  "pending",
  "completed",
  "cancelled",
] as const;
export type PartnerBookingFilter = (typeof PARTNER_BOOKING_FILTERS)[number];

export const PARTNER_COMMISSION_FILTERS = [
  "all",
  "awaiting_payout",
  "paid",
  "pending",
  "cancelled",
] as const;
export type PartnerCommissionFilter = (typeof PARTNER_COMMISSION_FILTERS)[number];

export const PARTNER_DEFAULT_COMMISSION_PERCENT = 8;
export const PARTNER_DEFAULT_DISCOUNT_PERCENT = 5;

export const PARTNER_MUTABLE_SETTINGS_FIELDS = ["address", "phone", "category"] as const;

export const PARTNER_PHONE_REGEX = /^\+?[0-9\s\-()]{7,20}$/;

export const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
} as const;

const plainText = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .min(min, `${label} must be at least ${min} characters.`)
    .max(max, `${label} must be at most ${max} characters.`)
    .refine((value) => !/[<>]/.test(value), `${label} must be plain text.`);

export const partnerCategorySchema = z.enum(PARTNER_CATEGORIES, {
  message: "Category must be either hotel or store.",
});

export const partnerPhoneSchema = z
  .string()
  .trim()
  .regex(PARTNER_PHONE_REGEX, "Enter a valid phone number.");

export const partnerAddressSchema = plainText(5, 300, "Address");

export const partnerApplySchema = z
  .object({
    businessName: plainText(2, 120, "Business name"),
    contactName: plainText(2, 80, "Contact name"),
    email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254),
    phone: partnerPhoneSchema,
    address: partnerAddressSchema,
    category: partnerCategorySchema,
    username: partnerUsernameSchema.optional(),
    password: partnerPasswordSchema.optional(),
    agree: z.literal(true, { message: "Please accept the partner terms." }),
    turnstileToken: z.string().trim().max(4096).optional(),
    company: z.string().max(0, "Invalid submission.").optional(), // honeypot
  })
  .strict()
  .refine((data) => !data.username || Boolean(data.password), {
    path: ["password"],
    message: "Set a password when choosing a partner ID.",
  });

export type PartnerApplyInput = z.infer<typeof partnerApplySchema>;

export const partnerSettingsPatchSchema = z
  .object({
    address: partnerAddressSchema.optional(),
    phone: partnerPhoneSchema.optional(),
    category: partnerCategorySchema.optional(),
  })
  .strict()
  .refine(
    (data) => data.address !== undefined || data.phone !== undefined || data.category !== undefined,
    { message: "Provide at least one field to update." },
  );

export type PartnerSettingsPatchInput = z.infer<typeof partnerSettingsPatchSchema>;

export const partnerBookingsQuerySchema = z.object({
  status: z.enum(PARTNER_BOOKING_FILTERS).default("all"),
  q: z.string().trim().max(80).default(""),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});

export type PartnerBookingsQuery = z.infer<typeof partnerBookingsQuerySchema>;

export const partnerHistoryQuerySchema = z.object({
  q: z.string().trim().max(80).default(""),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});

export type PartnerHistoryQuery = z.infer<typeof partnerHistoryQuerySchema>;

export const partnerCommissionQuerySchema = z.object({
  status: z.enum(PARTNER_COMMISSION_FILTERS).default("all"),
  q: z.string().trim().max(80).default(""),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});

export type PartnerCommissionQuery = z.infer<typeof partnerCommissionQuerySchema>;

export const PARTNER_HUB_MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export const partnerHubPayoutMonthSchema = z
  .string()
  .trim()
  .regex(PARTNER_HUB_MONTH_REGEX, "Invalid month format. Use YYYY-MM.");

export const adminPartnerHubPayoutSchema = z
  .object({
    partnerId: z.string().trim().min(1, "Partner ID is required.").max(100, "Partner ID is too long."),
    month: partnerHubPayoutMonthSchema.optional(),
    whtBps: z
      .number()
      .int("WHT basis points must be an integer between 0 and 1500.")
      .min(0, "WHT basis points must be an integer between 0 and 1500.")
      .max(1500, "WHT basis points must be an integer between 0 and 1500.")
      .nullable()
      .optional(),
    transferReference: z
      .string()
      .trim()
      .max(120, "Transfer reference must be at most 120 characters.")
      .nullable()
      .optional(),
    includeHeld: z.boolean().optional().default(false),
    idempotencyKey: z
      .string()
      .trim()
      .max(120, "Idempotency key must be at most 120 characters.")
      .optional(),
  })
  .strict();

export type AdminPartnerHubPayoutInput = z.infer<typeof adminPartnerHubPayoutSchema>;

export type PartnerCommissionState = "pending" | "earned" | "cancelled";
export type PartnerCommissionPayoutStatus = "paid" | "awaiting_payout" | "pending" | "cancelled";

export function partnerCommissionState(bookingStatus: string): PartnerCommissionState {
  if (bookingStatus === "completed") return "earned";
  if (bookingStatus === "cancelled" || bookingStatus === "no_show" || bookingStatus === "binned") {
    return "cancelled";
  }
  return "pending";
}

export function partnerCommissionPayoutStatus(
  bookingStatus: string,
  settledAt: string | null | undefined,
): PartnerCommissionPayoutStatus {
  const state = partnerCommissionState(bookingStatus);
  if (state === "cancelled") return "cancelled";
  if (state === "earned") return settledAt ? "paid" : "awaiting_payout";
  return "pending";
}

export function summarizePartnerCommissions(
  entries: ReadonlyArray<{ commissionMinor: number; payoutStatus: PartnerCommissionPayoutStatus }>,
) {
  let totalEarnedMinor = 0;
  let paidOutMinor = 0;
  let awaitingPayoutMinor = 0;
  let pendingMinor = 0;
  let earnedCount = 0;
  let paidCount = 0;
  let awaitingPayoutCount = 0;
  let pendingCount = 0;
  let cancelledCount = 0;

  for (const entry of entries) {
    const minor = Number.isSafeInteger(entry.commissionMinor) && entry.commissionMinor > 0 ? entry.commissionMinor : 0;
    if (entry.payoutStatus === "paid") {
      totalEarnedMinor += minor;
      paidOutMinor += minor;
      earnedCount += 1;
      paidCount += 1;
    } else if (entry.payoutStatus === "awaiting_payout") {
      totalEarnedMinor += minor;
      awaitingPayoutMinor += minor;
      earnedCount += 1;
      awaitingPayoutCount += 1;
    } else if (entry.payoutStatus === "pending") {
      pendingMinor += minor;
      pendingCount += 1;
    } else {
      cancelledCount += 1;
    }
  }

  return {
    totalEarnedMinor,
    paidOutMinor,
    awaitingPayoutMinor,
    pendingMinor,
    earnedCount,
    paidCount,
    awaitingPayoutCount,
    pendingCount,
    cancelledCount,
  };
}

export function isSelfDealing(partnerEmail: string | null | undefined, customerEmail: string | null | undefined): boolean {
  const p = (partnerEmail ?? "").trim().toLowerCase();
  const c = (customerEmail ?? "").trim().toLowerCase();
  return p.length > 0 && p === c;
}

/**
 * Integer satang (minor unit) conversion from integer THB total.
 */
export function thbToMinor(totalThb: number): number {
  if (!Number.isFinite(totalThb) || totalThb < 0) return 0;
  return Math.round(totalThb * 100);
}

/**
 * Server-only commission calculation in integer satang.
 * Cancelled / no-show / binned bookings and partner self-bookings always yield 0.
 */
export function computePartnerCommissionMinor(params: {
  totalThb: number;
  commissionPercent: number;
  bookingStatus: string;
  partnerEmail: string;
  customerEmail: string;
}): number {
  if (partnerCommissionState(params.bookingStatus) === "cancelled") return 0;
  if (isSelfDealing(params.partnerEmail, params.customerEmail)) return 0;
  if (!Number.isFinite(params.commissionPercent) || params.commissionPercent <= 0) return 0;
  const totalMinor = thbToMinor(params.totalThb);
  return Math.max(0, Math.round((totalMinor * params.commissionPercent) / 100));
}

/**
 * Enforces 0 commission on cancelled/no_show/binned or self-dealing bookings
 * when projecting stored partner_bookings rows.
 */
export function effectivePartnerCommissionMinor(params: {
  storedCommissionMinor: number;
  bookingStatus: string;
  partnerEmail: string;
  customerEmail: string;
}): number {
  if (partnerCommissionState(params.bookingStatus) === "cancelled") return 0;
  if (isSelfDealing(params.partnerEmail, params.customerEmail)) return 0;
  if (!Number.isSafeInteger(params.storedCommissionMinor) || params.storedCommissionMinor <= 0) {
    return 0;
  }
  return params.storedCommissionMinor;
}

/** PDPA-safe email masking: "alice@example.com" -> "a***@example.com". */
export function maskEmail(email: string | null | undefined): string | null {
  const trimmed = (email ?? "").trim();
  const at = trimmed.indexOf("@");
  if (at <= 0 || at === trimmed.length - 1) return null;
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  return `${local[0]}***@${domain}`;
}

/** PDPA-safe phone masking: "+66 81-234-5678" -> "***5678". */
export function maskPhone(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 4) return null;
  return `***${digits.slice(-4)}`;
}

/** Convert Zod validation issues into a clean client-safe error payload. */
export function formatZodError(error: z.ZodError): {
  error: string;
  fieldErrors: Record<string, string>;
} {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  const firstMessage = error.issues[0]?.message ?? "Invalid request payload.";
  return { error: firstMessage, fieldErrors };
}

/** Generate a clean uppercase referral code base from business name. */
export function normalizeReferralPrefix(businessName: string): string {
  const cleaned = businessName
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
  return cleaned.length >= 3 ? cleaned : "PARTNER";
}
