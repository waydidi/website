// Additional services chosen from the "+" (Add-ons) sheet, priced in THB per booking.
export const CHILD_SEAT_THB = 300;
export const EXCHANGE_STOP_THB = 200;
/** Ferry & hotel transfer (Koh Kood, Koh Mak): per passenger. */
export const FERRY_HOTEL_THB = 600;

/** Server-authoritative high-margin travel upsells (THB). Never trust client-supplied prices. */
export const VIP_FAST_TRACK_THB = 1600;
export const VIP_BUGGY_ADDON_THB = 1200;
export const VIP_BUGGY_MAX_PAX_PER_CART = 3;
export const THAI_ESIM_THB = 350;
export const RETURN_BUNDLE_DISCOUNT_PCT = 10;

export const UPSELL_TYPES = ["vip_fast_track", "thai_esim", "return_bundle"] as const;
export type UpsellType = (typeof UPSELL_TYPES)[number];

export const VIP_AIRPORT_CODES = ["BKK", "HKT"] as const;
export type VipAirportCode = (typeof VIP_AIRPORT_CODES)[number];

export const VIP_DIRECTIONS = ["arrival", "departure"] as const;
export type VipDirection = (typeof VIP_DIRECTIONS)[number];

/** `free` holds add-ons given free by the member's tier (Diamond / Platinum). */
export function addonsTotal(childSeats: number, exchangeStop: boolean, free?: { childSeats: number; exchangeStop: boolean }, ferryHotelPeople = 0) {
  const seats = Math.max(0, Math.floor(childSeats) - (free?.childSeats ?? 0));
  return seats * CHILD_SEAT_THB + (exchangeStop && !free?.exchangeStop ? EXCHANGE_STOP_THB : 0) + Math.max(0, Math.floor(ferryHotelPeople)) * FERRY_HOTEL_THB;
}

export type VipFastTrackPricing = {
  airport: VipAirportCode;
  direction: VipDirection;
  passengers: number;
  fastTrackThb: number;
  buggyCount: number;
  buggyThb: number;
  totalThb: number;
  totalMinor: number;
};

/** Server-authoritative BKK/HKT VIP Immigration Fast-Track pricing. Electric buggy is BKK-only (3 pax/cart). */
export function calculateVipFastTrackPricing(options: {
  passengers: number;
  includeBuggy?: boolean;
  airport?: VipAirportCode;
  direction?: VipDirection;
}): VipFastTrackPricing {
  const passengers = Math.max(1, Math.min(20, Math.floor(Number.isFinite(options.passengers) ? options.passengers : 1)));
  const airport: VipAirportCode = options.airport === "HKT" ? "HKT" : "BKK";
  const direction: VipDirection = options.direction === "departure" ? "departure" : "arrival";
  const includeBuggy = Boolean(options.includeBuggy) && airport === "BKK";
  const fastTrackThb = passengers * VIP_FAST_TRACK_THB;
  const buggyCount = includeBuggy ? Math.ceil(passengers / VIP_BUGGY_MAX_PAX_PER_CART) : 0;
  const buggyThb = buggyCount * VIP_BUGGY_ADDON_THB;
  const totalThb = fastTrackThb + buggyThb;
  return {
    airport,
    direction,
    passengers,
    fastTrackThb,
    buggyCount,
    buggyThb,
    totalThb,
    totalMinor: totalThb * 100,
  };
}

export type ThaiEsimPricing = {
  quantity: number;
  unitThb: number;
  durationDays: number;
  totalThb: number;
  totalMinor: number;
};

/** Server-authoritative 8-day unlimited 5G Thai eSIM pricing (instant QR delivery). */
export function calculateThaiEsimPricing(quantity: number): ThaiEsimPricing {
  const safeQty = Math.max(1, Math.min(20, Math.floor(Number.isFinite(quantity) ? quantity : 1)));
  const totalThb = safeQty * THAI_ESIM_THB;
  return {
    quantity: safeQty,
    unitThb: THAI_ESIM_THB,
    durationDays: 8,
    totalThb,
    totalMinor: totalThb * 100,
  };
}

export type ReturnBundlePricing = {
  baseFareThb: number;
  discountPct: number;
  discountThb: number;
  finalFareThb: number;
  finalAmountMinor: number;
};

