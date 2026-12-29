import Image from "next/image";
import Link from "next/link";
import type { Locale } from "@/lib/i18n";
import { PrivacyChoices } from "@/components/privacy-choices";
import { FooterScrollTop } from "@/components/footer-scroll-top";

// Add the Thai company registration / TAT licence numbers here once issued;
// each non-empty entry is appended to the copyright line.
const LEGAL_IDS: string[] = [];

export type FooterPolicyLink = {
  label: string;
  href: string;
};

const DEFAULT_POLICY_LINKS: FooterPolicyLink[] = [
  { label: "Terms of Use", href: "/terms" },
  { label: "Privacy Policy", href: "/privacy" },
  { label: "Refund & Cancellation Policy", href: "/refund-policy" },
  { label: "Safety & Driver Standards", href: "/safety-driver-standards" },
  { label: "Luggage policy", href: "/luggage-policy" },
];

const PAYMENT_LOGOS: {
  name: string;
  src: string;
  width: number;
  height: number;
  imgClass: string;
  badgeClass: string;
}[] = [
  {
    name: "Visa",
    src: "/payments/visa.webp",
    width: 56,
    height: 18,
    imgClass: "h-[14px] w-auto",
    badgeClass: "bg-white px-2.5",
  },
  {
    name: "Mastercard",
    src: "/payments/mastercard.webp",
    width: 30,
    height: 24,
    imgClass: "h-[22px] w-auto",
    badgeClass: "bg-white px-2.5",
  },
  {
    name: "JCB",
    src: "/payments/jcb.svg",
    width: 30,
    height: 22,
    imgClass: "h-[22px] w-auto",
    badgeClass: "bg-white px-2",
  },
  {
    name: "American Express",
    src: "/payments/amex.webp",
    width: 32,
    height: 32,
    imgClass: "h-full w-auto",
    badgeClass: "overflow-hidden bg-[#016FD0] px-0",
  },
  {
    name: "Wise",
    src: "/payments/wise.webp",
    width: 66,
    height: 15,
    imgClass: "h-[14px] w-auto",
    badgeClass: "bg-[#163300] px-2.5",
  },
  {
    name: "Revolut",
    src: "/payments/revolut.webp",
    width: 66,
    height: 15,
    imgClass: "h-[13px] w-auto",
    badgeClass: "bg-white px-2.5",
  },
];

export function FooterLegal(props: {
  locale?: Locale;
  policyLinks?: FooterPolicyLink[];
}) {
  void props.locale;
  const legalLine = [
    "© Copyright 2026 Waydidi Travel, all rights reserved",
    ...LEGAL_IDS,
  ].join(" · ");
  const links = props.policyLinks ?? DEFAULT_POLICY_LINKS;

  return (
    <div data-end-footer="true" className="text-center text-white">
      {/* Mobile wraps cleanly into 4 card badges + 2 transfer badges (Wise left of Revolut); sm+ centers all 6 in one balanced row. */}
      <ul
        aria-label="Accepted payment methods"
        className="mx-auto flex max-w-[270px] flex-wrap items-center justify-center gap-2.5 sm:max-w-none sm:gap-3"
      >
        {PAYMENT_LOGOS.map((logo) => (
          <li
            key={logo.name}
            className={`flex h-[32px] items-center justify-center rounded-[7px] shadow-[0_1px_3px_rgba(33,20,10,0.14)] ${logo.badgeClass}`}
          >
            <Image
              src={logo.src}
              alt={logo.name}
              width={logo.width}
              height={logo.height}
              unoptimized
              className={`object-contain ${logo.imgClass}`}
            />
          </li>
        ))}
      </ul>

      <div className="mt-5 flex justify-center text-sm text-white/95">
        <PrivacyChoices />
      </div>

      <div
        data-footer-copyright="true"
        className="mt-7 flex flex-col items-center gap-3.5 border-t border-white/15 pt-5 text-center lg:flex-row lg:items-center lg:justify-between lg:gap-6 lg:text-left"
      >
        <p className="shrink-0 text-[13.5px] leading-6 text-white/90 sm:text-[14px]">
          {legalLine}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-[13px] leading-6 text-white/90 sm:text-[13.5px] lg:justify-end">
          <nav
            aria-label="Legal policies"
            className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 lg:justify-end"
          >
            {links.map((item, idx) => (
              <span key={item.href} className="inline-flex items-center gap-3">
                {idx > 0 && (
                  <span aria-hidden="true" className="select-none text-white/35">
                    |
                  </span>
                )}
                <Link
                  href={item.href}
                  className="whitespace-nowrap transition hover:text-white hover:underline"
                >
                  {item.label}
                </Link>
              </span>
            ))}
          </nav>
          <FooterScrollTop />
        </div>
      </div>
    </div>
  );
}
