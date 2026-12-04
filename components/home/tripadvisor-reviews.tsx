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

export function TripadvisorReviewsBar() {
  return (
    <div className="bg-brand">
      <section
        aria-label="Waydidi Travel TripAdvisor reviews"
        className="font-home rounded-tl-[10pt] rounded-tr-[10pt] border-b border-[#F0F1F4] bg-white px-4 py-4 sm:py-5"
      >
        <div className="mx-auto flex max-w-[1180px] items-center justify-center">
          <a
            href={WAYDIDI_TRIPADVISOR_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 rounded-full px-3 py-1 text-[15px] leading-none transition hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00852F] sm:text-[16px]"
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
    </div>
  );
}
