import { Headphones, Mail, Phone } from "lucide-react";
import { OpenWebsiteChat } from "@/components/website-chat";
import { SUPPORT_EMAIL, WHATSAPP, WHATSAPP_URL } from "@/lib/contact";

export type FooterSupportCopy = {
  needHelp: string;
  chatWithSupport: string;
  online: string;
};

export const DEFAULT_FOOTER_SUPPORT_COPY: FooterSupportCopy = {
  needHelp: "Need our help?",
  chatWithSupport: "Chat with Support",
  online: "Online",
};

export function FooterSupportRow({
  copy = DEFAULT_FOOTER_SUPPORT_COPY,
}: {
  copy?: FooterSupportCopy;
}) {
  return (
    <div
      data-footer-support="true"
      className="mt-9 sm:mt-12 sm:border-t sm:border-white/15 sm:pt-10"
    >
      <div className="max-w-lg">
        <h3 className="text-[20px] font-bold leading-[1.15] tracking-[-0.01em] text-white">
          {copy.needHelp}
        </h3>
        <div className="mt-2 divide-y divide-white/15 sm:mt-4 sm:divide-y-0 sm:space-y-3">
          <OpenWebsiteChat className="flex min-h-[50px] w-full cursor-pointer items-center gap-3.5 py-3.5 text-left text-[16px] font-normal leading-[1.15] tracking-[-0.015em] text-white/95 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 sm:min-h-0 sm:py-0 sm:text-[15px] sm:leading-6">
            <Headphones
              size={19}
              strokeWidth={2}
              className="shrink-0 text-white/90"
              aria-hidden="true"
            />
            <span>{copy.chatWithSupport}</span>
            <span className="ml-1 inline-flex items-center rounded-full bg-white px-2.5 py-0.5 text-[12px] font-bold leading-tight text-[#A34200] shadow-xs">
              {copy.online}
            </span>
          </OpenWebsiteChat>
          <a
            href={WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[50px] items-center gap-3.5 py-3.5 text-[16px] font-normal leading-[1.15] tracking-[-0.015em] text-white/95 transition-colors hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 sm:min-h-0 sm:py-0 sm:text-[15px] sm:leading-6"
          >
            <Phone
              size={19}
              strokeWidth={2}
              className="shrink-0 text-white/90"
              aria-hidden="true"
            />
            <span>{WHATSAPP}</span>
          </a>
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="flex min-h-[50px] items-center gap-3.5 py-3.5 text-[16px] font-normal leading-[1.15] tracking-[-0.015em] text-white/95 transition-colors hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 sm:min-h-0 sm:py-0 sm:text-[15px] sm:leading-6"
          >
            <Mail
              size={19}
              strokeWidth={2}
              className="shrink-0 text-white/90"
              aria-hidden="true"
            />
            <span>{SUPPORT_EMAIL}</span>
          </a>
        </div>
      </div>
    </div>
  );
}
