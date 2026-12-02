/** sessionStorage key: the booking email handed to the sign-in form on this device, never put in a URL. */
export const SIGN_IN_EMAIL_KEY = "waydidi-sign-in-email";

/** sessionStorage key: full booking contact pre-fill handed to sign-in/registration on this device only. */
export const SIGN_IN_PREFILL_KEY = "waydidi-sign-in-prefill";

export type BookingSignInPrefill = {
  email: string;
  name?: string;
  surname?: string;
  phone?: string;
  reference?: string;
};

export function splitFullName(full: string): { name: string; surname: string } {
  const trimmed = full.trim();
  if (!trimmed) return { name: "", surname: "" };
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return { name: parts[0], surname: "" };
  return { name: parts[0], surname: parts.slice(1).join(" ") };
}

export function saveBookingSignInPrefill(prefill: BookingSignInPrefill) {
  try {
    if (prefill.email) sessionStorage.setItem(SIGN_IN_EMAIL_KEY, prefill.email.slice(0, 254));
    sessionStorage.setItem(
      SIGN_IN_PREFILL_KEY,
      JSON.stringify({
        email: prefill.email.slice(0, 254),
        name: prefill.name?.slice(0, 80) ?? "",
        surname: prefill.surname?.slice(0, 80) ?? "",
        phone: prefill.phone?.slice(0, 40) ?? "",
        reference: prefill.reference?.slice(0, 40) ?? "",
      }),
    );
  } catch {
    // Storage unavailable; the customer can type their email manually.
  }
}

export function readBookingSignInPrefill(): BookingSignInPrefill | null {
  try {
    const raw = sessionStorage.getItem(SIGN_IN_PREFILL_KEY);
    if (raw) {
      sessionStorage.removeItem(SIGN_IN_PREFILL_KEY);
      sessionStorage.removeItem(SIGN_IN_EMAIL_KEY);
      const parsed = JSON.parse(raw) as Partial<BookingSignInPrefill> | null;
      if (parsed && typeof parsed.email === "string" && parsed.email.trim()) {
        return {
          email: parsed.email.slice(0, 254),
          name: typeof parsed.name === "string" ? parsed.name.slice(0, 80) : "",
          surname: typeof parsed.surname === "string" ? parsed.surname.slice(0, 80) : "",
          phone: typeof parsed.phone === "string" ? parsed.phone.slice(0, 40) : "",
          reference: typeof parsed.reference === "string" ? parsed.reference.slice(0, 40) : "",
        };
      }
    }
    const email = sessionStorage.getItem(SIGN_IN_EMAIL_KEY);
    if (email) {
      sessionStorage.removeItem(SIGN_IN_EMAIL_KEY);
      return { email: email.slice(0, 254) };
    }
  } catch {
    // Storage unavailable
  }
  return null;
}
