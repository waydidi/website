import Image from "next/image";

export const WAYDIDI_TRIPADVISOR_URL =
  "https://www.tripadvisor.com/Attraction_Review-g293916-d34547135-Reviews-Waydidi_Travel_Thailand-Bangkok.html";

function TripadvisorOwlIcon() {
  return (
    <Image
      src="/tripadvisor-owl.webp"
      alt=""
      width={256}
      height={165}
      unoptimized
      aria-hidden="true"
      className="h-[22px] w-auto shrink-0 sm:h-[25px]"
    />
  );
}

function RatingDot() {
  return (
    <span
      aria-hidden="true"
      className="inline-block size-[17px] rounded-full bg-[#00852F] sm:size-[19px]"
    />
  );
}

function ShieldCheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="size-[21px] shrink-0 sm:size-[22px]"
    >
      <path
        d="M12 2.2c-.3 0-.6.06-.88.18L4.7 5.05c-.73.3-1.2 1.01-1.2 1.8v4.55c0 5.02 3.3 9.48 7.98 10.82.34.1.7.1 1.04 0 4.68-1.34 7.98-5.8 7.98-10.82V6.85c0-.79-.47-1.5-1.2-1.8l-6.42-2.67A2.3 2.3 0 0 0 12 2.2Z"
        fill="#15161C"
      />
      <path
        d="m8.75 12.15 2.15 2.15 4.45-4.55"
        stroke="#FFFFFF"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TripadvisorReviewsBar() {
  return (
    <section
      aria-label="Waydidi Travel TripAdvisor reviews"
      className="font-home relative z-20 -mt-[calc(10pt+10px)] rounded-tl-[calc(10pt+10px)] rounded-tr-[calc(10pt+10px)] border-b border-[#F0F1F4] bg-white px-4 py-4 sm:py-5"
    >
      <div className="mx-auto flex max-w-[1180px] flex-col items-center justify-center gap-3 md:flex-row md:items-center md:justify-between md:gap-6">
        <p
          data-trust-cancel="true"
          className="hidden md:inline-flex items-center justify-center gap-2 text-center text-[15px] font-medium leading-[1.35] text-[#15161C] sm:gap-2.5 sm:text-[16px] md:justify-start md:text-left"
        >
          <ShieldCheckIcon />
          <span>Cancel for free 24 hours before departure</span>
        </p>
        <a
          href={WAYDIDI_TRIPADVISOR_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 rounded-full px-2 py-1 text-[15px] leading-none transition hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00852F] focus-visible:ring-offset-2 sm:text-[16px] md:px-0"
        >
          <span className="inline-flex items-center gap-1.5">
            <TripadvisorOwlIcon />
            <span className="text-[18px] font-bold tracking-[-.025em] text-[#002B11] sm:text-[20px]">
              Tripadvisor
            </span>
          </span>
          <span className="inline-flex items-center gap-[3px]" aria-label="5.0 out of 5 bubbles">
            <RatingDot />
            <RatingDot />
            <RatingDot />
            <RatingDot />
            <RatingDot />
          </span>
          <span className="inline-flex items-baseline gap-1.5">
            <strong className="font-bold text-[#15161C]">5.0</strong>
            <span className="font-normal text-[#5E6472]">TripAdvisor</span>
          </span>
        </a>
      </div>
    </section>
  );
}
