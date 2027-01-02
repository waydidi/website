import { validBookingQuotes, validTransferPrice } from "@/lib/booking-quote-check";
import { PII_COLUMNS, sealPii } from "@/lib/pii";
import { billingProfilesFor, storedBillingProfile } from "@/lib/billing-profiles";
import { checkoutFingerprintInput } from "@/lib/checkout-fingerprint";
import { insertBookingWithRouteStops, priceRouteStops } from "@/lib/route-stops-db";
import { parseRouteStopSnapshots, RouteStopSelectionError, stopDurationMinutes, stopTotalMinor } from "@/lib/route-stops";
import { bookingAddonRequests } from "@/lib/booking-addon-requests";
import { saveAcceptedPolicy } from "@/lib/accepted-policy";
import { cancellationConfig, cancellationFareMinor, resolveCancellationOption } from "@/lib/cancellation-options";
import { serviceStartMs } from "@/lib/refund-policy";
import { REFUND_POLICY_VERSION } from "@/lib/refund-policy";
import { toSatang } from "@/lib/money";
import { isOfflinePayment } from "@/lib/payment-methods";
import { NextResponse } from "next/server";
import { storeCommission, storeDiscount, storefrontBySlug, storeFromRequest, storeSource, storefrontTransactionStatement } from "@/lib/storefront";
import { referralUseStatement } from "@/lib/referrals";
import {
  affiliateByCode,
  affiliateBySlug,
  affiliateCommission,
  affiliateDiscount,
  affiliateLinkStatement,
  completedRides,
  effectiveRate,
  isSelfReferral,
  normalizeRefKey,
  refFromRequest,
  shouldAutoApplyLinkDiscount,
  shouldDropPassiveLinkForReferral,
  shouldSkipPassiveStorefront,
  subIdFromRequest,
  type Affiliate,
} from "@/lib/affiliates";
import { sendPartnerBookingAttributedEmail } from "@/lib/affiliate-emails";
import { notifyAffiliatePostbackForBooking } from "@/lib/affiliate-postbacks";
import { getRequestExecutionContext } from "vinext/shims/request-context";
import {
  approvedPartnerByRef,
  approvedPartnerByReferralCode,
  isPartnerSelfReferral,
  partnerBookingStatement,
  type ApprovedPartnerAttribution,
} from "@/lib/partner-hub";
import { customerFromRequest } from "@/lib/customer-auth";
import { bookingContacts, bookingFreeAddons, bookingMemberDiscounts, bookingSources, bookingStorefronts, bookingTaxInvoices, customerBillingProfiles, customerBookingLinks } from "@/db/schema";
import { normalizeCode } from "@/lib/promo";
import { checkPromo, normalizePhone, PROMO_LIMIT_ERROR, promoRedemptionStatement } from "@/lib/promo-db";
import type { SecurityDatabase, SecurityStatement } from "@/lib/worker-db";
import { claimGift, freeAddonsWithGifts, listMemberGifts, releaseGifts } from "@/lib/gifts";
import { isAirportPickup } from "@/lib/waiting-policy";
import { memberTierStatus, tierDiscount, tierFreeAddons, TIERS, type Tier } from "@/lib/member-tier";
import { addonsTotal } from "@/lib/addons";
import { loadInclusions } from "@/lib/route-inclusions-db";
import { and, count, eq, gt, lt } from "drizzle-orm";
import { env } from "cloudflare:workers";
import { getDb } from "@/db";
import {
  bookingEvents,
  bookingPayments,
  bookings,
  checkoutAttempts,
  fareQuotes,
  hourlyQuotes,
} from "@/db/schema";
import { paymentProviderFor } from "@/lib/payments/provider";
import { VEHICLES, vehicleFits } from "@/lib/vehicles";
import { alphardUnavailableMessage, isVehicleAllowedOnRoute } from "@/lib/vehicle-routes";
import { fulfillBooking } from "@/lib/booking-fulfillment";
import { observeFunnelBooking } from "@/lib/booking-funnel";
import { checkoutInputSchema, validationError, type CheckoutInput } from "@/lib/booking-validation";
import { uniqueBookingReference } from "@/lib/booking-reference-server";
import { bangkokDepartureTimestamp } from "@/lib/booking-time";
import {
  isJsonRequest,
  safeOrigin,
  sameOrigin,
  sha256,
  hmacSha256,
} from "@/lib/security";
import { logOperationalError, monitoredHeaders, requestIdFor } from "@/lib/observability";
import { expireAbandonedCheckouts } from "@/lib/booking-expiry";

import { validHourlyQuoteWindow } from "@/lib/hourly-policy";
import { hourlyQuoteVehicleAvailable } from "@/lib/hourly-city-pricing";

const POLICY_VERSION = REFUND_POLICY_VERSION;

type StoredBooking = typeof bookings.$inferSelect;

function checkoutSecret() {
  return env.RATE_LIMIT_SALT || env.WAYDIDI_ADMIN_SESSION_SECRET || "";
}

async function accessTokenForAttempt(attemptId: string) {
  const secret = checkoutSecret();
  if (!secret) throw new Error("CHECKOUT_SECURITY_NOT_CONFIGURED");
  return hmacSha256(secret, `waydidi-checkout:${attemptId}`);
}

