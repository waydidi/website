import { and, count, eq, notInArray } from "drizzle-orm";
import { getDb } from "@/db";
import { bookings, customers, promoCodes, promoRedemptions } from "@/db/schema";
import {
  addonsTotal,
  calculateReturnBundlePricing,
  calculateThaiEsimPricing,
  calculateVipFastTrackPricing,
  CHILD_SEAT_THB,
  EXCHANGE_STOP_THB,
  FERRY_HOTEL_THB,
} from "@/lib/addons";
import { availableGift, FREE_TRANSFER_CODE, listMemberGifts, REWARD_CODE, couponValue } from "@/lib/gifts";
import { LOYALTY_CAP, LOYALTY_CODE, LOYALTY_EVERY, LOYALTY_PERCENT, loyaltyStatus } from "@/lib/loyalty";
import { memberTierStatus, tierFreeAddons, TIERS } from "@/lib/member-tier";
import { evaluatePromo, normalizeCode } from "@/lib/promo";
import { checkPromo, findPromo, listMemberCoupons } from "@/lib/promo-db";
import {
  checkPostTripShareCode,
  GUEST_DISCOUNT_THB,
  GUEST_MIN_FARE_THB,
  isPostTripShareCode,
} from "@/lib/post-trip-followup";
import { checkReferral, FRIEND_DISCOUNT, isReferralShape, MIN_FARE } from "@/lib/referrals";
import { SITE_URL } from "@/lib/site";
import { conversationById } from "@/lib/website-chat";

// Bookings in these states no longer hold a use of their promo code (matches lib/promo-db.ts).
const RELEASED_STATUSES = ["expired", "payment_failed"];

type VerifiedWebCustomer = { customerId: string; email: string; phone: string };

/**
 * Strict ownership boundary (identical to lib/cee/booking-lookup.ts):
 * Only a server-bound, signed-in website account proves customer identity in chat.
 * Never trust email/phone typed in chat or WhatsApp/LINE channel identities.
 */
async function resolveSignedInWebCustomer(conversationId?: string): Promise<VerifiedWebCustomer | null> {
  if (!conversationId) return null;
  const conversation = await conversationById(conversationId).catch(() => null);
  if (!conversation || conversation.channel !== "web" || !conversation.customer_id) return null;
  const [customer] = await getDb()
    .select({ id: customers.id, email: customers.email, phone: customers.phone })
    .from(customers)
    .where(eq(customers.id, conversation.customer_id))
    .limit(1);
  if (!customer) return null;
  return {
    customerId: customer.id,
    email: customer.email ?? "",
    phone: customer.phone ?? "",
  };
}

async function livePromoUses(promoId: string): Promise<number> {
  const [row] = await getDb()
    .select({ uses: count() })
    .from(promoRedemptions)
    .innerJoin(bookings, eq(bookings.reference, promoRedemptions.bookingReference))
    .where(and(eq(promoRedemptions.promoId, promoId), notInArray(bookings.status, RELEASED_STATUSES)));
  return row?.uses ?? 0;
}

function formatDiscountSummary(discountType: string, discountValue: number, maxDiscount: number | null): string {
  if (discountType === "percent") {
    return maxDiscount != null
      ? `${discountValue}% off (up to THB ${maxDiscount.toLocaleString("en-US")})`
      : `${discountValue}% off`;
  }
  return `THB ${discountValue.toLocaleString("en-US")} off`;
}

function parseOfferTerms(json: string | null): string[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json) as unknown;
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export type ListActivePromosInput = {
  serviceType?: "transfer" | "hourly" | "any";
  fare?: number;
  vehicle?: string;
  returnTrip?: boolean;
  code?: string;
};

export type ActivePromoSummary = {
  code: string;
  title: string;
  service: string;
  discountSummary: string;
  minFare: number;
  firstBookingOnly: boolean;
  endsAt: string | null;
  offerTerms: string[];
  estimatedDiscount?: number;
  finalTotal?: number;
};

export type CheckedPromoCode = {
  code: string;
  valid: boolean;
  discount: number | null;
  finalTotal: number | null;
  title: string | null;
  reason: string | null;
};

export type ListActivePromosResult = {
  promos: ActivePromoSummary[];
  checkedCode?: CheckedPromoCode;
};

/**
 * Lists currently active, non-expired, non-exhausted public promo codes from promo_codes.
 * Optionally validates a specific promo code server-side via checkPromo.
 */
