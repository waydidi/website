import type { BlogPost } from "@/lib/blog-posts";
import { SUPPORT_EMAIL, WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import { HOURLY_AREAS } from "@/lib/hourly-areas-data";
import { HOURLY_MAX_HOURS, HOURLY_MIN_HOURS, HOURLY_VEHICLES } from "@/lib/hourly-policy";
import type { LiveHourlyArea, LiveTransferArea } from "@/lib/live-pricing-catalog";
import { toolDefinitions } from "@/lib/mcp/schemas";
import { GENERAL_REFUND_TIERS } from "@/lib/refund-policy";
import { AIRPORT_GUIDES } from "@/lib/seo-landing-data";
import { SITE_URL } from "@/lib/site";
import { VEHICLES, type VehicleId } from "@/lib/vehicles";
import { AIRPORT_FREE_WAIT_MINUTES, STANDARD_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

export const DBD_REGISTRATION_NO = "16912020130";

export const LLMS_HEADERS = {
  "Content-Type": "text/plain; charset=utf-8",
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "public, max-age=300, s-maxage=1800",
} as const;

export type LlmsPostSummary = Pick<BlogPost, "slug" | "title" | "excerpt" | "date">;

export type LlmsRenderInput = {
  transferAreas: LiveTransferArea[];
  hourlyAreas: LiveHourlyArea[];
  mcpPublic: boolean;
  /** Published guide summaries (never full post bodies). Rendered by the summary file only. */
  posts?: LlmsPostSummary[];
};

export type LlmsFullRenderInput = LlmsRenderInput & {
  posts: LlmsPostSummary[];
};

const VEHICLE_ORDER = Object.keys(VEHICLES) as VehicleId[];
const FLAGSHIP_GUIDE_LIMIT = 8;
const HOURLY_AREA_NAMES = new Map(HOURLY_AREAS.map((area) => [area.slug, area.name]));

function formatThb(amount: number): string {
  return `THB ${Math.round(amount).toLocaleString("en-US")}`;
}

function hourlyCityName(slug: string): string {
  const known = HOURLY_AREA_NAMES.get(slug);
  if (known) return known;
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}

function escapeCell(value: string): string {
  return value.replaceAll("|", "\\|").replace(/\s+/g, " ").trim();
}

function renderOverviewBlock(): string[] {
  return [
    "# Waydidi Travel",
    "",
    `> Private airport transfers, intercity private cars, and hourly cars with professional local drivers across Thailand. Registered in Thailand (DBD Registration No. ${DBD_REGISTRATION_NO}). Fixed upfront fares in Thai baht (THB); other currency displays are indicative.`,
    "",
    "## Key Pages",
    `- Book & live quotes: ${SITE_URL}/`,
    `- Private transfer routes: ${SITE_URL}/transfers`,
    `- Hourly private driver: ${SITE_URL}/hourly-driver`,
    `- Airport transfers: ${SITE_URL}/airport-transfer`,
    `- Thailand destinations: ${SITE_URL}/destinations`,
    `- Fleet & luggage guide: ${SITE_URL}/fleet`,
    `- Travel guides: ${SITE_URL}/blog`,
    `- FAQ: ${SITE_URL}/faq`,
    `- Refund & cancellation policy: ${SITE_URL}/refund-policy`,
    `- Terms of service: ${SITE_URL}/terms`,
    `- Privacy & Thailand PDPA: ${SITE_URL}/privacy`,
    `- Contact: ${SITE_URL}/contact (Email: ${SUPPORT_EMAIL} | WhatsApp: ${WHATSAPP}, ${WHATSAPP_URL})`,
    `- Full catalog & per-vehicle fare tables: ${SITE_URL}/llms-full.txt`,
    "",
    "## Fleet Capacities",
    ...VEHICLE_ORDER.map((id) => {
      const v = VEHICLES[id];
      const suffix = id === "comfort_bmw" ? " (private transfers only; not offered for hourly bookings)" : "";
      return `- ${v.name}: up to ${v.passengers} passengers, ${v.bags} large suitcases plus carry-on${suffix}`;
    }),
    "",
    "## Payment Methods",
    "- Wise (international bank transfer to Waydidi's Thai bank account)",
    "- Revolut (international bank transfer to Waydidi's Thai bank account)",
    "- Thai bank transfer / PromptPay",
    "- Pay in cash (THB to the driver where eligible at checkout)",
    "",
    "## Waiting & Cancellation Policies",
    `- Airport pickups: ${AIRPORT_FREE_WAIT_MINUTES} minutes free waiting after actual flight landing (flight tracking included).`,
    `- Hotel, pier, and address pickups: ${STANDARD_FREE_WAIT_MINUTES} minutes free waiting from scheduled pickup time.`,
    ...GENERAL_REFUND_TIERS.map((tier) =>
      tier.percent === 100
        ? `- Cancellation (${tier.label}): Full refund (100%).`
        : tier.percent > 0
          ? `- Cancellation (${tier.label}): ${tier.percent}% refund.`
          : `- Cancellation (${tier.label}) or no-show: Non-refundable (0%).`,
    ),
  ];
}

function renderAirportGuidesSection(): string[] {
  return [
    "",
    "## Thailand Airport Transfer Guides",
    `- [Thailand airport transfers overview](${SITE_URL}/airports)`,
    ...AIRPORT_GUIDES.map((airport) => `- [${airport.name} (${airport.iata}) transfer guide](${SITE_URL}/airports/${airport.slug}): meeting point ${airport.meetingGateBadge}`),
  ];
}

function renderMcpSection(): string[] {
  const toolNames = toolDefinitions.map((tool) => tool.name).join(", ");
  return [
    "",
    "## Public Read-Only MCP",
    `- Endpoint: ${SITE_URL}/mcp (POST; stateless JSON responses; no authentication or SSE)`,
    `- Discovery card: ${SITE_URL}/.well-known/mcp.json`,
    `- Tools: ${toolNames}`,
    "- Scope: Read-only quotes and pre-filled website booking links. MCP tools never reserve, pay, or create bookings. Do not send customer names, contact details, or payment information to MCP.",
    "- Scheduling window: Quotes require a pickup at least 3 hours ahead, within 2 years, on a 15-minute slot (Asia/Bangkok). Final availability and price are confirmed on the website.",
  ];
}

export function renderLlmsTxt(input: LlmsRenderInput): string {
  const lines = renderOverviewBlock();

  lines.push("", "## Live Private Transfer Areas (Starting Fixed Fares)");
  if (input.transferAreas.length > 0) {
    for (const area of input.transferAreas) {
      lines.push(`- ${area.name}: from ${formatThb(area.minPriceThb)}`);
    }
  } else {
    lines.push(`- Live transfer fares are quoted directly at ${SITE_URL}/ by exact pickup and drop-off address.`);
  }

  lines.push("", `## Active Hourly Driver Cities (${HOURLY_MIN_HOURS}-Hour Minimum, up to ${HOURLY_MAX_HOURS} Hours)`);
  if (input.hourlyAreas.length > 0) {
    for (const area of input.hourlyAreas) {
      const minTotal = area.minHourlyRateThb * HOURLY_MIN_HOURS;
      lines.push(
        `- ${hourlyCityName(area.slug)}: from ${formatThb(area.minHourlyRateThb)}/hour (${HOURLY_MIN_HOURS}-hour minimum from ${formatThb(minTotal)})`,
      );
    }
  } else {
    lines.push(`- Live hourly driver rates (${HOURLY_MIN_HOURS}-hour minimum) are quoted directly at ${SITE_URL}/hourly-driver.`);
  }

  lines.push(...renderAirportGuidesSection());

  if (input.posts && input.posts.length > 0) {
    lines.push("", "## Flagship Thailand Transfer Guides");
    for (const post of input.posts.slice(0, FLAGSHIP_GUIDE_LIMIT)) {
      lines.push(`- [${post.title}](${SITE_URL}/blog/${post.slug})`);
    }
  }

  if (input.mcpPublic) {
    lines.push(...renderMcpSection());
  }

  lines.push("");
  return lines.join("\n");
}

export function renderLlmsFullTxt(input: LlmsFullRenderInput): string {
  const lines = renderOverviewBlock();

  lines.push("", "## Full Private Transfer Fare Table (Live THB Base Fares by Vehicle)");
  if (input.transferAreas.length > 0) {
    const headerCols = ["Transfer Area", "Starting Fare", ...VEHICLE_ORDER.map((id) => VEHICLES[id].name)];
    lines.push(`| ${headerCols.join(" | ")} |`);
    lines.push(`| ${headerCols.map(() => "---").join(" | ")} |`);
    for (const area of input.transferAreas) {
      const cells = [
        escapeCell(area.name),
        formatThb(area.minPriceThb),
        ...VEHICLE_ORDER.map((id) => {
          const fare = area.vehicleBaseThb[id];
          return typeof fare === "number" && Number.isFinite(fare) && fare > 0 ? formatThb(fare) : "—";
        }),
      ];
      lines.push(`| ${cells.join(" | ")} |`);
    }
  } else {
    lines.push(`Live transfer fare tables are currently unavailable; check exact quotes at ${SITE_URL}/.`);
  }

  lines.push("", `## Full Hourly Driver Rate Table (Live THB/Hour, ${HOURLY_MIN_HOURS}-Hour Minimum)`);
  if (input.hourlyAreas.length > 0) {
    const headerCols = [
      "City",
      `Min (${HOURLY_MIN_HOURS}h)`,
      "Starting Rate",
      ...HOURLY_VEHICLES.map((id) => VEHICLES[id].name),
    ];
    lines.push(`| ${headerCols.join(" | ")} |`);
    lines.push(`| ${headerCols.map(() => "---").join(" | ")} |`);
    for (const area of input.hourlyAreas) {
      const minTotal = area.minHourlyRateThb * HOURLY_MIN_HOURS;
      const cells = [
        escapeCell(hourlyCityName(area.slug)),
        formatThb(minTotal),
        `${formatThb(area.minHourlyRateThb)}/hr`,
        ...HOURLY_VEHICLES.map((id) => {
          const rate = area.hourlyRateThb[id];
          return typeof rate === "number" && Number.isFinite(rate) && rate > 0 ? `${formatThb(rate)}/hr` : "—";
        }),
      ];
      lines.push(`| ${cells.join(" | ")} |`);
    }
  } else {
    lines.push(`Live hourly driver rates are currently unavailable; check exact quotes at ${SITE_URL}/hourly-driver.`);
  }

  lines.push(...renderAirportGuidesSection());

  lines.push("", "## Published Travel Guides");
  if (input.posts.length > 0) {
    for (const post of input.posts) {
      const excerpt = post.excerpt.replace(/\s+/g, " ").trim();
      const suffix = excerpt ? ` — ${excerpt}` : "";
      lines.push(`- [${post.title}](${SITE_URL}/blog/${post.slug})${suffix}`);
    }
  } else {
    lines.push(`- Browse Thailand travel guides at ${SITE_URL}/blog`);
  }

  if (input.mcpPublic) {
    lines.push(...renderMcpSection());
  }

  lines.push("");
  return lines.join("\n");
}

export async function buildLlmsResponse(
  variant: "summary" | "full",
  mcpPublic: boolean,
): Promise<Response> {
  const [catalog, posts] = await Promise.all([
    import("@/lib/live-pricing-catalog")
      .then((m) => m.fetchLivePricingCatalog())
      .catch(() => null),
    // Summaries only (slug, title, excerpt): no post bodies, so a draft or block payload never reaches llms.txt.
    import("@/lib/blog-store")
      .then((m) => m.publishedPostSummaries())
      .catch(() => [] as LlmsPostSummary[]),
  ]);

  const transferAreas = catalog?.transferAreas ?? [];
  const hourlyAreas = catalog?.hourlyAreas ?? [];
  const body =
    variant === "full"
      ? renderLlmsFullTxt({ transferAreas, hourlyAreas, mcpPublic, posts })
      : renderLlmsTxt({ transferAreas, hourlyAreas, mcpPublic, posts });

  return new Response(body, { status: 200, headers: LLMS_HEADERS });
}
