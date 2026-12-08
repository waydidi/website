import { env } from "cloudflare:workers";
import { z } from "zod";
import { PII_COLUMNS, sealPii } from "@/lib/pii";
import type { SecurityDatabase } from "@/lib/worker-db";
import {
  DEFAULT_MIN_PAYOUT_THB,
  MIN_PAYOUT_MAX_THB,
  MIN_PAYOUT_MIN_THB,
  PAYOUT_METHODS,
  WHT_ENTITY_TYPES,
  defaultWhtBpsForEntity,
  maskSecretTail,
  normalizeThaiTaxId,
  type PayoutMethod,
  type WhtEntityType,
} from "@/lib/affiliate-rules";

export type PayoutOwnerType = "affiliate" | "partner_hub";

export type PayoutProfileDto = {
  configured: boolean;
  method: PayoutMethod;
  accountName: string;
  bankName: string | null;
  accountNumberMasked: string;
  whtEntityType: WhtEntityType;
  defaultWhtBps: number;
  taxIdMasked: string | null;
  minPayoutThb: number;
  updatedAt: string | null;
};

export type PayoutSummaryDto = {
  configured: boolean;
  method: PayoutMethod;
  accountName: string;
  bankName: string | null;
  accountNumberMasked: string;
  whtEntityType: WhtEntityType;
  defaultWhtBps: number;
};

type PayoutProfileRow = {
  owner_type: PayoutOwnerType;
  owner_id: string;
  method: PayoutMethod;
  account_name: string;
  bank_name: string | null;
  account_number_enc: string;
  account_last4: string;
  wht_entity_type: WhtEntityType;
  tax_id_enc: string | null;
  tax_id_last4: string | null;
  min_payout_thb: number;
  created_at: string;
  updated_at: string;
};

const db = (): SecurityDatabase => env.DB as unknown as SecurityDatabase;

const readyByDb = new WeakMap<object, Promise<unknown>>();

export function ensurePayoutProfileTable(database: SecurityDatabase = db()) {
  const existing = readyByDb.get(database as unknown as object);
  if (existing) return existing;
  const p = database
    .prepare(
      `CREATE TABLE IF NOT EXISTS partner_payout_profiles (
        owner_type TEXT NOT NULL CHECK (owner_type IN ('affiliate', 'partner_hub')),
        owner_id TEXT NOT NULL,
        method TEXT NOT NULL CHECK (method IN ('promptpay', 'thai_bank', 'wise')),
        account_name TEXT NOT NULL,
        bank_name TEXT,
        account_number_enc TEXT NOT NULL,
        account_last4 TEXT NOT NULL,
        wht_entity_type TEXT NOT NULL DEFAULT 'thai_individual' CHECK (wht_entity_type IN ('thai_individual', 'thai_company', 'foreign_no_wht')),
        tax_id_enc TEXT,
        tax_id_last4 TEXT,
        min_payout_thb INTEGER NOT NULL DEFAULT 1000 CHECK (min_payout_thb >= 500 AND min_payout_thb <= 50000),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (owner_type, owner_id)
      )`,
    )
    .run()
    .catch((err) => {
      readyByDb.delete(database as unknown as object);
      throw err;
    });
  readyByDb.set(database as unknown as object, p);
  return p;
}

const plainText = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .min(min, `${label} must be at least ${min} characters.`)
    .max(max, `${label} must be at most ${max} characters.`)
    .refine((v) => !/[<>]/.test(v), `${label} must be plain text.`);

export const payoutProfileInputSchema = z
  .object({
    method: z.enum(PAYOUT_METHODS, { message: "Choose PromptPay, Thai bank transfer, or Wise." }),
    accountName: plainText(2, 120, "Account name"),
    bankName: z
      .string()
      .trim()
      .max(80, "Bank name must be at most 80 characters.")
      .refine((v) => !/[<>]/.test(v), "Bank name must be plain text.")
      .optional()
      .nullable(),
    accountNumber: z
      .string()
      .trim()
      .max(120, "Account number must be at most 120 characters.")
      .refine((v) => !/[<>]/.test(v), "Account number must be plain text.")
      .optional()
      .nullable(),
    whtEntityType: z.enum(WHT_ENTITY_TYPES, {
      message: "Choose Thai individual, Thai company, or Foreign (no WHT).",
    }),
    taxId: z.string().trim().max(32).optional().nullable(),
    minPayoutThb: z.coerce
      .number()
      .int("Minimum payout must be a whole THB amount.")
      .min(MIN_PAYOUT_MIN_THB, `Minimum payout must be at least ฿${MIN_PAYOUT_MIN_THB}.`)
      .max(MIN_PAYOUT_MAX_THB, `Minimum payout must be at most ฿${MIN_PAYOUT_MAX_THB.toLocaleString("en-US")}.`)
      .optional(),
  })
  .strict();

