import Link from "next/link";
import { WaydidiWordmark } from "@/components/waydidi-logo";
import { FOOTER_COPYRIGHT, FooterLegal } from "@/components/footer-legal";
import { FooterSupportRow } from "@/components/footer-support-row";
import { FooterLinkGroup } from "@/components/footer-link-group";

const companyLinks = [
  { label: "About us", href: "/about" },
  { label: "Contact", href: "/contact" },
  { label: "Travel guides", href: "/blog" },
  { label: "Become our partner", href: "/partners" },
  { label: "Refund & Cancellation policy", href: "/refund-policy" },
  { label: "Sitemap", href: "/sitemap" },
];

export function PublicFooter() {
  return (
    <footer className="no-print bg-brand text-white">
      <div className="mx-auto max-w-[1200px] px-5 pt-12 sm:px-3 sm:pt-16 lg:pt-20">
        <div className="grid grid-cols-1 gap-y-9 pb-10 sm:grid-cols-12 sm:gap-x-8 sm:gap-y-10 sm:pb-12">
          <div className="sm:col-span-12 lg:col-span-4">
            <Link href="/" className="inline-flex text-white" aria-label="Waydidi home">
              <WaydidiWordmark className="h-[42px] w-[164px]" />
            </Link>
            <div className="mt-4 space-y-0.5 text-sm leading-6 text-white/85">
              <p className="font-semibold tracking-[0.04em] text-white/95">
                WAYDIDI TRAVEL
              </p>
              <p>Bangkok, Thailand</p>
              <p>Private transfers across Thailand</p>
            </div>
          </div>

          <div className="sm:col-span-6 lg:col-span-3">
            <FooterLinkGroup title="Company" links={companyLinks} />
          </div>

          <div className="sm:col-span-6 lg:col-span-5">
            <FooterSupportRow />
          </div>
        </div>
      </div>

      <div
        data-footer-legal-band="true"
        className="border-t border-white/15 bg-black/[0.12]"
      >
        <div className="mx-auto max-w-[1200px] px-5 pb-10 pt-8 sm:px-3">
          <FooterLegal />
          <div
            data-footer-copyright="true"
            className="mt-6 flex flex-col gap-3 border-t border-white/15 pt-6 text-left lg:flex-row lg:items-center lg:justify-between"
          >
            <p className="text-[13.5px] leading-6 text-white/90">
              {FOOTER_COPYRIGHT}
            </p>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13.5px] leading-6 text-white/90 lg:justify-end">
              <Link href="/terms" className="transition hover:text-white hover:underline">
                Terms of Use
              </Link>
              <Link href="/privacy" className="transition hover:text-white hover:underline">
                Privacy Policy
              </Link>
              <Link href="/refund-policy" className="transition hover:text-white hover:underline">
                Refund &amp; Cancellation Policy
              </Link>
              <Link href="/safety-driver-standards" className="transition hover:text-white hover:underline">
                Safety &amp; Driver Standards
              </Link>
              <Link href="/luggage-policy" className="transition hover:text-white hover:underline">
                Luggage policy
              </Link>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
