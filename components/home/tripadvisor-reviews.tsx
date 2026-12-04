export const WAYDIDI_TRIPADVISOR_URL =
  "https://www.tripadvisor.com/Attraction_Review-g293916-d34547135-Reviews-Waydidi_Travel_Thailand-Bangkok.html";

function StarTile() {
  return (
    <span
      aria-hidden="true"
      className="grid size-[22px] place-items-center rounded-[3px] bg-[#00AA6C] sm:size-6"
    >
      <svg viewBox="0 0 24 24" className="size-3.5 fill-white sm:size-4">
        <path d="M12 2.4l2.92 5.92 6.53.95-4.73 4.61 1.12 6.5L12 17.31l-5.84 3.07 1.12-6.5-4.73-4.61 6.53-.95L12 2.4z" />
      </svg>
    </span>
  );
}

export function TripadvisorReviewsBar() {
  return (
    <div className="bg-brand">
      <section
        aria-label="Waydidi Travel Tripadvisor reviews"
        className="font-home rounded-tl-[10pt] rounded-tr-[10pt] border-b border-[#F0F1F4] bg-white px-4 py-4 sm:py-5"
      >
        <div className="mx-auto flex max-w-[1180px] items-center justify-center">
          <a
            href={WAYDIDI_TRIPADVISOR_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 rounded-full px-3 py-1 text-[15px] leading-none transition hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00AA6C] sm:text-[16px]"
          >
            <span className="font-semibold tracking-[-.01em] text-[#15161C]">
              Excellent reviews
            </span>
            <span className="inline-flex items-center gap-[3px]" aria-label="5.0 out of 5 stars">
              <StarTile />
              <StarTile />
              <StarTile />
              <StarTile />
              <StarTile />
            </span>
            <span className="inline-flex items-baseline gap-1.5">
              <strong className="font-bold text-[#15161C]">5.0</strong>
              <span className="font-normal text-[#5E6472]">Tripadvisor</span>
            </span>
          </a>
        </div>
      </section>
    </div>
  );
}
