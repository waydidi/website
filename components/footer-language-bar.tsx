"use client";

import { Fragment, useEffect, useState } from "react";
import { siteLang } from "@/components/site-translator";
import type { Locale } from "@/lib/i18n";
import { languagePath } from "@/lib/language-urls";
import { LANG_COOKIE, SITE_LANGS, type SiteLang } from "@/lib/site-languages";

function rememberLanguage(code: SiteLang) {
  document.cookie = `${LANG_COOKIE}=${code}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

export function FooterLanguageBar({
  locale = "en",
  ariaLabel = "Choose language",
}: {
  locale?: Locale;
  ariaLabel?: string;
}) {
  const [chosen, setChosen] = useState<SiteLang>(locale);

  useEffect(() => {
    // The saved language cookie is only readable after hydration, matching LocalePicker.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChosen(locale !== "en" ? locale : siteLang());
  }, [locale]);

  function chooseLanguage(code: SiteLang) {
    rememberLanguage(code);
    if (code === chosen) return;
    if (document.documentElement.dataset.urlLanguage) {
      window.location.assign(
        languagePath(
          window.location.pathname + window.location.search + window.location.hash,
          code,
        ),
      );
    } else {
      window.location.reload();
    }
  }

  return (
    <nav
      aria-label={ariaLabel}
      data-footer-language-bar="true"
      className="border-t border-white/15 py-7"
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2.5 text-[14px] leading-6">
        {SITE_LANGS.map((lang, index) => {
          const active = lang.code === chosen;
          return (
            <Fragment key={lang.code}>
              {index > 0 && (
                <span aria-hidden="true" className="select-none text-white/45">
                  ·
                </span>
              )}
              <button
                type="button"
                lang={lang.htmlLang}
                translate="no"
                data-no-translate="true"
                aria-current={active ? "true" : undefined}
                onClick={() => chooseLanguage(lang.code)}
                className={`cursor-pointer rounded-sm py-0.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 ${
                  active
                    ? "font-bold text-white"
                    : "font-normal text-white/80 hover:text-white hover:underline"
                }`}
              >
                {lang.label} ({lang.code.toUpperCase()})
              </button>
            </Fragment>
          );
        })}
      </div>
    </nav>
  );
}
