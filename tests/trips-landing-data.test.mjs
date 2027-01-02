import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));

const pureVite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true, hmr: false },
});

globalThis.__tripsServerMock = {
  packages: () => Promise.resolve([]),
  attractions: () => Promise.resolve([]),
  stops: () => Promise.resolve([]),
};

const serverVite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true, hmr: false },
  plugins: [
    {
      name: "trips-landing-server-mocks",
      enforce: "pre",
      resolveId(id, importer) {
        if (importer === "\0tl-stops") return null;
        const normalizedId = id.replaceAll("\\", "/");
        if (
          normalizedId === "@/lib/packages" ||
          normalizedId.endsWith("/lib/packages") ||
          normalizedId.endsWith("/lib/packages.ts")
        ) {
          return "\0tl-packages";
        }
        if (
          normalizedId === "@/lib/attractions" ||
          normalizedId.endsWith("/lib/attractions") ||
          normalizedId.endsWith("/lib/attractions.ts")
        ) {
          return "\0tl-attractions";
        }
        if (
          normalizedId === "@/lib/sightseeing-stops-public" ||
          normalizedId.endsWith("/lib/sightseeing-stops-public") ||
          normalizedId.endsWith("/lib/sightseeing-stops-public.ts")
        ) {
          return "\0tl-stops";
        }
      },
      load(id) {
        if (id === "\0tl-packages") {
          return "export async function listPackages(){ return globalThis.__tripsServerMock.packages(); }";
        }
        if (id === "\0tl-attractions") {
          return "export async function listAttractions(){ return globalThis.__tripsServerMock.attractions(); }";
        }
        if (id === "\0tl-stops") {
          const stopsModulePath = path.join(root, "lib", "sightseeing-stops-public.ts").replaceAll("\\", "/");
          return `import { CURATED_SIGHTSEEING_STOPS } from ${JSON.stringify(stopsModulePath)};
export { CURATED_SIGHTSEEING_STOPS };
export async function loadPublicSightseeingStops(){ return globalThis.__tripsServerMock.stops(); }`;
        }
      },
    },
  ],
});

after(async () => {
  await Promise.all([pureVite.close(), serverVite.close()]);
  delete globalThis.__tripsServerMock;
});

const { buildTripsLandingData, safeTripsImageUrl } = await pureVite.ssrLoadModule("/lib/trips-landing.ts");
const { FULL_REFUND_HOURS } = await pureVite.ssrLoadModule("/lib/refund-policy.ts");
const { destinations: publicDestinations } = await pureVite.ssrLoadModule("/lib/public-content.ts");
const { AIRPORT_GUIDES } = await pureVite.ssrLoadModule("/lib/seo-landing-data.ts");
const { CURATED_SIGHTSEEING_STOPS } = await pureVite.ssrLoadModule("/lib/sightseeing-stops-public.ts");
const { loadTripsLandingData } = await serverVite.ssrLoadModule("/lib/trips-landing-server.ts");

function isSafeRelativeHref(href) {
  if (typeof href !== "string") return false;
  if (!href.startsWith("/") || href.startsWith("//")) return false;
  if (/^(?:javascript|data|http|https):/i.test(href)) return false;
  if (href.includes("..")) return false;
  return true;
}

