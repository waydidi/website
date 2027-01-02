import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  configFile: false,
  appType: "custom",
  root,
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
});
after(() => vite.close());

const { isAirportPickup } = await vite.ssrLoadModule("/lib/waiting-policy.ts");
const { splitFullName } = await vite.ssrLoadModule("/lib/sign-in-handoff.ts");

test("isAirportPickup detects every Thai and international airport origin and excludes non-airport origins", () => {
  for (const airport of [
    "Suvarnabhumi Airport (BKK)",
    "Don Mueang International Airport (DMK)",
    "Phuket Airport (HKT)",
    "Chiang Mai (CNX)",
    "U-Tapao (UTP)",
    "Hat Yai (HDY)",
    "สนามบินกระบี่",
    "ท่าอากาศยานสุวรรณภูมิ",
    "Changi Airport Terminal 3",
    "Narita 空港",
  ]) {
    assert.equal(isAirportPickup(airport), true, `Expected airport: ${airport}`);
  }
  for (const nonAirport of [
    "Grande Centre Point Sukhumvit 55, Bangkok",
    "Hilton Pattaya",
    "Siam Paragon, Pathum Wan",
    "Hua Hin Clock Tower",
  ]) {
    assert.equal(isAirportPickup(nonAirport), false, `Expected non-airport: ${nonAirport}`);
  }
});

