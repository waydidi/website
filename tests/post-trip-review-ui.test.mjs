import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true, hmr: false },
  plugins: [
    {
      name: "post-trip-ui-test-stubs",
      enforce: "pre",
      resolveId(id) {
        if (id === "next/link") return "\0stub-next-link";
        if (id === "next/image") return "\0stub-next-image";
      },
      load(id) {
        if (id === "\0stub-next-link") {
          return `import React from "react";
export default function Link({ href, children, ...rest }) {
  return React.createElement("a", { href: typeof href === "string" ? href : String(href), ...rest }, children);
}`;
        }
        if (id === "\0stub-next-image") {
          return `import React from "react";
export default function Image({ src, alt = "", ...rest }) {
  return React.createElement("img", { src, alt, ...rest });
}`;
        }
      },
    },
  ],
});

after(async () => {
  await vite.close();
});

const { ReviewSubmitForm } = await vite.ssrLoadModule(
  "/components/reviews/review-submit-form.tsx",
);
const { PostTripLoopCard } = await vite.ssrLoadModule(
  "/components/admin-settings/post-trip-loop-card.tsx",
);

function makeBookingPreview({ rating, postReview }) {
  return {
    reference: "WD-PT-5001",
    pickup: "Suvarnabhumi Airport (BKK)",
    dropoff: "Hilton Pattaya",
    pickupDate: "2026-12-28",
    routeSlug: "bkk-airport-to-pattaya",
    routeLabel: "Suvarnabhumi Airport (BKK) to Pattaya",
    vehicleName: "Comfort Sedan",
    driverFirstName: "Somchai",
    alreadyReviewed: true,
    existingReview: {
      id: "rev_1",
      rating,
      comment: rating >= 4 ? "Smooth airport pickup and spotless car." : "Driver was late to the gate.",
      createdAt: "2026-12-28T10:00:00.000Z",
    },
    postReview,
  };
}

