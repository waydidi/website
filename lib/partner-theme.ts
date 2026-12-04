// Fixed automatic Light/Dark theme schedule for Waydidi Partner Hub.
// Pure module (no runtime/browser/DB imports) so unit tests run directly with `node --test`.
//
// Schedule in Asia/Bangkok (UTC+7):
//   06:01 AM – 06:00 PM (18:00) → Light mode
//   06:01 PM (18:01) – 06:00 AM → Dark mode
// No manual override toggle; switches automatically at those exact boundaries.

export type PartnerTheme = "light" | "dark";

export const PARTNER_THEME_TIMEZONE = "Asia/Bangkok";
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** 06:01 in minutes since midnight (6 * 60 + 1). */
export const LIGHT_START_MINUTE = 361;
/** 18:00 in minutes since midnight (18 * 60 + 0). */
export const LIGHT_END_MINUTE = 1080;
/** 18:01 in minutes since midnight (18 * 60 + 1). */
export const DARK_START_MINUTE = 1081;

/**
 * Extract Bangkok (UTC+7) wall-clock hours, minutes, seconds, and milliseconds
 * from an epoch timestamp without relying on host ICU timezone data.
 */
export function bangkokClockParts(date: Date | number = new Date()) {
  const epochMs = typeof date === "number" ? date : date.getTime();
  const bkkMs = epochMs + BANGKOK_OFFSET_MS;
  const msInDay = ((bkkMs % DAY_MS) + DAY_MS) % DAY_MS;
  const totalSeconds = Math.floor(msInDay / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const milliseconds = msInDay % 1000;
  return { hours, minutes, seconds, milliseconds, minuteOfDay: hours * 60 + minutes, msInDay };
}

/**
 * Determine Partner Hub theme for a given instant in Asia/Bangkok (UTC+7).
 * - 06:01 (inclusive) through 18:00 (inclusive, up to 18:00:59.999) => "light"
 * - 18:01 (inclusive) through 06:00 (inclusive, up to 06:00:59.999) => "dark"
 */
export function getPartnerThemeForTime(date: Date | number = new Date()): PartnerTheme {
  const { minuteOfDay } = bangkokClockParts(date);
  return minuteOfDay >= LIGHT_START_MINUTE && minuteOfDay <= LIGHT_END_MINUTE ? "light" : "dark";
}

/**
 * Compute exact milliseconds until the next automatic theme boundary
 * (06:01:00.000 or 18:01:00.000 in Asia/Bangkok).
 */
export function msUntilNextThemeBoundary(date: Date | number = new Date()): number {
  const { msInDay } = bangkokClockParts(date);
  const lightStartMs = LIGHT_START_MINUTE * 60_000; // 06:01:00.000
  const darkStartMs = DARK_START_MINUTE * 60_000; // 18:01:00.000

  if (msInDay < lightStartMs) {
    return lightStartMs - msInDay;
  }
  if (msInDay < darkStartMs) {
    return darkStartMs - msInDay;
  }
  return DAY_MS - msInDay + lightStartMs;
}

/**
 * Format current Bangkok clock as HH:mm (24h) for read-only schedule indicator.
 */
export function formatBangkokClock(date: Date | number = new Date()): string {
  const { hours, minutes } = bangkokClockParts(date);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}
