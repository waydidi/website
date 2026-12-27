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

const URL_PATH = "/data-deletion";

export const metadata: Metadata = {
  title: "Data Deletion Instructions & PDPA Requests | Waydidi",
  description:
    "How to request deletion or anonymisation of your Waydidi Travel booking records, website chats, and WhatsApp or LINE messages under PDPA.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
};

const TOC: LegalTocItem[] = [
  { id: "how-to-ask", label: "How to Request Deletion" },
  { id: "what-happens-next", label: "Identity Verification & Timeline" },
  { id: "what-we-keep", label: "Records Kept for Legal Reasons" },
  { id: "whatsapp-line-chats", label: "WhatsApp & LINE Chats" },
  { id: "questions-complaints", label: "Questions, Complaints & Related Policies" },
];

export default function DataDeletionPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Data Deletion", path: URL_PATH },
  ];

  return (
    <LegalDocumentPage
      title="Data Deletion Instructions"
      documentHeading="How to Delete Your Personal Data at Waydidi Travel"
      crumbs={crumbs}
      effectiveLabel={`Effective date: ${REFUND_POLICY_VERSION} · Processed within 30 days under Thailand's PDPA (${REFUND_POLICY_TIMEZONE})`}
      siblingLink={{
        prefix: "For full details on how we collect and store data, read our ",
        label: "Privacy & PDPA Notice",
        href: "/privacy",
        suffix: ".",
      }}
      toc={TOC}
    >
      <LegalSection id="how-to-ask" title="How to Request Deletion">
        <p>
          You can ask Waydidi Travel to delete or anonymise the personal data we hold about you,
          including bookings, customer account records, website chats, and your WhatsApp or LINE
          messages with us. No special form or account login is required.
        </p>
        <LegalList ordered>
          <li>
            Send an email to{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className={LEGAL_LINK_CLASS}>
              {SUPPORT_EMAIL}
            </a>{" "}
            or message us on WhatsApp at{" "}
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={LEGAL_LINK_CLASS}
            >
              {WHATSAPP}
            </a>{" "}
            with the subject line <strong>&ldquo;Delete my data&rdquo;</strong>.
          </li>
          <li>
            Include your full name, the email address or phone number you used, and any Waydidi
            booking reference(s) if you have them.
          </li>
          <li>
            Tell us which channels hold your data (website booking, customer account, website chat,
            WhatsApp, or LINE) so we locate every copy.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection id="what-happens-next" title="Identity Verification & Timeline">
        <p>
          We verify your identity first so nobody else can alter or remove your records. Once
          confirmed, we delete or anonymise the personal data we no longer need to keep and send
          you written confirmation by reply.
        </p>
        <p>
          We respond without delay and within <strong>30 days</strong>, as required under
          Thailand&apos;s Personal Data Protection Act (PDPA).
        </p>
      </LegalSection>

      <LegalSection id="what-we-keep" title="Records Kept for Legal Reasons">
        <p>
          Some records must be retained for Thai accounting, VAT/tax compliance, payment
          reconciliation, safety, dispute resolution, or other statutory obligations for the period
          required by law. We keep those records access-restricted, use them strictly for the
          required legal purpose, and delete or anonymise them once the statutory retention period
          ends.
        </p>
      </LegalSection>

      <LegalSection id="whatsapp-line-chats" title="WhatsApp & LINE Chats">
        <p>
          Messages you sent to Waydidi on WhatsApp or LINE, together with our replies (including
          automated assistant replies), are deleted or anonymised on request. Deleting a chat on
          your own phone removes only your local copy and does not delete our server copy, so
          please send a deletion request using the instructions above.
        </p>
      </LegalSection>

      <LegalSection id="questions-complaints" title="Questions, Complaints & Related Policies">
        <p>
          If you have concerns about how your deletion request was handled, you may contact us
          directly or lodge a complaint with Thailand&apos;s Personal Data Protection Committee
          (PDPC).
        </p>
        <LegalCallout>
          <p className="mb-2 font-semibold text-plum">Related Legal Policies &amp; Support</p>
          <LegalList>
            <li>
              <strong>Privacy notice:</strong>{" "}
              <Link href="/privacy" className={LEGAL_LINK_CLASS}>
                Privacy &amp; PDPA Notice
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
