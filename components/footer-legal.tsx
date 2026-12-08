import Image from "next/image";
import type { Locale } from "@/lib/i18n";
import { PrivacyChoices } from "@/components/privacy-choices";

// Add the Thai company registration / TAT licence numbers here once issued;
// each non-empty entry is appended to the copyright line.
const LEGAL_IDS: string[] = [];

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
    name: "Stripe",
    src: "/payments/stripe.webp",
    width: 48,
    height: 20,
    imgClass: "h-[17px] w-auto",
    badgeClass: "bg-white px-2.5",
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

export function FooterLegal(props: { locale?: Locale }) {
  void props.locale;
  const legalLine = [
    "© Copyright 2026 Waydidi Travel, all rights reserved",
    ...LEGAL_IDS,
  ].join(" · ");

  return (
    <div
      data-end-footer="true"
      className="mt-7 border-t border-white/15 pt-6 text-center text-white"
    >
      {/* Max-width keeps Row 1 to 5 badges (Visa–Stripe) and places Wise on Row 2 directly left of Revolut across desktop & mobile. */}
      <ul
        aria-label="Accepted payment methods"
        className="mx-auto flex max-w-[335px] flex-wrap items-center justify-center gap-2.5 sm:max-w-[355px] sm:gap-3"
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
        className="mt-6 border-t border-white/15 pt-5 text-center"
      >
        <p className="text-[14px] leading-6 text-white/95 sm:text-[15px]">
          {legalLine}
        </p>
        <p className="mt-1 text-[13px] leading-5 text-white/80 sm:text-[14px]">
          DBD Registration No.: 16912020130
        </p>
      </div>
    </div>
  );
}
