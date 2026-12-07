import { z } from "zod";

export const AC_TEMPERATURE_VALUES = ["cool", "balanced", "warm"] as const;
export type AcTemperature = (typeof AC_TEMPERATURE_VALUES)[number];

export const RIDE_ATMOSPHERE_VALUES = ["quiet", "light_music"] as const;
export type RideAtmosphere = (typeof RIDE_ATMOSPHERE_VALUES)[number];

export const CHAUFFEUR_AMENITY_VALUES = ["cold_water", "usb_charger"] as const;
export type ChauffeurAmenity = (typeof CHAUFFEUR_AMENITY_VALUES)[number];

export const AC_TEMPERATURE_OPTIONS: ReadonlyArray<{
  value: AcTemperature;
  label: string;
  tempLabel: string;
  thai: string;
}> = [
  { value: "cool", label: "Cool 20°C", tempLabel: "20°C", thai: "แอร์เย็นสบาย (20°C)" },
  { value: "balanced", label: "Balanced 23°C", tempLabel: "23°C", thai: "แอร์พอดี (23°C)" },
  { value: "warm", label: "Warm 25°C", tempLabel: "25°C", thai: "แอร์อุ่นสบาย (25°C)" },
];

export const ATMOSPHERE_OPTIONS: ReadonlyArray<{
  value: RideAtmosphere;
  label: string;
  thai: string;
}> = [
  { value: "quiet", label: "Quiet Ride", thai: "เน้นความเงียบสงบ" },
  { value: "light_music", label: "Light Music", thai: "เปิดเพลงเบาๆ" },
];

export const AMENITY_OPTIONS: ReadonlyArray<{
  value: ChauffeurAmenity;
  label: string;
  thai: string;
}> = [
  { value: "cold_water", label: "Cold Bottled Water", thai: "เตรียมน้ำดื่มเย็น" },
  { value: "usb_charger", label: "USB-C / Lightning Charger", thai: "สายชาร์จ USB-C" },
];

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/g;
const PHONE_RE = /^[+0-9() .-]{7,30}$/;
const COST_CENTER_RE = /^[A-Za-z0-9/_-]{2,40}$/;