export async function listActivePromos(
  input: ListActivePromosInput = {},
  conversationId?: string,
): Promise<ListActivePromosResult> {
  const now = new Date();
  const nowMs = now.getTime();
  const serviceFilter = input.serviceType === "transfer" || input.serviceType === "hourly" ? input.serviceType : "any";
  const fare = typeof input.fare === "number" && Number.isFinite(input.fare) && input.fare > 0 ? Math.round(input.fare) : 0;
  const vehicle = typeof input.vehicle === "string" ? input.vehicle.trim() : "";
  const returnTrip = Boolean(input.returnTrip);

  const rows = await getDb()
    .select()
    .from(promoCodes)
    .where(and(eq(promoCodes.status, "active"), eq(promoCodes.showOnHomepage, true)));
  const inWindow = rows.filter((p) => {
    if (p.startsAt && new Date(p.startsAt).getTime() > nowMs) return false;
    if (p.endsAt && new Date(p.endsAt).getTime() < nowMs) return false;
    if (serviceFilter === "hourly" && p.service !== "any" && p.service !== "hourly") return false;
    if (serviceFilter === "transfer") {
      if (p.service === "hourly") return false;
      if (p.service === "return" && input.returnTrip === false) return false;
    }
    return true;
  });

  const usesList = await Promise.all(inWindow.map((p) => livePromoUses(p.id)));
  const promos: ActivePromoSummary[] = [];

  for (let idx = 0; idx < inWindow.length; idx++) {
    const p = inWindow[idx];
    const usesSoFar = usesList[idx];
    if (p.maxUses != null && usesSoFar >= p.maxUses) continue;

    const item: ActivePromoSummary = {
      code: p.code,
      title: p.title,
      service: p.service,
      discountSummary: formatDiscountSummary(p.discountType, p.discountValue, p.maxDiscount),
      minFare: p.minFare,
      firstBookingOnly: Boolean(p.firstBookingOnly),
      endsAt: p.endsAt,
      offerTerms: parseOfferTerms(p.offerTermsJson),
    };

    if (fare > 0) {
      const evaluated = evaluatePromo(p, {
        total: fare,
        serviceType: serviceFilter === "hourly" ? "hourly" : "transfer",
        returnTrip,
        vehicle,
        now,
        usesSoFar,
        customerUses: 0,
        hasPriorBooking: false,
      });
      if (evaluated.ok) {
        item.estimatedDiscount = evaluated.discount;
        item.finalTotal = evaluated.finalTotal;
      }
    }

    promos.push(item);
  }

  const rawCode = typeof input.code === "string" ? normalizeCode(input.code) : "";
  if (!rawCode) {
    return { promos };
  }

  const webCustomer = await resolveSignedInWebCustomer(conversationId);

  if (fare > 0) {
    const checked = await checkPromo({
      code: rawCode,
      total: fare,
      serviceType: serviceFilter === "hourly" ? "hourly" : "transfer",
      returnTrip,
      vehicle,
      customerId: webCustomer?.customerId ?? null,
      email: webCustomer?.email,
      phone: webCustomer?.phone,
    });
    return {
      promos,
      checkedCode: checked.ok
        ? {
            code: checked.promo?.code ?? rawCode,
            valid: true,
            discount: checked.discount,
            finalTotal: checked.finalTotal,
            title: checked.promo?.title ?? null,
            reason: null,
          }
        : {
            code: rawCode,
            valid: false,
            discount: null,
            finalTotal: null,
            title: checked.promo?.title ?? null,
            reason: checked.reason,
          },
    };
  }

  // When fare <= 0, validate code existence & eligibility safely without inventing a fare.
  if (rawCode === LOYALTY_CODE) {
    if (!webCustomer) {
      return { promos, checkedCode: { code: rawCode, valid: false, discount: null, finalTotal: null, title: null, reason: "Sign in to use your ride reward." } };
    }
    const status = await loyaltyStatus(webCustomer.customerId);
    return {
      promos,
      checkedCode: status.eligible
        ? { code: LOYALTY_CODE, valid: true, discount: null, finalTotal: null, title: `${LOYALTY_EVERY}th ride reward: ${LOYALTY_PERCENT}% off`, reason: null }
        : { code: LOYALTY_CODE, valid: false, discount: null, finalTotal: null, title: null, reason: "Your ride reward isn't ready yet." },
    };
  }

  if (rawCode === FREE_TRANSFER_CODE) {
    if (!webCustomer) {
      return { promos, checkedCode: { code: rawCode, valid: false, discount: null, finalTotal: null, title: null, reason: "Sign in to use your gift." } };
    }
    const gift = await availableGift(webCustomer.customerId, "airport_transfer", false);
    return {
      promos,
      checkedCode: gift
        ? { code: FREE_TRANSFER_CODE, valid: true, discount: null, finalTotal: null, title: "Gift: free airport transfer", reason: null }
        : { code: FREE_TRANSFER_CODE, valid: false, discount: null, finalTotal: null, title: null, reason: "You don't have a free transfer gift to use." },
    };
  }

  if (rawCode === REWARD_CODE) {
    if (!webCustomer) {
      return { promos, checkedCode: { code: rawCode, valid: false, discount: null, finalTotal: null, title: null, reason: "Sign in to use your reward." } };
    }
    const gifts = (await listMemberGifts(webCustomer.customerId, false)).filter((g) => g.status === "available" && couponValue(g.giftId) > 0);
    return {
      promos,
      checkedCode: gifts.length
        ? { code: REWARD_CODE, valid: true, discount: null, finalTotal: null, title: `Reward: ${gifts[0].name}`, reason: null }
        : { code: REWARD_CODE, valid: false, discount: null, finalTotal: null, title: null, reason: "You don't have a reward coupon to use." },
    };
  }

  if (isReferralShape(rawCode)) {
    const ref = await checkReferral({
      code: rawCode,
      total: MIN_FARE,
      email: webCustomer?.email,
      phone: webCustomer?.phone,
      customerId: webCustomer?.customerId ?? null,
    }).catch(() => null);
    if (ref) {
      return {
        promos,
        checkedCode: ref.ok
          ? {
              code: ref.promo.code,
              valid: true,
              discount: null,
              finalTotal: null,
              title: ref.promo.title,
              reason: `Valid friend invite (THB ${FRIEND_DISCOUNT} off your first ride from THB ${MIN_FARE}).`,
            }
          : {
              code: rawCode,
              valid: false,
              discount: null,
              finalTotal: null,
              title: null,
              reason: ref.reason,
            },
      };
    }
  }

  if (isPostTripShareCode(rawCode)) {
    const share = await checkPostTripShareCode({
      code: rawCode,
      total: GUEST_MIN_FARE_THB,
      email: webCustomer?.email,
      phone: webCustomer?.phone,
      customerId: webCustomer?.customerId ?? null,
    }).catch(() => null);
    if (share) {
      return {
        promos,
        checkedCode: share.ok
          ? {
              code: share.promo.code,
              valid: true,
              discount: null,
              finalTotal: null,
              title: share.promo.title,
              reason: `Valid traveler share code (THB ${GUEST_DISCOUNT_THB} off rides from THB ${GUEST_MIN_FARE_THB}).`,
            }
          : {
              code: rawCode,
              valid: false,
              discount: null,
              finalTotal: null,
              title: null,
              reason: share.reason,
            },
      };
    }
  }

  const promo = await findPromo(rawCode);
  if (!promo || promo.status !== "active") {
    return { promos, checkedCode: { code: rawCode, valid: false, discount: null, finalTotal: null, title: null, reason: "This promo code isn't valid." } };
  }
  if (promo.startsAt && nowMs < new Date(promo.startsAt).getTime()) {
    return { promos, checkedCode: { code: promo.code, valid: false, discount: null, finalTotal: null, title: promo.title, reason: "This promo code isn't active yet." } };
  }
  if (promo.endsAt && nowMs > new Date(promo.endsAt).getTime()) {
    return { promos, checkedCode: { code: promo.code, valid: false, discount: null, finalTotal: null, title: promo.title, reason: "This promo code has expired." } };
  }
  const usesSoFar = await livePromoUses(promo.id);
  if (promo.maxUses != null && usesSoFar >= promo.maxUses) {
    return { promos, checkedCode: { code: promo.code, valid: false, discount: null, finalTotal: null, title: promo.title, reason: "This promo code has been fully used." } };
  }
  if (serviceFilter !== "any") {
    if (promo.service === "return" && (serviceFilter !== "transfer" || input.returnTrip === false)) {
      return { promos, checkedCode: { code: promo.code, valid: false, discount: null, finalTotal: null, title: promo.title, reason: "This code is for transfers with a return journey." } };
    }
    if (promo.service !== "any" && promo.service !== "return" && promo.service !== serviceFilter) {
      return {
        promos,
        checkedCode: {
          code: promo.code,
          valid: false,
          discount: null,
          finalTotal: null,
          title: promo.title,
          reason: promo.service === "hourly" ? "This code is for hourly private driver bookings." : "This code is for private transfers.",
        },
      };
    }
  }

  return {
    promos,
    checkedCode: {
      code: promo.code,
      valid: true,
      discount: null,
      finalTotal: null,
      title: promo.title,
      reason: promo.minFare > 0 ? `Valid code (minimum fare THB ${promo.minFare.toLocaleString("en-US")}).` : null,
    },
  };
}

