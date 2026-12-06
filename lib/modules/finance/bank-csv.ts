import { THAI_BANKS, thaiBank } from "@/lib/thai-banks";

export const SUPPORTED_EXPORT_BANKS = ["KBANK", "KTB", "BAY"] as const;
export type SupportedExportBank = (typeof SUPPORTED_EXPORT_BANKS)[number];

/** Standard Bank of Thailand (BOT) 3-digit clearing codes for Thai corporate bulk transfers. */
export const THAI_BANK_CLEARING_CODES: Record<string, string> = {
  BBL: "002",
  KBANK: "004",
  KTB: "006",
  TTB: "011",
  SCB: "014",
  CIMB: "022",
  UOB: "024",
  BAY: "025",
  GSB: "030",
  GHB: "033",
  BAAC: "034",
  KKP: "069",
};

export type BankCsvPayoutRow = {
  payoutId: string;
  batchId: string;
  driverId: string;
  bankCode: string;
  /** Decrypted plaintext account number held only in memory during CSV generation. */
  bankAccountNo: string;
  bankAccountName: string;
  grossAmountSatang: number;
  whtAmountSatang: number;
  netAmountSatang: number;
  reference: string;
};

export function isSupportedExportBank(value: string): value is SupportedExportBank {
  return (SUPPORTED_EXPORT_BANKS as readonly string[]).includes(value);
}

/** Exact integer satang -> THB decimal string ("1234.50") without floating-point arithmetic. */
export function formatSatangToThb(satang: number): string {
  if (!Number.isSafeInteger(satang)) {
    throw new Error("formatSatangToThb requires a safe integer satang value.");
  }
  const sign = satang < 0 ? "-" : "";
  const abs = Math.abs(satang);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${sign}${whole}.${frac}`;
}

/**
 * Neutralizes CSV formula injection (Excel/Sheets DDE/formula triggers) and applies RFC-4180 quoting.
 * - Strips CR/LF to prevent row injection.
 * - Prefixes leading `=`, `+`, `-`, `@`, `\t`, `\r` (including after leading spaces) with `'`.
 */
export function escapeCsvCell(raw: string | number | null | undefined): string {
  const cleaned = String(raw ?? "").replace(/[\r\n]+/g, " ");
  const trimmedStart = cleaned.trimStart();
  const neutralized = /^[=+\-@\t\r]/.test(cleaned) || /^[=+\-@\t\r]/.test(trimmedStart)
    ? `'${cleaned}`
    : cleaned;
  if (/[",\t']/.test(neutralized) || neutralized !== neutralized.trim()) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function resolveBankClearingCode(bankCode: string): string {
  const upper = bankCode.trim().toUpperCase();
  if (THAI_BANK_CLEARING_CODES[upper]) return THAI_BANK_CLEARING_CODES[upper];
  const known = thaiBank(upper);
  if (known && THAI_BANK_CLEARING_CODES[known.code]) return THAI_BANK_CLEARING_CODES[known.code];
  return upper;
}

export function knownThaiBankCodes(): readonly string[] {
  return THAI_BANKS.map((bank) => bank.code);
}

function buildCsv(headers: readonly string[], rows: readonly (readonly (string | number)[])[], withBom: boolean): string {
  const lines = [
    headers.map((h) => escapeCsvCell(h)).join(","),
    ...rows.map((cells) => cells.map((cell) => escapeCsvCell(cell)).join(",")),
  ];
  return `${withBom ? "\uFEFF" : ""}${lines.join("\r\n")}\r\n`;
}

/**
 * Generates Thai corporate bulk-transfer CSV for:
 * - KBANK: K-Cash Connect Plus
 * - KTB: Krungthai Business
 * - BAY: Krungsri CashLink
 */
export function formatCorporateBankCsv(
  bank: SupportedExportBank,
  rows: readonly BankCsvPayoutRow[],
  options: { utf8Bom?: boolean } = {},
): string {
  const withBom = Boolean(options.utf8Bom);

  if (bank === "KBANK") {
    return buildCsv(
      [
        "Receiving Bank Code",
        "Receiving Account No",
        "Beneficiary Name",
        "Transfer Amount (THB)",
        "WHT Amount (THB)",
        "Gross Amount (THB)",
        "Payment Reference",
        "Batch ID",
      ],
      rows.map((r) => [
        resolveBankClearingCode(r.bankCode),
        r.bankAccountNo,
        r.bankAccountName,
        formatSatangToThb(r.netAmountSatang),
        formatSatangToThb(r.whtAmountSatang),
        formatSatangToThb(r.grossAmountSatang),
        r.reference,
        r.batchId,
      ]),
      withBom,
    );
  }

  if (bank === "KTB") {
    return buildCsv(
      [
        "Seq",
        "Bank Code",
        "Account Number",
        "Account Name",
        "Net Amount (THB)",
        "WHT Amount (THB)",
        "Reference No",
        "Batch ID",
      ],
      rows.map((r, index) => [
        index + 1,
        resolveBankClearingCode(r.bankCode),
        r.bankAccountNo,
        r.bankAccountName,
        formatSatangToThb(r.netAmountSatang),
        formatSatangToThb(r.whtAmountSatang),
        r.reference,
        r.batchId,
      ]),
      withBom,
    );
  }

  // BAY — Krungsri CashLink
  return buildCsv(
    [
      "Transaction Ref",
      "Beneficiary Bank Code",
      "Beneficiary Account No",
      "Beneficiary Name",
      "Amount (THB)",
      "Withholding Tax (THB)",
      "Currency",
      "Batch ID",
    ],
    rows.map((r) => [
      r.reference,
      resolveBankClearingCode(r.bankCode),
      r.bankAccountNo,
      r.bankAccountName,
      formatSatangToThb(r.netAmountSatang),
      formatSatangToThb(r.whtAmountSatang),
      "THB",
      r.batchId,
    ]),
    withBom,
  );
}
