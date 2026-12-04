import Image from "next/image";
import { PrivacyChoices } from "@/components/privacy-choices";
import type { Locale } from "@/lib/i18n";

// Add the Thai company registration / TAT licence numbers here once issued;
// each non-empty entry is appended to the copyright line.
const LEGAL_IDS: string[] = [];

const LOCALE_LABELS: Record<Locale, string> = {
  en: "English",
  th: "ไทย",
  zh: "中文",
};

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
    name: "American Express",
    src: "/payments/amex.webp",
    width: 32,
    height: 32,
    imgClass: "h-full w-auto",
    badgeClass: "overflow-hidden bg-[#016FD0] px-0",
  },
  {
    name: "Google Pay",
    src: "/payments/google-pay.webp",
    width: 84,
    height: 15,
    imgClass: "h-[15px] w-auto",
    badgeClass: "bg-white px-2.5",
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

export function FooterLegal({ locale = "en" }: { locale?: Locale }) {
  const languageLabel = LOCALE_LABELS[locale] ?? "English";
  const legalLine = [
    "© Copyright 2026 Waydidi Travel, all rights reserved",
    ...LEGAL_IDS,
    languageLabel,
  ].join(" · ");

  return (
    <div className="mt-10 border-t border-white/25 bg-brand pt-7 text-center text-white">
      <p className="text-[14px] leading-6 text-white/95 sm:text-[15px]">
        {legalLine}
      </p>

      <ul
        aria-label="Accepted payment methods"
        className="mt-5 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3"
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

      <div className="mt-5 flex justify-center text-sm text-white/90">
        <PrivacyChoices />
      </div>
    </div>
  );
}