export function defaultUnconfiguredProfile(): PayoutProfileDto {
  return {
    configured: false,
    method: "promptpay",
    accountName: "",
    bankName: null,
    accountNumberMasked: "",
    whtEntityType: "thai_individual",
    defaultWhtBps: defaultWhtBpsForEntity("thai_individual"),
    taxIdMasked: null,
    minPayoutThb: DEFAULT_MIN_PAYOUT_THB,
    updatedAt: null,
  };
}

function rowToDto(row: PayoutProfileRow | null): PayoutProfileDto {
  if (!row) return defaultUnconfiguredProfile();
  return {
    configured: true,
    method: row.method,
    accountName: row.account_name,
    bankName: row.bank_name ?? null,
    accountNumberMasked: maskSecretTail(row.account_last4, 6),
    whtEntityType: row.wht_entity_type,
    defaultWhtBps: defaultWhtBpsForEntity(row.wht_entity_type),
    taxIdMasked: row.tax_id_last4 ? maskSecretTail(row.tax_id_last4, 9) : null,
    minPayoutThb: Number(row.min_payout_thb ?? DEFAULT_MIN_PAYOUT_THB),
    updatedAt: row.updated_at,
  };
}

export function toPayoutSummary(profile: PayoutProfileDto | null): PayoutSummaryDto | null {
  if (!profile || !profile.configured) return null;
  return {
    configured: true,
    method: profile.method,
    accountName: profile.accountName,
    bankName: profile.bankName,
    accountNumberMasked: profile.accountNumberMasked,
    whtEntityType: profile.whtEntityType,
    defaultWhtBps: profile.defaultWhtBps,
  };
}

export async function getPayoutProfile(
  ownerType: PayoutOwnerType,
  ownerId: string,
  database: SecurityDatabase = db(),
): Promise<PayoutProfileDto> {
  await ensurePayoutProfileTable(database);
  const row = await database
    .prepare("SELECT * FROM partner_payout_profiles WHERE owner_type = ? AND owner_id = ?")
    .bind(ownerType, ownerId)
    .first<PayoutProfileRow>()
    .catch(() => null);
  return rowToDto(row);
}

/** Batch-load all payout profiles for an owner type (zero N+1 queries for admin summaries & payout sheets). */
export async function getPayoutProfilesMap(
  ownerType: PayoutOwnerType,
  database: SecurityDatabase = db(),
): Promise<Map<string, PayoutProfileDto>> {
  await ensurePayoutProfileTable(database);
  const { results } = await database
    .prepare("SELECT * FROM partner_payout_profiles WHERE owner_type = ?")
    .bind(ownerType)
    .all<PayoutProfileRow>()
    .catch(() => ({ results: [] as PayoutProfileRow[] }));
  return new Map(results.map((row) => [row.owner_id, rowToDto(row)]));
}

/**
 * Validate, encrypt (`sealPii`), and persist a partner's payout & WHT profile.
 * Never returns plaintext account numbers or tax IDs — always returns masked DTO.
 */
