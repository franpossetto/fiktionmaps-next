import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
import { pipeline } from "@supabase/middleware"
import { fromSupabaseUrl, withOAuthProtectedResource, withSupabase } from "@supabase/server"
import { getSiteUrl } from "@/lib/site"
import { createCatalogMcpServer } from "@/src/mcp/register-catalog-tools"

const MCP_CORS = {
  headers: {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Accept, Authorization, MCP-Protocol-Version, Mcp-Session-Id, apikey",
    "Access-Control-Expose-Headers": "WWW-Authenticate, MCP-Protocol-Version, Mcp-Session-Id",
  },
}

function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error("Missing Supabase env for MCP")
  return {
    url,
    publishableKeys: { default: key },
    jwks: new URL("/auth/v1/.well-known/jwks.json", url.endsWith("/") ? url : `${url}/`),
  }
}

/** Discovery clients call `/.well-known/...`. The middleware only serves metadata when the path ends in this suffix. */
export function asProtectedResourceMetadata(req: Request): Request {
  const url = new URL(req.url)
  url.pathname = "/api/mcp/oauth-protected-resource"
  url.search = ""
  return new Request(url, req)
}

export async function handleMcp(req: Request): Promise<Response> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!url) return Response.json({ error: "OAuth is not configured" }, { status: 503 })
  try {
    const resource = `${getSiteUrl()}/api/mcp`
    const issuer = fromSupabaseUrl(url)
    const handle = pipeline(
      [
        withOAuthProtectedResource({
          resourceServer: resource,
          authorizationServer: issuer,
        }),
        withSupabase({
          auth: "user",
          audience: resource,
          issuer,
          env: supabaseEnv(),
          cors: MCP_CORS,
        }),
      ],
      async (request, ctx) => {
        const userId = ctx.userClaims?.id ?? ctx.jwtClaims?.sub
        if (!userId) return new Response("Missing user", { status: 401 })
        const server = createCatalogMcpServer({ supabase: ctx.supabase, userId })
        const transport = new WebStandardStreamableHTTPServerTransport({
          sessionIdGenerator: undefined,
        })
        await server.connect(transport)
        return transport.handleRequest(request)
      },
    )
    return await handle(req)
  } catch (error) {
    console.error("[mcp]", error)
    return Response.json({ error: "OAuth is unavailable" }, { status: 503 })
  }
}