test("1. 4-5 star post-review view renders Google CTA when configured, TripAdvisor CTA, copyable code, wa.me share, and tip card", () => {
  const html = renderToStaticMarkup(
    React.createElement(ReviewSubmitForm, {
      bookingReference: "WD-PT-5001",
      initialBooking: makeBookingPreview({
        rating: 5,
        postReview: {
          referralCode: "RIDEAB12CD34",
          referralKind: "guest_share",
          discountThb: 100,
          minFareThb: 500,
          expiresAt: "2027-06-28T00:00:00.000Z",
          googleReviewUrl: "https://g.page/r/waydidi-test/review",
          tripadvisorUrl: "https://www.tripadvisor.com/Attraction_Review-waydidi",
          whatsappSupportUrl: "https://wa.me/66632064884",
        },
      }),
    }),
  );

  assert.match(html, /data-post-review-branch="advocacy"/);
  assert.match(
    html,
    /href="https:\/\/g\.page\/r\/waydidi-test\/review"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/,
  );
  assert.match(html, /Review us on Google/);
  assert.match(
    html,
    /href="https:\/\/www\.tripadvisor\.com\/Attraction_Review-waydidi"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/,
  );
  assert.match(html, /Review us on TripAdvisor/);
  assert.match(html, /data-referral-code="RIDEAB12CD34"/);
  assert.match(html, /Copy code/);
  assert.match(html, /off your next Waydidi ride or share with up to 4 friends/);
  assert.match(
    html,
    /href="https:\/\/wa\.me\/\?text=[^"]*RIDEAB12CD34[^"]*"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/,
  );
  assert.match(html, /Share on WhatsApp/);
  assert.match(html, /Send a cashless tip to your driver/);
  assert.doesNotMatch(html, /we&#x27;re sorry your ride fell short/);
});

test("2. 4-5 star post-review view omits Google CTA when googleReviewUrl is null or non-https and renders member_friend terms", () => {
  const htmlNull = renderToStaticMarkup(
    React.createElement(ReviewSubmitForm, {
      bookingReference: "WD-PT-5001",
      initialBooking: makeBookingPreview({
        rating: 4,
        postReview: {
          referralCode: "FRIEND9988",
          referralKind: "member_friend",
          discountThb: 100,
          minFareThb: 500,
          expiresAt: null,
          googleReviewUrl: null,
          tripadvisorUrl: "https://www.tripadvisor.com/Attraction_Review-waydidi",
          whatsappSupportUrl: "https://wa.me/66632064884",
        },
      }),
    }),
  );

  assert.doesNotMatch(htmlNull, /Review us on Google/);
  assert.match(htmlNull, /Review us on TripAdvisor/);
  assert.match(htmlNull, /data-referral-code="FRIEND9988"/);
  assert.match(htmlNull, /off their first ride \(min ฿500\)\. You earn a ฿100 thank-you coupon after they ride\./);
  assert.match(htmlNull, /Share on WhatsApp/);
  assert.match(htmlNull, /Send a cashless tip to your driver/);

  // Defense-in-depth: reject javascript: URLs even if passed in payload
  const htmlUnsafe = renderToStaticMarkup(
    React.createElement(ReviewSubmitForm, {
      bookingReference: "WD-PT-5001",
      initialBooking: makeBookingPreview({
        rating: 5,
        postReview: {
          referralCode: null,
          referralKind: null,
          discountThb: 100,
          minFareThb: 500,
          expiresAt: null,
          googleReviewUrl: "javascript:alert(1)",
          tripadvisorUrl: "https://www.tripadvisor.com/Attraction_Review-waydidi",
          whatsappSupportUrl: "https://wa.me/66632064884",
        },
      }),
    }),
  );

  assert.doesNotMatch(htmlUnsafe, /javascript:/);
  assert.doesNotMatch(htmlUnsafe, /Review us on Google/);
  assert.doesNotMatch(htmlUnsafe, /Share &amp; Save/);
});

test("3. 1-3 star post-review view renders apology + WhatsApp support recovery CTA and omits Google, TripAdvisor, referral, and tip cards", () => {
  for (const lowRating of [1, 2, 3]) {
    const html = renderToStaticMarkup(
      React.createElement(ReviewSubmitForm, {
        bookingReference: "WD-PT-5001",
        initialBooking: makeBookingPreview({
          rating: lowRating,
          postReview: {
            // Even if backend payload ever included advocacy fields, UI must suppress them on 1-3 stars
            referralCode: "RIDESHOULDHIDE",
            referralKind: "guest_share",
            discountThb: 100,
            minFareThb: 500,
            expiresAt: "2027-06-28T00:00:00.000Z",
            googleReviewUrl: "https://g.page/r/waydidi-test/review",
            tripadvisorUrl: "https://www.tripadvisor.com/Attraction_Review-waydidi",
            whatsappSupportUrl: "https://wa.me/66632064884",
          },
        }),
      }),
    );

    assert.match(html, /data-post-review-branch="recovery"/, `rating ${lowRating}`);
    assert.match(html, /we&#x27;re sorry your ride fell short/, `rating ${lowRating}`);
    assert.match(html, /sent directly to our founder and operations team/, `rating ${lowRating}`);
    assert.match(
      html,
      /href="https:\/\/wa\.me\/66632064884\?text=[^"]*WD-PT-5001[^"]*"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/,
      `rating ${lowRating}`,
    );
    assert.match(html, /Message Waydidi Support on WhatsApp/, `rating ${lowRating}`);

    // Strict exclusions for 1-3 stars
    assert.doesNotMatch(html, /Review us on Google/, `rating ${lowRating}`);
    assert.doesNotMatch(html, /Review us on TripAdvisor/, `rating ${lowRating}`);
    assert.doesNotMatch(html, /RIDESHOULDHIDE/, `rating ${lowRating}`);
    assert.doesNotMatch(html, /Share &amp; Save/, `rating ${lowRating}`);
    assert.doesNotMatch(html, /Share on WhatsApp/, `rating ${lowRating}`);
    assert.doesNotMatch(html, /Send a cashless tip to your driver/, `rating ${lowRating}`);
  }
});

test("4. PostTripLoopCard mounts on /admin/settings, reflects TripAdvisor-direct flow, never returns null, and enforces owner/error/sandboxed-preview contracts", async () => {
  const html = renderToStaticMarkup(React.createElement(PostTripLoopCard, { id: "post-trip-loop" }));
  assert.ok(html.length > 0, "PostTripLoopCard SSR output must be non-empty");
  assert.match(html, /id="post-trip-loop"/);
  assert.match(html, /Auto post-trip review &amp; referral loop/);
  assert.match(html, /2 hours after their trip ends/);
  assert.match(html, /leave a review on TripAdvisor/);
  assert.doesNotMatch(html, /signed review link/);
  assert.doesNotMatch(html, /4–5★ riders see Google\/TripAdvisor/);
  assert.match(html, /Loading…/);

  const settingsSrc = await readFile(`${root}/app/admin/settings/page.tsx`, "utf8");
  const cardSrc = await readFile(
    `${root}/components/admin-settings/post-trip-loop-card.tsx`,
    "utf8",
  );
  const submitPageSrc = await readFile(
    `${root}/app/reviews/submit/[reference]/page.tsx`,
    "utf8",
  );

  // Settings mount directly below MaintenanceToggle + Google Review URL checklist
  assert.match(settingsSrc, /<MaintenanceToggle \/>\s*<PostTripLoopCard id="post-trip-loop" \/>/);
  assert.match(settingsSrc, /Google Review URL/);
  assert.match(settingsSrc, /GOOGLE_BUSINESS_REVIEW_URL/);

  // Card never disappears; handles owner_only, failed retry, TripAdvisor-direct confirm ON, email-only readiness, KPIs, and sandboxed preview
  assert.doesNotMatch(cardSrc, /return null/);
  assert.doesNotMatch(cardSrc, /dangerouslySetInnerHTML/);
  assert.match(cardSrc, /<iframe[\s\S]*sandbox=""[\s\S]*srcDoc=\{preview\.htmlPreview\}/);
  assert.match(cardSrc, /TripAdvisor: \{preview\.reviewPath\}/);
  assert.match(
    cardSrc,
    /Auto-send TripAdvisor review & referral emails 2 hours after completed trips \(last 72h lookback max\)\?/,
  );
  assert.doesNotMatch(cardSrc, /signed review link/);
  assert.doesNotMatch(cardSrc, /4–5★ riders see Google\/TripAdvisor/);
  assert.doesNotMatch(cardSrc, /"Review secret"/);
  assert.match(
    cardSrc,
    /const missingRequired = Boolean\(state && !state\.readiness\.emailConfigured\);/,
  );
  assert.match(
    cardSrc,
    /Automated sending stays safely paused until Resend email is configured\./,
  );
  assert.match(cardSrc, /"Email \(Resend\)"/);
  assert.match(cardSrc, /"TripAdvisor link"/);
  assert.match(cardSrc, /state\.readiness\.tripadvisorConfigured \?\? true/);
  assert.match(cardSrc, /Only the owner can view or change the post-trip review &amp; referral loop\./);
  assert.match(cardSrc, /Couldn&apos;t load the post-trip review &amp; referral loop\./);
  assert.match(cardSrc, /Try again/);
  assert.match(cardSrc, /\/api\/admin\/settings\/post-trip-followup/);
  assert.match(cardSrc, /action:\s*"toggle"/);
  assert.match(cardSrc, /action:\s*"preview"/);
  assert.match(cardSrc, /action:\s*"send_now"/);

  // Review submit SSR page safely passes postReview without leaking extra fields
  assert.match(submitPageSrc, /postReview:\s*p\.postReview/);
});
