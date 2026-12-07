import Link from "next/link";
import { env } from "cloudflare:workers";
import { WaydidiWordmark } from "@/components/waydidi-logo";
import { FooterLanguageBar } from "@/components/footer-language-bar";
import { FooterLegal } from "@/components/footer-legal";
import { FooterSupportRow } from "@/components/footer-support-row";
import { PrivacyChoices } from "@/components/privacy-choices";
import { FooterLinkGroup as FooterLinks } from "@/components/footer-link-group";
import { getMessages, translate, type Locale, type MessageKey } from "@/lib/i18n";

export function WaydidiFooter({ locale = "en" }: { locale?: Locale }) {
  const messages = getMessages(locale);
  const t = (key: MessageKey) => translate(messages, key);
  return (
    <footer id="support" className="no-print mt-14 bg-brand text-white">
      <div className="mx-auto max-w-[1180px] px-5 pt-12 lg:px-0">
        <div className="mb-9 sm:mb-11">
          <Link
            href="/"
            className="inline-flex text-white"
            aria-label={t("nav.home")}
          >
            <WaydidiWordmark className="h-[42px] w-[164px]" />
          </Link>
          <div className="mt-4 space-y-0.5 text-sm leading-6 text-white/85">
            <p className="font-semibold tracking-[0.04em] text-white/95">
              {t("footer.companyName")}
            </p>
            <p>{t("footer.companyLocation")}</p>
            <p>{t("footer.companySubtitle")}</p>
          </div>
        </div>

        <div className="grid border-b border-white/15 sm:grid-cols-2 sm:gap-8 sm:border-0 lg:grid-cols-5">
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
              ...((env as unknown as Record<string, unknown>).TRANSFER_ROUTE_PAGES === "1"
                ? [{ label: t("transfers.all"), href: "/transfers" }]
                : []),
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

        <FooterSupportRow
          copy={{
            needHelp: t("footer.needHelp"),
            chatWithSupport: t("footer.chatWithSupport"),
            online: t("footer.online"),
            tripCardTitle: t("footer.tripCardTitle"),
            tripCardSubtitle: t("footer.tripCardSubtitle"),
            whatsappSupport: t("footer.whatsappSupport"),
            manageBookingCta: t("footer.manageBookingCta"),
          }}
        />

        <div className="mt-9 sm:mt-10">
          <FooterLanguageBar locale={locale} ariaLabel={t("footer.languageLabel")} />
        </div>
      </div>

      <div
        data-footer-legal-band="true"
        className="border-t border-white/15 bg-black/[0.12]"
      >
        <div className="mx-auto max-w-[1180px] px-5 pb-10 pt-8 lg:px-0">
          <div className="flex flex-wrap gap-x-5 gap-y-3 text-sm leading-relaxed text-white/90">
            <Link href="/terms" className="transition hover:text-white hover:underline">
              {t("footer.terms")}
            </Link>
            <Link href="/privacy" className="transition hover:text-white hover:underline">
              {t("footer.privacy")}
            </Link>
            <Link href="/refund-policy" className="transition hover:text-white hover:underline">
              {t("footer.cancellationPolicy")}
            </Link>
            <Link href="/safety-driver-standards" className="transition hover:text-white hover:underline">
              {t("footer.safetyStandards")}
            </Link>
            <Link href="/luggage-policy" className="transition hover:text-white hover:underline">
              {t("footer.luggagePolicy")}
            </Link>
          </div>
          <div className="mt-4 text-white/95">
            <PrivacyChoices />
          </div>
          <FooterLegal locale={locale} />
        </div>
      </div>
    </footer>
  );
}
