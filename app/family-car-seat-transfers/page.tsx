import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Baby,
  CheckCircle2,
  Clock3,
  CreditCard,
  Info,
  Luggage,
  MapPin,
  PlaneLanding,
  ShieldCheck,
  Users,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import {
  Breadcrumbs,
  JsonLd,
  ORGANIZATION_ID,
  SHARE_IMAGE,
  breadcrumbSchema,
  faqSchema,
} from "@/components/seo";
import {
  BookingCtaBanner,
  ExploreMoreTransfersStrip,
  FaqAccordion,
  TrustHighlightsStrip,
} from "@/components/seo-landings/landing-blocks";
import { SITE_URL } from "@/lib/public-content";
import { FULL_REFUND_HOURS } from "@/lib/refund-policy";
import { FLEET_CLASSES } from "@/lib/seo-landing-data";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

const URL_PATH = "/family-car-seat-transfers";

export const metadata: Metadata = {
  title: "Thailand Airport Transfer with Car Seat | Waydidi",
  description:
    "Private door-to-door Thailand transfers with infant, toddler & booster car seats. Includes 60-min free airport wait, stroller-friendly SUVs & vans.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Thailand Airport Transfer with Car Seat | Waydidi",
    description:
      "Private door-to-door Thailand transfers with infant, toddler & booster car seats. Includes 60-min free airport wait, stroller-friendly SUVs & vans.",
    url: `${SITE_URL}${URL_PATH}`,
    type: "website",
    images: [
      {
        url: `${SITE_URL}/destinations/hua-hin.webp`,
        width: 1200,
        height: 630,
        alt: "Family private airport transfer with child car seat in Thailand",
      },
      SHARE_IMAGE,
    ],
  },
};

const FAMILY_METRICS = [
  {
    value: "3 Seat Types",
    label: "Rear-facing infant, forward-facing toddler & booster options",
  },
  {
    value: `${AIRPORT_FREE_WAIT_MINUTES}-Min Free Wait`,
    label: "Flight-tracked airport arrivals so immigration lines never rush you",
  },
  {
    value: "Up to 4 Seats",
    label: "Add child seats cleanly in the booking flow or request notes",
  },
  {
    value: `${FULL_REFUND_HOURS}h Free Cancel`,
    label: "Full refund more than 48 hours before scheduled pickup",
  },
] as const;

const CHILD_SEAT_TYPES = [
  {
    id: "infant",
    badge: "Approx. 0–12 months · Up to 13 kg",
    title: "Rear-Facing Infant Seat",
    summary:
      "Cradled rear-facing support built for newborns and babies arriving off long-haul flights.",
    notes: [
      "Share your baby's age and approximate weight in booking notes",
      "Leaves front-to-back legroom easiest in a Comfort SUV, Commuter, or Alphard",
      "Driver arrives with the seat ready so you can head straight to your hotel",
    ],
  },
  {
    id: "toddler",
    badge: "Approx. 1–4 years · 9–18 kg",
    title: "Forward-Facing Toddler Seat",
    summary:
      "Supportive upright child seat with harness for highway rides to Pattaya, Hua Hin, or Khao Lak.",
    notes: [
      "Ideal for 1–3 hour intercity and beach resort transfers",
      "Keeps toddlers comfortably seated and belted through city & motorway traffic",
      "Pre-staged by our local operations team before driver dispatch",
    ],
  },
  {
    id: "booster",
    badge: "Approx. 4–10 years · 15–36 kg",
    title: "High-Back / Cushion Booster",
    summary:
      "Elevates older children so the vehicle's standard 3-point seatbelt sits across the shoulder and lap.",
    notes: [
      "Great for school-age kids who have outgrown harnessed seats",
      "Easy to pair alongside an infant or toddler seat in an SUV or minivan",
      "Request up to 4 seats per booking depending on vehicle class",
    ],
  },
] as const;

const FAMILY_VEHICLE_IDS = [
  "economy_sedan",
  "comfort_suv",
  "premium_minivan",
  "luxury_minivan",
] as const;

const FAMILY_VEHICLE_NOTES: Record<(typeof FAMILY_VEHICLE_IDS)[number], string> = {
  economy_sedan:
    "Best for 1–2 adults + 1 child with a compact fold-flat travel stroller and 2 checked suitcases.",
  comfort_suv:
    "Sweet spot for families of 3–4 carrying 1–2 strollers plus 4 large 28\" suitcases with the 3rd row folded.",
  premium_minivan:
    "High-roof Toyota Commuter built for multi-generational families, multiple car seats, up to 3 strollers, and 8 large suitcases.",
  luxury_minivan:
    "Dual sliding doors and whisper-quiet captain seats for stress-free boarding with sleeping kids and 2 strollers.",
};

