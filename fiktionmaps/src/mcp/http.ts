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

/**
 * Stateless mode has no session, so a GET SSE stream cannot receive later messages.
 * 405 tells Streamable HTTP clients to stop opening it. OAuth metadata stays on its GET.
 */
function mcpStreamNotOffered(req: Request): boolean {
  if (req.method === "DELETE") return true
  if (req.method !== "GET") return false
  return !new URL(req.url).pathname.endsWith("/oauth-protected-resource")
}

function methodNotAllowed(): Response {
  return Response.json(
    {
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed." },
      id: null,
    },
    {
      status: 405,
      headers: {
        Allow: "POST, OPTIONS",
        ...MCP_CORS.headers,
      },
    },
  )
}

export async function handleMcp(req: Request): Promise<Response> {
  if (mcpStreamNotOffered(req)) return methodNotAllowed()
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!url) return Response.json({ error: "OAuth is not configured" }, { status: 503 })
  try {
    const handle = pipeline(
      [
        withOAuthProtectedResource({
          resourceServer: `${getSiteUrl()}/api/mcp`,
          authorizationServer: fromSupabaseUrl(url),
        }),
        withSupabase({
          auth: "user",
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
          enableJsonResponse: true,
        })
        try {
          await server.connect(transport)
          return await transport.handleRequest(request)
        } finally {
          await server.close()
        }
      },
    )
    return await handle(req)
  } catch (error) {
    console.error("[mcp]", error)
    return Response.json({ error: "OAuth is unavailable" }, { status: 503 })
  }
}