async function existingCheckoutResponse(
  request: Request,
  booking: StoredBooking,
  accessToken: string,
  input?: CheckoutInput | null,
) {
  await observeFunnelBooking(request, input?.funnelId, booking.reference, booking.serviceType);
  const confirmationUrl = `${safeOrigin(request)}/booking/confirmation/${booking.reference}?token=${accessToken}`;
  if (booking.status !== "pending_payment") {
    return NextResponse.json({ checkoutUrl: confirmationUrl, reference: booking.reference, reused: true });
  }
  if (isOfflinePayment(booking.paymentMethod)) {
    await fulfillBooking(booking);
    return NextResponse.json({ checkoutUrl: confirmationUrl, reference: booking.reference, reused: true });
  }
  if (booking.paymentMethod !== "payso" || !paymentProviderFor("payso").enabled) {
    return NextResponse.json(
      { code: "ONLINE_PAYMENT_UNAVAILABLE", error: "Online payment is currently unavailable. Please choose Wise, Revolut, or Thai bank transfer / PromptPay.", retryable: false },
      { status: 503 },
    );
  }
  if(!await validBookingQuotes(booking)) return NextResponse.json({code:"QUOTE_EXPIRED",error:"Your quoted journey needs a fresh price. Search both journeys again.",retryable:true},{status:409});
  if (!booking.checkoutSessionId) {
    if (!input || !booking.checkoutAttemptHash) {
      return NextResponse.json(
        { code: "CHECKOUT_IN_PROGRESS", error: "Checkout is still starting. Please try again in a moment.", retryable: true },
        { status: 409, headers: { "Retry-After": "2" } },
      );
    }
    const session = await paymentProviderFor("payso").createPayment({
      reference: booking.reference,
      accessToken,
      customerEmail: booking.customerEmail,
      vehicle: input.vehicle,
      origin: safeOrigin(request),
      total: booking.total,
      idempotencyKey: booking.checkoutAttemptHash,
    });
    if (!session.sessionId || !session.checkoutUrl) throw new Error("PROVIDER_SESSION_INVALID");
    await getDb().update(bookings).set({
      checkoutSessionId: session.sessionId,
      updatedAt: new Date().toISOString(),
    }).where(eq(bookings.reference, booking.reference));
    await getDb().update(bookingPayments).set({ providerSessionId: session.sessionId, updatedAt: new Date().toISOString() }).where(eq(bookingPayments.id, `primary:${booking.reference}`));
    await getDb().insert(bookingEvents).values({
      bookingReference: booking.reference,
      eventType: "checkout_recovered",
      providerEventId: `checkout:${session.sessionId}`,
      createdAt: new Date().toISOString(),
    }).onConflictDoNothing();
    return NextResponse.json({ checkoutUrl: session.checkoutUrl, reference: booking.reference, reused: true });
  }
  try {
    const session = await paymentProviderFor("payso").retrievePayment(booking.checkoutSessionId);
    if (session.checkoutUrl) return NextResponse.json({ checkoutUrl: session.checkoutUrl, reference: booking.reference, reused: true });
    if (session.status === "paid") {
      return NextResponse.json({ checkoutUrl: confirmationUrl, reference: booking.reference, reused: true });
    }
  } catch (error) {
    console.error("Existing checkout recovery failed", error);
  }
  return NextResponse.json(
    { code: "CHECKOUT_RECOVERY_FAILED", error: "We could not reopen the payment page. Please try again shortly.", retryable: true },
    { status: 503 },
  );
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  const requestId = requestIdFor(request);
  let attemptHash = "";
  let payloadHash = "";
  let recoveryToken = "";
  let checkoutInput: CheckoutInput | null = null;
  try {
    if (!sameOrigin(request)) {
      return NextResponse.json(
        { error: "Cross-site request blocked." },
        { status: 403 },
      );
    }
    if (!isJsonRequest(request)) {
      return NextResponse.json(
        { error: "Unsupported request." },
        { status: 415 },
      );
    }
    const parsed = checkoutInputSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json(validationError(parsed), { status: 400 });
    const input: CheckoutInput = parsed.data;
    checkoutInput = input;
    // Cash payment is disabled for public website checkouts; only active storefront counter wizards
    // sending explicit `source: "store:<slug>"` may record cash-at-store bookings.
    const explicitStoreSlug = input.source?.startsWith("store:") ? input.source.slice(6) : null;
    const explicitCashStorefront =
      input.paymentMethod === "cash" && explicitStoreSlug
        ? await storefrontBySlug(explicitStoreSlug)
        : null;
    if (input.paymentMethod === "cash" && !explicitCashStorefront) {
      return NextResponse.json(
        {
          code: "CASH_PAYMENT_UNAVAILABLE",
          error:
            "Cash payment is not available on the website. Please choose Wise, Revolut, or Thai bank transfer / PromptPay.",
          field: "paymentMethod",
          retryable: false,
        },
        { status: 400, headers: monitoredHeaders(requestId, startedAt) },
      );
    }
    const isOffline = isOfflinePayment(input.paymentMethod);
    const isPaysoOnline = input.paymentMethod === "payso" && paymentProviderFor("payso").enabled;
    if (!isOffline && !isPaysoOnline) {
      return NextResponse.json(
        {
          code: "ONLINE_PAYMENT_UNAVAILABLE",
          error: "Online card payment is currently unavailable. Please choose Wise, Revolut, or Thai bank transfer / PromptPay.",
          retryable: false,
          requestId,
        },
        { status: 503, headers: monitoredHeaders(requestId, startedAt) },
      );
    }
    attemptHash = await sha256(`checkout-attempt:${input.checkoutAttemptId}`);
    payloadHash = await sha256(JSON.stringify(checkoutFingerprintInput(input)));
    recoveryToken = await accessTokenForAttempt(input.checkoutAttemptId);
    const [existingAttempt] = await getDb()
      .select()
      .from(bookings)
      .where(eq(bookings.checkoutAttemptHash, attemptHash))
      .limit(1);
    if (existingAttempt) {
      if (existingAttempt.checkoutPayloadHash !== payloadHash) {
        return NextResponse.json(
          { code: "IDEMPOTENCY_CONFLICT", error: "Your booking details changed. Please review them and try again.", retryable: false },
          { status: 409 },
        );
      }
      return existingCheckoutResponse(request, existingAttempt, recoveryToken, input);
    }
    const address =
      request.headers.get("cf-connecting-ip") ??
      request.headers.get("x-real-ip") ??
      "unknown";
    const agent = request.headers.get("user-agent") ?? "unknown";
    const fingerprint = await sha256(
      `${env.RATE_LIMIT_SALT ?? "waydidi-checkout"}:${address}:${agent}`,
    );
    const rateWindow = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const [{ attempts }] = await getDb()
      .select({ attempts: count() })
      .from(checkoutAttempts)
      .where(
        and(
          eq(checkoutAttempts.fingerprintHash, fingerprint),
          gt(checkoutAttempts.createdAt, rateWindow),
        ),
      );
    if (attempts >= 8)
      return NextResponse.json(
        {
          code: "RATE_LIMITED",
          error:
            "Too many payment attempts. Please wait 15 minutes and try again.",
          retryable: true,
        },
        { status: 429, headers: { "Retry-After": "900" } },
      );
    await getDb()
      .insert(checkoutAttempts)
      .values({
        fingerprintHash: fingerprint,
        createdAt: new Date().toISOString(),
      });
    await getDb()
      .delete(checkoutAttempts)
      .where(
        lt(
          checkoutAttempts.createdAt,
          new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        ),
      );
    await expireAbandonedCheckouts();
    const selected = VEHICLES[input.vehicle];
    if (!vehicleFits(input.vehicle, input.passengers, input.luggage)) {
      return NextResponse.json(
        {
          code: "VEHICLE_TOO_SMALL",
          error: `The ${selected.name} carries up to ${selected.passengers} passengers and ${selected.bags} bags. Choose a larger vehicle.`,
          field: "vehicle",
          retryable: false,
        },
        { status: 400 },
      );
    }
    let total: number = selected.total;
    let quoteData: {
      id: string;
      pickupText: string;
      dropoffText: string;
      areaName: string;
      distanceMeters: number;
      durationSeconds: number;
      pricingVersion: number;
      basePrice: number;
      distanceSurcharge: number;
      pickupLatitude: number | null;
      pickupLongitude: number | null;
      dropoffLatitude: number | null;
      dropoffLongitude: number | null;
      routePolyline: string | null;
      total: number;
      pickupPlaceId: string;
      dropoffPlaceId: string;
    } | null = null;
    let returnData: {
      id: string;
      pickupText: string;
      dropoffText: string;
      distanceMeters: number;
      durationSeconds: number;
      routePolyline: string | null;
      total: number;
    } | null = null;
    let hourlyData: { id:string;pickupText:string;areaName:string;bookedHours:number;pricingVersion:number;basePrice:number;includedDistanceMeters:number;extraHourRate:number;extraDistanceRate:number;pickupLatitude:number|null;pickupLongitude:number|null;dropoffText:string|null;dropoffLatitude:number|null;dropoffLongitude:number|null;routeDistanceMeters:number|null;routeDurationSeconds:number|null;routePolyline:string|null } | null = null;
    if (input.serviceType === "hourly") {
      const [quote] = await getDb().select().from(hourlyQuotes).where(eq(hourlyQuotes.id,input.hourlyQuoteId!)).limit(1);
      if (!quote || quote.bookedHours !== input.bookedHours || quote.departureDate !== input.pickupDate || quote.departureTime !== input.pickupTime || quote.timezone !== input.timezone) return NextResponse.json({code:"QUOTE_MISMATCH",error:"Your hourly booking details changed. Please calculate the price again.",field:"hourlyQuoteId",retryable:true},{status:409});
      const hourlyFrom = quote.pickupLatitude != null && quote.pickupLongitude != null ? { lat: quote.pickupLatitude, lng: quote.pickupLongitude } : null;
      const hourlyTo = quote.dropoffLatitude != null && quote.dropoffLongitude != null ? { lat: quote.dropoffLatitude, lng: quote.dropoffLongitude } : null;
      const hourlyRouteCtx = { areaId: quote.areaId, from: hourlyFrom, to: hourlyTo, pickupText: quote.pickupText, dropoffText: quote.dropoffText };
      const hourlyPricingCtx = { areaId: quote.pricingAreaSlug };
      const hourlyAllowed = isVehicleAllowedOnRoute(input.vehicle, hourlyRouteCtx);
      if (!hourlyAllowed || !isVehicleAllowedOnRoute(input.vehicle, hourlyPricingCtx)) {
        return NextResponse.json(
          {
            code: "VEHICLE_UNAVAILABLE_ON_ROUTE",
            error: alphardUnavailableMessage(!hourlyAllowed ? hourlyRouteCtx : hourlyPricingCtx),
            field: "vehicle",
            retryable: false,
          },
          { status: 409 },
        );
      }
      if (!validHourlyQuoteWindow(quote)) return NextResponse.json({code:"HOURLY_QUOTE_EXPIRED",error:"Your hourly price expired. Search again for a fresh 30-minute quote.",retryable:true},{status:409});
      if (!await hourlyQuoteVehicleAvailable(quote, input.vehicle)) return NextResponse.json({code:"HOURLY_UNAVAILABLE",error:"This vehicle or itinerary is no longer available. Search again or request an operations quote.",retryable:true},{status:409});
      const prices=JSON.parse(quote.vehiclePricesJson) as Record<string,{total:number;basePrice:number;includedDistanceMeters:number;extraHourRate:number;extraDistanceRate:number}>;
      const price=prices[input.vehicle];
      if (!price || !Number.isSafeInteger(price.total) || price.total <= 0) return NextResponse.json({error:"This vehicle is unavailable for hourly booking."},{status:409});
      total=price.total;
      hourlyData={id:quote.id,pickupText:quote.pickupText,areaName:quote.areaName,bookedHours:quote.bookedHours,pricingVersion:quote.pricingVersion,basePrice:price.basePrice,includedDistanceMeters:price.includedDistanceMeters,extraHourRate:price.extraHourRate,extraDistanceRate:price.extraDistanceRate,pickupLatitude:quote.pickupLatitude,pickupLongitude:quote.pickupLongitude,dropoffText:quote.dropoffText,dropoffLatitude:quote.dropoffLatitude,dropoffLongitude:quote.dropoffLongitude,routeDistanceMeters:quote.routeDistanceMeters,routeDurationSeconds:quote.routeDurationSeconds,routePolyline:quote.routePolyline};
    }
    if (input.serviceType !== "hourly") {
      const [quote] = await getDb()
        .select()
        .from(fareQuotes)
        .where(eq(fareQuotes.id, input.fareQuoteId!))
        .limit(1);
      if (!quote)
        return NextResponse.json(
          {
            error: "Your route price is unavailable. Please calculate the route again.",
          },
          { status: 409 },
        );
      const quoteFrom = quote.pickupLatitude != null && quote.pickupLongitude != null ? { lat: quote.pickupLatitude, lng: quote.pickupLongitude } : null;
      const quoteTo = quote.dropoffLatitude != null && quote.dropoffLongitude != null ? { lat: quote.dropoffLatitude, lng: quote.dropoffLongitude } : null;
      const outboundRouteCtx = {
        from: quoteFrom,
        to: quoteTo,
        areaId: quote.areaId,
        pickupText: quote.pickupText,
        dropoffText: quote.dropoffText,
      };
      if (!isVehicleAllowedOnRoute(input.vehicle, outboundRouteCtx)) {
        return NextResponse.json(
          {
            code: "VEHICLE_UNAVAILABLE_ON_ROUTE",
            error: alphardUnavailableMessage(outboundRouteCtx),
            field: "vehicle",
            retryable: false,
          },
          { status: 409 },
        );
      }
      if(!await validTransferPrice(quote,input.vehicle)) return NextResponse.json({code:"QUOTE_EXPIRED",error:"Your route quote expired. Search again for a fresh price.",retryable:true},{status:409});
      if (quote.departureDate !== input.pickupDate || quote.departureTime !== input.pickupTime || quote.timezone !== input.timezone)
        return NextResponse.json({code:"QUOTE_MISMATCH",error:"Your journey date or time changed. Please calculate the route again.",field:"fareQuoteId",retryable:true},{status:409});
      const prices = JSON.parse(quote.vehiclePricesJson) as Record<
        string,
        { total: number; basePrice: number; distanceSurcharge: number }
      >;
      const price = prices[input.vehicle];
      if (!price || !Number.isSafeInteger(price.total) || price.total <= 0)
        return NextResponse.json(
          { error: "This vehicle is unavailable for the selected area." },
          { status: 409 },
        );
      total = price.total;
      quoteData = {
        id: quote.id,
        pickupText: quote.pickupText,
        dropoffText: quote.dropoffText,
        areaName: quote.areaName,
        distanceMeters: quote.distanceMeters,
        durationSeconds: quote.durationSeconds,
        pricingVersion: quote.pricingVersion,
        basePrice: price.basePrice,
        distanceSurcharge: price.distanceSurcharge,
        pickupLatitude: quote.pickupLatitude,
        pickupLongitude: quote.pickupLongitude,
        dropoffLatitude: quote.dropoffLatitude,
        dropoffLongitude: quote.dropoffLongitude,
        routePolyline: quote.routePolyline,
        total: price.total,
        pickupPlaceId: quote.pickupPlaceId,
        dropoffPlaceId: quote.dropoffPlaceId,
      };
      if (input.returnFareQuoteId) {
        const [returnQuote] = await getDb()
          .select()
          .from(fareQuotes)
          .where(eq(fareQuotes.id, input.returnFareQuoteId))
          .limit(1);
        if (!returnQuote)
          return NextResponse.json(
            { code: "RETURN_QUOTE_MISSING", error: "Your return price is unavailable. Please calculate it again.", field: "returnFareQuoteId", retryable: true },
            { status: 409 },
          );
        const returnFrom = returnQuote.pickupLatitude != null && returnQuote.pickupLongitude != null ? { lat: returnQuote.pickupLatitude, lng: returnQuote.pickupLongitude } : null;
        const returnTo = returnQuote.dropoffLatitude != null && returnQuote.dropoffLongitude != null ? { lat: returnQuote.dropoffLatitude, lng: returnQuote.dropoffLongitude } : null;
        const returnRouteCtx = {
          from: returnFrom,
          to: returnTo,
          areaId: returnQuote.areaId,
          pickupText: returnQuote.pickupText,
          dropoffText: returnQuote.dropoffText,
        };
        if (!isVehicleAllowedOnRoute(input.vehicle, returnRouteCtx)) {
          return NextResponse.json(
            {
              code: "VEHICLE_UNAVAILABLE_ON_ROUTE",
              error: alphardUnavailableMessage(returnRouteCtx),
              field: "vehicle",
              retryable: false,
            },
            { status: 409 },
          );
        }
        if(!await validTransferPrice(returnQuote,input.vehicle)) return NextResponse.json({code:"RETURN_QUOTE_EXPIRED",error:"Your return quote expired. Search both journeys again.",retryable:true},{status:409});
        const reversed =
          returnQuote.pickupPlaceId === quote.dropoffPlaceId &&
          returnQuote.dropoffPlaceId === quote.pickupPlaceId;
        const outboundDeparture = bangkokDepartureTimestamp(input.pickupDate, input.pickupTime);
        const returnDeparture = bangkokDepartureTimestamp(input.returnDate!, input.returnTime!);
        if (
          !reversed ||
          returnQuote.departureDate !== input.returnDate ||
          returnQuote.departureTime !== input.returnTime ||
          returnQuote.timezone !== input.timezone ||
          outboundDeparture === null ||
          returnDeparture === null ||
          returnDeparture <= outboundDeparture
        )
          return NextResponse.json(
            { code: "RETURN_QUOTE_MISMATCH", error: "Your return journey changed. Please calculate both journeys again.", field: "returnFareQuoteId", retryable: true },
            { status: 409 },
          );
        const returnPrices = JSON.parse(returnQuote.vehiclePricesJson) as Record<
          string,
          { total: number; basePrice: number; distanceSurcharge: number }
        >;
        const returnPrice = returnPrices[input.vehicle];
        if (!returnPrice || !Number.isInteger(returnPrice.total))
          return NextResponse.json(
            { error: "This vehicle is unavailable for the return journey." },
            { status: 409 },
          );
        returnData = {
          id: returnQuote.id,
          pickupText: returnQuote.pickupText,
          dropoffText: returnQuote.dropoffText,
          distanceMeters: returnQuote.distanceMeters,
          durationSeconds: returnQuote.durationSeconds,
          routePolyline: returnQuote.routePolyline,
          total: returnPrice.total,
        };
        total = price.total + returnPrice.total;
      }
    }
    const routeStops = parseRouteStopSnapshots(JSON.stringify(await priceRouteStops(input.routeStopIds, quoteData ?? {
      pickupLatitude: null, pickupLongitude: null, dropoffLatitude: null, dropoffLongitude: null,
    }, (env as unknown as Record<string, unknown>).ROUTE_STOPS === "1")));
    // Adjust the server-quoted combined fare once in satang, before every discount.
    const cancellationSettings = cancellationConfig(env as unknown as Record<string, unknown>);
    let cancellationOption;
    try {
      cancellationOption = resolveCancellationOption(input.cancellationOption, cancellationSettings, (serviceStartMs(input.pickupDate,input.pickupTime)-Date.now())/3600000, input.paymentMethod);
    } catch {
      return NextResponse.json({code:"INVALID_CANCELLATION_OPTION",error:"Choose an available cancellation option.",field:"cancellationOption"},{status:400});
    }
    if (cancellationSettings.enabled) total = cancellationFareMinor(toSatang(total),cancellationOption,cancellationSettings)/100;
    // Promo code: checked here against the real quote price; the browser's
    // preview is never trusted.
    const account = await customerFromRequest(request);
    // Storefront QR booking: attribute via explicit store:<slug> source OR 30-day wd_store cookie.
    // An explicit user-entered promo/partner code overrides a passive wd_store cookie; explicit storefront links always keep storefront pricing.
    const skipPassiveStorefront = shouldSkipPassiveStorefront(explicitStoreSlug, input.promoCode);
    const resolvedStoreSlug = explicitStoreSlug ?? (skipPassiveStorefront ? null : storeFromRequest(request));
    const storefront =
      resolvedStoreSlug && explicitCashStorefront?.slug === resolvedStoreSlug
        ? explicitCashStorefront
        : resolvedStoreSlug
          ? await storefrontBySlug(resolvedStoreSlug)
          : null;
    if (explicitStoreSlug && !storefront) input.source = undefined;
    if (storefront) {
      input.source = storeSource(storefront.slug);
      input.promoCode = undefined;
    }
    let storeApplied: { fare: number; percent: number; discount: number } | null = null;
    if (storefront) {
      const discount = storeDiscount(total, storefront.discountPercent);
      storeApplied = { fare: total, percent: storefront.discountPercent, discount };
      total -= discount;
    }
    // Affiliate or Partner Hub attribution: explicit code gives the partner's discount; passive ?ref= cookie
    // credits the partner without stacking onto storefront bookings, explicit promo codes, or self-referrals.
    // Partners with `auto_apply_discount` enabled also auto-apply their discount on passive ?ref= links when no explicit promo code is present.
    let affiliate: Affiliate | null = null;
    let affiliateVia: "link" | "code" = "link";
    let affiliateDiscountThb = 0;
    let hubPartner: ApprovedPartnerAttribution | null = null;
    let hubPartnerVia: "portal" | "code" = "portal";
    let hubPartnerDiscountThb = 0;
    const accountEmail = account?.customer.email ?? null;
    if (!storefront) {
      const hasExplicitPromoCode = Boolean(input.promoCode?.trim());
      const byAffiliateCode = input.promoCode ? await affiliateByCode(input.promoCode) : null;
      const byHubCode = !byAffiliateCode && input.promoCode ? await approvedPartnerByReferralCode(input.promoCode) : null;
      if (byAffiliateCode) {
        affiliate = byAffiliateCode;
        affiliateVia = "code";
        input.promoCode = undefined;
      } else if (byHubCode) {
        hubPartner = byHubCode;
        hubPartnerVia = "code";
        input.promoCode = undefined;
      } else {
        const refSlug = refFromRequest(request);
        if (refSlug) {
          affiliate = await affiliateBySlug(refSlug);
          if (!affiliate) {
            hubPartner = await approvedPartnerByRef(refSlug);
            hubPartnerVia = "portal";
          }
        }
      }
      if (affiliate && isSelfReferral(affiliate, input.customerEmail, input.customerPhone, accountEmail)) {
        if (affiliateVia === "code") {
          return NextResponse.json({ code: "PROMO_INVALID", error: "Partner codes can't be used on your own bookings.", field: "promoCode" }, { status: 409 });
        }
        affiliate = null;
      }
      if (hubPartner && isPartnerSelfReferral(hubPartner, input.customerEmail, input.customerPhone, accountEmail)) {
        if (hubPartnerVia === "code") {
          return NextResponse.json({ code: "PROMO_INVALID", error: "Partner codes can't be used on your own bookings.", field: "promoCode" }, { status: 409 });
        }
        hubPartner = null;
      }
      if (
        affiliate &&
        (affiliateVia === "code" ||
          shouldAutoApplyLinkDiscount({
            hasExplicitPromoCode,
            autoApplyDiscount: affiliate.auto_apply_discount,
            discountPercent: affiliate.discount_percent,
          }))
      ) {
        affiliateDiscountThb = affiliateDiscount(total, affiliate.discount_percent);
        total -= affiliateDiscountThb;
      } else if (
        hubPartner &&
        (hubPartnerVia === "code" ||
          shouldAutoApplyLinkDiscount({
            hasExplicitPromoCode,
            autoApplyDiscount: hubPartner.autoApplyDiscount,
            discountPercent: hubPartner.discountPercent,
          }))
      ) {
        hubPartnerDiscountThb = affiliateDiscount(total, hubPartner.discountPercent);
        total -= hubPartnerDiscountThb;
      }
    }
    let promoApplied: { promoId: string; code: string; originalTotal: number; discount: number } | null = null;
    if (input.promoCode) {
      const result = await checkPromo({
        code: normalizeCode(input.promoCode),
        total,
        serviceType: input.serviceType === "hourly" ? "hourly" : "transfer",
        returnTrip: Boolean(input.returnFareQuoteId),
        vehicle: input.vehicle,
        email: input.customerEmail,
        phone: input.customerPhone,
        customerId: account?.customer.id ?? null,
        airportTrip: isAirportPickup(input.pickup) || isAirportPickup(input.dropoff),
      });
      if (!result.ok || !result.promo)
        return NextResponse.json(
          { code: "PROMO_INVALID", error: result.ok ? "This promo code isn't valid." : result.reason, field: "promoCode" },
          { status: 409 },
        );
      promoApplied = { promoId: result.promo.id, code: result.promo.code, originalTotal: total, discount: result.discount };
      total = result.finalTotal;
      // Do not stack a passive ?ref= link commission with a FRIEND... member referral reward.
      if (shouldDropPassiveLinkForReferral(promoApplied.promoId, affiliate ? affiliateVia : null)) {
        affiliate = null;
      }
      if (shouldDropPassiveLinkForReferral(promoApplied.promoId, hubPartner && hubPartnerVia === "portal" ? "link" : null)) {
        hubPartner = null;
      }
    }
    // Member tier discount: automatic for signed-in members, taken from the fare
    // left after any promo code (so both apply).
    let memberApplied: { tier: string; percent: number; discount: number } | null = null;
    let memberTier: Tier | null = null;
    if (account && !storefront) {
      const { tier } = await memberTierStatus(account.customer.id).catch(() => ({ tier: TIERS[0] }));
      memberTier = tier;
      const amount = tierDiscount(tier, total);
      if (amount > 0) { memberApplied = { tier: tier.id, percent: tier.percent, discount: amount }; total -= amount; }
    }
    // Add-ons are charged on top of the fare and are not discounted by promo codes.
    // Diamond and Platinum members get some add-ons free.
    // Then one child-seat / exchange-stop gift voucher each, if the member has them.
    const gifts = account ? await listMemberGifts(account.customer.id).catch(() => []) : [];
    const voucher = (id: string) => gifts.find((g) => g.giftId === id && g.status === "available") ?? null;
    const freeAddons = freeAddonsWithGifts(tierFreeAddons(memberTier, input.childSeats, input.exchangeStop), input.childSeats, input.exchangeStop, { childSeat: Boolean(voucher("child_seat")), exchangeStop: Boolean(voucher("exchange_stop")) });
    // Ferry & hotel transfer: only on Koh Kood / Koh Mak transfers, checked against the quoted route.
    let ferryPeople = 0;
    if (input.ferryHotelPeople > 0) {
      const offered = input.serviceType !== "hourly" && quoteData && quoteData.pickupLatitude != null && quoteData.pickupLongitude != null && quoteData.dropoffLatitude != null && quoteData.dropoffLongitude != null
        ? (await loadInclusions({ lat: quoteData.pickupLatitude, lng: quoteData.pickupLongitude }, { lat: quoteData.dropoffLatitude, lng: quoteData.dropoffLongitude })).hotelTransfer
        : false;
      if (!offered) return NextResponse.json({ code: "ADDON_UNAVAILABLE", error: "Ferry & Hotel transfer is only available to Koh Kood and Koh Mak.", field: "ferryHotel", retryable: false }, { status: 409 });
      ferryPeople = Math.min(input.ferryHotelPeople, input.passengers);
    }
    // Net vehicle fare after all discounts, strictly excluding add-ons, ferry pass-throughs, and route stops.
    const netVehicleFare = Math.max(0, total);
    total = (toSatang(total) + toSatang(addonsTotal(input.childSeats, input.exchangeStop, freeAddons, ferryPeople)) + stopTotalMinor(routeStops)) / 100;
    // Nothing to pay (e.g. a free transfer gift with no add-ons): no card payment needed.
    if (total <= 0) { total = 0; input.paymentMethod = "cash"; }
    const reference = await uniqueBookingReference();
    // Claim every gift this booking uses before saving it, so a second tab or device
    // can't use the same gift at the same time.
    const giftIds = [
      ...freeAddons.usedGifts.map((id) => voucher(id)?.id).filter((id): id is string => Boolean(id)),
      ...(promoApplied?.promoId.startsWith("gift:") ? [promoApplied.promoId.slice(5)] : []),
    ];
    for (const giftId of giftIds) {
      if (!(await claimGift(giftId, reference))) {
        await releaseGifts(reference);
        return NextResponse.json(
          { code: "GIFT_UNAVAILABLE", error: "One of your gifts was just used on another booking. Please check your price and try again.", field: "promoCode", retryable: true },
          { status: 409 },
        );
      }
    }
    const accessToken = recoveryToken;
    const now = new Date().toISOString();
    const bookingInsert = getDb()
      .insert(bookings)
      .values({
        reference,
        customerName: `${input.customerName.trim()} ${input.customerSurname.trim()}`,
        customerSurname: input.customerSurname.trim(),
        customerEmail: input.customerEmail.trim().toLowerCase(),
        customerPhone: input.customerPhone.trim(),
        pickup: hourlyData?.pickupText ?? quoteData?.pickupText ?? input.pickup.trim(),
        dropoff: input.serviceType === "hourly" ? hourlyData?.dropoffText ?? "Flexible itinerary — hourly service" : quoteData?.dropoffText ?? input.dropoff.trim(),
        pickupDate: input.pickupDate,
        pickupTime: input.pickupTime,
        passengers: input.passengers,
        luggage: input.luggage,
        flightNumber: input.flightNumber?.trim() || null,
        pickupSign: input.pickupSign?.trim() || null,
        pickupInstructions: input.pickupInstructions?.trim() || null,
        childSeats: input.childSeats,
        oversizedLuggage: input.oversizedLuggage,
        specialRequests: bookingAddonRequests(input.exchangeStop, ferryPeople, input.specialRequests),
        vehicle: selected.name,
        paymentMethod: isOffline ? input.paymentMethod : "payso",
        total,
        status: "pending_payment",
        paymentStatus: input.paymentMethod === "cash" ? "cash_due" : "pending",
        paymentStatusUpdatedAt: now,
        reconciliationStatus: isOffline ? "not_required" : "pending",
        checkoutAttemptHash: attemptHash,
        checkoutPayloadHash: payloadHash,
        termsAcceptedAt: now,
        policyVersion: POLICY_VERSION,
        accessTokenHash: await sha256(accessToken),
        emailStatus: "pending",
        createdAt: now,
        updatedAt: now,
        fareQuoteId: quoteData?.id,
        returnFareQuoteId: returnData?.id,
        returnPickup: returnData?.pickupText,
        returnDropoff: returnData?.dropoffText,
        returnDate: returnData ? input.returnDate : null,
        returnTime: returnData ? input.returnTime : null,
        outboundTotal: quoteData?.total,
        returnTotal: returnData?.total,
        returnDistanceMeters: returnData?.distanceMeters,
        returnDurationSeconds: returnData?.durationSeconds,
        returnRoutePolyline: returnData?.routePolyline,
        pricingArea: hourlyData?.areaName ?? quoteData?.areaName,
        routeDistanceMeters: hourlyData?.routeDistanceMeters ?? quoteData?.distanceMeters,
        routeDurationSeconds: hourlyData?.routeDurationSeconds ?? (quoteData ? quoteData.durationSeconds + stopDurationMinutes(routeStops) * 60 : undefined),
        expectedRoutePolyline: hourlyData?.routePolyline ?? quoteData?.routePolyline,
        pickupLatitude: hourlyData?.pickupLatitude ?? quoteData?.pickupLatitude,
        pickupLongitude: hourlyData?.pickupLongitude ?? quoteData?.pickupLongitude,
        dropoffLatitude: hourlyData?.dropoffLatitude ?? quoteData?.dropoffLatitude,
        dropoffLongitude: hourlyData?.dropoffLongitude ?? quoteData?.dropoffLongitude,
        basePrice: hourlyData?.basePrice ?? quoteData?.basePrice,
        distanceSurcharge: quoteData?.distanceSurcharge,
        pricingVersion: hourlyData?.pricingVersion ?? quoteData?.pricingVersion,
        serviceType: input.serviceType === "hourly" ? "hourly" : "transfer",
        bookedHours: hourlyData?.bookedHours,
        scheduledEndAt: hourlyData ? new Date(new Date(`${input.pickupDate}T${input.pickupTime}:00+07:00`).getTime()+hourlyData.bookedHours*3600000).toISOString() : null,
        hourlyQuoteId: hourlyData?.id,
        includedDistanceMeters: hourlyData?.includedDistanceMeters,
        extraHourRate: hourlyData?.extraHourRate,
        extraDistanceRate: hourlyData?.extraDistanceRate,
      }).toSQL();
    // Everything the booking's price and commissions depend on is saved with it, in one batch: the promo use
    // (re-checked against the code's limits inside the write), the store's or partner's commission, the friend
    // invite and where the booking came from. If any of them fails, the booking is not saved either.
    const statement = (query: { toSQL(): { sql: string; params: unknown[] } }) => { const q = query.toSQL(); return (env.DB as SecurityDatabase).prepare(q.sql).bind(...q.params); };
    const related = [];
    // Order matters: promo_redemptions and booking_sources keep one row per booking, the first one written.
    if (promoApplied) related.push(promoRedemptionStatement({
      promoId: promoApplied.promoId, code: promoApplied.code, bookingReference: reference,
      customerEmail: input.customerEmail.trim().toLowerCase(), customerPhone: normalizePhone(input.customerPhone), customerId: account?.customer.id ?? null,
      originalTotal: promoApplied.originalTotal, discount: promoApplied.discount, finalTotal: total, createdAt: now,
    }));
    if (input.source) related.push(statement(getDb().insert(bookingSources).values({ bookingReference: reference, source: input.source, createdAt: now }).onConflictDoNothing()));
    if (storefront && storeApplied) {
      const commission = storeCommission(storeApplied.fare - storeApplied.discount, storefront.commissionPercent);
      related.push(statement(getDb().insert(bookingStorefronts).values({
        bookingReference: reference, storefrontId: storefront.id,
        fareBeforeDiscount: storeApplied.fare, discountPercent: storeApplied.percent, discount: storeApplied.discount,
        commissionPercent: storefront.commissionPercent, commission,
        cashAtStore: input.paymentMethod === "cash", createdAt: now,
      }).onConflictDoNothing()));
      related.push(await storefrontTransactionStatement({
        bookingReference: reference,
        storefrontId: storefront.id,
        storefrontSlug: storefront.slug,
        customerName: `${input.customerName.trim()} ${input.customerSurname.trim()}`,
        customerEmail: input.customerEmail.trim().toLowerCase(),
        customerPhone: input.customerPhone.trim(),
        serviceType: input.serviceType === "hourly" ? "hourly" : "transfer",
        vehicle: selected.name,
        pickup: hourlyData?.pickupText ?? quoteData?.pickupText ?? input.pickup.trim(),
        dropoff: input.serviceType === "hourly" ? hourlyData?.dropoffText ?? "Flexible itinerary — hourly service" : quoteData?.dropoffText ?? input.dropoff.trim(),
        pickupDate: input.pickupDate,
        pickupTime: input.pickupTime,
        fareBeforeDiscount: storeApplied.fare,
        discountPercent: storeApplied.percent,
        discount: storeApplied.discount,
        totalPaid: total,
        commissionPercent: storefront.commissionPercent,
        commission,
        paymentMethod: isOffline ? input.paymentMethod : "payso",
        paymentStatus: input.paymentMethod === "cash" ? "cash_at_store" : "pending",
        paidAt: null,
        createdAt: now,
      }));
      if (storeApplied.discount > 0) related.push(promoRedemptionStatement({
        promoId: "storefront", code: `${storefront.name} special price`, bookingReference: reference, customerEmail: input.customerEmail, customerPhone: input.customerPhone,
        originalTotal: storeApplied.fare, discount: storeApplied.discount, finalTotal: storeApplied.fare - storeApplied.discount, createdAt: now,
      }));
    }
    // Friend invite: remembered so the member gets their thank-you coupon once this ride is completed.
    if (promoApplied?.promoId.startsWith("referral:")) related.push(await referralUseStatement(reference, promoApplied.promoId.slice(9), input.customerEmail, input.customerPhone));
    const cookieRefSlug = refFromRequest(request);
    const cookieSubId = subIdFromRequest(request);
    const affiliateSubId =
      affiliate && (affiliateVia === "link" || cookieRefSlug === affiliate.slug) ? cookieSubId : null;
    const hubPartnerSubId =
      hubPartner &&
      (hubPartnerVia === "portal" ||
        (cookieRefSlug && normalizeRefKey(cookieRefSlug) === normalizeRefKey(hubPartner.referralCode)))
        ? cookieSubId
        : null;
    let estimatedPartnerCommissionThb = 0;
    if (affiliate) {
      // Commission strictly on net vehicle fare (after discounts, excluding add-ons, ferry pass-throughs, and route stops).
      const rate = effectiveRate(affiliate, await completedRides(affiliate.id).catch(() => 0));
      estimatedPartnerCommissionThb = affiliateCommission(netVehicleFare, rate);
      related.push(await affiliateLinkStatement({ reference, affiliate, via: affiliateVia, fare: netVehicleFare + affiliateDiscountThb, discount: affiliateDiscountThb, subId: affiliateSubId }));
      related.push(statement(getDb().insert(bookingSources).values({ bookingReference: reference, source: `aff:${affiliate.slug}`, createdAt: now }).onConflictDoNothing()));
      if (affiliateDiscountThb > 0) related.push(promoRedemptionStatement({
        promoId: "affiliate", code: affiliate.code, bookingReference: reference, customerEmail: input.customerEmail, customerPhone: input.customerPhone,
        originalTotal: netVehicleFare + affiliateDiscountThb, discount: affiliateDiscountThb, finalTotal: netVehicleFare, createdAt: now,
      }));
    } else if (hubPartner) {
      // Approved Partner Hub attribution (code or passive ?ref=), persisted atomically into partner_bookings on net vehicle fare.
      estimatedPartnerCommissionThb = affiliateCommission(netVehicleFare, hubPartner.commissionPercent);
      related.push(await partnerBookingStatement({ reference, partner: hubPartner, via: hubPartnerVia, netVehicleFareThb: netVehicleFare, subId: hubPartnerSubId }));
      related.push(statement(getDb().insert(bookingSources).values({ bookingReference: reference, source: `partner:${hubPartner.id}`, createdAt: now }).onConflictDoNothing()));
      if (hubPartnerDiscountThb > 0) related.push(promoRedemptionStatement({
        promoId: "partner_hub", code: hubPartner.referralCode, bookingReference: reference, customerEmail: input.customerEmail, customerPhone: input.customerPhone,
        originalTotal: netVehicleFare + hubPartnerDiscountThb, discount: hubPartnerDiscountThb, finalTotal: netVehicleFare, createdAt: now,
      }));
    }
    try { await insertBookingWithRouteStops(bookingInsert, reference, routeStops, related as SecurityStatement[]); }
    catch (error) {
      if (!PROMO_LIMIT_ERROR.test(String((error as Error)?.message))) throw error;
      // Another checkout took the code's last use (overall or for this customer) since it was checked: nothing was saved.
      await releaseGifts(reference);
      return NextResponse.json({ code: "PROMO_INVALID", error: "This promo code has just been fully used. Please check your price and try again.", field: "promoCode", retryable: true }, { status: 409 });
    }
    const routePickup = hourlyData?.pickupText ?? quoteData?.pickupText ?? input.pickup.trim();
    const routeDropoff = input.serviceType === "hourly" ? hourlyData?.dropoffText ?? "Flexible itinerary — hourly service" : quoteData?.dropoffText ?? input.dropoff.trim();
    if (affiliate) {
      await sendPartnerBookingAttributedEmail({
        email: affiliate.email,
        partnerName: affiliate.name,
        partnerId: affiliate.id,
        linkVersion: affiliate.link_version ?? 0,
        reference,
        pickup: routePickup,
        dropoff: routeDropoff,
        pickupDate: input.pickupDate,
        estimatedCommissionThb: estimatedPartnerCommissionThb,
        via: affiliateVia,
        subId: affiliateSubId,
      }).catch(() => undefined);
      const postbackJob = notifyAffiliatePostbackForBooking(reference, "booking_created").catch(() => undefined);
      const ctx = getRequestExecutionContext();
      if (ctx) ctx.waitUntil(postbackJob);
      else await postbackJob;
    } else if (hubPartner) {
      await sendPartnerBookingAttributedEmail({
        email: hubPartner.email,
        partnerName: hubPartner.businessName,
        reference,
        pickup: routePickup,
        dropoff: routeDropoff,
        pickupDate: input.pickupDate,
        estimatedCommissionThb: estimatedPartnerCommissionThb,
        via: hubPartnerVia === "code" ? "code" : "link",
        subId: hubPartnerSubId,
      }).catch(() => undefined);
    }
    await saveAcceptedPolicy(reference,now,cancellationOption,cancellationSettings);
    // Copies of the booking emails: an address the customer typed, and the signed-in
    // booker when the ride is for someone else.
    const leadEmail = input.customerEmail.trim().toLowerCase();
    const contacts = new Map<string, "booker" | "copy">();
    if (input.copyEmail && input.copyEmail.toLowerCase() !== leadEmail) contacts.set(input.copyEmail.toLowerCase(), "copy");
    if (account && account.customer.email.toLowerCase() !== leadEmail) contacts.set(account.customer.email.toLowerCase(), "booker");
    if (contacts.size) await getDb().insert(bookingContacts).values([...contacts].map(([email, role]) => ({ id: crypto.randomUUID(), bookingReference: reference, email, role, createdAt: now }))).onConflictDoNothing().catch(() => undefined);
    if (input.taxInvoice) await getDb().insert(bookingTaxInvoices).values({
      id: crypto.randomUUID(),
      bookingReference: reference,
      name: input.taxInvoice.name,
      taxId: await sealPii(input.taxInvoice.taxId, PII_COLUMNS.taxInvoiceTaxId),
      branch: input.taxInvoice.branch || "Head office",
      address: input.taxInvoice.address,
      createdAt: now,
    }).onConflictDoNothing();
    // "Save to my account": keep these billing details for next time (once per tax ID + name).
    if (input.taxInvoice && input.saveBilling && account) {
      const tax = input.taxInvoice;
      // Tax IDs may be encrypted (random per value), so compare the customer's profiles after opening them.
      const saved = await billingProfilesFor(account.customer.id).catch(() => null);
      const existing = saved?.some((p) => p.taxId === tax.taxId && p.name === tax.name);
      if (saved && !existing) await getDb().insert(customerBillingProfiles).values({ id: crypto.randomUUID(), customerId: account.customer.id, ...(await storedBillingProfile({ name: tax.name, taxId: tax.taxId, branch: tax.branch || "Head office", address: tax.address })), createdAt: now, updatedAt: now }).catch(() => undefined);
    }
    if (freeAddons.childSeats > 0 || freeAddons.exchangeStop) await getDb().insert(bookingFreeAddons).values({ bookingReference: reference, tier: `${memberTier?.id ?? "bronze"}${freeAddons.usedGifts.length ? "+gift" : ""}`, childSeats: freeAddons.childSeats, exchangeStop: freeAddons.exchangeStop, createdAt: now }).onConflictDoNothing();
    if (memberApplied && account) await getDb().insert(bookingMemberDiscounts).values({ bookingReference: reference, customerId: account.customer.id, ...memberApplied, createdAt: now }).onConflictDoNothing();
    // Bookings made while signed in are linked to the customer's account,
    // even when booked for someone else's email.
    if (account) await getDb().insert(customerBookingLinks).values({ bookingReference: reference, customerId: account.customer.id, createdAt: now }).onConflictDoNothing();
    await getDb().insert(bookingPayments).values({
      id: `primary:${reference}`,
      bookingReference: reference,
      provider: isOffline ? "cash" : "payso",
      status: input.paymentMethod === "cash" ? "cash_due" : "pending",
      providerStatus: input.paymentMethod === "cash" ? "cash_due" : "pending",
      amountExpected: total,
      amountExpectedMinor: toSatang(total),
      amountPaidMinor: 0,
      reconciliationStatus: isOffline ? "not_required" : "pending",
      createdAt: now,
      updatedAt: now,
    }).onConflictDoNothing();
    await observeFunnelBooking(request, input.funnelId, reference, input.serviceType);
    if (isOffline) {
      await paymentProviderFor("cash").createPayment({
        reference,
        accessToken,
        customerEmail: input.customerEmail.trim().toLowerCase(),
        vehicle: input.vehicle,
        origin: safeOrigin(request),
        total,
        idempotencyKey: attemptHash,
      });
      const [offlineBooking] = await getDb()
        .select()
        .from(bookings)
        .where(eq(bookings.reference, reference))
        .limit(1);
      await getDb()
        .insert(bookingEvents)
        .values({
          bookingReference: reference,
          eventType: input.paymentMethod === "cash" ? "cash_booking_created" : "transfer_booking_created",
          providerEventId: `${input.paymentMethod}:${reference}`,
          createdAt: now,
        });
      await fulfillBooking(offlineBooking);
      return NextResponse.json({
        checkoutUrl: `${safeOrigin(request)}/booking/confirmation/${reference}?token=${accessToken}`,
        reference,
      });
    }
    const [payBooking]=await getDb().select().from(bookings).where(eq(bookings.reference,reference)).limit(1);
    if(!await validBookingQuotes(payBooking)) return NextResponse.json({code:"QUOTE_EXPIRED",error:"Your route quote expired or pricing changed. Search again.",retryable:true},{status:409});
    const session = await paymentProviderFor("payso").createPayment({
      reference,
      accessToken,
      customerEmail: input.customerEmail.trim().toLowerCase(),
      vehicle: input.vehicle,
      origin: safeOrigin(request),
      total,
      idempotencyKey: attemptHash,
    });
    if (!session.sessionId || !session.checkoutUrl) throw new Error("PROVIDER_SESSION_INVALID");
    await getDb()
      .update(bookings)
      .set({
        checkoutSessionId: session.sessionId,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(bookings.reference, reference));
    await getDb().update(bookingPayments).set({ providerSessionId: session.sessionId, updatedAt: new Date().toISOString() }).where(eq(bookingPayments.id, `primary:${reference}`));
    await getDb()
      .insert(bookingEvents)
      .values({
        bookingReference: reference,
        eventType: "checkout_created",
        providerEventId: `checkout:${session.sessionId}`,
        createdAt: new Date().toISOString(),
      });
    return NextResponse.json({ checkoutUrl: session.checkoutUrl, reference });
  } catch (error) {
    if (error instanceof RouteStopSelectionError) return NextResponse.json({ code: error.message, error: "Your selected sightseeing stops are unavailable. Please review your journey.", field: "routeStopIds", retryable: true }, { status: 409 });
    logOperationalError("checkout.creation_failed", requestId, error, {
      hasAttempt: Boolean(attemptHash),
    });
    if (attemptHash && payloadHash && recoveryToken) {
      const [concurrentAttempt] = await getDb()
        .select()
        .from(bookings)
        .where(eq(bookings.checkoutAttemptHash, attemptHash))
        .limit(1)
        .catch(() => []);
      if (concurrentAttempt?.checkoutPayloadHash === payloadHash) {
        try {
          return await existingCheckoutResponse(request, concurrentAttempt, recoveryToken, checkoutInput);
        } catch (recoveryError) {
          logOperationalError("checkout.recovery_failed", requestId, recoveryError);
        }
      }
    }
    const message =
      error instanceof Error && error.message === "CHECKOUT_SECURITY_NOT_CONFIGURED"
        ? "Secure checkout is temporarily unavailable."
        : "Payment checkout could not start. Please try again.";
    return NextResponse.json(
      { code: "CHECKOUT_UNAVAILABLE", error: message, retryable: true, requestId },
      { status: 503, headers: monitoredHeaders(requestId, startedAt) },
    );
  }
}
