"use client";

import { Check, UserRound } from "lucide-react";
import Image from "next/image";
import { useI18n } from "@/components/i18n-provider";
import type { MessageKey } from "@/lib/i18n";

function BookVisual() {
  return (
    <div className="relative flex size-full items-end justify-center overflow-hidden bg-[#FFF1DF] px-4 pt-5">
      {/* Sleek iPhone confirmation mockup branded for Waydidi Thailand */}
      <div className="relative flex h-[92%] w-[90%] max-w-[285px] flex-col rounded-t-[32px] border-[6px] border-b-0 border-[#15161C] bg-white px-3 pt-2.5 shadow-[0_12px_28px_rgba(15,23,42,0.14)]">
        {/* Top notch + status bar */}
        <div className="relative flex items-center justify-between text-[10px] font-semibold text-[#15161C]">
          <span>9:41</span>
          <span
            aria-hidden="true"
            className="absolute left-1/2 top-[-10px] h-[18px] w-[86px] -translate-x-1/2 rounded-b-[12px] bg-[#15161C]"
          />
          <span className="flex items-center gap-1" aria-hidden="true">
            <span className="inline-flex items-end gap-[1.5px]">
              <span className="h-[4px] w-[2px] rounded-xs bg-[#15161C]" />
              <span className="h-[6px] w-[2px] rounded-xs bg-[#15161C]" />
              <span className="h-[8px] w-[2px] rounded-xs bg-[#15161C]" />
            </span>
            <span className="inline-block h-[8px] w-[14px] rounded-[2.5px] border border-[#15161C] p-[1px]">
              <span className="block size-full rounded-[1px] bg-[#15161C]" />
            </span>
          </span>
        </div>

        {/* Orange check circle + confirmation title */}
        <div className="mt-5 flex flex-col items-center text-center">
          <span className="grid size-[48px] place-items-center rounded-full bg-brand text-white shadow-[0_6px_16px_rgba(255,138,5,0.3)]">
            <Check size={24} strokeWidth={3} aria-hidden="true" />
          </span>
          <p className="mt-3 text-[14px] font-semibold tracking-[-.01em] text-[#15161C]">
            Your trip is confirmed!
          </p>
        </div>

        {/* Assigned Thailand vehicle & driver card */}
        <div className="mt-3.5 flex items-center gap-2 rounded-xl border border-[#ECEEF2] bg-white px-2.5 py-2 shadow-[0_2px_10px_rgba(15,23,42,0.05)]">
          <span className="relative grid size-7 shrink-0 place-items-center rounded-full bg-[#FFF2E2] text-brand-deep">
            <UserRound size={15} aria-hidden="true" />
            <span
              aria-hidden="true"
              className="absolute -bottom-0.5 -right-0.5 grid size-3.5 place-items-center rounded-full bg-[#16A34A] text-white ring-2 ring-white"
            >
              <Check size={8} strokeWidth={3.5} />
            </span>
          </span>
          <div className="min-w-0 flex-1 text-left">
            <p className="flex items-center gap-1 text-[11.5px] font-semibold leading-tight text-[#15161C]">
              <span className="whitespace-nowrap">Toyota Alphard</span>
              <span className="shrink-0 rounded bg-[#E5E7EB] px-1 py-0.5 text-[9px] font-medium text-[#475569]">
                White
              </span>
            </p>
            <p className="mt-0.5 truncate text-[10.5px] text-[#64748B]">
              Somchai K.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function MeetVisual() {
  return (
    <Image
      src="/how-it-works-meet.webp"
      alt="English-speaking Waydidi driver holding open the door of a private black car for a traveler"
      fill
      unoptimized
      className="object-cover object-center"
    />
  );
}

function RideVisual() {
  return (
    <Image
      src="/how-it-works-ride.webp"
      alt="Three joyful travelers laughing and singing together inside a bright private car surrounded by green scenery"
      fill
      unoptimized
      className="object-cover object-[34%_50%]"
    />
  );
}

const VISUALS = [
  <BookVisual key="book" />,
  <MeetVisual key="meet" />,
  <RideVisual key="ride" />,
];

export function HowItWorks() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="how-heading" className="font-home bg-white py-10 sm:py-14">
      <div className="mx-auto max-w-[1180px] px-5 lg:px-0">
        <h2
          id="how-heading"
          className="text-[26px] font-semibold leading-[1.15] tracking-[-.02em] text-[#15161C] sm:text-[30px]"
        >
          {t("how.title")}
        </h2>
      </div>
      {/* Horizontal scroll on mobile/tablet (matches HolidayCab), clean 3-column grid on desktop */}
      <ol
        tabIndex={0}
        className="mx-auto mt-6 flex max-w-[1180px] gap-4 overflow-x-auto px-5 pb-3 [scrollbar-width:none] lg:grid lg:grid-cols-3 lg:gap-6 lg:overflow-visible lg:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {VISUALS.map((visual, i) => (
          <li
            key={i}
            className="flex w-[78%] max-w-[330px] shrink-0 flex-col overflow-hidden rounded-[20px] bg-white shadow-[0_2px_14px_rgba(15,23,42,0.06)] ring-1 ring-[#ECEEF2] lg:w-auto lg:max-w-none"
          >
            <div className="relative aspect-[16/13] w-full overflow-hidden rounded-t-[18px] rounded-b-none bg-[#F6F5F2]">
              {visual}
            </div>
            <div className="flex flex-1 flex-col px-5 pb-6 pt-5">
              <h3 className="text-[20px] font-semibold leading-[1.25] tracking-[-.015em] text-[#15161C]">
                {i + 1}. {t(`how.step${i + 1}.title` as MessageKey)}
              </h3>
              <p className="mt-2.5 text-[15px] leading-[1.55] text-[#4A4F5A]">
                {t(`how.step${i + 1}.text` as MessageKey)}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