/** Computes the 10% return-transfer bundle discount from a server-verified outbound fare in THB. */
export function calculateReturnBundlePricing(outboundFareThb: number): ReturnBundlePricing {
  const baseFareThb = Math.max(0, Math.round(Number.isFinite(outboundFareThb) ? outboundFareThb : 0));
  const discountThb = Math.round((baseFareThb * RETURN_BUNDLE_DISCOUNT_PCT) / 100);
  const finalFareThb = Math.max(0, baseFareThb - discountThb);
  return {
    baseFareThb,
    discountPct: RETURN_BUNDLE_DISCOUNT_PCT,
    discountThb,
    finalFareThb,
    finalAmountMinor: finalFareThb * 100,
  };
}

export type UpsellOrderRequest =
  | {
      upsellType: "vip_fast_track";
      quantity: number;
      airport?: VipAirportCode;
      direction?: VipDirection;
      includeBuggy?: boolean;
      flightNumber?: string | null;
    }
  | {
      upsellType: "thai_esim";
      quantity: number;
    }
  | {
      upsellType: "return_bundle";
      quantity?: 1;
      outboundFareThb: number;
      reversePickup: string;
      reverseDropoff: string;
    };

export type PricedUpsellOrder = {
  upsellType: UpsellType;
  quantity: number;
  amountThb: number;
  amountMinor: number;
  currency: "THB";
  details: Record<string, unknown>;
};

/** Single authoritative server-side pricing engine for all post-booking upsell orders. */
export function priceUpsellOrder(input: UpsellOrderRequest): PricedUpsellOrder {
  switch (input.upsellType) {
    case "vip_fast_track": {
      const priced = calculateVipFastTrackPricing({
        passengers: input.quantity,
        includeBuggy: input.includeBuggy,
        airport: input.airport,
        direction: input.direction,
      });
      return {
        upsellType: "vip_fast_track",
        quantity: priced.passengers,
        amountThb: priced.totalThb,
        amountMinor: priced.totalMinor,
        currency: "THB",
        details: {
          airport: priced.airport,
          direction: priced.direction,
          fastTrackThb: priced.fastTrackThb,
          buggyCount: priced.buggyCount,
          buggyThb: priced.buggyThb,
          flightNumber: input.flightNumber?.trim().toUpperCase() || null,
        },
      };
    }
    case "thai_esim": {
      const priced = calculateThaiEsimPricing(input.quantity);
      return {
        upsellType: "thai_esim",
        quantity: priced.quantity,
        amountThb: priced.totalThb,
        amountMinor: priced.totalMinor,
        currency: "THB",
        details: {
          plan: "8-day Unlimited 5G Thailand eSIM (QR delivery)",
          durationDays: priced.durationDays,
          unitThb: priced.unitThb,
        },
      };
    }
    case "return_bundle": {
      const priced = calculateReturnBundlePricing(input.outboundFareThb);
      return {
        upsellType: "return_bundle",
        quantity: 1,
        amountThb: priced.finalFareThb,
        amountMinor: priced.finalAmountMinor,
        currency: "THB",
        details: {
          baseFareThb: priced.baseFareThb,
          discountPct: priced.discountPct,
          discountThb: priced.discountThb,
          reversePickup: input.reversePickup.trim().slice(0, 300),
          reverseDropoff: input.reverseDropoff.trim().slice(0, 300),
        },
      };
    }
    default: {
      const _exhaustive: never = input;
      throw new Error(`Unsupported upsell type: ${String(_exhaustive)}`);
    }
  }
}

/** Builds a reverse-route pre-filled booking URL compatible with BookingFlow's `rebook=return` handler. */
export function buildReturnTransferHref(input: {
  pickup: string;
  dropoff: string;
  passengers: number;
  luggage: number;
  vehicle?: string | null;
  reference?: string | null;
}): string {
  const params = new URLSearchParams();
  params.set("rebook", "return");
  params.set("pickup", input.dropoff.trim().slice(0, 300));
  params.set("dropoff", input.pickup.trim().slice(0, 300));
  params.set("passengers", String(Math.max(1, Math.min(20, Math.floor(input.passengers || 2)))));
  params.set("luggage", String(Math.max(1, Math.min(20, Math.floor(input.luggage || input.passengers || 2)))));
  if (input.vehicle && /^[a-z0-9_]{2,40}$/.test(input.vehicle)) {
    params.set("vehicle", input.vehicle);
  }
  params.set("returnBundle", String(RETURN_BUNDLE_DISCOUNT_PCT));
  if (input.reference && /^[A-Z0-9-]{4,24}$/i.test(input.reference.trim())) {
    params.set("fromRef", input.reference.trim().toUpperCase());
  }
  return `/?${params.toString()}#booking-search`;
}
