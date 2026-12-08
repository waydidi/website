import { env } from "cloudflare:workers";
import type { Metadata } from "next";
import Link from "next/link";
import { CancellationPolicyOptions } from "@/components/home/purchased-cancellation-policy";
import {
  LEGAL_LINK_CLASS,
  LegalCallout,
  LegalDocumentPage,
  LegalList,
  LegalSection,
  type LegalTocItem,
} from "@/components/legal-document-page";
import { cancellationConfig } from "@/lib/cancellation-options";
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

const URL_PATH = "/refund-policy";

export const metadata: Metadata = {
  title: "Refund & Cancellation Policy | Waydidi Travel",
  description:
    "Read Waydidi Travel's cancellation and refund policy, including refund eligibility, booking changes, payment processing and cancellation conditions.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
};

const TOC: LegalTocItem[] = [
  { id: "customer-cancellation", label: "Customer cancellation" },
  { id: "notice-period", label: "Notice period & Thailand time" },
  { id: "no-shows", label: "No-shows & late arrivals" },
  { id: "waydidi-cancels", label: "If Waydidi cancels or changes your service" },
  { id: "changes", label: "Changing your booking" },
  { id: "refund-payment", label: "How refunds are paid" },
  { id: "payment-processing", label: "Payment processing & refund fees" },
  { id: "weather", label: "Weather & uncontrollable events" },
  { id: "how-to-request", label: "How to request a cancellation or refund" },
];

const cards = [
  {
    when: GENERAL_REFUND_TIERS[0].label,
    result: "100% refund",
    text: `Cancel more than ${FULL_REFUND_HOURS} hours before your scheduled service to receive a full refund, unless different conditions were stated for your booking.`,
    tone: "border-emerald-200 bg-emerald-50",
    accent: "text-emerald-800",
  },
  {
    when: GENERAL_REFUND_TIERS[1].label,
    result: `${PARTIAL_REFUND_PERCENT}% refund`,
    text: `Cancel between ${PARTIAL_REFUND_HOURS} and ${FULL_REFUND_HOURS} hours before your scheduled service to receive a ${PARTIAL_REFUND_PERCENT}% refund, unless different booking conditions apply.`,
    tone: "border-amber-200 bg-amber-50",
    accent: "text-amber-900",
  },
  {
    when: GENERAL_REFUND_TIERS[2].label,
    result: "Non-refundable",
    text: `Bookings cancelled less than ${PARTIAL_REFUND_HOURS} hours before the scheduled service are non-refundable.`,
    tone: "border-slate-200 bg-canvas",
    accent: "text-plum",
  },
];

