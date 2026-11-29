import { getMcpOAuthConfig, mcpAuthMode, protectedResourceMetadata } from "@/src/mcp/oauth/config"

export const dynamic = "force-dynamic"

export function GET(): Response {
  if (mcpAuthMode() !== "oauth") return new Response(null, { status: 404 })
  try {
    return Response.json(protectedResourceMetadata(getMcpOAuthConfig()), {
      headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" },
    })
  } catch {
    return Response.json({ error: "OAuth is not configured" }, { status: 503 })
  }
}