export function sanitizeSingleLine(value: string, maxLength: number): string {
  return value.replace(CONTROL_CHARS_RE, " ").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

export const chauffeurPreferencesSchema = z.object({
  acTemperature: z.enum(AC_TEMPERATURE_VALUES).nullable().default(null),
  atmosphere: z.enum(RIDE_ATMOSPHERE_VALUES).nullable().default(null),
  amenities: z.array(z.enum(CHAUFFEUR_AMENITY_VALUES)).max(4).default([]),
  airportNameSign: z
    .string()
    .max(80)
    .transform((v) => sanitizeSingleLine(v, 80))
    .default(""),
  evHybridPreferred: z.boolean().default(false),
});

export type ChauffeurPreferences = z.infer<typeof chauffeurPreferencesSchema>;

export const DEFAULT_CHAUFFEUR_PREFERENCES: ChauffeurPreferences = {
  acTemperature: null,
  atmosphere: null,
  amenities: [],
  airportNameSign: "",
  evHybridPreferred: false,
};

export const delegatedBookingSchema = z.object({
  bookedForOther: z.boolean().default(false),
  passengerName: z
    .string()
    .max(120)
    .transform((v) => sanitizeSingleLine(v, 120))
    .default(""),
  passengerPhone: z
    .string()
    .max(30)
    .transform((v) => sanitizeSingleLine(v, 30))
    .default(""),
  hidePriceFromPassenger: z.boolean().default(false),
  costCenterCode: z
    .string()
    .max(40)
    .transform((v) => sanitizeSingleLine(v, 40).toUpperCase())
    .default(""),
});

export type DelegatedBookingDetails = z.infer<typeof delegatedBookingSchema>;

export const DEFAULT_DELEGATED_BOOKING: DelegatedBookingDetails = {
  bookedForOther: false,
  passengerName: "",
  passengerPhone: "",
  hidePriceFromPassenger: false,
  costCenterCode: "",
};

export type DelegatedFieldErrors = Partial<
  Record<"passengerName" | "passengerPhone" | "costCenterCode", string>
>;

export function validateDelegatedBooking(delegated: DelegatedBookingDetails): DelegatedFieldErrors {
  const errors: DelegatedFieldErrors = {};
  const name = sanitizeSingleLine(delegated.passengerName, 120);
  const phone = sanitizeSingleLine(delegated.passengerPhone, 30);
  const costCenter = sanitizeSingleLine(delegated.costCenterCode, 40);

  if (delegated.bookedForOther) {
    if (name.length < 2) {
      errors.passengerName = "Enter the riding passenger’s full name.";
    }
    if (!PHONE_RE.test(phone)) {
      errors.passengerPhone = "Enter a valid passenger WhatsApp or phone number.";
    }
  }
  if (costCenter && !COST_CENTER_RE.test(costCenter)) {
    errors.costCenterCode = "Use 2–40 letters, numbers, dashes, slashes or underscores.";
  }
  return errors;
}

const AC_THAI_MAP: Record<AcTemperature, string> = {
  cool: "แอร์เย็นสบาย (20°C)",
  balanced: "แอร์พอดี (23°C)",
  warm: "แอร์อุ่นสบาย (25°C)",
};

const ATMOSPHERE_THAI_MAP: Record<RideAtmosphere, string> = {
  quiet: "เน้นความเงียบสงบ",
  light_music: "เปิดเพลงเบาๆ",
};

const AMENITY_THAI_MAP: Record<ChauffeurAmenity, string> = {
  cold_water: "เตรียมน้ำดื่มเย็น",
  usb_charger: "สายชาร์จ USB-C",
};

/**
 * Translates structured chauffeur preference chips into concise, natural Thai instructions
 * ready for the driver's LINE dispatch card and trip sheet.
 */
export function formatChauffeurPreferencesThai(prefs: Partial<ChauffeurPreferences> | null | undefined): string {
  if (!prefs) return "";
  const parts: string[] = [];

  if (prefs.acTemperature && prefs.acTemperature in AC_THAI_MAP) {
    parts.push(AC_THAI_MAP[prefs.acTemperature]);
  }
  if (prefs.atmosphere && prefs.atmosphere in ATMOSPHERE_THAI_MAP) {
    parts.push(ATMOSPHERE_THAI_MAP[prefs.atmosphere]);
  }

  const amenitySet = new Set(prefs.amenities ?? []);
  for (const amenity of CHAUFFEUR_AMENITY_VALUES) {
    if (amenitySet.has(amenity)) {
      parts.push(AMENITY_THAI_MAP[amenity]);
    }
  }

  const sign = sanitizeSingleLine(prefs.airportNameSign ?? "", 80);
  if (sign) {
    parts.push(`ป้ายรับสนามบิน: "${sign}"`);
  }

  if (prefs.evHybridPreferred) {
    parts.push("ต้องการรถ EV/Hybrid");
  }

  return parts.join(" · ");
}

export function countSelectedPreferences(prefs: ChauffeurPreferences): number {
  let count = 0;
  if (prefs.acTemperature) count += 1;
  if (prefs.atmosphere) count += 1;
  count += new Set(prefs.amenities).size;
  if (sanitizeSingleLine(prefs.airportNameSign, 80)) count += 1;
  if (prefs.evHybridPreferred) count += 1;
  return count;
}

export function formatDelegatedBookingSummary(delegated: DelegatedBookingDetails): string {
  const parts: string[] = [];
  if (delegated.bookedForOther) {
    const passengerName = sanitizeSingleLine(delegated.passengerName, 120);
    const passengerPhone = sanitizeSingleLine(delegated.passengerPhone, 30);
    const passengerLabel = [passengerName, passengerPhone ? `(${passengerPhone})` : ""]
      .filter(Boolean)
      .join(" ");
    if (passengerLabel) {
      parts.push(`Passenger: ${passengerLabel}`);
    }
    if (delegated.hidePriceFromPassenger) {
      parts.push("Hide fare on passenger link");
    }
  }
  const costCenter = sanitizeSingleLine(delegated.costCenterCode, 40).toUpperCase();
  if (costCenter) {
    parts.push(`Cost Center/PO: ${costCenter}`);
  }
  return parts.join(" · ");
}

export function composeSpecialRequestsWithMeta(input: {
  baseNotes: string[];
  delegated: DelegatedBookingDetails;
  preferences: ChauffeurPreferences;
  maxLength?: number;
}): string {
  const maxLength = input.maxLength ?? 500;
  const delegatedSummary = formatDelegatedBookingSummary(input.delegated);
  const thaiPrefs = formatChauffeurPreferencesThai(input.preferences);
  const segments = [
    ...input.baseNotes.map((note) => sanitizeSingleLine(note, 300)).filter(Boolean),
    delegatedSummary,
    thaiPrefs ? `Chauffeur (TH): ${thaiPrefs}` : "",
  ].filter(Boolean);
  return segments.join(" | ").slice(0, maxLength);
}
