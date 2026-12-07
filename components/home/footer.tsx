import Link from "next/link";
import { env } from "cloudflare:workers";
import { WaydidiWordmark } from "@/components/waydidi-logo";
import { FooterLegal } from "@/components/footer-legal";
import { PrivacyChoices } from "@/components/privacy-choices";
import { FooterLinkGroup as FooterLinks } from "@/components/footer-link-group";
import { getMessages, translate, type Locale, type MessageKey } from "@/lib/i18n";

export function WaydidiFooter({ locale = "en" }: { locale?: Locale }) {
  const messages = getMessages(locale);
  const t = (key: MessageKey) => translate(messages, key);
  return (
    <footer id="support" className="no-print mt-14 bg-brand text-white">
      <div className="mx-auto max-w-[1180px] px-5 lg:px-0">
        <div className="pt-12">
          <div className="mb-8 sm:mb-10">
            <Link
              href="/"
              className="inline-flex text-white"
              aria-label={t("nav.home")}
            >
              <WaydidiWordmark className="h-[40px] w-[156px]" />
            </Link>
          </div>
          <div className="grid sm:grid-cols-2 sm:gap-8 lg:grid-cols-5">
            <FooterLinks
              title={t("footer.ride")}
              links={[
                { label: t("nav.airportTransfer"), href: "/airport-transfer" },
                { label: t("nav.aToB"), href: "/a-to-b-transfer" },
                { label: t("nav.longJourney"), href: "/long-journeys" },
                { label: t("nav.checkBooking"), href: "/booking/manage" },
                { label: t("footer.fleet"), href: "/fleet" },
                { label: t("footer.airports"), href: "/airports" },
                { label: t("footer.vipFastTrack"), href: "/airport-vip-fast-track" },
                { label: t("footer.cruisePorts"), href: "/cruise-port-transfers" },
                { label: t("footer.islandFerries"), href: "/island-ferry-transfers" },
                { label: t("footer.golfTransfers"), href: "/golf-transfers" },
                ...((env as unknown as Record<string,unknown>).TRANSFER_ROUTE_PAGES === "1" ? [{label:t("transfers.all"),href:"/transfers"}] : []),
              ]}
            />
            <FooterLinks
              title={t("footer.trips")}
              links={[
                { label: t("nav.hourlyDriver"), href: "/hourly-driver" },
                { label: t("nav.meetAndGreet"), href: "/meet-and-greet" },
                { label: t("nav.pickupGuide"), href: "/airport-pickup-instructions" },
                { label: t("footer.luggagePolicy"), href: "/luggage-policy" },
                { label: t("footer.sightseeingStops"), href: "/stops" },
                { label: t("footer.verifiedReviews"), href: "/reviews" },
                { label: t("footer.giftCards"), href: "/gift-cards" },
              ]}
            />
            <FooterLinks
              title={t("nav.destinations")}
              links={[
                { label: t("footer.ourDestinations"), href: "/destinations" },
                { label: t("nav.dayTrips"), href: "/trips" },
                { label: t("nav.blog"), href: "/blog" },
                { label: t("footer.sustainability"), href: "/sustainability" },
                { label: t("nav.about"), href: "/about" },
              ]}
            />
            <FooterLinks
              title={t("footer.business")}
              links={[
                { label: t("footer.corporate"), href: "/corporate" },
                { label: t("footer.events"), href: "/events" },
                { label: t("footer.hotels"), href: "/hotels" },
                { label: t("footer.vacationRentals"), href: "/vacation-rentals" },
                { label: t("footer.creators"), href: "/creators" },
                { label: t("footer.developers"), href: "/developers" },
                { label: t("footer.travelAgencies"), href: "/agencies" },
                { label: t("footer.becomePartner"), href: "/partners" },
              ]}
            />
            <FooterLinks
              title={t("footer.help")}
              links={[
                { label: t("footer.waydidiHelp"), href: "/help" },
                { label: t("footer.cancellationPolicy"), href: "/refund-policy" },
                { label: t("footer.contactUs"), href: "/contact" },
                { label: t("footer.safety"), href: "/safety-driver-standards" },
                { label: t("footer.drivers"), href: "/drivers" },
                { label: t("footer.press"), href: "/press" },
                { label: t("footer.careers"), href: "/careers" },
              ]}
            />
          </div>
        </div>

        <div className="flex flex-col gap-[0.5pt] border-t border-white/30 pt-8 text-sm leading-snug sm:mt-16 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-wrap gap-x-6 gap-y-[0.5pt] font-semibold">
            <Link href="/help">{t("footer.helpCenter")}</Link>
            <Link href="/booking/manage">{t("footer.manageBooking")}</Link>
            <Link href="/contact">{t("footer.contactWaydidi")}</Link>
          </div>
          <div className="flex flex-col gap-[0.5pt] sm:items-end">
            <div className="flex flex-wrap gap-x-5 gap-y-[0.5pt]">
              <Link href="/terms">{t("footer.terms")}</Link>
              <Link href="/privacy">{t("footer.privacy")}</Link>
            </div>
            <div className="text-white/95">
              <PrivacyChoices />
            </div>
          </div>
        </div>
        <div className="pb-10"><FooterLegal locale={locale} /></div>
      </div>
    </footer>
  );
}