const FAMILY_VEHICLES = FAMILY_VEHICLE_IDS.map((id) => {
  const spec = FLEET_CLASSES.find((v) => v.id === id);
  if (!spec) throw new Error(`Missing fleet spec for ${id}`);
  return { ...spec, familyFit: FAMILY_VEHICLE_NOTES[id] };
});

const FAMILY_ROUTES = [
  {
    title: "Suvarnabhumi (BKK) → Pattaya",
    duration: "Approx. 1h 50m",
    distance: "125 km",
    note: "Direct motorway ride to Pattaya, Jomtien, and family beachfront resorts with zero Bangkok detour.",
    image: "/destinations/pattaya.webp",
    href: "/transfers/bkk-airport-to-pattaya",
  },
  {
    title: "Suvarnabhumi (BKK) → Hua Hin",
    duration: "Approx. 3h 30m",
    distance: "230 km",
    note: "One continuous air-conditioned ride to Cha-Am and Hua Hin resorts—comfort breaks available anytime.",
    image: "/destinations/hua-hin.webp",
    href: "/transfers/bkk-airport-to-hua-hin",
  },
  {
    title: "Phuket Airport (HKT) → Patong",
    duration: "Approx. 1h",
    distance: "40 km",
    note: "Skip outdoor taxi queues after landing and glide straight over Patong Hill in a cool SUV or van.",
    image: "/destinations/phuket.webp",
    href: "/transfers/phuket-airport-to-patong",
  },
  {
    title: "Phuket Airport (HKT) → Khao Lak",
    duration: "Approx. 1h 30m",
    distance: "80 km",
    note: "Popular family resort corridor north of Sarasin Bridge—spacious cabins for strollers and beach gear.",
    image: "/destinations/phang-nga.webp",
    href: "/transfers/phuket-airport-to-khao-lak",
  },
  {
    title: "Suvarnabhumi (BKK) → Bangkok City",
    duration: "Approx. 45 min",
    distance: "32 km",
    note: "Direct expressway drop-off to Sukhumvit, Silom, Siam, or Riverside hotels with indoor Gate 3 greeting.",
    image: "/destinations/bangkok.webp",
    href: "/transfers/bkk-airport-to-bangkok",
  },
  {
    title: "Krabi Airport (KBV) → Ao Nang",
    duration: "Approx. 40 min",
    distance: "26 km",
    note: "Smooth coastal transfer to Ao Nang family hotels or Railay piers with luggage handled door to door.",
    image: "/destinations/krabi.webp",
    href: "/transfers/krabi-airport-to-ao-nang",
  },
] as const;

const ARRIVAL_RELIEF = [
  {
    icon: PlaneLanding,
    title: "Live flight tracking",
    body: "Add your flight number when booking so our operations team monitors real landing times and adjusts pickup for delays.",
  },
  {
    icon: Clock3,
    title: `${AIRPORT_FREE_WAIT_MINUTES}-minute free airport wait`,
    body: "Gate-checked strollers, diaper changes, and immigration lines take time. Every airport pickup includes 60 minutes free after touchdown.",
  },
  {
    icon: MapPin,
    title: "Meet & Greet name sign",
    body: "Meet your assigned driver at the confirmed arrivals point with your printed name sign and direct help loading strollers and bags.",
  },
  {
    icon: CreditCard,
    title: "Flexible upfront or cash payment",
    body: "Confirm with Wise, Revolut, Thai bank transfer / PromptPay, or pay cash in Thai baht at pickup—no surprise meters or toll haggling.",
  },
] as const;