export type CalculateTripExtrasInput = {
  baseFare: number;
  childSeats: number;
  exchangeStop: boolean;
  ferryHotelPassengers: number;
  vipFastTrackPassengers: number;
  vipAirport: "BKK" | "HKT" | "";
  vipDirection: "arrival" | "departure" | "";
  vipBuggy: boolean;
  thaiEsimQty: number;
  includeReturnBundle: boolean;
};

export type TripExtraLineItem = {
  label: string;
  quantity: number;
  amountThb: number;
  note?: string;
};

export type CalculateTripExtrasResult = {
  items: TripExtraLineItem[];
  baseFareThb: number;
  extrasTotalThb: number;
  memberTierName: string | null;
  memberFreeSavingsThb: number;
  returnBundle: {
    baseFareThb: number;
    discountPct: number;
    discountThb: number;
    finalFareThb: number;
  } | null;
  grandTotalThb: number;
};

const clampInt = (v: unknown, min: number, max: number) =>
  Math.max(min, Math.min(max, Math.floor(typeof v === "number" && Number.isFinite(v) ? v : 0)));

/**
 * Computes exact server-authoritative trip extras & return-bundle pricing using lib/addons.ts.
 * Automatically applies Diamond/Platinum free add-ons ONLY for verified signed-in website customers.
 */
