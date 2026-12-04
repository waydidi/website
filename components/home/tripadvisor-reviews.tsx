export const WAYDIDI_TRIPADVISOR_URL =
  "https://www.tripadvisor.com/Attraction_Review-g293916-d34547135-Reviews-Waydidi_Travel_Thailand-Bangkok.html";

function TripadvisorOwlIcon() {
  return (
    <svg
      viewBox="0 0 64 42"
      aria-hidden="true"
      className="h-[22px] w-auto shrink-0 fill-[#002B11] sm:h-[25px]"
    >
      {/* Top curved brow arch with outer ear tips */}
      <path d="M32 3.2C21.8 3.2 13.4 6.1 8.1 9.6L1.8 10.6C4.2 12.6 5.6 15.1 6.1 17.8L11.2 15.2C14.1 11.4 18.6 9.3 23.6 9.6C27.2 9.8 30.1 11.2 32 13.5C33.9 11.2 36.8 9.8 40.4 9.6C45.4 9.3 49.9 11.4 52.8 15.2L57.9 17.8C58.4 15.1 59.8 12.6 62.2 10.6L55.9 9.6C50.6 6.1 42.2 3.2 32 3.2Z" />
      {/* Left eye ring */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M17.2 38.2C24.7 38.2 30.8 32.1 30.8 24.6C30.8 17.1 24.7 11 17.2 11C9.7 11 3.6 17.1 3.6 24.6C3.6 32.1 9.7 38.2 17.2 38.2ZM17.2 33.4C22.1 33.4 26 29.5 26 24.6C26 19.7 22.1 15.8 17.2 15.8C12.3 15.8 8.4 19.7 8.4 24.6C8.4 29.5 12.3 33.4 17.2 33.4Z"
      />
      {/* Right eye ring */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M46.8 38.2C54.3 38.2 60.4 32.1 60.4 24.6C60.4 17.1 54.3 11 46.8 11C39.3 11 33.2 17.1 33.2 24.6C33.2 32.1 39.3 38.2 46.8 38.2ZM46.8 33.4C51.7 33.4 55.6 29.5 55.6 24.6C55.6 19.7 51.7 15.8 46.8 15.8C41.9 15.8 38 19.7 38 24.6C38 29.5 41.9 33.4 46.8 33.4Z"
      />
      {/* Left & right pupils */}
      <circle cx="17.2" cy="24.6" r="4.5" />
      <circle cx="46.8" cy="24.6" r="4.5" />
      {/* Center beak */}
      <path d="M27.2 33.8L32 41.2L36.8 33.8C34.9 35.1 33.5 35.6 32 35.6C30.5 35.6 29.1 35.1 27.2 33.8Z" />
    </svg>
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
