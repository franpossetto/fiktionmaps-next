import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
import { createCatalogMcpServer } from "@/src/mcp/register-catalog-tools"
import { authenticateOAuthRequest, authorizeOAuthRequest } from "@/src/mcp/oauth/authorize-request"
import { gateOAuthRequest } from "@/src/mcp/oauth/http-gate"
import { mcpAuthMode } from "@/src/mcp/oauth/config"
import type { McpOAuthAuthorization } from "@/src/mcp-auth/domain/mcp-authorization"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Accept, Authorization, MCP-Protocol-Version, Mcp-Session-Id",
  "Access-Control-Expose-Headers": "WWW-Authenticate, MCP-Protocol-Version, Mcp-Session-Id",
}

function withCors(response: Response): Response {
  const headers = new Headers(response.headers)
  for (const [key, value] of Object.entries(CORS_HEADERS)) headers.set(key, value)
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

async function handleMcp(req: Request): Promise<Response> {
  // A promise scoped to this one HTTP request; never share user identity globally.
  let authorization: Promise<McpOAuthAuthorization> | undefined
  const authorize = () => authorization ??= authorizeOAuthRequest(req)
  let parsedBody: unknown
  if (mcpAuthMode() === "oauth") {
    try {
      const gate = await gateOAuthRequest(req, authorize, () => authenticateOAuthRequest(req))
      if ("response" in gate) return withCors(gate.response)
      parsedBody = gate.parsedBody
    } catch {
      return withCors(Response.json({ error: "OAuth is unavailable" }, { status: 503 }))
    }
  }
  const server = createCatalogMcpServer({ request: req, authorizeOAuth: authorize })
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  })
  await server.connect(transport)
  return withCors(await transport.handleRequest(req, { parsedBody }))
}

export function GET(req: Request): Promise<Response> {
  return handleMcp(req)
}

export function POST(req: Request): Promise<Response> {
  return handleMcp(req)
}

export function DELETE(req: Request): Promise<Response> {
  return handleMcp(req)
}

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS })
}
