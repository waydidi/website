import { z } from "zod";
import {
  LedgerValidationError,
  recordAdjustment,
  recordBookingPayment,
  recordRefund,
} from "@/lib/modules/finance/double-entry";
import {
  apiError,
  apiOk,
  checkMutationGuards,
  parseJsonBody,
  requireStaffRoleV1,
} from "@/lib/modules/shared/api";

const bookingPaymentSchema = z
  .object({
    txType: z.literal("BOOKING_PAYMENT"),
    idempotencyKey: z.string().trim().min(4).max(120),
    bookingId: z.string().trim().min(1).max(64),
    gateway: z.enum(["stripe", "payso", "bank"]),
    grossFareSatang: z.number().int().min(1).max(500_000_000),
    promoDiscountSatang: z.number().int().min(0).max(500_000_000).optional(),
    gatewayFeeSatang: z.number().int().min(0).max(500_000_000).optional(),
    driverId: z.string().trim().min(1).max(80).nullable().optional(),
    driverPayableSatang: z.number().int().min(0).max(500_000_000).optional(),
    referenceId: z.string().trim().max(120).nullable().optional(),
    description: z.string().trim().max(240).optional(),
    metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .strict();

const refundSchema = z
  .object({
    txType: z.enum(["REFUND_FULL", "REFUND_PARTIAL"]),
    idempotencyKey: z.string().trim().min(4).max(120),
    bookingId: z.string().trim().min(1).max(64),
    gateway: z.enum(["stripe", "payso", "bank"]),
    refundSatang: z.number().int().min(1).max(500_000_000),
    gatewayFeeRefundSatang: z.number().int().min(0).max(500_000_000).optional(),
    driverId: z.string().trim().min(1).max(80).nullable().optional(),
    driverClawbackSatang: z.number().int().min(0).max(500_000_000).optional(),
    referenceId: z.string().trim().max(120).nullable().optional(),
    description: z.string().trim().max(240).optional(),
    metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .strict();

const adjustmentSchema = z
  .object({
    txType: z.literal("ADJUSTMENT"),
    idempotencyKey: z.string().trim().min(4).max(120),
    bookingId: z.string().trim().min(1).max(64).nullable().optional(),
    referenceId: z.string().trim().max(120).nullable().optional(),
    description: z.string().trim().min(3).max(240),
    entries: z
      .array(
        z
          .object({
            accountId: z.string().trim().min(1).max(100),
            amountSatang: z.number().int().refine((v) => v !== 0, "amountSatang must be non-zero."),
          })
          .strict(),
      )
      .min(2)
      .max(20),
    metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .strict();

const transactionSchema = z.union([
  bookingPaymentSchema,
  refundSchema,
  adjustmentSchema,
]);

export async function POST(request: Request) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;
  const auth = await requireStaffRoleV1(request, ["owner"]);
  if (!auth.ok) return auth.response;
  const parsed = await parseJsonBody(request, transactionSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const data = parsed.data;
    if (data.txType === "BOOKING_PAYMENT") {
      const res = await recordBookingPayment({
        ...data,
        createdBy: auth.staff.id,
        ipHash: auth.ipHash,
      });
      if (!res.ok) return apiError(res.code, res.message, res.status, { request });
      return apiOk(res, { request, status: res.duplicate ? 200 : 201 });
    }
    if (data.txType === "ADJUSTMENT") {
      const res = await recordAdjustment({
        ...data,
        createdBy: auth.staff.id,
        ipHash: auth.ipHash,
      });
      if (!res.ok) return apiError(res.code, res.message, res.status, { request });
      return apiOk(res, { request, status: res.duplicate ? 200 : 201 });
    }
    const res = await recordRefund({
      ...data,
      createdBy: auth.staff.id,
      ipHash: auth.ipHash,
    });
    if (!res.ok) return apiError(res.code, res.message, res.status, { request });
    return apiOk(res, { request, status: res.duplicate ? 200 : 201 });
  } catch (error) {
    if (error instanceof LedgerValidationError) {
      return apiError(error.code, error.message, 400, { request });
    }
    throw error;
  }
}
