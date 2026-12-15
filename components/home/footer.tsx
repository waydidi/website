import Link from "next/link";
import { WaydidiWordmark } from "@/components/waydidi-logo";
import { FOOTER_COPYRIGHT, FooterLegal } from "@/components/footer-legal";
import { FooterSupportRow } from "@/components/footer-support-row";
import { FooterLinkGroup as FooterLinks } from "@/components/footer-link-group";
import { getMessages, translate, type Locale, type MessageKey } from "@/lib/i18n";

export function WaydidiFooter({ locale = "en" }: { locale?: Locale }) {
  const messages = getMessages(locale);
  const t = (key: MessageKey) => translate(messages, key);
  const companyLinks = [
    { label: t("footer.aboutUs"), href: "/about" },
    { label: t("footer.contact"), href: "/contact" },
    { label: t("nav.blog"), href: "/blog" },
    { label: t("footer.becomeOurPartner"), href: "/partners" },
    { label: t("footer.refundCancellationPolicy"), href: "/refund-policy" },
    { label: t("footer.sitemap"), href: "/sitemap" },
  ];

  return (
    <footer id="support" className="no-print mt-14 bg-brand text-white">
      <div className="mx-auto max-w-[1200px] px-5 pt-12 sm:px-3 sm:pt-16 lg:pt-20">
        <div className="grid grid-cols-1 gap-y-9 pb-10 sm:grid-cols-12 sm:gap-x-8 sm:gap-y-10 sm:pb-12">
          <div className="sm:col-span-12 lg:col-span-4">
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

          <div className="sm:col-span-6 lg:col-span-3">
            <FooterLinks title={t("footer.company")} links={companyLinks} />
          </div>

          <div className="sm:col-span-6 lg:col-span-5">
            <FooterSupportRow
              copy={{
                needHelp: t("footer.needHelp"),
                chatWithSupport: t("footer.chatWithSupport"),
                online: t("footer.online"),
              }}
            />
          </div>
        </div>
      </div>

      <div
        data-footer-legal-band="true"
        className="border-t border-white/15 bg-black/[0.12]"
      >
        <div className="mx-auto max-w-[1200px] px-5 pb-10 pt-8 sm:px-3">
          <FooterLegal locale={locale} />
          <div
            data-footer-copyright="true"
            className="mt-6 flex flex-col gap-3 border-t border-white/15 pt-6 text-left lg:flex-row lg:items-center lg:justify-between"
          >
            <p className="text-[13.5px] leading-6 text-white/90">
              {FOOTER_COPYRIGHT}
            </p>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13.5px] leading-6 text-white/90 lg:justify-end">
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
          </div>
        </div>
      </div>
    </footer>
  );
}
