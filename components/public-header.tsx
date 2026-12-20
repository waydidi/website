"use client";

import { usePathname } from "next/navigation";
import { SiteHeader } from "@/components/site-header";

// Sections with their own chrome. Matched by whole path segment, so e.g. "/driver"
// hides the header on /driver/trip/… but not on the public /drivers page.
const OWN_HEADER = ["/reservation", "/booking/confirmation", "/liff", "/partner", "/maintenance", "/admin", "/driver", "/trip", "/f", "/s", "/account", "/account/sign-in", "/embed", "/promotions", "/blog"];
const HOMEPAGES = ["/", "/partners"]; // pages that place the overlay header directly over their full-bleed hero
const OVERLAY_PATHS = ["/trips"]; // exact pages (not subpaths like /trips/[slug]) with full-bleed dark hero
const OVERLAY_SECTIONS = ["/tours", "/itinerary"]; // detail pages with transparent white overlay header over hero gallery

export const inSection = (pathname: string, section: string) => pathname === section || pathname.startsWith(`${section}/`);

// The shared site header shows on every public page, including any new page, by default.
export function PublicPathHeader() {
  const pathname = usePathname() ?? "/";
  // Destination pages use the homepage booking hero, which brings its own header.
  if (HOMEPAGES.includes(pathname) || /^\/destinations\/[^/]+$/.test(pathname) || ["/airport-transfer", "/a-to-b-transfer", "/long-journeys"].includes(pathname) || OWN_HEADER.some((s) => inSection(pathname, s))) return null;
  if (OVERLAY_PATHS.includes(pathname) || OVERLAY_SECTIONS.some((s) => inSection(pathname, s))) {
    // Render without .public-path-header because globals.css forces `.public-path-header > header { position: relative; }`,
    // which would push the overlay header above the hero instead of floating fixed over it.
    return <SiteHeader overlay />;
  }
  return <div className="public-path-header"><SiteHeader /></div>;
}
