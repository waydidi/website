import { PII_COLUMNS, openPii } from "@/lib/pii";
import {
  formatCorporateBankCsv,
  type BankCsvPayoutRow,
  type SupportedExportBank,
} from "./bank-csv";

export type StoredDriverPayoutRow = {
  id: string;
  batch_id: string;
  driver_id: string;
  gross_amount_satang: number;
  wht_amount_satang: number;
  net_amount_satang: number;
  status: string;
  bank_code: string;
  bank_account_no: string;
  bank_account_name: string;
  paid_at: string | null;
  created_at: string;
};

export type PayoutExportInput = {
  batchId: string;
  bank: SupportedExportBank;
  payouts: readonly StoredDriverPayoutRow[];
  utf8Bom?: boolean;
};

export type PayoutExportResult = {
  filename: string;
  contentType: "text/csv; charset=utf-8";
  csv: string;
  rowCount: number;
  totalNetSatang: number;
  totalWhtSatang: number;
  totalGrossSatang: number;
};

export type PayoutDispatchInput = {
  batchId: string;
  bank: SupportedExportBank;
  payouts: readonly StoredDriverPayoutRow[];
};

export type PayoutDispatchResult = {
  ok: boolean;
  mode: "manual_csv" | "corporate_api";
  externalBatchId: string | null;
  message: string;
};

export type PayoutStatusResult = {
  batchId: string;
  mode: "manual_csv" | "corporate_api";
  status: "PENDING" | "PROCESSING" | "PAID" | "FAILED";
};

/**
 * Decoupled payout provider boundary.
 * Phase 1 uses ManualBankCsvProvider (corporate bulk-transfer CSV upload).
 * Phase 2 can plug in a Corporate Bank API + Static IP Relay provider behind the same contract.
 */
export interface PayoutProvider {
  readonly name: string;
  readonly mode: "manual_csv" | "corporate_api";
  exportBatch(input: PayoutExportInput): Promise<PayoutExportResult>;
  dispatchBatch(input: PayoutDispatchInput): Promise<PayoutDispatchResult>;
  checkStatus(batchId: string): Promise<PayoutStatusResult>;
}

export function safeBatchFilenamePart(batchId: string): string {
  const cleaned = batchId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 48);
  return cleaned || "batch";
}

export class ManualBankCsvProvider implements PayoutProvider {
  readonly name = "thai-corporate-bank-csv";
  readonly mode = "manual_csv" as const;

  async exportBatch(input: PayoutExportInput): Promise<PayoutExportResult> {
    // Decrypt bank account numbers strictly in memory for the authorized CSV stream.
    const decryptedRows: BankCsvPayoutRow[] = await Promise.all(
      input.payouts.map(async (row) => {
        const plainAccountNo = await openPii(row.bank_account_no, PII_COLUMNS.payoutAccount);
        return {
          payoutId: row.id,
          batchId: row.batch_id,
          driverId: row.driver_id,
          bankCode: row.bank_code,
          bankAccountNo: plainAccountNo,
          bankAccountName: row.bank_account_name,
          grossAmountSatang: row.gross_amount_satang,
          whtAmountSatang: row.wht_amount_satang,
          netAmountSatang: row.net_amount_satang,
          reference: `WD-${row.id.slice(0, 12).toUpperCase()}`,
        };
      }),
    );

    const csv = formatCorporateBankCsv(input.bank, decryptedRows, { utf8Bom: input.utf8Bom });
    const totalGrossSatang = decryptedRows.reduce((s, r) => s + r.grossAmountSatang, 0);
    const totalWhtSatang = decryptedRows.reduce((s, r) => s + r.whtAmountSatang, 0);
    const totalNetSatang = decryptedRows.reduce((s, r) => s + r.netAmountSatang, 0);

    return {
      filename: `waydidi-payout-${safeBatchFilenamePart(input.batchId)}-${input.bank}.csv`,
      contentType: "text/csv; charset=utf-8",
      csv,
      rowCount: decryptedRows.length,
      totalNetSatang,
      totalWhtSatang,
      totalGrossSatang,
    };
  }

  async dispatchBatch(input: PayoutDispatchInput): Promise<PayoutDispatchResult> {
    return {
      ok: true,
      mode: this.mode,
      externalBatchId: null,
      message: `Batch ${input.batchId} (${input.payouts.length} payout(s)) is ready for manual ${input.bank} CSV upload.`,
    };
  }

  async checkStatus(batchId: string): Promise<PayoutStatusResult> {
    return { batchId, mode: this.mode, status: "PENDING" };
  }
}

export const defaultPayoutProvider: PayoutProvider = new ManualBankCsvProvider();
