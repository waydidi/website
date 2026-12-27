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
import { REFUND_POLICY_TIMEZONE, REFUND_POLICY_VERSION } from "@/lib/refund-policy";

const URL_PATH = "/privacy";

export const metadata: Metadata = {
  title: "Privacy Policy & Thailand PDPA Data Notice | Waydidi",
  description:
    "Learn what personal data Waydidi Travel collects for Thailand bookings, why we use it, who receives it, and how to use your PDPA rights.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
};

const TOC: LegalTocItem[] = [
  { id: "overview", label: "Overview & Key Principles" },
  { id: "data-we-collect", label: "Data We Collect" },
  { id: "why-we-use-it", label: "Why We Use Your Data" },
  { id: "payments-providers", label: "Payments & Service Providers" },
  { id: "sharing-with-drivers", label: "Sharing with Drivers" },
  { id: "retention-security", label: "Retention & Security" },
  { id: "pdpa-rights", label: "Your PDPA Rights" },
  { id: "related-policies", label: "Related Policies & Contact" },
];

export default function PrivacyPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Privacy Policy", path: URL_PATH },
  ];

  return (
    <LegalDocumentPage
      title="Privacy & PDPA Notice"
      documentHeading="Waydidi Travel Privacy Policy (Thailand PDPA)"
      crumbs={crumbs}
      effectiveLabel={`Effective date: ${REFUND_POLICY_VERSION} · Governed by Thailand's Personal Data Protection Act (PDPA) (${REFUND_POLICY_TIMEZONE})`}
      siblingLink={{
        prefix: "Need to erase your booking or chat records? Follow our ",
        label: "Data Deletion Instructions",
        href: "/data-deletion",
        suffix: ".",
      }}
      toc={TOC}
    >
      <LegalSection id="overview" title="Overview & Key Principles">
        <p>
          This notice explains what personal data <strong>Waydidi Travel</strong> (Bangkok,
          Thailand) uses when you request a quote, book a transfer, or message our team, why it is
          needed, who may receive it, and how you can exercise your rights under Thailand&apos;s
          Personal Data Protection Act (PDPA).
        </p>
        <LegalList>
          <li>
            <strong>Purpose limited:</strong> We use booking data strictly to quote, arrange,
            support, and account for rides.
          </li>
          <li>
            <strong>Controlled access:</strong> Only relevant staff, assigned drivers, and vetted
            service providers receive necessary trip details.
          </li>
          <li>
            <strong>Your rights:</strong> You may request access, correction, deletion, or
            objection where applicable under Thai law.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection id="data-we-collect" title="Data We Collect">
        <p>
          Depending on how you use Waydidi, personal data we collect can include your name, email
          address, phone number, pickup and drop-off addresses, map locations, travel schedule,
          passenger and luggage counts, flight numbers, pickup notes, special requests, booking
          activity, support messages (website chat, email, WhatsApp, or LINE), and payment status.
        </p>
        <p>
          For operational verification and passenger safety, driver dispatch records may include
          location timestamps and journey status evidence at standby, pickup, and drop-off.
        </p>
      </LegalSection>

      <LegalSection id="why-we-use-it" title="Why We Use Your Data">
        <p>We process personal information for the following operational and legal purposes:</p>
        <LegalList>
          <li>Provide route quotes, confirm bookings, and perform contracted transfer services.</li>
          <li>Dispatch licensed drivers and communicate pickup instructions or flight-delay updates.</li>
          <li>Prevent fraud, resolve service disputes, and maintain trip safety records.</li>
          <li>Meet Thai accounting, tax invoicing, and statutory compliance duties.</li>
          <li>Improve service reliability. Where consent is required, you may withdraw it at any time.</li>
        </LegalList>
      </LegalSection>

      <LegalSection id="payments-providers" title="Payments & Service Providers">
        <p>
          Payment providers handle bank, wallet, or checkout credentials on their own systems;
          Waydidi Travel receives transaction status and references rather than full card numbers
          or CVV codes.
        </p>
        <p>
          We may use vetted hosting, email delivery, mapping, analytics, and customer support
          providers operating under appropriate contractual and security instructions.
        </p>
      </LegalSection>

      <LegalSection id="sharing-with-drivers" title="Sharing with Drivers">
        <p>
          Assigned drivers and licensed transport partners receive only the trip itinerary, flight
          number, passenger name, and contact details needed to complete your journey. Drivers are
          prohibited from reusing passenger contact details for unrelated marketing or personal
          communication.
        </p>
      </LegalSection>

      <LegalSection id="retention-security" title="Retention & Security">
        <p>
          Records are retained only as long as required for active operations, accounting, Thai
          tax compliance, dispute handling, safety verification, and statutory obligations, after
          which they are deleted or anonymised.
        </p>
        <p>
          Waydidi uses role-based access controls, signed tokens, audit logging, and private
          encrypted storage appropriate to the sensitivity of the information.
        </p>
      </LegalSection>

      <LegalSection id="pdpa-rights" title="Your PDPA Rights">
        <p>
          Subject to legal limits under Thailand&apos;s PDPA, you may ask to access, correct,
          transfer, restrict, object to, or delete personal data we hold about you, and you have
          the right to lodge a complaint with Thailand&apos;s Personal Data Protection Committee
          (PDPC).
        </p>
        <p>
          To exercise any right, email{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`} className={LEGAL_LINK_CLASS}>
            {SUPPORT_EMAIL}
          </a>{" "}
          with enough booking or contact detail to verify your identity. For step-by-step erasure
          requests, see our{" "}
          <Link href="/data-deletion" className={LEGAL_LINK_CLASS}>
            Data Deletion Instructions
          </Link>
          .
        </p>
      </LegalSection>

      <LegalSection id="related-policies" title="Related Policies & Contact">
        <LegalCallout>
          <p className="mb-2 font-semibold text-plum">Waydidi Travel Legal Documents &amp; Contact</p>
          <LegalList>
            <li>
              <strong>Data deletion:</strong>{" "}
              <Link href="/data-deletion" className={LEGAL_LINK_CLASS}>
                Data Deletion Instructions
              </Link>
            </li>
            <li>
              <strong>Terms:</strong>{" "}
              <Link href="/terms" className={LEGAL_LINK_CLASS}>
                Terms of Use
              </Link>
            </li>
            <li>
              <strong>Refunds:</strong>{" "}
              <Link href="/refund-policy" className={LEGAL_LINK_CLASS}>
                Refund &amp; Cancellation Policy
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