export default function RefundPolicyPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Refund & Cancellation Policy", path: URL_PATH },
  ];

  const scheduleRows = [
    [`More than ${FULL_REFUND_HOURS} hours before scheduled service`, "100% refund"],
    [
      `${PARTIAL_REFUND_HOURS}–${FULL_REFUND_HOURS} hours before scheduled service`,
      `${PARTIAL_REFUND_PERCENT}% refund`,
    ],
    [`Less than ${PARTIAL_REFUND_HOURS} hours before scheduled service`, "No refund"],
    ["No-show", "No refund"],
  ];

  return (
    <LegalDocumentPage
      title="Refund & Cancellation Policy"
      documentHeading="Waydidi Travel Refund & Cancellation Policy"
      crumbs={crumbs}
      effectiveLabel={`Policy version ${REFUND_POLICY_VERSION} · Times are Thailand time (${REFUND_POLICY_TIMEZONE})`}
      siblingLink={{
        prefix: "These refund rules form part of our ",
        label: "Terms of Use",
        href: "/terms",
        suffix: ".",
      }}
      toc={TOC}
      beforeSections={
        <>
          <CancellationPolicyOptions
            config={cancellationConfig(env as unknown as Record<string, unknown>)}
          />
          <section aria-labelledby="glance-h" className="my-4 scroll-mt-24 pt-3 md:my-6">
            <h2
              id="glance-h"
              className="mb-4 text-[18px] font-semibold leading-[1.15] tracking-[-0.25px] text-plum md:mb-6 md:text-[22px]"
            >
              Cancellation at a glance
            </h2>
            <ul className="grid gap-3 sm:grid-cols-3">
              {cards.map(({ when, result, text, tone, accent }) => (
                <li key={when} className={`rounded-2xl border p-4 ${tone}`}>
                  <p className="text-[13px] font-semibold leading-[1.35] text-slate-700">{when}</p>
                  <p className={`mt-2 text-[20px] font-bold leading-[1.2] tracking-[-0.02em] ${accent}`}>
                    {result}
                  </p>
                  <p className="mt-2 text-[13px] leading-[1.45] text-slate-700">{text}</p>
                </li>
              ))}
            </ul>
          </section>
        </>
      }
    >
      <LegalSection id="customer-cancellation" title="Customer cancellation">
        <p>Unless otherwise stated on the specific service or booking:</p>
        <div
          tabIndex={0}
          role="region"
          aria-label="Refund amounts"
          className="my-4 overflow-x-auto rounded-2xl border border-slate-200"
        >
          <table className="w-full min-w-[320px] text-left text-[14px]">
            <caption className="sr-only">Refund by cancellation time</caption>
            <thead className="bg-canvas text-slate-700">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Cancellation time
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Refund
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {scheduleRows.map(([when, refund]) => (
                <tr key={when}>
                  <th scope="row" className="px-4 py-3 font-medium text-ink">
                    {when}
                  </th>
                  <td className="whitespace-nowrap px-4 py-3 font-bold text-plum">{refund}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          If a specific fare or cancellation option accepted at checkout states different
          cancellation terms, those booking-specific conditions take precedence over the general
          schedule above.
        </p>
      </LegalSection>

      <LegalSection id="notice-period" title="Notice period & Thailand time">
        <p>
          The notice period is the time between your scheduled service and when we receive your
          cancellation request, in Thailand time ({REFUND_POLICY_TIMEZONE}). It is not based on the
          date you paid.
        </p>
        <p>
          Boundary timing follows our exact refund calculation: a request received at exactly{" "}
          {FULL_REFUND_HOURS} hours or exactly {PARTIAL_REFUND_HOURS} hours before the scheduled
          pickup falls within the {PARTIAL_REFUND_HOURS}&ndash;{FULL_REFUND_HOURS} hour window and
          qualifies for a {PARTIAL_REFUND_PERCENT}% refund.
        </p>
      </LegalSection>

      <LegalSection id="no-shows" title="No-shows & late arrivals">
        <p>
          No refund is provided when you do not appear at the agreed pickup location at the
          scheduled time.
        </p>
        <p>
          If you are running late, contact Waydidi as soon as possible. Waiting times depend on the
          service (for example, airport pickups wait from your flight&apos;s actual landing time),
          and you are not treated as a no-show the moment the pickup time passes.
        </p>
        <p>
          Airport pickups include {AIRPORT_FREE_WAIT_MINUTES} minutes of free waiting measured from
          your flight&apos;s actual landing time, while other pickups include{" "}
          {STANDARD_FREE_WAIT_MINUTES} minutes of free waiting from the scheduled pickup time. If
          you are delayed at immigration or baggage claim, message Waydidi immediately so your
          driver stays informed.
        </p>
      </LegalSection>

      <LegalSection id="waydidi-cancels" title="If Waydidi cancels or changes your service">
        <p>
          If Waydidi Travel cannot provide a confirmed private transfer and no suitable alternative
          can be arranged, you receive a <strong>100% refund</strong> for the affected service.
        </p>
        <p>
          We may first offer rescheduling, a replacement vehicle, or an alternative service. You
          are not required to accept a materially different replacement.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="Changing your booking">
        <p>
          You can ask to change the pickup date, time or location, destination, vehicle category,
          passenger count, luggage and other itinerary details.
        </p>
        <p>
          All changes are subject to availability and may change the price. Any price difference is
          confirmed with you before the change is made, and your original booking stays in place
          until then.
        </p>
      </LegalSection>

      <LegalSection id="refund-payment" title="How refunds are paid">
        <p>
          Approved refunds are normally returned to your original payment method. Depending on the
          cancellation conditions, a refund may be full or partial.
        </p>
        <LegalCallout>
          <p>
            Once Waydidi submits an approved refund, the time it takes to appear in your account
            depends on the payment provider, card network, payment method, and your bank. We
            can&apos;t guarantee an exact posting date.
          </p>
        </LegalCallout>
        <p>Cash bookings have no prepaid amount to refund.</p>
      </LegalSection>

      <LegalSection id="payment-processing" title="Payment processing & refund fees">
        <p>
          Waydidi uses trusted payment providers, such as Stripe, to take and refund payments
          securely. Waydidi never stores your full card number or CVV.
        </p>
        <p>
          Refund fees charged by payment providers are covered by Waydidi. They are{" "}
          <strong>not</strong> deducted from your refund.
        </p>
      </LegalSection>

      <LegalSection id="weather" title="Weather & uncontrollable events">
        <p>
          Bad weather alone does not make a booking refundable if the private transfer can still run
          safely.
        </p>
        <p>
          If Waydidi cancels or changes a ride because conditions are unsafe, we may offer
          rescheduling, a replacement vehicle, credit where specifically agreed, or a refund under
          the applicable conditions.
        </p>
        <p>
          Other events outside reasonable control include severe weather, flooding, natural
          disasters, road closures, government restrictions, civil emergencies and major transport
          disruption. Refunds, rescheduling or alternatives depend on the circumstances and the
          service conditions.
        </p>
      </LegalSection>

      <LegalSection id="how-to-request" title="How to request a cancellation or refund">
        <p>
          To request a cancellation, change, or refund, please include your booking reference and
          lead passenger name using any of the options below:
        </p>
        <LegalList ordered>
          <li>
            <strong>Online:</strong> Submit your request directly on{" "}
            <Link href="/booking/manage" className={LEGAL_LINK_CLASS}>
              Manage booking
            </Link>
            .
          </li>
          <li>
            <strong>WhatsApp:</strong> Message our support team at{" "}
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={LEGAL_LINK_CLASS}
            >
              {WHATSAPP}
            </a>
            .
          </li>
          <li>
            <strong>Email:</strong> Send your booking reference to{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className={LEGAL_LINK_CLASS}>
              {SUPPORT_EMAIL}
            </a>
            .
          </li>
        </LegalList>
      </LegalSection>
    </LegalDocumentPage>
  );
}
