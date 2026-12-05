import Image from "next/image";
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
}[] = [
  {
    name: "Visa",
    src: "/payments/visa.webp",
    width: 56,
    height: 18,
    imgClass: "h-[16px] w-auto",
  },
  {
    name: "Mastercard",
    src: "/payments/mastercard.webp",
    width: 30,
    height: 24,
    imgClass: "h-[24px] w-auto",
  },
  {
    name: "JCB",
    src: "/payments/jcb.svg",
    width: 36,
    height: 27,
    imgClass: "h-[24px] w-auto",
  },
  {
    name: "American Express",
    src: "/payments/amex.webp",
    width: 32,
    height: 32,
    imgClass: "h-[24px] w-auto rounded-[4px]",
  },
  {
    name: "Google Pay",
    src: "/payments/google-pay.webp",
    width: 84,
    height: 15,
    imgClass: "h-[17px] w-auto",
  },
  {
    name: "Stripe",
    src: "/payments/stripe.webp",
    width: 48,
    height: 20,
    imgClass: "h-[19px] w-auto",
  },
  {
    name: "Wise",
    src: "/payments/wise.webp",
    width: 66,
    height: 15,
    imgClass: "h-[15px] w-auto",
  },
  {
    name: "Revolut",
    src: "/payments/revolut.webp",
    width: 66,
    height: 15,
    imgClass: "h-[14px] w-auto",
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
        className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-3 sm:gap-x-5"
      >
        {PAYMENT_LOGOS.map((logo) => (
          <li
            key={logo.name}
            className="flex h-[32px] items-center justify-center bg-transparent"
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
  );
}
