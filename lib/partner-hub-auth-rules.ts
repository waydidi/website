import { z } from "zod";
import { constantTimeEqual } from "@/lib/security";

// Pure Business Partner Hub authentication rules and PBKDF2-SHA256 helpers.
// Kept free of runtime/database imports so unit tests run directly with `node --test`.

export const PARTNER_SESSION_COOKIE = "waydidi_partner_session";
export const PARTNER_SESSION_SECONDS = 12 * 60 * 60;
export const PARTNER_REMEMBER_SECONDS = 30 * 24 * 60 * 60;
export const PARTNER_PASSWORD_MIN_LENGTH = 8;
export const PARTNER_PASSWORD_MAX_LENGTH = 200;
export const PARTNER_PASSWORD_RESET_TTL_MINUTES = 30;
export const PARTNER_PASSWORD_RESET_TOKEN_REGEX = /^[A-Za-z0-9_-]{32,128}$/;
export const PARTNER_PASSWORD_RESET_INVALID_ERROR =
  "This reset link is invalid or has expired. Please request a new one.";
export const PARTNER_USERNAME_REGEX = /^[a-z0-9][a-z0-9._-]{2,49}$/;
export const PARTNER_DEFAULT_HUB_PATH = "/partner/hub/bookings";

// Valid-format PBKDF2-SHA256 dummy digest used when no matching account exists,
// keeping response timing uniform without revealing whether an account is registered.
export const DUMMY_PARTNER_PASSWORD_HASH =
  "pbkdf2-sha256$100000$00112233445566778899aabbccddeeff$00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";

const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");

function unhex(value: string) {
  return Uint8Array.from(value.match(/../g) ?? [], (x) => parseInt(x, 16));
}

export function normalizePartnerAccount(value: string): string {
  return value.trim().toLowerCase();
}

/** Generate a 32-byte cryptographically random URL-safe base64url password reset token. */
export function generatePasswordResetToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/**
 * Only allow relative Partner Hub paths as post-login redirect targets.
 * Blocks protocol-relative URLs, external domains, and non-partner paths.
 */
export function safePartnerNextPath(value: unknown): string {
  if (typeof value !== "string") return PARTNER_DEFAULT_HUB_PATH;
  const trimmed = value.trim();
  if (
    !trimmed ||
    trimmed.length >= 300 ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    return PARTNER_DEFAULT_HUB_PATH;
  }
  if (trimmed === "/partner/hub" || trimmed.startsWith("/partner/hub/")) {
    return trimmed;
  }
  return PARTNER_DEFAULT_HUB_PATH;
}

export function partnerSignInUrl(returnTo?: string): string {
  const safe = safePartnerNextPath(returnTo);
  if (safe === "/partner/hub" || safe === PARTNER_DEFAULT_HUB_PATH) {
    return "/partner/sign-in";
  }
  return `/partner/sign-in?next=${encodeURIComponent(safe)}`;
}

export async function hashPartnerPassword(password: string): Promise<string> {
  if (password.length < PARTNER_PASSWORD_MIN_LENGTH || password.length > PARTNER_PASSWORD_MAX_LENGTH) {
    throw new Error(
      `Use a password between ${PARTNER_PASSWORD_MIN_LENGTH} and ${PARTNER_PASSWORD_MAX_LENGTH} characters.`,
    );
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const derived = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 100000 },
    key,
    256,
  );
  return `pbkdf2-sha256$100000$${hex(salt)}$${hex(derived)}`;
}

export async function verifyPartnerPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4) return false;
  const [algorithm, iterations, salt, expected] = parts;
  if (
    algorithm !== "pbkdf2-sha256" ||
    iterations !== "100000" ||
    !/^[a-f0-9]{32}$/.test(salt) ||
    !/^[a-f0-9]{64}$/.test(expected) ||
    password.length === 0 ||
    password.length > PARTNER_PASSWORD_MAX_LENGTH
  ) {
    return false;
  }
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const derived = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: unhex(salt), iterations: 100000 },
    key,
    256,
  );
  return constantTimeEqual(hex(derived), expected);
}

export const partnerUsernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    PARTNER_USERNAME_REGEX,
    "Partner ID must be 3–50 characters using letters, numbers, dots, underscores, or hyphens.",
  );

export const partnerPasswordSchema = z
  .string()
  .min(PARTNER_PASSWORD_MIN_LENGTH, `Password must be at least ${PARTNER_PASSWORD_MIN_LENGTH} characters.`)
  .max(PARTNER_PASSWORD_MAX_LENGTH, `Password must be at most ${PARTNER_PASSWORD_MAX_LENGTH} characters.`);

export const partnerSignInSchema = z
  .object({
    account: z
      .string()
      .trim()
      .min(3, "Enter your partner account or work email.")
      .max(254, "Account is too long."),
    password: z
      .string()
      .min(1, "Enter your password.")
      .max(PARTNER_PASSWORD_MAX_LENGTH, "Password is too long."),
    remember: z.boolean().optional().default(false),
    next: z.string().max(300).optional(),
  })
  .strict();

export type PartnerSignInInput = z.infer<typeof partnerSignInSchema>;

export const partnerPasswordChangeSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password.").max(PARTNER_PASSWORD_MAX_LENGTH),
    newPassword: partnerPasswordSchema,
  })
  .strict();

export type PartnerPasswordChangeInput = z.infer<typeof partnerPasswordChangeSchema>;

export const partnerForgotPasswordSchema = z
  .object({
    account: z
      .string()
      .trim()
      .min(3, "Enter your partner account or work email.")
      .max(254, "Account is too long."),
    turnstileToken: z.string().trim().max(4096).optional(),
  })
  .strict();

export type PartnerForgotPasswordInput = z.infer<typeof partnerForgotPasswordSchema>;

export const partnerResetPasswordSchema = z
  .object({
    token: z
      .string()
      .trim()
      .min(1, "Reset token is required.")
      .max(256, "Invalid reset token."),
    newPassword: partnerPasswordSchema,
  })
  .strict();

export type PartnerResetPasswordInput = z.infer<typeof partnerResetPasswordSchema>;

export const adminSetPartnerCredentialsSchema = z
  .object({
    partnerId: z.string().trim().min(1, "Partner ID is required.").max(100),
    username: partnerUsernameSchema.nullable().optional(),
    password: partnerPasswordSchema.optional(),
    status: z.enum(["pending", "approved", "paused", "declined"]).optional(),
    autoApplyDiscount: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.username !== undefined ||
      data.password !== undefined ||
      data.status !== undefined ||
      data.autoApplyDiscount !== undefined,
    { message: "Provide username, password, status, or autoApplyDiscount to update." },
  );

export type AdminSetPartnerCredentialsInput = z.infer<typeof adminSetPartnerCredentialsSchema>;

export function partnerCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}
