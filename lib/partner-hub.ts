import { env } from "cloudflare:workers";
import { and, desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookings, partnerBookings, partnerProfiles } from "@/db/schema";
import {
  currentPartnerSession,
  partnerSessionFromRequest,
  type PartnerProfileRow,
} from "@/lib/partner-hub-auth";
import { hashPartnerPassword, partnerSignInUrl } from "@/lib/partner-hub-auth-rules";
import { ensurePartnerHubTables } from "@/lib/partner-hub-db";
import {
  cleanCode,
  DEFAULT_MIN_PAYOUT_THB,
  isSelfReferralMatch,
  normalizeRefKey,
  normalizeRefParam,
  normalizeSubId,
  payoutHoldCutoffDate,
  computeRefundClawbackThb,
} from "@/lib/affiliate-rules";
import { sendPartnerHubPayoutSettledEmail } from "@/lib/affiliate-emails";
import { ensureFinanceLedgerTables, executeOwnerPayoutBatch } from "@/lib/modules/finance/ledger";
import { getPayoutProfile, getPayoutProfilesMap, toPayoutSummary, type PayoutSummaryDto } from "@/lib/payout-profiles";
import {
  NO_STORE_HEADERS,
  PARTNER_DEFAULT_COMMISSION_PERCENT,
  PARTNER_DEFAULT_DISCOUNT_PERCENT,
  PARTNER_HUB_MONTH_REGEX,
  PARTNER_MUTABLE_SETTINGS_FIELDS,
  effectivePartnerCommissionMinor,
  maskEmail,
  maskPhone,
  normalizeReferralPrefix,
  partnerCommissionPayoutStatus,
  partnerCommissionState,
  summarizePartnerCommissions,
  thbToMinor,
  type PartnerApplyInput,
  type PartnerBookingsQuery,
  type PartnerCategory,
  type PartnerCommissionPayoutStatus,
  type PartnerCommissionQuery,
  type PartnerCommissionState,
  type PartnerHistoryQuery,
  type PartnerSettingsPatchInput,
  type PartnerStatus,
} from "@/lib/partner-hub-rules";
import { sha256 } from "@/lib/security";
import type { SecurityDatabase } from "@/lib/worker-db";

export type { PartnerProfileRow };

export type PartnerMeDto = {
  id: string;
  businessName: string;
  contactName: string;
  email: string;
  username: string | null;
  category: PartnerCategory;
  address: string;
  phone: string;
  status: PartnerStatus;
  commissionPercent: number;
  discountPercent: number;
  autoApplyDiscount: boolean;
  referralCode: string;
  updatedAt: string;
};

export type PartnerBookingDto = {
  reference: string;
  status: string;
  paymentStatus: string;
  pickupDate: string;
  pickupTime: string;
  pickupLocation: string;
  dropoffLocation: string;
  vehicleType: string;
  passengerCount: number;
  luggageCount: number;
  customerName: string;
  customerContactMasked: string | null;
  totalThb: number;
  totalMinor: number;
  currency: string;
  commissionMinor: number;
  commissionState: PartnerCommissionState;
  settledAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
};

export type PartnerHistoryBookingDto = {
  reference: string;
  pickupDate: string;
  pickupTime: string;
  pickupLocation: string;
  dropoffLocation: string;
  status: string;
  totalThb: number;
  totalMinor: number;
  commissionMinor: number;
  commissionState: PartnerCommissionState;
  cancelledAt: string | null;
};

export type PartnerCustomerHistoryDto = {
  customerKey: string;
  customerName: string;
  maskedEmail: string | null;
  maskedPhone: string | null;
  totalBookings: number;
  completedBookings: number;
  cancelledBookings: number;
  lastPickupDate: string;
  totalSpendThb: number;
  totalSpendMinor: number;
  recentBookings: PartnerHistoryBookingDto[];
};

export type PartnerCommissionEntryDto = {
  reference: string;
  bookingStatus: string;
  payoutStatus: PartnerCommissionPayoutStatus;
  commissionState: PartnerCommissionState;
  pickupDate: string;
  pickupTime: string;
  pickupLocation: string;
  dropoffLocation: string;
  vehicleType: string;
  customerName: string;
  customerContactMasked: string | null;
  attributionVia: string;
  totalThb: number;
  totalMinor: number;
  currency: string;
  commissionMinor: number;
  settledAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
};

const bangkokToday = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

export function toPartnerMeDto(partner: PartnerProfileRow, username: string | null = null): PartnerMeDto {
  return {
    id: partner.id,
    businessName: partner.businessName,
    contactName: partner.contactName,
    email: partner.email,
    username,
    category: partner.category as PartnerCategory,
    address: partner.address,
    phone: partner.phone,
    status: partner.status as PartnerStatus,
    commissionPercent: partner.commissionPercent,
    discountPercent: partner.discountPercent,
    autoApplyDiscount: Boolean(partner.autoApplyDiscount),
    referralCode: partner.referralCode,
    updatedAt: partner.updatedAt,
  };
}

export type PartnerSessionResult =
  | { ok: true; actorId: string; sessionId: string; partner: PartnerProfileRow; username: string | null }
  | { ok: false; response: NextResponse };

/**
 * Server-side auth + approval gate for all `/api/partner-hub/*` routes.
 * Returns 401 when unauthenticated, 403 when not an approved partner.
 */
export async function requirePartnerSession(request: Request): Promise<PartnerSessionResult> {
  const session = await partnerSessionFromRequest(request);
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Please sign in to access Partner Hub." },
        { status: 401, headers: NO_STORE_HEADERS },
      ),
    };
  }
  if (session.partner.status !== "approved") {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "Approved partner access required.",
          partnerStatus: session.partner.status,
        },
        { status: 403, headers: NO_STORE_HEADERS },
      ),
    };
  }
  return {
    ok: true,
    actorId: session.partner.id,
    sessionId: session.sessionId,
    partner: session.partner,
    username: session.username,
  };
}

