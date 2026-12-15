import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, breadcrumbSchema, type Crumb } from "@/components/seo";
import { SUPPORT_EMAIL, WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import { SITE_URL } from "@/lib/public-content";

export const metadata: Metadata = {
  title: "Driver Privacy Policy | Waydidi Travel",
  description:
    "How Waydidi Travel collects, protects, and retains personal data for drivers and fleet partners in Thailand under the Thailand PDPA.",
  alternates: { canonical: `${SITE_URL}/drivers/privacy-policy` },
};

const CRUMBS: Crumb[] = [
  { name: "Home", path: "/" },
  { name: "Drive with Waydidi", path: "/drivers" },
  { name: "Driver Privacy Policy", path: "/drivers/privacy-policy" },
];

const TOC_ITEMS = [
  { id: "who-handles-your-data", label: "(1) Who handles your data" },
  { id: "data-and-lawful-basis", label: "(2) What data we handle & lawful basis" },
  { id: "retention-period", label: "(3) How long we keep your data" },
  { id: "cross-border-transfers", label: "(4) Where your data is processed" },
  { id: "your-pdpa-rights", label: "(5) Your rights under Thailand PDPA" },
  { id: "data-categories-schedule", label: "Driver Data Categories & Request Procedures" },
] as const;

type DataCategory = {
  heading: string;
  collected: string;
  sources: string;
  purposes: string;
  recipients: string;
};

const DATA_CATEGORIES: readonly DataCategory[] = [
  {
    heading: "1. Category: Application & Contact Identifiers",
    collected:
      "Full name, applicant type (individual or fleet), email address, phone/LINE/WhatsApp number, operating city, languages spoken, vehicle type/year, fleet size, optional application notes.",
    sources: "Directly from you via /drivers or onboarding messages.",
    purposes: "Applicant screening, onboarding coordination, contract preparation, anti-spam protection.",
    recipients:
      "Waydidi operations staff, Cloudflare (hosting/D1/Turnstile), Resend (email), LINE/Telegram (dispatch onboarding).",
  },
  {
    heading: "2. Category: Identity, Licence & Vehicle Verification Documents",
    collected:
      "Thai public driving licence copy, national ID card or passport copy, vehicle registration & passenger insurance records, licence plate number, driver portrait photo, exterior/interior vehicle photos.",
    sources: "Directly from you during onboarding or renewal checks.",
    purposes:
      "Identity verification, safety compliance, passenger identification at pickup, fraud prevention.",
    recipients:
      "Waydidi operations staff (restricted access), Cloudflare R2 (private encrypted storage), assigned Passengers (portrait photo, name, vehicle & plate only — never ID/licence copies), Thai authorities if legally compelled.",
  },
  {
    heading: "3. Category: Financial & Payout Information",
    collected:
      "Thai bank code, bank account number / PromptPay account details (encrypted at rest), account holder name, agreed trip fares, payout ledger and settlement records.",
    sources: "Directly from you via private post-trip driver link or fleet settlement onboarding.",
    purposes: "Driver payouts, fraud/account-change detection, Thai tax and accounting compliance.",
    recipients:
      "Waydidi finance/operations staff, Cloudflare D1 (encrypted at rest), payout banking channels, Telegram internal admin verification alerts, Thai Revenue Department / auditors where required by law.",
  },
  {
    heading: "4. Category: Trip Dispatch, Offers & Performance Records",
    collected:
      "Assigned booking references, pickup/drop-off schedules, offer acceptance/decline logs, trip milestone timestamps (going_to_standby through completed), passenger verification records, driver notes, service feedback.",
    sources: "Directly from you (private trip link / LINE) and generated through our dispatch system.",
    purposes:
      "Performing transport bookings, live customer status updates, dispute resolution, service quality management.",
    recipients:
      "Assigned Passengers, booking Travel Partners (trip status only), Cloudflare D1, LINE/Telegram dispatch channels.",
  },
  {
    heading: "5. Category: Live Journey Geolocation & Trip Evidence Photos",
    collected:
      "Live GPS coordinates (latitude, longitude, accuracy, timestamps) strictly during active assigned trips; pickup/drop-off evidence photos with timestamp/GPS metadata.",
    sources:
      "Automatically from your browser/device when you enable trip tracking on your private driver link, and photos you capture during pickup/drop-off.",
    purposes:
      "Passenger and driver safety, route-deviation and unexplained-stop alerts, pickup confirmation, dispute resolution.",
    recipients:
      "Waydidi operations staff, Google Maps Platform (route-corridor geometry calculation), Cloudflare D1/R2 (90-day GPS purge & auto-expiring private R2 evidence), LINE operations safety alerts.",
  },
  {
    heading: "6. Category: Technical, Security & Anti-Abuse Signals",
    collected:
      "Salted IP rate-limit hashes, Cloudflare Turnstile verification tokens, hashed private trip access tokens, request timestamps, error/security logs.",
    sources: "Automatically collected when submitting /drivers or opening private driver trip links.",
    purposes:
      "Bot/spam prevention, brute-force protection, protecting private trip links and driver bank submissions.",
    recipients: "Cloudflare (Workers/Turnstile/D1), Waydidi engineering/security operations.",
  },
];

const INLINE_LINK =
  "text-[#0066CC] underline underline-offset-2 transition-colors hover:text-[#171D21]";
const PART1_H2 = "mb-4 mt-6 scroll-mt-24 text-[14px] font-bold leading-[1.45] text-[#171D21]";
const BODY_P = "mb-4 text-[14px] leading-[1.5] text-[#171D21]";

export default function DriverPrivacyPolicyPage() {
  return (
    <main className="font-home bg-[#171D21] text-[#171D21]">
      <JsonLd data={breadcrumbSchema(CRUMBS)} />

      <section
        aria-label="Driver privacy policy"
        data-driver-privacy-canvas="true"
        className="bg-[#171D21] px-2 pb-16 pt-10 sm:px-4 md:pb-24 md:pt-16"
      >
        <div className="mx-auto max-w-[752px]">
          <Breadcrumbs
            crumbs={CRUMBS}
            className="mb-5 flex justify-center text-[12px] leading-[18px] text-white/75 [&_a:hover]:text-white [&_ol]:justify-center"
          />

          <article
            data-driver-privacy-sheet="true"
            className="w-full rounded-[24px] bg-white px-6 py-10 text-[#171D21] md:px-10 md:py-14"
          >
            <h1 className="mb-6 text-center text-[32px] font-medium leading-[1.1] tracking-[-0.5px] text-[#171D21] md:text-[44px]">
              Waydidi: Driver Privacy Policy
            </h1>
            <p className="mb-8 text-center text-[14px] leading-[1.35] text-[#171D21]">
              Updated as of December 15, 2026
            </p>

            <details className="group mb-7 rounded-2xl border border-slate-200 bg-[#F7F8FA] px-4 py-1 text-left">
              <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 text-[13.5px] font-semibold text-[#171D21] [&::-webkit-details-marker]:hidden">
                <span>On this page</span>
                <ChevronDown
                  aria-hidden="true"
                  className="size-4 shrink-0 text-slate-500 transition-transform duration-200 group-open:rotate-180"
                />
              </summary>
              <nav aria-label="On this page" className="border-t border-slate-200/80 pb-3 pt-2">
                <ol className="grid gap-x-4 gap-y-0.5 sm:grid-cols-2">
                  {TOC_ITEMS.map((item) => (
                    <li key={item.id}>
                      <a
                        href={`#${item.id}`}
                        className="inline-flex min-h-[40px] w-full items-center py-1 text-[13px] font-medium leading-[1.35] text-[#0066CC] underline-offset-2 hover:text-[#171D21] hover:underline"
                      >
                        {item.label}
                      </a>
                    </li>
                  ))}
                </ol>
              </nav>
            </details>

            <p className="mb-4 text-[14px] font-bold leading-[1.5] text-[#171D21]">
              For independent drivers, chauffeurs, and fleet partners cooperating with Waydidi
              Travel in Thailand
            </p>

            <p className={BODY_P}>
              Please refer to the information below on how Waydidi Travel handles your personal data
              when you apply to drive, complete onboarding verification, accept trip assignments,
              and receive payouts with us. For travellers booking rides, see our general{" "}
              <Link href="/privacy" className={INLINE_LINK}>
                Privacy Policy
              </Link>
              ,{" "}
              <Link href="/safety-driver-standards" className={INLINE_LINK}>
                Safety &amp; Driver Standards
              </Link>
              , and{" "}
              <Link href="/data-deletion" className={INLINE_LINK}>
                Data Deletion
              </Link>{" "}
              guide.
            </p>

            <h2 id="who-handles-your-data" className={PART1_H2}>
              (1) Who handles your data:
            </h2>
            <p className={BODY_P}>
              <strong>Waydidi Travel</strong> (operated from Bangkok, Thailand; DBD Registration
              No.: 16912020130; website{" "}
              <Link href="/" className={INLINE_LINK}>
                {SITE_URL}
              </Link>
              ) is the <strong>Data Controller</strong> under Thailand&apos;s Personal Data
              Protection Act B.E. 2562 (<strong>PDPA</strong>), because we decide why and how your
              personal data is processed (<strong>Waydidi</strong> or <strong>we</strong>).
            </p>
            <p className={BODY_P}>
              Waydidi uses vetted third-party technology and messaging suppliers who process your
              data on our behalf as <strong>Data Processors</strong> under appropriate contractual
              and security safeguards (including Cloudflare for hosting, database, private document
              storage, and anti-bot checks; Resend for transactional email; Google Maps Platform for
              trip route-corridor checks; and LINE and Telegram for operational dispatch). Waydidi
              may disclose your data to Thai public authorities, transport regulators, or law
              enforcement where required by law. Selected trip-service details (such as your name,
              portrait photo, contact channel, vehicle model, and licence plate) are shared with
              assigned Passengers and relevant Travel Partners so they can identify you safely at
              pickup.
            </p>

            <h2 id="data-and-lawful-basis" className={PART1_H2}>
              (2) What data we handle, for what purpose, and on what lawful basis:
            </h2>
            <ol className="mb-4 list-decimal space-y-2.5 pl-8 text-[14px] leading-[1.5] text-[#171D21]">
              <li>
                <strong>
                  Application and pre-onboarding review (Contractual necessity — steps prior to
                  entering a contract &amp; Legitimate interest):
                </strong>{" "}
                When you submit an application at{" "}
                <Link href="/drivers" className={INLINE_LINK}>
                  /drivers
                </Link>{" "}
                as an individual driver or fleet owner, we process the contact, city, vehicle, fleet
                size, language, and experience details you provide—along with Cloudflare Turnstile
                anti-bot verification and rate-limit security signals—to evaluate your eligibility
                and contact you about onboarding.
              </li>
              <li>
                <strong>
                  Driver identity, licence, and vehicle verification (Contractual necessity, Legal
                  obligation &amp; Explicit consent where sensitive ID/photo data applies):
                </strong>{" "}
                Before activating your driver profile, we verify and privately store your Thai
                public driving licence, national ID card or passport copy, vehicle registration,
                passenger insurance details, driver portrait photo, and vehicle photos to meet
                Thailand transport safety standards and protect passengers.
              </li>
              <li>
                <strong>
                  Trip dispatch, execution, and passenger coordination (Contractual necessity &amp;
                  Legitimate interest):
                </strong>{" "}
                To arrange and fulfill confirmed bookings, we process your name, portrait photo,
                phone/LINE contact details, availability, vehicle model, licence plate, private
                time-limited trip link tokens, offer responses, trip status milestones, and
                pickup/drop-off details (<strong>Service Information</strong>). Necessary Service
                Information is shared with the assigned Passenger and booking partner so pickup and
                communication run smoothly.
              </li>
              <li>
                <strong>
                  Live journey safety monitoring and trip evidence (Legitimate interest in
                  passenger/driver safety &amp; Contractual necessity):
                </strong>{" "}
                Strictly during active assigned trips (from heading to pickup until drop-off), our
                driver trip link may collect GPS coordinates, timestamps, and pickup/drop-off
                evidence photos to verify timely arrival, detect major route deviations or
                unexplained stops, and resolve customer or safety incidents. We do{" "}
                <strong>not</strong> track your device location outside active Waydidi trips.
              </li>
              <li>
                <strong>
                  Payouts, tax, and statutory accounting compliance (Legal obligation &amp;
                  Contractual necessity):
                </strong>{" "}
                After non-cash trips are completed, we collect and encrypt at rest your Thai bank
                code, bank account number (or PromptPay-linked account), account holder name, agreed
                driver fares, and payout history so we can pay you accurately and fulfill Thai tax,
                withholding, and accounting laws.
              </li>
              <li>
                <strong>
                  Quality evaluation, fraud prevention, and legal claims (Legitimate interest):
                </strong>{" "}
                We evaluate trip completion records, passenger feedback, and incident logs to
                maintain service quality, prevent unauthorised account or bank-detail changes, and
                establish, exercise, or defend legal claims.
              </li>
            </ol>

            <h2 id="retention-period" className={PART1_H2}>
              (3) How long we keep your data:
            </h2>
            <p className={BODY_P}>
              We keep your personal data only for as long as needed for the purposes described above
              and to satisfy Thai legal requirements:
            </p>
            <ul className="mb-4 list-disc space-y-2 pl-8 text-[14px] leading-[1.5] text-[#171D21]">
              <li>
                <strong>Driver applications (not onboarded):</strong> Up to{" "}
                <strong>12 months</strong> from application review, unless you ask us to delete your
                details sooner or ask us to keep them on file for future openings.
              </li>
              <li>
                <strong>
                  Active driver profile, cooperation, and payout/accounting records:
                </strong>{" "}
                For the duration of our cooperation and up to <strong>5 years</strong> after
                cooperation ends (or longer where Thai tax, accounting, or transport regulations
                require retention, such as up to 5–10 years for statutory tax and accounting
                vouchers).
              </li>
              <li>
                <strong>Live trip GPS telemetry (journey_locations):</strong> Automatically
                scheduled for deletion after <strong>90 days</strong> from the trip date unless
                preserved for an open safety incident or legal dispute.
              </li>
              <li>
                <strong>Trip pickup/drop-off evidence photos:</strong> Stored in private object
                storage and automatically purged (together with associated GPS coordinates) once the
                operational evidence retention window expires, unless held for an active dispute or
                safety investigation.
              </li>
            </ul>

            <h2 id="cross-border-transfers" className={PART1_H2}>
              (4) Where your data is processed and cross-border transfers:
            </h2>
            <p className={BODY_P}>
              Waydidi operates in Thailand, while certain cloud infrastructure and communication
              processors we rely on (including Cloudflare, Resend, Google Maps Platform, LINE, and
              Telegram) may store or process data on servers located outside Thailand. Whenever
              personal data is transferred outside Thailand, Waydidi relies on appropriate
              safeguards in accordance with Thailand&apos;s PDPA (Sections 28–29), including
              contractual data-protection commitments, encryption in transit (TLS) and at rest for
              sensitive fields such as driver bank account numbers, strict access controls, and
              private non-public storage for verification documents and trip photos.
            </p>

            <h2 id="your-pdpa-rights" className={PART1_H2}>
              (5) Your rights under Thailand PDPA:
            </h2>
            <p className={BODY_P}>
              Under Thailand&apos;s Personal Data Protection Act B.E. 2562 (PDPA), subject to
              applicable legal conditions and exemptions, you have the right to:
            </p>
            <ul className="mb-4 list-disc space-y-2 pl-8 text-[14px] leading-[1.5] text-[#171D21]">
              <li>
                <strong>Right of Access:</strong> Request access to and a copy of the personal data
                Waydidi holds about you, and ask how it was obtained.
              </li>
              <li>
                <strong>Right to Rectification:</strong> Ask us to correct inaccurate, incomplete,
                or outdated driver profile, vehicle, or contact details.
              </li>
              <li>
                <strong>Right to Erasure (Deletion):</strong> Request deletion or anonymisation of
                your personal data where it is no longer necessary or where lawful grounds apply
                (note: we may be legally required to retain restricted accounting/tax records).
              </li>
              <li>
                <strong>Right to Restriction of Processing:</strong> Ask us to suspend working with
                your data while accuracy, legal claims, or an objection are being reviewed.
              </li>
              <li>
                <strong>Right to Data Portability:</strong> Request your provided personal data in a
                structured, commonly used, machine-readable format where technically feasible.
              </li>
              <li>
                <strong>Right to Object:</strong> Object to processing based on our legitimate
                interests, unless we demonstrate overriding legitimate grounds or legal claims.
              </li>
              <li>
                <strong>Right to Withdraw Consent:</strong> Where any processing relies on your
                consent (for example, optional messaging channels), withdraw consent at any time
                without affecting prior lawful processing.
              </li>
              <li>
                <strong>Right to Lodge a Complaint:</strong> If you believe our handling of your
                personal data infringes Thailand&apos;s PDPA, you have the right to file a complaint
                with Thailand&apos;s{" "}
                <strong>Personal Data Protection Committee (PDPC)</strong> (
                <a
                  href="https://www.pdpc.or.th"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={INLINE_LINK}
                >
                  https://www.pdpc.or.th
                </a>
                ).
              </li>
            </ul>
            <p className={BODY_P}>
              To exercise any of these rights, contact us at{" "}
              <a href={`mailto:${SUPPORT_EMAIL}`} className={INLINE_LINK}>
                {SUPPORT_EMAIL}
              </a>{" "}
              or via WhatsApp at{" "}
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={INLINE_LINK}
              >
                {WHATSAPP}
              </a>
              . You may also review our deletion steps at{" "}
              <Link href="/data-deletion" className={INLINE_LINK}>
                /data-deletion
              </Link>
              . We respond without undue delay and within <strong>30 days</strong> as required under
              Thailand&apos;s PDPA.
            </p>

            <h2
              id="data-categories-schedule"
              className="mb-4 mt-10 scroll-mt-24 text-[22px] font-medium uppercase leading-[1.15] tracking-[-0.25px] text-[#171D21] md:text-[32px] md:leading-[1.1]"
            >
              DRIVER DATA CATEGORIES, RECIPIENTS &amp; REQUEST PROCEDURES
            </h2>
            <p className="mb-4 text-[14px] font-bold leading-[1.5] text-[#171D21]">
              (Detailed PDPA transparency schedule for Waydidi Travel drivers and fleet partners)
            </p>
            <p className={BODY_P}>
              The schedule below outlines every category of driver personal data Waydidi Travel
              collects, the sources from which it is obtained, the operational and legal purposes
              for processing it, and the categories of recipients to whom it may be disclosed.{" "}
              <strong>Waydidi does not sell drivers&apos; personal data.</strong>
            </p>

            <div className="space-y-6">
              {DATA_CATEGORIES.map((category) => (
                <div key={category.heading} className="text-[14px] leading-[1.5] text-[#171D21]">
                  <h3 className="mb-2 font-bold text-[#171D21]">{category.heading}</h3>
                  <ul className="list-disc space-y-1.5 pl-8">
                    <li>
                      <strong>Data we collect:</strong> {category.collected}
                    </li>
                    <li>
                      <strong>Sources:</strong> {category.sources}
                    </li>
                    <li>
                      <strong>Purposes:</strong> {category.purposes}
                    </li>
                    <li>
                      <strong>Disclosed to:</strong> {category.recipients}
                    </li>
                  </ul>
                </div>
              ))}
            </div>

            <div className="mt-8 space-y-4 border-t border-slate-200 pt-6">
              <div>
                <h3 className="mb-1.5 text-[14px] font-bold leading-[1.45] text-[#171D21]">
                  How to update or correct your driver details:
                </h3>
                <p className={BODY_P}>
                  Contact Waydidi operations via your onboarding channel, email{" "}
                  <a href={`mailto:${SUPPORT_EMAIL}`} className={INLINE_LINK}>
                    {SUPPORT_EMAIL}
                  </a>
                  , or message WhatsApp{" "}
                  <a
                    href={WHATSAPP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={INLINE_LINK}
                  >
                    {WHATSAPP}
                  </a>{" "}
                  to update your vehicle, licence renewal, phone/LINE, or bank account details.
                </p>
              </div>

              <div>
                <h3 className="mb-1.5 text-[14px] font-bold leading-[1.45] text-[#171D21]">
                  How to request restriction or withdrawal of consent:
                </h3>
                <p className={BODY_P}>
                  Email{" "}
                  <a href={`mailto:${SUPPORT_EMAIL}`} className={INLINE_LINK}>
                    {SUPPORT_EMAIL}
                  </a>{" "}
                  stating which processing activity or messaging channel you wish to restrict or opt
                  out of.
                </p>
              </div>

              <div>
                <h3 className="mb-1.5 text-[14px] font-bold leading-[1.45] text-[#171D21]">
                  How to request deletion of your driver personal data:
                </h3>
                <p className={BODY_P}>
                  Email{" "}
                  <a href={`mailto:${SUPPORT_EMAIL}`} className={INLINE_LINK}>
                    {SUPPORT_EMAIL}
                  </a>{" "}
                  (or WhatsApp{" "}
                  <a
                    href={WHATSAPP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={INLINE_LINK}
                  >
                    {WHATSAPP}
                  </a>
                  ) with the subject &ldquo;Driver Data Deletion Request&rdquo; or follow{" "}
                  <Link href="/data-deletion" className={INLINE_LINK}>
                    /data-deletion
                  </Link>
                  . We verify your identity first and complete deletion or anonymisation within 30
                  days, retaining only restricted copies required by Thai tax, accounting, safety,
                  or legal obligations.
                </p>
              </div>

              <div>
                <h3 className="mb-1.5 text-[14px] font-bold leading-[1.45] text-[#171D21]">
                  Waydidi does not sell drivers&apos; personal data:
                </h3>
                <p className="text-[14px] leading-[1.5] text-[#171D21]">
                  Waydidi never sells, rents, or trades driver personal data, contact lists, or
                  document records to data brokers or third-party marketers.
                </p>
              </div>
            </div>
          </article>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
