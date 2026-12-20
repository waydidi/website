"use client";
import { resolveGooglePlaceId } from "@/lib/google-places";
import { parseMcpPrefill } from "@/lib/mcp/booking-link";
import { bindFunnelCheckout, bookingFunnelId, useBookingFunnel } from "@/lib/booking-funnel-client";
import dynamic from "next/dynamic";

import { addonsTotal, CHILD_SEAT_THB, EXCHANGE_STOP_THB, FERRY_HOTEL_THB } from "@/lib/addons";
import { TIERS, tierDiscount, tierFreeAddons, type Tier } from "@/lib/member-tier-rules";
import { freeAddonsWithGifts } from "@/lib/gift-rules";
import { isAirportPickup } from "@/lib/waiting-policy";
import { routePrefillKey } from "@/lib/route-prefill";
import { earliestBangkokPickup } from "@/lib/booking-time";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  Loader2,
  Luggage,
  MapPin,
  Minus,
  Plus,
  Printer,
  RefreshCw,
  ShieldCheck,
  Users,
  WifiOff,
  X,
  Wallet,
  Gift,
  CalendarCheck,
  MessageCircle,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { FormEvent, type MouseEvent as ReactMouseEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { WaydidiLogo } from "@/components/waydidi-logo";
import { triggerPageLoading } from "@/components/page-transition-loader";
import { SkeletonReveal, VehicleResultsSkeleton } from "@/components/ui/skeleton-reveal";
import {
  GoogleRoutePicker,
  type RouteInfo,
} from "@/components/google-route-picker";
import { validateBookingReview, type ReviewFieldErrors } from "@/lib/booking-review";
import {
  CLIENT_VEHICLE_CAPACITY as VEHICLES,
  smallestFittingClientVehicle as smallestFittingVehicle,
  clientVehicleFits as vehicleFits,
  type ClientVehicleId as VehicleId,
} from "@/lib/vehicle-catalog";
import { cancellationConfig, cancellationFareMinor, displayCancellationOption, type CancellationConfig, type CancellationOption } from "@/lib/cancellation-options";
import { recommendVehicles } from "@/lib/vehicle-recommendation";
import { RouteStopChoice } from "./route-stop-choice";
import { selectedRouteStopIds, toggleRouteStop, type RouteStopCard, type RouteStopSelection } from "@/lib/route-stop-selection";
import { DateTimePicker } from "./date-time-picker";
import { DurationPicker } from "./duration-picker";
import { transferVehicleListed } from "@/lib/vehicle-routes";
import { isRideId, parseRideSearch, rideSearchKey, rideUrl, type RideSearch } from "@/lib/ride-search-rules";
import { HeroServiceTabs } from "./hero-service-tabs";
const shortPlaceName = (v: string) => v.split(",")[0]?.trim() || v;
import { HOURLY_AREAS, type HourlyArea } from "@/lib/hourly-areas-data";
import { hourlyCityAt, HOURLY_VEHICLES } from "@/lib/hourly-policy";
import { cityOfText } from "@/lib/hourly-area-match";
import { decodePolyline } from "@/lib/polyline";
import { BookingStepHeader } from "./booking-step-header";
import { AccountGateStep } from "./account-gate-step";
import { isStagingOnlyBuild } from "@/lib/staging-only";
import { DelegatedBookingFields } from "./delegated-booking-fields";
import { BankTransferPanel } from "@/components/booking/bank-transfer-panel";
import { buildWhatsAppCheckoutUrl } from "@/lib/whatsapp-checkout";
import {
  DEFAULT_CHAUFFEUR_PREFERENCES,
  DEFAULT_DELEGATED_BOOKING,
  composeSpecialRequestsWithMeta,
  validateDelegatedBooking,
  type DelegatedBookingDetails,
  type DelegatedFieldErrors,
} from "@/lib/chauffeur-preferences";

// Lazy-load post-search and secondary workflow bundles so the homepage hero hydrates faster.
const BookingResultsMap = dynamic(
  () => import("@/components/booking-results-map").then((mod) => mod.BookingResultsMap),
  {
    loading: () => (
      <div className="mx-auto max-w-[1140px] px-4 py-6">
        <VehicleResultsSkeleton count={4} />
      </div>
    ),
  },
);
const VehicleOption = dynamic(
  () => import("@/components/booking-results-map").then((mod) => mod.VehicleOption),
);
const CheckoutSummary = dynamic(
  () => import("./checkout-summary").then((mod) => mod.CheckoutSummary),
);
const MultiCityForm = dynamic(
  () => import("./multi-city-form").then((mod) => mod.MultiCityForm),
);
const HourlyAreaMap = dynamic(
  () => import("./hourly-area-map").then((mod) => mod.HourlyAreaMap),
);
const BookingDetailsStep = dynamic(
  () => import("./booking-details-step").then((mod) => mod.BookingDetailsStep),
);
import { SiteHeader } from "@/components/site-header";
import { PartnerLandingBanner, type ActivePartnerInfo } from "@/components/partner-landing-banner";
import { StorefrontCobrandLockup, storeSource } from "@/components/storefront-cobrand-lockup";
import type { PublicStorefrontBranding } from "@/lib/storefront";
import { useCurrency } from "@/components/use-currency";
import { inclusionLines, type Inclusions } from "@/lib/route-inclusions";
import { formatTimeLabel } from "./dates";
import { formatDate, translate, type Locale, type MessageKey, type Messages } from "@/lib/i18n";
import enMessages from "@/messages/en.json";
import { I18nProvider, useI18n } from "@/components/i18n-provider";
import { fullName } from "@/lib/person-name";

type Stage = "search" | "account" | "vehicle" | "details" | "payment" | "review" | "confirmation";

function normalizeRestoredStage(raw: unknown): Exclude<Stage, "confirmation"> {
  if (raw === "flight") return "details";
  if (raw === "account") return isStagingOnlyBuild() ? "account" : "vehicle";
  if (raw === "vehicle" || raw === "details" || raw === "payment" || raw === "review") return raw;
  return "search";
}
type ServiceType = "transfer" | "hourly";
export type Booking = {
  pickup: string;
  dropoff: string;
  date: string;
  time: string;
  passengers: number;
  luggage: number;
  name: string;
  surname: string;
  email: string;
  phone: string;
  flightNumber: string;
  pickupSign: string;
  pickupInstructions: string;
  childSeats: number;
  oversizedLuggage: boolean;
  specialRequests: string;
  termsAccepted: boolean;
  bookedHours: number;
  // Tax invoice request (optional; older saved drafts may not have these).
  taxInvoice?: boolean;
  taxName?: string;
  taxId?: string;
  taxBranch?: string;
  taxAddress?: string;
  // Someone else who should also get the booking emails.
  copyEmail?: string;
};
type FareQuote = {
  quoteId: string;
  area: { id: string; name: string; color: string; pricingType: string };
  distanceMeters: number;
  durationSeconds: number;
  averageDurationMinutes?: number;
  encodedPolyline?: string;
  pickup?: { latitude: number; longitude: number };
  dropoff?: { latitude: number; longitude: number };
  path?: [number, number][];
  inclusions?: Inclusions;
  prices: Record<
    string,
    { total: number; basePrice: number; distanceSurcharge: number }
  >;
  expiresAt: string;
};
type HourlyQuote = {
  quoteId: string;
  area: { id: string; name: string; color: string };
  bookedHours: number;
  prices: Record<string, { total:number;basePrice:number;includedDistanceMeters:number;extraHourRate:number;extraDistanceRate:number }>;
  expiresAt: string;
  pickup?: { lat: number; lng: number; text: string };
  dropoff?: { lat: number; lng: number; text: string } | null;
  cityToCity?: boolean;
  serviceArea?: string;
  distanceMeters?: number | null;
  averageDurationMinutes?: number | null;
};
type QuoteSummary = {
  routeStopsTotalMinor?: number;
  currency: "THB";
  outbound: QuoteJourney;
  return: QuoteJourney | null;
  prices: Record<string, { outbound: number; return: number; total: number }>;
};
type QuoteJourney = {
  quoteId: string;
  pickup: string;
  dropoff: string;
  departureDate: string | null;
  departureTime: string | null;
  timezone: string;
  distanceMeters: number;
  durationSeconds: number;
};

type CheckoutPaymentChoice = "wise" | "revolut" | "thai_bank" | "cash";

const CHECKOUT_PAYMENT_CHOICES: {
  id: CheckoutPaymentChoice;
  title: string;
  subtitle: string;
  summaryLabel: string;
  helperNote: string;
  railNote?: string;
}[] = [
  {
    id: "wise",
    title: "Wise",
    subtitle: "International transfer in your currency with low fees",
    summaryLabel: "Wise (via WhatsApp)",
    helperNote:
      "Clicking checkout saves your pending booking and opens WhatsApp with all your booking details pre-filled so the Waydidi team can share Wise payment instructions and confirm your ride.",
    railNote: "Preferred bank transfer: Wise.",
  },
  {
    id: "revolut",
    title: "Revolut",
    subtitle: "Fast transfer via Revolut app",
    summaryLabel: "Revolut (via WhatsApp)",
    helperNote:
      "Clicking checkout saves your pending booking and opens WhatsApp with all your booking details pre-filled so the Waydidi team can share Revolut payment instructions and confirm your ride.",
    railNote: "Preferred bank transfer: Revolut.",
  },
  {
    id: "thai_bank",
    title: "Thai bank transfer / PromptPay",
    subtitle: "Local Thai bank or PromptPay QR transfer",
    summaryLabel: "Thai bank / PromptPay",
    helperNote:
      "Transfer via Thai bank or PromptPay using the Krung Thai Bank details below and attach your payment slip picture before checkout. Your booking will stay pending until the Waydidi team confirms your payment.",
    railNote: "Preferred bank transfer: Thai bank / PromptPay.",
  },
  {
    id: "cash",
    title: "Pay in cash",
    subtitle: "Pay in Thai baht at pickup — no prepayment",
    summaryLabel: "Pay in cash",
    helperNote:
      "Your booking is confirmed immediately. Pay your driver in Thai baht (THB) at pickup.",
  },
];

function parseCheckoutPaymentChoice(raw: unknown): CheckoutPaymentChoice {
  if (raw === "wise" || raw === "revolut" || raw === "thai_bank" || raw === "cash") return raw;
  return "wise";
}

type BookingRecoveryDraft = {
  version: 1;
  savedAt: number;
  stage: Exclude<Stage, "confirmation">;
  serviceType: ServiceType;
  booking: Booking;
  vehicle: string;
  payment: CheckoutPaymentChoice | "card";
  routeInfo: RouteInfo | null;
  fareQuote: FareQuote | null;
  returnFareQuote: FareQuote | null;
  quoteSummary: QuoteSummary | null;
  hourlyQuote: HourlyQuote | null;
  pickupPlaceId: string;
  departureSelected: boolean;
  returnTrip: boolean;
  returnDate: string;
  returnTime: string;
  adultPassengers: number;
  childPassengers: number;
  extraBagSets: number;
  checkoutAttemptId: string;
  // Saved search behind /reservation?ride=… (older drafts may not have it).
  ride?: { id: string; key: string } | null;
  quoteRequest?: boolean;
  demoRoute?: boolean;
  delegatedBooking?: DelegatedBookingDetails;
};

const RECOVERY_DRAFT_KEY = "waydidi-booking-recovery-v1";

// The largest vehicle bounds the group: nothing carries more than this.
const MAX_GROUP_PASSENGERS = Math.max(...Object.values(VEHICLES).map((vehicle) => vehicle.passengers));
const MAX_GROUP_BAGS = Math.max(...Object.values(VEHICLES).map((vehicle) => vehicle.bags));
const RECOVERY_DRAFT_TTL = 2 * 60 * 60 * 1000;

const defaultPickupDate = new Date(Date.now() + 86_400_000).toLocaleDateString(
  "en-CA",
  { timeZone: "Asia/Bangkok" },
);

// Vehicle display metadata only — all fares come strictly from D1 API quotes.
const vehicles = [
  {
    id: "economy_sedan",
    name: "Economy sedan",
    tagline: "Affordable and practical",
    image: "/vehicle-economy-sedan.webp",
  },
  {
    id: "comfort_sedan",
    name: "Comfort",
    tagline: "Spacious executive sedan",
    image: "/vehicle-comfort-sedan.webp",
  },
  {
    id: "comfort_bmw",
    name: "Comfort BMW",
    tagline: "Premium sedan comfort",
    image: "/vehicle-comfort-bmw.webp",
  },
  {
    id: "comfort_suv",
    name: "SUV",
    tagline: "More room for every journey",
    popular: true,
    image: "/vehicle-comfort-suv.webp",
  },
  {
    id: "premium_minivan",
    name: "Minivan",
    tagline: "Comfort for larger groups",
    image: "/vehicle-premium-minivan.webp",
  },
  {
    id: "luxury_minivan",
    name: "Premium Minivan",
    tagline: "VIP luxury executive van",
    image: "/vehicle-luxury-minivan.webp",
  },
];

export function BookingFlow({
  children,
  locale = "en",
  messages = enMessages,
  hero,
  initialRoute,
  multiCity = false,
  storefront,
}: {
  children: ReactNode;
  /** Shows the Multi-city tab. The server reads MULTI_CITY_REQUESTS and passes it in. */
  multiCity?: boolean;
  initialRoute?: {pickup:string;dropoff:string};
  locale?: Locale;
  messages?: Messages;
  /** Active co-branded partner QR storefront branding, when visiting /s/[slug]. */
  storefront?: PublicStorefrontBranding | null;
  /** Compact photo hero with its own headline (destination pages). */
  hero?: { title: string; subtitle: string; image?: string; top?: ReactNode; /** The homepage hero's spacing above and below (city pages). */ homeSpacing?: boolean };
}) {
  const t = (key: MessageKey, vars?: Record<string, string | number>) => translate(messages, key, vars);
  const [stage, setStage] = useState<Stage>("search");
  // Lets the chat widget hide itself during the booking steps.
  useEffect(() => {
    document.documentElement.dataset.bookingStage = stage;
    window.dispatchEvent(new Event("waydidi:booking-stage"));
    return () => { delete document.documentElement.dataset.bookingStage; window.dispatchEvent(new Event("waydidi:booking-stage")); };
  }, [stage]);
  const [serviceType, setServiceType] = useState<ServiceType>("transfer");
  const [multiCityOpen, setMultiCityOpen] = useState(false);
  // Like Daytrip, multi-city is a mode of the search box with its own address: /?tripType=multiCity.
  const showMultiCity = (open: boolean) => {
    setMultiCityOpen(open);
    const url = new URL(window.location.href);
    if (open) url.searchParams.set("tripType", "multiCity"); else url.searchParams.delete("tripType");
    window.history.replaceState(window.history.state, "", url);
  };
  useEffect(() => {
    // The address is only readable after hydration. Only when the owner has multi-city switched on.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (multiCity && new URLSearchParams(window.location.search).get("tripType") === "multiCity") setMultiCityOpen(true);
  }, [multiCity]);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [departureSelected, setDepartureSelected] = useState(false);
  const [returnDateOpen, setReturnDateOpen] = useState(false);
  const [returnTrip, setReturnTrip] = useState(false);
  const [returnDate, setReturnDate] = useState(defaultPickupDate);
  const [returnTime, setReturnTime] = useState("17:00");
  const [adultPassengers, setAdultPassengers] = useState(2);
  const [childPassengers, setChildPassengers] = useState(0);
  const [extraBagSets, setExtraBagSets] = useState(0);
  const [exchangeStop, setExchangeStop] = useState(false);
  const [ferryHotelPick, setFerryHotel] = useState(0);
  const [booking, setBooking] = useState<Booking>({
    pickup: initialRoute?.pickup ?? "",
    dropoff: initialRoute?.dropoff ?? "",
    date: defaultPickupDate,
    time: "09:00",
    passengers: 2,
    luggage: 2,
    name: "",
    surname: "",
    email: "",
    phone: "",
    flightNumber: "",
    pickupSign: "",
    pickupInstructions: "",
    childSeats: 0,
    oversizedLuggage: false,
    specialRequests: "",
    termsAccepted: false,
    bookedHours: 4,
  });
  const [delegatedBooking, setDelegatedBooking] = useState<DelegatedBookingDetails>(
    DEFAULT_DELEGATED_BOOKING,
  );
  const [delegatedErrors, setDelegatedErrors] = useState<DelegatedFieldErrors>({});
  const [vehicle, setVehicle] = useState("economy_sedan");
  const [searchCycle, setSearchCycle] = useState(0);
  const { currency, money, thb } = useCurrency();
  const [paymentChoice, setPaymentChoice] = useState<CheckoutPaymentChoice>("wise");
  const [paymentSlipFile, setPaymentSlipFile] = useState<File | null>(null);
  const [checkoutStatus, setCheckoutStatus] = useState<"idle" | "confirming" | "uploading">("idle");
  const selectPaymentChoice = (next: CheckoutPaymentChoice) => {
    setPaymentChoice(next);
    if (next !== "thai_bank") setPaymentSlipFile(null);
  };
  const isWhatsAppPaymentChoice = paymentChoice === "wise" || paymentChoice === "revolut";
  const apiPaymentMethod: "transfer" | "cash" = paymentChoice === "cash" ? "cash" : "transfer";
  const selectedPaymentOption =
    CHECKOUT_PAYMENT_CHOICES.find((opt) => opt.id === paymentChoice) ?? CHECKOUT_PAYMENT_CHOICES[0];
  const [cancellationSettings,setCancellationSettings] = useState<CancellationConfig>(()=>cancellationConfig({}));
  const [cancellationOption,setCancellationOption] = useState<CancellationOption>("standard");
  useEffect(()=>{fetch("/api/booking/cancellation-options",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(c=>{if(c) setCancellationSettings(c);}).catch(()=>undefined);},[]);
  // Cash never retains an online-only discounted policy.
  const cancellationNoticeHours = (Date.parse(`${booking.date}T${booking.time}:00+07:00`) - Date.now()) / 3600000;
  const effectiveCancellationOption = displayCancellationOption(cancellationOption,cancellationSettings,cancellationNoticeHours,apiPaymentMethod);
  const [routeInfo, setRouteInfo] = useState<RouteInfo | null>(null);
  const [fareQuote, setFareQuote] = useState<FareQuote | null>(null);
  const [returnFareQuote, setReturnFareQuote] = useState<FareQuote | null>(null);
  const [quoteSummary, setQuoteSummary] = useState<QuoteSummary | null>(null);
  const [hourlyQuote, setHourlyQuote] = useState<HourlyQuote | null>(null);
  const routeStopKey = JSON.stringify([serviceType, fareQuote?.quoteId, returnFareQuote?.quoteId, booking.pickup, booking.dropoff, booking.date, booking.time, returnTrip, returnDate, returnTime]);
  const [stopOffers, setStopOffers] = useState<{ key: string; offers: RouteStopCard[] }>({ key: "", offers: [] });
  const [stopSelection, setStopSelection] = useState<RouteStopSelection>({ key: "", ids: [] });
  const routeStopOffers = stopOffers.key === routeStopKey && serviceType === "transfer" ? stopOffers.offers : [];
  const routeStopIds = selectedRouteStopIds(stopSelection, routeStopKey).filter(id => routeStopOffers.some(offer => offer.id === id));
  const stopSummaryKey = JSON.stringify([routeStopKey, routeStopIds, effectiveCancellationOption, apiPaymentMethod]);
  const [stopSummary, setStopSummary] = useState<{ key: string; totalMinor: number; error: boolean }>({ key: "", totalMinor: 0, error: false });
  const routeStopsPending = routeStopIds.length > 0 && stopSummary.key !== stopSummaryKey;
  const routeStopsError = routeStopIds.length > 0 && stopSummary.key === stopSummaryKey && stopSummary.error;
  const routeStopsTotalMinor = routeStopIds.length > 0 && stopSummary.key === stopSummaryKey ? stopSummary.totalMinor : 0;
  useEffect(() => {
    if (serviceType !== "transfer" || !fareQuote) return;
    const controller = new AbortController();
    fetch("/api/booking/route-stops", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ quoteId: fareQuote.quoteId }), signal: controller.signal, cache: "no-store" })
      .then(response => response.ok ? response.json() : { offers: [] })
      .then((result: { offers: RouteStopCard[] }) => { if (!controller.signal.aborted) setStopOffers({ key: routeStopKey, offers: result.offers }); })
      .catch(() => { if (!controller.signal.aborted) setStopOffers({ key: routeStopKey, offers: [] }); });
    return () => controller.abort();
  }, [routeStopKey, serviceType, fareQuote]);
  useEffect(() => {
    if (!routeStopIds.length || !fareQuote) return;
    const controller = new AbortController();
    fetch("/api/booking/quote-summary", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ outboundQuoteId: fareQuote.quoteId, returnQuoteId: returnFareQuote?.quoteId, routeStopIds, cancellationOption: effectiveCancellationOption, paymentMethod: apiPaymentMethod }), signal: controller.signal, cache: "no-store" })
      .then(async response => {
        const quoteSummary = await response.json() as QuoteSummary;
        const totalMinor = quoteSummary?.routeStopsTotalMinor;
        if (!response.ok || !Number.isSafeInteger(totalMinor) || totalMinor! < 0) throw new Error("Stops unavailable");
        if (!controller.signal.aborted) setStopSummary({ key: stopSummaryKey, totalMinor: totalMinor!, error: false });
      }).catch(() => { if (!controller.signal.aborted) setStopSummary({ key: stopSummaryKey, totalMinor: 0, error: true }); });
    return () => controller.abort();
    // The serialized key includes the route, IDs, policy and payment method.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopSummaryKey]);
  useBookingFunnel(stage, serviceType, Boolean(serviceType === "transfer" ? fareQuote : hourlyQuote));
  const [pickupPlaceId, setPickupPlaceId] = useState("");
  // By the hour: the city the driver works in, and an optional drop-off.
  const [hourlyArea, setHourlyArea] = useState("");
  const [durationSelected, setDurationSelected] = useState(false);
  const [hourlyDropoffId, setHourlyDropoffId] = useState("");
  // The Transfer "To" address & Google Place ID, kept while the By the hour tab uses the field.
  const transferDropoff = useRef("");
  const transferDropoffPlaceId = useRef("");
  const lastQuotedRouteKeyRef = useRef("");
  const [hourlyAreaSlugs, setHourlyAreaSlugs] = useState<string[] | null>(null);
  useEffect(() => {
    fetch("/api/hourly-areas").then((r) => r.ok ? r.json() : null).then((o: { areas?: string[] } | null) => setHourlyAreaSlugs(o?.areas ?? [])).catch(() => setHourlyAreaSlugs([]));
  }, []);
  const hourlyAreas = useMemo(() => hourlyAreaSlugs ? hourlyAreaSlugs.map((slug) => HOURLY_AREAS.find((a) => a.slug === slug)).filter((a): a is HourlyArea => Boolean(a)) : HOURLY_AREAS, [hourlyAreaSlugs]);
  const areaGeo = HOURLY_AREAS.find((a) => a.slug === hourlyArea) ?? null;
  // Where the chosen pickup/drop-off are, to spot city-to-city trips before pricing.
  const [pickupLoc, setPickupLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [dropoffLoc, setDropoffLoc] = useState<{ lat: number; lng: number } | null>(null);
  const pickupCity = (pickupLoc ? hourlyCityAt(pickupLoc) : null) ?? cityOfText(booking.pickup);
  const dropoffCity = (dropoffLoc ? hourlyCityAt(dropoffLoc) : null) ?? cityOfText(booking.dropoff);
  const resolvedHourlyArea = pickupCity || hourlyArea || hourlyAreas[0]?.slug || "bangkok";
  useEffect(() => {
    if (serviceType === "hourly" && pickupCity && pickupCity !== hourlyArea) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setHourlyArea(pickupCity);
    }
  }, [serviceType, pickupCity, hourlyArea]);
  const cityToCity = serviceType === "hourly" && (hourlyQuote?.cityToCity ?? Boolean(booking.dropoff.trim() && pickupCity && dropoffCity && pickupCity !== dropoffCity));
  // City-to-city trips can't be booked for fewer than 6 hours.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- raise the duration when the trip becomes city-to-city
    if (cityToCity && booking.bookedHours < 6) setBooking((current) => ({ ...current, bookedHours: 6 }));
  }, [cityToCity, booking.bookedHours]);
  const areaBounds = useMemo(() => {
    if (!areaGeo) return null;
    const pts = areaGeo.polygons.flat();
    return { south: Math.min(...pts.map((p) => p[0])), north: Math.max(...pts.map((p) => p[0])), west: Math.min(...pts.map((p) => p[1])), east: Math.max(...pts.map((p) => p[1])) };
  }, [areaGeo]);
  const [routePrefill, setRoutePrefill] = useState<{ pickupPlaceId?: string; dropoffPlaceId?: string; nonce: number } | null>(null);
  const [savedPlaces, setSavedPlaces] = useState<{ id: string; label: string; placeId: string; address: string }[]>([]);
  const [signedIn, setSignedIn] = useState(false);
  const signedInRef = useRef(false);
  const sessionCheckRef = useRef<Promise<boolean> | null>(null);
  const stageRef = useRef<Stage>("search");
  const [memberTier, setMemberTier] = useState<Tier | null>(null);
  const [vouchers, setVouchers] = useState({ childSeat: false, exchangeStop: false });
  const [savedBilling, setSavedBilling] = useState<{ id: string; name: string; taxId: string; branch: string; address: string }[]>([]);
  const [saveBilling, setSaveBilling] = useState(false);
  const [autoPromoTried, setAutoPromoTried] = useState(false);
  const [savedTravellers, setSavedTravellers] = useState<{ id: string; name: string; surname: string; email: string | null; phone: string | null; notes: string | null }[]>([]);
  const [placeMenu, setPlaceMenu] = useState<string | null>(null);
  const [pricingMessage, setPricingMessage] = useState("");
  const [reference, setReference] = useState("");
  const [loading, setLoading] = useState(false);
  const [routeLoading, setRouteLoading] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ReviewFieldErrors>({});
  const [recoveryNotice, setRecoveryNotice] = useState("");
  const [isOnline, setIsOnline] = useState(true);
  const [draftReady, setDraftReady] = useState(false);
  // Without a Google Maps key there are no address suggestions, so nobody could
  // pass the search. Until keys are added the search takes typed addresses and
  // the flow runs as a quote request: no price, no payment.
  const [mapsAvailable, setMapsAvailable] = useState(true);
  const [quoteRequest, setQuoteRequest] = useState(false);
  const [hourlyRequestNote, setHourlyRequestNote] = useState("");
  const [hourlyRequestSubmitted, setHourlyRequestSubmitted] = useState(false);
  const hourlyRequestId = useRef("");
  // Results screen: "edit trip" popup (passengers, date and time).
  const [tripEditOpen, setTripEditOpen] = useState(false);
  const [routeEditOpen, setRouteEditOpen] = useState(false);
  // Set when a return or departure date/time is changed straight from a step screen, so prices refresh once chosen.
  const [requoteReturn, setRequoteReturn] = useState(false);
  const [requoteDeparture, setRequoteDeparture] = useState(false);
  // Promo code applied at the Payment step (amount set by the server).
  const [promo, setPromo] = useState<{ code: string; title: string; discount: number } | null>(null);
  const [activePartner, setActivePartner] = useState<ActivePartnerInfo | null>(null);
  const [promoInput, setPromoInput] = useState("");
  const [promoError, setPromoError] = useState("");
  const [promoChecking, setPromoChecking] = useState(false);
  // Set while a picker opened from that popup is showing; brings it back after.
  const [returnToTripEdit, setReturnToTripEdit] = useState(false);
  // Prototype route shown on the map screen while live pricing is off.
  const [demoRoute, setDemoRoute] = useState(false);
  const [minPickupDate, setMinPickupDate] = useState("");
  const [minPickupTime, setMinPickupTime] = useState("");
  const checkoutAttemptRef = useRef("");
  const restoringDraftRef = useRef(false);
  // Stage of this tab's unfinished booking restored on load (null when none).
  const restoredStageRef = useRef<Stage | null>(null);

  useEffect(() => {
    if (restoringDraftRef.current) {
      restoringDraftRef.current = false;
      return;
    }
    checkoutAttemptRef.current = "";
  }, [booking, delegatedBooking, vehicle, paymentChoice, serviceType, fareQuote?.quoteId, returnFareQuote?.quoteId, hourlyQuote?.quoteId, promo?.code, exchangeStop, ferryHotelPick, stopSelection]);

  useEffect(() => {
    // Browser connectivity is only available after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsOnline(navigator.onLine);
    const online = () => setIsOnline(true);
    const offline = () => setIsOnline(false);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
    };
  }, []);

  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);

  function applySignedInAccount(
    account: {
      signedIn?: boolean;
      name?: string | null;
      surname?: string | null;
      email?: string;
      phone?: string | null;
      tier?: string;
    } | null,
    isActive: () => boolean = () => true,
  ): boolean {
    if (!isActive() || !account?.signedIn) return false;
    signedInRef.current = true;
    setSignedIn(true);
    setMemberTier(TIERS.find((t) => t.id === account.tier) ?? TIERS[0]);
    fetch("/api/account/gifts", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { gifts?: { giftId: string; status: string }[] }) => {
        const has = (id: string) =>
          Boolean(d.gifts?.some((g) => g.giftId === id && g.status === "available"));
        if (isActive()) {
          setVouchers({
            childSeat: has("child_seat"),
            exchangeStop: has("exchange_stop"),
          });
        }
      })
      .catch(() => undefined);
    setBooking((current) => ({
      ...current,
      name: current.name || account.name || "",
      surname: current.surname || account.surname || "",
      email: current.email || account.email || "",
      phone: current.phone || account.phone || "",
    }));
    return true;
  }

  async function refreshAccountSession(): Promise<boolean> {
    try {
      const response = await fetch("/api/account/session", { cache: "no-store" });
      const account = (response.ok ? await response.json() : null) as {
        signedIn?: boolean;
        name?: string | null;
        surname?: string | null;
        email?: string;
        phone?: string | null;
        tier?: string;
      } | null;
      return applySignedInAccount(account);
    } catch {
      return false;
    }
  }

  useEffect(() => {
    // Pre-fill contact details for signed-in customers without overwriting
    // anything the customer (or a restored draft) has already entered.
    let active = true;
    sessionCheckRef.current = fetch("/api/account/session", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((account) => applySignedInAccount(account, () => active))
      .catch(() => false);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (stage === "account" && signedIn) {
      goToStage("vehicle", { replace: true, scroll: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, signedIn]);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(RECOVERY_DRAFT_KEY);
      const draft = raw ? (JSON.parse(raw) as BookingRecoveryDraft) : null;
      const valid =
        draft?.version === 1 &&
        draft.stage !== "search" &&
        Date.now() - draft.savedAt < RECOVERY_DRAFT_TTL;
      const restoredStage = valid && draft ? normalizeRestoredStage(draft.stage) : "search";
      if (valid && draft && restoredStage !== "search") {
        restoringDraftRef.current = true;
        restoredStageRef.current = restoredStage;
        // Restore one coherent browser-session snapshot after hydration.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setStage(restoredStage);
        // Give the restored step a history entry of its own, so Back does not
        // immediately leave the site.
        window.history.replaceState({ waydidiStage: restoredStage }, "");
        setServiceType(draft.serviceType);
        setBooking({ ...draft.booking, surname: draft.booking.surname ?? "", bookedHours: Math.max(4, draft.booking.bookedHours ?? 4) });
        setVehicle(draft.vehicle);
        setPaymentChoice(parseCheckoutPaymentChoice(draft.payment));
        setRouteInfo(draft.routeInfo);
        if (draft.serviceType === "transfer") {
          transferDropoff.current = draft.booking.dropoff ?? "";
          transferDropoffPlaceId.current = draft.routeInfo?.dropoffPlaceId ?? "";
        }
        setFareQuote(draft.fareQuote);
        setReturnFareQuote(draft.returnFareQuote);
        setQuoteSummary(draft.quoteSummary);
        setHourlyQuote(draft.hourlyQuote);
        setPickupPlaceId(draft.pickupPlaceId);
        setDepartureSelected(draft.departureSelected);
        setReturnTrip(draft.returnTrip);
        setReturnDate(draft.returnDate);
        setReturnTime(draft.returnTime);
        setAdultPassengers(draft.adultPassengers);
        setChildPassengers(draft.childPassengers);
        setExtraBagSets(draft.extraBagSets);
        setQuoteRequest(Boolean(draft.quoteRequest));
        setDemoRoute(Boolean(draft.demoRoute));
        if (draft.delegatedBooking) setDelegatedBooking({ ...DEFAULT_DELEGATED_BOOKING, ...draft.delegatedBooking });
        checkoutAttemptRef.current = draft.checkoutAttemptId;
        rideRef.current = draft.ride ?? null;
      } else if (raw) {
        sessionStorage.removeItem(RECOVERY_DRAFT_KEY);
      }

      const params = new URLSearchParams(window.location.search);
      if (params.get("payment") === "cancelled") {
        setRecoveryNotice(
          valid
            ? t("payment.cancelledRestored")
            : t("payment.cancelled"),
        );
        window.history.replaceState(
          { waydidiStage: valid && draft ? restoredStage : "search" },
          "",
          window.location.pathname + window.location.hash,
        );
      }
    } catch {
      sessionStorage.removeItem(RECOVERY_DRAFT_KEY);
    } finally {
      setDraftReady(true);
    }
    // Restores once per mount. Each language is its own route with its own
    // mount, so the translations this reads cannot change underneath it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Public MCP links carry only trip inputs. Validate once; never restore a price or draft.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mcp = parseMcpPrefill(params);
    if (!mcp) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStage("search");
    setServiceType(mcp.service);
    setAdultPassengers(mcp.passengers);
    setChildPassengers(0);
    setExtraBagSets(Math.max(0, mcp.bags - mcp.passengers));
    setDepartureSelected(true);
    setVehicle(mcp.vehicle);
    setBooking(current => ({ ...current, pickup: mcp.pickup, dropoff: mcp.dropoff,
      date: mcp.date, time: mcp.time, passengers: mcp.passengers, luggage: mcp.bags,
      bookedHours: mcp.hours != null ? Math.max(4, mcp.hours) : current.bookedHours }));
    setFareQuote(null); setReturnFareQuote(null); setQuoteSummary(null); setHourlyQuote(null);
    setRoutePrefill({ pickupPlaceId: mcp.pickup.startsWith("place_id:") ? mcp.pickup.slice(9) : "",
      dropoffPlaceId: mcp.dropoff.startsWith("place_id:") ? mcp.dropoff.slice(9) : "", nonce: Date.now() });
    window.history.replaceState({ waydidiStage: "search" }, "", window.location.pathname + window.location.hash);
  }, []);

  // "Book again" / "Book the return trip" from the customer account arrive as
  // query parameters. Runs after the draft restore so the chosen trip wins.
  // A route page's prefill applies once per route, keyed by value, so a new
  // prop object on re-render never overwrites what the customer typed.
  const initialRouteKey = routePrefillKey(initialRoute);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // Remember which travel guide sent the visitor, so the booking can be credited to it.
    const ref = params.get("ref");
    if (ref && /^blog:[a-z0-9-]{1,90}$/.test(ref)) { try { sessionStorage.setItem("waydidi_source", ref); } catch { /* storage blocked */ } }
    if (initialRoute && !params.has("rebook")) {
      params.set("rebook", "again");
      params.set("pickup", initialRoute.pickup);
      params.set("dropoff", initialRoute.dropoff);
    }
    const mode = params.get("rebook");
    if (mode !== "again" && mode !== "return" && mode !== "chat") return;
    const count = (key: string, fallback: number) => {
      const value = Number(params.get(key));
      return Number.isInteger(value) && value > 0 && value <= 20 ? value : fallback;
    };
    const passengers = count("passengers", 2);
    const luggage = count("luggage", passengers);
    const hourly = params.get("service") === "hourly";
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStage("search");
    setServiceType(hourly ? "hourly" : "transfer");
    setAdultPassengers(passengers);
    setChildPassengers(0);
    setExtraBagSets(Math.max(0, luggage - passengers));
    setBooking((current) => ({
      ...current,
      pickup: params.get("pickup")?.slice(0, 300) ?? current.pickup,
      // A flight link only knows the airport end; the customer adds their hotel.
      dropoff: hourly ? current.dropoff : params.get("dropoff")?.slice(0, 300) ?? current.dropoff,
      passengers,
      luggage,
      bookedHours: hourly ? Math.max(4, count("hours", current.bookedHours)) : current.bookedHours,
      // Links from Waydidi Assistant (chat) also carry the date and time the customer gave.
      ...(mode === "chat" && /^\d{4}-\d{2}-\d{2}$/.test(params.get("date") ?? "") ? { date: params.get("date")! } : {}),
      ...(mode === "chat" && /^([01]\d|2[0-3]):[0-5]\d$/.test(params.get("time") ?? "") ? { time: params.get("time")! } : {}),
    }));
    const vehicle = params.get("vehicle");
    if (vehicle && vehicle in VEHICLES) setVehicle(vehicle);
    setFareQuote(null);
    setReturnFareQuote(null);
    setQuoteSummary(null);
    setHourlyQuote(null);
    setRoutePrefill({ pickupPlaceId: params.get("pickupPlaceId") ?? "", dropoffPlaceId: hourly ? undefined : params.get("dropoffPlaceId") ?? "", nonce: Date.now() });
    window.history.replaceState({ waydidiStage: "search" }, "", window.location.pathname + window.location.hash);
    // From the chat's "Book" button: go straight to the passenger step once the route is priced.
    if (mode === "chat" && !hourly && params.get("pickupPlaceId") && params.get("dropoffPlaceId") && vehicle && vehicle in VEHICLES) chatAutoAdvance.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRouteKey]);
  const chatAutoAdvance = useRef(false);
  // /reservation?ride=…: the saved search behind this address, and a search
  // waiting for the route picker to resolve its places before it is priced.
  const rideRef = useRef<{ id: string; key: string } | null>(null);
  const pendingRide = useRef<RideSearch | null>(null);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("ride");
    if (!isRideId(id)) return;
    // This tab's own unfinished booking for the same ride wins (it has the prices and details typed).
    try {
      const raw = sessionStorage.getItem(RECOVERY_DRAFT_KEY);
      const draft = raw ? (JSON.parse(raw) as BookingRecoveryDraft) : null;
      if (draft?.version === 1 && Date.now() - draft.savedAt < RECOVERY_DRAFT_TTL && draft.ride?.id === id && draft.stage !== "search") return;
    } catch { /* storage blocked: open the ride */ }
    let active = true;
    fetch(`/api/ride-search/${id}`, { cache: "no-store" })
      .then(async (response) => {
        const ride = response.ok ? parseRideSearch(((await response.json()) as { ride?: unknown }).ride) : null;
        if (!active) return;
        if (!ride) {
          // This tab's own booking is showing: drop the dead link from the address and keep it.
          if (restoredStageRef.current && restoredStageRef.current !== "search") window.history.replaceState(window.history.state, "", "/");
          else setPricingMessage(t("ride.expired"));
          return;
        }
        rideRef.current = { id, key: rideSearchKey(ride) };
        pendingRide.current = ride;
        setStage("search");
        setServiceType("transfer");
        setAdultPassengers(ride.adults);
        setChildPassengers(ride.children);
        setExtraBagSets(Math.max(0, ride.luggage - ride.adults - ride.children));
        setReturnTrip(Boolean(ride.returnDate && ride.returnTime));
        if (ride.returnDate && ride.returnTime) { setReturnDate(ride.returnDate); setReturnTime(ride.returnTime); }
        setDepartureSelected(true);
        setBooking((current) => ({ ...current, pickup: ride.pickup, dropoff: ride.dropoff, date: ride.date, time: ride.time, passengers: ride.adults + ride.children, luggage: ride.luggage }));
        setPickupPlaceId(ride.pickupPlaceId);
        transferDropoff.current = ride.dropoff;
        transferDropoffPlaceId.current = ride.dropoffPlaceId;
        setFareQuote(null); setReturnFareQuote(null); setQuoteSummary(null); setHourlyQuote(null);
        setRoutePrefill({ pickupPlaceId: ride.pickupPlaceId, dropoffPlaceId: ride.dropoffPlaceId, nonce: Date.now() });
      })
      .catch(() => { if (active) setPricingMessage(t("search.routeUnavailable")); });
    return () => { active = false; };
    // Opens once per page load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Once the picker has resolved the ride's places (and its first price check
  // finished), run the normal search, which prices the trip and opens the results.
  useEffect(() => {
    const ride = pendingRide.current;
    if (!ride || routeLoading || routeInfo?.pickupPlaceId !== ride.pickupPlaceId || routeInfo.dropoffPlaceId !== ride.dropoffPlaceId) return;
    pendingRide.current = null;
    void search({ preventDefault() {} } as FormEvent<HTMLFormElement>);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeInfo, routeLoading]);
  useEffect(() => {
    if (!chatAutoAdvance.current || stage !== "search" || !fareQuote?.prices?.[vehicle]) return;
    chatAutoAdvance.current = false;
    goToStage("details");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fareQuote, vehicle, stage]);

  // Signed-in customers get their saved places (search form) and saved
  // travellers (passenger step). Both endpoints return empty lists otherwise.
  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/account/places", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { places: [] })),
      fetch("/api/account/passengers", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { passengers: [] })),
      fetch("/api/account/billing", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { profiles: [] })),
    ]).then(([places, travellers, billing]) => {
      if (!active) return;
      setSavedBilling(billing.profiles ?? []);
      setSavedPlaces(places.places ?? []);
      setSavedTravellers(travellers.passengers ?? []);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  function applySavedPlace(place: { placeId: string; address: string }, as: "pickup" | "dropoff") {
    setPlaceMenu(null);
    setFareQuote(null);
    setReturnFareQuote(null);
    setQuoteSummary(null);
    setHourlyQuote(null);
    change(as, place.address);
    if (as === "pickup") {
      setPickupPlaceId(place.placeId);
    } else if (serviceType === "transfer") {
      transferDropoff.current = place.address;
      transferDropoffPlaceId.current = place.placeId;
    }
    setRoutePrefill(as === "pickup" ? { pickupPlaceId: place.placeId, nonce: Date.now() } : { dropoffPlaceId: place.placeId, nonce: Date.now() });
  }

  useEffect(() => {
    fetch("/api/maps/config", { cache: "no-store" })
      .then((response) => response.json() as Promise<{ apiKey?: string }>)
      .then(({ apiKey }) => {
        setMapsAvailable(Boolean(apiKey));
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const restored = (event.state as { waydidiStage?: string } | null)?.waydidiStage;
      setStage(restored && restored !== "confirmation" ? normalizeRestoredStage(restored) : "search");
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    // Recomputed whenever a picker opens so a tab left open past Bangkok
    // midnight cannot offer a slot that has already gone.
    const earliest = earliestBangkokPickup();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMinPickupDate(earliest.date);
    setMinPickupTime(earliest.time);
  }, [dateOpen, returnDateOpen]);

  function persistRecoveryDraft(targetStage: Exclude<Stage, "confirmation">) {
    const draft: BookingRecoveryDraft = {
      version: 1,
      savedAt: Date.now(),
      stage: targetStage,
      serviceType,
      booking,
      vehicle,
      payment: paymentChoice,
      routeInfo,
      fareQuote,
      returnFareQuote,
      quoteSummary,
      hourlyQuote,
      pickupPlaceId,
      departureSelected,
      returnTrip,
      returnDate,
      returnTime,
      adultPassengers,
      childPassengers,
      extraBagSets,
      checkoutAttemptId: checkoutAttemptRef.current,
      ride: rideRef.current,
      quoteRequest,
      demoRoute,
      delegatedBooking,
    };
    try {
      sessionStorage.setItem(RECOVERY_DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // Booking still works if private browsing blocks temporary storage.
    }
  }

  useEffect(() => {
    if (!draftReady || stage === "confirmation") return;
    if (stage === "search") {
      try {
        sessionStorage.removeItem(RECOVERY_DRAFT_KEY);
      } catch {
        // Ignore storage errors in private browsing.
      }
      return;
    }
    const draft: BookingRecoveryDraft = {
      version: 1,
      savedAt: Date.now(),
      stage,
      serviceType,
      booking,
      vehicle,
      payment: paymentChoice,
      routeInfo,
      fareQuote,
      returnFareQuote,
      quoteSummary,
      hourlyQuote,
      pickupPlaceId,
      departureSelected,
      returnTrip,
      returnDate,
      returnTime,
      adultPassengers,
      childPassengers,
      extraBagSets,
      checkoutAttemptId: checkoutAttemptRef.current,
      ride: rideRef.current,
      quoteRequest,
      demoRoute,
      delegatedBooking,
    };
    try {
      sessionStorage.setItem(RECOVERY_DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // Booking still works if private browsing blocks temporary storage.
    }
  }, [
    draftReady,
    stage,
    serviceType,
    booking,
    delegatedBooking,
    vehicle,
    paymentChoice,
    routeInfo,
    fareQuote,
    returnFareQuote,
    quoteSummary,
    hourlyQuote,
    pickupPlaceId,
    quoteRequest,
    demoRoute,
    departureSelected,
    returnTrip,
    returnDate,
    returnTime,
    adultPassengers,
    childPassengers,
    extraBagSets,
  ]);

  const pricedVehicles = useMemo(
    () =>
      vehicles.filter((item) => serviceType === "hourly"
        ? HOURLY_VEHICLES.includes(item.id as typeof HOURLY_VEHICLES[number]) && (!hourlyQuote || Object.hasOwn(hourlyQuote.prices, item.id))
        // Comfort BMW only on Bangkok ↔ airport: the quote leaves it out elsewhere.
        : transferVehicleListed(item.id, fareQuote?.prices)).map((item) => ({
        ...item,
        passengers: VEHICLES[item.id as VehicleId].passengers,
        bags: VEHICLES[item.id as VehicleId].bags,
        fits: vehicleFits(item.id as VehicleId, booking.passengers, booking.luggage),
        price: hourlyQuote?.prices[item.id]?.total ?? quoteSummary?.prices[item.id]?.total ?? fareQuote?.prices[item.id]?.total ?? null,
      })),
    [serviceType, fareQuote, hourlyQuote, quoteSummary, booking.passengers, booking.luggage],
  );
  useEffect(() => {
    if (!hourlyQuote) return;
    const expiresIn = Date.parse(hourlyQuote.expiresAt) - Date.now();
    const timer = window.setTimeout(() => {
      setHourlyQuote(null); setPromo(null);
      setPricingMessage("Your hourly quote expired. Search again for a fresh 30-minute price.");
      setStage("search");
    }, Math.max(0, Math.min(expiresIn, 1800000)));
    return () => window.clearTimeout(timer);
  }, [hourlyQuote]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- edited details need a new operations submission
    setHourlyRequestSubmitted(false);
    hourlyRequestId.current = "";
  }, [booking, vehicle, hourlyArea, hourlyRequestNote]);
  const hasSelectedVehicle = Boolean(vehicle && pricedVehicles.some((item) => item.id === vehicle));
  const chosenVehicle = useMemo(
    () =>
      pricedVehicles.find((item) => item.id === vehicle) ?? pricedVehicles[0],
    [vehicle, pricedVehicles],
  );
  useEffect(() => {
    if (vehicle && !pricedVehicles.some((item) => item.id === vehicle)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- unavailable hourly cars cannot remain selected
      setVehicle((pricedVehicles.find((item) => item.fits) ?? pricedVehicles[0]).id);
    }
  }, [pricedVehicles, vehicle]);
  const chosenBasePrice = chosenVehicle.price ?? 0;
  const optionFare = cancellationSettings.enabled ? cancellationFareMinor(Math.round(chosenBasePrice*100),effectiveCancellationOption,cancellationSettings)/100 : chosenBasePrice;
  const recommendations = recommendVehicles(booking.passengers,booking.luggage,vehicle,pricedVehicles.map(v=>v.id));
  const passiveAffiliateDiscount =
    !storefront &&
    !promo &&
    !promoInput.trim() &&
    !quoteRequest &&
    activePartner?.autoApplyDiscount &&
    activePartner.discountPercent > 0 &&
    optionFare > 0
      ? Math.round((optionFare * activePartner.discountPercent) / 100)
      : 0;
  const discount = promo ? promo.discount : passiveAffiliateDiscount;
  const tierFree = tierFreeAddons(quoteRequest ? null : memberTier, booking.childSeats, exchangeStop);
  const freeAddons = freeAddonsWithGifts(tierFree, booking.childSeats, exchangeStop, quoteRequest ? { childSeat: false, exchangeStop: false } : vouchers);
  const airportTrip = isAirportPickup(booking.pickup) || isAirportPickup(booking.dropoff);
  // Ferry & hotel transfer: only on Koh Kood / Koh Mak transfers (per passenger).
  const ferryHotel = serviceType === "transfer" && fareQuote?.inclusions?.hotelTransfer ? Math.min(ferryHotelPick, booking.passengers) : 0;
  const addons = addonsTotal(booking.childSeats, exchangeStop, freeAddons, ferryHotel);
  // Member tier discount comes off the fare left after any promo code (the server does the same).
  const memberDiscount = memberTier && !quoteRequest ? tierDiscount(memberTier, Math.max(0, optionFare - discount)) : 0;
  const payable = Math.max(0, optionFare - discount - memberDiscount) + addons + routeStopsTotalMinor / 100;
  const freeLabel = (amount: number, byTier = false) => (amount > 0 ? `+${money(amount)}` : `Free (${byTier && memberTier ? memberTier.name : "gift"})`);

  // A different car or price needs the code checked again.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clears a discount computed for the old price
    setPromo(null);
    setAutoPromoTried(false);
  }, [vehicle, fareQuote?.quoteId, returnFareQuote?.quoteId, hourlyQuote?.quoteId, quoteSummary, effectiveCancellationOption]);

  // Signed-in members: apply the best coupon from their wallet automatically on the
  // payment step (once per price; a code they typed or removed is left alone).
  const [autoApplied, setAutoApplied] = useState(false);
  useEffect(() => {
    if (stage !== "payment" || !signedIn || promo || promoInput.trim() || autoPromoTried || quoteRequest) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAutoPromoTried(true);
    fetch("/api/promo/best", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ totalMinor: Math.round(optionFare * 100), serviceType, returnTrip: serviceType === "transfer" && returnTrip, airportTrip, vehicle, email: booking.email || undefined, phone: booking.phone || undefined }),
    })
      .then((r) => (r.ok ? r.json() : { best: null }))
      .then((data: { best: { code: string; title: string; discount: number } | null }) => {
        if (!data.best) return;
        setPromo({ code: data.best.code, title: data.best.title, discount: data.best.discount });
        setAutoApplied(true);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, signedIn, promo, autoPromoTried, quoteRequest]);

  // A code copied from the homepage ("Copy & Use") is waiting in the box.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("waydidi-promo");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reads a saved code after hydration
      if (saved) setPromoInput(saved);
    } catch { /* storage unavailable */ }
  }, []);

  async function applyPromo() {
    const code = promoInput.trim();
    if (!code) { setPromoError("Enter a promo code."); return; }
    setPromoChecking(true);
    setPromoError("");
    try {
      const response = await fetch("/api/promo/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, totalMinor: Math.round(optionFare * 100), serviceType, returnTrip: serviceType === "transfer" && returnTrip, airportTrip, vehicle, email: booking.email || undefined, phone: booking.phone || undefined }),
      });
      const result = (await response.json()) as { ok: boolean; code?: string; title?: string; discount?: number; reason?: string };
      if (!result.ok || !result.code || !result.discount) { setPromo(null); setPromoError(result.reason ?? "This promo code isn't valid."); return; }
      setPromo({ code: result.code, title: result.title ?? result.code, discount: result.discount });
      setAutoApplied(false);
      try { sessionStorage.removeItem("waydidi-promo"); } catch { /* ignore */ }
    } catch {
      setPromoError("Couldn't check the code. Please try again.");
    } finally {
      setPromoChecking(false);
    }
  }
  const change = <K extends keyof Booking>(key: K, value: Booking[K]) => {
    setBooking((current) => ({ ...current, [key]: value }));
    if (["name", "surname", "email", "phone", "termsAccepted"].includes(String(key))) {
      setFieldErrors((current) => ({ ...current, [key]: undefined }));
    }
  };

  // Each booking step gets its own history entry, so the browser Back button
  // steps back through the flow instead of abandoning the booking.
  function goToStage(
    next: Stage,
    { replace = false, scroll = true }: { replace?: boolean; scroll?: boolean } = {},
  ) {
    if (!replace && next !== stage) triggerPageLoading(360);
    if (next === "search") {
      const savedPickupId = routeInfo?.pickupPlaceId || pickupPlaceId || "";
      const savedDropoffId = serviceType === "transfer"
        ? (routeInfo?.dropoffPlaceId || transferDropoffPlaceId.current || "")
        : "";
      if (savedPickupId || savedDropoffId) {
        setRoutePrefill({
          ...(savedPickupId ? { pickupPlaceId: savedPickupId } : {}),
          ...(savedDropoffId ? { dropoffPlaceId: savedDropoffId } : {}),
          nonce: Date.now(),
        });
      }
    }
    setStage(next);
    try {
      const entry = { waydidiStage: next };
      if (replace) window.history.replaceState(entry, "");
      else window.history.pushState(entry, "");
    } catch {
      // Navigation still works if the history API is unavailable.
    }
    if (scroll) window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleLogoHomeClick(
    event: ReactMouseEvent<HTMLAnchorElement>,
    homeHref: string,
  ) {
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    ) {
      return;
    }
    if (hero || stage === "search" || typeof window === "undefined") return;
    const currentPath = window.location.pathname.replace(/\/+$/, "") || "/";
    const targetPath = homeHref.replace(/\/+$/, "") || "/";
    if (currentPath !== targetPath && currentPath !== "/reservation") return;

    event.preventDefault();
    setError("");
    setPricingMessage("");
    setFieldErrors({});
    setDelegatedErrors({});
    setRouteEditOpen(false);
    setDateOpen(false);
    setPeopleOpen(false);
    goToStage("search", { replace: false, scroll: false });
    try {
      window.history.replaceState({ waydidiStage: "search" }, "", homeHref);
    } catch {
      // Ignore if the history API is unavailable.
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  // Step 2 (details) checks the lead passenger only; terms come on step 3.
  function validateDetailsStep() {
    const { termsAccepted: _terms, ...errors } = validateBookingReview({ ...booking, termsAccepted: true });
    void _terms;
    const delegatedCheck = validateDelegatedBooking(delegatedBooking);
    setFieldErrors(errors);
    setDelegatedErrors(delegatedCheck);
    const firstField = Object.keys(errors)[0] ?? Object.keys(delegatedCheck)[0];
    if (firstField) {
      window.setTimeout(() => document.querySelector<HTMLElement>(`[data-booking-field="${firstField}"]`)?.focus(), 0);
      return false;
    }
    setError("");
    return true;
  }

  function continueToPayment() {
    if (!validateDetailsStep()) return;
    goToStage("payment");
  }

  function continueToReview() {
    if (routeStopsPending || routeStopsError) { setError(t("routeStops.error")); return; }
    const errors = validateBookingReview(booking);
    const delegatedCheck = validateDelegatedBooking(delegatedBooking);
    // Passenger fields live on step 1: send the customer back there to fix them.
    if (Object.keys(errors).some((key) => key !== "termsAccepted") || Object.keys(delegatedCheck).length > 0) {
      setFieldErrors(errors);
      setDelegatedErrors(delegatedCheck);
      goToStage("details");
      return;
    }
    setFieldErrors(errors);
    setDelegatedErrors({});
    const firstField = Object.keys(errors)[0];
    if (firstField) {
      window.setTimeout(() => {
        document.querySelector<HTMLElement>(`[data-booking-field="${firstField}"]`)?.focus();
      }, 0);
      return;
    }
    setError("");
    goToStage("review");
  }
  // When the group outgrows the chosen vehicle, move to the smallest one that fits.
  const fitVehicleToGroup = (passengers: number, bags: number) =>
    setVehicle((current) =>
      !current
        ? ""
        : vehicleFits(current as VehicleId, passengers, bags)
          ? current
          : smallestFittingVehicle(passengers, bags) ?? current,
    );
  const changeAdults = (value: number) => {
    const adults = Math.max(1, value);
    const passengers = adults + childPassengers;
    const cappedExtra = Math.min(extraBagSets, Math.max(0, MAX_GROUP_BAGS - passengers));
    const bags = Math.min(MAX_GROUP_BAGS, passengers + cappedExtra);
    fitVehicleToGroup(passengers, bags);
    setAdultPassengers(adults);
    if (cappedExtra !== extraBagSets) setExtraBagSets(cappedExtra);
    setBooking((current) => ({
      ...current,
      passengers,
      luggage: bags,
    }));
  };
  const changeChildren = (value: number) => {
    const children = Math.max(0, value);
    const passengers = adultPassengers + children;
    const cappedExtra = Math.min(extraBagSets, Math.max(0, MAX_GROUP_BAGS - passengers));
    const bags = Math.min(MAX_GROUP_BAGS, passengers + cappedExtra);
    setChildPassengers(children);
    if (cappedExtra !== extraBagSets) setExtraBagSets(cappedExtra);
    fitVehicleToGroup(passengers, bags);
    setBooking((current) => ({
      ...current,
      passengers,
      luggage: bags,
    }));
  };
  const changeExtraBags = (value: number) => {
    const passengers = adultPassengers + childPassengers;
    const extra = Math.max(0, Math.min(Math.max(0, MAX_GROUP_BAGS - passengers), value));
    const bags = Math.min(MAX_GROUP_BAGS, passengers + extra);
    setExtraBagSets(extra);
    fitVehicleToGroup(passengers, bags);
    setBooking((current) => ({
      ...current,
      luggage: bags,
    }));
  };

  // Return added from the results screen: re-run the search for the round trip
  // (same pickup and drop-off, reversed for the return).
  useEffect(() => {
    if (!requoteReturn || !returnTrip) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRequoteReturn(false);
    void search({ preventDefault() {} } as FormEvent<HTMLFormElement>);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requoteReturn, returnTrip]);

  // Departure date/time updated from the Itinerary bottom popup on Steps 1–4: refresh live fares in place.
  useEffect(() => {
    if (!requoteDeparture) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRequoteDeparture(false);
    if (stage === "search") return;
    if (serviceType === "hourly") {
      void search({ preventDefault() {} } as FormEvent<HTMLFormElement>);
    } else if (!demoRoute && routeInfo?.pickupPlaceId && routeInfo.dropoffPlaceId) {
      void calculateTransferQuotes(routeInfo);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requoteDeparture]);

  function applyHourlyQuoteResponse(response: Response, result: HourlyQuote & { error?: string; manualReview?: boolean; useTransfer?: boolean }) {
    if (!response.ok) {
      // Over 100 km between cities: priced as a transfer. Keep the destination and switch to the Transfer tab.
      if (result.useTransfer) {
        setHourlyQuote(null); setHourlyDropoffId(""); setServiceType("transfer");
        setPricingMessage(t("search.hourlyUseTransfer"));
      } else if (result.manualReview) {
        setHourlyQuote(null); setQuoteRequest(true); setHourlyRequestNote(result.error ?? "Operations quote required.");
        setPricingMessage(""); if (stageRef.current !== "account") goToStage("vehicle");
      } else setPricingMessage(result.error ?? t("search.hourlyUnavailable"));
      return false;
    }
    setQuoteRequest(false); setHourlyRequestNote("");
    setBooking((current) => ({ ...current, bookedHours: result.bookedHours }));
    setHourlyQuote(result);
    return true;
  }

  async function submitHourlyRequest() {
    if (loading || hourlyRequestSubmitted) return;
    const validation = validateBookingReview(booking);
    const delegatedCheck = validateDelegatedBooking(delegatedBooking);
    if (Object.keys(validation).length || Object.keys(delegatedCheck).length) {
      setFieldErrors(validation);
      setDelegatedErrors(delegatedCheck);
      goToStage("details");
      return;
    }
    setLoading(true); setError("");
    if (!hourlyRequestId.current) hourlyRequestId.current = crypto.randomUUID();
    try {
      const mergedHourlyNote = composeSpecialRequestsWithMeta({
        baseNotes: [hourlyRequestNote, booking.specialRequests],
        delegated: delegatedBooking,
        preferences: DEFAULT_CHAUFFEUR_PREFERENCES,
        maxLength: 500,
      });
      const response = await fetch("/api/hourly-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId: hourlyRequestId.current, areaSlug: hourlyArea, note: mergedHourlyNote, answers: {
        name: fullName(booking.name, booking.surname), phone: booking.phone, email: booking.email, pickup: booking.pickup.slice(0, 300), dropoff: booking.dropoff.slice(0, 300), hours: booking.bookedHours,
        date: booking.date, time: booking.time, vehicle, passengers: booking.passengers, luggage: booking.luggage, flightNumber: booking.flightNumber, childSeats: booking.childSeats, exchangeStop, ferryPeople: 0,
      } }) });
      const result = await response.json();
      if (!response.ok) { if (response.status === 409) hourlyRequestId.current = ""; throw new Error(result.error ?? "Could not submit the request."); }
      setHourlyRequestSubmitted(true);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not submit the request."); }
    finally { setLoading(false); }
  }

  async function resolvePostSearchStage(): Promise<"account" | "vehicle"> {
    if (!isStagingOnlyBuild()) return "vehicle";
    if (stage !== "search") return "vehicle";
    if (signedInRef.current) return "vehicle";
    if (sessionCheckRef.current) {
      const authed = await sessionCheckRef.current.catch(() => false);
      if (authed || signedInRef.current) return "vehicle";
    }
    return "account";
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setHourlyRequestSubmitted(false); hourlyRequestId.current = "";
    if (!navigator.onLine) {
      setPricingMessage(t("search.offline"));
      return;
    }
    if (!departureSelected) {
      setPricingMessage(t("search.chooseDeparture"));
      setDateOpen(true);
      return;
    }
    if (!mapsAvailable) {
      const needsDropoff = serviceType === "transfer";
      if (booking.pickup.trim().length < 3 || (needsDropoff && booking.dropoff.trim().length < 3)) {
        setPricingMessage(t(needsDropoff ? "search.enterAddresses" : "search.enterPickup"));
        return;
      }
      const nextStage = await resolvePostSearchStage();
      // By the hour prices from the resolved pickup area even without Maps.
      if (serviceType === "hourly") {
        const activeArea = resolvedHourlyArea;
        if (activeArea !== hourlyArea) setHourlyArea(activeArea);
        setHourlyQuote(null);
        setPricingMessage("");
        setLoading(true);
        setSearchCycle((c) => c + 1);
        goToStage(nextStage);
        try {
          const response = await fetch("/api/hourly-quote",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({pickupText:booking.pickup.trim(),areaSlug:activeArea,...(booking.dropoff.trim()?{dropoffText:booking.dropoff.trim()}:{}),bookedHours:booking.bookedHours,pickupDate:booking.date,pickupTime:booking.time,timezone:"Asia/Bangkok"})});
          const result = await response.json() as HourlyQuote & {error?:string;manualReview?:boolean};
          applyHourlyQuoteResponse(response, result);
        } catch { setPricingMessage(t("search.hourlyTempUnavailable")); }
        finally { setLoading(false); }
        return;
      }
      setPricingMessage("");
      setQuoteRequest(true);
      setDemoRoute(false);
      setFareQuote(null);
      setReturnFareQuote(null);
      setQuoteSummary(null);
      setSearchCycle((c) => c + 1);
      goToStage(nextStage);
      return;
    }
    setQuoteRequest(false);
    let effectiveRouteInfo = routeInfo;
    if (serviceType === "transfer" && (!effectiveRouteInfo?.pickupPlaceId || !effectiveRouteInfo.dropoffPlaceId)) {
      const knownPickupId = effectiveRouteInfo?.pickupPlaceId || pickupPlaceId || "";
      const knownDropoffId = effectiveRouteInfo?.dropoffPlaceId || transferDropoffPlaceId.current || "";
      const pickupText = booking.pickup.trim();
      const dropoffText = booking.dropoff.trim();
      if (knownPickupId && knownDropoffId) {
        effectiveRouteInfo = {
          distance: effectiveRouteInfo?.distance ?? "",
          duration: effectiveRouteInfo?.duration ?? "",
          distanceMeters: effectiveRouteInfo?.distanceMeters ?? 0,
          durationSeconds: effectiveRouteInfo?.durationSeconds ?? 0,
          pickupPlaceId: knownPickupId,
          dropoffPlaceId: knownDropoffId,
        };
        setRouteInfo(effectiveRouteInfo);
      } else if (pickupText.length >= 3 && dropoffText.length >= 3) {
        setLoading(true);
        setPricingMessage("");
        try {
          const [resolvedPickupId, resolvedDropoffId] = await Promise.all([
            knownPickupId ? Promise.resolve(knownPickupId) : resolveGooglePlaceId(pickupText),
            knownDropoffId ? Promise.resolve(knownDropoffId) : resolveGooglePlaceId(dropoffText),
          ]);
          if (resolvedPickupId) setPickupPlaceId(resolvedPickupId);
          if (resolvedDropoffId) transferDropoffPlaceId.current = resolvedDropoffId;
          if (resolvedPickupId && resolvedDropoffId) {
            effectiveRouteInfo = {
              distance: "",
              duration: "",
              distanceMeters: 0,
              durationSeconds: 0,
              pickupPlaceId: resolvedPickupId,
              dropoffPlaceId: resolvedDropoffId,
            };
            setRouteInfo(effectiveRouteInfo);
          }
        } finally {
          setLoading(false);
        }
      }
    }
    if (serviceType === "transfer" && (!effectiveRouteInfo?.pickupPlaceId || !effectiveRouteInfo.dropoffPlaceId)) {
      setPricingMessage(t("search.selectBoth"));
      return;
    }
    if (serviceType === "hourly") {
      if (!pickupPlaceId) { setPricingMessage(t("search.selectPickup")); return; }
      const activeArea = resolvedHourlyArea;
      if (activeArea !== hourlyArea) setHourlyArea(activeArea);
      if (booking.dropoff.trim() && !hourlyDropoffId) { setPricingMessage("Choose your drop-off from the suggestions, or leave it empty."); return; }
      const nextStage = await resolvePostSearchStage();
      if (!hourlyQuote || Date.parse(hourlyQuote.expiresAt) <= Date.now()) {
        setHourlyQuote(null);
        setPricingMessage("");
        setLoading(true);
        setSearchCycle((c) => c + 1);
        goToStage(nextStage);
        try {
          const response = await fetch("/api/hourly-quote",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({pickupPlaceId,areaSlug:activeArea,...(hourlyDropoffId&&booking.dropoff.trim()?{dropoffPlaceId:hourlyDropoffId}:{}),bookedHours:booking.bookedHours,pickupDate:booking.date,pickupTime:booking.time,timezone:"Asia/Bangkok"})});
          const result = await response.json() as HourlyQuote & {error?:string;manualReview?:boolean};
          applyHourlyQuoteResponse(response, result);
        } catch { setPricingMessage(t("search.hourlyTempUnavailable")); }
        finally { setLoading(false); }
        return;
      }
      goToStage(nextStage);
      return;
    }
    const nextStage = await resolvePostSearchStage();
    if (serviceType === "transfer" && effectiveRouteInfo?.pickupPlaceId && effectiveRouteInfo.dropoffPlaceId) {
      setFareQuote(null);
      setReturnFareQuote(null);
      setQuoteSummary(null);
      setPricingMessage("");
      setSearchCycle((c) => c + 1);
      goToStage(nextStage);
      const ready = await calculateTransferQuotes(effectiveRouteInfo);
      if (ready) void rememberRide(effectiveRouteInfo);
      return;
    }
    goToStage(nextStage);
  }

  // Gives the results their own address, /reservation?ride=…, so a refresh,
  // Back or a shared link opens the same search (priced again).
  async function rememberRide(info: RouteInfo) {
    const ride = parseRideSearch({
      pickupPlaceId: info.pickupPlaceId, dropoffPlaceId: info.dropoffPlaceId, pickup: booking.pickup, dropoff: booking.dropoff,
      date: booking.date, time: booking.time, ...(returnTrip ? { returnDate, returnTime } : {}),
      adults: adultPassengers, children: childPassengers, luggage: booking.luggage,
    });
    if (!ride) return;
    const key = rideSearchKey(ride);
    try {
      let id = rideRef.current?.key === key ? rideRef.current.id : null;
      if (!id) {
        const response = await fetch("/api/ride-search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ride) });
        if (!response.ok) return;
        id = ((await response.json()) as { ride?: string }).ride ?? null;
        if (!isRideId(id)) return;
        rideRef.current = { id, key };
      }
      window.history.replaceState(window.history.state, "", rideUrl(id));
    } catch {
      // The results still work at the current address.
    }
  }

  async function handleRouteChange(info: RouteInfo | null) {
    setRouteInfo(info);
    if (!info?.pickupPlaceId || !info.dropoffPlaceId) {
      lastQuotedRouteKeyRef.current = "";
      setQuoteRequest(false);
      setFareQuote(null);
      setReturnFareQuote(null);
      setQuoteSummary(null);
      setPricingMessage("");
      return;
    }
    setPickupPlaceId(info.pickupPlaceId);
    if (serviceType === "transfer") {
      transferDropoffPlaceId.current = info.dropoffPlaceId;
    }
    const routeKey = `${info.pickupPlaceId}|${info.dropoffPlaceId}|${booking.date}|${booking.time}`;
    if (lastQuotedRouteKeyRef.current === routeKey) return;
    lastQuotedRouteKeyRef.current = routeKey;
    setQuoteRequest(false);
    setFareQuote(null);
    setReturnFareQuote(null);
    setQuoteSummary(null);
    setPricingMessage("");
    try {
      setRouteLoading(true);
      const response = await fetch("/api/fare-quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pickupPlaceId: info.pickupPlaceId,
          dropoffPlaceId: info.dropoffPlaceId,
          pickupDate: booking.date,
          pickupTime: booking.time,
          timezone: "Asia/Bangkok",
        }),
      });
      const result = (await response.json()) as FareQuote & { error?: string; manualReview?: boolean };
      if (!response.ok) {
        if (response.status === 422 && result.manualReview === true) {
          setQuoteRequest(true);
          setFareQuote(null);
          setReturnFareQuote(null);
          setQuoteSummary(null);
          setPricingMessage("");
          return;
        }
        lastQuotedRouteKeyRef.current = "";
        setQuoteRequest(false);
        setPricingMessage(result.error ?? t("search.customQuote"));
        return;
      }
      setQuoteRequest(false);
      setFareQuote(result);
    } catch {
      lastQuotedRouteKeyRef.current = "";
      setQuoteRequest(false);
      setPricingMessage(t("search.routeUnavailable"));
    } finally {
      setRouteLoading(false);
    }
  }

  type FareQuoteFailure = Error & { status?: number; manualReview?: boolean };

  async function requestFareQuote(input: {
    pickupPlaceId: string;
    dropoffPlaceId: string;
    pickupDate: string;
    pickupTime: string;
  }) {
    const response = await fetch("/api/fare-quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...input, timezone: "Asia/Bangkok" }),
    });
    const result = (await response.json()) as FareQuote & { error?: string; manualReview?: boolean };
    if (!response.ok) {
      const failure: FareQuoteFailure = new Error(result.error ?? "This route needs a custom quote.");
      failure.status = response.status;
      failure.manualReview = result.manualReview === true;
      throw failure;
    }
    return result;
  }

  async function requestQuoteSummary(outboundQuoteId: string, returnQuoteId?: string) {
    const response = await fetch("/api/booking/quote-summary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Keep the vehicle catalogue at its base fare: policy and stops are added once below.
      body: JSON.stringify({ outboundQuoteId, returnQuoteId }),
    });
    const result = (await response.json()) as QuoteSummary & { error?: string };
    if (!response.ok) throw new Error(result.error ?? "The journey total is unavailable.");
    return result;
  }

  async function calculateTransferQuotes(info: RouteInfo) {
    const isManualReviewFailure = (reason: unknown) =>
      reason instanceof Error &&
      (reason as FareQuoteFailure).status === 422 &&
      (reason as FareQuoteFailure).manualReview === true;

    lastQuotedRouteKeyRef.current = `${info.pickupPlaceId}|${info.dropoffPlaceId}|${booking.date}|${booking.time}`;
    setRouteLoading(true);
    setQuoteRequest(false);
    setPricingMessage("");
    setQuoteSummary(null);
    try {
      const outboundPromise = requestFareQuote({
        pickupPlaceId: info.pickupPlaceId,
        dropoffPlaceId: info.dropoffPlaceId,
        pickupDate: booking.date,
        pickupTime: booking.time,
      });
      const returnPromise = returnTrip
        ? requestFareQuote({
            pickupPlaceId: info.dropoffPlaceId,
            dropoffPlaceId: info.pickupPlaceId,
            pickupDate: returnDate,
            pickupTime: returnTime,
          })
        : null;
      const [outboundResult, returnResult] = await Promise.allSettled([
        outboundPromise,
        returnPromise ?? Promise.resolve(null),
      ]);
      if (
        (outboundResult.status === "rejected" && isManualReviewFailure(outboundResult.reason)) ||
        (returnResult.status === "rejected" && isManualReviewFailure(returnResult.reason))
      ) {
        setQuoteRequest(true);
        setFareQuote(null);
        setReturnFareQuote(null);
        setQuoteSummary(null);
        setPricingMessage("");
        return false;
      }
      if (outboundResult.status === "rejected") {
        setQuoteRequest(false);
        setFareQuote(null);
        setReturnFareQuote(null);
        setQuoteSummary(null);
        setPricingMessage(outboundResult.reason instanceof Error ? outboundResult.reason.message : "The outbound journey is unavailable.");
        return false;
      }
      if (returnResult.status === "rejected") {
        setQuoteRequest(false);
        setFareQuote(outboundResult.value);
        setReturnFareQuote(null);
        setQuoteSummary(null);
        setPricingMessage(returnResult.reason instanceof Error ? `Outbound ready. Return: ${returnResult.reason.message}` : "Outbound ready, but the return journey is unavailable.");
        return false;
      }
      setQuoteRequest(false);
      setFareQuote(outboundResult.value);
      const returnQuote = returnResult.value;
      setReturnFareQuote(returnQuote);
      const summary = await requestQuoteSummary(outboundResult.value.quoteId, returnQuote?.quoteId);
      setQuoteSummary(summary);
      return true;
    } catch (reason) {
      setQuoteRequest(false);
      setPricingMessage(reason instanceof Error ? reason.message : "Journey pricing is temporarily unavailable.");
      return false;
    } finally {
      setRouteLoading(false);
    }
  }

  async function retryRoute() {
    if (routeInfo) await calculateTransferQuotes(routeInfo);
  }

  async function confirmBooking() {
    if (routeStopsPending || routeStopsError) { setError(t("routeStops.error")); return; }
    if (loading) return;
    if (!navigator.onLine) {
      setError("You are offline. Your details are saved in this tab—reconnect and try again.");
      return;
    }
    const reviewErrors = validateBookingReview(booking);
    const delegatedCheck = validateDelegatedBooking(delegatedBooking);
    const firstDelegatedError = Object.keys(delegatedCheck)[0];
    if (firstDelegatedError) {
      setFieldErrors(reviewErrors);
      setDelegatedErrors(delegatedCheck);
      setError("");
      goToStage("details", { scroll: false });
      window.setTimeout(() => {
        document.querySelector<HTMLElement>(`[data-booking-field="${firstDelegatedError}"]`)?.focus();
      }, 0);
      return;
    }
    const firstInvalidField = Object.keys(reviewErrors)[0];
    if (firstInvalidField) {
      setFieldErrors(reviewErrors);
      setError("");
      goToStage("payment", { scroll: false });
      window.setTimeout(() => {
        document.querySelector<HTMLElement>(`[data-booking-field="${firstInvalidField}"]`)?.focus();
      }, 0);
      return;
    }
    setLoading(true);
    setCheckoutStatus("confirming");
    setError("");
    const useWhatsAppHandoff = isWhatsAppPaymentChoice && payable > 0;
    let whatsappPopup: Window | null = null;
    let whatsappHandoffDone = false;
    if (useWhatsAppHandoff) {
      try {
        whatsappPopup = window.open("", "_blank");
      } catch {
        whatsappPopup = null;
      }
    }
    if (!checkoutAttemptRef.current) checkoutAttemptRef.current = crypto.randomUUID();
    try {
      const stored = sessionStorage.getItem(RECOVERY_DRAFT_KEY);
      if (stored) {
        const draft = JSON.parse(stored) as BookingRecoveryDraft;
        sessionStorage.setItem(
          RECOVERY_DRAFT_KEY,
          JSON.stringify({ ...draft, savedAt: Date.now(), checkoutAttemptId: checkoutAttemptRef.current }),
        );
      }
    } catch {
      // The server still protects checkout retries when storage is unavailable.
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20_000);
    const funnelId = bookingFunnelId(serviceType);
    try {
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          checkoutAttemptId: checkoutAttemptRef.current,
          funnelId,
          customerName: booking.name,
          customerSurname: booking.surname,
          customerEmail: booking.email,
          customerPhone: booking.phone,
          flightNumber: booking.flightNumber,
          pickupSign: booking.pickupSign,
          pickupInstructions: booking.pickupInstructions,
          childSeats: booking.childSeats,
          exchangeStop,
          ferryHotelPeople: ferryHotel,
          copyEmail: booking.copyEmail?.trim() || undefined,
          source: storefront
            ? storeSource(storefront.slug)
            : (() => { try { return sessionStorage.getItem("waydidi_source") || undefined; } catch { return undefined; } })(),
          saveBilling: Boolean(booking.taxInvoice && saveBilling && signedIn),
          taxInvoice: booking.taxInvoice ? { name: (booking.taxName ?? "").trim(), taxId: (booking.taxId ?? "").replace(/[\s-]/g, ""), branch: (booking.taxBranch ?? "").trim() || "Head office", address: (booking.taxAddress ?? "").trim() } : undefined,
          oversizedLuggage: booking.oversizedLuggage,
          specialRequests: composeSpecialRequestsWithMeta({
            baseNotes: [
              apiPaymentMethod === "transfer" && selectedPaymentOption.railNote
                ? selectedPaymentOption.railNote
                : "",
              exchangeStop ? "Currency exchange stop requested." : "",
              ferryHotel > 0 ? `Ferry & hotel transfer requested for ${ferryHotel}.` : "",
              booking.specialRequests,
            ],
            delegated: delegatedBooking,
            preferences: DEFAULT_CHAUFFEUR_PREFERENCES,
            maxLength: 500,
          }),
          termsAccepted: booking.termsAccepted,
          pickup: booking.pickup,
          dropoff: booking.dropoff,
          pickupDate: booking.date,
          pickupTime: booking.time,
          timezone: "Asia/Bangkok",
          passengers: booking.passengers,
          luggage: booking.luggage,
          vehicle,
          paymentMethod: payable === 0 ? "cash" : apiPaymentMethod,
          ...(cancellationSettings.enabled ? { cancellationOption:effectiveCancellationOption } : {}),
          fareQuoteId: fareQuote?.quoteId,
          routeStopIds,
          returnFareQuoteId: returnTrip ? returnFareQuote?.quoteId : undefined,
          returnDate: returnTrip ? returnDate : undefined,
          returnTime: returnTrip ? returnTime : undefined,
          serviceType,
          bookedHours: serviceType === "hourly" ? booking.bookedHours : undefined,
          hourlyQuoteId: hourlyQuote?.quoteId,
          promoCode: promo?.code,
        }),
      });
      const result = (await response.json()) as {
        checkoutUrl?: string;
        reference?: string;
        error?: string;
        code?: string;
        retryable?: boolean;
      };
      if (result.code === "IDEMPOTENCY_CONFLICT") checkoutAttemptRef.current = "";
      if (
        !response.ok &&
        ["QUOTE_MISMATCH", "RETURN_QUOTE_MISSING", "RETURN_QUOTE_MISMATCH"].includes(result.code ?? "") &&
        routeInfo
      ) {
        checkoutAttemptRef.current = "";
        const refreshed = await calculateTransferQuotes(routeInfo);
        goToStage("vehicle", { scroll: false });
        setError("");
        setPricingMessage(
          refreshed
            ? "Your latest journey price is ready. Please review it and continue again."
            : (result.error ?? "Please calculate your journey again."),
        );
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      if (!response.ok && serviceType === "hourly" && ["QUOTE_MISMATCH", "HOURLY_QUOTE_EXPIRED", "HOURLY_UNAVAILABLE"].includes(result.code ?? "")) {
        checkoutAttemptRef.current = ""; setHourlyQuote(null); setPromo(null); setError("");
        setPricingMessage(result.error ?? "Search again for your latest hourly price."); goToStage("search"); return;
      }
      if (!response.ok && result.code === "PROMO_INVALID") {
        checkoutAttemptRef.current = "";
        setPromo(null);
        setPromoError(result.error ?? "This promo code isn't valid.");
        goToStage("payment");
        return;
      }
      if (!response.ok || !result.checkoutUrl)
        throw new Error(result.error ?? "Checkout could not start");
      await bindFunnelCheckout(funnelId, result.reference).catch(() => undefined);
      let destinationUrl = result.checkoutUrl;
      if (useWhatsAppHandoff && result.reference) {
        const selectedStopNames = routeStopIds
          .map((id) => routeStopOffers.find((offer) => offer.id === id)?.name ?? "")
          .filter(Boolean);
        const whatsappUrl = buildWhatsAppCheckoutUrl({
          reference: result.reference,
          paymentRail: paymentChoice === "revolut" ? "revolut" : "wise",
          serviceType,
          bookedHours: serviceType === "hourly" ? booking.bookedHours : null,
          pickup: booking.pickup,
          dropoff:
            serviceType === "hourly"
              ? booking.dropoff.trim() && hourlyDropoffId
                ? booking.dropoff
                : null
              : booking.dropoff,
          pickupDate: booking.date,
          pickupTime: booking.time,
          returnPickup: returnTrip ? booking.dropoff : null,
          returnDropoff: returnTrip ? booking.pickup : null,
          returnDate: returnTrip ? returnDate : null,
          returnTime: returnTrip ? returnTime : null,
          vehicle,
          passengers: booking.passengers,
          luggage: booking.luggage,
          flightNumber: booking.flightNumber,
          customerName: fullName(booking.name, booking.surname),
          customerPhone: booking.phone,
          customerEmail: booking.email,
          childSeats: booking.childSeats,
          exchangeStop,
          ferryHotelPeople: ferryHotel,
          oversizedLuggage: booking.oversizedLuggage,
          pickupSign: booking.pickupSign,
          pickupInstructions: booking.pickupInstructions,
          routeStopNames: selectedStopNames,
          specialRequests: composeSpecialRequestsWithMeta({
            baseNotes: [booking.specialRequests],
            delegated: delegatedBooking,
            preferences: DEFAULT_CHAUFFEUR_PREFERENCES,
            maxLength: 500,
          }),
          totalThb: payable,
        });
        if (whatsappPopup && !whatsappPopup.closed) {
          try {
            whatsappPopup.opener = null;
            whatsappPopup.location.replace(whatsappUrl);
            whatsappHandoffDone = true;
          } catch {
            // The confirmation page also renders a direct WhatsApp handoff button.
          }
        }
        const resolved = new URL(result.checkoutUrl, window.location.origin);
        resolved.searchParams.set("whatsapp", "1");
        destinationUrl = resolved.pathname + resolved.search + resolved.hash;
      } else if (
        paymentChoice === "thai_bank" &&
        payable > 0 &&
        paymentSlipFile &&
        result.reference
      ) {
        const resolved = new URL(result.checkoutUrl, window.location.origin);
        const bookingToken = resolved.searchParams.get("token");
        if (bookingToken) {
          setCheckoutStatus("uploading");
          const slipController = new AbortController();
          const slipTimeout = window.setTimeout(() => slipController.abort(), 20_000);
          try {
            const form = new FormData();
            form.append("token", bookingToken);
            form.append("slip", paymentSlipFile);
            const slipRes = await fetch(
              `/api/bookings/${encodeURIComponent(result.reference)}/slips`,
              { method: "POST", body: form, signal: slipController.signal },
            );
            if (slipRes.ok) {
              resolved.searchParams.set("slip_uploaded", "1");
              destinationUrl = resolved.pathname + resolved.search + resolved.hash;
            } else {
              resolved.searchParams.set("slip_retry", "1");
              destinationUrl = resolved.pathname + resolved.search + resolved.hash;
            }
          } catch {
            resolved.searchParams.set("slip_retry", "1");
            destinationUrl = resolved.pathname + resolved.search + resolved.hash;
          } finally {
            window.clearTimeout(slipTimeout);
          }
        }
      }
      window.location.assign(destinationUrl);
    } catch (reason) {
      setError(
        reason instanceof DOMException && reason.name === "AbortError"
          ? "Checkout is taking longer than expected. Your booking details are safe—tap the button again to continue."
          : !navigator.onLine
          ? "Your connection dropped. Your details are saved in this tab—reconnect and try again."
          : reason instanceof Error
          ? reason.message
          : "We could not confirm your booking.",
      );
    } finally {
      if (!whatsappHandoffDone) whatsappPopup?.close();
      window.clearTimeout(timeout);
      setCheckoutStatus("idle");
      setLoading(false);
    }
  }

  // Mobile keeps the total and the next step on screen; the booking summary
  // otherwise sits below the whole form. Each step's own rules decide when its
  // button is enabled, so the bar can never skip one.
  const hasPrice = !quoteRequest && (serviceType === "transfer" ? Boolean(fareQuote) : Boolean(hourlyQuote));
  const priceText = stage === "vehicle" && !hasSelectedVehicle ? "—" : quoteRequest ? "Quote on request" : hasPrice ? money(payable) : "—";
  useEffect(() => {
    if (!returnToTripEdit || peopleOpen || dateOpen) return;
    // A picker opened from the edit popup has closed: show the popup again.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReturnToTripEdit(false);
    setTripEditOpen(true);
  }, [returnToTripEdit, peopleOpen, dateOpen]);

  // The transfer results screen has its own full-screen layout and Book bar.
  // By the hour: the same screen shows the chosen area with pickup/drop-off pins.
  const hourlyMap = useMemo(() => {
    if (serviceType !== "hourly") return null;
    const geo = HOURLY_AREAS.find((a) => a.slug === (hourlyQuote?.area.id ?? hourlyArea));
    if (!geo) return null;
    return {
      name: geo.name,
      polygons: geo.polygons,
      pickup: hourlyQuote?.pickup ? { lat: hourlyQuote.pickup.lat, lng: hourlyQuote.pickup.lng } : pickupLoc ?? null,
      dropoff: hourlyQuote?.dropoff ? { lat: hourlyQuote.dropoff.lat, lng: hourlyQuote.dropoff.lng } : dropoffLoc ?? null,
    };
  }, [serviceType, hourlyQuote, hourlyArea, pickupLoc, dropoffLoc]);
  const totalSteps = 3;

  const upgradeCandidate = useMemo(() => {
    const currentPrice = quoteSummary?.prices[chosenVehicle.id]?.total ?? chosenVehicle.price;
    if (currentPrice === null) return null;
    const targetId = recommendations.upgrade;
    const next = targetId
      ? pricedVehicles.find((v) => v.id === targetId && v.fits !== false && v.price !== null)
      : pricedVehicles
          .slice(Math.max(0, pricedVehicles.findIndex((v) => v.id === vehicle) + 1))
          .find((v) => v.fits !== false && v.price !== null && v.price > currentPrice);
    if (!next) return null;
    const nextPrice = quoteSummary?.prices[next.id]?.total ?? next.price;
    if (nextPrice === null) return null;
    return nextPrice > currentPrice ? { vehicle: next, delta: nextPrice - currentPrice } : null;
  }, [pricedVehicles, recommendations.upgrade, vehicle, chosenVehicle, quoteSummary]);

  const computedRouteKey =
    stage !== "search" && serviceType === "transfer" && !routeLoading && !fareQuote?.encodedPolyline
      ? JSON.stringify([
          routeInfo?.pickupPlaceId ?? "",
          routeInfo?.dropoffPlaceId ?? "",
          booking.pickup.trim(),
          booking.dropoff.trim(),
        ])
      : "";
  const [computedRoute, setComputedRoute] = useState<{
    key: string;
    quote: Pick<FareQuote, "distanceMeters" | "durationSeconds" | "encodedPolyline" | "pickup" | "dropoff"> | null;
  }>({ key: "", quote: null });
  useEffect(() => {
    if (!computedRouteKey) return;
    const origin = routeInfo?.pickupPlaceId
      ? { placeId: routeInfo.pickupPlaceId }
      : booking.pickup.trim().length >= 3
        ? { address: booking.pickup.trim() }
        : null;
    const destination = routeInfo?.dropoffPlaceId
      ? { placeId: routeInfo.dropoffPlaceId }
      : booking.dropoff.trim().length >= 3
        ? { address: booking.dropoff.trim() }
        : null;
    if (!origin || !destination) return;
    const controller = new AbortController();
    fetch("/api/routes/compute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ origin, destination }),
      signal: controller.signal,
      cache: "no-store",
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { distanceMeters?: number; durationSeconds?: number; encodedPolyline?: string } | null) => {
        if (controller.signal.aborted || !data?.encodedPolyline) return;
        const points = decodePolyline(data.encodedPolyline);
        if (points.length < 2) return;
        const [startLat, startLng] = points[0];
        const [endLat, endLng] = points[points.length - 1];
        setComputedRoute({
          key: computedRouteKey,
          quote: {
            distanceMeters: Number(data.distanceMeters ?? 0),
            durationSeconds: Number(data.durationSeconds ?? 0),
            encodedPolyline: data.encodedPolyline,
            pickup: { latitude: startLat, longitude: startLng },
            dropoff: { latitude: endLat, longitude: endLng },
          },
        });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [computedRouteKey, routeInfo?.pickupPlaceId, routeInfo?.dropoffPlaceId, booking.pickup, booking.dropoff]);
  const fallbackMapRoute = computedRoute.key === computedRouteKey ? computedRoute.quote : null;
  const effectiveMapQuote = useMemo(() => {
    if (fareQuote) {
      return !fareQuote.encodedPolyline && fallbackMapRoute?.encodedPolyline
        ? { ...fareQuote, encodedPolyline: fallbackMapRoute.encodedPolyline }
        : fareQuote;
    }
    return fallbackMapRoute;
  }, [fareQuote, fallbackMapRoute]);

  const mapView = stage === "vehicle" && (serviceType === "transfer" || Boolean(hourlyMap));
  const priceBar =
    mapView || stage === "details" || stage === "payment" ? null : stage === "vehicle"
      ? {
          label: hasSelectedVehicle ? chosenVehicle.name : "Select a vehicle",
          action: !hasSelectedVehicle
            ? "Select a vehicle"
            : quoteRequest
              ? "Request a quote"
              : "Next: Passenger details",
          onClick: () => { if (hasSelectedVehicle) goToStage("details"); },
          disabled: !hasSelectedVehicle || !chosenVehicle.fits
            ? true
            : quoteRequest
            ? false
            : serviceType === "transfer"
              ? !fareQuote || routeLoading || (returnTrip && !(returnFareQuote && quoteSummary))
              : !hourlyQuote,
        }
      : stage === "review" && quoteRequest
          ? {
              label: chosenVehicle.name,
              action: serviceType === "hourly" ? (hourlyRequestSubmitted ? "Request received" : "Request a quote") : "Contact us",
              onClick: () => serviceType === "hourly" ? void submitHourlyRequest() : window.location.assign("/contact"),
              disabled: serviceType === "hourly" && (loading || hourlyRequestSubmitted || !isOnline),
            }
        : stage === "review"
          ? {
              label: chosenVehicle.name,
              action: loading
                ? checkoutStatus === "uploading"
                  ? "Uploading…"
                  : "Verifying…"
                : "Confirm and pay",
              onClick: confirmBooking,
              disabled: loading || !isOnline,
            }
          : null;

  // The search box rows (Daytrip flat hairline layout); reused by the "Edit" sheet on the results screen.
  const searchCard = (compact: boolean) => {
    const travelersText = `${booking.passengers} ${booking.passengers === 1 ? "person" : "people"}, ${booking.luggage} ${booking.luggage === 1 ? "set of bags" : "sets of bags"}`;
    const isHourly = serviceType === "hourly";
    const peopleButton = (
      <button
        type="button"
        onClick={() => setPeopleOpen(true)}
        className={`order-4 block w-full min-w-0 py-3.5 text-left transition ${compact ? "" : "lg:px-4 lg:py-2"}`}
        aria-expanded={peopleOpen}
        aria-controls="passenger-luggage-sheet"
        aria-label={t("hero.travellersLabel", { passengers: booking.passengers, bags: booking.luggage })}
      >
        <span className="block text-[12.5px] font-semibold leading-[18px] text-[#15161C]">
          Travelers &amp; Luggages
        </span>
        <span className="mt-0.5 block truncate text-[15px] font-semibold leading-[22px] text-[#15161C]">
          {travelersText}
        </span>
      </button>
    );
    return (
      <div
        className={
          compact
            ? "overflow-visible rounded-[20px] bg-white px-1 pb-2 pt-1 text-[#15161C]"
            : `overflow-visible rounded-[22px] bg-white px-5 pb-5 pt-2 text-[#15161C] shadow-xl shadow-orange-950/15 lg:grid lg:items-center lg:gap-0 lg:rounded-full lg:px-3 lg:py-2 ${
                isHourly
                  ? "lg:grid-cols-[1.45fr_1.35fr_1fr_1.2fr_auto]"
                  : "lg:grid-cols-[1.35fr_1fr_2fr_1.15fr_auto]"
              }`
        }
      >
        <div className={`flex w-full flex-col overflow-visible bg-white ${compact ? "" : "lg:contents lg:w-auto"}`}>
          <GoogleRoutePicker
            pickup={booking.pickup}
            dropoff={booking.dropoff}
            pickupLabel={isHourly ? "Pick-up" : undefined}
            onPickupChange={(value) => {
              change("pickup", value);
              setFareQuote(null);
              setReturnFareQuote(null);
              setQuoteSummary(null);
            }}
            onDropoffChange={(value) => {
              change("dropoff", value);
              if (isHourly) { setHourlyDropoffId(""); setHourlyQuote(null); }
              else { transferDropoff.current = value; }
              setFareQuote(null);
              setReturnFareQuote(null);
              setQuoteSummary(null);
            }}
            onRouteChange={handleRouteChange}
            pickupOnly={isHourly}
            optionalDropoff={false}
            onDropoffPlaceChange={(id, loc) => {
              if (isHourly) {
                setHourlyDropoffId(id);
              } else {
                transferDropoffPlaceId.current = id;
              }
              setDropoffLoc(loc ?? null);
              setHourlyQuote(null);
            }}
            bounds={isHourly ? areaBounds : null}
            onPickupPlaceChange={(id, loc) => { setPickupPlaceId(id); if (loc !== undefined) setPickupLoc(loc); setHourlyQuote(null); }}
            prefill={routePrefill}
            connectedMobile
          />
          {isHourly ? (
            <>
              {/* Hourly Row 2: Departure (full-width row matching Daytrip By the hour UI) */}
              <div className={`order-2 relative flex min-w-0 items-center border-b border-[#EAECEF] py-3 ${compact ? "" : "lg:border-b-0 lg:border-r lg:border-[#EAECEF] lg:px-4 lg:py-2"}`}>
                <button
                  type="button"
                  onClick={() => setDateOpen(true)}
                  className="min-w-0 flex-1 text-left"
                  aria-expanded={dateOpen}
                >
                  <span className="block text-[12.5px] font-semibold leading-[18px] text-[#15161C]">
                    {t("hero.departure")}
                  </span>
                  {departureSelected ? (
                    <span className="mt-0.5 block truncate text-[15px] font-normal leading-[22px] text-[#15161C]">
                      {shortDate(booking.date, locale)}, {formatTimeLabel(booking.time, locale)}
                    </span>
                  ) : (
                    <span className="mt-0.5 block truncate text-[15px] font-normal leading-[22px] text-[#5B616E]">
                      Add date and time
                    </span>
                  )}
                </button>
                {departureSelected && (
                  <button
                    type="button"
                    onClick={() => {
                      setDepartureSelected(false);
                      setHourlyQuote(null);
                    }}
                    className="relative ml-1 grid size-5 shrink-0 place-items-center rounded-full bg-slate-200 text-slate-700 transition before:absolute before:-inset-3 before:content-[''] hover:bg-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                    aria-label={t("hero.removeDeparture")}
                  >
                    <X size={11} strokeWidth={2.75} aria-hidden="true" />
                  </button>
                )}
              </div>
              {/* Hourly Row 3: Duration (full-width row matching Daytrip By the hour UI) */}
              <div className={`order-3 border-b border-[#EAECEF] ${compact ? "" : "lg:border-b-0 lg:border-r lg:border-[#EAECEF]"}`}>
                <DurationPicker
                  minimal
                  selected={durationSelected}
                  placeholder="How many hours"
                  value={booking.bookedHours}
                  options={Array.from({ length: 7 }, (_, i) => i + 4).filter((h) => !cityToCity || h >= 6)}
                  label={t("hero.duration")}
                  format={(hours) => t("hero.hours", { count: hours })}
                  onChange={(hours) => {
                    setDurationSelected(true);
                    change("bookedHours", hours);
                    setHourlyQuote(null);
                  }}
                  className={`block w-full min-w-0 py-3 text-left ${compact ? "" : "lg:px-4 lg:py-2"}`}
                />
              </div>
            </>
          ) : (
            /* Transfer Row 3: Departure and Return in the same row */
            <div className={`order-3 grid grid-cols-2 items-center border-b border-[#EAECEF] py-3 ${compact ? "" : `lg:border-b-0 lg:border-r lg:border-[#EAECEF] lg:py-2 ${returnTrip ? "lg:grid-cols-2" : "lg:grid-cols-[1.45fr_0.9fr]"}`}`}>
              <div className={`relative flex min-w-0 items-center border-r border-[#EAECEF] pr-2.5 ${compact ? "" : "lg:pl-3.5 lg:pr-2.5"}`}>
                <button
                  type="button"
                  onClick={() => setDateOpen(true)}
                  className="min-w-0 flex-1 text-left"
                  aria-expanded={dateOpen}
                >
                  <span className="block text-[12.5px] font-semibold leading-[18px] text-[#15161C]">
                    {t("hero.departure")}
                  </span>
                  {departureSelected ? (
                    <span className="mt-0.5 block truncate text-[14.5px] font-normal leading-[22px] text-[#15161C]">
                      {shortDate(booking.date, locale)}, {formatTimeLabel(booking.time, locale)}
                    </span>
                  ) : (
                    <span className="mt-0.5 block truncate text-[15px] font-normal leading-[22px] text-[#5B616E]">
                      Add date and time
                    </span>
                  )}
                </button>
                {departureSelected && (
                  <button
                    type="button"
                    onClick={() => {
                      setDepartureSelected(false);
                      setReturnTrip(false);
                      setReturnDateOpen(false);
                      setFareQuote(null);
                      setReturnFareQuote(null);
                      setQuoteSummary(null);
                    }}
                    className="relative ml-1 grid size-5 shrink-0 place-items-center rounded-full bg-slate-200 text-slate-700 transition before:absolute before:-inset-3 before:content-[''] hover:bg-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                    aria-label={t("hero.removeDeparture")}
                  >
                    <X size={11} strokeWidth={2.75} aria-hidden="true" />
                  </button>
                )}
              </div>
              <div className="relative flex min-w-0 items-center pl-3.5 lg:pr-3">
                <button
                  type="button"
                  onClick={() => {
                    if (!departureSelected) setDepartureSelected(true);
                    if (!returnTrip) {
                      setReturnDate(booking.date);
                      setReturnTime(booking.time);
                    }
                    setReturnDateOpen(true);
                  }}
                  className="min-w-0 flex-1 text-left"
                  aria-label={returnTrip ? t("hero.editReturnLabel") : t("hero.addReturnLabel")}
                >
                  <span className={`block text-[12.5px] font-semibold leading-[18px] ${returnTrip ? "text-[#15161C]" : "text-[#5B616E]"}`}>
                    {t("picker.return")}
                  </span>
                  {returnTrip ? (
                    <span className="mt-0.5 block truncate text-[14.5px] font-normal leading-[22px] text-[#15161C]">
                      {shortDate(returnDate, locale)}, {formatTimeLabel(returnTime, locale)}
                    </span>
                  ) : (
                    <span className="mt-0.5 block truncate text-[15px] font-normal leading-[22px] text-[#5B616E]">
                      Optional
                    </span>
                  )}
                </button>
                {returnTrip && (
                  <button
                    type="button"
                    onClick={() => {
                      setReturnTrip(false);
                      setReturnFareQuote(null);
                      setQuoteSummary(null);
                    }}
                    className="relative ml-1 grid size-5 shrink-0 place-items-center rounded-full bg-slate-200 text-slate-700 transition before:absolute before:-inset-3 before:content-[''] hover:bg-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                    aria-label={t("hero.removeReturn")}
                  >
                    <X size={11} strokeWidth={2.75} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          )}
          {peopleButton}
        </div>
        <div className={`mt-2 flex items-center ${compact ? "" : "lg:order-5 lg:mt-0 lg:pl-2"}`}>
          <button
            disabled={loading}
            aria-busy={loading}
            className="flex h-[50px] w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-brand px-8 text-[16px] font-bold text-white shadow-[0_1px_2px_rgba(33,20,10,0.12),inset_0_1px_0_rgba(255,255,255,0.28)] transition duration-150 hover:bg-brand-hover active:scale-[0.985] disabled:cursor-wait disabled:opacity-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 lg:h-[52px] lg:w-auto lg:px-9"
            type="submit"
          >
            {loading && <Loader2 size={17} className="animate-spin" aria-hidden="true" />}
            {loading ? t("hero.calculating") : t("hero.seePrices")}
          </button>
        </div>
      </div>
    );
  };

  return (
    <I18nProvider locale={locale} messages={messages}>
    <main className="font-home min-h-screen bg-white text-ink">
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed inset-x-4 ${priceBar ? "bottom-24 lg:bottom-4" : "bottom-4"} z-[70] mx-auto flex max-w-xl items-center gap-3 rounded-2xl bg-ink px-5 py-4 text-sm font-semibold text-white shadow-2xl`}
        >
          <WifiOff className="shrink-0 text-[#FFB45E]" size={20} />
          <span>{t("notice.offline")}</span>
        </div>
      )}
      {isOnline && recoveryNotice && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed inset-x-4 ${priceBar ? "bottom-24 lg:bottom-4" : "bottom-4"} z-[70] mx-auto flex max-w-xl items-center gap-3 rounded-2xl border border-orange-200 bg-white px-5 py-4 text-sm font-semibold text-ink shadow-2xl`}
        >
          <RefreshCw className="shrink-0 text-brand-deep" size={20} />
          <span className="flex-1">{recoveryNotice}</span>
          <button
            type="button"
            onClick={() => setRecoveryNotice("")}
            className="grid size-10 shrink-0 place-items-center rounded-full bg-orange-50 text-brand-deep"
            aria-label={t("notice.dismiss")}
          >
            <X size={18} />
          </button>
        </div>
      )}
      <section
        data-hero-fullpage={stage === "search" && !hero ? "true" : undefined}
        className={`relative ${
          stage === "search"
            ? !hero
              ? "flex min-h-[calc(100svh-95px)] min-h-[calc(100dvh-95px)] flex-col overflow-hidden bg-[#0E0F12] text-white md:min-h-[calc(100svh-85px)] md:min-h-[calc(100dvh-85px)]"
              : `overflow-hidden bg-brand text-white ${hero.image ? "md:bg-[#0E0F12]" : ""}`
            : "bg-white text-ink"
        }`}
      >
        {stage === "search" ? (
          <SiteHeader overlay storefront={storefront} />
        ) : (
          <header className="relative z-40 h-[63px] w-full bg-brand text-ink sm:h-[69px]">
            <div className="mx-auto flex h-full w-full max-w-[1200px] items-center justify-between px-5">
              {storefront ? (
                <StorefrontCobrandLockup
                  storefront={storefront}
                  homeHref={`/s/${storefront.slug}`}
                  ariaLabel={t("nav.home")}
                  onClick={(event) => handleLogoHomeClick(event, `/s/${storefront.slug}`)}
                />
              ) : (
                <Link
                  href="/"
                  onClick={(event) => handleLogoHomeClick(event, "/")}
                  className="inline-flex shrink-0 text-white"
                  aria-label={t("nav.home")}
                >
                  <WaydidiLogo className="h-[38px] w-[100px] min-[360px]:h-[50px] min-[360px]:w-[132px] sm:h-[43px] sm:w-[112px]" />
                </Link>
              )}
            </div>
          </header>
        )}

        <PartnerLandingBanner
          hasStorefront={Boolean(storefront)}
          onPartnerLoaded={setActivePartner}
          variant={stage === "search" ? "hero-pill" : "bar"}
        />

        {stage === "search" && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
          >
            {hero?.image ? (
              <Image
                src={hero.image}
                alt=""
                fill
                priority
                // The Worker has no Cloudflare Images binding, so the
                // optimizer route would fail; serve the file as-is.
                unoptimized
                className="object-cover object-[65%_30%]"
              />
            ) : (
              <>
                <picture
                  data-hero-layer="transfer"
                  data-active={serviceType !== "hourly" || multiCityOpen ? "true" : "false"}
                  className={`absolute inset-0 block h-full w-full transition-opacity duration-300 motion-reduce:transition-none ${
                    serviceType !== "hourly" || multiCityOpen ? "opacity-100" : "opacity-0"
                  }`}
                >
                  <source
                    media="(max-width: 767px)"
                    srcSet="/hero-home-mobile.webp"
                    type="image/webp"
                  />
                  {/* Restored traveler & driver hero pair (1400x1334 retina mobile / 2000x1334 desktop) */}
                  <img
                    src="/hero-home.webp"
                    alt=""
                    width={2000}
                    height={1334}
                    fetchPriority="high"
                    decoding="async"
                    className="h-full w-full object-cover object-[46%_18%] md:object-[50%_16%] lg:object-[50%_12%]"
                  />
                </picture>
                <picture
                  data-hero-layer="hourly"
                  data-active={serviceType === "hourly" && !multiCityOpen ? "true" : "false"}
                  className={`absolute inset-0 block h-full w-full transition-opacity duration-300 motion-reduce:transition-none ${
                    serviceType === "hourly" && !multiCityOpen ? "opacity-100" : "opacity-0"
                  }`}
                >
                  <source
                    media="(max-width: 767px)"
                    srcSet="/hero-hourly-mobile.webp"
                    type="image/webp"
                  />
                  {/* High-definition Thailand resort & Toyota Alphard WebP pair (1320x1078 retina mobile / 2560x1429 HD desktop), preloaded at low priority for flicker-free tab swap */}
                  <img
                    src="/hero-hourly.webp"
                    alt=""
                    width={2560}
                    height={1429}
                    fetchPriority="low"
                    decoding="async"
                    className="h-full w-full object-cover object-[54%_42%] md:object-[58%_38%] lg:object-[50%_38%]"
                  />
                </picture>
              </>
            )}
            {/* City pages keep dark gradient scrims; homepage full-page hero uses a balanced editorial scrim so nav & headline stay crisp while the HD photo shines clearly. */}
            {hero?.image ? (
              <>
                <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(10,10,12,.88)_0%,rgba(10,10,12,.62)_45%,rgba(10,10,12,.25)_100%)]" />
                <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#0E0F12] to-transparent" />
              </>
            ) : (
              <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(12,14,18,0.46)_0%,rgba(12,14,18,0.16)_38%,rgba(12,14,18,0.14)_64%,rgba(12,14,18,0.42)_100%)]" />
            )}
          </div>
        )}
        {stage === "search" && (
          <div
            className={`relative z-10 mx-auto w-full max-w-[1200px] px-5 animate-in fade-in duration-300 motion-reduce:animate-none ${
              !hero
                ? "flex flex-1 flex-col justify-center pb-[30px] pt-[93px] md:pb-[29px] md:pt-[120px] lg:pb-[45px]"
                : !hero.homeSpacing
                  ? "pb-8 pt-[88px] md:pb-10 md:pt-[120px] lg:pb-12 lg:pt-[128px]"
                  : "pb-[30px] pt-[93px] md:pb-[29px] md:pt-[120px] lg:pb-[45px]"
            }`}
          >
            <div className={hero ? "mb-5 max-w-2xl md:mb-8 md:max-w-[820px]" : "mb-5 max-w-2xl md:mb-8 md:max-w-[820px]"}>
              {hero?.top}
              <h1 className={`${locale === "en" ? "" : "text-balance "}${hero ? "font-semibold tracking-[-.03em] md:tracking-[-.02em]" : "font-semibold tracking-[-.02em] [text-shadow:0_2px_12px_rgba(0,0,0,0.45)]"} ${hero ? "mt-3 text-[32px] leading-[1.1] sm:text-[44px]" : "text-[calc(26px-0.5pt)] leading-[1.2] sm:text-[calc(32px-0.5pt)] md:text-[calc(38px-0.5pt)]"}`}>
                {hero?.title ?? t("hero.title")}
              </h1>
              {hero?.subtitle && (
                <p className="mt-3 text-[14px]/[1.33] font-medium text-white sm:text-[20px]/[1.15] md:mt-8 md:font-normal md:text-white/90 lg:mt-10">
                  {hero.subtitle}
                </p>
              )}
            </div>
            <form id="booking-search" onSubmit={search} className="font-search w-full scroll-mt-28">
              <HeroServiceTabs
                activeTab={multiCityOpen ? null : serviceType}
                transferLabel={t("hero.transfer")}
                hourlyLabel={t("hero.hourly")}
                onSelect={(tab) => {
                  showMultiCity(false);
                  if (tab === "transfer") {
                    if (serviceType === "hourly") {
                      const restoredDropoff = transferDropoff.current;
                      const restoredDropoffId = transferDropoffPlaceId.current;
                      const restoredPickupId = pickupPlaceId || routeInfo?.pickupPlaceId || "";
                      change("dropoff", restoredDropoff);
                      setHourlyDropoffId("");
                      if (restoredPickupId && restoredDropoffId) {
                        const samePair =
                          routeInfo?.pickupPlaceId === restoredPickupId &&
                          routeInfo?.dropoffPlaceId === restoredDropoffId;
                        setRouteInfo({
                          distance: samePair ? routeInfo.distance : "",
                          duration: samePair ? routeInfo.duration : "",
                          distanceMeters: samePair ? routeInfo.distanceMeters : 0,
                          durationSeconds: samePair ? routeInfo.durationSeconds : 0,
                          pickupPlaceId: restoredPickupId,
                          dropoffPlaceId: restoredDropoffId,
                        });
                        setRoutePrefill({
                          pickupPlaceId: restoredPickupId,
                          dropoffPlaceId: restoredDropoffId,
                          nonce: Date.now(),
                        });
                      } else if (restoredPickupId) {
                        setRoutePrefill({ pickupPlaceId: restoredPickupId, nonce: Date.now() });
                      }
                    }
                    setServiceType("transfer");
                    setHourlyQuote(null);
                    setQuoteRequest(false);
                  } else {
                    if (serviceType !== "hourly") {
                      transferDropoff.current = booking.dropoff;
                      transferDropoffPlaceId.current = routeInfo?.dropoffPlaceId || transferDropoffPlaceId.current;
                      change("dropoff", "");
                      setHourlyDropoffId("");
                    }
                    setServiceType("hourly");
                    setFareQuote(null);
                    setQuoteRequest(false);
                    setPricingMessage("");
                  }
                }}
              />
              {multiCityOpen ? <MultiCityForm t={t} /> : searchCard(false)}
              {/* Under the search box, like Daytrip's "+ Multi-city trip". Keep the slot reserved on By the hour so the hero height and background photo never shift when switching tabs. */}
              {multiCity && !multiCityOpen && (
                serviceType === "transfer" ? (
                  <button type="button" onClick={() => showMultiCity(true)} className="relative mt-4 inline-flex h-10 cursor-pointer items-center gap-2 rounded-full px-1.5 text-[16px] font-medium text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.55)] before:absolute before:-inset-1 before:content-[''] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><Plus size={18} aria-hidden="true" />{t("multiCity.button")}</button>
                ) : (
                  <div className="mt-4 h-10" aria-hidden="true" />
                )
              )}
              <DateTimePicker
                open={dateOpen}
                kind="departure"
                date={booking.date}
                time={booking.time}
                onDateChange={(value) => { change("date", value); setFareQuote(null); setReturnFareQuote(null); setQuoteSummary(null); }}
                onTimeChange={(value) => { change("time", value); setFareQuote(null); setReturnFareQuote(null); setQuoteSummary(null); }}
                min={minPickupDate}
                minTime={minPickupTime}
                onOpenChange={setDateOpen}
                onDone={() => {
                  setDepartureSelected(true);
                  setDateOpen(false);
                  setPricingMessage("");
                }}
              />
              <DateTimePicker
                open={returnDateOpen}
                kind="return"
                date={returnDate}
                time={returnTime}
                onDateChange={(value) => { setReturnDate(value); setReturnFareQuote(null); setQuoteSummary(null); }}
                onTimeChange={(value) => { setReturnTime(value); setReturnFareQuote(null); setQuoteSummary(null); }}
                min={booking.date}
                minTime={booking.time}
                onOpenChange={setReturnDateOpen}
                onDone={() => {
                  setReturnTrip(true);
                  setReturnDateOpen(false);
                }}
              />
              {savedPlaces.length > 0 && (
                // Signed-in customers: tap a saved place, then choose pickup or drop-off.
                <div className="mt-3 flex flex-wrap items-center gap-2" aria-label={t("saved.places")}>
                  <span className="text-sm font-medium text-white/90">{t("saved.places")}:</span>
                  {savedPlaces.map((place) => (
                    <span key={place.id} className="relative">
                      <button
                        type="button"
                        onClick={() => setPlaceMenu(placeMenu === place.id ? null : place.id)}
                        aria-expanded={placeMenu === place.id}
                        title={place.address}
                        className="inline-flex max-w-[200px] items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-2 text-sm font-medium text-slate-800 shadow-sm hover:bg-white"
                      >
                        <MapPin size={15} className="shrink-0 text-brand" aria-hidden="true" />
                        <span className="truncate">{place.label}</span>
                      </button>
                      {placeMenu === place.id && (
                        <span className="absolute left-0 top-full z-30 mt-2 grid w-48 rounded-2xl bg-white p-1.5 text-sm text-slate-800 shadow-xl">
                          <button type="button" onClick={() => applySavedPlace(place, "pickup")} className="rounded-xl px-3 py-2.5 text-left hover:bg-orange-50">{t("saved.setPickup")}</button>
                          {serviceType !== "hourly" && <button type="button" onClick={() => applySavedPlace(place, "dropoff")} className="rounded-xl px-3 py-2.5 text-left hover:bg-orange-50">{t("saved.setDropoff")}</button>}
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              )}
              {!fareQuote && pricingMessage && (
                <div
                  role="alert"
                  aria-live="polite"
                  className="mt-3 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950 shadow-sm animate-in fade-in slide-in-from-top-1 duration-200 motion-reduce:animate-none"
                >
                  <AlertCircle size={18} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
                  <span>{pricingMessage}</span>
                </div>
              )}
              {hourlyQuote && <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-white px-4 py-3 text-sm font-semibold leading-snug text-slate-800"><span className="size-3 shrink-0 rounded-full bg-brand"/><strong>{t("hero.hourlyDriverSummary", { hours: hourlyQuote.bookedHours })}</strong><span>{hourlyQuote.area.name}</span><span className="font-normal text-slate-600">Fuel &amp; highway tolls included within city zone · Parking, attraction tickets &amp; intercity day trips extra · Price held for 30 minutes</span></div>}
            </form>
          </div>
        )}
      </section>

      {["vehicle", "flight", "details", "payment"].includes(stage) && (
        <>
          {/* "Edit" on the results/step screens: the homepage search box, without the service tabs. */}
          <Sheet open={routeEditOpen} onOpenChange={(open) => { if (!open && (dateOpen || returnDateOpen || peopleOpen)) return; setRouteEditOpen(open); }}>
            <SheetContent
              side="bottom"
              showCloseButton={false}
              className="font-search max-h-[92dvh] overflow-y-auto rounded-t-[28px] border-0 bg-white px-4 pb-[max(20px,env(safe-area-inset-bottom))] pt-3 text-ink sm:px-6 lg:left-1/2 lg:max-w-xl lg:-translate-x-1/2"
            >
              <div className="mx-auto h-1.5 w-12 rounded-full bg-slate-300" aria-hidden="true" />
              <SheetHeader className="flex-row items-center justify-between px-0 pb-2 pt-4 text-left">
                <SheetTitle className="font-home text-2xl font-semibold tracking-[-.02em]">{t("edit.title")}</SheetTitle>
                <button type="button" onClick={() => setRouteEditOpen(false)} className="grid size-10 place-items-center rounded-full bg-slate-100 text-slate-700" aria-label="Close"><X size={20} /></button>
              </SheetHeader>
              <form onSubmit={(event) => { setRouteEditOpen(false); void search(event); }}>
                {searchCard(true)}
              </form>
            </SheetContent>
          </Sheet>
          <Sheet open={tripEditOpen} onOpenChange={setTripEditOpen}>
            <SheetContent
              side="bottom"
              showCloseButton={false}
              className="font-home rounded-t-[28px] border-0 bg-white px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3 text-ink sm:px-8 lg:left-1/2 lg:max-w-xl lg:-translate-x-1/2"
            >
              <div className="mx-auto h-1.5 w-12 rounded-full bg-slate-300" aria-hidden="true" />
              <SheetHeader className="flex-row items-center justify-between px-0 pb-1 pt-4 text-left">
                <SheetTitle className="text-2xl font-semibold tracking-[-.02em]">{t("edit.title")}</SheetTitle>
                <button type="button" onClick={() => setTripEditOpen(false)} className="grid size-10 place-items-center rounded-full bg-slate-100 text-slate-700" aria-label="Close"><X size={20} /></button>
              </SheetHeader>
              {/* Same rows as the homepage search box. */}
              <div className="mt-2 grid gap-2 rounded-[22px] bg-white">
                <button type="button" onClick={() => { setTripEditOpen(false); setReturnToTripEdit(true); setPeopleOpen(true); }} className="flex min-h-14 w-full items-center justify-between rounded-[14px] border border-slate-200 bg-white px-4 py-2 text-left">
                  <span className="flex items-center gap-3.5 text-base text-slate-950">
                    <span className="flex items-center gap-3"><Users size={20} className="shrink-0" aria-hidden="true" /> {booking.passengers}</span>
                    <span className="flex items-center gap-2"><Luggage size={20} className="shrink-0" aria-hidden="true" /> {booking.luggage}</span>
                  </span>
                  <ChevronDown aria-hidden="true" />
                </button>
                <button type="button" onClick={() => { setTripEditOpen(false); setReturnToTripEdit(true); setDateOpen(true); }} className="flex min-h-14 w-full items-center gap-3 rounded-[14px] border border-slate-200 bg-white px-4 py-2 text-left">
                  <CalendarCheck className="shrink-0 text-charcoal max-[359px]:hidden lg:max-xl:hidden" size={20} aria-hidden="true" />
                  <span className="min-w-0 text-slate-950">
                    <span className="block text-[16px] leading-[21px]">{shortDate(booking.date, locale)}</span>
                    <span className="block text-[14px] leading-[18px]">{formatTimeLabel(booking.time, locale)}</span>
                  </span>
                  <ChevronDown className="ml-auto" aria-hidden="true" />
                </button>
              </div>
              <button
                type="button"
                onClick={async () => {
                  setTripEditOpen(false);
                  // Live pricing depends on the pickup time, so re-quote; the
                  // prototype route keeps its sample prices.
                  if (!demoRoute && routeInfo?.pickupPlaceId && routeInfo.dropoffPlaceId) await calculateTransferQuotes(routeInfo);
                }}
                className="mt-4 flex min-h-[52px] w-full items-center justify-center rounded-[14px] bg-brand text-base font-semibold text-white shadow-lg shadow-orange-900/20 transition hover:bg-brand-hover"
              >
                Update trip
              </button>
            </SheetContent>
          </Sheet>
          <DateTimePicker
            open={dateOpen}
            kind="departure"
            date={booking.date}
            time={booking.time}
            onDateChange={(value) => change("date", value)}
            onTimeChange={(value) => change("time", value)}
            min={minPickupDate}
            minTime={minPickupTime}
            onOpenChange={setDateOpen}
            onDone={() => {
              setDepartureSelected(true);
              setDateOpen(false);
              if (!routeEditOpen && !tripEditOpen) setRequoteDeparture(true);
            }}
          />
          {/* Return picker for the Edit sheet's "Add return". */}
          <DateTimePicker
            open={returnDateOpen}
            kind="return"
            date={returnDate}
            time={returnTime}
            onDateChange={(value) => { setReturnDate(value); setReturnFareQuote(null); setQuoteSummary(null); }}
            onTimeChange={(value) => { setReturnTime(value); setReturnFareQuote(null); setQuoteSummary(null); }}
            min={booking.date}
            minTime={booking.time}
            onOpenChange={setReturnDateOpen}
            onDone={() => { setReturnTrip(true); setReturnDateOpen(false); if (!routeEditOpen) setRequoteReturn(true); }}
          />
        </>
      )}

      <Sheet open={peopleOpen} onOpenChange={setPeopleOpen}>
        <SheetContent
          id="passenger-luggage-sheet"
          side="bottom"
          showCloseButton={false}
          className="font-home max-h-[92dvh] overflow-y-auto rounded-t-[28px] border-0 bg-white px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-3 text-ink data-[state=open]:duration-500 motion-reduce:duration-0 sm:px-7 lg:left-1/2 lg:max-w-xl lg:-translate-x-1/2"
        >
          <div className="mx-auto h-1 w-12 rounded-full bg-slate-300" aria-hidden="true" />
          <SheetHeader className="flex-row items-center justify-between px-0 pb-2 pt-4 text-left">
            <SheetTitle className="text-[22px] font-bold tracking-[-.02em] sm:text-[26px]">
              Travelers
            </SheetTitle>
            <button
              type="button"
              onClick={() => setPeopleOpen(false)}
              className="grid size-10 place-items-center rounded-full bg-slate-100 text-brand-deep transition hover:bg-orange-50"
              aria-label={t("pax.close")}
            >
              <X size={20} />
            </button>
          </SheetHeader>

          <div className="grid gap-5 py-3">
            <SheetCounter
              label={t("pax.adults")}
              description={t("pax.adultsHint")}
              value={adultPassengers}
              min={1}
              max={MAX_GROUP_PASSENGERS - childPassengers}
              onChange={changeAdults}
            />
            <SheetCounter
              label={t("pax.children")}
              description={t("pax.childrenHint")}
              value={childPassengers}
              min={0}
              max={MAX_GROUP_PASSENGERS - adultPassengers}
              onChange={changeChildren}
            />
            <SheetCounter
              label={t("pax.extraBags")}
              description={t("pax.extraBagsHint")}
              value={extraBagSets}
              min={0}
              max={Math.max(0, MAX_GROUP_BAGS - (adultPassengers + childPassengers))}
              onChange={changeExtraBags}
            />
          </div>

          <p className="text-[12.5px] leading-5 text-slate-500">
            {t("pax.note")}
          </p>

          <div className="mt-4 rounded-2xl bg-[#F5F6F8] px-4 py-3.5">
            <p className="text-[12.5px] font-medium text-slate-500">{t("pax.groupCanBring")}</p>
            <ul className="mt-2.5 grid gap-2 text-[14px] text-ink">
              <li className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2.5 font-medium">
                  <Luggage size={16} className="shrink-0 text-slate-600" aria-hidden="true" />
                  {t("pax.checkedBags", { count: booking.luggage })}
                </span>
                <span className="text-[13px] text-slate-500">29 × 21 × 11 in</span>
              </li>
              <li className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2.5 font-medium">
                  <Briefcase size={16} className="shrink-0 text-slate-600" aria-hidden="true" />
                  {t("pax.carryOn", { count: booking.luggage })}
                </span>
                <span className="text-[13px] text-slate-500">22 × 14 × 9 in</span>
              </li>
            </ul>
          </div>

          <button
            type="button"
            onClick={() => setPeopleOpen(false)}
            className="mt-5 min-h-[48px] w-full rounded-full bg-brand px-6 text-[16px] font-bold text-white transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
          >
            {t("common.done")}
          </button>
        </SheetContent>
      </Sheet>

      {stage === "review" && <div className="bg-slate-50 px-4 py-5"><CheckoutSummary cancellationOption={cancellationSettings.enabled?effectiveCancellationOption:undefined} fullRefundHours={cancellationSettings.fullRefundHours} booking={booking} vehicle={chosenVehicle.name} returnTrip={returnTrip} returnDate={returnDate} returnTime={returnTime}/></div>}
      {/* Keyed by stage so each step fades in rather than swapping abruptly. */}
      <div key={stage} className="animate-in fade-in slide-in-from-bottom-2 duration-300 motion-reduce:animate-none">
      {stage === "account" && isStagingOnlyBuild() && (
        <AccountGateStep
          serviceType={serviceType}
          pickup={booking.pickup}
          dropoff={booking.dropoff}
          bookedHours={booking.bookedHours}
          onBeforeGoogleOAuth={() => persistRecoveryDraft("vehicle")}
          onSignedIn={async () => {
            signedInRef.current = true;
            setSignedIn(true);
            await refreshAccountSession();
            goToStage("vehicle");
          }}
          onChangeDestination={() => goToStage("search")}
        />
      )}
      {stage === "vehicle" && (
        serviceType === "transfer" || hourlyMap ? <BookingResultsMap
          area={hourlyMap}
          hourly={serviceType === "hourly" ? { hours: hourlyQuote?.bookedHours ?? booking.bookedHours, itinerary: hourlyQuote?.area.name ?? hourlyMap?.name ?? hourlyArea, serviceArea: hourlyQuote?.serviceArea ?? hourlyMap?.name ?? hourlyArea, overtimeRate: hourlyQuote?.prices[chosenVehicle.id]?.extraHourRate ?? 0, averageDurationMinutes: hourlyQuote?.averageDurationMinutes } : undefined}
          quoteRequest={quoteRequest}
          quoteRequestNote={hourlyRequestNote}
          pickup={booking.pickup}
          dropoff={hourlyMap ? (booking.dropoff.trim() || booking.pickup) : booking.dropoff}
          date={booking.date}
          time={booking.time}
          vehicles={pricedVehicles.map(v=>({...v,bestForYou:v.id===recommendations.best}))}
          selectedVehicle={vehicle}
          quote={hourlyMap ? null : effectiveMapQuote}
          returnQuote={hourlyMap ? null : returnFareQuote}
          returnDate={returnDate}
          returnTime={returnTime}
          returnTrip={hourlyMap ? false : returnTrip}
          priceBreakdown={quoteSummary?.prices}
          checkoutReady={serviceType === "hourly" ? Boolean(hourlyQuote) || quoteRequest : quoteRequest || !returnTrip || Boolean(returnFareQuote && quoteSummary)}
          loading={serviceType === "hourly" ? loading : routeLoading}
          searchCycle={searchCycle}
          error={pricingMessage}
          onSelectVehicle={setVehicle}
          onEdit={() => goToStage("search")}
          onEditDate={() => setDateOpen(true)}
          onEditRoute={() => setRouteEditOpen(true)}
          onAddReturn={() => {
            if (!returnTrip) { setReturnDate(booking.date); setReturnTime(booking.time); }
            setReturnDateOpen(true);
          }}
          onRetry={retryRoute}
          passengers={booking.passengers}
          luggage={booking.luggage}
          onEditTrip={() => setPeopleOpen(true)}
          childSeats={booking.childSeats}
          exchangeStop={exchangeStop}
          ferryHotelPeople={ferryHotelPick}
          memberTier={memberTier}
          giftVouchers={vouchers}
          onExtrasChange={(extras) => { setExchangeStop(extras.exchangeStop); setFerryHotel(extras.ferryHotelPeople); setBooking((current) => ({ ...current, childSeats: extras.childSeats })); }}
          totalSteps={totalSteps}
          nextStepLabel="Passenger details"
          onContinue={() => { if (hasSelectedVehicle) goToStage("details"); }}
        /> : <section className="bg-white">
          <div className="mx-auto max-w-[760px] px-5 py-8 lg:py-12">
            <button
              type="button"
              onClick={() => goToStage("search")}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-slate-100 px-4 text-sm font-bold text-ink transition hover:bg-slate-200"
            >
              <ArrowLeft size={16} aria-hidden="true" /> Edit search
            </button>
            <h1 className="mt-5 text-3xl font-black tracking-[-.03em] text-ink sm:text-4xl">
              {serviceType === "hourly" ? `Select your ${booking.bookedHours}-hour ride` : "Select your ride"}
            </h1>
            {quoteRequest && (
              <div className="mt-5 rounded-2xl border border-orange-200 bg-cream p-4 text-sm leading-6 text-ink">
                <p className="font-bold">Custom quote route</p>
                <p className="mt-1 text-ink/80">
                  This route is priced by our operations team. Choose your vehicle and add your trip details — we&apos;ll confirm your exact fixed price before any payment.
                </p>
                <p className="mt-2 truncate text-ink/70">
                  {booking.pickup}
                  {booking.dropoff && ` → ${booking.dropoff}`}
                </p>
              </div>
            )}
            {hourlyQuote && (() => { const geo = HOURLY_AREAS.find((a) => a.slug === hourlyQuote.area.id); return <>
              {geo && <div className="mt-5"><HourlyAreaMap area={geo} pickup={hourlyQuote.pickup ?? null} dropoff={hourlyQuote.dropoff ?? null} /></div>}
              <dl className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
                <div className="min-w-0 rounded-2xl bg-brand-soft p-3 sm:p-4">
                  <dt className="text-[11px] font-bold uppercase tracking-[.08em] text-slate-500 sm:text-xs">{hourlyQuote.cityToCity ? "City-to-city" : "Area"}</dt>
                  <dd className="mt-1 truncate text-base font-black text-ink sm:text-lg">{hourlyQuote.area.name}</dd>
                </div>
                <div className="min-w-0 rounded-2xl bg-brand-soft p-3 sm:p-4">
                  <dt className="text-[11px] font-bold uppercase tracking-[.08em] text-slate-500 sm:text-xs">Duration</dt>
                  <dd className="mt-1 truncate text-base font-black text-ink sm:text-lg">{hourlyQuote.bookedHours} {hourlyQuote.bookedHours === 1 ? "hour" : "hours"}</dd>
                </div>
                <div className="min-w-0 rounded-2xl bg-brand-soft p-3 sm:p-4">
                  <dt className="text-[11px] font-bold uppercase tracking-[.08em] text-slate-500 sm:text-xs">Drop-off</dt>
                  <dd className="mt-1 truncate text-base font-black text-ink sm:text-lg">{hourlyQuote.dropoff ? shortPlaceName(hourlyQuote.dropoff.text) : "Flexible itinerary within the pickup city"}</dd>
                </div>
              </dl>
              {hourlyQuote.cityToCity && <p className="mt-3 rounded-2xl bg-cream px-4 py-3 text-sm text-ink">{hourlyQuote.area.name} · Same hourly price in both directions. Minimum 6 hours.</p>}
              <p className="mt-3 text-sm leading-relaxed text-slate-600">Fuel &amp; highway tolls included within city zone · Parking, attraction tickets &amp; intercity day trips extra · Price held for 30 minutes. Overtime: {money(hourlyQuote.prices[chosenVehicle.id]?.extraHourRate ?? 0)}/hour; the first 15 minutes are free, then each started hour is charged.</p>
            </>; })()}
            <h2 className="mt-8 text-sm font-black uppercase tracking-[.12em] text-ink">Choose your ride</h2>
            <div className="mt-3">
              <SkeletonReveal
                loading={!quoteRequest && (loading || routeLoading)}
                cycleKey={searchCycle}
                skeleton={<VehicleResultsSkeleton count={4} />}
              >
                <div className="space-y-3">
                  {pricedVehicles.map((item) => (
                    <VehicleOption
                      key={item.id}
                      item={{...item,bestForYou:item.id===recommendations.best}}
                      active={vehicle === item.id}
                      disabled={!hourlyQuote && !quoteRequest}
                      note={serviceType === "hourly" ? `${booking.bookedHours} hours` : undefined}
                      priceText={quoteRequest ? "On request" : undefined}
                      onSelect={() => setVehicle(vehicle === item.id ? "" : item.id)}
                    />
                  ))}
                </div>
              </SkeletonReveal>
            </div>
            <button
              type="button"
              onClick={() => { if (hasSelectedVehicle) goToStage("payment"); }}
              disabled={!hasSelectedVehicle || (!hourlyQuote && !quoteRequest)}
              className="mt-6 hidden min-h-14 w-full items-center justify-center gap-2 rounded-full bg-brand text-base font-black text-white shadow-lg shadow-orange-900/15 transition hover:bg-brand-hover disabled:opacity-50 lg:flex"
            >
              {hasSelectedVehicle ? (
                <>Continue with {chosenVehicle.name} <ArrowRight size={18} aria-hidden="true" /></>
              ) : (
                "Select a vehicle"
              )}
            </button>
            <p className="mt-3 text-center text-xs text-slate-500">
              {quoteRequest ? "Private driver · price confirmed before payment" : "Private driver · price held for 30 minutes"}
            </p>
          </div>
        </section>
      )}

      {stage === "details" && (
        <BookingDetailsStep
          booking={booking}
          quoteRequired={quoteRequest}
          change={change}
          fieldErrors={fieldErrors}
          savedTravellers={savedTravellers}
          signedIn={signedIn}
          savedBilling={savedBilling}
          saveBilling={saveBilling}
          onSaveBillingChange={setSaveBilling}
          applyTraveller={(traveller) => setBooking((current) => ({
            ...current,
            name: traveller.name,
            surname: traveller.surname,
            email: traveller.email || current.email,
            phone: traveller.phone || current.phone,
            specialRequests: traveller.notes && !current.specialRequests ? traveller.notes : current.specialRequests,
          }))}
          total={quoteRequest && !demoRoute ? "Quote on request" : money(payable)}
          stepNumber={2}
          totalSteps={totalSteps}
          vehicleName={chosenVehicle.name}
          returnTrip={returnTrip}
          returnDate={returnDate}
          returnTime={returnTime}
          quote={hourlyMap ? null : effectiveMapQuote}
          area={hourlyMap}
          onEditDate={() => setDateOpen(true)}
          onEditRoute={() => setRouteEditOpen(true)}
          onEditTrip={() => setPeopleOpen(true)}
          cancellationSettings={cancellationSettings}
          cancellationOption={effectiveCancellationOption}
          onCancellationChange={(value) => {
            setCancellationOption(value);
            setPromo(null);
            setAutoPromoTried(false);
          }}
          baseFare={chosenBasePrice}
          onlinePayment={false}
          cancellationNoticeHours={cancellationNoticeHours}
          upgradeVehicle={upgradeCandidate?.vehicle ?? null}
          upgradeDelta={upgradeCandidate?.delta ?? 0}
          onUpgradeVehicle={(id) => setVehicle(id)}
          routeStopsSlot={
            <>
              <DelegatedBookingFields
                value={delegatedBooking}
                errors={delegatedErrors}
                onChange={(next) => {
                  setDelegatedBooking(next);
                  setDelegatedErrors({});
                }}
              />
              {!quoteRequest ? (
                <RouteStopChoice
                  offers={routeStopOffers}
                  selected={routeStopIds}
                  onToggle={id => setStopSelection(current => toggleRouteStop(current, routeStopKey, id))}
                  totalMinor={routeStopsTotalMinor}
                  pending={routeStopsPending}
                  error={routeStopsError}
                />
              ) : null}
            </>
          }
          onBack={() => goToStage("vehicle")}
          onValidateDetails={validateDetailsStep}
          onContinue={continueToPayment}
        />
      )}
      {stage === "payment" && (
        <section className="min-h-[calc(100svh-64px)] bg-canvas pb-24">
          <BookingStepHeader
            title="Checkout"
            nextLabel={quoteRequest ? "Submit request" : "Confirmation"}
            stepNumber={3}
            totalSteps={totalSteps}
            onBack={() => goToStage("details")}
            pickup={booking.pickup}
            dropoff={hourlyMap ? (booking.dropoff.trim() || booking.pickup) : booking.dropoff}
            date={booking.date}
            time={booking.time}
            passengers={booking.passengers}
            luggage={booking.luggage}
            vehicleName={chosenVehicle.name}
            flightNumber={booking.flightNumber}
            returnTrip={returnTrip}
            returnDate={returnDate}
            returnTime={returnTime}
            quote={hourlyMap ? null : effectiveMapQuote}
            area={hourlyMap}
            onEditDate={() => setDateOpen(true)}
            onEditRoute={() => setRouteEditOpen(true)}
            onEditTrip={() => setPeopleOpen(true)}
          />
          <div className="mx-auto grid max-w-[1140px] items-start gap-6 px-4 pt-5 sm:px-6 lg:grid-cols-[1fr_420px]">
            {/* Step 3 Checkout — selectable payment method */}
            <div className="rounded-[22px] border border-[#E6E4DF] bg-white p-5 shadow-sm sm:p-6">
              <h2 className="flex items-center gap-3 text-[20px] font-black tracking-[-.02em] text-ink"><Wallet size={22} className="text-brand-deep" aria-hidden="true" />{quoteRequest ? "Request your itinerary quote" : "Payment method"}</h2>
              {quoteRequest ? <p className="mt-5 text-sm text-slate-600">Operations will confirm your itinerary, availability and price before you complete payment.</p> : (
                <>
                  <div
                    role="radiogroup"
                    aria-label="Payment method"
                    className="mt-5 grid gap-3"
                    onKeyDown={(event) => {
                      if (!["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft"].includes(event.key)) return;
                      if (!(event.target instanceof HTMLElement) || event.target.getAttribute("role") !== "radio") return;
                      event.preventDefault();
                      const idx = CHECKOUT_PAYMENT_CHOICES.findIndex((c) => c.id === paymentChoice);
                      const delta = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1;
                      const next = CHECKOUT_PAYMENT_CHOICES[(idx + delta + CHECKOUT_PAYMENT_CHOICES.length) % CHECKOUT_PAYMENT_CHOICES.length];
                      selectPaymentChoice(next.id);
                      const target = event.currentTarget.querySelector<HTMLButtonElement>(`[data-payment-choice="${next.id}"]`);
                      target?.focus();
                    }}
                  >
                    {CHECKOUT_PAYMENT_CHOICES.map((opt) => {
                      const on = paymentChoice === opt.id;
                      return (
                        <div
                          key={opt.id}
                          data-payment-card={opt.id}
                          className={`overflow-hidden rounded-2xl border-2 transition ${
                            on
                              ? "border-brand bg-brand-wash/45 shadow-sm"
                              : "border-[#E6E4DF] bg-white hover:border-slate-300 hover:bg-slate-50/60"
                          }`}
                        >
                          <button
                            type="button"
                            role="radio"
                            aria-checked={on}
                            tabIndex={on ? 0 : -1}
                            data-payment-choice={opt.id}
                            onClick={() => selectPaymentChoice(opt.id)}
                            className="flex min-h-[64px] w-full items-center justify-between gap-3 p-4 text-left sm:px-5"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <span
                                aria-hidden="true"
                                className={`grid size-5 shrink-0 place-items-center rounded-full border-2 transition ${
                                  on ? "border-brand bg-white" : "border-slate-300 bg-white"
                                }`}
                              >
                                {on && <span className="size-2.5 rounded-full bg-brand" />}
                              </span>
                              <span className="min-w-0">
                                <strong className="block text-[15px] font-black leading-snug text-ink sm:text-[16px]">{opt.title}</strong>
                                <span className="mt-0.5 block text-[13px] leading-snug text-slate-600">{opt.subtitle}</span>
                              </span>
                            </div>
                            {opt.id === "wise" && (
                              <span className="flex h-[32px] shrink-0 items-center justify-center rounded-[7px] bg-[#163300] px-2.5 shadow-[0_1px_3px_rgba(33,20,10,0.14)]" aria-hidden="true">
                                <Image src="/payments/wise.webp" alt="Wise" width={66} height={15} unoptimized className="h-[14px] w-auto object-contain" />
                              </span>
                            )}
                            {opt.id === "revolut" && (
                              <span className="flex h-[32px] shrink-0 items-center justify-center rounded-[7px] border border-slate-200/80 bg-white px-2.5 shadow-[0_1px_3px_rgba(33,20,10,0.10)]" aria-hidden="true">
                                <Image src="/payments/revolut.webp" alt="Revolut" width={66} height={15} unoptimized className="h-[13px] w-auto object-contain" />
                              </span>
                            )}
                            {opt.id === "thai_bank" && (
                              <span className="flex h-[32px] shrink-0 items-center justify-center rounded-[7px] bg-[#113566] px-2.5 text-[11px] font-black tracking-tight text-white shadow-[0_1px_3px_rgba(33,20,10,0.14)]" aria-hidden="true">
                                PromptPay
                              </span>
                            )}
                            {opt.id === "cash" && (
                              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-emerald-100 text-[15px] font-black text-emerald-800 ring-1 ring-emerald-200" aria-hidden="true">
                                ฿
                              </span>
                            )}
                          </button>
                          {on && (
                            <div className="border-t border-black/8 px-4 pb-4 pt-3 sm:px-5 sm:pb-5">
                              <p className="text-[13px] leading-5 text-slate-600">
                                {opt.helperNote}
                              </p>
                              {(opt.id === "wise" || opt.id === "revolut") && (
                                <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200/90 bg-emerald-50/80 px-3.5 py-2.5 text-[12.5px] font-semibold text-emerald-900">
                                  <MessageCircle size={15} className="shrink-0 text-emerald-700" aria-hidden="true" />
                                  <span>Opens WhatsApp with your reference, route, vehicle, and total fare ready to send.</span>
                                </div>
                              )}
                              {opt.id === "thai_bank" && (
                                <BankTransferPanel
                                  rail={opt.id}
                                  mode="checkout"
                                  amountThb={payable}
                                  selectedFile={paymentSlipFile}
                                  onSelectFile={setPaymentSlipFile}
                                />
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-[12.5px] leading-5 text-slate-600">
                    <ShieldCheck size={16} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                    <span>Online card checkout via Payso is coming soon. Zero hidden fees on Wise, Revolut, PromptPay, and cash.</span>
                  </p>
                </>
              )}
              <label className="mt-6 flex cursor-pointer items-start gap-3 text-[14px] leading-6 text-slate-700">
                <input
                  data-booking-field="termsAccepted"
                  aria-invalid={Boolean(fieldErrors.termsAccepted)}
                  aria-describedby={fieldErrors.termsAccepted ? "terms-error" : undefined}
                  type="checkbox"
                  required
                  checked={booking.termsAccepted}
                  onChange={(event) => change("termsAccepted", event.target.checked)}
                  className="mt-1 size-4 shrink-0 accent-brand"
                />
                <span>
                  I agree to the <a href="/terms" target="_blank" className="font-semibold text-brand-deep underline underline-offset-2">booking terms</a> and <a href="/refund-policy" target="_blank" className="font-semibold text-brand-deep underline">cancellation policy</a>, and acknowledge the <a href="/privacy" target="_blank" className="font-semibold text-brand-deep underline underline-offset-2">privacy notice</a>.
                </span>
              </label>
              {fieldErrors.termsAccepted && <p id="terms-error" role="alert" className="mt-2 text-sm font-semibold text-danger">{fieldErrors.termsAccepted}</p>}
              {error && (
                <div role="alert" className="mt-5 rounded-2xl bg-danger-soft p-4 text-sm font-semibold text-danger">
                  <p>{error}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={continueToReview} disabled={!isOnline} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-4 text-white disabled:opacity-50"><RefreshCw size={16} /> Review summary</button>
                    <button type="button" onClick={() => { setError(""); goToStage("vehicle"); }} className="min-h-11 rounded-full border border-red-200 bg-white px-4 text-danger">Change ride</button>
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={quoteRequest ? (serviceType === "hourly" ? () => void submitHourlyRequest() : continueToReview) : confirmBooking}
                disabled={loading || !isOnline || (quoteRequest && serviceType === "hourly" && hourlyRequestSubmitted)}
                className="mt-5 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-brand text-[16px] font-black text-white shadow-md shadow-orange-950/10 transition hover:bg-brand-hover disabled:opacity-55"
              >
                {!quoteRequest && !loading && isWhatsAppPaymentChoice && payable > 0 && (
                  <MessageCircle size={19} aria-hidden="true" />
                )}
                {quoteRequest
                  ? (hourlyRequestSubmitted ? "Quote request sent" : loading ? "Sending…" : "Submit quote request")
                  : loading
                    ? checkoutStatus === "uploading"
                      ? "Uploading payment picture…"
                      : isWhatsAppPaymentChoice && payable > 0
                        ? "Opening WhatsApp…"
                        : paymentChoice === "thai_bank"
                          ? "Submitting booking…"
                          : "Confirming booking…"
                    : isWhatsAppPaymentChoice && payable > 0
                      ? `Continue via WhatsApp · ${money(payable)}`
                      : paymentChoice === "thai_bank" && payable > 0
                        ? `Complete checkout · ${money(payable)}`
                        : `Confirm booking · ${money(payable)}`}
              </button>
              <button type="button" onClick={() => goToStage("details")} className="mt-4 flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-ink"><ArrowLeft size={17} /> Back to passenger details</button>
            </div>

            <div className="grid gap-6 lg:sticky lg:top-6">
              {/* Promo */}
              {!quoteRequest && (
                <div className="rounded-2xl bg-white p-5 sm:p-6">
                  <h3 className="flex items-center gap-3 text-[20px] font-semibold text-ink"><Gift size={22} className="text-slate-600" aria-hidden="true" />Promo code or gift card</h3>
                  {promo ? (
                    <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 p-3.5">
                      <span className="min-w-0">
                        <strong className="block tracking-wide text-emerald-900">{promo.code}</strong>
                        <span className="block truncate text-sm text-emerald-800">{promo.title} · −{money(promo.discount)}</span>
                        {autoApplied && <span className="block text-xs text-emerald-700">Best coupon from your account, applied automatically</span>}
                      </span>
                      <button type="button" onClick={() => { setPromo(null); setAutoApplied(false); setPromoError(""); }} className="shrink-0 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-emerald-900">Remove</button>
                    </div>
                  ) : (
                    <>
                      {passiveAffiliateDiscount > 0 && activePartner && (
                        <div
                          data-auto-affiliate-discount-pill="true"
                          className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-[13px] font-semibold text-emerald-900"
                        >
                          <span>
                            Auto-applied via <strong>{activePartner.name}</strong> link ({activePartner.discountPercent}% off)
                          </span>
                          <span className="shrink-0 font-bold tabular-nums text-emerald-800">
                            −{money(passiveAffiliateDiscount)}
                          </span>
                        </div>
                      )}
                      <div className={`mt-4 flex items-center rounded-xl border bg-white p-1 pl-4 focus-within:border-brand ${promoError ? "border-red-400" : "border-slate-200"}`}>
                        <label className="sr-only" htmlFor="promo-code">Promo code</label>
                        <input
                          id="promo-code"
                          value={promoInput}
                          onChange={(e) => { setPromoInput(e.target.value.toUpperCase()); setPromoError(""); }}
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void applyPromo(); } }}
                          maxLength={32}
                          autoCapitalize="characters"
                          placeholder="Enter code"
                          aria-invalid={Boolean(promoError)}
                          className="h-10 min-w-0 flex-1 bg-transparent text-base uppercase tracking-wide outline-none placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400"
                        />
                        <button type="button" onClick={() => void applyPromo()} disabled={promoChecking} className="h-10 shrink-0 rounded-lg bg-brand px-5 font-semibold text-white disabled:opacity-60">{promoChecking ? "Checking…" : "Apply"}</button>
                      </div>
                      {promoError && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{promoError}</p>}
                    </>
                  )}
                </div>
              )}

              {/* Summary */}
              <div className="rounded-2xl bg-white p-5 sm:p-6">
                <h3 className="border-b border-slate-200 pb-4 text-[20px] font-semibold text-ink">Summary</h3>
                <div className="mt-4 grid gap-3 text-[15px] text-slate-600">
                  {returnTrip && quoteSummary?.prices[vehicle] ? <>
                    <div className="flex justify-between"><span>Outbound fare</span><span className="tabular-nums text-ink">{money(quoteSummary.prices[vehicle].outbound)}</span></div>
                    <div className="flex justify-between"><span>Return fare</span><span className="tabular-nums text-ink">{money(quoteSummary.prices[vehicle].return)}</span></div>
                  </> : !quoteRequest && <div className="flex justify-between"><span>Fare</span><span className="tabular-nums text-ink">{money(optionFare)}</span></div>}
                  {promo && !quoteRequest && <div className="flex justify-between"><span>Discount ({promo.code})</span><span className="tabular-nums text-emerald-700">−{money(promo.discount)}</span></div>}
                  {!promo && passiveAffiliateDiscount > 0 && activePartner && !quoteRequest && (
                    <div className="flex justify-between">
                      <span>Partner link ({activePartner.name} · {activePartner.discountPercent}% off)</span>
                      <span className="tabular-nums text-emerald-700">−{money(passiveAffiliateDiscount)}</span>
                    </div>
                  )}
                  {memberDiscount > 0 && memberTier && <div className="flex justify-between"><span>{memberTier.name} member ({memberTier.percent}%)</span><span className="tabular-nums text-emerald-700">−{money(memberDiscount)}</span></div>}
                  {booking.childSeats > 0 && !quoteRequest && <div className="flex justify-between"><span>Child seat × {booking.childSeats}</span><span className="tabular-nums text-ink">{freeLabel((booking.childSeats - freeAddons.childSeats) * CHILD_SEAT_THB, tierFree.childSeats >= booking.childSeats)}</span></div>}
                  {ferryHotel > 0 && <div className="flex justify-between"><span>Ferry &amp; hotel transfer × {ferryHotel}</span><span className="tabular-nums text-ink">+{money(FERRY_HOTEL_THB * ferryHotel)}</span></div>}
                  {exchangeStop && !quoteRequest && <div className="flex justify-between"><span>Currency exchange stop</span><span className="tabular-nums text-ink">{freeLabel(freeAddons.exchangeStop ? 0 : EXCHANGE_STOP_THB, tierFree.exchangeStop)}</span></div>}
                  <div className="flex justify-between gap-4"><span>Payment</span><span className="text-right font-semibold text-ink">{quoteRequest ? "Confirmed after quote" : selectedPaymentOption.summaryLabel}</span></div>
                </div>
                <div className="mt-4 flex items-end justify-between border-t border-slate-200 pt-4">
                  <span className="text-[17px] font-semibold text-ink">Total</span>
                  <span className="text-right text-[20px] font-semibold tabular-nums text-ink">{quoteRequest ? "Quote on request" : money(payable)}{!quoteRequest && currency !== "THB" && <span className="block text-xs font-medium text-slate-500">Charged in THB: {thb(payable)}</span>}</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {stage === "review" && (
        <section className="mx-auto grid max-w-[1100px] gap-6 px-5 py-10 pb-28 lg:grid-cols-[1fr_360px] lg:px-10 lg:py-16">
          <div>
            <p className="text-sm font-black uppercase tracking-[.16em] text-brand-deep">Final check</p>
            <h2 className="mt-2 text-3xl font-black tracking-[-.04em] sm:text-4xl">Review your booking</h2>
            <p className="mt-3 text-slate-600">Check the journey and passenger details before confirming. Times are shown in Thailand time.</p>

            <div className="mt-8 space-y-4">
              <ReviewSection title="Journey" onEdit={() => goToStage("search")} editLabel="Edit journey">
                <ReviewDetail label="Pickup" value={booking.pickup} />
                <ReviewDetail label="Destination" value={serviceType === "hourly" ? (booking.dropoff.trim() && hourlyDropoffId ? booking.dropoff : "Same as pickup") : booking.dropoff} />
                <ReviewDetail label="Departure" value={`${formatDate(booking.date)} · ${formatTimeLabel(booking.time)} · Thailand time`} />
                {returnTrip && <ReviewDetail label="Return" value={`${formatDate(returnDate)} · ${formatTimeLabel(returnTime)} · Thailand time`} />}
                <ReviewDetail label="Travelers" value={`${booking.passengers} passengers · ${booking.luggage} luggage`} />
              </ReviewSection>

              <ReviewSection title="Ride" onEdit={() => goToStage("vehicle")} editLabel="Edit vehicle">
                <ReviewDetail label="Vehicle" value={chosenVehicle.name} />
                <ReviewDetail label="Service" value={serviceType === "hourly" ? `${booking.bookedHours}-hour private driver${hourlyQuote ? ` · ${hourlyQuote.area.name}` : ""}` : returnTrip ? "Round trip private transfer" : "One-way private transfer"} />
                {serviceType === "transfer" && fareQuote?.inclusions && (() => {
                  const lines = inclusionLines(fareQuote.inclusions, locale);
                  return <ReviewDetail label="Tolls" value={lines.included.length ? lines.included.join(" · ") : `Not included: ${lines.excluded.join(", ")}`} />;
                })()}
              </ReviewSection>

              <ReviewSection title="Passenger" onEdit={() => goToStage("details")} editLabel="Edit passenger details">
                <ReviewDetail label="Lead passenger" value={booking.name} />
                <ReviewDetail label="Surname" value={booking.surname} />
                <ReviewDetail label="Email" value={booking.email} />
                <ReviewDetail label="Phone / WhatsApp" value={booking.phone} />
                {booking.flightNumber && <ReviewDetail label="Flight" value={booking.flightNumber.toUpperCase()} />}
                {booking.pickupSign && (
                  <ReviewDetail label="Pickup sign" value={booking.pickupSign} />
                )}
                {delegatedBooking.bookedForOther && (
                  <ReviewDetail
                    label="Riding passenger"
                    value={`${delegatedBooking.passengerName} · ${delegatedBooking.passengerPhone}${delegatedBooking.hidePriceFromPassenger ? " (fare hidden on tracking link)" : ""}`}
                  />
                )}
                {delegatedBooking.costCenterCode && (
                  <ReviewDetail label="Cost Center / PO" value={delegatedBooking.costCenterCode} />
                )}
                {booking.oversizedLuggage && <ReviewDetail label="Oversized luggage" value="Declared" />}
                {exchangeStop && <ReviewDetail label="Currency exchange stop" value="Requested" />}
                {ferryHotel > 0 && <ReviewDetail label="Ferry & Hotel transfer" value={`${ferryHotel} × ${money(FERRY_HOTEL_THB)}`} />}
                {booking.specialRequests && <ReviewDetail label="Special requests" value={booking.specialRequests} />}
              </ReviewSection>

              <ReviewSection title="Payment" onEdit={() => goToStage("payment")} editLabel="Edit payment method">
                <ReviewDetail label="Method" value={selectedPaymentOption.summaryLabel} />
                <ReviewDetail label="Terms" value="Accepted" />
              </ReviewSection>
            </div>
            <button onClick={() => goToStage("payment")} className="mt-5 inline-flex min-h-11 items-center gap-2 font-bold text-slate-600">
              <ArrowLeft size={18} /> Back to passenger details
            </button>
          </div>

          <aside className="h-fit rounded-3xl bg-[#071c61] p-6 text-white lg:sticky lg:top-6">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-full bg-white/10"><CheckCircle2 size={22} className="text-[#FFB45E]" /></span>
              <div><p className="text-xs font-bold uppercase tracking-[.14em] text-white/60">Ready to book</p><h3 className="font-black">{chosenVehicle.name}</h3></div>
            </div>
            <div className="my-6 border-t border-white/15" />
            {returnTrip && quoteSummary?.prices[vehicle] && (
              <div className="mb-5 space-y-3 text-sm">
                <SummaryLine label="Outbound" value={money(quoteSummary.prices[vehicle].outbound)} />
                <SummaryLine label="Return" value={money(quoteSummary.prices[vehicle].return)} />
              </div>
            )}
            {promo && !quoteRequest && (
              <div className="mb-3 flex items-center justify-between text-sm">
                <span className="text-white/65">Discount ({promo.code})</span>
                <span className="font-semibold text-emerald-300">−{money(promo.discount)}</span>
              </div>
            )}
            {memberDiscount > 0 && memberTier && (
              <div className="mb-3 flex items-center justify-between text-sm">
                <span className="text-white/65">{memberTier.name} member ({memberTier.percent}%)</span>
                <span className="font-semibold text-emerald-300">−{money(memberDiscount)}</span>
              </div>
            )}
            {(booking.childSeats > 0 || exchangeStop) && !quoteRequest && (
              <div className="mb-3 space-y-1 text-sm">
                {booking.childSeats > 0 && <div className="flex items-center justify-between"><span className="text-white/65">Child seat × {booking.childSeats}</span><span className="font-semibold">{freeLabel((booking.childSeats - freeAddons.childSeats) * CHILD_SEAT_THB, tierFree.childSeats >= booking.childSeats)}</span></div>}
                {exchangeStop && <div className="flex items-center justify-between"><span className="text-white/65">Currency exchange stop</span><span className="font-semibold">{freeLabel(freeAddons.exchangeStop ? 0 : EXCHANGE_STOP_THB, tierFree.exchangeStop)}</span></div>}
              </div>
            )}
            <div className="flex items-end justify-between">
              <span className="text-sm text-white/65">Total</span>
              <strong className={quoteRequest ? "text-xl" : "text-3xl"}>
                {quoteRequest ? "Quote on request" : money(payable)}{!quoteRequest && currency !== "THB" && <span className="mt-1 block text-xs font-medium text-slate-500">Charged in THB: {thb(payable)}</span>}
              </strong>
            </div>
            <p className="mt-3 text-sm leading-6 text-white/65">
              {quoteRequest
                ? serviceType === "hourly" ? "Send your itinerary to operations. We will confirm your price and availability before payment." : "Contact us with these details and we will confirm your ride and price."
                : "The server verifies the current journey and price again before confirmation."}
            </p>
            {error && <p role="alert" className="mt-4 rounded-xl bg-red-950/40 p-4 text-sm font-semibold text-red-100">{error}</p>}
            {/* The server only accepts bookings backed by a live quote, so a
                quote request ends in contact instead of a payment that would fail. */}
            {quoteRequest && serviceType === "hourly" ? (
              <>
                {hourlyRequestSubmitted && <p role="status" className="mt-4 rounded-xl bg-emerald-900/40 p-4">Your request is with operations. We will contact you to confirm your itinerary and price.</p>}
                <button onClick={submitHourlyRequest} disabled={loading || hourlyRequestSubmitted || !isOnline} className="mt-6 flex h-14 w-full items-center justify-center rounded-full bg-brand font-bold text-white disabled:opacity-60">{hourlyRequestSubmitted ? "Request received" : loading ? "Sending request…" : "Request a quote"}</button>
              </>
            ) : quoteRequest ? (
              <Link
                href="/contact"
                className="mt-6 flex h-14 w-full items-center justify-center gap-3 rounded-full bg-brand font-bold text-white"
              >
                Contact us to confirm <ArrowRight size={19} />
              </Link>
            ) : (
              <button
                onClick={confirmBooking}
                disabled={loading || !isOnline}
                className="mt-6 flex h-14 w-full items-center justify-center gap-3 rounded-full bg-brand font-bold text-white disabled:opacity-60"
              >
                {loading
                  ? checkoutStatus === "uploading"
                    ? "Uploading payment picture…"
                    : "Confirming booking…"
                  : "Confirm booking"}
                {!loading && <ArrowRight size={19} />}
              </button>
            )}
          </aside>
        </section>
      )}

      {stage === "confirmation" && (
        <section className="mx-auto max-w-[900px] px-5 py-12 lg:px-10 lg:py-16">
          <div className="booking-confirmation overflow-hidden rounded-[32px] bg-white shadow-xl shadow-orange-950/10">
            <div className="bg-brand p-7 text-white sm:p-10">
              <Link
                href={storefront ? `/s/${storefront.slug}` : "/"}
                onClick={(event) => handleLogoHomeClick(event, storefront ? `/s/${storefront.slug}` : "/")}
                className="mb-8 inline-flex text-white"
                aria-label="Waydidi home"
              >
                <WaydidiLogo className="h-[88px] w-auto" />
              </Link>
              <span className="grid size-14 place-items-center rounded-full bg-white/20 text-white">
                <Check size={30} strokeWidth={3} />
              </span>
              <p className="mt-6 text-sm font-bold uppercase tracking-[.16em] text-white/80">Payment received</p>
              <h2 className="mt-6 text-3xl font-black tracking-[-.04em] sm:text-5xl">
                Your ride is booked.
              </h2>
              <p className="mt-3 text-white/65">
                Booking reference{" "}
                <strong className="text-white">{reference}</strong>
              </p>
            </div>
            <div className="p-7 sm:p-10">
              <div className="grid gap-8 sm:grid-cols-2">
                <Detail label="Passenger" value={booking.name} />
                <Detail label="Email" value={booking.email} />
                <Detail label="Pickup" value={booking.pickup} />
                <Detail label="Drop-off" value={booking.dropoff} />
                <Detail
                  label="Date & time"
                  value={`${booking.date} at ${booking.time}`}
                />
                <Detail
                  label="Travelers"
                  value={`${booking.passengers} passengers · ${booking.luggage} bags`}
                />
                <Detail label="Vehicle" value={chosenVehicle.name} />
                {promo && <Detail label={`Discount (${promo.code})`} value={`−${thb(promo.discount)}`} />}
                {memberDiscount > 0 && memberTier && <Detail label={`${memberTier.name} member (${memberTier.percent}%)`} value={`−${thb(memberDiscount)}`} />}
                {addons > 0 && <Detail label="Add-ons" value={`+${thb(addons)}`} />}
                <Detail
                  label="Total"
                  value={thb(payable)}
                />
              </div>
              <div className="no-print mt-8 flex flex-col gap-3 sm:flex-row">
                <button
                  onClick={() => window.print()}
                  className="flex h-13 items-center justify-center gap-2 rounded-full bg-brand px-7 font-bold text-white"
                >
                  <Printer size={19} /> Save confirmation as PDF
                </button>
                <button
                  onClick={() => {
                    goToStage("search", { replace: true });
                    setReference("");
                  }}
                  className="h-13 rounded-full border border-slate-200 px-7 font-bold"
                >
                  Book another ride
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      </div>

      {stage === "search" && (
        <>
          {children}
        </>
      )}
      {priceBar && (
        <>
          <div aria-hidden="true" className="h-24 lg:hidden" />
          <div className="no-print fixed inset-x-0 bottom-0 z-50 border-t border-slate-200 bg-white px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_24px_rgb(33_20_10/0.08)] lg:hidden">
            <div className="mx-auto flex max-w-xl items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-500">{priceBar.label}</p>
                <p className="text-xl font-black tracking-[-.02em] text-ink" aria-live="polite">
                  {priceText}
                </p>
              </div>
              <button
                type="button"
                onClick={priceBar.onClick}
                disabled={priceBar.disabled}
                className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full bg-brand px-5 font-black text-white shadow-md shadow-orange-900/15 transition hover:bg-brand-hover disabled:opacity-50"
              >
                {priceBar.action} <ArrowRight size={17} aria-hidden="true" />
              </button>
            </div>
          </div>
        </>
      )}
    </main>
    </I18nProvider>
  );
}

// "Thu, Sep 24" style date in the visitor's language.
function shortDate(value: string, locale: Locale) {
  const date = new Date(`${value}T12:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(locale === "th" ? "th-TH" : locale === "zh" ? "zh-CN" : "en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "Asia/Bangkok" });
}

// Calendar with a departing arrow, shown once a departure is chosen.

function SheetCounter({
  label,
  description,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  description: string;
  value: number;
  min: number;
  max?: number;
  onChange: (value: number) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="min-w-0">
        <strong className="block text-[15.5px] font-bold leading-snug text-ink">{label}</strong>
        <span className="mt-0.5 block text-[13px] leading-snug text-slate-500">{description}</span>
      </span>
      <span className="flex h-10 shrink-0 items-center rounded-full border border-slate-300 px-1.5">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          className="grid size-8 place-items-center rounded-full text-slate-700 transition hover:bg-orange-50 hover:text-brand-deep disabled:cursor-not-allowed disabled:text-slate-300"
          aria-label={t("pax.decrease", { label })}
        >
          <Minus size={16} />
        </button>
        <strong className="w-8 text-center text-[15px] font-bold tabular-nums text-ink">{value}</strong>
        <button
          type="button"
          onClick={() => onChange(max === undefined ? value + 1 : Math.min(max, value + 1))}
          disabled={max !== undefined && value >= max}
          className="grid size-8 place-items-center rounded-full text-slate-700 transition hover:bg-orange-50 hover:text-brand-deep disabled:cursor-not-allowed disabled:text-slate-300"
          aria-label={t("pax.increase", { label })}
        >
          <Plus size={16} />
        </button>
      </span>
    </div>
  );
}
function ReviewSection({
  title,
  editLabel,
  onEdit,
  children,
}: {
  title: string;
  editLabel: string;
  onEdit: () => void;
  children: ReactNode;
}) {
  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex items-center justify-between gap-4">
        <h3 className="text-lg font-black">{title}</h3>
        <button type="button" onClick={onEdit} aria-label={editLabel} className="min-h-11 rounded-full bg-orange-50 px-4 text-sm font-bold text-brand-deep">
          Edit
        </button>
      </div>
      <dl className="mt-4 grid gap-4 sm:grid-cols-2">{children}</dl>
    </section>
  );
}
function ReviewDetail({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-bold uppercase tracking-[.12em] text-slate-400">{label}</dt>
      <dd translate="no" className="mt-1 break-words font-semibold text-slate-800">{value}</dd>
    </div>
  );
}
function SummaryLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-white/60">{label}</span>
      <strong translate="no">{value}</strong>
    </div>
  );
}
function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-[.14em] text-slate-400">
        {label}
      </p>
      <p className="mt-2 font-bold text-slate-900">{value}</p>
    </div>
  );
}