/**
 * Server Component helper for `app/partner/hub/layout.tsx` and child pages.
 * Redirects unauthenticated visitors to the dedicated Business Partner sign-in page.
 */
export async function requirePartnerForPage(returnTo = "/partner/hub") {
  const session = await currentPartnerSession();
  if (!session) {
    redirect(partnerSignInUrl(returnTo));
  }
  return {
    partner: toPartnerMeDto(session.partner, session.username),
    isApproved: session.partner.status === "approved",
  };
}

async function generateUniqueReferralCode(businessName: string): Promise<string> {
  const prefix = normalizeReferralPrefix(businessName);
  for (let i = 0; i < 12; i += 1) {
    const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 4).toUpperCase();
    const candidate = `${prefix}${suffix}`;
    const [existingPartner, existingAffiliate, existingPromo, existingReferral] = await Promise.all([
      env.DB.prepare("SELECT 1 FROM partner_profiles WHERE UPPER(referral_code) = ?").bind(candidate).first(),
      env.DB.prepare("SELECT 1 FROM affiliates WHERE UPPER(code) = ?").bind(candidate).first().catch(() => null),
      env.DB.prepare("SELECT 1 FROM promo_codes WHERE UPPER(code) = ?").bind(candidate).first().catch(() => null),
      env.DB.prepare("SELECT 1 FROM referral_codes WHERE UPPER(code) = ?").bind(candidate).first().catch(() => null),
    ]);
    if (!existingPartner && !existingAffiliate && !existingPromo && !existingReferral) return candidate;
  }
  return `WD${crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

export async function createPartnerApplication(
  input: PartnerApplyInput,
): Promise<{ ok: true; applicationId: string } | { ok: false; reason: string; status: 409 }> {
  await ensurePartnerHubTables();
  const emailLower = input.email.trim().toLowerCase();

  const existing = (await env.DB
    .prepare(
      "SELECT status FROM partner_profiles WHERE lower(email) = ? AND status IN ('pending', 'approved', 'paused') LIMIT 1",
    )
    .bind(emailLower)
    .first()) as { status: string } | null;

  if (existing) {
    return {
      ok: false,
      status: 409,
      reason:
        existing.status === "pending"
          ? "We already have a pending partner application for this email."
          : "This email is already registered as a Waydidi partner.",
    };
  }

  if (input.username) {
    const clash = await env.DB
      .prepare("SELECT 1 FROM partner_credentials WHERE lower(username) = ? LIMIT 1")
      .bind(input.username.toLowerCase())
      .first();
    if (clash) {
      return {
        ok: false,
        status: 409,
        reason: "That partner ID is already in use. Please choose another one.",
      };
    }
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const referralCode = await generateUniqueReferralCode(input.businessName);
  const passwordHash = input.password ? await hashPartnerPassword(input.password) : null;

  if (passwordHash) {
    await env.DB.batch([
      env.DB
        .prepare(
          `INSERT INTO partner_profiles (
             id, customer_id, email, business_name, contact_name, category, address, phone,
             status, commission_percent, discount_percent, referral_code, storefront_id,
             decided_at, decided_by, created_at, updated_at
           ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, NULL, NULL, NULL, ?, ?)`,
        )
        .bind(
          id,
          emailLower,
          input.businessName,
          input.contactName,
          input.category,
          input.address,
          input.phone,
          PARTNER_DEFAULT_COMMISSION_PERCENT,
          PARTNER_DEFAULT_DISCOUNT_PERCENT,
          referralCode,
          now,
          now,
        ),
      env.DB
        .prepare(
          `INSERT INTO partner_credentials (
             partner_id, username, password_hash, password_updated_at, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(id, input.username ?? null, passwordHash, now, now, now),
    ]);
  } else {
    await getDb().insert(partnerProfiles).values({
      id,
      customerId: null,
      email: emailLower,
      businessName: input.businessName,
      contactName: input.contactName,
      category: input.category,
      address: input.address,
      phone: input.phone,
      status: "pending", // Server-enforced; never auto-approved.
      commissionPercent: PARTNER_DEFAULT_COMMISSION_PERCENT,
      discountPercent: PARTNER_DEFAULT_DISCOUNT_PERCENT,
      referralCode,
      storefrontId: null,
      decidedAt: null,
      decidedBy: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  return { ok: true, applicationId: id };
}

type RawPartnerBookingRow = {
  reference: string;
  status: string;
  paymentStatus: string;
  pickupDate: string;
  pickupTime: string;
  pickup: string;
  dropoff: string;
  vehicle: string;
  passengers: number;
  luggage: number;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  total: number;
  paymentCurrency: string;
  cancelledAt: string | null;
  createdAt: string;
  attributionVia: string;
  commissionMinor: number;
  settledAt: string | null;
};

function toPartnerBookingDto(row: RawPartnerBookingRow, partnerEmail: string): PartnerBookingDto {
  const state = partnerCommissionState(row.status);
  const commissionMinor = effectivePartnerCommissionMinor({
    storedCommissionMinor: row.commissionMinor,
    bookingStatus: row.status,
    partnerEmail,
    customerEmail: row.customerEmail,
  });
  const maskedPhone = maskPhone(row.customerPhone);
  const maskedEmail = maskEmail(row.customerEmail);
  return {
    reference: row.reference,
    status: row.status,
    paymentStatus: row.paymentStatus,
    pickupDate: row.pickupDate,
    pickupTime: row.pickupTime,
    pickupLocation: row.pickup,
    dropoffLocation: row.dropoff,
    vehicleType: row.vehicle,
    passengerCount: row.passengers,
    luggageCount: row.luggage,
    customerName: row.customerName,
    customerContactMasked: maskedPhone ?? maskedEmail,
    totalThb: row.total,
    totalMinor: thbToMinor(row.total),
    currency: (row.paymentCurrency || "thb").toUpperCase(),
    commissionMinor,
    commissionState: state,
    settledAt: row.settledAt,
    cancelledAt: row.cancelledAt,
    createdAt: row.createdAt,
  };
}

async function fetchPartnerBookingRows(partnerId: string): Promise<RawPartnerBookingRow[]> {
  await ensurePartnerHubTables();
  return getDb()
    .select({
      reference: bookings.reference,
      status: bookings.status,
      paymentStatus: bookings.paymentStatus,
      pickupDate: bookings.pickupDate,
      pickupTime: bookings.pickupTime,
      pickup: bookings.pickup,
      dropoff: bookings.dropoff,
      vehicle: bookings.vehicle,
      passengers: bookings.passengers,
      luggage: bookings.luggage,
      customerName: bookings.customerName,
      customerEmail: bookings.customerEmail,
      customerPhone: bookings.customerPhone,
      total: bookings.total,
      paymentCurrency: bookings.paymentCurrency,
      cancelledAt: bookings.cancelledAt,
      createdAt: bookings.createdAt,
      attributionVia: partnerBookings.attributionVia,
      commissionMinor: partnerBookings.commissionMinor,
      settledAt: partnerBookings.settledAt,
    })
    .from(partnerBookings)
    .innerJoin(bookings, eq(bookings.reference, partnerBookings.bookingReference))
    .where(eq(partnerBookings.partnerId, partnerId))
    .orderBy(desc(bookings.pickupDate), desc(bookings.pickupTime))
    .limit(500);
}

export async function listPartnerBookings(partner: PartnerProfileRow, query: PartnerBookingsQuery) {
  const rows = await fetchPartnerBookingRows(partner.id);
  const today = bangkokToday();
  const qLower = query.q.toLowerCase();

  let upcomingCount = 0;
  let todayCount = 0;
  let pendingCount = 0;
  let completedCount = 0;
  let cancelledCount = 0;

  for (const r of rows) {
    if (r.status === "completed") completedCount += 1;
    else if (r.status === "cancelled" || r.status === "no_show" || r.status === "binned") cancelledCount += 1;
    else if (r.status === "pending_payment" || r.status === "pending") pendingCount += 1;

    if (r.status === "confirmed" && r.pickupDate >= today) upcomingCount += 1;
    if (r.pickupDate === today && r.status !== "cancelled") todayCount += 1;
  }

  const filtered = rows.filter((r) => {
    if (query.status === "upcoming" && !(r.pickupDate >= today && (r.status === "confirmed" || r.status === "pending_payment"))) {
      return false;
    }
    if (query.status === "confirmed" && r.status !== "confirmed") return false;
    if (query.status === "pending" && r.status !== "pending_payment" && r.status !== "pending") return false;
    if (query.status === "completed" && r.status !== "completed") return false;
    if (query.status === "cancelled" && r.status !== "cancelled" && r.status !== "no_show" && r.status !== "binned") {
      return false;
    }
    if (qLower) {
      const hay = `${r.reference} ${r.customerName} ${r.pickup} ${r.dropoff}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  const page = filtered
    .slice(query.offset, query.offset + query.limit)
    .map((r) => toPartnerBookingDto(r, partner.email));

  return {
    items: page,
    total: filtered.length,
    limit: query.limit,
    offset: query.offset,
    summary: {
      upcomingCount,
      todayCount,
      pendingCount,
      completedCount,
      cancelledCount,
    },
  };
}

export async function getPartnerBookingByReference(
  partner: PartnerProfileRow,
  reference: string,
): Promise<PartnerBookingDto | null> {
  await ensurePartnerHubTables();
  const [row] = await getDb()
    .select({
      reference: bookings.reference,
      status: bookings.status,
      paymentStatus: bookings.paymentStatus,
      pickupDate: bookings.pickupDate,
      pickupTime: bookings.pickupTime,
      pickup: bookings.pickup,
      dropoff: bookings.dropoff,
      vehicle: bookings.vehicle,
      passengers: bookings.passengers,
      luggage: bookings.luggage,
      customerName: bookings.customerName,
      customerEmail: bookings.customerEmail,
      customerPhone: bookings.customerPhone,
      total: bookings.total,
      paymentCurrency: bookings.paymentCurrency,
      cancelledAt: bookings.cancelledAt,
      createdAt: bookings.createdAt,
      attributionVia: partnerBookings.attributionVia,
      commissionMinor: partnerBookings.commissionMinor,
      settledAt: partnerBookings.settledAt,
    })
    .from(partnerBookings)
    .innerJoin(bookings, eq(bookings.reference, partnerBookings.bookingReference))
    .where(and(eq(partnerBookings.partnerId, partner.id), eq(bookings.reference, reference)))
    .limit(1);

  return row ? toPartnerBookingDto(row, partner.email) : null;
}

export async function listPartnerCommissions(partner: PartnerProfileRow, query: PartnerCommissionQuery) {
  const rows = await fetchPartnerBookingRows(partner.id);
  const qLower = query.q.toLowerCase();

  const allEntries: PartnerCommissionEntryDto[] = rows.map((row) => {
    const commissionState = partnerCommissionState(row.status);
    const payoutStatus = partnerCommissionPayoutStatus(row.status, row.settledAt);
    const commissionMinor = effectivePartnerCommissionMinor({
      storedCommissionMinor: row.commissionMinor,
      bookingStatus: row.status,
      partnerEmail: partner.email,
      customerEmail: row.customerEmail,
    });
    const maskedPhone = maskPhone(row.customerPhone);
    const maskedEmail = maskEmail(row.customerEmail);

    return {
      reference: row.reference,
      bookingStatus: row.status,
      payoutStatus,
      commissionState,
      pickupDate: row.pickupDate,
      pickupTime: row.pickupTime,
      pickupLocation: row.pickup,
      dropoffLocation: row.dropoff,
      vehicleType: row.vehicle,
      customerName: row.customerName,
      customerContactMasked: maskedPhone ?? maskedEmail,
      attributionVia: row.attributionVia,
      totalThb: row.total,
      totalMinor: thbToMinor(row.total),
      currency: (row.paymentCurrency || "thb").toUpperCase(),
      commissionMinor,
      settledAt: row.settledAt,
      cancelledAt: row.cancelledAt,
      createdAt: row.createdAt,
    };
  });

  const totals = summarizePartnerCommissions(allEntries);

  const filtered = allEntries.filter((entry) => {
    if (query.status !== "all" && entry.payoutStatus !== query.status) {
      return false;
    }
    if (qLower) {
      const hay = `${entry.reference} ${entry.customerName} ${entry.pickupLocation} ${entry.dropoffLocation}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  const page = filtered.slice(query.offset, query.offset + query.limit);

  return {
    items: page,
    total: filtered.length,
    limit: query.limit,
    offset: query.offset,
    summary: {
      ...totals,
      commissionPercent: partner.commissionPercent,
      discountPercent: partner.discountPercent,
      referralCode: partner.referralCode,
    },
  };
}

export async function listPartnerCustomerHistory(partner: PartnerProfileRow, query: PartnerHistoryQuery) {
  const rows = await fetchPartnerBookingRows(partner.id);
  const qLower = query.q.toLowerCase();

  type Group = {
    identitySeed: string;
    customerName: string;
    maskedEmail: string | null;
    maskedPhone: string | null;
    totalBookings: number;
    completedBookings: number;
    cancelledBookings: number;
    lastPickupDate: string;
    totalSpendThb: number;
    recentBookings: PartnerHistoryBookingDto[];
  };

  const groups = new Map<string, Group>();
  let totalCompleted = 0;
  let totalCancelled = 0;

  for (const r of rows) {
    const emailNorm = r.customerEmail.trim().toLowerCase();
    const phoneDigits = r.customerPhone.replace(/\D/g, "");
    const identitySeed = emailNorm || phoneDigits || `ref:${r.reference}`;

    const isCompleted = r.status === "completed";
    const isCancelled = r.status === "cancelled" || r.status === "no_show" || r.status === "binned";
    if (isCompleted) totalCompleted += 1;
    if (isCancelled) totalCancelled += 1;

    const commissionMinor = effectivePartnerCommissionMinor({
      storedCommissionMinor: r.commissionMinor,
      bookingStatus: r.status,
      partnerEmail: partner.email,
      customerEmail: r.customerEmail,
    });

    const ride: PartnerHistoryBookingDto = {
      reference: r.reference,
      pickupDate: r.pickupDate,
      pickupTime: r.pickupTime,
      pickupLocation: r.pickup,
      dropoffLocation: r.dropoff,
      status: r.status,
      totalThb: r.total,
      totalMinor: thbToMinor(r.total),
      commissionMinor,
      commissionState: partnerCommissionState(r.status),
      cancelledAt: r.cancelledAt,
    };

    const existing = groups.get(identitySeed);
    if (!existing) {
      groups.set(identitySeed, {
        identitySeed,
        customerName: r.customerName,
        maskedEmail: maskEmail(r.customerEmail),
        maskedPhone: maskPhone(r.customerPhone),
        totalBookings: 1,
        completedBookings: isCompleted ? 1 : 0,
        cancelledBookings: isCancelled ? 1 : 0,
        lastPickupDate: r.pickupDate,
        totalSpendThb: isCancelled ? 0 : r.total,
        recentBookings: [ride],
      });
    } else {
      existing.totalBookings += 1;
      if (isCompleted) existing.completedBookings += 1;
      if (isCancelled) existing.cancelledBookings += 1;
      if (!isCancelled) existing.totalSpendThb += r.total;
      if (r.pickupDate > existing.lastPickupDate) existing.lastPickupDate = r.pickupDate;
      if (existing.recentBookings.length < 10) existing.recentBookings.push(ride);
    }
  }

  const allGroups = Array.from(groups.values())
    .filter((g) => {
      if (!qLower) return true;
      const inName = g.customerName.toLowerCase().includes(qLower);
      const inRefs = g.recentBookings.some(
        (b) =>
          b.reference.toLowerCase().includes(qLower) ||
          b.pickupLocation.toLowerCase().includes(qLower) ||
          b.dropoffLocation.toLowerCase().includes(qLower),
      );
      return inName || inRefs;
    })
    .sort((a, b) => b.lastPickupDate.localeCompare(a.lastPickupDate));

  const slice = allGroups.slice(query.offset, query.offset + query.limit);
  const customers: PartnerCustomerHistoryDto[] = await Promise.all(
    slice.map(async (g) => ({
      customerKey: (await sha256(`${partner.id}:${g.identitySeed}`)).slice(0, 16),
      customerName: g.customerName,
      maskedEmail: g.maskedEmail,
      maskedPhone: g.maskedPhone,
      totalBookings: g.totalBookings,
      completedBookings: g.completedBookings,
      cancelledBookings: g.cancelledBookings,
      lastPickupDate: g.lastPickupDate,
      totalSpendThb: g.totalSpendThb,
      totalSpendMinor: thbToMinor(g.totalSpendThb),
      recentBookings: g.recentBookings,
    })),
  );

  return {
    customers,
    total: allGroups.length,
    limit: query.limit,
    offset: query.offset,
    summary: {
      totalCustomers: groups.size,
      completedCount: totalCompleted,
      cancelledCount: totalCancelled,
    },
  };
}

export function toPartnerSettingsDto(partner: PartnerProfileRow) {
  return {
    name: partner.businessName,
    address: partner.address,
    phone: partner.phone,
    category: partner.category as PartnerCategory,
    updatedAt: partner.updatedAt,
    managedByAdmin: true,
    mutableFields: [] as string[],
  };
}

/**
 * Updates ONLY allowlisted mutable partner settings (address, phone, category)
 * in one atomic D1 batch alongside an append-only partner_profile_audit record.
 */
export async function updatePartnerSettings(
  partner: PartnerProfileRow,
  actorCustomerId: string,
  patch: PartnerSettingsPatchInput,
) {
  await ensurePartnerHubTables();
  const nextAddress = patch.address ?? partner.address;
  const nextPhone = patch.phone ?? partner.phone;
  const nextCategory = patch.category ?? (partner.category as PartnerCategory);
  const now = new Date().toISOString();

  const changes: Record<string, { before: string; after: string }> = {};
  if (nextAddress !== partner.address) changes.address = { before: partner.address, after: nextAddress };
  if (nextPhone !== partner.phone) changes.phone = { before: partner.phone, after: nextPhone };
  if (nextCategory !== partner.category) changes.category = { before: partner.category, after: nextCategory };

  if (Object.keys(changes).length === 0) {
    return toPartnerSettingsDto(partner);
  }

  await env.DB.batch([
    env.DB
      .prepare(
        "UPDATE partner_profiles SET address = ?, phone = ?, category = ?, updated_at = ? WHERE id = ? AND status = 'approved'",
      )
      .bind(nextAddress, nextPhone, nextCategory, now, partner.id),
    env.DB
      .prepare(
        "INSERT INTO partner_profile_audit (id, partner_id, actor_type, actor_id, changes_json, created_at) VALUES (?, ?, 'partner', ?, ?, ?)",
      )
      .bind(crypto.randomUUID(), partner.id, actorCustomerId, JSON.stringify(changes), now),
  ]);

  return {
    address: nextAddress,
    phone: nextPhone,
    category: nextCategory,
    updatedAt: now,
    mutableFields: [...PARTNER_MUTABLE_SETTINGS_FIELDS],
  };
}

// ---- Partner Hub checkout & `?ref=` attribution bridge ----

export type ApprovedPartnerAttribution = {
  id: string;
  businessName: string;
  email: string;
  phone: string;
  commissionPercent: number;
  discountPercent: number;
  referralCode: string;
  autoApplyDiscount: boolean;
};

type RawApprovedPartnerRow = {
  id: string;
  business_name: string;
  email: string;
  phone: string;
  commission_percent: number;
  discount_percent: number;
  referral_code: string;
  auto_apply_discount?: number | null;
};

function mapApprovedPartner(row: RawApprovedPartnerRow | null): ApprovedPartnerAttribution | null {
  if (!row) return null;
  return {
    id: row.id,
    businessName: row.business_name,
    email: row.email,
    phone: row.phone,
    commissionPercent: Number(row.commission_percent ?? PARTNER_DEFAULT_COMMISSION_PERCENT),
    discountPercent: Number(row.discount_percent ?? PARTNER_DEFAULT_DISCOUNT_PERCENT),
    referralCode: row.referral_code,
    autoApplyDiscount: Boolean(row.auto_apply_discount),
  };
}

/** Look up an approved Partner Hub hotel/store by their referral code (exact or dash-insensitive). */
export async function approvedPartnerByReferralCode(code: string): Promise<ApprovedPartnerAttribution | null> {
  if (!env?.DB) return null;
  const cleaned = cleanCode(code);
  const rawUpper = code.trim().toUpperCase();
  if (cleaned.length < 3) return null;
  await ensurePartnerHubTables().catch(() => undefined);
  const row = (await env.DB
    .prepare(
      `SELECT id, business_name, email, phone, commission_percent, discount_percent, referral_code, auto_apply_discount
       FROM partner_profiles
       WHERE status = 'approved' AND (UPPER(referral_code) = ? OR REPLACE(UPPER(referral_code), '-', '') = ?)
       LIMIT 1`,
    )
    .bind(rawUpper, cleaned)
    .first()
    .catch(() => null)) as RawApprovedPartnerRow | null;
  return mapApprovedPartner(row);
}

/** Look up an approved Partner Hub hotel/store from a `?ref=` query parameter or `wd_ref` cookie. */
export async function approvedPartnerByRef(ref: string): Promise<ApprovedPartnerAttribution | null> {
  if (!env?.DB) return null;
  const normalized = normalizeRefParam(ref);
  if (!normalized) return null;
  const key = normalizeRefKey(normalized);
  if (key.length < 2) return null;
  await ensurePartnerHubTables().catch(() => undefined);
  const row = (await env.DB
    .prepare(
      `SELECT id, business_name, email, phone, commission_percent, discount_percent, referral_code, auto_apply_discount
       FROM partner_profiles
       WHERE status = 'approved' AND (LOWER(referral_code) = ? OR REPLACE(LOWER(referral_code), '-', '') = ?)
       LIMIT 1`,
    )
    .bind(normalized, key)
    .first()
    .catch(() => null)) as RawApprovedPartnerRow | null;
  return mapApprovedPartner(row);
}

/** Self-referral check for Partner Hub partners (Gmail dots/+alias, phone tail, and signed-in account email). */
export function isPartnerSelfReferral(
  partner: Pick<ApprovedPartnerAttribution, "email" | "phone">,
  email?: string | null,
  phone?: string | null,
  accountEmail?: string | null,
): boolean {
  return isSelfReferralMatch(partner, { email, phone, accountEmail });
}

/**
 * Prepare a `partner_bookings` row to execute atomically in the checkout D1 batch.
 * Commission is calculated strictly on net vehicle fare (after discount, excluding add-ons/stops).
 */
export async function partnerBookingStatement(input: {
  reference: string;
  partner: Pick<ApprovedPartnerAttribution, "id" | "commissionPercent">;
  via: "portal" | "qr" | "code" | "admin";
  netVehicleFareThb: number;
  subId?: string | null;
}) {
  await ensurePartnerHubTables();
  const netMinor = thbToMinor(Math.max(0, input.netVehicleFareThb));
  const commissionMinor =
    Number.isFinite(input.partner.commissionPercent) && input.partner.commissionPercent > 0
      ? Math.max(0, Math.round((netMinor * input.partner.commissionPercent) / 100))
      : 0;
  const subId = normalizeSubId(input.subId);
  return env.DB
    .prepare(
      "INSERT INTO partner_bookings(booking_reference, partner_id, attribution_via, commission_minor, original_commission_minor, sub_id, created_at) VALUES(?, ?, ?, ?, ?, ?, ?) ON CONFLICT(booking_reference) DO NOTHING",
    )
    .bind(input.reference, input.partner.id, input.via, commissionMinor, commissionMinor, subId, new Date().toISOString());
}

/** Idempotently reduce unpaid Partner Hub commission proportionally from original_commission_minor when a booking is refunded. */
export async function syncPartnerBookingOnRefund(reference: string, refundedMinor: number, originalMinor: number) {
  if (!env?.DB) return;
  await ensurePartnerHubTables().catch(() => undefined);
  const row = (await env.DB
    .prepare(
      "SELECT booking_reference, commission_minor, original_commission_minor, settled_at FROM partner_bookings WHERE booking_reference = ?",
    )
    .bind(reference)
    .first()
    .catch(() => null)) as {
    booking_reference: string;
    commission_minor: number;
    original_commission_minor: number | null;
    settled_at: string | null;
  } | null;
  if (!row || row.settled_at) return;
  const baseMinor = row.original_commission_minor ?? row.commission_minor;
  if (!Number.isFinite(baseMinor) || baseMinor <= 0) return;
  const clawbackMinor = computeRefundClawbackThb(baseMinor, refundedMinor, originalMinor);
  const nextMinor = Math.max(0, baseMinor - clawbackMinor);
  if (nextMinor !== row.commission_minor || row.original_commission_minor == null) {
    await env.DB
      .prepare(
        "UPDATE partner_bookings SET commission_minor = ?, original_commission_minor = COALESCE(original_commission_minor, ?) WHERE booking_reference = ? AND settled_at IS NULL",
      )
      .bind(nextMinor, baseMinor, reference)
      .run()
      .catch(() => undefined);
  }
}

// ---- Owner-only Admin Partner Hub payout settlement (V2 Finance Ledger) ----

export type AdminPartnerHubPayoutPartnerDto = {
  id: string;
  businessName: string;
  contactName: string;
  email: string;
  phone: string;
  category: PartnerCategory;
  status: PartnerStatus;
  referralCode: string;
  commissionPercent: number;
  unpaidMinor: number;
  unpaidRides: number;
  eligibleMinor: number;
  eligibleRides: number;
  heldMinor: number;
  heldRides: number;
  paidMinor: number;
  paidRides: number;
  lastSettledAt: string | null;
  minPayoutMinor: number;
  meetsThreshold: boolean;
  defaultWhtBps: number;
  payoutProfile: PayoutSummaryDto | null;
};

export async function listAdminPartnerHubPayouts(month?: string): Promise<{
  month: string | null;
  holdCutoff: string;
  partners: AdminPartnerHubPayoutPartnerDto[];
}> {
  await ensurePartnerHubTables();
  const validMonth = month && PARTNER_HUB_MONTH_REGEX.test(month) ? month : null;
  const holdCutoff = payoutHoldCutoffDate();
  const database = env.DB as unknown as SecurityDatabase;

  type PartnerRow = {
    id: string;
    business_name: string;
    contact_name: string;
    email: string;
    phone: string;
    category: string;
    status: string;
    referral_code: string;
    commission_percent: number;
    created_at: string;
  };

  type CompletedRideRow = {
    partner_id: string;
    commission_minor: number;
    settled_at: string | null;
    pickup_date: string;
    customer_email: string;
  };

  const [partnersRes, ridesRes, profilesMap] = await Promise.all([
    database
      .prepare(
        `SELECT id, business_name, contact_name, email, phone, category, status, referral_code, commission_percent, created_at
         FROM partner_profiles
         ORDER BY created_at DESC`,
      )
      .all<PartnerRow>(),
    validMonth
      ? database
          .prepare(
            `SELECT pb.partner_id, pb.commission_minor, pb.settled_at, b.pickup_date, b.customer_email
             FROM partner_bookings pb
             JOIN bookings b ON b.reference = pb.booking_reference
             WHERE b.status = 'completed' AND b.pickup_date LIKE ?`,
          )
          .bind(`${validMonth}-%`)
          .all<CompletedRideRow>()
      : database
          .prepare(
            `SELECT pb.partner_id, pb.commission_minor, pb.settled_at, b.pickup_date, b.customer_email
             FROM partner_bookings pb
             JOIN bookings b ON b.reference = pb.booking_reference
             WHERE b.status = 'completed'`,
          )
          .all<CompletedRideRow>(),
    getPayoutProfilesMap("partner_hub", database),
  ]);

  const ridesByPartner = new Map<string, CompletedRideRow[]>();
  for (const ride of ridesRes.results) {
    const list = ridesByPartner.get(ride.partner_id);
    if (list) list.push(ride);
    else ridesByPartner.set(ride.partner_id, [ride]);
  }

  const partners: AdminPartnerHubPayoutPartnerDto[] = partnersRes.results.map((p) => {
    const myRides = ridesByPartner.get(p.id) ?? [];
    let eligibleMinor = 0;
    let eligibleRides = 0;
    let heldMinor = 0;
    let heldRides = 0;
    let paidMinor = 0;
    let paidRides = 0;
    let lastSettledAt: string | null = null;

    for (const r of myRides) {
      const commissionMinor = effectivePartnerCommissionMinor({
        storedCommissionMinor: Number(r.commission_minor),
        bookingStatus: "completed",
        partnerEmail: p.email,
        customerEmail: r.customer_email,
      });
      if (commissionMinor <= 0) continue;

      if (r.settled_at) {
        paidMinor += commissionMinor;
        paidRides += 1;
        if (!lastSettledAt || r.settled_at > lastSettledAt) {
          lastSettledAt = r.settled_at;
        }
      } else if (r.pickup_date <= holdCutoff) {
        eligibleMinor += commissionMinor;
        eligibleRides += 1;
      } else {
        heldMinor += commissionMinor;
        heldRides += 1;
      }
    }

    const unpaidMinor = eligibleMinor + heldMinor;
    const unpaidRides = eligibleRides + heldRides;
    const profile = profilesMap.get(p.id) ?? null;
    const minPayoutMinor = (profile?.minPayoutThb ?? DEFAULT_MIN_PAYOUT_THB) * 100;
    const defaultWhtBps = profile?.configured ? profile.defaultWhtBps : 0;

    return {
      id: p.id,
      businessName: p.business_name,
      contactName: p.contact_name,
      email: p.email,
      phone: p.phone,
      category: p.category as PartnerCategory,
      status: p.status as PartnerStatus,
      referralCode: p.referral_code,
      commissionPercent: Number(p.commission_percent),
      unpaidMinor,
      unpaidRides,
      eligibleMinor,
      eligibleRides,
      heldMinor,
      heldRides,
      paidMinor,
      paidRides,
      lastSettledAt,
      minPayoutMinor,
      meetsThreshold: eligibleMinor >= minPayoutMinor,
      defaultWhtBps,
      payoutProfile: toPayoutSummary(profile),
    };
  });

  partners.sort(
    (a, b) =>
      b.eligibleMinor - a.eligibleMinor ||
      b.unpaidMinor - a.unpaidMinor ||
      b.paidMinor - a.paidMinor ||
      a.businessName.localeCompare(b.businessName),
  );

  return {
    month: validMonth,
    holdCutoff,
    partners,
  };
}

export type ExecutePartnerHubPayoutInput = {
  partnerId: string;
  ownerId: string;
  month?: string;
  whtBps?: number | null;
  transferReference?: string | null;
  includeHeld?: boolean;
  ipHash?: string | null;
  idempotencyKey?: string;
};

export type ExecutePartnerHubPayoutResult =
  | {
      ok: true;
      duplicate: boolean;
      paid: number;
      payoutId: string | null;
      grossMinor: number;
      whtMinor: number;
      netMinor: number;
      emailSent: boolean;
    }
  | {
      ok: false;
      status: number;
      code: string;
      error: string;
    };

/**
 * Execute an Owner-approved Partner Hub payout through the V2 Finance Ledger (`executeOwnerPayoutBatch`):
 * - Uses strict integer satang (`commission_minor`) and `payeeType: "affiliate"` to satisfy live prod D1 CHECK constraints
 * - Enforces the 14-day post-ride refund hold unless `includeHeld: true`
 * - Atomically stamps `partner_bookings.settled_at` + `payout_id` and records a `partner_profile_audit` entry
 * - Sends a zero-PII remittance email once (skipped on duplicate replay)
 */
export async function executePartnerHubPayout(
  input: ExecutePartnerHubPayoutInput,
): Promise<ExecutePartnerHubPayoutResult> {
  await ensurePartnerHubTables();
  const database = env.DB as unknown as SecurityDatabase;

  const month = input.month && PARTNER_HUB_MONTH_REGEX.test(input.month) ? input.month : undefined;
  const includeHeld = Boolean(input.includeHeld);
  const transferReference = input.transferReference?.trim().slice(0, 120) || null;
  const callerIdempotencyKey = input.idempotencyKey?.trim().slice(0, 120) || undefined;

  const partner = await database
    .prepare("SELECT id, business_name, email, status FROM partner_profiles WHERE id = ? LIMIT 1")
    .bind(input.partnerId)
    .first<{ id: string; business_name: string; email: string; status: string }>();

  if (!partner) {
    return {
      ok: false,
      status: 404,
      code: "PARTNER_NOT_FOUND",
      error: "Partner profile not found.",
    };
  }

  let whtBps: number;
  if (input.whtBps === undefined || input.whtBps === null) {
    const profile = await getPayoutProfile("partner_hub", input.partnerId, database).catch(() => null);
    whtBps = profile?.configured ? profile.defaultWhtBps : 0;
  } else {
    whtBps = input.whtBps;
  }

  if (!Number.isInteger(whtBps) || whtBps < 0 || whtBps > 1500) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_WHT_BPS",
      error: "WHT rate must be an integer between 0 and 1500 basis points (0–15%).",
    };
  }

  if (callerIdempotencyKey) {
    await ensureFinanceLedgerTables(database);
    const existing = await database
      .prepare("SELECT id, payee_id, gross_minor, wht_minor, net_minor FROM payouts WHERE idempotency_key = ? LIMIT 1")
      .bind(callerIdempotencyKey)
      .first<{ id: string; payee_id: string; gross_minor: number; wht_minor: number; net_minor: number }>();
    if (existing) {
      if (existing.payee_id !== input.partnerId) {
        return {
          ok: false,
          status: 409,
          code: "IDEMPOTENCY_KEY_CONFLICT",
          error: "This idempotency key was already used for another partner payout.",
        };
      }
      const countRow = await database
        .prepare("SELECT COUNT(*) AS n FROM payout_items WHERE payout_id = ?")
        .bind(existing.id)
        .first<{ n: number }>();
      return {
        ok: true,
        duplicate: true,
        paid: Number(countRow?.n ?? 0),
        payoutId: existing.id,
        grossMinor: Number(existing.gross_minor),
        whtMinor: Number(existing.wht_minor),
        netMinor: Number(existing.net_minor),
        emailSent: false,
      };
    }
  }

  const holdCutoff = payoutHoldCutoffDate();
  const unpaidRes = await (month
    ? database
        .prepare(
          `SELECT pb.booking_reference, pb.commission_minor, b.pickup_date, b.customer_email
           FROM partner_bookings pb
           JOIN bookings b ON b.reference = pb.booking_reference
           WHERE pb.partner_id = ?
             AND pb.settled_at IS NULL
             AND pb.commission_minor > 0
             AND b.status = 'completed'
             AND b.pickup_date LIKE ?
           ORDER BY pb.created_at ASC, pb.booking_reference ASC`,
        )
        .bind(input.partnerId, `${month}-%`)
    : database
        .prepare(
          `SELECT pb.booking_reference, pb.commission_minor, b.pickup_date, b.customer_email
           FROM partner_bookings pb
           JOIN bookings b ON b.reference = pb.booking_reference
           WHERE pb.partner_id = ?
             AND pb.settled_at IS NULL
             AND pb.commission_minor > 0
             AND b.status = 'completed'
           ORDER BY pb.created_at ASC, pb.booking_reference ASC`,
        )
        .bind(input.partnerId)
  ).all<{
    booking_reference: string;
    commission_minor: number;
    pickup_date: string;
    customer_email: string;
  }>();

  const eligibleItems: Array<{ bookingReference: string; commissionMinor: number }> = [];
  let heldCount = 0;

  for (const row of unpaidRes.results) {
    const commissionMinor = effectivePartnerCommissionMinor({
      storedCommissionMinor: Number(row.commission_minor),
      bookingStatus: "completed",
      partnerEmail: partner.email,
      customerEmail: row.customer_email,
    });
    if (!Number.isSafeInteger(commissionMinor) || commissionMinor <= 0) continue;

    if (includeHeld || row.pickup_date <= holdCutoff) {
      eligibleItems.push({ bookingReference: row.booking_reference, commissionMinor });
    } else {
      heldCount += 1;
    }
  }

  if (!includeHeld && eligibleItems.length === 0 && heldCount > 0) {
    return {
      ok: false,
      status: 409,
      code: "RIDES_IN_HOLD",
      error: "Completed rides are still within the 14-day refund hold window. Check 'Include held rides' to override.",
    };
  }

  if (eligibleItems.length === 0) {
    return {
      ok: true,
      duplicate: false,
      paid: 0,
      payoutId: null,
      grossMinor: 0,
      whtMinor: 0,
      netMinor: 0,
      emailSent: false,
    };
  }

  const fingerprint = await sha256(
    `${input.partnerId}:${month ?? "all"}:${eligibleItems.map((i) => i.bookingReference).join(",")}:${whtBps}`,
  );
  const idempotencyKey = callerIdempotencyKey ?? `partner-hub-payout:${fingerprint.slice(0, 40)}`;

  let batch = await executeOwnerPayoutBatch(
    {
      idempotencyKey,
      payeeType: "affiliate",
      payeeId: input.partnerId,
      whtBps,
      transferReference,
      items: eligibleItems.map((item) => ({
        sourceType: "commission",
        sourceId: `partner-hub:${item.bookingReference}`,
        bookingReference: item.bookingReference,
        amountMinor: item.commissionMinor,
      })),
      actorType: "owner",
      ownerId: input.ownerId,
      ipHash: input.ipHash ?? null,
    },
    database,
  );

  // If two concurrent requests raced past the pre-insert lookup in executeOwnerPayoutBatch
  // and hit UNIQUE on idempotency_key or payout_items, resolve the winning idempotent batch.
  if (!batch.ok && batch.code === "DUPLICATE_PAYOUT_ITEM") {
    const existing = await database
      .prepare("SELECT id, payee_id, gross_minor, wht_minor, net_minor FROM payouts WHERE idempotency_key = ? LIMIT 1")
      .bind(idempotencyKey)
      .first<{ id: string; payee_id: string; gross_minor: number; wht_minor: number; net_minor: number }>();
    if (existing && existing.payee_id === input.partnerId) {
      batch = {
        ok: true,
        duplicate: true,
        payoutId: existing.id,
        grossMinor: Number(existing.gross_minor),
        whtMinor: Number(existing.wht_minor),
        netMinor: Number(existing.net_minor),
      };
    }
  }

  if (!batch.ok) {
    return { ok: false, status: batch.status, code: batch.code, error: batch.message };
  }

  const now = new Date().toISOString();
  const settleStmts = eligibleItems.map((item) =>
    env.DB
      .prepare(
        "UPDATE partner_bookings SET settled_at = ?, payout_id = ? WHERE booking_reference = ? AND partner_id = ? AND settled_at IS NULL",
      )
      .bind(now, batch.payoutId, item.bookingReference, input.partnerId),
  );

  if (!batch.duplicate) {
    settleStmts.push(
      env.DB
        .prepare(
          "INSERT INTO partner_profile_audit (id, partner_id, actor_type, actor_id, changes_json, created_at) VALUES (?, ?, 'staff', ?, ?, ?)",
        )
        .bind(
          crypto.randomUUID(),
          input.partnerId,
          input.ownerId,
          JSON.stringify({
            payoutSettled: {
              payoutId: batch.payoutId,
              rides: eligibleItems.length,
              grossMinor: batch.grossMinor,
              whtBps,
              whtMinor: batch.whtMinor,
              netMinor: batch.netMinor,
              month: month ?? null,
              includeHeld,
              transferReference,
            },
          }),
          now,
        ),
    );
  }

  if (settleStmts.length > 0) {
    await env.DB.batch(settleStmts);
  }

  let emailSent = false;
  if (!batch.duplicate && partner.email) {
    emailSent = await sendPartnerHubPayoutSettledEmail(
      { id: partner.id, businessName: partner.business_name, email: partner.email },
      {
        payoutId: batch.payoutId,
        ridesCount: eligibleItems.length,
        grossMinor: batch.grossMinor,
        whtMinor: batch.whtMinor,
        netMinor: batch.netMinor,
        transferReference,
        month: month ?? null,
      },
    ).catch(() => false);
  }

  return {
    ok: true,
    duplicate: batch.duplicate,
    paid: eligibleItems.length,
    payoutId: batch.payoutId,
    grossMinor: batch.grossMinor,
    whtMinor: batch.whtMinor,
    netMinor: batch.netMinor,
    emailSent,
  };
}
