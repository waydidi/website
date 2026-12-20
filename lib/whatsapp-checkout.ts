import { WHATSAPP_URL } from "@/lib/contact";
import {
  CLIENT_VEHICLE_CAPACITY,
  type ClientVehicleId,
} from "@/lib/vehicle-catalog";

export type WhatsAppPaymentRail = "wise" | "revolut";

export type WhatsAppCheckoutDetails = {
  reference: string;
  paymentRail: WhatsAppPaymentRail;
  serviceType?: string | null;
  bookedHours?: number | null;
  pickup: string;
  dropoff?: string | null;
  pickupDate: string;
  pickupTime: string;
  returnPickup?: string | null;
  returnDropoff?: string | null;
  returnDate?: string | null;
  returnTime?: string | null;
  vehicle: string;
  passengers: number;
  luggage: number;
  flightNumber?: string | null;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  childSeats?: number | null;
  exchangeStop?: boolean | null;
  ferryHotelPeople?: number | null;
  oversizedLuggage?: boolean | null;
  pickupSign?: string | null;
  pickupInstructions?: string | null;
  routeStopNames?: readonly string[] | null;
  specialRequests?: string | null;
  totalThb: number;
};

const INTERNAL_RAIL_NOTE_PATTERN =
  /Preferred bank transfer:\s*(?:Wise|Revolut|Thai bank \/ PromptPay)\.?\s*/gi;

export function formatWhatsAppVehicleName(vehicle: string): string {
  const trimmed = vehicle.trim();
  if (!trimmed) return "Private vehicle";
  if (trimmed in CLIENT_VEHICLE_CAPACITY) {
    return CLIENT_VEHICLE_CAPACITY[trimmed as ClientVehicleId].name;
  }
  if (trimmed.includes("_")) {
    const words = trimmed.split("_").filter(Boolean);
    return words
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");
  }
  return trimmed;
}

