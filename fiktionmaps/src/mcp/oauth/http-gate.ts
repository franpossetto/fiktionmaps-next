import type { McpOAuthAuthorization } from "@/src/mcp-auth/domain/mcp-authorization"
import { getMcpOAuthConfig, oauthChallenge, type McpOAuthConfig } from "./config"
import { IMPORT_TMDB_MOVIES_TOOL, toolRequiresOAuth } from "./tool-policy"

const MAX_BODY_BYTES = 64 * 1024
type GateResult = { response: Response } | { parsedBody?: unknown }

export function oauthErrorResponse(auth: Exclude<McpOAuthAuthorization, { ok: true }>, config: McpOAuthConfig): Response {
  return Response.json({ error: auth.error }, {
    status: auth.status,
    headers: {
      "Cache-Control": "no-store",
      ...(auth.status === 401 ? { "WWW-Authenticate": oauthChallenge(config) } : {}),
    },
  })
}

/** Read once and pass parsedBody to the transport. Limit observed bytes, not just Content-Length. */
async function readBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader()
  if (!reader) throw new Error("Invalid body")
  const decoder = new TextDecoder("utf-8", { fatal: true })
  let size = 0
  let text = ""
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.byteLength
      if (size > MAX_BODY_BYTES) {
        await reader.cancel()
        throw new RangeError("Request too large")
      }
      text += decoder.decode(chunk.value, { stream: true })
    }
    return JSON.parse(text + decoder.decode())
  } finally {
    reader.releaseLock()
  }
}

export async function gateOAuthRequest(
  request: Request,
  authorize: () => Promise<McpOAuthAuthorization>,
  authenticate: () => Promise<{ ok: true } | Exclude<McpOAuthAuthorization, { ok: true }>> = authorize,
): Promise<GateResult> {
  const origin = request.headers.get("origin")
  if (origin && origin !== new URL(process.env.NEXT_PUBLIC_SITE_URL || request.url).origin) {
    return { response: Response.json({ error: "Origin not allowed" }, { status: 403 }) }
  }
  let parsedBody: unknown
  if (request.method === "POST") {
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      return { response: Response.json({ error: "Expected application/json" }, { status: 415 }) }
    }
    try {
      parsedBody = await readBody(request)
    } catch (error) {
      return { response: Response.json({ error: error instanceof RangeError ? "Request too large" : "Invalid JSON" },
        { status: error instanceof RangeError ? 413 : 400 }) }
    }
    // Streamable HTTP does not support JSON-RPC batches. Reject before any tool runs.
    if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) {
      return { response: Response.json({ error: "Expected a JSON-RPC message" }, { status: 400 }) }
    }
  }
  const message = parsedBody as { method?: unknown; params?: { name?: unknown; _meta?: Record<string, unknown> } } | undefined
  const protectedCall = message?.method === "tools/call" &&
    (typeof message.params?.name !== "string" || toolRequiresOAuth(message.params.name))
  if (protectedCall || request.headers.has("authorization")) {
    const auth = await (protectedCall ? authorize() : authenticate())
    if (!auth.ok) {
      const config = getMcpOAuthConfig()
      const meta = message?.params?._meta
      // Display hint only. The import handler receives the same cached denial.
      if (protectedCall && message.params?.name === IMPORT_TMDB_MOVIES_TOOL && auth.status === 401 &&
        (typeof meta?.["openai/locale"] === "string" || typeof meta?.["webplus/i18n"] === "string")) {
        return { parsedBody }
      }
      return { response: oauthErrorResponse(auth, config) }
    }
  }
  return { parsedBody }
}