test("route map and booking results remove traffic color overlays, omit driving time/distance badge, use #0FC964 green route & icon-free Best for you / velvet-red Most popular pills, and preserve A-to-B pins", async () => {
  const resultsSrc = await readFile(`${root}/components/booking-results-map.tsx`, "utf8");
  const mapSrc = await readFile(`${root}/components/home/route-map-panel.tsx`, "utf8");
  assert.doesNotMatch(resultsSrc, /TRAFFIC_COLORS|\/api\/route-traffic/);
  assert.doesNotMatch(resultsSrc, /\bThumbsUp\b|\bFlame\b/);
  assert.doesNotMatch(mapSrc, /TRAFFIC_COLORS|\/api\/route-traffic|routeMidpoint|results\.hoursMinutes|results\.km/);
  assert.match(mapSrc, /#0FC964/);
  assert.match(resultsSrc, /bg-\[#0FC964\] text-white/);
  assert.match(resultsSrc, /bg-\[#8B1A2B\] text-white font-semibold/);
  assert.match(mapSrc, /ensureMapEngine/);
  assert.match(mapSrc, /invalidateSize\(\)/);
  assert.match(mapSrc, /waydidiPickupPin/);
  assert.match(mapSrc, /waydidiDropoffPin/);
});

test("3-step booking flow offers selectable Wise, Revolut, and Thai bank/PromptPay checkout choices (no Pay in cash) and redirects legacy flight draft stage to details", async () => {
  const flowSrc = await readFile(`${root}/components/home/booking-flow.tsx`, "utf8");
  assert.doesNotMatch(flowSrc, /Checkout · Payso/);
  assert.match(flowSrc, /role="radiogroup"/);
  assert.match(flowSrc, /aria-label="Payment method"/);
  assert.match(flowSrc, /title: "Wise"/);
  assert.match(flowSrc, /title: "Revolut"/);
  assert.match(flowSrc, /title: "Thai bank transfer \/ PromptPay"/);
  assert.doesNotMatch(flowSrc, /title:\s*"Pay in cash"/);
  assert.doesNotMatch(flowSrc, /summaryLabel:\s*"Pay in cash"/);
  assert.doesNotMatch(flowSrc, /id:\s*"cash"/);
  assert.doesNotMatch(flowSrc, /Cash to driver/);
  assert.match(flowSrc, /\/payments\/wise\.webp/);
  assert.match(flowSrc, /\/payments\/revolut\.webp/);
  assert.match(flowSrc, /const apiPaymentMethod = "transfer" as const;/);
  assert.match(flowSrc, /paymentMethod: apiPaymentMethod/);
  assert.doesNotMatch(flowSrc, /payable === 0 \? "cash"/);
  assert.match(flowSrc, /onlinePayment=\{false\}/);
  assert.equal(existsSync(`${root}/components/home/flight-details-step.tsx`), false);
  assert.doesNotMatch(flowSrc, /FlightDetailsStep/);
  assert.match(flowSrc, /const totalSteps = 3;/);
  assert.match(flowSrc, /if \(raw === "flight"\) return "details";/);
  assert.match(flowSrc, /nextStepLabel="Passenger details"/);
  assert.match(flowSrc, /pickup:\s*initialRoute\?\.pickup\s*\?\?\s*""/);
  assert.match(flowSrc, /dropoff:\s*initialRoute\?\.dropoff\s*\?\?\s*""/);
  assert.doesNotMatch(flowSrc, /Grande Centre Point Sukhumvit 55, Bangkok/);
  assert.match(flowSrc, /draft\.stage !== "search"/);
  assert.match(flowSrc, /if \(stage === "search"\) \{\s*try \{\s*sessionStorage\.removeItem\(RECOVERY_DRAFT_KEY\)/);
  assert.doesNotMatch(flowSrc, /setRecoveryNotice\(t\("notice\.draftRestored"\)\)/);
  assert.doesNotMatch(flowSrc, /notice\.draftRestored/);
});

test("passenger details step includes visible Flight details input, airline search helper, and Skip flight tracking sheet with airport banner", async () => {
  const detailsSrc = await readFile(`${root}/components/home/booking-details-step.tsx`, "utf8");
  assert.equal(existsSync(`${root}/public/skip-flight-tracking-airport.webp`), true);
  assert.match(detailsSrc, /id="flight-number-input"/);
  assert.match(detailsSrc, /data-booking-field="flightNumber"/);
  assert.match(detailsSrc, /Search by airport and airline instead/);
  assert.match(detailsSrc, /Skip flight tracking\?/);
  assert.match(detailsSrc, /\/skip-flight-tracking-airport\.webp/);
  assert.match(detailsSrc, /Flights are delayed/);
  assert.match(detailsSrc, /38%/);
  assert.match(detailsSrc, /Average delay time/);
  assert.match(detailsSrc, /45 minutes/);
  assert.match(detailsSrc, /Travelers track flights/);
  assert.match(detailsSrc, /92%/);
  assert.match(detailsSrc, /Add flight details/);
  assert.match(detailsSrc, /Continue without tracking/);
});

test("confirmation client implements 10-second account redirect and sign-in pre-fill without URL PII", async () => {
  const confSrc = await readFile(`${root}/app/booking/confirmation/[reference]/confirmation-client.tsx`, "utf8");
  const signInSrc = await readFile(`${root}/components/account/sign-in-form.tsx`, "utf8");
  assert.match(confSrc, /useState\(10\)/);
  assert.match(confSrc, /saveBookingSignInPrefill/);
  assert.match(signInSrc, /readBookingSignInPrefill/);
  assert.deepEqual(splitFullName("Somchai Jaidee"), { name: "Somchai", surname: "Jaidee" });
  assert.deepEqual(splitFullName("Somchai"), { name: "Somchai", surname: "" });
});

test("route map decodes encodedPolyline directly without maps.geometry.encoding, loads places+geometry, and computes fallback road polylines", async () => {
  const mapSrc = await readFile(`${root}/components/home/route-map-panel.tsx`, "utf8");
  const placesSrc = await readFile(`${root}/lib/google-places.ts`, "utf8");
  const flowSrc = await readFile(`${root}/components/home/booking-flow.tsx`, "utf8");

  assert.doesNotMatch(mapSrc, /maps\.geometry\?\.encoding/);
  assert.match(mapSrc, /decodePolyline\(encodedPolyline\)/);
  assert.match(placesSrc, /libraries=places,geometry/);
  assert.match(mapSrc, /libraries=places,geometry/);
  assert.match(flowSrc, /\/api\/routes\/compute/);
});

test("/reservation is excluded from PublicPathHeader and BookingFlow renders a single larger-logo orange header without Menu", async () => {
  const publicHeaderSrc = await readFile(`${root}/components/public-header.tsx`, "utf8");
  const flowSrc = await readFile(`${root}/components/home/booking-flow.tsx`, "utf8");

  assert.match(publicHeaderSrc, /OWN_HEADER\s*=\s*\[[^\]]*"\/reservation"/);
  assert.match(flowSrc, /h-\[63px\] w-full bg-brand text-ink sm:h-\[69px\]/);
  assert.match(flowSrc, /min-\[360px\]:h-\[50px\] min-\[360px\]:w-\[132px\]/);
  assert.doesNotMatch(flowSrc, /Prefer a low-emission EV or Hybrid vehicle\?/);

  const detailsSrc = await readFile(`${root}/components/home/booking-details-step.tsx`, "utf8");
  assert.match(detailsSrc, /bg-white pb-32 lg:bg-\[#F2F3F5\]/);
  assert.match(detailsSrc, /rounded-xl border border-\[#E3E5E8\] bg-white p-3\.5 sm:p-5/);
  assert.match(detailsSrc, /Booking details/);
  assert.doesNotMatch(detailsSrc, />\s*Lead passenger\s*</);
  assert.match(detailsSrc, /Name sign tag/);
  assert.match(detailsSrc, /data-booking-field="nameSignTag"[\s\S]*readOnly[\s\S]*disabled/);
});

test("booking step removes FREE Cancellation 48H banner and supports toggling selected vehicles & additional services off", async () => {
  const resultsSrc = await readFile(`${root}/components/booking-results-map.tsx`, "utf8");
  const flowSrc = await readFile(`${root}/components/home/booking-flow.tsx`, "utf8");

  assert.doesNotMatch(resultsSrc, /FREE Cancellation|CancelCalendar3D|cancelDeadline/);
  assert.match(resultsSrc, /props\.onSelectVehicle\(active \? "" : item\.id\)/);
  assert.match(resultsSrc, /if \(ferry > 0\) setExtras\(\{ ferryHotelPeople: 0 \}\)/);
  assert.match(resultsSrc, /if \(seats > 0\) setExtras\(\{ childSeats: 0 \}\)/);
  assert.match(resultsSrc, /setExtras\(\{ exchangeStop: !exchange \}\)/);
  assert.match(flowSrc, /if \(vehicle && !pricedVehicles\.some\(\(item\) => item\.id === vehicle\)\)/);
});

test("homepage removes TransferPartners and HomeTagline sections, places FleetSection under HowItWorks, and flows DestinationCards through MobileShowcaseSection, HomeFaq, and TransferLinks", async () => {
  const homeSrc = await readFile(`${root}/components/home/home-content.tsx`, "utf8");
  assert.doesNotMatch(homeSrc, /TransferPartners|transfer-partners/);
  assert.doesNotMatch(homeSrc, /HomeTagline|\.\/tagline/);
  assert.match(homeSrc, /<HowItWorks \/>\s*<FleetSection \/>/);
  assert.match(homeSrc, /<DestinationCards \/>\s*<MobileShowcaseSection \/>\s*<HomeFaq \/>\s*<TransferLinks \/>/);
});

test("GoogleRoutePicker emits Place IDs immediately before async route compute, and BookingFlow deduplicates quotes, preserves Place IDs across tabs/Back, and resolves missing Place IDs on Search", async () => {
  const pickerSrc = await readFile(`${root}/components/google-route-picker.tsx`, "utf8");
  const flowSrc = await readFile(`${root}/components/home/booking-flow.tsx`, "utf8");

  // Immediate Place ID emission before /api/routes/compute & fetchFields in GoogleRoutePicker
  assert.match(pickerSrc, /const emitImmediateRoute = \(\) =>/);
  assert.match(pickerSrc, /emitImmediateRoute\(\);\s*window\.setTimeout\(calculate, 0\);/);
  assert.match(pickerSrc, /emitImmediateRoute\(\);\s*window\.setTimeout\(\(\) => calculateRef\.current\?\.\(\), 0\);/);
  assert.match(pickerSrc, /applyPlaceSelection\(field,\s*\{\s*placeId:\s*item\.placeId,\s*address:\s*item\.fullText,\s*location:\s*null\s*\}\);\s*const resolved = await item\.resolve\(\);/);
  assert.match(pickerSrc, /\[prefill\?\.nonce,\s*mapReady,\s*pickupOnly\]/);

  // Deduplicate /api/fare-quote in BookingFlow.handleRouteChange
  assert.match(flowSrc, /const lastQuotedRouteKeyRef = useRef\(""\);/);
  assert.match(flowSrc, /if \(lastQuotedRouteKeyRef\.current === routeKey\) return;/);

  // Preserve transferDropoffPlaceId across Transfer <-> By the hour tab switches and Back navigation
  assert.match(flowSrc, /const transferDropoffPlaceId = useRef\(""\);/);
  assert.match(flowSrc, /transferDropoffPlaceId\.current = routeInfo\?\.dropoffPlaceId \|\| transferDropoffPlaceId\.current;/);
  assert.match(flowSrc, /const restoredDropoffId = transferDropoffPlaceId\.current;/);
  assert.match(flowSrc, /if \(next === "search"\) \{[\s\S]*setRoutePrefill\(/);

  // Auto-resolve safety net in BookingFlow.search()
  assert.match(flowSrc, /import \{ resolveGooglePlaceId \} from "@\/lib\/google-places";/);
  assert.match(flowSrc, /resolveGooglePlaceId\(pickupText\)/);
  assert.match(flowSrc, /resolveGooglePlaceId\(dropoffText\)/);
});

test("Step 1 unpriced transfer route (HTTP 422 manualReview) enters quoteRequest mode cleanly, resets on live 200 quotes, preserves real error banner, and uses production Custom quote route copy", async () => {
  const flowSrc = await readFile(`${root}/components/home/booking-flow.tsx`, "utf8");
  const resultsSrc = await readFile(`${root}/components/booking-results-map.tsx`, "utf8");

  // handleRouteChange preserves manualReview: true on HTTP 422 and clears pricingMessage
  assert.match(
    flowSrc,
    /if \(response\.status === 422 && result\.manualReview === true\) \{\s*setQuoteRequest\(true\);\s*setFareQuote\(null\);\s*setReturnFareQuote\(null\);\s*setQuoteSummary\(null\);\s*setPricingMessage\(""\);\s*return;\s*\}/,
  );

  // requestFareQuote attaches HTTP status & manualReview onto non-ok errors
  assert.match(flowSrc, /failure\.status = response\.status;\s*failure\.manualReview = result\.manualReview === true;/);

  // calculateTransferQuotes handles HTTP 422 manualReview on either outbound or return leg
  assert.match(
    flowSrc,
    /\(outboundResult\.status === "rejected" && isManualReviewFailure\(outboundResult\.reason\)\) \|\|\s*\(returnResult\.status === "rejected" && isManualReviewFailure\(returnResult\.reason\)\)/,
  );

  // Resets quoteRequest on live 200 quotes and on non-manualReview failures (keeping error banner intact)
  assert.match(flowSrc, /setQuoteRequest\(false\);\s*setFareQuote\(result\);/);
  assert.match(flowSrc, /setQuoteRequest\(false\);\s*setFareQuote\(outboundResult\.value\);/);
  assert.match(resultsSrc, /We couldn&apos;t calculate this route\./);
  assert.match(resultsSrc, /"On request"/);
  assert.match(resultsSrc, /"Request a quote"/);

  // Production-ready Custom quote route copy replaces "Live pricing isn't connected yet."
  assert.doesNotMatch(flowSrc, /Live pricing isn&apos;t connected yet|Live pricing isn't connected yet/);
  assert.doesNotMatch(resultsSrc, /Live pricing isn&apos;t connected yet|Live pricing isn't connected yet/);
  assert.match(resultsSrc, /Custom quote route/);
  assert.match(flowSrc, /Custom quote route/);
});

test("Step 1 hides Additional service and add-on lines when no vehicle is selected, resets extras on explicit unselect, and gates ferry count on ferryAvailable", async () => {
  const resultsSrc = await readFile(`${root}/components/booking-results-map.tsx`, "utf8");

  // Additional service section gated on selected, fitting vehicle, and non-skeleton state
  assert.match(
    resultsSrc,
    /\{props\.onExtrasChange && selected && selected\.fits !== false && !showSkeleton && \(/,
  );

  // Unselecting active vehicle clears stale extras while switching vehicles preserves them
  assert.match(
    resultsSrc,
    /props\.onSelectVehicle\(active \? "" : item\.id\);\s*if \(active\) \{\s*props\.onExtrasChange\?\.\(\{ childSeats: 0, exchangeStop: false, ferryHotelPeople: 0 \}\);\s*\}/,
  );

  // Summary add-on rows, sticky bar badge, and price-details sheet gated on selected
  assert.match(resultsSrc, /\{selected && seats > 0 && \(/);
  assert.match(resultsSrc, /\{selected && ferryAvailable && ferry > 0 && \(/);
  assert.match(resultsSrc, /\{selected && exchange && \(/);
  assert.match(resultsSrc, /\{selected && extrasCount > 0 && \(/);
  assert.match(resultsSrc, /const selectedAddonLabels = selected\s*\?/);
  assert.match(resultsSrc, /\{!selected \? "—" : fareText\(transportTotal\)\}/);
  assert.match(resultsSrc, /\{!selected \|\| props\.quoteRequest \? "—" : money\(extrasTotal\)\}/);

  // extrasCount gates ferry on ferryAvailable
  assert.match(resultsSrc, /const extrasCount = seats \+ \(exchange \? 1 : 0\) \+ \(ferryAvailable \? ferry : 0\);/);
});

test("homepage hero uses mobile -95px / md+ -141px full-viewport height, upward Transfer crop, high-res WebP assets, and /help + TripAdvisor + How it works polish tokens", async () => {
  const flowSrc = await readFile(`${root}/components/home/booking-flow.tsx`, "utf8");
  const helpSrc = await readFile(`${root}/app/help/page.tsx`, "utf8");
  const tripadvisorSrc = await readFile(`${root}/components/home/tripadvisor-reviews.tsx`, "utf8");
  const howItWorksSrc = await readFile(`${root}/components/home/how-it-works.tsx`, "utf8");

  assert.match(flowSrc, /data-hero-fullpage=\{stage === "search" && !hero \? "true" : undefined\}/);
  assert.match(
    flowSrc,
    /flex min-h-\[calc\(100svh-95px\)\] min-h-\[calc\(100dvh-95px\)\] flex-col overflow-hidden bg-\[#0E0F12\] text-white md:min-h-\[calc\(100svh-141px\)\] md:min-h-\[calc\(100dvh-141px\)\]/,
  );
  assert.match(flowSrc, /flex flex-1 flex-col justify-center pb-\[30px\] pt-\[93px\] md:pb-\[29px\] md:pt-\[120px\] lg:pb-\[45px\]/);
  assert.match(flowSrc, /: "pb-\[30px\] pt-\[93px\] md:pb-\[29px\] md:pt-\[120px\] lg:pb-\[45px\]"/);
  assert.match(flowSrc, /src="\/hero-home\.webp"[\s\S]*width=\{2000\}[\s\S]*height=\{1334\}[\s\S]*fetchPriority="high"[\s\S]*object-\[46%_18%\] md:object-\[50%_16%\] lg:object-\[50%_12%\]/);
  assert.match(flowSrc, /src="\/hero-hourly\.webp"[\s\S]*width=\{2560\}[\s\S]*height=\{1429\}/);

  assert.match(helpSrc, /<main className="font-home bg-canvas text-plum">/);
  assert.match(helpSrc, /<h1 className="[^"]*font-semibold[^"]*tracking-\[-\.02em\]/);
  assert.match(tripadvisorSrc, /-mt-\[calc\(10pt\+10px\)\] rounded-tl-\[calc\(10pt\+10px\)\] rounded-tr-\[calc\(10pt\+10px\)\]/);
  assert.match(howItWorksSrc, /rounded-t-\[18px\] rounded-b-none/);

  const readWebpDimensions = async (relPath) => {
    const buf = await readFile(`${root}/${relPath}`);
    const tag = buf.toString("ascii", 12, 16);
    if (tag === "VP8X") {
      return {
        width: 1 + buf[24] + (buf[25] << 8) + (buf[26] << 16),
        height: 1 + buf[27] + (buf[28] << 8) + (buf[29] << 16),
      };
    }
    if (tag === "VP8 ") {
      return {
        width: buf.readUInt16LE(26) & 0x3fff,
        height: buf.readUInt16LE(28) & 0x3fff,
      };
    }
    throw new Error(`Unexpected WebP chunk ${tag} in ${relPath}`);
  };

  for (const [desktopAsset, minWidth] of [
    ["public/hero-home.webp", 2000],
    ["public/hero-hourly.webp", 2400],
  ]) {
    const { width } = await readWebpDimensions(desktopAsset);
    assert.ok(width >= minWidth, `Expected ${desktopAsset} width >= ${minWidth}px, got ${width}`);
  }
  for (const mobileAsset of ["public/hero-home-mobile.webp", "public/hero-hourly-mobile.webp"]) {
    const { width } = await readWebpDimensions(mobileAsset);
    assert.ok(width >= 1200, `Expected ${mobileAsset} width >= 1200px, got ${width}`);
  }
});

test("BookingFlow header and confirmation logos reset stage to search on same-page left-click", async () => {
  const flowSrc = await readFile(`${root}/components/home/booking-flow.tsx`, "utf8");
  const lockupSrc = await readFile(`${root}/components/storefront-cobrand-lockup.tsx`, "utf8");

  assert.match(lockupSrc, /onClick\?: MouseEventHandler<HTMLAnchorElement>;/);
  assert.match(flowSrc, /function handleLogoHomeClick\(/);
  assert.match(flowSrc, /event\.metaKey \|\|[\s\S]*event\.ctrlKey \|\|[\s\S]*event\.shiftKey \|\|[\s\S]*event\.altKey \|\|[\s\S]*event\.button !== 0/);
  assert.match(flowSrc, /goToStage\("search", \{ replace: false, scroll: false \}\);/);
  assert.match(flowSrc, /window\.history\.replaceState\(\{ waydidiStage: "search" \}, "", homeHref\);/);
  assert.match(flowSrc, /window\.scrollTo\(\{ top: 0, behavior: "instant" \}\);/);
  assert.match(flowSrc, /onClick=\{\(event\) => handleLogoHomeClick\(event, "\/"\)\}/);
  assert.match(flowSrc, /onClick=\{\(event\) => handleLogoHomeClick\(event, \`\/s\/\$\{storefront\.slug\}\`\)\}/);
});

test("BookingStepHeader renders Distance and Approx. Driving time cleanly below the A → B timeline", async () => {
  const { BookingStepHeader } = await vite.ssrLoadModule("/components/home/booking-step-header.tsx");
  const baseProps = {
    title: "Select your ride",
    nextLabel: "Passenger details",
    stepNumber: 1,
    totalSteps: 3,
    onBack: () => {},
    pickup: "Suvarnabhumi Airport (BKK), Samut Prakan",
    dropoff: "Hilton Pattaya, Chon Buri",
    date: "2026-12-15",
    time: "10:00",
    passengers: 2,
    luggage: 2,
    returnTrip: true,
    returnDate: "2026-12-18",
    returnTime: "14:00",
    defaultExpanded: true,
  };

  // Both distance & duration (> 1 hr)
  const bothHtml = renderToStaticMarkup(
    createElement(BookingStepHeader, {
      ...baseProps,
      quote: { distanceMeters: 124000, durationSeconds: 5700 },
    }),
  );
  const timelineStart = bothHtml.indexOf('data-testid="itinerary-route-timeline"');
  const metricsStart = bothHtml.indexOf('data-testid="itinerary-route-metrics"');
  const returnStart = bothHtml.indexOf("Return transfer:");
  const passengersStart = bothHtml.indexOf("2 adults");
  assert.ok(timelineStart > 0 && metricsStart > timelineStart, "metrics must appear after A → B timeline");
  assert.ok(returnStart > metricsStart && passengersStart > returnStart, "metrics must appear before return transfer & passengers");

  const timelineSlice = bothHtml.slice(timelineStart, metricsStart);
  assert.match(timelineSlice, /Suvarnabhumi Airport \(BKK\)/);
  assert.match(timelineSlice, /Hilton Pattaya/);
  assert.doesNotMatch(timelineSlice, /124\.0 km/);
  assert.doesNotMatch(timelineSlice, /1 hr 35 min/);
  assert.doesNotMatch(timelineSlice, /rounded-full bg-brand-soft/);

  const metricsSlice = bothHtml.slice(metricsStart, returnStart);
  assert.match(metricsSlice, /Distance:\s*<span[^>]*>124\.0 km<\/span>/);
  assert.match(metricsSlice, /Approx\. Driving time:\s*<span[^>]*>~1 hr 35 min<\/span>/);

  // Sub-hour duration
  const shortHtml = renderToStaticMarkup(
    createElement(BookingStepHeader, {
      ...baseProps,
      quote: { distanceMeters: 18500, durationSeconds: 2700 },
    }),
  );
  assert.match(shortHtml, /Distance:\s*<span[^>]*>18\.5 km<\/span>/);
  assert.match(shortHtml, /Approx\. Driving time:\s*<span[^>]*>~45 min<\/span>/);

  // Distance only
  const kmOnlyHtml = renderToStaticMarkup(
    createElement(BookingStepHeader, {
      ...baseProps,
      quote: { distanceMeters: 52300, durationSeconds: 0 },
    }),
  );
  assert.match(kmOnlyHtml, /data-testid="itinerary-route-metrics"/);
  assert.match(kmOnlyHtml, /Distance:\s*<span[^>]*>52\.3 km<\/span>/);
  assert.doesNotMatch(kmOnlyHtml, /Approx\. Driving time:/);

  // Duration only (exact hour)
  const timeOnlyHtml = renderToStaticMarkup(
    createElement(BookingStepHeader, {
      ...baseProps,
      quote: { distanceMeters: 0, durationSeconds: 3600 },
    }),
  );
  assert.match(timeOnlyHtml, /data-testid="itinerary-route-metrics"/);
  assert.doesNotMatch(timeOnlyHtml, /Distance:/);
  assert.match(timeOnlyHtml, /Approx\. Driving time:\s*<span[^>]*>~1 hr<\/span>/);

  // No quote
  const noQuoteHtml = renderToStaticMarkup(
    createElement(BookingStepHeader, { ...baseProps, quote: null }),
  );
  assert.doesNotMatch(noQuoteHtml, /data-testid="itinerary-route-metrics"/);
});

test("GoogleRoutePicker renders sibling From/To circular clear buttons that reset place and route state without nesting inside label", async () => {
  const pickerSrc = await readFile(`${root}/components/google-route-picker.tsx`, "utf8");
  assert.match(pickerSrc, /const pickupInputId = useId\(\);/);
  assert.match(pickerSrc, /const dropoffInputId = useId\(\);/);
  assert.match(pickerSrc, /htmlFor=\{pickupInputId\}/);
  assert.match(pickerSrc, /id=\{pickupInputId\}/);
  assert.match(pickerSrc, /htmlFor=\{dropoffInputId\}/);
  assert.match(pickerSrc, /id=\{dropoffInputId\}/);
  assert.match(pickerSrc, /pickup\.length > 0 && \([\s\S]*aria-label="Clear pick-up location"/);
  assert.match(pickerSrc, /dropoff\.length > 0 && \([\s\S]*aria-label="Clear drop-off location"/);
  assert.match(pickerSrc, /const clearPickup = \(\) => \{[\s\S]*pickupPlaceIdRef\.current = "";[\s\S]*pickupLocationRef\.current = null;[\s\S]*onPickupPlaceChange\?\.\("", null\);[\s\S]*setRouteInfo\(null\);[\s\S]*onRouteChange\(null\);[\s\S]*onPickupChange\(""/);
  assert.match(pickerSrc, /const clearDropoff = \(\) => \{[\s\S]*dropoffPlaceIdRef\.current = "";[\s\S]*dropoffLocationRef\.current = null;[\s\S]*onDropoffPlaceChange\?\.\("", null\);[\s\S]*setRouteInfo\(null\);[\s\S]*onRouteChange\(null\);[\s\S]*onDropoffChange\(""/);
  assert.match(pickerSrc, /if \(!isCompactViewport\(\)\) \{\s*pickupRef\.current\?\.focus\(\);\s*\}/);
  assert.match(pickerSrc, /if \(!isCompactViewport\(\)\) \{\s*dropoffRef\.current\?\.focus\(\);\s*\}/);
  assert.match(pickerSrc, /aria-label="Clear search"/);
});

test("booking step removes Someone arrived here banner and /api/arrived fetch and uses bolder 2.5px vehicle card borders", async () => {
  const resultsSrc = await readFile(`${root}/components/booking-results-map.tsx`, "utf8");
  assert.doesNotMatch(resultsSrc, /\/api\/arrived/);
  assert.doesNotMatch(resultsSrc, /\barrived(?:For|Point|Key)?\b/);
  assert.doesNotMatch(resultsSrc, /bg-success-soft/);
  assert.match(
    resultsSrc,
    /props\.vehicles\.map\([\s\S]*?className=\{`w-full rounded-xl border-\[2\.5px\] px-3\.5 py-2\.5 text-left/,
  );
});

test("Step 1 keeps mobile itinerary and sticky bar unchanged while scoping Itinerary-above-map and Back + Next bar to desktop only", async () => {
  const resultsSrc = await readFile(`${root}/components/booking-results-map.tsx`, "utf8");
  const headerSrc = await readFile(`${root}/components/home/booking-step-header.tsx`, "utf8");

  assert.match(headerSrc, /hideItineraryBarOnDesktop\?: boolean;/);
  assert.match(headerSrc, /className=\{hideItineraryBarOnDesktop \? "py-1\.5 lg:hidden" : "py-1\.5 lg:px-6 lg:pt-3 lg:pb-1"\}/);

  assert.match(resultsSrc, /pb-28 lg:bg-\[#F2F3F5\] lg:pb-24/);
  assert.match(resultsSrc, /<BookingStepHeader[\s\S]*?hideItineraryBarOnDesktop=\{true\}/);
  assert.doesNotMatch(resultsSrc, /Your Booking/);
  assert.match(resultsSrc, /data-testid="booking-itinerary-timeline"/);
  assert.match(resultsSrc, />\s*Itinerary\s*</);
  assert.match(resultsSrc, />\s*Details\s*</);
  assert.match(resultsSrc, />\s*Change\s*</);
  assert.match(resultsSrc, />\s*Transport\s*</);
  assert.match(resultsSrc, /<strong[^>]*>Total<\/strong>[\s\S]*?incl\. VAT/);
  assert.match(resultsSrc, />\s*Price breakdown\s*</);

  // Mobile map block does NOT include itineraryCard; desktop aside places itineraryCard above RouteMapPanel
  assert.match(resultsSrc, /<div className="mb-2\.5 lg:hidden">\s*<RouteMapPanel/);
  assert.doesNotMatch(resultsSrc, /lg:hidden[\s\S]{0,80}\{itineraryCard\}/);
  assert.match(resultsSrc, /<aside className="hidden flex-col gap-4 lg:sticky lg:top-6 lg:flex"[^>]*>\s*\{itineraryCard\}[\s\S]*?<RouteMapPanel/);

  // Mobile sticky bar preserves original Open price details + CTA; desktop bar renders Back + Next: Passenger details
  assert.match(resultsSrc, /fixed inset-x-0 bottom-0 z-40 border-t border-\[#EAECEF\] bg-white[^"]*lg:hidden[\s\S]*?aria-label="Open price details"/);
  assert.match(resultsSrc, /fixed inset-x-0 bottom-0 z-40 hidden rounded-t-\[20px\][^"]*lg:block[\s\S]*?onClick=\{props\.onEdit\}[\s\S]*?<span>Back<\/span>[\s\S]*?onClick=\{props\.onContinue\}[\s\S]*?\{ctaLabel\}/);
  assert.match(resultsSrc, /const nextStepSubtitle = props\.nextStepLabel \?\? "Passenger details";/);
  assert.match(resultsSrc, /`Next: \$\{nextStepSubtitle\}`/);

  // SSR render verifies BookingStepHeader keeps collapsible strip for mobile (lg:hidden on desktop)
  const { BookingStepHeader } = await vite.ssrLoadModule("/components/home/booking-step-header.tsx");
  const desktopHiddenHeaderHtml = renderToStaticMarkup(
    createElement(BookingStepHeader, {
      title: "Select your ride",
      nextLabel: "Passenger details",
      stepNumber: 1,
      totalSteps: 3,
      onBack: () => {},
      pickup: "Bangkok city centre",
      dropoff: "Pattaya",
      date: "2026-12-30",
      time: "09:00",
      passengers: 2,
      luggage: 2,
      hideItineraryBarOnDesktop: true,
    }),
  );
  assert.match(desktopHiddenHeaderHtml, /Select your ride/);
  assert.match(desktopHiddenHeaderHtml, /class="py-1\.5 lg:hidden"/);
  assert.match(desktopHiddenHeaderHtml, /aria-expanded="false"/);

  const { BookingResultsMap } = await vite.ssrLoadModule("/components/booking-results-map.tsx");
  const resultsHtml = renderToStaticMarkup(
    createElement(BookingResultsMap, {
      pickup: "Bangkok city centre, Bangkok",
      dropoff: "Pattaya, Chon Buri",
      date: "2026-12-30",
      time: "09:00",
      passengers: 2,
      luggage: 2,
      vehicles: [{ id: "economy_sedan", name: "Economy sedan", tagline: "Private sedan", price: 1800, passengers: 3, bags: 2, fits: true }],
      selectedVehicle: "economy_sedan",
      quote: { distanceMeters: 147000, durationSeconds: 6300, pickup: { latitude: 13.75, longitude: 100.5 }, dropoff: { latitude: 12.92, longitude: 100.88 } },
      loading: false,
      error: "",
      checkoutReady: true,
      onSelectVehicle: () => {},
      onEdit: () => {},
      onContinue: () => {},
      onRetry: () => {},
    }),
  );
  const asideIdx = resultsHtml.indexOf("<aside");
  const itineraryIdx = resultsHtml.indexOf(">Itinerary<");
  const asideMapIdx = resultsHtml.indexOf("Route map from", asideIdx);
  assert.ok(asideIdx > 0 && itineraryIdx > asideIdx && asideMapIdx > itineraryIdx, "Itinerary card must render inside desktop aside before RouteMapPanel");
  assert.match(resultsHtml, /aria-label="Open price details"/);
  assert.match(resultsHtml, />Details</);
  assert.match(resultsHtml, />Change</);
  assert.match(resultsHtml, />Transport</);
  assert.match(resultsHtml, /incl\. VAT/);
  assert.match(resultsHtml, />Price breakdown</);
  assert.match(resultsHtml, />Back</);
  assert.match(resultsHtml, />Next: Passenger details</);
});

test("homepage hero H1 uses clean two-line English break without trailing period and trust bar pairs left cancellation shield with right Tripadvisor badge", async () => {
  const flowSrc = await readFile(`${root}/components/home/booking-flow.tsx`, "utf8");
  const enMessages = JSON.parse(await readFile(`${root}/messages/en.json`, "utf8"));
  const trustSrc = await readFile(`${root}/components/home/tripadvisor-reviews.tsx`, "utf8");

  assert.equal(enMessages["hero.title"], "Private transfers with English-speaking drivers in Thailand");
  assert.match(flowSrc, /md:max-w-\[960px\]/);
  assert.match(
    flowSrc,
    /Private transfers with English-speaking drivers\{" "\}\s*<br \/>\s*in Thailand/,
  );
  assert.match(flowSrc, /t\("hero\.title"\)/);

  assert.match(trustSrc, /aria-label="Waydidi Travel TripAdvisor reviews"/);
  assert.match(trustSrc, /-mt-\[calc\(10pt\+10px\)\] rounded-tl-\[calc\(10pt\+10px\)\] rounded-tr-\[calc\(10pt\+10px\)\]/);
  assert.match(trustSrc, /Cancel for free 24 hours before departure/);
  assert.match(trustSrc, /data-trust-cancel="true"[\s\S]*hidden md:inline-flex/);
  assert.match(trustSrc, /function ShieldCheckIcon\(\)/);
  assert.match(trustSrc, /fill="#15161C"/);
  assert.match(trustSrc, /stroke="#FFFFFF"/);
  assert.match(trustSrc, /md:flex-row md:items-center md:justify-between/);
  assert.match(trustSrc, /WAYDIDI_TRIPADVISOR_URL/);
  assert.doesNotMatch(trustSrc, /Trustpilot|5,314/);
});

test("GoogleRoutePicker and BookingFlow provide desktop From/To active pill highlight, floating popover dropdown, Thailand popular cities/airports, and custom route footer", async () => {
  const pickerSrc = await readFile(`${root}/components/google-route-picker.tsx`, "utf8");
  const flowSrc = await readFile(`${root}/components/home/booking-flow.tsx`, "utf8");

  assert.match(pickerSrc, /desktopDropdown\?: boolean;/);
  assert.match(pickerSrc, /onActiveFieldChange\?: \(field: "pickup" \| "dropoff" \| null\) => void;/);
  assert.match(pickerSrc, /const pickupAutocomplete = !desktopDropdownEnabled/);
  assert.match(pickerSrc, /const dropoffAutocomplete =\s*!desktopDropdownEnabled && dropoffRef\.current/);
  assert.match(pickerSrc, /const \[desktopHasTyped, setDesktopHasTyped\] = useState\(false\);/);
  assert.match(pickerSrc, /const desktopSearchActive = desktopHasTyped && desktopTrimmed\.length >= 2;/);
  assert.match(pickerSrc, /role=\{desktopDropdownEnabled \? "combobox" : undefined\}/);
  assert.match(pickerSrc, /aria-haspopup=\{desktopDropdownEnabled \? "listbox" : undefined\}/);
  assert.match(pickerSrc, /data-active-pill=\{pickupActiveDesktop \? "true" : undefined\}/);
  assert.match(pickerSrc, /data-active-pill=\{dropoffActiveDesktop \? "true" : undefined\}/);
  assert.match(pickerSrc, /data-testid="desktop-location-dropdown"/);
  assert.match(pickerSrc, /role="listbox"/);
  assert.match(pickerSrc, /rounded-\[24px\] border border-\[#E6E9EF\] bg-white/);
  assert.match(pickerSrc, /Chiang Mai/);
  assert.match(pickerSrc, /Chiang Rai/);
  assert.match(pickerSrc, /Bangkok Suvarnabhumi International Airport/);
  assert.match(pickerSrc, /Don Mueang International Airport \(DMK\)/);
  assert.match(pickerSrc, /Phuket International Airport \(HKT\)/);
  assert.match(pickerSrc, /Can&apos;t find it or need a round trip\?/);
  assert.match(pickerSrc, /Request a custom route/);

  assert.match(flowSrc, /const \[activeLocationField, setActiveLocationField\] = useState<"pickup" \| "dropoff" \| null>\(null\);/);
  assert.match(flowSrc, /activeLocationField \? "lg:bg-\[#F0F2F6\]" : "lg:bg-white"/);
  assert.match(flowSrc, /desktopDropdown=\{!compact\}/);
  assert.match(flowSrc, /onActiveFieldChange=\{!compact \? setActiveLocationField : undefined\}/);
});
