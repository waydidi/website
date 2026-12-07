import Link from "next/link";
import { ArrowRight } from "lucide-react";

export function BlogCtaBand() {
  return (
    <section
      aria-labelledby="blog-cta-heading"
      className="relative overflow-hidden bg-[#111317] text-white"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 0%, rgba(255, 138, 5, 0.14), transparent 60%)",
        }}
      />
      <div className="relative mx-auto max-w-[780px] px-5 py-14 text-center sm:px-6 sm:py-20">
        <h2
          id="blog-cta-heading"
          className="text-[26px] font-bold leading-[1.15] tracking-[-0.025em] text-white sm:text-[36px]"
        >
          Ready for a smoother ride across Thailand?
        </h2>
        <p className="mx-auto mt-3.5 max-w-[600px] text-[15px] leading-[1.6] text-white/75 sm:mt-4 sm:text-[16px]">
          Fixed upfront prices, private air-conditioned vehicles, and airport Meet &amp; Greet
          across Bangkok, Pattaya, Hua Hin, Phuket, and beyond.
        </p>
        <div className="mt-7 sm:mt-8">
          <Link
            href="/#booking-search"
            className="inline-flex h-12 w-full items-center justify-center gap-3 rounded-full bg-brand pl-6 pr-2 text-[15px] font-bold text-ink transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#111317] sm:w-auto"
          >
            <span>Book a Private Transfer</span>
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-brand">
              <ArrowRight size={16} aria-hidden="true" />
            </span>
          </Link>
        </div>
      </div>
    </section>
  );
}