test("safeTripsImageUrl enforces strict CSP img-src allowlist and blocks unsafe or unapproved URLs", () => {
  const fallback = "/destinations/bangkok.webp";

  // Allowed local paths
  assert.equal(safeTripsImageUrl("/destinations/phuket.webp", fallback), "/destinations/phuket.webp");
  assert.equal(safeTripsImageUrl("/hero-home.webp", fallback), "/hero-home.webp");

  // Allowed HTTPS origins matching worker/index.ts CSP img-src
  for (const allowed of [
    "https://upload.wikimedia.org/wikipedia/commons/a/a9/Wat_Arun.jpg",
    "https://lh3.googleusercontent.com/p/AF1QipExample=w800",
    "https://maps.googleapis.com/maps/api/place/photo?maxwidth=800&photo_reference=abc",
    "https://maps.gstatic.com/mapfiles/place_api/icons/v1/png_71/generic_business-71.png",
    "https://tile.openstreetmap.org/10/798/472.png",
  ]) {
    assert.equal(safeTripsImageUrl(allowed, fallback), allowed, `Should allow CSP-safe image: ${allowed}`);
  }

  // Blocked schemes, protocol-relative URLs, traversal, credentials, and unapproved CDNs (incl. GetYourGuide)
  for (const blocked of [
    "",
    null,
    undefined,
    "javascript:alert(1)",
    "data:image/svg+xml;base64,PHN2Zz4=",
    "blob:https://waydidi.com/1234",
    "http://upload.wikimedia.org/wikipedia/commons/a/a9/Wat_Arun.jpg",
    "//evil.com/x.jpg",
    "https://cdn.getyourguide.com/img/tour/1234.jpeg",
    "https://images.cdn.getyourguide.com/img/location/5678.jpeg",
    "https://example.com/photo.jpg",
    "https://googleusercontent.com/no-subdomain.jpg",
    "https://user:pass@upload.wikimedia.org/a.jpg",
    "/destinations/../secret.webp",
  ]) {
    assert.equal(safeTripsImageUrl(blocked, fallback), fallback, `Must reject unsafe image URL: ${String(blocked)}`);
  }
});

