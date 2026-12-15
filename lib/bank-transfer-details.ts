// Single-source Krung Thai Bank transfer details for Wise, Revolut, Thai bank transfers,
// confirmation emails, and default payment-slip verification.
import { SUPPORT_EMAIL } from "@/lib/contact";
import type { SlipConfig } from "@/lib/payment-slip-rules";

export type BankTransferField = {
  key: string;
  label: string;
  displayValue: string;
  copyValue: string;
  note?: string;
  optional?: boolean;
};

export const WAYDIDI_BANK_TRANSFER = {
  bankNameFull: "Krung Thai Bank Public Company Limited",
  bankNameShort: "Krung Thai Bank",
  swiftBic: "KRTHTHBKXXX",
  accountHolderName: "Narubordee Naowarat",
  accountHolderNote: "Waydidi Owner",
  accountHolderFirstName: "Narubordee",
  accountHolderLastName: "Naowarat",
  accountNumberDisplay: "6783-610-101",
  accountNumberCopy: "6783610101",
  bankAddress: "Floor 6, 35, Nana Nua Building, Sukhumvit Road, Bangkok 10110, Thailand",
  recipientEmail: SUPPORT_EMAIL,
  currency: "THB",
  country: "Thailand",
} as const;

export const WAYDIDI_DEFAULT_SLIP_CONFIG: SlipConfig = {
  payeeNames: [WAYDIDI_BANK_TRANSFER.accountHolderName, "Waydidi"],
  payeeAccounts: [WAYDIDI_BANK_TRANSFER.accountNumberCopy],
  payeeDisplay: `${WAYDIDI_BANK_TRANSFER.bankNameShort} · ${WAYDIDI_BANK_TRANSFER.accountNumberDisplay} · ${WAYDIDI_BANK_TRANSFER.accountHolderName}`,
  autoApprove: false,
};

function referenceField(reference?: string): BankTransferField[] {
  const clean = reference?.trim();
  if (!clean) return [];
  return [{ key: "reference", label: "Reference", displayValue: clean, copyValue: clean }];
}

/** Required and optional recipient fields formatted for Wise THB transfers. */
export function wiseTransferFields(reference?: string): BankTransferField[] {
  return [
    {
      key: "bankName",
      label: "Bank name",
      displayValue: WAYDIDI_BANK_TRANSFER.bankNameShort,
      copyValue: WAYDIDI_BANK_TRANSFER.bankNameShort,
      note: WAYDIDI_BANK_TRANSFER.bankNameFull,
    },
    {
      key: "accountHolderName",
      label: "Account holder name",
      displayValue: WAYDIDI_BANK_TRANSFER.accountHolderName,
      copyValue: WAYDIDI_BANK_TRANSFER.accountHolderName,
      note: WAYDIDI_BANK_TRANSFER.accountHolderNote,
    },
    {
      key: "accountNumber",
      label: "Account number",
      displayValue: WAYDIDI_BANK_TRANSFER.accountNumberDisplay,
      copyValue: WAYDIDI_BANK_TRANSFER.accountNumberCopy,
    },
    {
      key: "swiftBic",
      label: "SWIFT / BIC code",
      displayValue: WAYDIDI_BANK_TRANSFER.swiftBic,
      copyValue: WAYDIDI_BANK_TRANSFER.swiftBic,
    },
    {
      key: "recipientAddress",
      label: "Recipient address",
      displayValue: WAYDIDI_BANK_TRANSFER.bankAddress,
      copyValue: WAYDIDI_BANK_TRANSFER.bankAddress,
    },
    {
      key: "recipientEmail",
      label: "Recipient email",
      displayValue: WAYDIDI_BANK_TRANSFER.recipientEmail,
      copyValue: WAYDIDI_BANK_TRANSFER.recipientEmail,
      optional: true,
    },
    ...referenceField(reference),
  ];
}

/** Required recipient fields formatted for Revolut international THB transfers (split first/last name). */
export function revolutTransferFields(reference?: string): BankTransferField[] {
  return [
    {
      key: "firstName",
      label: "First name",
      displayValue: WAYDIDI_BANK_TRANSFER.accountHolderFirstName,
      copyValue: WAYDIDI_BANK_TRANSFER.accountHolderFirstName,
    },
    {
      key: "lastName",
      label: "Last name",
      displayValue: WAYDIDI_BANK_TRANSFER.accountHolderLastName,
      copyValue: WAYDIDI_BANK_TRANSFER.accountHolderLastName,
      note: WAYDIDI_BANK_TRANSFER.accountHolderNote,
    },
    {
      key: "bankName",
      label: "Bank name",
      displayValue: WAYDIDI_BANK_TRANSFER.bankNameFull,
      copyValue: WAYDIDI_BANK_TRANSFER.bankNameFull,
    },
    {
      key: "swiftBic",
      label: "SWIFT / BIC code",
      displayValue: WAYDIDI_BANK_TRANSFER.swiftBic,
      copyValue: WAYDIDI_BANK_TRANSFER.swiftBic,
    },
    {
      key: "accountNumber",
      label: "Account number",
      displayValue: WAYDIDI_BANK_TRANSFER.accountNumberDisplay,
      copyValue: WAYDIDI_BANK_TRANSFER.accountNumberCopy,
    },
    {
      key: "bankAddress",
      label: "Bank address",
      displayValue: WAYDIDI_BANK_TRANSFER.bankAddress,
      copyValue: WAYDIDI_BANK_TRANSFER.bankAddress,
    },
    ...referenceField(reference),
  ];
}

/** Domestic Thai bank / SWIFT transfer fields. */
export function thaiBankTransferFields(reference?: string): BankTransferField[] {
  return [
    {
      key: "bankName",
      label: "Bank name",
      displayValue: WAYDIDI_BANK_TRANSFER.bankNameFull,
      copyValue: WAYDIDI_BANK_TRANSFER.bankNameFull,
    },
    {
      key: "accountHolderName",
      label: "Account name",
      displayValue: WAYDIDI_BANK_TRANSFER.accountHolderName,
      copyValue: WAYDIDI_BANK_TRANSFER.accountHolderName,
      note: WAYDIDI_BANK_TRANSFER.accountHolderNote,
    },
    {
      key: "accountNumber",
      label: "Account number",
      displayValue: WAYDIDI_BANK_TRANSFER.accountNumberDisplay,
      copyValue: WAYDIDI_BANK_TRANSFER.accountNumberCopy,
    },
    {
      key: "swiftBic",
      label: "SWIFT / BIC code",
      displayValue: WAYDIDI_BANK_TRANSFER.swiftBic,
      copyValue: WAYDIDI_BANK_TRANSFER.swiftBic,
    },
    {
      key: "bankAddress",
      label: "Bank address",
      displayValue: WAYDIDI_BANK_TRANSFER.bankAddress,
      copyValue: WAYDIDI_BANK_TRANSFER.bankAddress,
    },
    ...referenceField(reference),
  ];
}
