import { toolDefinitions } from "./schemas";

export function discoveryResponse(path: string, enabled: boolean) {
  const headers = { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" };
  if (!enabled || path !== "/.well-known/mcp.json") return new Response(null, { status: 404, headers });
  return Response.json(
    {
      name: "Waydidi",
      version: "1.0.0",
      endpoint: "https://waydidi.com/mcp",
      transport: "streamable-http",
      authentication: "none",
      tools: toolDefinitions.map((t) => t.name),
      readOnly: true,
    },
    { headers },
  );
}
