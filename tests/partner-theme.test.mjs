import assert from "node:assert/strict";
import test from "node:test";
import {
  formatBangkokClock,
  getPartnerThemeForTime,
  msUntilNextThemeBoundary,
} from "../lib/partner-theme.ts";

// Helper: construct a Date for a Bangkok (UTC+7) wall-clock timestamp.
const bkk = (time) => new Date(`2026-06-15T${time}+07:00`);

test("Partner Hub theme boundaries in Asia/Bangkok (UTC+7)", () => {
  // Exact 06:00 -> Dark, 06:01 -> Light
  assert.equal(getPartnerThemeForTime(bkk("06:00:00")), "dark");
  assert.equal(getPartnerThemeForTime(bkk("06:00:59.999")), "dark");
  assert.equal(getPartnerThemeForTime(bkk("06:01:00")), "light");

  // Daytime -> Light
  assert.equal(getPartnerThemeForTime(bkk("12:00:00")), "light");
  assert.equal(getPartnerThemeForTime(bkk("17:59:59")), "light");

  // Exact 18:00 -> Light, 18:01 -> Dark
  assert.equal(getPartnerThemeForTime(bkk("18:00:00")), "light");
  assert.equal(getPartnerThemeForTime(bkk("18:00:59.999")), "light");
  assert.equal(getPartnerThemeForTime(bkk("18:01:00")), "dark");

  // Nighttime across midnight -> Dark
  assert.equal(getPartnerThemeForTime(bkk("23:59:59")), "dark");
  assert.equal(getPartnerThemeForTime(bkk("00:00:00")), "dark");
  assert.equal(getPartnerThemeForTime(bkk("03:30:00")), "dark");
});

test("msUntilNextThemeBoundary targets exact 06:01 and 18:01 transitions", () => {
  // 1 second before 06:01 -> 1000 ms
  assert.equal(msUntilNextThemeBoundary(bkk("06:00:59")), 1000);
  // At exact 06:01:00 -> next boundary is 18:01:00 (12 hours = 43,200,000 ms)
  assert.equal(msUntilNextThemeBoundary(bkk("06:01:00")), 12 * 3_600_000);
  // 1 second before 18:01 -> 1000 ms
  assert.equal(msUntilNextThemeBoundary(bkk("18:00:59")), 1000);
  // At exact 18:01:00 -> next boundary is next day 06:01:00 (12 hours = 43,200,000 ms)
  assert.equal(msUntilNextThemeBoundary(bkk("18:01:00")), 12 * 3_600_000);
  // At 23:01:00 -> 7 hours until 06:01:00
  assert.equal(msUntilNextThemeBoundary(bkk("23:01:00")), 7 * 3_600_000);
});

test("formatBangkokClock formats 24h HH:mm in UTC+7", () => {
  assert.equal(formatBangkokClock(bkk("06:01:00")), "06:01");
  assert.equal(formatBangkokClock(bkk("18:00:00")), "18:00");
  assert.equal(formatBangkokClock(bkk("00:05:00")), "00:05");
});