test("empty D1 packages still returns populated truthful Thailand landing data with zero countries directory", () => {
  const data = buildTripsLandingData({ packages: [], attractions: [] });

  assert.equal(data.publishedPackageCount, 0);
  assert.equal(data.destinations.length, 12);
  assert.ok(data.attractions.length >= 8);
  assert.ok(data.guidebookTrips.length >= 8);
  assert.ok(data.adventureTrips.length >= 8);
  assert.equal(data.whyBook.length, 3);

  // Pillar 3 must reflect FULL_REFUND_HOURS (48 hours), never outdated 24 hours
  assert.equal(FULL_REFUND_HOURS, 48);
  assert.ok(
    data.whyBook.some((p) => p.description.includes(`${FULL_REFUND_HOURS} hours`)),
    "Why-book cancellation pillar must reference FULL_REFUND_HOURS (48 hours)",
  );
  assert.equal(
    data.whyBook.some((p) => p.description.includes("24 hours")),
    false,
    "Why-book copy must not state 24 hours",
  );

  // Directory must contain ONLY attractions, destinations, categories — explicitly NO countries key
  assert.deepEqual(Object.keys(data.directory).sort(), ["attractions", "categories", "destinations"]);
  assert.equal("countries" in data.directory, false);
  assert.ok(data.directory.attractions.length >= 18 && data.directory.attractions.length <= 24);
  assert.equal(data.directory.destinations.length, 18);
  assert.ok(data.directory.categories.length >= 18);

  // Every destination card image must be a verified local /destinations/*.webp file that exists on disk
  for (const dest of data.destinations) {
    assert.match(dest.image, /^\/destinations\/[a-z0-9-]+\.webp$/);
    assert.equal(existsSync(path.join(root, "public", dest.image.replace(/^\//, ""))), true, `Missing asset: ${dest.image}`);
  }

  // Zero GetYourGuide branding, zero fabricated ratings, zero fake scarcity, zero fake activity counts
  const serialized = JSON.stringify(data);
  assert.doesNotMatch(serialized, /getyourguide/i);
  assert.doesNotMatch(serialized, /likely to sell out/i);
  assert.doesNotMatch(serialized, /\b4\.[789]\s*\(/);
  assert.doesNotMatch(serialized, /\b\d+\s+(?:tours|activities)\b/i);
});

test("unpublished and hidden attractions are strictly excluded and staff fields never leak", () => {
  const data = buildTripsLandingData({
    packages: [],
    attractions: [
      {
        id: "draft-1",
        seedKey: "draft-temple",
        name: "Unpublished Draft Temple",
        customerName: "Draft Temple",
        area: "Bangkok",
        category: "temple",
        shortLine: "Draft note",
        durationMin: 60,
        coverImage: "https://lh3.googleusercontent.com/p/draft-photo.jpg",
        published: false,
        status: "active",
        internalNotes: "SECRET_DRAFT_INTERNAL_NOTE",
        supplierId: "SUP-DRAFT-99",
        phone: "+66899990001",
      },
      {
        id: "hidden-1",
        seedKey: "hidden-spot",
        name: "Hidden Staff Place",
        customerName: "Hidden Place",
        area: "Phuket",
        category: "sight",
        shortLine: "Hidden",
        durationMin: 45,
        coverImage: "https://upload.wikimedia.org/wikipedia/commons/hidden.jpg",
        published: true,
        status: "hidden",
        internalNotes: "SECRET_HIDDEN_NOTE",
        supplierId: "SUP-HIDDEN-77",
      },
      {
        // Duplicate seedKey with curated Maeklong stop -> must deduplicate cleanly
        id: "dup-maeklong",
        seedKey: "bkk-maeklong-railway",
        name: "Maeklong Duplicate",
        customerName: "Maeklong Duplicate",
        area: "Ratchaburi",
        category: "market",
        shortLine: "Duplicate",
        durationMin: 60,
        coverImage: "https://lh3.googleusercontent.com/p/maeklong-dup.jpg",
        published: true,
        status: "active",
      },
      {
        // Published active attraction with unsafe GYG CDN image -> excluded from photo carousel
        id: "unsafe-img",
        seedKey: "unsafe-img-spot",
        name: "Unsafe Image Attraction",
        customerName: null,
        area: "Krabi",
        category: "viewpoint",
        shortLine: "Viewpoint",
        durationMin: 45,
        coverImage: "https://cdn.getyourguide.com/img/tour/evil.jpg",
        published: true,
        status: "active",
      },
      {
        // Valid published active attraction with safe Wikimedia coverImage + sensitive staff fields
        id: "pub-1",
        seedKey: "bkk-wat-arun-live",
        name: "Wat Arun Internal",
        customerName: "Wat Arun Riverside",
        area: "Bangkok",
        category: "temple",
        shortLine: "Riverside temple of dawn",
        durationMin: 60,
        coverImage: "https://upload.wikimedia.org/wikipedia/commons/watarun.jpg",
        published: true,
        status: "active",
        internalNotes: "SECRET_PUBLISHED_STAFF_NOTE",
        supplierId: "SUP-LIVE-42",
        phone: "+66899990002",
        verifiedBy: "staff@waydidi.internal",
      },
    ],
  });

  const serialized = JSON.stringify(data);
  assert.equal(serialized.includes("Unpublished Draft Temple"), false);
  assert.equal(serialized.includes("Draft Temple"), false);
  assert.equal(serialized.includes("Hidden Staff Place"), false);
  assert.equal(serialized.includes("Hidden Place"), false);
  assert.equal(serialized.includes("Maeklong Duplicate"), false);
  assert.equal(serialized.includes("SECRET_DRAFT_INTERNAL_NOTE"), false);
  assert.equal(serialized.includes("SECRET_HIDDEN_NOTE"), false);
  assert.equal(serialized.includes("SECRET_PUBLISHED_STAFF_NOTE"), false);
  assert.equal(serialized.includes("SUP-DRAFT-99"), false);
  assert.equal(serialized.includes("SUP-HIDDEN-77"), false);
  assert.equal(serialized.includes("SUP-LIVE-42"), false);
  assert.equal(serialized.includes("+66899990001"), false);
  assert.equal(serialized.includes("+66899990002"), false);
  assert.equal(serialized.includes("staff@waydidi.internal"), false);
  assert.equal(serialized.includes("cdn.getyourguide.com"), false);

  const liveAttraction = data.attractions.find((a) => a.name === "Wat Arun Riverside");
  assert.ok(liveAttraction, "Published active attraction with safe coverImage must be included");
  assert.equal(liveAttraction.subtitle, "Bangkok · Temple");
  assert.equal(liveAttraction.image, "https://upload.wikimedia.org/wikipedia/commons/watarun.jpg");
  assert.equal(data.attractions.some((a) => a.name === "Unsafe Image Attraction"), false);
});

test("live published D1 packages lead guidebookTrips and adventureTrips with real prices and /trips/[slug] hrefs", () => {
  const data = buildTripsLandingData({
    packages: [
      {
        id: "p1",
        slug: "bangkok-evening-temples",
        city: "bangkok",
        name: "Bangkok Evening Temples & Yaowarat Private Loop",
        kind: "evening",
        summary: "Private evening temple and street-food car tour.",
        highlights: ["Wat Arun", "Yaowarat Chinatown"],
        coverImage: "https://lh3.googleusercontent.com/p/bkk-evening.jpg",
        prices: { economy_sedan: 2400, comfort_suv: 3100 },
        published: true,
      },
      {
        id: "p2",
        slug: "ayutthaya-unesco-full-day",
        city: "ayutthaya",
        name: "Ayutthaya UNESCO Temples & River Lunch",
        kind: "full_day",
        summary: "Full-day private tour from Bangkok.",
        highlights: ["Wat Chaiwatthanaram", "Bang Pa-In Royal Palace"],
        coverImage: "https://cdn.getyourguide.com/blocked.jpg", // must fall back to local /destinations/ayutthaya.webp
        prices: { economy_sedan: 3500, premium_minivan: 4600 },
        published: true,
      },
      {
        id: "p3",
        slug: "draft-unlisted-trip",
        city: "phuket",
        name: "Draft Secret Phuket Package",
        kind: "full_day",
        prices: { economy_sedan: 1900 },
        published: false,
      },
    ],
  });

  assert.equal(data.publishedPackageCount, 2);
  assert.equal(JSON.stringify(data).includes("Draft Secret Phuket Package"), false);

  // Evening package leads guidebookTrips as Waydidi Private Original
  assert.equal(data.guidebookTrips[0].href, "/trips/bangkok-evening-temples");
  assert.equal(data.guidebookTrips[0].fromPriceThb, 2400);
  assert.equal(data.guidebookTrips[0].isOriginal, true);
  assert.equal(data.guidebookTrips[0].image, "https://lh3.googleusercontent.com/p/bkk-evening.jpg");

  // Full-day package leads adventureTrips with Full-day trip badge and CSP-safe fallback image
  assert.equal(data.adventureTrips[0].href, "/trips/ayutthaya-unesco-full-day");
  assert.equal(data.adventureTrips[0].fromPriceThb, 3500);
  assert.equal(data.adventureTrips[0].badge, "Full-day trip");
  assert.equal(data.adventureTrips[0].image, "/destinations/ayutthaya.webp");

  // Directory destination meta reflects live package count when present
  const dirBkk = data.directory.destinations.find((d) => d.name === "Bangkok");
  assert.equal(dirBkk?.meta, "1 private trip");
  const dirAyu = data.directory.destinations.find((d) => d.name === "Ayutthaya");
  assert.equal(dirAyu?.meta, "1 private trip");
});

test("every generated href across all sections is a safe relative internal path resolving to real Waydidi routes", () => {
  const data = buildTripsLandingData({
    packages: [
      {
        slug: "phuket-island-viewpoints",
        city: "phuket",
        name: "Phuket Viewpoints & Old Town",
        kind: "full_day",
        prices: { economy_sedan: 2900 },
        published: true,
      },
    ],
  });

  const allHrefs = [
    ...data.destinations.map((d) => d.href),
    ...data.attractions.map((a) => a.href),
    ...data.guidebookTrips.map((c) => c.href),
    ...data.adventureTrips.map((c) => c.href),
    ...data.directory.attractions.map((i) => i.href),
    ...data.directory.destinations.map((i) => i.href),
    ...data.directory.categories.map((c) => c.href),
    ...data.searchIndex.map((s) => s.href),
  ];

  const validDestSlugs = new Set(publicDestinations.map((d) => d.slug));
  const validAirportSlugs = new Set(AIRPORT_GUIDES.map((a) => a.slug));
  const validStopSlugs = new Set(CURATED_SIGHTSEEING_STOPS.map((s) => s.slug));

  assert.ok(allHrefs.length > 50);
  for (const href of allHrefs) {
    assert.equal(isSafeRelativeHref(href), true, `Unsafe href generated: ${href}`);
    const pathname = href.split(/[?#]/)[0];
    if (pathname.startsWith("/destinations/")) {
      const slug = pathname.slice("/destinations/".length);
      assert.equal(validDestSlugs.has(slug), true, `Unknown destination slug in href: ${href}`);
    } else if (pathname.startsWith("/airports/")) {
      const slug = pathname.slice("/airports/".length);
      assert.equal(validAirportSlugs.has(slug), true, `Unknown airport slug in href: ${href}`);
    } else if (pathname.startsWith("/stops/")) {
      const slug = pathname.slice("/stops/".length);
      assert.equal(validStopSlugs.has(slug), true, `Unknown stop slug in href: ${href}`);
    }
  }
});

test("loadTripsLandingData strips unpublished drafts/staff fields and fails soft when D1 rejects", async () => {
  // 1. Live loader filters unpublished & hidden rows and strips sensitive fields
  globalThis.__tripsServerMock = {
    packages: async () => [
      {
        id: "pkg-live",
        slug: "bangkok-royal-half-day",
        city: "bangkok",
        templateId: "tpl-secret-1",
        name: "Bangkok Royal Half Day",
        kind: "half_day",
        summary: "Private car around royal Bangkok.",
        highlights: ["Grand Palace"],
        included: ["Private car"],
        excluded: [],
        startTimes: ["08:30"],
        coverImage: "/destinations/bangkok.webp",
        prices: { economy_sedan: 2200 },
        minNoticeHours: 24,
        published: true,
        sortOrder: 0,
      },
    ],
    attractions: async () => [
      {
        id: "attr-draft",
        seedKey: "starter-unverified",
        name: "Starter Draft Attraction",
        customerName: null,
        area: "Bangkok",
        category: "temple",
        shortLine: "Unverified",
        durationMin: 60,
        coverImage: "https://lh3.googleusercontent.com/p/unverified.jpg",
        internalNotes: "Starter entry — check opening hours before publishing",
        supplierId: "sup-secret",
        phone: "+66800000000",
        published: false,
        status: "active",
      },
    ],
    stops: async () => [...CURATED_SIGHTSEEING_STOPS],
  };

  const liveData = await loadTripsLandingData();
  assert.equal(liveData.publishedPackageCount, 1);
  assert.equal(liveData.guidebookTrips[0].href, "/trips/bangkok-royal-half-day");
  const liveJson = JSON.stringify(liveData);
  assert.equal(liveJson.includes("Starter Draft Attraction"), false);
  assert.equal(liveJson.includes("Starter entry"), false);
  assert.equal(liveJson.includes("sup-secret"), false);
  assert.equal(liveJson.includes("tpl-secret-1"), false);

  // 2. Fail-soft when every D1 loader throws
  globalThis.__tripsServerMock = {
    packages: async () => { throw new Error("D1 unavailable"); },
    attractions: async () => { throw new Error("D1 unavailable"); },
    stops: async () => { throw new Error("D1 unavailable"); },
  };
  const fallbackData = await loadTripsLandingData();
  assert.equal(fallbackData.publishedPackageCount, 0);
  assert.equal(fallbackData.destinations.length, 12);
  assert.ok(fallbackData.attractions.length >= 8);
  assert.ok(fallbackData.guidebookTrips.length >= 8);
  assert.ok(fallbackData.adventureTrips.length >= 8);
});

test("module boundaries stay clean: pure builder has zero server/D1 imports and server loader reads zero cookies", async () => {
  const pureSrc = await readFile(path.join(root, "lib", "trips-landing.ts"), "utf8");
  const serverSrc = await readFile(path.join(root, "lib", "trips-landing-server.ts"), "utf8");

  assert.doesNotMatch(pureSrc, /(?:from|import\s*\()\s*["'](?:cloudflare:workers|@\/db|@\/lib\/packages|@\/lib\/attractions|next\/headers)["']/);
  assert.doesNotMatch(serverSrc, /(?:from|import\s*\()\s*["']next\/headers["']|\bcookies\s*\(/);
});
