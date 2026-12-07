import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { COMMITTED_SQL } from "@/lib/booking-status";
import {
  chauffeurPreferencesSchema,
  delegatedBookingSchema,
  formatChauffeurPreferencesThai,
  sanitizeSingleLine,
  type ChauffeurPreferences,
  type DelegatedBookingDetails,
} from "@/lib/chauffeur-preferences";
import { escapeCsvCell, formatSatangToThb } from "@/lib/modules/finance/bank-csv";
import type { SecurityDatabase } from "@/lib/worker-db";

export const MONTHLY_RIDES_ESTIMATES = ["10-25", "25-60", "60-150", "150+"] as const;
export type MonthlyRidesEstimate = (typeof MONTHLY_RIDES_ESTIMATES)[number];

export const CORPORATE_BILLING_CYCLES = [
  "monthly_net_30",
  "monthly_net_15",
  "biweekly",
  "per_ride_card",
] as const;
export type CorporateBillingCycle = (typeof CORPORATE_BILLING_CYCLES)[number];

export const CORPORATE_ACCOUNT_STATUSES = [
  "pending_review",
  "approved",
  "active",
  "paused",
  "declined",
] as const;
export type CorporateAccountStatus = (typeof CORPORATE_ACCOUNT_STATUSES)[number];

export const EVENT_TYPES = ["conference", "roadshow", "wedding", "diplomatic", "other"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const EVENT_INQUIRY_STATUSES = [
  "new",
  "quoting",
  "confirmed",
  "completed",
  "cancelled",
] as const;
export type EventInquiryStatus = (typeof EVENT_INQUIRY_STATUSES)[number];

const PHONE_RE = /^[+0-9() .-]{7,30}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const CONTROL_CHARS_MULTILINE_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

export function sanitizeMultiline(value: string, maxLength: number): string {
  return value
    .replace(CONTROL_CHARS_MULTILINE_RE, " ")
    .replace(/\r\n?/g, "\n")
    .trim()
    .slice(0, maxLength);
}

export function normalizeThaiTaxId(raw: string): string {
  return raw.replace(/[\s-]/g, "").trim();
}

export const corporateInquirySchema = z.object({
  companyName: z
    .string()
    .transform((v) => sanitizeSingleLine(v, 160))
    .refine((v) => v.length >= 2, "Enter your legal company or organization name."),
  taxId: z
    .string()
    .transform(normalizeThaiTaxId)
    .refine((v) => /^\d{13}$/.test(v), "Enter a valid 13-digit Thai Tax ID."),
  contactName: z
    .string()
    .transform((v) => sanitizeSingleLine(v, 100))
    .refine((v) => v.length >= 2, "Enter the primary contact name."),
  contactEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email("Enter a valid corporate email address.")
    .max(254),
  contactPhone: z
    .string()
    .transform((v) => sanitizeSingleLine(v, 30))
    .refine((v) => PHONE_RE.test(v), "Enter a valid phone or WhatsApp number."),
  monthlyRidesEstimate: z.enum(MONTHLY_RIDES_ESTIMATES),
  billingCycle: z.enum(CORPORATE_BILLING_CYCLES).default("monthly_net_30"),
  hp: z.string().max(0, "Spam check failed.").optional().default(""),
});

export type CorporateInquiryInput = z.infer<typeof corporateInquirySchema>;

export const eventVehicleMixSchema = z
  .object({
    sedans: z.number().int().min(0).max(100).default(0),
    suvs: z.number().int().min(0).max(100).default(0),
    commuters: z.number().int().min(0).max(100).default(0),
    alphards: z.number().int().min(0).max(100).default(0),
  })
  .strict();

export type EventVehicleMix = z.infer<typeof eventVehicleMixSchema>;

export function totalVehiclesInMix(mix: EventVehicleMix): number {
  return mix.sedans + mix.suvs + mix.commuters + mix.alphards;
}

export const eventFleetInquirySchema = z
  .object({
    eventName: z
      .string()
      .transform((v) => sanitizeSingleLine(v, 160))
      .refine((v) => v.length >= 2, "Enter your event or roadshow name."),
    eventType: z.enum(EVENT_TYPES),
    venueCity: z
      .string()
      .transform((v) => sanitizeSingleLine(v, 120))
      .refine((v) => v.length >= 2, "Enter the venue or Thai city."),
    startDate: z.string().regex(DATE_RE, "Choose a valid start date (YYYY-MM-DD)."),
    endDate: z.string().regex(DATE_RE, "Choose a valid end date (YYYY-MM-DD)."),
    vehicleMix: eventVehicleMixSchema,
    contactName: z
      .string()
      .transform((v) => sanitizeSingleLine(v, 100))
      .refine((v) => v.length >= 2, "Enter the event coordinator’s full name."),
    contactEmail: z
      .string()
      .trim()
      .toLowerCase()
      .email("Enter a valid email address.")
      .max(254),
    contactPhone: z
      .string()
      .transform((v) => sanitizeSingleLine(v, 30))
      .refine((v) => PHONE_RE.test(v), "Enter a valid phone or WhatsApp number."),
    manifestNotes: z
      .string()
      .max(2000)
      .transform((v) => sanitizeMultiline(v, 2000))
      .optional()
      .default(""),
    hp: z.string().max(0, "Spam check failed.").optional().default(""),
  })
  .superRefine((data, ctx) => {
    if (data.endDate < data.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endDate"],
        message: "End date must be on or after the start date.",
      });
    }
    const count = totalVehiclesInMix(data.vehicleMix);
    if (count < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["vehicleMix"],
        message: "Select at least 1 vehicle in your event fleet mix.",
      });
    }
    if (count > 200) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["vehicleMix"],
        message: "Maximum 200 vehicles per online fleet inquiry. Contact operations for larger fleets.",
      });
    }
  });