export async function calculateTripExtras(
  input: CalculateTripExtrasInput,
  conversationId?: string,
): Promise<CalculateTripExtrasResult> {
  const baseFareThb = Math.max(0, Math.min(500_000, Math.round(typeof input.baseFare === "number" && Number.isFinite(input.baseFare) ? input.baseFare : 0)));
  const childSeats = clampInt(input.childSeats, 0, 6);
  const exchangeStop = Boolean(input.exchangeStop);
  const ferryHotelPassengers = clampInt(input.ferryHotelPassengers, 0, 20);
  const vipFastTrackPassengers = clampInt(input.vipFastTrackPassengers, 0, 20);
  const thaiEsimQty = clampInt(input.thaiEsimQty, 0, 20);

  const webCustomer = await resolveSignedInWebCustomer(conversationId);
  const tierStatus = webCustomer ? await memberTierStatus(webCustomer.customerId) : null;
  const memberTierName = tierStatus?.tier.name ?? null;
  const free = tierFreeAddons(tierStatus?.tier, childSeats, exchangeStop);

  const rawAddonsThb = addonsTotal(childSeats, exchangeStop, undefined, ferryHotelPassengers);
  const discountedAddonsThb = addonsTotal(childSeats, exchangeStop, free, ferryHotelPassengers);
  const memberFreeSavingsThb = Math.max(0, rawAddonsThb - discountedAddonsThb);

  const items: TripExtraLineItem[] = [];

  if (childSeats > 0) {
    const paidSeats = Math.max(0, childSeats - free.childSeats);
    items.push({
      label: "Child seat",
      quantity: childSeats,
      amountThb: paidSeats * CHILD_SEAT_THB,
      ...(free.childSeats > 0 && memberTierName
        ? { note: `${free.childSeats} free with ${memberTierName} tier` }
        : {}),
    });
  }

  if (exchangeStop) {
    items.push({
      label: "Currency exchange stop",
      quantity: 1,
      amountThb: free.exchangeStop ? 0 : EXCHANGE_STOP_THB,
      ...(free.exchangeStop && memberTierName ? { note: `Free with ${memberTierName} tier` } : {}),
    });
  }

  if (ferryHotelPassengers > 0) {
    items.push({
      label: "Ferry & hotel transfer (Koh Kood / Koh Mak)",
      quantity: ferryHotelPassengers,
      amountThb: ferryHotelPassengers * FERRY_HOTEL_THB,
    });
  }

  let vipTotalThb = 0;
  if (vipFastTrackPassengers > 0) {
    const vip = calculateVipFastTrackPricing({
      passengers: vipFastTrackPassengers,
      includeBuggy: Boolean(input.vipBuggy),
      airport: input.vipAirport === "HKT" ? "HKT" : "BKK",
      direction: input.vipDirection === "departure" ? "departure" : "arrival",
    });
    vipTotalThb = vip.totalThb;
    items.push({
      label: `VIP Immigration Fast-Track (${vip.airport} ${vip.direction})`,
      quantity: vip.passengers,
      amountThb: vip.fastTrackThb,
      ...(input.vipBuggy && vip.airport !== "BKK" ? { note: "Electric buggy is available at BKK only" } : {}),
    });
    if (vip.buggyCount > 0) {
      items.push({
        label: "VIP Electric Buggy (BKK)",
        quantity: vip.buggyCount,
        amountThb: vip.buggyThb,
      });
    }
  }

  let esimTotalThb = 0;
  if (thaiEsimQty > 0) {
    const esim = calculateThaiEsimPricing(thaiEsimQty);
    esimTotalThb = esim.totalThb;
    items.push({
      label: `${esim.durationDays}-day Unlimited 5G Thai eSIM`,
      quantity: esim.quantity,
      amountThb: esim.totalThb,
    });
  }

  const returnBundle =
    input.includeReturnBundle && baseFareThb > 0
      ? (() => {
          const rb = calculateReturnBundlePricing(baseFareThb);
          return {
            baseFareThb: rb.baseFareThb,
            discountPct: rb.discountPct,
            discountThb: rb.discountThb,
            finalFareThb: rb.finalFareThb,
          };
        })()
      : null;

  const extrasTotalThb = discountedAddonsThb + vipTotalThb + esimTotalThb;
  const grandTotalThb = baseFareThb + extrasTotalThb + (returnBundle ? returnBundle.finalFareThb : 0);

  return {
    items,
    baseFareThb,
    extrasTotalThb,
    memberTierName,
    memberFreeSavingsThb,
    returnBundle,
    grandTotalThb,
  };
}

