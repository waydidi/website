import { Suspense } from "react";
import { WebsiteChat } from "@/components/website-chat";
import { PageTransitionLoader } from "@/components/page-transition-loader";
import { SITE_URL } from "@/lib/site";
import type { Metadata, Viewport } from "next";
import { env } from "cloudflare:workers";
import "./globals.css";
import { GoogleAnalytics } from "@/components/google-analytics";
import { WebMonitoring } from "@/components/web-monitoring";
import { webMonitoringEnabled } from "@/lib/web-monitoring-rules";
import { PublicPathHeader } from "@/components/public-header";
import { SiteTranslator } from "@/components/site-translator";
import { PRE_HIDE } from "@/lib/site-languages";
import { UNSUPPORTED_BROWSER_SCRIPT, unsupportedBrowserCheckEnabled } from "@/lib/unsupported-browser";
import { JsonLd, organizationSchema, websiteSchema, SHARE_IMAGE } from "@/components/seo";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Waydidi | Private Transfers & Airport Taxi in Thailand",
  description:
    "Book fixed-price private transfers, airport taxis, and hourly drivers across Thailand with 120-min free airport wait and 24/7 local support.",
  applicationName: "Waydidi Travel",
  openGraph: {
    title: "Waydidi | Private Transfers & Airport Taxi in Thailand",
    description:
      "Book fixed-price private transfers, airport taxis, and hourly drivers across Thailand with 120-min free airport wait and 24/7 local support.",
    type: "website",
    locale: "en_TH",
    images: [SHARE_IMAGE],
  },
  twitter: { card: "summary_large_image" },
};

// "cover" lets the page reach under Safari's floating toolbar, so the light
// strip below can sit behind it.
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#FE8B05" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Google Analytics 4 measurement ID, e.g. G-ABC123XYZ (a public ID, set in Cloudflare).
  const gaRaw = String((env as Record<string, unknown>).GA_MEASUREMENT_ID ?? "").trim().toUpperCase();
  // Enhanced Measurement can independently collect raw URLs on history changes.
  // Loading the remote tag requires an explicit operational verification first.
  const gaId = env.GA_ENHANCED_MEASUREMENT_VERIFIED === "1" && /^G-[A-Z0-9]{4,20}$/.test(gaRaw) ? gaRaw : "";
  const extraSocialRaw = String((env as Record<string, unknown>).PUBLIC_SOCIAL_PROFILES ?? "").trim() || undefined;
  return (
    <html lang="en" suppressHydrationWarning>
      {/* A relative link: metadata icons are made absolute with metadataBase,
          which breaks the favicon on any other domain (e.g. workers.dev). */}
      <head>
        {/* Browsers without CSS cascade layers cannot show the styled site: send them to a plain explanation page first. */}
        {unsupportedBrowserCheckEnabled(env) && <script dangerouslySetInnerHTML={{ __html: UNSUPPORTED_BROWSER_SCRIPT }} />}
        <link rel="icon" href="/favicon.png" type="image/png" sizes="256x256" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="preload" href="/fonts/figtree-latin-wght-normal.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        {/* Visitors who chose another language: hide the English for a moment while it is translated. */}
        <script dangerouslySetInnerHTML={{ __html: PRE_HIDE }} />
      </head>
      <body className="antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-white focus:px-5 focus:py-3 focus:font-bold focus:text-brand-deep focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-brand-deep"
        >
          Skip to main content
        </a>
        <Suspense fallback={null}>
          <PageTransitionLoader />
        </Suspense>
        <PublicPathHeader />
        <div id="main-content" tabIndex={-1}>{children}</div>
        <WebsiteChat />
        <SiteTranslator />
        {gaId && <GoogleAnalytics id={gaId} />}
        {webMonitoringEnabled(env) && <WebMonitoring />}
        <JsonLd data={[organizationSchema(extraSocialRaw), websiteSchema()]} />
      </body>
    </html>
  );
}
