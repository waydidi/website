"use client";

import {
  WAYDIDI_BANK_TRANSFER,
  revolutTransferFields,
  thaiBankTransferFields,
  wiseTransferFields,
  type BankTransferField,
} from "@/lib/bank-transfer-details";
import { SLIP_MAX_BYTES, SLIP_TYPES, type SlipStatus } from "@/lib/payment-slip-rules";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import {
  AlertCircle,
  Building2,
  Check,
  Clock3,
  Copy,
  ImagePlus,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

export type BankTransferRail = "wise" | "revolut" | "thai_bank";

export type CustomerSlipItem = {
  id: string;
  status: SlipStatus;
  amountMinor: number | null;
  createdAt: string;
  note: string | null;
};

const ACCEPTED_SLIP_MIME = Object.keys(SLIP_TYPES);
const ACCEPTED_SLIP_ATTR = ACCEPTED_SLIP_MIME.join(",");

const RAIL_META: Record<BankTransferRail, { heading: string; accountTypeHint: string }> = {
  wise: {
    heading: `${WAYDIDI_BANK_TRANSFER.bankNameShort} · Wise transfer`,
    accountTypeHint: "Choose Individual / Person · Thailand · THB",
  },
  revolut: {
    heading: `${WAYDIDI_BANK_TRANSFER.bankNameShort} · Revolut transfer`,
    accountTypeHint: "Choose Individual / Person · Thailand · THB",
  },
  thai_bank: {
    heading: `${WAYDIDI_BANK_TRANSFER.bankNameShort} · Thai bank transfer`,
    accountTypeHint: "Individual / Person · Thailand · THB",
  },
};

export function detectPreferredBankRail(specialRequests?: string | null): BankTransferRail {
  const text = specialRequests ?? "";
  if (/preferred bank transfer:\s*revolut/i.test(text)) return "revolut";
  if (/preferred bank transfer:\s*thai bank/i.test(text)) return "thai_bank";
  return "wise";
}

export function validatePaymentSlipFile(file: Pick<File, "size" | "type">): string | null {
  if (!ACCEPTED_SLIP_MIME.includes(file.type)) {
    return "Please choose a JPEG, PNG, or WebP image of your payment screenshot.";
  }
  if (file.size > SLIP_MAX_BYTES) {
    return "The image must be 5 MB or smaller.";
  }
  return null;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fieldsForRail(rail: BankTransferRail, reference?: string): BankTransferField[] {
  if (rail === "revolut") return revolutTransferFields(reference);
  if (rail === "thai_bank") return thaiBankTransferFields(reference);
  return wiseTransferFields(reference);
}

async function copyText(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through to legacy textarea copy when clipboard API is unavailable.
  }
  try {
    const area = document.createElement("textarea");
    area.value = value;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function slipBadge(status: SlipStatus) {
  if (status === "approved") {
    return {
      label: "Payment received",
      className: "border-emerald-200 bg-emerald-50 text-emerald-800",
      Icon: Check,
    };
  }
  if (status === "rejected") {
    return {
      label: "Not accepted",
      className: "border-red-200 bg-red-50 text-red-700",
      Icon: XCircle,
    };
  }
  return {
    label: "Checking",
    className: "border-amber-200 bg-amber-50 text-amber-900",
    Icon: Clock3,
  };
}

export function BankTransferPanel({
  rail,
  mode,
  reference,
  token,
  amountThb,
  selectedFile = null,
  onSelectFile,
  onSlipChange,
  onEngage,
}: {
  rail: BankTransferRail;
  mode: "checkout" | "confirmation";
  reference?: string;
  token?: string;
  amountThb?: number;
  selectedFile?: File | null;
  onSelectFile?: (file: File | null) => void;
  onSlipChange?: (slips: CustomerSlipItem[]) => void;
  onEngage?: () => void;
}) {
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [fileError, setFileError] = useState("");

  const [slips, setSlips] = useState<CustomerSlipItem[]>([]);
  const [loadingSlips, setLoadingSlips] = useState(
    mode === "confirmation" && Boolean(reference && token),
  );
  const [uploading, setUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState("");

  const fields = useMemo(() => fieldsForRail(rail, reference), [rail, reference]);
  const meta = RAIL_META[rail];
  const previewUrl = useMemo(
    () => (mode === "checkout" && selectedFile ? URL.createObjectURL(selectedFile) : null),
    [mode, selectedFile],
  );

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!previewUrl) return;
    return () => {
      URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const fetchSlips = useCallback(async (): Promise<CustomerSlipItem[] | null> => {
    if (mode !== "confirmation" || !reference || !token) return null;
    try {
      const res = await fetch(
        `/api/bookings/${encodeURIComponent(reference)}/slips?token=${encodeURIComponent(token)}`,
        { cache: "no-store" },
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { slips?: CustomerSlipItem[] };
      return Array.isArray(data.slips) ? data.slips : [];
    } catch {
      return null;
    }
  }, [mode, reference, token]);

  useEffect(() => {
    if (mode !== "confirmation" || !reference || !token) return;
    let active = true;
    void fetchSlips().then((next) => {
      if (!active) return;
      if (next) {
        setSlips(next);
        onSlipChange?.(next);
      }
      setLoadingSlips(false);
    });
    return () => {
      active = false;
    };
  }, [mode, reference, token, fetchSlips, onSlipChange]);

  const handleCopy = async (field: BankTransferField) => {
    onEngage?.();
    const ok = await copyText(field.copyValue);
    if (!ok) return;
    setCopiedKey(field.key);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleFileChosen = async (file: File | null) => {
    if (!file) return;
    onEngage?.();
    setFileError("");
    setUploadSuccess("");

    const validationError = validatePaymentSlipFile(file);
    if (validationError) {
      setFileError(validationError);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    if (mode === "checkout") {
      onSelectFile?.(file);
      return;
    }

    if (!reference || !token) {
      setFileError("Booking verification token is missing. Please reopen your confirmation link.");
      return;
    }

    setUploading(true);
    try {
      const form = new FormData();
      form.append("token", token);
      form.append("slip", file);
      const res = await fetch(`/api/bookings/${encodeURIComponent(reference)}/slips`, {
        method: "POST",
        body: form,
      });
      const data = (await res.json().catch(() => ({}))) as { slip?: CustomerSlipItem; error?: string };
      if (!res.ok) {
        setFileError(data.error ?? "We could not upload that payment picture. Please try again.");
        return;
      }
      setUploadSuccess("Payment picture received. Our team is checking it now.");
      const next = await fetchSlips();
      if (next) {
        setSlips(next);
        onSlipChange?.(next);
      }
    } catch {
      setFileError("Connection interrupted while uploading. Please try again.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const openPicker = () => {
    onEngage?.();
    fileInputRef.current?.click();
  };

  const removeSelectedFile = () => {
    onEngage?.();
    setFileError("");
    onSelectFile?.(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const hasApprovedSlip = slips.some((s) => s.status === "approved");

  return (
    <div
      data-bank-transfer-panel={rail}
      data-bank-transfer-mode={mode}
      className="mt-3.5 space-y-3.5"
    >
      {/* Krung Thai Bank copy-ready transfer details */}
      <div className="overflow-hidden rounded-2xl border border-[#EAE6DF] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE6] bg-[#FAF8F4] px-3.5 py-2.5 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <Building2 size={16} className="shrink-0 text-brand-deep" aria-hidden="true" />
            <span className="truncate text-[13px] font-bold text-ink">{meta.heading}</span>
          </div>
          <span className="inline-flex items-center rounded-full border border-orange-200/80 bg-brand-wash px-2.5 py-0.5 text-[11.5px] font-semibold text-brand-darker">
            {meta.accountTypeHint}
          </span>
        </div>

        {typeof amountThb === "number" && amountThb > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE6] bg-brand-wash/35 px-3.5 py-2 text-[13px] sm:px-4">
            <span className="font-semibold text-slate-600">Transfer amount</span>
            <strong className="font-black tabular-nums text-ink">
              ฿{amountThb.toLocaleString()} THB
            </strong>
          </div>
        )}

        <dl className="divide-y divide-[#EFECE6]">
          {fields.map((field) => {
            const copied = copiedKey === field.key;
            const tabular =
              field.key === "accountNumber" ||
              field.key === "swiftBic" ||
              field.key === "reference";
            return (
              <div
                key={field.key}
                data-bank-field={field.key}
                className="flex items-center justify-between gap-2.5 px-3 py-2.5 sm:gap-3 sm:px-4"
              >
                <div className="min-w-0 flex-1">
                  <dt className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[.05em] text-slate-500">
                    <span>{field.label}</span>
                    {field.optional && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-slate-500">
                        Optional
                      </span>
                    )}
                  </dt>
                  <dd
                    className={`mt-0.5 break-words text-[13.5px] font-bold leading-snug text-ink sm:text-[14.5px] ${
                      tabular ? "tabular-nums" : ""
                    }`}
                  >
                    {field.displayValue}
                  </dd>
                  {field.note && (
                    <p className="mt-0.5 text-[12px] leading-4 text-slate-500">{field.note}</p>
                  )}
                </div>
                <button
                  type="button"
                  data-copy-field={field.key}
                  aria-label={`Copy ${field.label}`}
                  onClick={() => void handleCopy(field)}
                  className={`inline-flex min-h-[44px] min-w-[74px] shrink-0 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-[13px] font-bold transition sm:min-w-[82px] sm:px-3 ${
                    copied
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                      : "border-[#E6E4DF] bg-white text-ink hover:border-brand/50 hover:bg-brand-wash/40"
                  }`}
                >
                  {copied ? (
                    <>
                      <Check size={14} strokeWidth={2.75} aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy size={14} aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </dl>
      </div>

      {/* Payment screenshot (picture) upload */}
      <div className="rounded-2xl border border-[#EAE6DF] bg-[#FAF8F4]/70 p-3.5 sm:p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[13.5px] font-bold text-ink">Payment screenshot (picture)</p>
            <p className="mt-0.5 text-[12.5px] leading-5 text-slate-600">
              {mode === "checkout"
                ? "Attach your payment slip picture here before pressing checkout. Your booking will be pending while the Waydidi team confirms it (you can also upload or retry on the next page if needed)."
                : "Upload a screenshot or photo of your transfer confirmation (JPEG, PNG, or WebP, up to 5 MB)."}
            </p>
          </div>
        </div>

        <input
          id={inputId}
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_SLIP_ATTR}
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0] ?? null;
            void handleFileChosen(file);
          }}
        />

        {fileError && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] font-semibold text-red-700"
          >
            <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{fileError}</span>
          </div>
        )}

        {uploadSuccess && (
          <div
            role="status"
            className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[13px] font-semibold text-emerald-800"
          >
            <Check size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{uploadSuccess}</span>
          </div>
        )}

        {mode === "checkout" ? (
          selectedFile && previewUrl ? (
            <div className="mt-3 flex flex-col gap-3 rounded-xl border border-[#E6E4DF] bg-white p-3 sm:flex-row sm:items-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="Selected payment screenshot preview"
                className="h-16 w-16 shrink-0 rounded-lg border border-slate-200 object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-bold text-ink">{selectedFile.name}</p>
                <p className="text-[12px] text-slate-500">
                  {formatFileSize(selectedFile.size)} · Ready to submit with checkout
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openPicker}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#E6E4DF] bg-white px-3.5 text-[13px] font-bold text-ink transition hover:border-brand/50 hover:bg-brand-wash/40"
                >
                  <ImagePlus size={15} aria-hidden="true" />
                  <span>Change picture</span>
                </button>
                <button
                  type="button"
                  onClick={removeSelectedFile}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 text-[13px] font-bold text-red-700 transition hover:bg-red-50"
                >
                  <Trash2 size={15} aria-hidden="true" />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              data-upload-payment-picture="checkout"
              onClick={openPicker}
              className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-brand/60 bg-white px-4 py-2.5 text-[14px] font-bold text-brand-darker transition hover:border-brand hover:bg-brand-wash/50 sm:w-auto"
            >
              <Upload size={16} aria-hidden="true" />
              <span>Upload payment picture</span>
            </button>
          )
        ) : (
          <div className="mt-3 space-y-3">
            {loadingSlips ? (
              <p className="flex items-center gap-2 text-[13px] text-slate-500">
                <FadeArc className="size-[15px]" aria-hidden="true" />
                <span>Checking uploaded payment pictures…</span>
              </p>
            ) : (
              slips.length > 0 && (
                <ul className="space-y-2" aria-label="Uploaded payment screenshots">
                  {slips.map((slip) => {
                    const badge = slipBadge(slip.status);
                    const StatusIcon = badge.Icon;
                    return (
                      <li
                        key={slip.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6E4DF] bg-white px-3.5 py-2.5 text-[13px]"
                      >
                        <div className="min-w-0">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-bold ${badge.className}`}
                          >
                            <StatusIcon size={13} aria-hidden="true" />
                            <span>{badge.label}</span>
                          </span>
                          {slip.note && (
                            <p className="mt-1 text-[12px] text-red-700">{slip.note}</p>
                          )}
                        </div>
                        <div className="text-right text-[12.5px] text-slate-500 tabular-nums">
                          {typeof slip.amountMinor === "number" && slip.amountMinor > 0 && (
                            <span className="mr-2 font-bold text-ink">
                              ฿{(slip.amountMinor / 100).toLocaleString()}
                            </span>
                          )}
                          <span>
                            {new Date(slip.createdAt).toLocaleString(undefined, {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )
            )}

            {!hasApprovedSlip && (
              <button
                type="button"
                data-upload-payment-picture="confirmation"
                disabled={uploading}
                onClick={openPicker}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-[14px] font-bold text-white shadow-sm transition hover:bg-brand-hover disabled:opacity-60 sm:w-auto"
              >
                {uploading ? (
                  <>
                    <FadeArc className="size-4 text-current" aria-hidden="true" />
                    <span>Uploading payment picture…</span>
                  </>
                ) : (
                  <>
                    <Upload size={16} aria-hidden="true" />
                    <span>{slips.length > 0 ? "Upload another picture" : "Upload payment picture"}</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
