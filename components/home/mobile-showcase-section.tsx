"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";

const HANDWRITTEN_STYLE = {
  fontFamily:
    '"Segoe Print", "Bradley Hand", "Chalkboard SE", "Marker Felt", "Comic Neue", cursive',
} as const;

const SCRIPT_ACCENT_STYLE = {
  fontFamily:
    '"Segoe Script", "Snell Roundhand", "Apple Chancery", "Brush Script MT", Georgia, serif',
} as const;

const COASTAL_RIBBON_PATH =
  "M -24 102 C 34 62, 108 56, 152 84 C 196 112, 210 176, 286 174 C 386 172, 536 96, 622 114 C 672 124, 650 154, 624 176 C 596 200, 608 218, 706 214 C 864 208, 1054 148, 1184 106 C 1252 84, 1266 44, 1198 42 C 1126 40, 1098 112, 1152 146 C 1198 174, 1272 152, 1344 104 C 1388 74, 1428 54, 1464 40";

function PhoneStatusBar({ darkText = false }: { darkText?: boolean }) {
  const color = darkText ? "text-[#15161C]" : "text-white";
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between px-4 pt-2 pb-1 sm:px-5 sm:pt-2.5 ${color}`}
    >
      <span className="text-[9.5px] font-semibold leading-none tracking-[-0.01em] sm:text-[11px]">
        9:41
      </span>
      <span className="relative flex h-[14px] w-[54px] items-center justify-end rounded-full bg-[#090A0D] px-1.5 shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.08)] sm:h-[18px] sm:w-[70px]">
        <span className="size-[5px] rounded-full bg-[#1C2434] ring-1 ring-[#30415E]/60 sm:size-[6px]" />
      </span>
      <svg
        viewBox="0 0 54 12"
        className="h-[8.5px] w-[38px] sm:h-[10px] sm:w-[46px]"
        fill="currentColor"
      >
        {/* Cellular signal bars */}
        <rect x="0" y="7.5" width="2.5" height="3.5" rx="0.8" />
        <rect x="4" y="5.5" width="2.5" height="5.5" rx="0.8" />
        <rect x="8" y="3.2" width="2.5" height="7.8" rx="0.8" />
        <rect x="12" y="1" width="2.5" height="10" rx="0.8" />
        {/* Wi-Fi arcs */}
        <path
          d="M23.5 9.8a1.1 1.1 0 1 1 0-2.2 1.1 1.1 0 0 1 0 2.2Zm-2.9-2.8a4.2 4.2 0 0 1 5.8 0l-1 1a2.8 2.8 0 0 0-3.8 0l-1-1Zm-2.1-2.1a7.2 7.2 0 0 1 10 0l-1 1a5.8 5.8 0 0 0-8 0l-1-1Z"
          fillRule="evenodd"
        />
        {/* Battery */}
        <rect
          x="33"
          y="1.6"
          width="17.5"
          height="8.8"
          rx="2.3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          opacity="0.72"
        />
        <rect x="34.8" y="3.3" width="13.8" height="5.4" rx="1.2" />
        <path d="M51.7 4.4v3.2a1.3 1.3 0 0 0 0-3.2Z" opacity="0.65" />
      </svg>
    </div>
  );
}

function IPhoneFrame({
  src,
  alt,
  className,
  screenBg = "bg-[#15161C]",
}: {
  src: string;
  alt: string;
  className?: string;
  screenBg?: string;
}) {
  return (
    <div
      className={`relative select-none rounded-[34px] bg-[linear-gradient(145deg,#5E626D_0%,#252830_24%,#14161B_56%,#4C505A_84%,#23252C_100%)] p-[2.5px] shadow-[0_28px_60px_-14px_rgba(21,22,28,0.34),0_12px_26px_-10px_rgba(21,22,28,0.2)] sm:rounded-[44px] sm:p-[3px] ${className ?? ""}`}
    >
      {/* Subtle titanium side hardware buttons */}
      <span
        aria-hidden="true"
        className="absolute -left-[2.5px] top-[18%] h-5 w-[2.5px] rounded-l bg-[#3E414A] sm:h-7"
      />
      <span
        aria-hidden="true"
        className="absolute -left-[2.5px] top-[28%] h-8 w-[2.5px] rounded-l bg-[#3E414A] sm:h-11"
      />
      <span
        aria-hidden="true"
        className="absolute -left-[2.5px] top-[40%] h-8 w-[2.5px] rounded-l bg-[#3E414A] sm:h-11"
      />
      <span
        aria-hidden="true"
        className="absolute -right-[2.5px] top-[30%] h-11 w-[2.5px] rounded-r bg-[#3E414A] sm:h-14"
      />

      {/* Inner black glass bezel */}
      <div className="rounded-[31.5px] bg-[#090A0D] p-[5.5px] ring-1 ring-white/10 sm:rounded-[41px] sm:p-[7px]">
        {/* Display viewport (exact 390:844 iPhone Pro ratio) */}
        <div
          className={`relative aspect-[390/844] w-full overflow-hidden rounded-[26.5px] sm:rounded-[34.5px] ${screenBg}`}
        >
          <PhoneStatusBar />
          <Image
            src={src}
            alt={alt}
            fill
            unoptimized
            sizes="(max-width: 639px) 190px, (max-width: 1023px) 240px, 280px"
            className="object-cover object-top"
          />
          {/* Subtle screen glass specular edge */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[26.5px] ring-1 ring-inset ring-white/12 sm:rounded-[34.5px]"
          />
        </div>
      </div>
    </div>
  );
}

export function MobileShowcaseSection() {
  const coastalRef = useRef<HTMLDivElement | null>(null);
  const [ribbonState, setRibbonState] = useState<"idle" | "playing" | "done">(
    "idle",
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const el = coastalRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      const frame = window.requestAnimationFrame(() =>
        setRibbonState("playing"),
      );
      return () => window.cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setRibbonState("playing");
          observer.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      aria-labelledby="home-mobile-showcase-heading"
      className="font-home relative isolate w-full overflow-x-clip overflow-y-hidden bg-white pt-12 pb-0 text-[#15161C] sm:pt-16 lg:pt-20"
    >
      {/* Airy full-width studio glow behind the dual phones */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          background:
            "radial-gradient(ellipse 68% 64% at 70% 52%, rgba(255, 138, 5, 0.085) 0%, rgba(196, 224, 255, 0.15) 40%, rgba(255, 255, 255, 0) 76%)",
        }}
      />

      <div className="relative z-10 mx-auto w-full max-w-[1280px] px-5 sm:px-8 lg:px-10">
        <div className="grid grid-cols-1 items-start gap-9 lg:grid-cols-12 lg:gap-8">
          {/* Left editorial copy column */}
          <div className="relative z-10 lg:col-span-5 lg:pt-10 lg:pb-64 xl:pt-12 xl:pb-72">
            <p className="text-[12px] font-semibold uppercase tracking-[0.2em] text-brand-deep">
              WAYDIDI MOBILE
            </p>
            <h2
              id="home-mobile-showcase-heading"
              className="mt-3.5 text-[32px] font-bold leading-[1.12] tracking-[-0.03em] text-[#15161C] sm:text-[40px] lg:text-[40px] xl:text-[44px]"
            >
              <span className="lg:whitespace-nowrap">Your Travel Companion</span>
              <span className="block sm:mt-1">
                <span
                  style={SCRIPT_ACCENT_STYLE}
                  className="mr-1.5 inline-block font-bold italic tracking-[-0.01em] text-[#D96F00]"
                >
                  Anywhere
                </span>{" "}
                <span>You Go.</span>
              </span>
            </h2>
            <p className="mt-4 max-w-[460px] text-[15px] leading-[1.65] text-[#5B616E] sm:mt-5 sm:text-[16px]">
              Book private transfers, manage your trips, get real-time driver
              updates and upfront fares — all from your phone.
            </p>
          </div>

          {/* Right dual overlapping tilted iPhone mockups + handwritten callouts */}
          <div className="relative z-10 mx-auto w-full max-w-[392px] pt-14 pb-3 sm:max-w-[560px] sm:pt-16 sm:pb-4 lg:col-span-7 lg:mx-0 lg:max-w-none lg:pt-16 lg:pb-12 xl:pb-14">
            {/* Top callout: "Easy Search / Plan Faster" + curved neon-lime arrow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-2 left-[3%] z-30 flex flex-col items-start sm:left-[5%] lg:-top-1 lg:left-0"
            >
              <div
                style={HANDWRITTEN_STYLE}
                className="-rotate-[8deg] text-[15.5px] font-bold leading-[1.18] text-[#15161C] sm:text-[20px] lg:text-[22px]"
              >
                <span className="block">Easy Search</span>
                <span className="block pl-1.5">Plan Faster</span>
              </div>
              <svg
                viewBox="0 0 74 64"
                fill="none"
                className="mt-0.5 ml-11 h-9 w-9 sm:ml-14 sm:h-12 sm:w-12 lg:ml-16 lg:h-[52px] lg:w-[54px]"
              >
                <path
                  d="M 14 4 C 16 24, 28 42, 48 52"
                  stroke="#B8EE18"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
                <path
                  d="M 37 54 L 50 53 L 45 41"
                  stroke="#B8EE18"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            {/* 3 short neon-lime burst strokes left of front phone */}
            <svg
              aria-hidden="true"
              viewBox="0 0 46 58"
              fill="none"
              className="pointer-events-none absolute top-[78px] -left-2.5 z-30 h-8 w-6 sm:top-[146px] sm:left-[14px] sm:h-12 sm:w-10 lg:top-[152px] lg:left-[-12px] lg:h-[52px] lg:w-[42px]"
            >
              <path
                d="M 30 12 L 14 4"
                stroke="#B8EE18"
                strokeWidth="3.8"
                strokeLinecap="round"
              />
              <path
                d="M 28 29 L 6 29"
                stroke="#B8EE18"
                strokeWidth="3.8"
                strokeLinecap="round"
              />
              <path
                d="M 32 45 L 14 53"
                stroke="#B8EE18"
                strokeWidth="3.8"
                strokeLinecap="round"
              />
            </svg>

            {/* Right callout: "Explore / Book / Go Further" + curved dark arrow + brand plane icon */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-[12px] right-0 z-30 flex flex-col items-end sm:top-[48px] sm:right-[1%] lg:top-[52px] lg:right-0"
            >
              <div
                style={HANDWRITTEN_STYLE}
                className="-rotate-[7deg] text-left text-[13.5px] font-bold leading-[1.18] text-[#15161C] sm:text-[18px] lg:text-[19px]"
              >
                <span className="block">Explore</span>
                <span className="block pl-1">Book</span>
                <span className="block">Go Further</span>
              </div>
              <div className="mt-1 mr-1 flex items-center gap-1 sm:mt-2 sm:mr-2">
                <svg
                  viewBox="0 0 58 50"
                  fill="none"
                  className="h-8 w-9 sm:h-11 sm:w-12"
                >
                  <path
                    d="M 48 4 C 46 22, 34 36, 12 40"
                    stroke="#15161C"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 21 31 L 10 40 L 22 46"
                    stroke="#15161C"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                {/* Waydidi orange airplane travel accent */}
                <svg
                  viewBox="0 0 28 28"
                  fill="none"
                  className="-ml-2 mt-4 h-5 w-5 rotate-[-14deg] text-[#FF8A05] sm:h-7 sm:w-7"
                >
                  <path
                    d="M25.2 4.3a1.4 1.4 0 0 0-1.6-.3L3.4 12.6a1.1 1.1 0 0 0 .1 2.1l6.4 1.9 2.3 6.5a1.1 1.1 0 0 0 2 .2l3-4.6 5.2 2.8a1.2 1.2 0 0 0 1.8-.9l1.4-14.8a1.4 1.4 0 0 0-.4-1.5Z"
                    fill="currentColor"
                  />
                </svg>
              </div>
            </div>

            {/* Dual tilted iPhones stage */}
            <div className="relative mx-auto flex items-start justify-center pl-5 pr-1 sm:pl-6 lg:justify-start lg:pl-10 xl:pl-14">
              {/* Left / Front iPhone — Live waydidi.com mobile homepage */}
              <div className="relative z-20 w-[184px] shrink-0 -rotate-[6deg] transition-transform duration-300 motion-safe:hover:-translate-y-1 min-[415px]:w-[198px] sm:w-[244px] lg:w-[274px] xl:w-[290px]">
                <IPhoneFrame
                  src="/mobile-showcase-home.webp"
                  alt="Waydidi mobile homepage showing private Thailand transfer search form, Transfer and By the hour tabs, and 5.0 Tripadvisor rating"
                  screenBg="bg-[#1C212A]"
                />
              </div>

              {/* Right / Back iPhone — Live waydidi.com Phuket Airport to Krabi route page */}
              <div className="relative z-10 -ml-7 mt-10 w-[166px] shrink-0 rotate-[6.5deg] transition-transform duration-300 motion-safe:hover:-translate-y-1 min-[415px]:w-[180px] sm:-ml-8 sm:mt-14 sm:w-[218px] lg:-ml-6 lg:mt-16 lg:w-[246px] xl:w-[260px]">
                <IPhoneFrame
                  src="/mobile-showcase-route.webp"
                  alt="Waydidi mobile route page showing private car transfer from Phuket Airport to Krabi town with upfront fare in THB and View options button"
                  screenBg="bg-[#FF8A05]"
                />
              </div>
            </div>

            {/* Bottom-right jagged neon-lime sticker badge ("Your Next Adventure Awaits") + sun doodle */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-[1%] bottom-0 z-30 flex items-center gap-1.5 sm:right-[4%] sm:bottom-3 lg:right-[2%] lg:bottom-10"
            >
              <div className="relative -rotate-[7deg] drop-shadow-[0_10px_20px_rgba(21,22,28,0.14)]">
                {/* Jagged stamp/notched polygon sticker background */}
                <svg
                  viewBox="0 0 184 128"
                  fill="none"
                  className="h-[92px] w-[132px] sm:h-[114px] sm:w-[164px] lg:h-[122px] lg:w-[176px]"
                >
                  <path
                    d="M 10 10 L 172 4 L 164 20 L 178 32 L 166 48 L 180 62 L 168 78 L 180 94 L 166 108 L 174 122 L 12 126 L 20 110 L 6 96 L 18 80 L 4 66 L 16 50 L 4 34 L 18 20 Z"
                    fill="#D9FF4D"
                  />
                </svg>
                <div
                  style={HANDWRITTEN_STYLE}
                  className="absolute inset-0 flex flex-col items-center justify-center px-3 text-center text-[13.5px] font-bold leading-[1.18] text-[#15161C] sm:text-[17px] lg:text-[18px]"
                >
                  <span>Your Next</span>
                  <span>Adventure</span>
                  <span>Awaits</span>
                </div>
              </div>

              {/* Small neon-lime sun doodle beside the sticker */}
              <svg
                viewBox="0 0 36 36"
                fill="none"
                className="mt-2 h-7 w-7 shrink-0 sm:h-9 sm:w-9"
              >
                <circle
                  cx="18"
                  cy="18"
                  r="6"
                  stroke="#B8EE18"
                  strokeWidth="2.4"
                />
                <path
                  d="M18 3.5v4M18 28.5v4M3.5 18h4M28.5 18h4M7.8 7.8l2.8 2.8M25.4 25.4l2.8 2.8M28.2 7.8l-2.8 2.8M10.6 25.4l-2.8 2.8"
                  stroke="#B8EE18"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* Full-width edge-to-edge Krabi coastal strip + sweeping animated neon-lime ribbon flush with the section bottom */}
      <div
        ref={coastalRef}
        aria-hidden="true"
        data-mobile-showcase-coastal=""
        className="pointer-events-none relative mt-2 h-[156px] w-full overflow-hidden select-none sm:mt-4 sm:h-[196px] lg:absolute lg:inset-x-0 lg:bottom-0 lg:z-0 lg:mt-0 lg:h-[260px] xl:h-[282px]"
      >
        {/* Smooth vertical-only transparency mask so the coastline bleeds 100% edge-to-edge with zero top seam */}
        <div
          className="absolute inset-0"
          style={{
            WebkitMaskImage:
              "linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.12) 18%, rgba(0,0,0,0.58) 44%, rgba(0,0,0,0.94) 72%, rgba(0,0,0,1) 100%)",
            maskImage:
              "linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.12) 18%, rgba(0,0,0,0.58) 44%, rgba(0,0,0,0.94) 72%, rgba(0,0,0,1) 100%)",
          }}
        >
          <Image
            src="/destinations/krabi.webp"
            alt=""
            fill
            unoptimized
            sizes="100vw"
            className="object-cover object-[32%_70%] brightness-[1.03] saturate-[1.06] lg:object-[26%_72%]"
          />
        </div>

        {/* Edge-to-edge curvy loop-de-loop neon-lime ribbon that draws smoothly over 1.75s and settles static */}
        <svg
          viewBox="0 0 1440 240"
          preserveAspectRatio="none"
          fill="none"
          data-mobile-showcase-ribbon=""
          className="absolute inset-x-0 bottom-0 h-[136px] w-full sm:h-[172px] lg:h-[228px] xl:h-[240px]"
        >
          <path
            d={COASTAL_RIBBON_PATH}
            pathLength={100}
            data-mobile-showcase-ribbon-draw=""
            data-ribbon-state={ribbonState}
            stroke="#C9FF34"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            onAnimationEnd={() => setRibbonState("done")}
            className={`mobile-showcase-ribbon-draw${ribbonState === "playing" ? " is-playing" : ""}${ribbonState === "done" ? " is-done" : ""} [stroke-width:9px] sm:[stroke-width:11px] lg:[stroke-width:14px]`}
          />
        </svg>

        {/* Crisp high-contrast script accent anchored on the left, safely clear of mobile's bottom-right chat launcher */}
        <div
          style={SCRIPT_ACCENT_STYLE}
          className="absolute bottom-[88px] left-4 z-10 max-w-[calc(100%-96px)] -rotate-[4deg] rounded-full bg-white/92 px-3.5 py-1 text-[16.5px] font-bold leading-[1.2] text-[#9A4300] shadow-[0_6px_20px_rgba(255,255,255,0.88)] backdrop-blur-[2px] sm:bottom-[110px] sm:left-8 sm:max-w-none sm:px-4 sm:py-1.5 sm:text-[20px] lg:bottom-[142px] lg:left-[max(2.5rem,calc((100%-1280px)/2+2.5rem))] lg:px-5 lg:text-[24px] xl:bottom-[156px]"
        >
          <span className="block whitespace-nowrap">
            Explore · Dream · Discover
          </span>
        </div>
      </div>
    </section>
  );
}