export type CheckMemberPerksResult =
  | {
      signedIn: false;
      signInUrl: string;
      publicSignupPerk: string;
      message: string;
    }
  | {
      signedIn: true;
      tier: {
        id: string;
        name: string;
        percent: number;
        cap: number;
        perks: string[];
        freeChildSeats: number;
        freeExchangeStop: boolean;
        nextTierName: string | null;
        ridesToNext: number;
        spendToNext: number;
      };
      loyalty: {
        completedRides: number;
        ridesUntilReward: number;
        eligibleNow: boolean;
        rewardPercent: number;
        rewardCap: number;
      };
      availableCoupons: Array<{
        code: string;
        title: string;
        minFare: number;
        endsAt: string | null;
      }>;
      availableGifts: Array<{
        name: string;
        kind: string;
      }>;
      accountUrl: string;
    };

/**
 * Checks live member tier, loyalty progress, available coupons, and gifts.
 * Strict ownership boundary: ONLY discloses account details for verified signed-in website chats.
 */
export async function checkMemberPerks(conversationId?: string): Promise<CheckMemberPerksResult> {
  const webCustomer = await resolveSignedInWebCustomer(conversationId);
  if (!webCustomer) {
    const bronze = TIERS[0];
    return {
      signedIn: false,
      signInUrl: `${SITE_URL}/account`,
      publicSignupPerk: `Free ${bronze.name} membership starts immediately on sign-up: ${bronze.percent}% off every booking (up to THB ${bronze.cap.toLocaleString("en-US")}), plus every ${LOYALTY_EVERY}th ride earns ${LOYALTY_PERCENT}% off.`,
      message: "Sign in to your Waydidi account on the website to see your tier, loyalty progress, and personal coupons.",
    };
  }

  const [tierStatus, loyalty, coupons, gifts] = await Promise.all([
    memberTierStatus(webCustomer.customerId),
    loyaltyStatus(webCustomer.customerId),
    listMemberCoupons(webCustomer),
    listMemberGifts(webCustomer.customerId, false),
  ]);

  return {
    signedIn: true,
    tier: {
      id: tierStatus.tier.id,
      name: tierStatus.tier.name,
      percent: tierStatus.tier.percent,
      cap: tierStatus.tier.cap,
      perks: tierStatus.tier.perks,
      freeChildSeats: tierStatus.tier.freeChildSeats,
      freeExchangeStop: tierStatus.tier.freeExchangeStop,
      nextTierName: tierStatus.next?.name ?? null,
      ridesToNext: tierStatus.ridesToNext,
      spendToNext: tierStatus.spendToNext,
    },
    loyalty: {
      completedRides: loyalty.completed,
      ridesUntilReward: loyalty.ridesToNext,
      eligibleNow: loyalty.eligible,
      rewardPercent: LOYALTY_PERCENT,
      rewardCap: LOYALTY_CAP,
    },
    availableCoupons: coupons
      .filter((c) => c.status === "available")
      .map((c) => ({
        code: c.code,
        title: c.title,
        minFare: c.minFare,
        endsAt: c.endsAt,
      })),
    availableGifts: gifts
      .filter((g) => g.status === "available")
      .map((g) => ({
        name: g.name,
        kind: g.giftId,
      })),
    accountUrl: `${SITE_URL}/account/coupons`,
  };
}