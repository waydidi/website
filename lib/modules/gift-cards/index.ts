import { timingSafeEqual } from "node:crypto";
import { env } from "cloudflare:workers";
import { z } from "zod";
import type { SecurityDatabase } from "@/lib/worker-db";

export const GIFT_CARD_CURRENCY = "THB" as const;
export const GIFT_CARD_VALIDITY_DAYS = 365;

export const GIFT_CARD_STATUSES = [
  "pending_payment",
  "active",
  "redeemed",
  "void",
] as const;
export type GiftCardStatus = (typeof GIFT_CARD_STATUSES)[number];

export const GIFT_CARD_DENOMINATIONS = [
  {
    amountThb: 1000,
    amountMinor: 100_000,
    label: "฿1,000",
    tagline: "Airport arrival pickup",
    idealFor: "Suvarnabhumi (BKK) or Don Mueang (DMK) private sedan transfer",
  },
  {
    amountThb: 2500,
    amountMinor: 250_000,
    label: "฿2,500",
    tagline: "Intercity coastal ride",
    idealFor: "Bangkok ↔ Pattaya, Ayutthaya, or Phuket Airport ↔ resort round-trip",
  },
  {
    amountThb: 5000,
    amountMinor: 500_000,
    label: "฿5,000",
    tagline: "Family SUV or round-trip",
    idealFor: "Bangkok ↔ Hua Hin return or family SUV + airport Meet & Greet",
  },
  {
    amountThb: 10000,
    amountMinor: 1_000_000,
    label: "฿10,000",
    tagline: "VIP Thailand travel credit",
    idealFor: "Toyota Alphard VIP transfers, multi-city trips, or executive stays",
  },
] as const;

export type GiftCardDenominationThb = (typeof GIFT_CARD_DENOMINATIONS)[number]["amountThb"];

const DENOMINATION_MINOR_BY_THB: Readonly<Record<GiftCardDenominationThb, number>> = {
  1000: 100_000,
  2500: 250_000,
  5000: 500_000,
  10000: 1_000_000,
};

// 32 unambiguous uppercase alphanumeric characters (excludes I, O, 0, 1) -> exact 5-bit mask, zero modulo bias.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_PATTERN = /^WDG-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

const plainText = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .min(min, `${label} must be at least ${min} characters.`)
    .max(max, `${label} must be at most ${max} characters.`)
    .refine((value) => !/[<>]/.test(value), `${label} must be plain text.`);

export const giftCardDenominationSchema = z.union(
  [z.literal(1000), z.literal(2500), z.literal(5000), z.literal(10000)],
  { message: "Select one of the available gift card amounts (฿1,000, ฿2,500, ฿5,000, or ฿10,000)." },
);

export const giftCardCreateSchema = z
  .object({
    denominationThb: giftCardDenominationSchema,
    purchaserName: plainText(2, 80, "Your name"),
    purchaserEmail: z.string().trim().toLowerCase().email("Enter a valid sender email address.").max(254),
    recipientName: plainText(2, 80, "Recipient name"),
    recipientEmail: z.string().trim().toLowerCase().email("Enter a valid recipient email address.").max(254),
    personalMessage: z
      .string()
      .trim()
      .max(280, "Personal message must be 280 characters or fewer.")
      .refine((value) => !/[<>]/.test(value), "Personal message must be plain text.")
      .optional()
      .default(""),
    company: z.string().max(0, "Invalid submission.").optional(),
  })
  .strict();

export type GiftCardCreateInput = z.infer<typeof giftCardCreateSchema>;

export const giftCardValidateSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(4, "Enter a Waydidi gift card code.")
      .max(32, "Gift card code is too long."),
  })
  .strict();

export type GiftCardValidateInput = z.infer<typeof giftCardValidateSchema>;

export type GiftCardCreatedSummary = {
  id: string;
  code: string;
  amountMinor: number;
  remainingMinor: number;
  amountThb: number;
  remainingThb: number;
  currency: typeof GIFT_CARD_CURRENCY;
  recipientName: string;
  status: GiftCardStatus;
  expiresAt: string;
  createdAt: string;
};