export type EventFleetInquiryInput = z.infer<typeof eventFleetInquirySchema>;

export const invoiceQuerySchema = z.object({
  month: z.string().regex(MONTH_RE, "Use month format YYYY-MM (e.g. 2026-12)."),
  company: z
    .string()
    .max(120)
    .transform((v) => sanitizeSingleLine(v, 120))
    .optional()
    .default(""),
  format: z.enum(["json", "csv"]).default("json"),
});

export type InvoiceQueryInput = z.infer<typeof invoiceQuerySchema>;

export const saveBookingChauffeurMetaSchema = z.object({
  bookingReference: z
    .string()
    .trim()
    .min(3)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/, "Invalid booking reference."),
  delegated: delegatedBookingSchema,
  preferences: chauffeurPreferencesSchema,
});

export type SaveBookingChauffeurMetaInput = z.infer<typeof saveBookingChauffeurMetaSchema>;

export async function ensureCorporateTables(db: SecurityDatabase): Promise<void> {
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS corporate_accounts (
        id TEXT PRIMARY KEY,
        company_name TEXT NOT NULL,
        tax_id TEXT NOT NULL,
        contact_name TEXT NOT NULL,
        contact_email TEXT NOT NULL,
        contact_phone TEXT NOT NULL,
        monthly_rides_estimate TEXT NOT NULL,
        billing_cycle TEXT NOT NULL DEFAULT 'monthly_net_30' CHECK(billing_cycle IN ('monthly_net_30','monthly_net_15','biweekly','per_ride_card')),
        status TEXT NOT NULL DEFAULT 'pending_review' CHECK(status IN ('pending_review','approved','active','paused','declined')),
        created_at TEXT NOT NULL
      )`,
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_corporate_accounts_status_created
        ON corporate_accounts(status, created_at DESC)`,
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_corporate_accounts_tax_id
        ON corporate_accounts(tax_id)`,
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS event_fleet_inquiries (
        id TEXT PRIMARY KEY,
        event_name TEXT NOT NULL,
        event_type TEXT NOT NULL CHECK(event_type IN ('conference','roadshow','wedding','diplomatic','other')),
        venue_city TEXT NOT NULL,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        vehicle_count INTEGER NOT NULL CHECK(vehicle_count >= 1 AND vehicle_count <= 200),
        vehicle_mix_json TEXT NOT NULL,
        contact_name TEXT NOT NULL,
        contact_email TEXT NOT NULL,
        contact_phone TEXT NOT NULL,
        manifest_notes TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','quoting','confirmed','completed','cancelled')),
        created_at TEXT NOT NULL
      )`,
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_event_fleet_inquiries_status_start
        ON event_fleet_inquiries(status, start_date)`,
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS booking_chauffeur_meta (
        booking_reference TEXT PRIMARY KEY,
        booked_for_other INTEGER NOT NULL DEFAULT 0 CHECK(booked_for_other IN (0, 1)),
        passenger_name TEXT,
        passenger_phone TEXT,
        hide_price_from_passenger INTEGER NOT NULL DEFAULT 0 CHECK(hide_price_from_passenger IN (0, 1)),
        cost_center_code TEXT,
        preferences_json TEXT NOT NULL DEFAULT '{}',
        preferences_thai_summary TEXT NOT NULL DEFAULT '',
        ev_hybrid_preferred INTEGER NOT NULL DEFAULT 0 CHECK(ev_hybrid_preferred IN (0, 1)),
        created_at TEXT NOT NULL
      )`,
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_booking_chauffeur_meta_cost_center
        ON booking_chauffeur_meta(cost_center_code)`,
    ),
  ]);
}

export type CorporateAccountRecord = {
  id: string;
  companyName: string;
  taxId: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  monthlyRidesEstimate: string;
  billingCycle: CorporateBillingCycle;
  status: CorporateAccountStatus;
  createdAt: string;
};

export async function createCorporateAccountInquiry(
  db: SecurityDatabase,
  input: CorporateInquiryInput,
): Promise<CorporateAccountRecord> {
  await ensureCorporateTables(db);
  const id = `corp_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const createdAt = new Date().toISOString();
  const status: CorporateAccountStatus = "pending_review";

  await db
    .prepare(
      `INSERT INTO corporate_accounts (
        id, company_name, tax_id, contact_name, contact_email, contact_phone,
        monthly_rides_estimate, billing_cycle, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      input.companyName,
      input.taxId,
      input.contactName,
      input.contactEmail,
      input.contactPhone,
      input.monthlyRidesEstimate,
      input.billingCycle,
      status,
      createdAt,
    )
    .run();

  return {
    id,
    companyName: input.companyName,
    taxId: input.taxId,
    contactName: input.contactName,
    contactEmail: input.contactEmail,
    contactPhone: input.contactPhone,
    monthlyRidesEstimate: input.monthlyRidesEstimate,
    billingCycle: input.billingCycle,
    status,
    createdAt,
  };
}

type CorporateAccountRow = {
  id: string;
  company_name: string;
  tax_id: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  monthly_rides_estimate: string;
  billing_cycle: CorporateBillingCycle;
  status: CorporateAccountStatus;
  created_at: string;
};

export async function listCorporateAccounts(
  db: SecurityDatabase,
  limit = 50,
): Promise<CorporateAccountRecord[]> {
  await ensureCorporateTables(db);
  const bounded = Math.max(1, Math.min(200, Math.trunc(limit)));
  const { results } = await db
    .prepare(
      `SELECT id, company_name, tax_id, contact_name, contact_email, contact_phone,
              monthly_rides_estimate, billing_cycle, status, created_at
       FROM corporate_accounts
       ORDER BY created_at DESC
       LIMIT ?`,
    )
    .bind(bounded)
    .all<CorporateAccountRow>();

  return results.map((row) => ({
    id: row.id,
    companyName: row.company_name,
    taxId: row.tax_id,
    contactName: row.contact_name,
    contactEmail: row.contact_email,
    contactPhone: row.contact_phone,
    monthlyRidesEstimate: row.monthly_rides_estimate,
    billingCycle: row.billing_cycle,
    status: row.status,
    createdAt: row.created_at,
  }));
}

export type EventFleetInquiryRecord = {
  id: string;
  eventName: string;
  eventType: EventType;
  venueCity: string;
  startDate: string;
  endDate: string;
  vehicleCount: number;
  vehicleMix: EventVehicleMix;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  manifestNotes: string;
  status: EventInquiryStatus;
  createdAt: string;
};

export async function createEventFleetInquiry(
  db: SecurityDatabase,
  input: EventFleetInquiryInput,
): Promise<EventFleetInquiryRecord> {
  await ensureCorporateTables(db);
  const id = `evt_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const createdAt = new Date().toISOString();
  const status: EventInquiryStatus = "new";
  // Vehicle count is strictly derived server-side from validated vehicleMix.
  const vehicleCount = totalVehiclesInMix(input.vehicleMix);
  const vehicleMixJson = JSON.stringify(input.vehicleMix);

  await db
    .prepare(
      `INSERT INTO event_fleet_inquiries (
        id, event_name, event_type, venue_city, start_date, end_date,
        vehicle_count, vehicle_mix_json, contact_name, contact_email,
        contact_phone, manifest_notes, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      input.eventName,
      input.eventType,
      input.venueCity,
      input.startDate,
      input.endDate,
      vehicleCount,
      vehicleMixJson,
      input.contactName,
      input.contactEmail,
      input.contactPhone,
      input.manifestNotes,
      status,
      createdAt,
    )
    .run();

  return {
    id,
    eventName: input.eventName,
    eventType: input.eventType,
    venueCity: input.venueCity,
    startDate: input.startDate,
    endDate: input.endDate,
    vehicleCount,
    vehicleMix: input.vehicleMix,
    contactName: input.contactName,
    contactEmail: input.contactEmail,
    contactPhone: input.contactPhone,
    manifestNotes: input.manifestNotes,
    status,
    createdAt,
  };
}

type EventFleetRow = {
  id: string;
  event_name: string;
  event_type: EventType;
  venue_city: string;
  start_date: string;
  end_date: string;
  vehicle_count: number;
  vehicle_mix_json: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  manifest_notes: string;
  status: EventInquiryStatus;
  created_at: string;
};

export async function listEventFleetInquiries(
  db: SecurityDatabase,
  limit = 50,
): Promise<EventFleetInquiryRecord[]> {
  await ensureCorporateTables(db);
  const bounded = Math.max(1, Math.min(200, Math.trunc(limit)));
  const { results } = await db
    .prepare(
      `SELECT id, event_name, event_type, venue_city, start_date, end_date,
              vehicle_count, vehicle_mix_json, contact_name, contact_email,
              contact_phone, manifest_notes, status, created_at
       FROM event_fleet_inquiries
       ORDER BY created_at DESC
       LIMIT ?`,
    )
    .bind(bounded)
    .all<EventFleetRow>();

  return results.map((row) => {
    const parsedMix = eventVehicleMixSchema.safeParse(
      (() => {
        try {
          return JSON.parse(row.vehicle_mix_json);
        } catch {
          return {};
        }
      })(),
    );
    return {
      id: row.id,
      eventName: row.event_name,
      eventType: row.event_type,
      venueCity: row.venue_city,
      startDate: row.start_date,
      endDate: row.end_date,
      vehicleCount: row.vehicle_count,
      vehicleMix: parsedMix.success
        ? parsedMix.data
        : { sedans: 0, suvs: 0, commuters: 0, alphards: 0 },
      contactName: row.contact_name,
      contactEmail: row.contact_email,
      contactPhone: row.contact_phone,
      manifestNotes: row.manifest_notes,
      status: row.status,
      createdAt: row.created_at,
    };
  });
}

export type BookingChauffeurMetaRecord = {
  bookingReference: string;
  delegated: DelegatedBookingDetails;
  preferences: ChauffeurPreferences;
  preferencesThaiSummary: string;
  createdAt: string;
};

export async function saveBookingChauffeurMeta(
  db: SecurityDatabase,
  input: SaveBookingChauffeurMetaInput,
): Promise<BookingChauffeurMetaRecord> {
  await ensureCorporateTables(db);
  const createdAt = new Date().toISOString();
  const preferencesThaiSummary = formatChauffeurPreferencesThai(input.preferences);
  const preferencesJson = JSON.stringify(input.preferences);

  await db
    .prepare(
      `INSERT INTO booking_chauffeur_meta (
        booking_reference, booked_for_other, passenger_name, passenger_phone,
        hide_price_from_passenger, cost_center_code, preferences_json,
        preferences_thai_summary, ev_hybrid_preferred, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(booking_reference) DO UPDATE SET
        booked_for_other = excluded.booked_for_other,
        passenger_name = excluded.passenger_name,
        passenger_phone = excluded.passenger_phone,
        hide_price_from_passenger = excluded.hide_price_from_passenger,
        cost_center_code = excluded.cost_center_code,
        preferences_json = excluded.preferences_json,
        preferences_thai_summary = excluded.preferences_thai_summary,
        ev_hybrid_preferred = excluded.ev_hybrid_preferred`,
    )
    .bind(
      input.bookingReference,
      input.delegated.bookedForOther ? 1 : 0,
      input.delegated.bookedForOther ? input.delegated.passengerName || null : null,
      input.delegated.bookedForOther ? input.delegated.passengerPhone || null : null,
      input.delegated.bookedForOther && input.delegated.hidePriceFromPassenger ? 1 : 0,
      input.delegated.costCenterCode || null,
      preferencesJson,
      preferencesThaiSummary,
      input.preferences.evHybridPreferred ? 1 : 0,
      createdAt,
    )
    .run();

  return {
    bookingReference: input.bookingReference,
    delegated: input.delegated,
    preferences: input.preferences,
    preferencesThaiSummary,
    createdAt,
  };
}

type BookingChauffeurMetaRow = {
  booking_reference: string;
  booked_for_other: number;
  passenger_name: string | null;
  passenger_phone: string | null;
  hide_price_from_passenger: number;
  cost_center_code: string | null;
  preferences_json: string;
  preferences_thai_summary: string;
  ev_hybrid_preferred: number;
  created_at: string;
};

export async function getBookingChauffeurMeta(
  db: SecurityDatabase,
  bookingReference: string,
): Promise<BookingChauffeurMetaRecord | null> {
  await ensureCorporateTables(db);
  const row = await db
    .prepare(
      `SELECT booking_reference, booked_for_other, passenger_name, passenger_phone,
              hide_price_from_passenger, cost_center_code, preferences_json,
              preferences_thai_summary, ev_hybrid_preferred, created_at
       FROM booking_chauffeur_meta
       WHERE booking_reference = ?`,
    )
    .bind(bookingReference)
    .first<BookingChauffeurMetaRow>();

  if (!row) return null;
  const parsedPrefs = chauffeurPreferencesSchema.safeParse(
    (() => {
      try {
        return JSON.parse(row.preferences_json);
      } catch {
        return {};
      }
    })(),
  );
  const preferences: ChauffeurPreferences = parsedPrefs.success
    ? { ...parsedPrefs.data, evHybridPreferred: row.ev_hybrid_preferred === 1 || parsedPrefs.data.evHybridPreferred }
    : {
        acTemperature: null,
        atmosphere: null,
        amenities: [],
        airportNameSign: "",
        evHybridPreferred: row.ev_hybrid_preferred === 1,
      };

  return {
    bookingReference: row.booking_reference,
    delegated: {
      bookedForOther: row.booked_for_other === 1,
      passengerName: row.passenger_name ?? "",
      passengerPhone: row.passenger_phone ?? "",
      hidePriceFromPassenger: row.hide_price_from_passenger === 1,
      costCenterCode: row.cost_center_code ?? "",
    },
    preferences,
    preferencesThaiSummary: row.preferences_thai_summary || formatChauffeurPreferencesThai(preferences),
    createdAt: row.created_at,
  };
}

/**
 * Splits a VAT-inclusive THB integer amount into exact integer satang components
 * under Thailand's 7% VAT rule: preVat + vat7 === gross (zero floating-point drift).
 */
export function splitThaiVatInclusiveThb(grossThb: number): {
  grossSatang: number;
  preVatSatang: number;
  vat7Satang: number;
} {
  const safeGrossThb = Number.isFinite(grossThb) ? Math.max(0, Math.round(grossThb)) : 0;
  const grossSatang = safeGrossThb * 100;
  const preVatSatang = Math.round((grossSatang * 100) / 107);
  const vat7Satang = grossSatang - preVatSatang;
  return { grossSatang, preVatSatang, vat7Satang };
}

export function monthDateBounds(month: string): { startDate: string; endExclusive: string } {
  const [yearStr, monthStr] = month.split("-");
  const year = Number(yearStr);
  const monthIndex = Number(monthStr); // 1..12
  const nextYear = monthIndex === 12 ? year + 1 : year;
  const nextMonth = monthIndex === 12 ? 1 : monthIndex + 1;
  return {
    startDate: `${yearStr}-${monthStr}-01`,
    endExclusive: `${String(nextYear).padStart(4, "0")}-${String(nextMonth).padStart(2, "0")}-01`,
  };
}

function escapeSqlLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export type CorporateInvoiceLineItem = {
  bookingReference: string;
  pickupDate: string;
  pickupTime: string;
  companyName: string;
  taxId: string;
  branch: string;
  costCenterCode: string;
  passengerLabel: string;
  bookedForOther: boolean;
  hidePriceFromPassenger: boolean;
  route: string;
  vehicle: string;
  evHybridPreferred: boolean;
  preVatThb: string;
  vat7Thb: string;
  grossThb: string;
  preVatSatang: number;
  vat7Satang: number;
  grossSatang: number;
};

export type CorporateInvoiceCompanyBreakdown = {
  companyName: string;
  taxId: string;
  rideCount: number;
  evHybridRideCount: number;
  preVatThb: string;
  vat7Thb: string;
  grossThb: string;
};

export type MonthlyCorporateInvoiceSummary = {
  invoiceNumber: string;
  month: string;
  companyFilter: string;
  currency: "THB";
  vatRatePercent: 7;
  generatedAt: string;
  totals: {
    rideCount: number;
    evHybridRideCount: number;
    evHybridSharePercent: number;
    preVatSatang: number;
    vat7Satang: number;
    grossSatang: number;
    preVatThb: string;
    vat7Thb: string;
    grossThb: string;
  };
  companies: CorporateInvoiceCompanyBreakdown[];
  lines: CorporateInvoiceLineItem[];
};

type InvoiceQueryRow = {
  reference: string;
  pickup_date: string;
  pickup_time: string;
  pickup: string;
  dropoff: string;
  vehicle: string;
  customer_name: string;
  customer_surname: string | null;
  total: number;
  tax_name: string | null;
  tax_id: string | null;
  tax_branch: string | null;
  corp_company_name: string | null;
  booked_for_other: number | null;
  passenger_name: string | null;
  hide_price_from_passenger: number | null;
  cost_center_code: string | null;
  ev_hybrid_preferred: number | null;
};

export async function buildMonthlyCorporateInvoiceSummary(
  db: SecurityDatabase,
  query: { month: string; company?: string },
): Promise<MonthlyCorporateInvoiceSummary> {
  await ensureCorporateTables(db);
  const { startDate, endExclusive } = monthDateBounds(query.month);
  const companyFilter = sanitizeSingleLine(query.company ?? "", 120);
  const companyFilterDigits = normalizeThaiTaxId(companyFilter);
  const companyLike = companyFilter ? `%${escapeSqlLike(companyFilter.toLowerCase())}%` : "";

  const baseSql = `
    SELECT
      b.reference,
      b.pickup_date,
      b.pickup_time,
      b.pickup,
      b.dropoff,
      b.vehicle,
      b.customer_name,
      b.customer_surname,
      b.total,
      ti.name AS tax_name,
      ti.tax_id AS tax_id,
      ti.branch AS tax_branch,
      ca.company_name AS corp_company_name,
      m.booked_for_other,
      m.passenger_name,
      m.hide_price_from_passenger,
      m.cost_center_code,
      m.ev_hybrid_preferred
    FROM bookings b
    LEFT JOIN booking_tax_invoices ti ON ti.booking_reference = b.reference
    LEFT JOIN booking_chauffeur_meta m ON m.booking_reference = b.reference
    LEFT JOIN corporate_accounts ca ON ca.tax_id = ti.tax_id
    WHERE b.pickup_date >= ?
      AND b.pickup_date < ?
      AND b.status IN (${COMMITTED_SQL})
      AND (ti.booking_reference IS NOT NULL OR m.cost_center_code IS NOT NULL)
      ${
        companyFilter
          ? `AND (
              LOWER(COALESCE(ti.name, ca.company_name, '')) LIKE ? ESCAPE '\\'
              OR COALESCE(ti.tax_id, ca.tax_id, '') = ?
              OR LOWER(COALESCE(m.cost_center_code, '')) LIKE ? ESCAPE '\\'
            )`
          : ""
      }
    ORDER BY b.pickup_date ASC, b.pickup_time ASC, b.reference ASC
    LIMIT 1000
  `;

  const statement = companyFilter
    ? db
        .prepare(baseSql)
        .bind(startDate, endExclusive, companyLike, companyFilterDigits, companyLike)
    : db.prepare(baseSql).bind(startDate, endExclusive);

  const { results } = await statement.all<InvoiceQueryRow>();

  let totalPreVatSatang = 0;
  let totalVat7Satang = 0;
  let totalGrossSatang = 0;
  let evHybridRideCount = 0;

  const companyTotals = new Map<
    string,
    {
      companyName: string;
      taxId: string;
      rideCount: number;
      evHybridRideCount: number;
      preVatSatang: number;
      vat7Satang: number;
      grossSatang: number;
    }
  >();

  const lines: CorporateInvoiceLineItem[] = results.map((row) => {
    const { grossSatang, preVatSatang, vat7Satang } = splitThaiVatInclusiveThb(row.total);
    totalPreVatSatang += preVatSatang;
    totalVat7Satang += vat7Satang;
    totalGrossSatang += grossSatang;

    const evPreferred = row.ev_hybrid_preferred === 1;
    if (evPreferred) evHybridRideCount += 1;

    const companyName = row.tax_name || row.corp_company_name || "Corporate Cost-Center Account";
    const taxId = row.tax_id || "";
    const branch = row.tax_branch || "Head office";
    const bookedForOther = row.booked_for_other === 1;
    const leadName = [row.customer_name, row.customer_surname].filter(Boolean).join(" ").trim();
    const passengerLabel =
      bookedForOther && row.passenger_name
        ? `${row.passenger_name} (Booked by ${leadName})`
        : leadName;

    const companyKey = `${taxId || "NO-TAX"}::${companyName.toLowerCase()}`;
    const bucket = companyTotals.get(companyKey) ?? {
      companyName,
      taxId,
      rideCount: 0,
      evHybridRideCount: 0,
      preVatSatang: 0,
      vat7Satang: 0,
      grossSatang: 0,
    };
    bucket.rideCount += 1;
    if (evPreferred) bucket.evHybridRideCount += 1;
    bucket.preVatSatang += preVatSatang;
    bucket.vat7Satang += vat7Satang;
    bucket.grossSatang += grossSatang;
    companyTotals.set(companyKey, bucket);

    return {
      bookingReference: row.reference,
      pickupDate: row.pickup_date,
      pickupTime: row.pickup_time,
      companyName,
      taxId,
      branch,
      costCenterCode: row.cost_center_code ?? "",
      passengerLabel,
      bookedForOther,
      hidePriceFromPassenger: row.hide_price_from_passenger === 1,
      route: `${row.pickup} -> ${row.dropoff}`,
      vehicle: row.vehicle,
      evHybridPreferred: evPreferred,
      preVatThb: formatSatangToThb(preVatSatang),
      vat7Thb: formatSatangToThb(vat7Satang),
      grossThb: formatSatangToThb(grossSatang),
      preVatSatang,
      vat7Satang,
      grossSatang,
    };
  });

  const rideCount = lines.length;
  const evHybridSharePercent =
    rideCount > 0 ? Math.round((evHybridRideCount / rideCount) * 100) : 0;

  const monthTag = query.month.replace("-", "");
  const suffix = companyFilter
    ? createHash("sha256").update(companyFilter.toLowerCase()).digest("hex").slice(0, 6).toUpperCase()
    : "ALL";

  return {
    invoiceNumber: `WD-VAT-${monthTag}-${suffix}`,
    month: query.month,
    companyFilter,
    currency: "THB",
    vatRatePercent: 7,
    generatedAt: new Date().toISOString(),
    totals: {
      rideCount,
      evHybridRideCount,
      evHybridSharePercent,
      preVatSatang: totalPreVatSatang,
      vat7Satang: totalVat7Satang,
      grossSatang: totalGrossSatang,
      preVatThb: formatSatangToThb(totalPreVatSatang),
      vat7Thb: formatSatangToThb(totalVat7Satang),
      grossThb: formatSatangToThb(totalGrossSatang),
    },
    companies: Array.from(companyTotals.values()).map((c) => ({
      companyName: c.companyName,
      taxId: c.taxId,
      rideCount: c.rideCount,
      evHybridRideCount: c.evHybridRideCount,
      preVatThb: formatSatangToThb(c.preVatSatang),
      vat7Thb: formatSatangToThb(c.vat7Satang),
      grossThb: formatSatangToThb(c.grossSatang),
    })),
    lines,
  };
}

/**
 * Generates an RFC-4180 UTF-8 CSV consolidated monthly Thai VAT invoice export.
 * Every cell passes through escapeCsvCell to neutralize Excel/Sheets formula injection.
 */
export function formatMonthlyCorporateInvoiceCsv(summary: MonthlyCorporateInvoiceSummary): string {
  const headers = [
    "Invoice Number",
    "Billing Month",
    "Booking Reference",
    "Pickup Date",
    "Pickup Time",
    "Company Name",
    "Thai Tax ID",
    "Branch",
    "Cost Center / PO",
    "Passenger",
    "Route",
    "Vehicle",
    "EV/Hybrid Preferred",
    "Pre-VAT (THB)",
    "VAT 7% (THB)",
    "Total (THB)",
  ];

  const rows: Array<Array<string | number>> = summary.lines.map((line) => [
    summary.invoiceNumber,
    summary.month,
    line.bookingReference,
    line.pickupDate,
    line.pickupTime,
    line.companyName,
    line.taxId,
    line.branch,
    line.costCenterCode,
    line.passengerLabel,
    line.route,
    line.vehicle,
    line.evHybridPreferred ? "YES" : "NO",
    line.preVatThb,
    line.vat7Thb,
    line.grossThb,
  ]);

  rows.push([
    summary.invoiceNumber,
    summary.month,
    "TOTAL",
    "",
    "",
    `${summary.totals.rideCount} rides`,
    "",
    "",
    "",
    "",
    "",
    "",
    `${summary.totals.evHybridRideCount} EV/Hybrid (${summary.totals.evHybridSharePercent}%)`,
    summary.totals.preVatThb,
    summary.totals.vat7Thb,
    summary.totals.grossThb,
  ]);

  const lines = [
    headers.map((h) => escapeCsvCell(h)).join(","),
    ...rows.map((cells) => cells.map((cell) => escapeCsvCell(cell)).join(",")),
  ];

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

/**
 * Constant-time token comparison using SHA-256 digests + crypto.timingSafeEqual
 * so both content and length remain hidden from timing attacks.
 */
export function verifyConstantTimeToken(
  candidate: string | null | undefined,
  expected: string | null | undefined,
): boolean {
  if (!candidate || !expected || expected.length < 16) return false;
  const candidateDigest = createHash("sha256").update(candidate, "utf8").digest();
  const expectedDigest = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(candidateDigest, expectedDigest);
}

export function extractBearerToken(authorizationHeader: string | null): string | null {
  if (!authorizationHeader) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authorizationHeader.trim());
  return match ? match[1] : null;
}
