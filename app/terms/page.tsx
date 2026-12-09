import type { Metadata } from "next";
import Link from "next/link";
import {
  LEGAL_LINK_CLASS,
  LegalCallout,
  LegalDocumentPage,
  LegalList,
  LegalSection,
  type LegalTocItem,
} from "@/components/legal-document-page";
import { SUPPORT_EMAIL, WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import { SITE_URL } from "@/lib/public-content";
import {
  FULL_REFUND_HOURS,
  GENERAL_REFUND_TIERS,
  PARTIAL_REFUND_HOURS,
  PARTIAL_REFUND_PERCENT,
  REFUND_POLICY_TIMEZONE,
  REFUND_POLICY_VERSION,
} from "@/lib/refund-policy";
import { AIRPORT_FREE_WAIT_MINUTES, STANDARD_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

const URL_PATH = "/terms";

export const metadata: Metadata = {
  title: "Terms of Use | Waydidi Travel",
  description:
    "Read Waydidi Travel's Terms of Use for private transfers and hourly chauffeur bookings across Thailand, including pricing, waiting times, changes, cancellations, and liability.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
};

const TOC: LegalTocItem[] = [
  { id: "binding-terms", label: "Binding Terms of Use" },
  { id: "scope-of-service", label: "Scope of Service" },
  { id: "booking-confirmation", label: "Booking & Confirmation" },
  { id: "pricing-payments", label: "Pricing, Currencies & Payments" },
  { id: "passenger-responsibilities", label: "Passenger Responsibilities & Conduct" },
  { id: "luggage-child-seats", label: "Luggage, Vehicle Capacity & Child Seats" },
  { id: "pickup-waiting-delays", label: "Pickup, Flight Tracking & Waiting Time" },
  { id: "changes-cancellations", label: "Changes, Cancellations & Refunds" },
  { id: "operational-changes", label: "Operational & Vehicle Changes" },
  { id: "accounts-acceptable-use", label: "Accounts, Promo Codes & Acceptable Use" },
  { id: "intellectual-property", label: "Intellectual Property & Reviews" },
  { id: "liability-force-majeure", label: "Limitation of Liability & Force Majeure" },
  { id: "privacy-pdpa", label: "Privacy & Thailand PDPA" },
  { id: "governing-law-contact", label: "Governing Law, Severability & Contact" },
];

export default function TermsPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Terms of Use", path: URL_PATH },
  ];

  return (
    <LegalDocumentPage
      title="Waydidi: Terms of Use"
      documentHeading="Waydidi Travel Terms of Use"
      crumbs={crumbs}
      effectiveLabel={`Effective date: ${REFUND_POLICY_VERSION} · All times in Thailand time (${REFUND_POLICY_TIMEZONE})`}
      siblingLink={{
        prefix: "Looking for cancellation timelines and refund rules? Read our ",
        label: "Refund & Cancellation Policy",
        href: "/refund-policy",
        suffix: ".",
      }}
      toc={TOC}
    >
      <LegalSection id="binding-terms" title="Binding Terms of Use">
        <p>
          These Terms of Use (&ldquo;Terms&rdquo;) govern your access to and use of{" "}
          <strong>waydidi.com</strong>, customer booking portals, partner and storefront booking
          flows, and official WhatsApp, LINE, and website chat quotes operated by{" "}
          <strong>Waydidi Travel</strong> (Bangkok, Thailand).
        </p>
        <p>
          By browsing our website, requesting a quote, or confirming a booking, you confirm that
          you have read, understood, and agreed to these Terms and the policies referenced in them.
          If you book on behalf of another passenger, family, or company, you represent that you
          have authority to accept these Terms on their behalf.
        </p>
        <p>
          Waydidi Travel may update these Terms from time to time. Updated Terms take effect when
          published on this page and apply to bookings placed on or after the updated effective
          date.
        </p>
      </LegalSection>

      <LegalSection id="scope-of-service" title="Scope of Service">
        <p>
          Waydidi Travel arranges private, pre-booked door-to-door road transfers and hourly
          private-driver services across Thailand, including airport pickups, hotels, private
          residences, ferry piers, and intercity journeys, delivered by vetted local drivers and
          licensed partner transport operators.
        </p>
        <p>
          Waydidi Travel does not operate scheduled public transit, airlines, or ferries unless an
          associated add-on is explicitly stated on your booking confirmation.
        </p>
      </LegalSection>

      <LegalSection id="booking-confirmation" title="Booking & Confirmation">
        <p>
          To request a ride, you provide your route or hourly itinerary, service date and pickup
          time, passenger count, luggage count, vehicle category, and preferred payment method. A
          booking becomes confirmed only when Waydidi Travel issues a booking reference and
          confirmation details.
        </p>
        <LegalList>
          <li>
            <strong>Age requirement:</strong> You must be at least 18 years old to place a
            booking. Passengers under 18 must travel accompanied by a responsible adult.
          </li>
          <li>
            <strong>Booking for someone else:</strong> When booking for another traveller, you must
            provide accurate passenger contact details and ensure they are aware of these Terms,
            pickup instructions, and luggage limits.
          </li>
          <li>
            <strong>Accuracy review:</strong> Please check your confirmation immediately upon
            receipt and notify us right away if any date, time, flight number, or address needs
            correction.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection id="pricing-payments" title="Pricing, Currencies & Payments">
        <p>
          Every confirmed booking carries an upfront fixed price shown on your booking
          confirmation. Unless otherwise noted on your service details, the quoted fare includes
          the vehicle, private driver, fuel, and stated standard expressway tolls. Undeclared extra
          stops, route deviations, or waiting time beyond the free allowance are not included and
          may incur additional charges.
        </p>
        <p>
          Accepted payment methods include secure online checkout via trusted payment providers
          (such as <strong>Payso</strong>), bank transfer (including <strong>Wise</strong> and{" "}
          <strong>Revolut</strong>), or <strong>cash to the driver</strong> where offered at
          booking. Waydidi Travel never stores your full card number or CVV.
        </p>
        <p>
          If your card or bank account is billed in a currency other than the booking currency,
          your card issuer or bank may apply its own exchange rate or foreign-transaction fee,
          which Waydidi Travel does not control. Separate written commercial agreements with
          approved travel agencies or corporate partners supersede retail pricing terms where
          applicable.
        </p>
      </LegalSection>

      <LegalSection id="passenger-responsibilities" title="Passenger Responsibilities & Conduct">
        <p>
          To ensure a smooth pickup and safe journey, passengers are responsible for providing
          accurate contact details (active mobile phone, WhatsApp, or LINE), an exact pickup
          address or building pin, valid flight or ferry numbers, and accurate passenger and
          luggage counts.
        </p>
        <LegalList>
          <li>
            <strong>Road safety:</strong> All passengers must comply with Thai road-safety laws,
            including wearing seatbelts where fitted.
          </li>
          <li>
            <strong>Vehicle rules:</strong> Smoking, vaping, illegal substances, and open
            intoxication are strictly prohibited inside vehicles.
          </li>
          <li>
            <strong>Care and respect:</strong> Passengers must treat drivers respectfully and are
            responsible for reasonable cleaning or repair costs caused by spills, misuse, or
            negligence.
          </li>
        </LegalList>
        <p>
          A driver or Waydidi Travel may refuse boarding or terminate a ride without refund if a
          passenger behaves in an unsafe, unlawful, or abusive manner.
        </p>
      </LegalSection>

      <LegalSection id="luggage-child-seats" title="Luggage, Vehicle Capacity & Child Seats">
        <p>
          You must select a vehicle category that safely fits both your passenger group and total
          luggage. Standard allowances and vehicle sizing are outlined in our{" "}
          <Link href="/luggage-policy" className={LEGAL_LINK_CLASS}>
            Luggage Policy
          </Link>
          .
        </p>
        <p>
          Oversized or special items (such as surfboards, golf bags, strollers, wheelchairs, or
          bicycles) and child seats must be declared when booking so we can assign an appropriate
          vehicle and equipment. Undeclared excess passengers or luggage may require an upgraded
          vehicle at additional cost or prevent safe departure without refund.
        </p>
      </LegalSection>

      <LegalSection id="pickup-waiting-delays" title="Pickup, Flight Tracking & Waiting Time">
        <p>
          Every Waydidi private transfer includes complimentary waiting time so you can clear the
          terminal or hotel lobby comfortably:
        </p>
        <LegalList>
          <li>
            <strong>Airport pickups:</strong> Include{" "}
            <strong>{AIRPORT_FREE_WAIT_MINUTES} minutes</strong> of free waiting measured from
            your flight&apos;s actual landing time when a valid flight number is supplied at
            booking.
          </li>
          <li>
            <strong>Non-airport pickups:</strong> Hotels, residences, and piers include{" "}
            <strong>{STANDARD_FREE_WAIT_MINUTES} minutes</strong> of free waiting from the
            scheduled pickup time.
          </li>
        </LegalList>
        <p>
          Estimated journey times are for planning guidance only and can be affected by Bangkok or
          regional traffic, weather, immigration queues, baggage delivery, or ferry schedules.
          Passengers remain responsible for allowing sufficient buffer time before onward flights,
          trains, or ferries. Extra waiting time or unscheduled detours outside the confirmed
          itinerary require confirmation and may incur extra charges.
        </p>
      </LegalSection>

      <LegalSection id="changes-cancellations" title="Changes, Cancellations & Refunds">
        <p>
          Full cancellation rules, notice windows, and refund mechanics are set out in our{" "}
          <Link href="/refund-policy" className={LEGAL_LINK_CLASS}>
            Refund &amp; Cancellation Policy
          </Link>
          , which forms part of these Terms. Unless a specific fare or cancellation option accepted
          at checkout states otherwise, general cancellation refunds apply in Thailand time (
          {REFUND_POLICY_TIMEZONE}):
        </p>
        <LegalList>
          <li>
            <strong>{GENERAL_REFUND_TIERS[0].label}:</strong> 100% refund (more than{" "}
            {FULL_REFUND_HOURS} hours before pickup).
          </li>
          <li>
            <strong>{GENERAL_REFUND_TIERS[1].label}:</strong> {PARTIAL_REFUND_PERCENT}% refund (
            {PARTIAL_REFUND_HOURS}&ndash;{FULL_REFUND_HOURS} hours before pickup).
          </li>
          <li>
            <strong>{GENERAL_REFUND_TIERS[2].label} or no-show:</strong> Non-refundable (less
            than {PARTIAL_REFUND_HOURS} hours before pickup).
          </li>
        </LegalList>
        <p>
          Date, time, vehicle, or itinerary changes requested through{" "}
          <Link href="/booking/manage" className={LEGAL_LINK_CLASS}>
            Manage booking
          </Link>{" "}
          or our support team are subject to availability and confirmed fare adjustments. Approved
          refunds are returned to the original payment method, and payment-provider refund fees are
          covered by Waydidi Travel.
        </p>
      </LegalSection>

      <LegalSection id="operational-changes" title="Operational & Vehicle Changes">
        <p>
          If the originally assigned vehicle becomes unavailable due to operational or safety
          reasons, Waydidi Travel may assign an equivalent or higher-category vehicle at no extra
          cost to you.
        </p>
        <p>
          If Waydidi Travel is unable to provide a confirmed service and no reasonable alternative
          is accepted by you, we will refund <strong>100%</strong> of the affected prepaid fare.
        </p>
      </LegalSection>

      <LegalSection id="accounts-acceptable-use" title="Accounts, Promo Codes & Acceptable Use">
        <p>
          If you create a customer or partner account, you are responsible for keeping your sign-in
          links, credentials, and booking references confidential and for activity carried out
          under your account.
        </p>
        <p>
          Promo codes, member tier benefits, gift vouchers, and referral or partner discounts are
          subject to their stated eligibility terms. They have no cash value, may not be combined
          unless stated, and may be voided in cases of self-referral, fraud, or abuse.
        </p>
        <p>
          You agree not to scrape, copy, reverse engineer, disrupt site availability, submit
          fraudulent bookings, or misrepresent affiliation with Waydidi Travel.
        </p>
      </LegalSection>

      <LegalSection id="intellectual-property" title="Intellectual Property & Reviews">
        <p>
          All Waydidi Travel names, logos, graphics, photographs, copy, and platform software are
          owned by or licensed to Waydidi Travel and may not be reproduced for commercial use
          without written permission.
        </p>
        <p>
          When you submit a trip review, rating, or feedback, you grant Waydidi Travel a
          non-exclusive, royalty-free right to display your review (using your first name or
          anonymized attribution) across Waydidi websites and marketing channels.
        </p>
      </LegalSection>

      <LegalSection id="liability-force-majeure" title="Limitation of Liability & Force Majeure">
        <p>
          To the maximum extent permitted by applicable law, Waydidi Travel is not liable for
          indirect, incidental, or consequential losses, including missed onward flights, trains,
          ferries, hotel nights, or business losses resulting from insufficient travel buffer,
          inaccurate passenger information, traffic congestion, or third-party disruptions.
        </p>
        <p>
          Waydidi Travel is not liable for delays or inability to perform caused by Force Majeure
          events beyond reasonable control, including severe weather, flooding, natural disasters,
          road closures, official government directives, civil emergencies, or major transport
          disruptions. Nothing in these Terms excludes or limits mandatory consumer rights under
          applicable Thai law.
        </p>
      </LegalSection>

      <LegalSection id="privacy-pdpa" title="Privacy & Thailand PDPA">
        <p>
          We collect, use, and protect personal data in accordance with Thailand&apos;s Personal
          Data Protection Act (PDPA). For details on how we handle your booking information and
          your data rights, please review our{" "}
          <Link href="/privacy" className={LEGAL_LINK_CLASS}>
            Privacy Policy
          </Link>{" "}
          and{" "}
          <Link href="/data-deletion" className={LEGAL_LINK_CLASS}>
            Data Deletion instructions
          </Link>
          .
        </p>
      </LegalSection>

      <LegalSection id="governing-law-contact" title="Governing Law, Severability & Contact">
        <p>
          These Terms and any dispute arising from or relating to your use of Waydidi Travel
          services are governed by the laws of the <strong>Kingdom of Thailand</strong>. Subject to
          mandatory consumer protections under applicable law, disputes are subject to the
          competent courts of Bangkok, Thailand.
        </p>
        <p>
          If any provision of these Terms is found unenforceable, the remaining provisions continue
          in full force. A failure by Waydidi Travel to enforce any right does not constitute a
          waiver of that right.
        </p>
        <LegalCallout>
          <p className="mb-2 font-semibold text-plum">Contact Waydidi Travel (Bangkok, Thailand)</p>
          <LegalList>
            <li>
              <strong>Manage your booking:</strong>{" "}
              <Link href="/booking/manage" className={LEGAL_LINK_CLASS}>
                {SITE_URL}/booking/manage
              </Link>
            </li>
            <li>
              <strong>Email:</strong>{" "}
              <a href={`mailto:${SUPPORT_EMAIL}`} className={LEGAL_LINK_CLASS}>
                {SUPPORT_EMAIL}
              </a>
            </li>
            <li>
              <strong>WhatsApp:</strong>{" "}
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={LEGAL_LINK_CLASS}
              >
                {WHATSAPP}
              </a>
            </li>
          </LegalList>
        </LegalCallout>
      </LegalSection>
    </LegalDocumentPage>
  );
}
