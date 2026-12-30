// Pure shared Google Places & booking location display formatter.
// Zero DB/runtime imports so both server API routes and Admin UI components can import it cleanly.

const UNNAMED_ROAD_PREFIX_RE = /^unnamed\s+road(?:\b|[,\s]|$)/i;
const UNNAMED_ROAD_STRIP_RE = /^unnamed\s+road(?:[\s,]*)/i;
// Google Plus Code (Open Location Code) prefix, e.g. "3VCC+4Q..." or "7P523VCC+4Q..."
const PLUS_CODE_PREFIX_RE = /^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}(?:[\s,]|$)/i;

export function isGenericStreetAddress(address: string | null | undefined): boolean {
  const trimmed = address?.trim() ?? "";
  if (!trimmed) return false;
  return UNNAMED_ROAD_PREFIX_RE.test(trimmed) || PLUS_CODE_PREFIX_RE.test(trimmed);
}

export function formatPlaceLabel(input: {
  displayName?: string | { text?: string } | null;
  formattedAddress?: string | null;
  fallback?: string;
}): string {
  const rawDisplayName =
    typeof input.displayName === "string" ? input.displayName : input.displayName?.text;
  const displayName = rawDisplayName?.trim() ?? "";
  const formattedAddress = input.formattedAddress?.trim() ?? "";

  if (displayName && formattedAddress) {
    if (UNNAMED_ROAD_PREFIX_RE.test(formattedAddress)) {
      const rest = formattedAddress.replace(UNNAMED_ROAD_STRIP_RE, "").trim();
      return rest ? `${displayName}, ${rest}` : displayName;
    }

    const lowerAddress = formattedAddress.toLowerCase();
    const lowerName = displayName.toLowerCase();
    if (lowerAddress.startsWith(lowerName)) {
      const boundary = formattedAddress.charAt(displayName.length);
      if (!boundary || /[\s,(\-/]/.test(boundary)) {
        return formattedAddress;
      }
    }

    return `${displayName}, ${formattedAddress}`;
  }

  if (displayName) return displayName;
  if (formattedAddress) return formattedAddress;
  return input.fallback ?? "Pickup";
}

export function cleanPricingAreaLabel(pricingArea: string | null | undefined): string | null {
  const trimmed = pricingArea?.trim() ?? "";
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/\s*\([^()]*\)\s*$/, "").trim();
  return cleaned || null;
}

export function formatBookingLocationDisplay(input: {
  address?: string | null;
  pricingArea?: string | null;
}): {
  primary: string;
  secondary: string | null;
  isGenericFallback: boolean;
} {
  const trimmedAddress = input.address?.trim() ?? "";
  const cleanArea = cleanPricingAreaLabel(input.pricingArea);

  if (isGenericStreetAddress(trimmedAddress) && cleanArea) {
    return {
      primary: cleanArea,
      secondary: trimmedAddress,
      isGenericFallback: true,
    };
  }

  return {
    primary: trimmedAddress || cleanArea || "",
    secondary: null,
    isGenericFallback: false,
  };
}
