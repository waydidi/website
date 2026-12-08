import Image from "next/image";
import Link from "next/link";
import { DestinationCarousel } from "@/components/home/destination-carousel";
import { destinations } from "@/lib/public-content";

export function DestinationCards() {
  return (
    <section
      aria-labelledby="home-destinations-heading"
      className="home-destinations font-home bg-white py-10 text-ink sm:py-14"
    >
      <div className="mx-auto max-w-[1180px] px-4 sm:px-5">
        <div className="flex items-baseline justify-between gap-4">
          <h2
            id="home-destinations-heading"
            className="text-[24px] font-bold leading-[1.2] tracking-[-.02em] text-ink sm:text-[28px] lg:text-[32px]"
          >
            Where to next?
          </h2>
          <Link
            href="/destinations"
            className="inline-flex min-h-[44px] shrink-0 items-center text-[15px] font-medium text-ink underline decoration-ink/80 underline-offset-4 transition-colors hover:text-brand-deep hover:decoration-brand-deep sm:text-[16px]"
          >
            See more
          </Link>
        </div>

        <DestinationCarousel ariaLabel="Waydidi destinations — scroll to explore">
          {destinations.map((destination) => (
            <Link
              key={destination.slug}
              href={`/destinations/${destination.slug}`}
              className="group relative isolate block aspect-[3/4] w-[152px] shrink-0 snap-start overflow-hidden rounded-[16px] text-white outline-offset-4 focus-visible:outline-2 focus-visible:outline-brand sm:w-[172px] lg:w-[188px]"
              style={{ backgroundColor: destination.color }}
            >
              {destination.image && (
                <Image
                  src={destination.image}
                  alt=""
                  fill
                  unoptimized
                  sizes="(max-width: 639px) 152px, (max-width: 1023px) 172px, 188px"
                  className="object-cover transition-transform duration-500 motion-safe:group-hover:scale-[1.03]"
                />
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,transparent_38%,rgba(0,0,0,0.22)_62%,rgba(0,0,0,0.82)_100%)]"
              />
              <div className="absolute inset-x-0 bottom-0 px-3.5 pb-3.5 sm:px-4 sm:pb-4">
                <h3 className="text-[18px] font-bold leading-[1.2] tracking-[-.015em] text-white sm:text-[20px]">
                  {destination.name}
                </h3>
                <p className="mt-0.5 text-[13px] leading-[1.35] text-white/90 sm:text-[14px]">
                  {destination.kicker}
                </p>
              </div>
            </Link>
          ))}
        </DestinationCarousel>
      </div>
    </section>
  );
}