export type GiftCardValidationResult =
  | {
      valid: true;
      redeemable: true;
      status: "active";
      codeMasked: string;
      currency: string;
      amountMinor: number;
      remainingMinor: number;
      amountThb: number;
      remainingThb: number;
      expiresAt: string;
      message: string;
    }
  | {
      valid: false;
      redeemable: false;
      status: "invalid" | "pending_payment" | "redeemed" | "void" | "expired";
      codeMasked?: string;
      currency?: string;
      amountMinor?: number;
      remainingMinor?: number;
      amountThb?: number;
      remainingThb?: number;
      expiresAt?: string;
      message: string;
    };

export function denominationMinorForThb(amountThb: GiftCardDenominationThb): number {
  return DENOMINATION_MINOR_BY_THB[amountThb];
}

export function normalizeGiftCardCode(raw: string): string {
  const compact = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (compact.startsWith("WDG") && compact.length === 15) {
    return `WDG-${compact.slice(3, 7)}-${compact.slice(7, 11)}-${compact.slice(11, 15)}`;
  }
  return raw.trim().toUpperCase();
}

export function isValidGiftCardCodeFormat(code: string): boolean {
  return CODE_PATTERN.test(normalizeGiftCardCode(code));
}

export function maskGiftCardCode(code: string): string {
  const normalized = normalizeGiftCardCode(code);
  if (!CODE_PATTERN.test(normalized)) return "WDG-••••-••••-••••";
  return `WDG-••••-••••-${normalized.slice(-4)}`;
}

/** Cryptographically random `WDG-XXXX-XXXX-XXXX` code using Web Crypto CSPRNG (60 bits of entropy). */
export function generateGiftCardCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  let chars = "";
  for (let i = 0; i < bytes.length; i += 1) {
    chars += CODE_ALPHABET[bytes[i] & 31];
  }
  return `WDG-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

/** Constant-time string equality backed by `crypto.timingSafeEqual`. */
export function codesMatchConstantTime(left: string, right: string): boolean {
  const leftBuf = Buffer.from(left, "utf8");
  const rightBuf = Buffer.from(right, "utf8");
  if (leftBuf.length !== rightBuf.length || leftBuf.length === 0) return false;
  return timingSafeEqual(leftBuf, rightBuf);
}

const defaultDb = () => env.DB as SecurityDatabase;

export async function ensureGiftCardsTable(database: SecurityDatabase = defaultDb()): Promise<void> {
  await database.batch([
    database.prepare(
      `CREATE TABLE IF NOT EXISTS gift_cards (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
        remaining_minor INTEGER NOT NULL CHECK(remaining_minor >= 0 AND remaining_minor <= amount_minor),
        currency TEXT NOT NULL DEFAULT 'THB',
        purchaser_name TEXT NOT NULL,
        purchaser_email TEXT NOT NULL,
        recipient_name TEXT NOT NULL,
        recipient_email TEXT NOT NULL,
        personal_message TEXT,
        status TEXT NOT NULL DEFAULT 'pending_payment' CHECK(status IN ('pending_payment', 'active', 'redeemed', 'void')),
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
    ),
    database.prepare("CREATE INDEX IF NOT EXISTS idx_gift_cards_status ON gift_cards(status)"),
    database.prepare("CREATE INDEX IF NOT EXISTS idx_gift_cards_purchaser_email ON gift_cards(purchaser_email)"),
    database.prepare("CREATE INDEX IF NOT EXISTS idx_gift_cards_created_at ON gift_cards(created_at)"),
  ]);
}

/**
 * Creates a server-validated Waydidi Ride Gift Card record in `pending_payment` state.
 * Prices are always derived server-side from `GIFT_CARD_DENOMINATIONS`; status can never be set by the client.
 */
