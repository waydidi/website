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
    imgClass: "h-[14px] w-auto lg:h-[12.5px]",
    badgeClass: "bg-white px-2.5 lg:px-[9px]",
  },
  {
    name: "Mastercard",
    src: "/payments/mastercard.webp",
    width: 30,
    height: 24,
    imgClass: "h-[22px] w-auto lg:h-[20px]",
    badgeClass: "bg-white px-2.5 lg:px-[9px]",
  },
  {
    name: "JCB",
    src: "/payments/jcb.svg",
    width: 30,
    height: 22,
    imgClass: "h-[22px] w-auto lg:h-[20px]",
    badgeClass: "bg-white px-2 lg:px-[7px]",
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
    imgClass: "h-[14px] w-auto lg:h-[12.5px]",
    badgeClass: "bg-[#163300] px-2.5 lg:px-[9px]",
  },
  {
    name: "Revolut",
    src: "/payments/revolut.webp",
    width: 66,
    height: 15,
    imgClass: "h-[13px] w-auto lg:h-[11.5px]",
    badgeClass: "bg-white px-2.5 lg:px-[9px]",
  },
  {
    name: "Thai QR Payment",
    src: "/payments/thai-qr.svg",
    width: 86,
    height: 36,
    imgClass: "h-full w-auto",
    badgeClass: "overflow-hidden bg-[#113566] px-0",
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
      <div
        data-footer-payments-row="true"
        className="flex flex-col items-center lg:flex-row lg:items-end lg:justify-between lg:gap-6"
      >
        <div className="lg:order-2 lg:flex lg:flex-col lg:items-end">
          <p className="mb-3 text-center text-[15px] font-bold leading-5 text-white lg:mb-2 lg:text-right lg:text-[13px] lg:font-medium lg:text-white/90">
            We accept
          </p>
          {/* Mobile wraps cleanly into 4 card badges + 3 transfer/QR badges (Wise, Revolut, Thai QR); sm+ shows all 7 in one balanced row. */}
          <ul
            aria-label="Accepted payment methods"
            className="mx-auto flex max-w-[280px] flex-wrap items-center justify-center gap-2.5 sm:max-w-none sm:gap-3 lg:mx-0 lg:justify-end lg:gap-2.5"
          >
            {PAYMENT_LOGOS.map((logo) => (
              <li
                key={logo.name}
                className={`flex h-[32px] items-center justify-center rounded-[7px] shadow-[0_1px_3px_rgba(33,20,10,0.14)] lg:h-[29px] lg:rounded-[6px] ${logo.badgeClass}`}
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
        </div>

        <div className="hidden lg:order-1 lg:flex lg:justify-start lg:pb-1">
          <p className="shrink-0 text-[13.5px] leading-6 text-white/90 sm:text-[14px]">
            {legalLine}
          </p>
        </div>
      </div>

      <div
        data-footer-copyright="true"
        className="mt-7 flex flex-col items-center gap-3.5 border-t border-white/15 pt-5 text-center lg:flex-row lg:items-center lg:justify-between lg:gap-6 lg:text-left"
      >
        <div className="flex shrink-0 justify-center text-sm text-white/95 lg:justify-start">
          <PrivacyChoices />
        </div>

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
          <div className="hidden lg:inline-flex">
            <FooterScrollTop />
          </div>
        </div>

        <p className="shrink-0 pt-1 text-[13.5px] leading-6 text-white/90 sm:text-[14px] lg:hidden">
          {legalLine}
        </p>
      </div>
    </div>
  );
}