const FAMILY_FAQ = [
  {
    q: "How do I add child car seats to my Waydidi booking?",
    a: "Choose your route and vehicle, then add between 1 and 4 child seats in the booking add-ons panel—any applicable add-on fee is shown clearly before you confirm. Write each child's age and approximate weight in Special Requests so dispatch assigns the right infant, toddler, or booster seat.",
  },
  {
    q: "Do all vehicles in Thailand have ISOFIX anchors?",
    a: "No—vehicle trim and anchoring hardware vary across Thailand's commercial fleet, so we cannot guarantee ISOFIX on every third-party vehicle. Our child seats are compatible with standard 3-point seatbelts as well as ISOFIX where fitted. You are also welcome to bring your own travel car seat and our driver will help load and secure it.",
  },
  {
    q: "Does a child car seat count as a passenger seat?",
    a: "Yes. Every child seat occupies one full passenger seat in the vehicle. When choosing between an Economy Sedan (3 pax / 2 bags), Comfort SUV (4 pax / 4 bags), Luxury Alphard (4 VIP / 4 bags), or Toyota Commuter Minivan (10 pax / 8 bags), count children plus strollers and suitcases together.",
  },
  {
    q: "What if our flight is delayed or immigration takes longer with kids?",
    a: `Every airport pickup includes ${AIRPORT_FREE_WAIT_MINUTES} minutes of free waiting from your flight's actual touchdown time. If baggage claim or stroller collection runs longer than expected, message our WhatsApp support team so we keep your driver coordinated.`,
  },
  {
    q: "Can we make a quick comfort stop on longer family drives like Bangkok to Hua Hin?",
    a: "Yes. Short comfort breaks for restrooms, snacks, or stretching little legs on longer intercity routes are included—just let your driver know when you need a quick stop.",
  },
] as const;

export default function FamilyCarSeatTransfersPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Family & Car Seat Transfers", path: URL_PATH },
  ];

  const familySchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: "Waydidi Family & Child Car Seat Private Transfers in Thailand",
    serviceType: "Family Private Airport & Intercity Transfer with Child Car Seats",
    provider: { "@id": ORGANIZATION_ID },
    areaServed: [
      { "@type": "Country", name: "Thailand" },
      { "@type": "City", name: "Bangkok" },
      { "@type": "City", name: "Pattaya" },
      { "@type": "City", name: "Hua Hin" },
      { "@type": "City", name: "Phuket" },
      { "@type": "City", name: "Krabi" },
    ],
    url: `${SITE_URL}${URL_PATH}`,
  };

  return (
    <main className="font-home bg-white text-plum">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema([...FAMILY_FAQ]), familySchema]} />

      {/* 1. Hero */}
      <section className="relative overflow-hidden bg-navy text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_82%_20%,rgba(255,138,5,0.28),transparent_52%),linear-gradient(135deg,#0f294d_0%,#15161c_100%)]"
        />
        <div className="relative mx-auto max-w-[1160px] px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <Breadcrumbs crumbs={crumbs} className="text-white/80" />

          <div className="mt-5 grid items-center gap-8 lg:grid-cols-[1.2fr_1fr]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-[12px] font-bold uppercase tracking-wider text-brand-soft">
                <Baby size={14} aria-hidden="true" />
                Family-First Private Transfers
              </p>
              <h1 className="mt-4 text-[33px] font-black leading-[1.07] tracking-[-.035em] text-white sm:text-[47px]">
                Thailand Airport Transfers with Child Car Seats—Ready Before You Land.
              </h1>
              <p className="mt-4 max-w-xl text-[16px] leading-7 text-white/85 sm:text-[18px]">
                Private door-to-door transfers across Bangkok, Phuket, Krabi, Pattaya, and Hua Hin
                with pre-arranged infant, toddler, and booster seats, stroller-ready trunks, and 60
                minutes of free flight-tracked airport waiting.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href="/?childSeats=1"
                  className="inline-flex min-h-[50px] items-center gap-2 rounded-full bg-brand px-6 text-[15px] font-black text-ink transition hover:bg-brand-hover"
                >
                  Book with a Car Seat
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
                <a
                  href="#seat-guide"
                  className="inline-flex min-h-[50px] items-center gap-2 rounded-full bg-white/12 px-6 text-[15px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20"
                >
                  <ShieldCheck size={16} aria-hidden="true" />
                  Child seat &amp; fitting guide
                </a>
              </div>
            </div>

            <div className="overflow-hidden rounded-[24px] border border-white/15 bg-white/10 p-5 backdrop-blur-sm">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-[11px] font-black uppercase tracking-[.16em] text-brand-soft">
                    Pre-Arranged Family Setup
                  </p>
                  <p className="mt-0.5 text-[20px] font-black text-white">
                    Calm Arrivals with Kids &amp; Strollers
                  </p>
                </div>
                <Image
                  src="/addon-child-seat.webp"
                  alt="Child car seat add-on for Waydidi private transfers in Thailand"
                  width={76}
                  height={76}
                  unoptimized
                  className="h-[72px] w-[72px] shrink-0 rounded-2xl bg-white/10 object-contain p-1.5"
                />
              </div>

              <ul className="mt-4 space-y-2.5 text-[13.5px] text-white/90">
                <li className="flex items-start gap-2.5 rounded-xl bg-white/10 px-3.5 py-2.5">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-brand-soft" aria-hidden="true" />
                  <span>Infant, toddler &amp; booster options—request up to 4 seats per vehicle</span>
                </li>
                <li className="flex items-start gap-2.5 rounded-xl bg-white/10 px-3.5 py-2.5">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-brand-soft" aria-hidden="true" />
                  <span>Real trunk space for folded strollers + 28&quot; checked suitcases</span>
                </li>
                <li className="flex items-start gap-2.5 rounded-xl bg-white/10 px-3.5 py-2.5">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-brand-soft" aria-hidden="true" />
                  <span>Indoor airport Meet &amp; Greet + 60 minutes free flight-tracked waiting</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Trust Highlights */}
      <TrustHighlightsStrip label="Family transfer guarantees" items={FAMILY_METRICS} />

      {/* 3. Child Seat Guide */}
      <section id="seat-guide" className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              Child Seat Guide
            </p>
            <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[36px]">
              Choose the right seat for every stage
            </h2>
            <p className="mt-2.5 text-[15px] leading-7 text-slate-600">
              Standard curbside taxis in Thailand rarely carry child restraints. Pre-book the seat
              count you need in our checkout flow and include each child&apos;s age and approximate
              weight so our dispatch matches the right setup.
            </p>
          </div>

          <div className="mt-9 grid gap-6 md:grid-cols-3">
            {CHILD_SEAT_TYPES.map((seat) => (
              <article
                key={seat.id}
                className="flex flex-col rounded-[24px] border border-slate-200/90 bg-white p-6 shadow-[0_6px_22px_rgba(33,23,38,.05)]"
              >
                <span className="inline-flex w-fit rounded-full bg-brand-wash px-3 py-1 text-[12px] font-extrabold text-brand-deep">
                  {seat.badge}
                </span>
                <h3 className="mt-4 text-[20px] font-black text-plum">{seat.title}</h3>
                <p className="mt-2 text-[14.5px] leading-6 text-slate-600">{seat.summary}</p>
                <ul className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-[13.5px] leading-6 text-slate-700">
                  {seat.notes.map((note) => (
                    <li key={note} className="flex items-start gap-2">
                      <CheckCircle2
                        size={15}
                        className="mt-1 shrink-0 text-brand-deep"
                        aria-hidden="true"
                      />
                      <span>{note}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>

          {/* Honest Fitting & Booking Note */}
          <div className="mt-7 rounded-[22px] border border-slate-200/90 bg-canvas p-5 sm:p-6">
            <div className="flex items-start gap-3.5">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-white text-brand-deep shadow-xs">
                <Info size={19} aria-hidden="true" />
              </span>
              <div className="space-y-1.5 text-[14px] leading-6 text-slate-700">
                <p className="font-extrabold text-plum">
                  How child seat requests &amp; vehicle mounting work in Thailand
                </p>
                <p>
                  Add up to <strong>4 child seats</strong> after picking your vehicle—any add-on
                  charge is displayed transparently before checkout (eligible loyalty tiers include
                  complimentary add-ons). Because commercial fleet models vary across Thailand,
                  seats are secured with 3-point seatbelts or ISOFIX/LATCH where the assigned
                  vehicle supports it; we do not promise ISOFIX on every third-party car. Each
                  child seat occupies one full passenger seat.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Family Stroller & Luggage Vehicle Guide */}
      <section id="family-vehicles" className="bg-canvas py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                Stroller &amp; Suitcase Capacity
              </p>
              <h2 className="mt-1.5 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[36px]">
                Pick a vehicle sized for car seats and strollers
              </h2>
              <p className="mt-2.5 text-[15px] leading-7 text-slate-600">
                Count every child seat toward passenger capacity and leave extra trunk room for
                folded strollers, diaper bags, and 28-inch suitcases.
              </p>
            </div>
            <Link
              href="/fleet"
              className="inline-flex items-center gap-1.5 text-[14px] font-bold text-brand-deep hover:underline"
            >
              See full 6-class luggage matrix
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-9 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {FAMILY_VEHICLES.map((vehicle) => (
              <article
                key={vehicle.id}
                className="flex flex-col overflow-hidden rounded-[24px] border border-slate-200/90 bg-white shadow-[0_6px_22px_rgba(33,23,38,.05)]"
              >
                <div className="bg-canvas/70 px-4 py-5">
                  <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-plum shadow-xs">
                    {vehicle.tier}
                  </span>
                  <div className="mt-3 flex h-[120px] items-center justify-center">
                    <Image
                      src={vehicle.image}
                      alt={`${vehicle.title} family transfer vehicle`}
                      width={260}
                      height={146}
                      unoptimized
                      className="h-auto max-h-[112px] w-auto object-contain"
                    />
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-[18px] font-black leading-snug text-plum">{vehicle.title}</h3>
                  <p className="mt-0.5 text-[12.5px] font-semibold text-slate-500">
                    {vehicle.models}
                  </p>

                  <div className="mt-3.5 flex flex-wrap gap-1.5 text-[12px] font-extrabold text-plum">
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-wash px-2.5 py-1 text-brand-deep">
                      <Users size={12} aria-hidden="true" />
                      Up to {vehicle.passengers} pax
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-canvas px-2.5 py-1">
                      <Luggage size={12} className="text-brand-deep" aria-hidden="true" />
                      {vehicle.largeSuitcases28} bags
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-canvas px-2.5 py-1">
                      <Baby size={12} className="text-brand-deep" aria-hidden="true" />
                      {vehicle.strollers} {vehicle.strollers === 1 ? "stroller" : "strollers"}
                    </span>
                  </div>

                  <p className="mt-3 text-[13.5px] leading-6 text-slate-600">{vehicle.familyFit}</p>

                  <div className="mt-auto pt-5">
                    <Link
                      href={vehicle.bookHref}
                      className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-full bg-brand px-4 text-[13.5px] font-black text-ink transition hover:bg-brand-hover"
                    >
                      Select vehicle
                      <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Popular Family Routes */}
      <section id="family-routes" className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              Popular Family Corridors
            </p>
            <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[36px]">
              Direct airport &amp; resort routes families book most
            </h2>
            <p className="mt-2.5 text-[15px] leading-7 text-slate-600">
              Open any route below to check live vehicle availability and fixed upfront THB fares
              for your travel date.
            </p>
          </div>

          <div className="mt-9 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FAMILY_ROUTES.map((route) => (
              <Link
                key={route.href}
                href={route.href}
                className="group flex flex-col overflow-hidden rounded-[24px] border border-slate-200/90 bg-white shadow-[0_6px_22px_rgba(33,23,38,.05)] transition hover:border-brand"
              >
                <div className="relative h-[168px] overflow-hidden bg-navy">
                  <Image
                    src={route.image}
                    alt={`${route.title} private family transfer`}
                    fill
                    unoptimized
                    className="object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-navy/85 via-navy/25 to-transparent"
                  />
                  <span className="absolute left-4 top-4 rounded-full bg-brand px-3 py-1 text-[11.5px] font-black text-ink">
                    {route.duration} · {route.distance}
                  </span>
                  <h3 className="absolute bottom-3.5 left-4 right-4 text-[19px] font-black leading-tight text-white">
                    {route.title}
                  </h3>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <p className="text-[14px] leading-6 text-slate-600">{route.note}</p>
                  <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-[13.5px] font-extrabold text-brand-deep">
                    Check live route fares
                    <ArrowRight
                      size={15}
                      className="transition group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Airport Arrival Relief Strip */}
      <section className="border-t border-slate-200/80 bg-white py-14 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              Airport Arrival Relief
            </p>
            <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[35px]">
              Built for smooth landings with tired kids
            </h2>
          </div>

          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {ARRIVAL_RELIEF.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-slate-200/90 bg-canvas/50 p-5 shadow-xs"
                >
                  <span className="inline-flex size-10 items-center justify-center rounded-xl bg-white text-brand-deep shadow-xs">
                    <Icon size={19} aria-hidden="true" />
                  </span>
                  <h3 className="mt-3.5 text-[16.5px] font-extrabold text-plum">{item.title}</h3>
                  <p className="mt-1.5 text-[13.5px] leading-6 text-slate-600">{item.body}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <FaqAccordion heading="Family & car seat transfer questions" items={FAMILY_FAQ} />

      <BookingCtaBanner
        eyebrow="Door-to-Door Family Transfers"
        heading="Reserve your family ride and car seats in minutes."
        description="Lock in a stroller-friendly SUV, Toyota Commuter van, or Alphard with 60-minute flight-tracked airport waiting and transparent upfront THB fares."
        primaryHref="/?childSeats=1"
        primaryLabel="Book family transfer"
        secondaryHref="/group-van-transfers"
        secondaryLabel="Need a larger van?"
        showWhatsApp
      />

      <ExploreMoreTransfersStrip currentPath={URL_PATH} />
      <PublicFooter />
    </main>
  );
}