export function extractRouteStopNames(
  routeStopsJson: string | null | undefined,
): string[] {
  if (!routeStopsJson) return [];
  try {
    const parsed: unknown = JSON.parse(routeStopsJson);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) =>
        item &&
        typeof item === "object" &&
        typeof (item as { name?: unknown }).name === "string"
          ? (item as { name: string }).name.trim()
          : "",
      )
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function stripInternalPaymentNotes(
  raw: string | null | undefined,
  options?: {
    stripExchangeNote?: boolean;
    stripFerryNote?: boolean;
  },
): string {
  if (!raw) return "";
  let cleaned = raw.replace(INTERNAL_RAIL_NOTE_PATTERN, "");
  if (options?.stripExchangeNote) {
    cleaned = cleaned.replace(/Currency exchange stop requested\.?\s*/gi, "");
  }
  if (options?.stripFerryNote) {
    cleaned = cleaned.replace(
      /Ferry & hotel transfer requested for \d+\.?\s*/gi,
      "",
    );
  }
  return cleaned
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

export function formatWhatsAppCheckoutMessage(
  details: WhatsAppCheckoutDetails,
): string {
  const railLabel = details.paymentRail === "revolut" ? "Revolut" : "Wise";
  const isHourly = details.serviceType === "hourly";
  const pickup = details.pickup.trim();
  const dropoff = details.dropoff?.trim() ?? "";
  const serviceLabel =
    isHourly && details.bookedHours
      ? `${details.bookedHours}-hour private driver`
      : isHourly
        ? "Hourly private driver"
        : "Private transfer";

  const lines: string[] = [
    `Hi Waydidi! I'd like to pay for booking ${details.reference} via ${railLabel}.`,
    "",
    `Booking reference: ${details.reference}`,
    `Payment method: ${railLabel}`,
    `Service: ${serviceLabel}`,
  ];

  if (isHourly) {
    if (pickup) lines.push(`Pickup: ${pickup}`);
    if (dropoff && dropoff !== pickup) lines.push(`Drop-off: ${dropoff}`);
  } else if (pickup && dropoff) {
    lines.push(`Route: ${pickup} → ${dropoff}`);
  } else if (pickup) {
    lines.push(`Pickup: ${pickup}`);
  }

  lines.push(`Pickup date & time: ${details.pickupDate} at ${details.pickupTime}`);

  if (details.returnDate && details.returnTime) {
    const returnPickup = details.returnPickup?.trim() || dropoff;
    const returnDropoff = details.returnDropoff?.trim() || pickup;
    if (returnPickup && returnDropoff) {
      lines.push(`Return route: ${returnPickup} → ${returnDropoff}`);
    }
    lines.push(
      `Return date & time: ${details.returnDate} at ${details.returnTime}`,
    );
  }

  lines.push(`Vehicle: ${formatWhatsAppVehicleName(details.vehicle)}`);
  lines.push(
    `Passengers & luggage: ${details.passengers} ${details.passengers === 1 ? "passenger" : "passengers"}, ${details.luggage} ${details.luggage === 1 ? "bag" : "bags"}`,
  );

  const flight = details.flightNumber?.trim();
  if (flight) {
    lines.push(`Flight number: ${flight.toUpperCase()}`);
  }

  if (details.customerName.trim()) {
    lines.push(`Passenger name: ${details.customerName.trim()}`);
  }
  if (details.customerPhone.trim()) {
    lines.push(`Phone / WhatsApp: ${details.customerPhone.trim()}`);
  }
  if (details.customerEmail.trim()) {
    lines.push(`Email: ${details.customerEmail.trim()}`);
  }

  const addonItems: string[] = [];
  if (details.childSeats && details.childSeats > 0) {
    addonItems.push(
      `${details.childSeats} ${details.childSeats === 1 ? "child seat" : "child seats"}`,
    );
  }
  if (details.exchangeStop) {
    addonItems.push("Currency exchange stop");
  }
  if (details.ferryHotelPeople && details.ferryHotelPeople > 0) {
    addonItems.push(
      `Ferry & hotel transfer (${details.ferryHotelPeople} ${details.ferryHotelPeople === 1 ? "person" : "people"})`,
    );
  }
  if (details.oversizedLuggage) {
    addonItems.push("Oversized luggage");
  }
  const routeStops = (details.routeStopNames ?? [])
    .map((name) => name.trim())
    .filter(Boolean);
  if (routeStops.length > 0) {
    addonItems.push(`Route stops: ${routeStops.join(", ")}`);
  }
  if (addonItems.length > 0) {
    lines.push(`Add-ons: ${addonItems.join(" · ")}`);
  }

  const pickupSign = details.pickupSign?.trim();
  if (pickupSign) {
    lines.push(`Pickup sign: ${pickupSign}`);
  }
  const pickupInstructions = details.pickupInstructions?.trim();
  if (pickupInstructions) {
    lines.push(`Pickup instructions: ${pickupInstructions}`);
  }

  const cleanedRequests = stripInternalPaymentNotes(details.specialRequests, {
    stripExchangeNote: Boolean(details.exchangeStop),
    stripFerryNote: Boolean(
      details.ferryHotelPeople && details.ferryHotelPeople > 0,
    ),
  });
  if (cleanedRequests) {
    lines.push(`Special requests: ${cleanedRequests}`);
  }

  lines.push(
    `Total fare: ฿${Math.round(details.totalThb).toLocaleString("en-US")} THB`,
  );
  lines.push("");
  lines.push(
    `Please share your ${railLabel} payment instructions so I can complete payment and confirm my ride.`,
  );

  return lines.join("\n");
}

export function buildWhatsAppCheckoutUrl(
  details: WhatsAppCheckoutDetails,
): string {
  return `${WHATSAPP_URL}?text=${encodeURIComponent(
    formatWhatsAppCheckoutMessage(details),
  )}`;
}