export async function createGiftCard(
  input: GiftCardCreateInput,
  database: SecurityDatabase = defaultDb(),
  now: Date = new Date(),
): Promise<GiftCardCreatedSummary> {
  await ensureGiftCardsTable(database);
  const amountMinor = denominationMinorForThb(input.denominationThb);
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + GIFT_CARD_VALIDITY_DAYS * 86_400_000).toISOString();
  const personalMessage = input.personalMessage.trim() || null;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const id = crypto.randomUUID();
    const code = generateGiftCardCode();
    try {
      await database
        .prepare(
          `INSERT INTO gift_cards (
            id, code, amount_minor, remaining_minor, currency,
            purchaser_name, purchaser_email, recipient_name, recipient_email,
            personal_message, status, expires_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_payment', ?, ?)`,
        )
        .bind(
          id,
          code,
          amountMinor,
          amountMinor,
          GIFT_CARD_CURRENCY,
          input.purchaserName,
          input.purchaserEmail,
          input.recipientName,
          input.recipientEmail,
          personalMessage,
          expiresAt,
          createdAt,
        )
        .run();

      return {
        id,
        code,
        amountMinor,
        remainingMinor: amountMinor,
        amountThb: Math.round(amountMinor / 100),
        remainingThb: Math.round(amountMinor / 100),
        currency: GIFT_CARD_CURRENCY,
        recipientName: input.recipientName,
        status: "pending_payment",
        expiresAt,
        createdAt,
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes("UNIQUE") && attempt < 4) continue;
      throw error;
    }
  }

  throw new Error("GIFT_CARD_CODE_GENERATION_FAILED");
}

type GiftCardBalanceRow = {
  code: string;
  amount_minor: number;
  remaining_minor: number;
  currency: string;
  status: GiftCardStatus;
  expires_at: string;
};

/**
 * Looks up a gift card balance and redemption eligibility.
 * Fails closed and NEVER selects or exposes purchaser/recipient PII or personal messages.
 */
export async function validateGiftCard(
  rawCode: string,
  database: SecurityDatabase = defaultDb(),
  now: Date = new Date(),
): Promise<GiftCardValidationResult> {
  const normalized = normalizeGiftCardCode(rawCode);
  if (!CODE_PATTERN.test(normalized)) {
    return {
      valid: false,
      redeemable: false,
      status: "invalid",
      message: "Gift card code not found or invalid.",
    };
  }

  await ensureGiftCardsTable(database);
  const row = await database
    .prepare(
      `SELECT code, amount_minor, remaining_minor, currency, status, expires_at
       FROM gift_cards
       WHERE code = ?
       LIMIT 1`,
    )
    .bind(normalized)
    .first<GiftCardBalanceRow>();

  if (!row || !codesMatchConstantTime(row.code, normalized)) {
    return {
      valid: false,
      redeemable: false,
      status: "invalid",
      message: "Gift card code not found or invalid.",
    };
  }

  const base = {
    codeMasked: maskGiftCardCode(row.code),
    currency: row.currency,
    amountMinor: row.amount_minor,
    remainingMinor: row.remaining_minor,
    amountThb: Math.round(row.amount_minor / 100),
    remainingThb: Math.round(row.remaining_minor / 100),
    expiresAt: row.expires_at,
  };

  if (row.status === "void") {
    return {
      valid: false,
      redeemable: false,
      status: "void",
      ...base,
      remainingMinor: 0,
      remainingThb: 0,
      message: "This gift card has been voided and can no longer be redeemed.",
    };
  }

  if (row.status === "pending_payment") {
    return {
      valid: false,
      redeemable: false,
      status: "pending_payment",
      ...base,
      message: "This gift card is reserved and awaiting payment confirmation before activation.",
    };
  }

  if (row.status === "redeemed" || row.remaining_minor <= 0) {
    return {
      valid: false,
      redeemable: false,
      status: "redeemed",
      ...base,
      remainingMinor: 0,
      remainingThb: 0,
      message: "This gift card balance has already been fully redeemed.",
    };
  }

  if (row.expires_at < now.toISOString()) {
    return {
      valid: false,
      redeemable: false,
      status: "expired",
      ...base,
      message: "This gift card has expired.",
    };
  }

  return {
    valid: true,
    redeemable: true,
    status: "active",
    ...base,
    message: "Gift card is active and ready to redeem on Waydidi Thailand transfers.",
  };
}
