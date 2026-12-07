import Link from "next/link";
import { env } from "cloudflare:workers";
import en from "@/messages/en.json";
import { WaydidiWordmark } from "@/components/waydidi-logo";
import { FooterLanguageBar } from "@/components/footer-language-bar";
import { FooterLegal } from "@/components/footer-legal";
import { FooterSupportRow } from "@/components/footer-support-row";
import { PrivacyChoices } from "@/components/privacy-choices";
import { FooterLinkGroup } from "@/components/footer-link-group";

const columns = [
  {
    title: "Transfer",
    links: [
      ["Airport transfer", "/airport-transfer"],
      ["City-to-city transfer", "/a-to-b-transfer"],
      ["Multi-city transfer", "/long-journeys"],
      ["Hourly driver", "/hourly-driver"],
      ["Our fleet", "/fleet"],
      ["Thailand airports", "/airports"],
      ["Airport VIP Fast Track", "/airport-vip-fast-track"],
      ["Cruise port transfers", "/cruise-port-transfers"],
      ["Island ferry piers", "/island-ferry-transfers"],
      ["Golf transfers", "/golf-transfers"],
    ],
  },
  {
    title: "Destinations",
    links: [
      ["Our destinations", "/destinations"],
      ["Private day trips", "/trips"],
      ["Sightseeing stops", "/stops"],
      ["Verified reviews", "/reviews"],
      ["Gift cards", "/gift-cards"],
      ["Green fleet", "/sustainability"],
      ["Press", "/press"],
      ["Careers", "/careers"],
    ],
  },
  {
    title: "Business & B2B",
    links: [
      ["Corporate travel", "/corporate"],
      ["Events & groups", "/events"],
      ["For hotels", "/hotels"],
      ["Villas & Airbnb", "/vacation-rentals"],
      ["Travel creators", "/creators"],
      ["B2B API & widget", "/developers"],
      ["Travel agencies", "/agencies"],
      ["Become a partner", "/partners"],
    ],
  },
  {
    title: "Help",
    links: [
      ["Help centre", "/help"],
      ["Contact support", "/contact"],
      ["Frequently asked questions", "/faq"],
      ["Manage booking", "/booking/manage"],
      ["Meet & Greet (BKK & DMK)", "/meet-and-greet"],
      ["Airport pickup guide", "/airport-pickup-instructions"],
      ["Drive with Waydidi", "/drivers"],
    ],
  },
];

export function PublicFooter() {
  return (
    <footer className="no-print bg-brand text-white">
      <div className="mx-auto max-w-[1240px] px-5 pt-12 lg:px-8">
        <div className="mb-9 sm:mb-11">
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

        <div className="grid border-b border-white/15 sm:grid-cols-2 sm:gap-8 sm:border-0 lg:grid-cols-4">
          {columns.map((c) => (
            <FooterLinkGroup
              key={c.title}
              title={c.title}
              links={c.links.map(([label, href]) => ({ label, href }))}
            />
          ))}
        </div>

        {(env as unknown as Record<string, unknown>).TRANSFER_ROUTE_PAGES === "1" ? (
          <Link href="/transfers" prefetch={false} className="mt-5 inline-flex min-h-tap items-center underline">
            {en["transfers.all"]}
          </Link>
        ) : null}

        <FooterSupportRow />

        <div className="mt-9 sm:mt-10">
          <FooterLanguageBar />
        </div>
      </div>

      <div
        data-footer-legal-band="true"
        className="border-t border-white/15 bg-black/[0.12]"
      >
        <div className="mx-auto max-w-[1240px] px-5 pb-10 pt-8 lg:px-8">
          <div className="flex flex-wrap gap-x-5 gap-y-3 text-sm leading-relaxed text-white/90">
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
            <Link href="/about" className="transition hover:text-white hover:underline">
              About
            </Link>
          </div>
          <div className="mt-4 text-white/95">
            <PrivacyChoices />
          </div>
          <FooterLegal />
        </div>
      </div>
    </footer>
  );
}
