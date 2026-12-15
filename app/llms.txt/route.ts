import { env } from "cloudflare:workers";
import { buildLlmsResponse } from "@/lib/llms";

export const dynamic = "force-dynamic";

export function GET() {
  return buildLlmsResponse("summary", env.MCP_PUBLIC === "1");
}
