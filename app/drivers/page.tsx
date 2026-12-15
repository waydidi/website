import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  CalendarCheck2,
  CreditCard,
  FileCheck2,
  Headphones,
  IdCard,
  MessageCircle,
  Repeat2,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { DriverForm } from "@/components/drivers/driver-form";
import { DriverFaq } from "@/components/drivers/driver-faq";
import { TripLinkMockups, TripLinkStackMockup } from "@/components/drivers/trip-link-mockups";
import { WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import { destinations, SITE_URL } from "@/lib/public-content";

export const metadata: Metadata = {
  title: "Drive with Waydidi | Private transfer driver jobs in Thailand",
  description:
    "Drive pre-booked airport and intercity transfers in Thailand. Fixed fares shown before you accept, trips planned in advance, and a local operations team.",
  alternates: { canonical: `${SITE_URL}/drivers` },
};

// 5 factual Thailand operational pillars (zero invented stats or ratings).
const STATS = [
  { value: "Pre-booked", label: "trips confirmed in advance" },
  { value: "Upfront fares", label: "shown before you accept" },
  { value: "Airport & intercity", label: "high-value Thailand routes" },
  { value: "No app fees", label: "free to join and receive offers" },
  { value: "Local team", label: "Thailand ops on WhatsApp & LINE" },
] as const;

const PERKS = [
  {
    icon: Repeat2,
    tone: "bg-[#EAF1FF] text-[#3155D6]",
    title: "Fewer empty drives home",
    text: "Where available, we offer return transfers from your drop-off area so you earn on the way back instead of burning fuel empty.",
  },
  {
    icon: CalendarCheck2,
    tone: "bg-[#FFF3E6] text-[#C96100]",
    title: "Plan ahead with pre-scheduled trips",
    text: "Travellers book days or weeks ahead, so you know your routes early and control your schedule.",
  },
  {
    icon: Headphones,
    tone: "bg-[#E8F7EE] text-[#0E8A55]",
    title: "A real Thai operations team",
    text: "Reach a real person on WhatsApp or LINE whenever a flight is delayed or a pickup changes.",
  },
] as const;

const ONBOARDING_STEPS = [
  {
    step: "Step 1",
    title: "Register online",
    text: "Fill in your driver or fleet details in two minutes.",
    kind: "form",
  },
  {
    step: "Step 2",
    title: "Send your documents",
    text: "Share your Thai public licence, ID, vehicle book, and passenger insurance via WhatsApp.",
    kind: "docs",
  },
  {
    step: "Step 3",
    title: "Quick onboarding check",
    text: "Our operations team reviews your papers and confirms payout and dispatch terms.",
    kind: "meet",
  },
  {
    step: "Step 4",
    title: "Start driving",
    text: "Receive pre-booked airport and intercity trip offers and earn from day one.",
    kind: "ride",
  },
] as const;

const TOOL_STEPS = [
  {
    title: "Work when it suits you",
    text: "Tell us the cities and days you drive so we send offers that match your schedule.",
  },
  {
    title: "Pick the trips you want",
    text: "Review the route, pickup time, vehicle class, and fixed fare before accepting.",
  },
  {
    title: "Make sure you're ready",
    text: "Open your private trip link for exact pickup pins, flight numbers, passenger names, and special requests.",
  },
  {
    title: "Keep travellers in the loop",
    text: "Tap On the way, Waiting at pickup, On trip, and Arrived so guests and dispatch stay updated.",
  },
  {
    title: "Get paid straight to your Thai bank",
    text: "Completed trip earnings are paid to your Thai bank account on the schedule agreed at onboarding.",
  },
] as const;

const REQUIREMENTS = [
  {
    icon: IdCard,
    title: "Thai commercial driving licence",
    text: "A valid Thai public (commercial) driving licence authorised for carrying paying passengers.",
  },
  {
    icon: ShieldCheck,
    title: "ID card or passport & clean record",
    text: "A valid Thai national ID card or passport, safe driving history, and courteous hospitality.",
  },
  {
    icon: FileCheck2,
    title: "Vehicle book & passenger insurance",
    text: "Well-maintained vehicle with registration book (Blue / Green book) and insurance covering paying passengers.",
  },
  {
    icon: Smartphone,
    title: "Smartphone & Thai bank account",
    text: "A smartphone with mobile data for your private trip links and a Thai bank account for direct payouts.",
  },
] as const;

const VEHICLES = [
  { name: "Economy Sedan", capacity: "Up to 3 pax", src: "/vehicle-economy-sedan.webp" },
  { name: "Comfort Sedan", capacity: "Up to 3 pax", src: "/vehicle-comfort-sedan.webp" },
  { name: "SUV", capacity: "Up to 4 pax", src: "/vehicle-comfort-suv.webp" },
  { name: "Minivan", capacity: "9–10 pax", src: "/vehicle-premium-minivan.webp" },
  { name: "Luxury Minivan", capacity: "Alphard / VIP", src: "/vehicle-luxury-minivan.webp" },
] as const;

const FAQ = [
  {
    q: "Who can drive with Waydidi?",
    a: "Individual drivers with their own vehicle and fleet owners managing multiple vehicles and drivers across Thailand. Drivers must hold a valid Thai public (commercial) driving licence.",
  },
  {
    q: "Do I need my own vehicle?",
    a: "For most routes yes, or you can drive for a partner fleet working with us. Let us know in the application form if you don't have a vehicle yet and we can share fleet openings when available.",
  },
  {
    q: "Can I choose when and where I drive?",
    a: "Yes. You see the route, pickup time, vehicle class, and fixed fare before accepting, and you only take the transfers that fit your area and schedule.",
  },
  {
    q: "How much will I earn?",
    a: "Every trip offer shows the fixed fare up front before you accept. Pre-booked airport and intercity routes typically pay more than short city rides, and we explain payout terms clearly at onboarding.",
  },
  {
    q: "How and when do I get paid?",
    a: "Earnings for completed trips are transferred directly to your Thai bank account on the settlement schedule agreed when you join.",
  },
  {
    q: "Is there any subscription or sign-up fee?",
    a: "No. Applying to drive with Waydidi and receiving pre-booked trip offers is completely free.",
  },
  {
    q: "Which areas in Thailand do you cover?",
    a: "We cover Bangkok (including Suvarnabhumi BKK and Don Mueang DMK), Pattaya, Hua Hin, Phuket, Krabi, Ayutthaya, Kanchanaburi, Koh Chang, Koh Kood, and major intercity routes across Thailand.",
  },
  {
    q: "What documents do I need to prepare?",
    a: "Your valid Thai public (commercial) driving licence, Thai ID card or passport, vehicle registration book (Blue / Green book), and insurance covering paying passengers.",
  },
  {
    q: "How long does approval take?",
    a: "Once you submit your online application and share clear photos of your documents on WhatsApp, our Thailand operations team reviews them and contacts you directly with next steps.",
  },
] as const;

export default function DriversPage() {
  return (
    <main className="font-home bg-[#F2F4F8] text-[#171D21]">
      {/* Band 1 — Dark Split Hero */}
      <section
        aria-label="Drive with Waydidi hero"
        className="relative isolate overflow-hidden bg-[#0D1012] text-white"
      >
        <div className="pointer-events-none absolute inset-0 -z-10 lg:left-[20%] lg:w-[80%]">
          <Image
            src="/hero-driver-customer.webp"
            alt=""
            fill
            priority
            unoptimized
            sizes="(min-width: 1024px) 80vw, 100vw"
            className="object-cover object-[70%_center]"
          />
          <div className="absolute inset-0 bg-[#0D1012]/55 lg:hidden" />
          <div
            className="hidden lg:block lg:absolute lg:inset-0"
            style={{
              background: "linear-gradient(270deg, rgba(13,16,18,0) 5.51%, #0D1012 100%)",
            }}
          />
        </div>

        <div className="mx-auto flex min-h-[358px] max-w-[1200px] items-center px-5 py-14 sm:min-h-[420px] sm:py-20">
          <div className="max-w-[560px]">
            <h1 className="text-[28px] font-medium leading-[1.1] tracking-[-0.02em] text-white sm:text-[36px] sm:leading-[1.1]">
              Earn more on every trip.
              <br />
              Drive airport and intercity routes with Waydidi.
            </h1>
            <p className="mt-3 max-w-[500px] text-[16px] leading-[1.25] tracking-[-0.01em] text-[#C1C7CD] sm:text-[20px] sm:leading-[1.25]">
              Pre-booked private transfers across Thailand with fixed fares shown up front. Join
              Waydidi and plan your week with ease.
            </p>
            <div className="mt-8">
              <a
                href="#apply"
                className="inline-flex h-[56px] w-full items-center justify-center rounded-full bg-[#D96800] px-7 text-[18px] font-medium tracking-[-0.01em] text-white transition hover:bg-[#C25A00] sm:w-auto sm:text-[20px]"
              >
                Become a driver
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Band 2A — 5-Column Key Facts Strip with #C1C7CD Vertical Dividers */}
      <section aria-label="Key facts for drivers" className="bg-[#F2F4F8]">
        <dl className="mx-auto grid max-w-[1200px] grid-cols-2 gap-x-4 gap-y-5 px-5 py-6 lg:flex lg:items-center lg:justify-between lg:gap-6">
          {STATS.map((item, idx) => (
            <div
              key={item.value}
              className={idx > 0 ? "lg:border-l lg:border-[#C1C7CD] lg:pl-10" : ""}
            >
              <dt className="sr-only">{item.label}</dt>
              <dd className="text-[22px] font-medium leading-[1.15] tracking-[-0.015em] text-[#171D21] sm:text-[28px] sm:leading-[1.1]">
                {item.value}
              </dd>
              <dd className="mt-0.5 text-[14px] leading-[1.33] text-[#697077]">{item.label}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Band 2B — Seamless Rounded White-to-Canvas Sheet: Perks + 4-Step Onboarding */}
      <section
        id="why-drive"
        aria-label="Why drive with Waydidi"
        className="scroll-mt-24 rounded-t-[32px] pt-14 pb-20 sm:pt-16"
        style={{
          background: "linear-gradient(180deg, #FFFFFF 20.51%, #F2F4F8 59.7%)",
        }}
      >
        <div className="mx-auto max-w-[1200px] px-5">
          {/* 3 Perks */}
          <ul className="grid grid-cols-1 gap-10 md:grid-cols-3 md:gap-12">
            {PERKS.map(({ icon: Icon, tone, title, text }) => (
              <li key={title}>
                <span
                  className={`grid size-20 place-items-center rounded-[22px] ${tone}`}
                  aria-hidden="true"
                >
                  <Icon size={36} strokeWidth={2} />
                </span>
                <h2 className="mt-4 text-[20px] font-medium leading-[1.15] tracking-[-0.015em] text-[#171D21]">
                  {title}
                </h2>
                <p className="mt-1.5 text-[16px] leading-[1.35] text-[#4C5258]">{text}</p>
              </li>
            ))}
          </ul>

          {/* How to get started (4 White Cards) */}
          <div id="how-to-apply" className="mt-16 scroll-mt-24 sm:mt-20">
            <h2 className="text-[26px] font-medium leading-[1.1] tracking-[-0.015em] text-[#171D21] sm:text-[32px]">
              How to get started
            </h2>
            <p className="mt-2.5 text-[16px] leading-[1.33] text-[#171D21]">
              Take these easy steps to apply for driving with Waydidi.
            </p>

            <ol className="-mx-5 mt-6 flex gap-3 overflow-x-auto px-5 pb-2 scrollbar-none lg:mx-0 lg:grid lg:grid-cols-4 lg:gap-4 lg:overflow-visible lg:px-0">
              {ONBOARDING_STEPS.map((s) => (
                <li
                  key={s.step}
                  className="flex w-[226px] shrink-0 flex-col overflow-hidden rounded-[16px] bg-white lg:w-auto"
                >
                  <div className="relative h-[240px] w-full overflow-hidden rounded-t-[16px] bg-[#E5E9F0] sm:h-[280px]">
                    {s.kind === "form" && (
                      <div
                        className="absolute inset-x-6 bottom-0 top-5 rounded-t-[24px] border-[5px] border-b-0 border-[#171D21] bg-[#171D21] p-2 pb-0"
                        aria-hidden="true"
                      >
                        <p className="px-2 pt-1 text-[10px] font-semibold text-white">Waydidi</p>
                        <div className="mt-2 h-full rounded-t-[16px] bg-white p-3">
                          <p className="text-[11px] font-semibold text-[#171D21]">Drive with Waydidi</p>
                          <div className="mt-2 flex rounded-full bg-[#F2F4F8] p-0.5 text-[7.5px]">
                            <span className="flex-1 rounded-full bg-white py-1 text-center font-medium text-[#171D21]">
                              Individual
                            </span>
                            <span className="flex-1 py-1 text-center text-[#697077]">Fleet</span>
                          </div>
                          <p className="mt-2 rounded-md bg-[#F2F4F8] p-1.5 text-[7.5px] text-[#697077]">
                            Email address
                          </p>
                          <p className="mt-1.5 rounded-md bg-[#F2F4F8] p-1.5 text-[7.5px] text-[#697077]">
                            +66 Phone / LINE / WhatsApp
                          </p>
                          <p className="mt-1.5 rounded-md bg-[#F2F4F8] p-1.5 text-[7.5px] text-[#697077]">
                            City where you operate
                          </p>
                        </div>
                      </div>
                    )}
                    {s.kind === "docs" && (
                      <div
                        className="grid h-full place-items-center bg-[#DCE3EC] p-5"
                        aria-hidden="true"
                      >
                        <div className="relative h-[160px] w-[190px]">
                          <div className="absolute left-0 top-3 grid h-[108px] w-[142px] -rotate-6 place-items-center rounded-2xl bg-white shadow-md">
                            <IdCard size={46} className="text-[#3155D6]" />
                          </div>
                          <div className="absolute bottom-2 right-0 grid h-[102px] w-[108px] rotate-6 place-items-center rounded-2xl bg-white shadow-md">
                            <FileCheck2 size={42} className="text-[#0E8A55]" />
                          </div>
                        </div>
                      </div>
                    )}
                    {s.kind === "meet" && (
                      <Image
                        src="/how-it-works-meet.webp"
                        alt="Waydidi operations onboarding check"
                        fill
                        unoptimized
                        sizes="(min-width: 1024px) 25vw, 226px"
                        className="object-cover"
                      />
                    )}
                    {s.kind === "ride" && (
                      <Image
                        src="/how-it-works-ride.webp"
                        alt="Driver starting a pre-booked Thailand transfer"
                        fill
                        unoptimized
                        sizes="(min-width: 1024px) 25vw, 226px"
                        className="object-cover"
                      />
                    )}
                  </div>
                  <div className="flex flex-1 flex-col px-4 py-5 sm:py-6">
                    <span className="inline-block w-fit rounded-full bg-[#F2F4F8] px-2.5 py-1 text-[12px] leading-[1.15] tracking-[0.02em] text-[#171D21]">
                      {s.step}
                    </span>
                    <h3 className="mt-2.5 text-[18px] font-medium leading-[1.15] tracking-[-0.015em] text-[#171D21] sm:text-[20px]">
                      {s.title}
                    </h3>
                    <p className="mt-2 text-[15px] leading-[1.33] text-[#4C5258] sm:text-[16px]">
                      {s.text}
                    </p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="mt-8 text-center">
              <a
                href="#apply"
                className="inline-flex h-12 items-center justify-center rounded-full bg-[#D96800] px-7 text-[18px] font-medium tracking-[-0.01em] text-white transition hover:bg-[#C25A00]"
              >
                Get started
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Band 3 — Floating White Rounded Sheet: "Handle every step on your phone" */}
      <section
        id="driver-app"
        aria-labelledby="driver-tool-heading"
        className="scroll-mt-24 rounded-[32px] bg-white py-20 lg:py-28"
      >
        <div className="mx-auto max-w-[1200px] px-5">
          <h2
            id="driver-tool-heading"
            className="text-[26px] font-medium leading-[1.1] tracking-[-0.015em] text-[#171D21] sm:text-[32px]"
          >
            Handle every step on your phone
          </h2>
          <p className="mt-2.5 text-[16px] leading-[1.33] text-[#171D21]">
            See your trips, update your status, and track Thai bank payouts from your mobile browser.
          </p>

          <div className="mt-10 grid gap-10 lg:grid-cols-2 lg:items-center lg:gap-16">
            <div>
              <ol className="relative grid gap-6">
                <span
                  className="pointer-events-none absolute bottom-5 left-[13px] top-5 w-[2px] bg-[#DDE1E6]"
                  aria-hidden="true"
                />
                {TOOL_STEPS.map((s, idx) => (
                  <li key={s.title} className="relative flex gap-4">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full border-[1.5px] border-[#171D21] bg-white text-[14px] font-medium text-[#171D21]">
                      {idx + 1}
                    </span>
                    <div>
                      <h3 className="text-[16px] font-medium leading-[1.15] text-[#171D21]">
                        {s.title}
                      </h3>
                      <p className="mt-1 text-[14px] leading-[1.35] text-[#4C5258]">{s.text}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="mt-8">
                <a
                  href="#trip-link-preview"
                  className="inline-flex h-12 items-center justify-center rounded-full bg-[#F2F4F8] px-6 text-[16px] font-medium text-[#B85E00] transition hover:bg-[#E7EBF1] sm:text-[18px]"
                >
                  See how the trip link works
                </a>
              </div>
            </div>

            <div className="hidden lg:flex lg:justify-center">
              <TripLinkStackMockup />
            </div>
          </div>
        </div>
      </section>

      {/* Band 4A — #F2F4F8 -> #FFFFFF Gradient Band: Requirements & Vehicle Classes */}
      <section
        aria-labelledby="requirements-heading"
        className="pt-20 pb-14 lg:pt-28"
        style={{
          background: "linear-gradient(180deg, #F2F4F8 0%, #FFFFFF 100%)",
        }}
      >
        <div className="mx-auto max-w-[1200px] px-5">
          <h2
            id="requirements-heading"
            className="text-[26px] font-medium leading-[1.15] tracking-[-0.015em] text-[#171D21] sm:text-[32px]"
          >
            Be one of our drivers.
            <br />
            Here&apos;s what you&apos;ll need.
          </h2>
          <p className="mt-2.5 max-w-[600px] text-[16px] leading-[1.33] text-[#4C5258]">
            We work with licensed, dependable drivers across Thailand who take pride in safe,
            punctual airport and intercity service.
          </p>

          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {REQUIREMENTS.map(({ icon: Icon, title, text }) => (
              <li
                key={title}
                className="rounded-[24px] border border-[#DDE1E6] bg-white p-6"
              >
                <span
                  className="grid size-11 place-items-center rounded-xl bg-[#FFF3E6] text-[#C96100]"
                  aria-hidden="true"
                >
                  <Icon size={22} />
                </span>
                <h3 className="mt-4 text-[18px] font-medium leading-[1.2] tracking-[-0.015em] text-[#171D21]">
                  {title}
                </h3>
                <p className="mt-2 text-[14px] leading-[1.4] text-[#4C5258]">{text}</p>
              </li>
            ))}
          </ul>

          {/* Real Waydidi Thailand Vehicle Classes */}
          <div className="mt-14">
            <h3 className="text-[20px] font-medium leading-[1.15] tracking-[-0.015em] text-[#171D21]">
              Vehicles we work with in Thailand
            </h3>
            <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {VEHICLES.map((v) => (
                <li
                  key={v.name}
                  className="flex flex-col items-center rounded-[24px] border border-[#DDE1E6] bg-white p-4 text-center"
                >
                  <div className="relative h-[86px] w-full">
                    <Image
                      src={v.src}
                      alt={v.name}
                      fill
                      unoptimized
                      sizes="(min-width: 1024px) 220px, 45vw"
                      className="object-contain"
                    />
                  </div>
                  <p className="mt-3 text-[15px] font-medium text-[#171D21]">{v.name}</p>
                  <p className="mt-0.5 text-[13px] text-[#697077]">{v.capacity}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Band 4B — Inline Driver Application Form (#apply) */}
      <section
        id="apply"
        aria-labelledby="apply-heading"
        className="scroll-mt-24 bg-white pb-16 pt-4 lg:pb-20"
      >
        <div className="mx-auto max-w-[940px] px-5">
          <div className="mb-6">
            <h2
              id="apply-heading"
              className="text-[28px] font-medium leading-[1.1] tracking-[-0.02em] text-[#171D21] sm:text-[36px]"
            >
              Drive with Waydidi
            </h2>
            <p className="mt-2 text-[16px] leading-[1.35] text-[#4C5258]">
              Apply in two minutes. You&apos;ll get your reference ID right away so you can send
              your documents on WhatsApp.
            </p>
          </div>
          <DriverForm />
        </div>
      </section>

      {/* Band 4C — Centered 940px 234deg Orange Gradient Join CTA Banner */}
      <section aria-label="Join Waydidi today" className="bg-white pb-20 lg:pb-28">
        <div className="mx-auto max-w-[940px] px-5">
          <div
            className="rounded-[24px] px-6 py-12 text-center text-white sm:py-16"
            style={{
              background: "linear-gradient(234deg, #FF941A 0%, #E06A00 55%, #B85200 100%)",
            }}
          >
            <h2 className="mx-auto max-w-[540px] text-[26px] font-medium leading-[1.1] tracking-[-0.015em] sm:text-[32px]">
              Start earning with Waydidi. Join today.
            </h2>
            <p className="mx-auto mt-2.5 max-w-[560px] text-[16px] leading-[1.25] text-[#F2F4F8] sm:text-[18px]">
              Drive airport and intercity routes across Thailand. Accept pre-booked transfers with
              clear upfront fares.
            </p>
            <a
              href="#apply"
              className="mt-8 inline-flex h-12 items-center justify-center rounded-full bg-[#F2F4F8] px-6 text-[18px] font-medium text-[#B85E00] transition hover:bg-white"
            >
              Become a Waydidi driver
            </a>
          </div>
        </div>
      </section>

      {/* Band 5 — Full-Bleed Warm-Cream #FFF3E6 2-Column Independent Multi-Expand FAQ */}
      <section
        id="driver-faq"
        aria-labelledby="driver-faq-heading"
        className="scroll-mt-24 bg-[#FFF3E6] py-20 lg:py-28"
      >
        <div className="mx-auto max-w-[1200px] px-5">
          <h2
            id="driver-faq-heading"
            className="text-[22px] font-medium leading-[1.15] tracking-[-0.015em] text-[#171D21]"
          >
            Frequently Asked Questions
          </h2>
          <p className="mt-2 hidden text-[16px] leading-[1.33] text-[#171D21] sm:block">
            If you have any questions, here are the answers.
          </p>
          <DriverFaq items={FAQ} />
        </div>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "FAQPage",
              mainEntity: FAQ.map((f) => ({
                "@type": "Question",
                name: f.q,
                acceptedAnswer: { "@type": "Answer", text: f.a },
              })),
            }).replace(/</g, "\\u003c"),
          }}
        />
      </section>

      {/* Band 6 — Dark #171D21 Driver Tool Showcase Card with #2B3036 Curved Road SVG */}
      <section
        id="trip-link-preview"
        aria-labelledby="trip-link-heading"
        className="scroll-mt-24 bg-white py-20 lg:py-28"
      >
        <div className="mx-auto max-w-[1200px] px-5">
          <div className="relative overflow-hidden rounded-[24px] bg-[#171D21] px-6 pt-12 text-center text-[#F2F4F8] sm:pt-20">
            <svg
              className="pointer-events-none absolute inset-0 size-full"
              viewBox="0 0 1176 560"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M720 -30 C 660 110, 960 140, 880 280 S 660 440, 900 590"
                fill="none"
                stroke="#2B3036"
                strokeWidth="32"
                strokeLinecap="round"
              />
            </svg>

            <h2
              id="trip-link-heading"
              className="relative mx-auto max-w-[660px] text-[22px] font-medium leading-[1.1] tracking-[-0.02em] text-[#F2F4F8] sm:text-[44px]"
            >
              Plan, drive, earn. Your Waydidi trip link makes it easy.
            </h2>
            <p className="relative mx-auto mt-4 hidden max-w-[560px] text-[18px] leading-[1.2] text-[#F2F4F8] sm:block">
              No app to download — every confirmed transfer comes with a private mobile trip link
              with live status buttons and pickup details.
            </p>

            {/* Mobile stacked quick actions */}
            <div className="relative mt-6 flex flex-col gap-3 sm:hidden">
              <a
                href="#apply"
                className="inline-flex h-12 items-center justify-center rounded-full bg-[#D96800] px-6 text-[16px] font-medium text-white"
              >
                Apply online
              </a>
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-white px-6 text-[16px] font-medium text-[#171D21]"
              >
                <MessageCircle size={18} aria-hidden="true" />
                WhatsApp ops team
              </a>
            </div>

            {/* Bottom layout: staggered phones + desktop quick-action card */}
            <div className="relative mt-10 lg:mt-12 lg:grid lg:grid-cols-[1fr_280px] lg:items-center lg:gap-10 lg:px-12">
              <div className="self-end">
                <TripLinkMockups />
              </div>
              <div className="hidden rounded-[20px] bg-white p-6 text-left text-[#171D21] shadow-lg lg:block">
                <p className="text-[18px] font-medium leading-[1.2] text-[#171D21]">
                  Ready to drive with Waydidi?
                </p>
                <p className="mt-2 text-[14px] leading-[1.4] text-[#4C5258]">
                  Apply online in two minutes or message our Thailand operations desk directly.
                </p>
                <div className="mt-5 grid gap-2.5">
                  <a
                    href="#apply"
                    className="inline-flex h-11 items-center justify-center rounded-full bg-[#D96800] px-5 text-[15px] font-medium text-white transition hover:bg-[#C25A00]"
                  >
                    Apply online
                  </a>
                  <a
                    href={WHATSAPP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-[#DDE1E6] bg-[#F2F4F8] px-4 text-[14px] font-medium text-[#171D21] transition hover:bg-white"
                  >
                    <MessageCircle size={16} aria-hidden="true" />
                    {WHATSAPP}
                  </a>
                </div>
                <p className="mt-3 flex items-center gap-1.5 text-[12px] text-[#697077]">
                  <CreditCard size={14} aria-hidden="true" />
                  Direct Thai bank payouts · No app fees
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Band 7 — Popular Areas Across Thailand (4-Column Grid, Real Waydidi Destination Slugs Only) */}
      <section aria-labelledby="areas-heading" className="bg-[#F2F4F8] py-20">
        <div className="mx-auto max-w-[1200px] px-5">
          <h2
            id="areas-heading"
            className="text-[20px] font-medium leading-[1.15] tracking-[-0.015em] text-[#171D21]"
          >
            Popular areas across Thailand
          </h2>
          <ul className="mt-6 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
            {destinations.map((d) => (
              <li key={d.slug}>
                <Link
                  href={`/destinations/${d.slug}`}
                  className="text-[14px] leading-[1.33] text-[#4C5258] transition hover:text-[#171D21] hover:underline"
                >
                  {d.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Band 8 — Shared Site Footer */}
      <PublicFooter />
    </main>
  );
}