export async function upsertPayoutProfile(
  ownerType: PayoutOwnerType,
  ownerId: string,
  rawBody: unknown,
  database: SecurityDatabase = db(),
): Promise<{ ok: true; profile: PayoutProfileDto } | { ok: false; status: number; error: string }> {
  const parsed = payoutProfileInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { ok: false, status: 400, error: parsed.error.issues[0]?.message ?? "Check your payout details." };
  }
  const input = parsed.data;
  const bankName = input.bankName?.trim() || null;
  if (input.method === "thai_bank" && (!bankName || bankName.length < 2)) {
    return { ok: false, status: 400, error: "Enter your Thai bank name (e.g. Kasikornbank, SCB, Bangkok Bank)." };
  }

  await ensurePayoutProfileTable(database);
  const existing = await database
    .prepare("SELECT * FROM partner_payout_profiles WHERE owner_type = ? AND owner_id = ?")
    .bind(ownerType, ownerId)
    .first<PayoutProfileRow>()
    .catch(() => null);

  const rawAccount = (input.accountNumber ?? "").trim();
  if (!existing && rawAccount.length < 4) {
    return { ok: false, status: 400, error: "Enter your PromptPay ID, bank account number, or Wise account details." };
  }
  if (rawAccount.length > 0 && rawAccount.length < 4) {
    return { ok: false, status: 400, error: "Account number must be at least 4 characters." };
  }

  let accountEnc = existing?.account_number_enc ?? "";
  let accountLast4 = existing?.account_last4 ?? "";
  if (rawAccount.length >= 4) {
    accountEnc = await sealPii(rawAccount, PII_COLUMNS.partnerPayoutAccount);
    const compact = rawAccount.replace(/\s+/g, "");
    accountLast4 = compact.slice(-4);
  }

  let taxIdEnc: string | null = existing?.tax_id_enc ?? null;
  let taxIdLast4: string | null = existing?.tax_id_last4 ?? null;
  const rawTaxId = input.taxId === undefined ? undefined : (input.taxId ?? "").trim();

  if (input.whtEntityType === "foreign_no_wht") {
    if (rawTaxId === "") {
      taxIdEnc = null;
      taxIdLast4 = null;
    } else if (rawTaxId && rawTaxId.length >= 4) {
      taxIdEnc = await sealPii(rawTaxId, PII_COLUMNS.partnerTaxId);
      taxIdLast4 = rawTaxId.replace(/\s+/g, "").slice(-4);
    }
  } else if (rawTaxId !== undefined) {
    if (rawTaxId === "") {
      // Blank taxId on update keeps existing stored Tax ID so partial edits never wipe it accidentally;
      // on first setup it remains optional unless provided.
      if (!existing) {
        taxIdEnc = null;
        taxIdLast4 = null;
      }
    } else {
      const normalizedTaxId = normalizeThaiTaxId(rawTaxId);
      if (!normalizedTaxId) {
        return {
          ok: false,
          status: 400,
          error: "Thai Tax ID / National ID must be exactly 13 digits.",
        };
      }
      taxIdEnc = await sealPii(normalizedTaxId, PII_COLUMNS.partnerTaxId);
      taxIdLast4 = normalizedTaxId.slice(-4);
    }
  }

  const minPayoutThb = input.minPayoutThb ?? existing?.min_payout_thb ?? DEFAULT_MIN_PAYOUT_THB;
  const now = new Date().toISOString();
  const createdAt = existing?.created_at ?? now;

  await database
    .prepare(
      `INSERT INTO partner_payout_profiles (
        owner_type, owner_id, method, account_name, bank_name,
        account_number_enc, account_last4, wht_entity_type,
        tax_id_enc, tax_id_last4, min_payout_thb, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(owner_type, owner_id) DO UPDATE SET
        method = excluded.method,
        account_name = excluded.account_name,
        bank_name = excluded.bank_name,
        account_number_enc = excluded.account_number_enc,
        account_last4 = excluded.account_last4,
        wht_entity_type = excluded.wht_entity_type,
        tax_id_enc = excluded.tax_id_enc,
        tax_id_last4 = excluded.tax_id_last4,
        min_payout_thb = excluded.min_payout_thb,
        updated_at = excluded.updated_at`,
    )
    .bind(
      ownerType,
      ownerId,
      input.method,
      input.accountName,
      input.method === "thai_bank" ? bankName : bankName,
      accountEnc,
      accountLast4,
      input.whtEntityType,
      taxIdEnc,
      taxIdLast4,
      minPayoutThb,
      createdAt,
      now,
    )
    .run();

  const saved = await getPayoutProfile(ownerType, ownerId, database);
  return { ok: true, profile: saved };
}
