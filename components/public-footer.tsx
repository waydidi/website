import Link from "next/link";
import { env } from "cloudflare:workers";
import en from "@/messages/en.json";
import { WaydidiWordmark } from "@/components/waydidi-logo";
import { FooterLegal } from "@/components/footer-legal";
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

export function PublicFooter(){return <footer className="bg-brand text-white">
  <div className="mx-auto max-w-[1240px] px-5 py-14 lg:px-8">
    <div className="grid gap-8 sm:gap-10 lg:grid-cols-[1.05fr_2.55fr]">
      <div><Link href="/" className="inline-flex text-white" aria-label="Waydidi home"><WaydidiWordmark className="h-[40px] w-[156px]"/></Link><p className="mt-5 max-w-xs text-base leading-7 text-white/90">Private transfers across Thailand with clear booking details and local driver operations.</p></div>
      <div className="grid sm:grid-cols-2 sm:gap-8 lg:grid-cols-4">{columns.map(c=><FooterLinkGroup key={c.title} title={c.title} links={c.links.map(([label,href])=>({label,href}))}/>)}</div>
    </div>
    <div className="flex flex-col gap-[0.5pt] border-t border-white/30 pt-7 text-sm leading-snug text-white/85 sm:mt-12"><div className="flex flex-wrap gap-x-5 gap-y-[0.5pt]"><Link href="/about">About</Link><Link href="/refund-policy">Refund & Cancellation Policy</Link><Link href="/luggage-policy">Luggage</Link><Link href="/safety-driver-standards">Safety</Link><Link href="/terms">Terms</Link><Link href="/privacy">Privacy / PDPA</Link></div><div className="text-white/95"><PrivacyChoices /></div></div>
    {(env as unknown as Record<string,unknown>).TRANSFER_ROUTE_PAGES === "1" ? <Link href="/transfers" prefetch={false} className="mt-5 inline-flex min-h-tap items-center underline">{en["transfers.all"]}</Link> : null}
    <FooterLegal />
  </div>
</footer>}
