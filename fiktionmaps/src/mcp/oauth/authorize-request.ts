import { createServiceClient } from "@/lib/supabase/service"
import { createUsersSupabaseAdapter } from "@/src/users/infrastructure/supabase/user.repository.impl"
import { authorizeMcpImportUseCase } from "@/src/mcp-auth/application/authorize-mcp-import.usecase"
import { hasActiveOAuthSession } from "@/src/mcp-auth/infrastructure/supabase/oauth-session.reader"
import type { McpIdentity, McpOAuthAuthorization } from "@/src/mcp-auth/domain/mcp-authorization"
import { getMcpOAuthConfig } from "./config"
import { verifyMcpAccessToken } from "./token-verifier"

export async function authenticateOAuthRequest(request: Request): Promise<
  { ok: true; identity: McpIdentity } | Exclude<McpOAuthAuthorization, { ok: true }>
> {
  const match = /^Bearer ([^\s,]+)$/i.exec(request.headers.get("authorization") ?? "")
  if (!match || match[1].length > 16384) return { ok: false, status: 401, error: "Authentication required" }
  try {
    const config = getMcpOAuthConfig()
    try {
      return { ok: true, identity: await verifyMcpAccessToken(match[1], config) }
    } catch {
      return { ok: false, status: 401, error: "Invalid or expired MCP access token" }
    }
  } catch {
    return { ok: false, status: 503, error: "Connection authorization is temporarily unavailable" }
  }
}

export async function authorizeOAuthRequest(request: Request): Promise<McpOAuthAuthorization> {
  const authentication = await authenticateOAuthRequest(request)
  if (!authentication.ok) return authentication
  try {
    const config = getMcpOAuthConfig()
    const token = request.headers.get("authorization")!.slice(7)
    const users = createUsersSupabaseAdapter(async () => createServiceClient())
    const result = await authorizeMcpImportUseCase(authentication.identity, {
      users,
      hasActiveSession: (userId) => hasActiveOAuthSession(config, token, userId),
      allowedClientIds: config.clients.map((client) => client.id),
    })
    if (!result.ok) {
      console.info("[mcp] import authorization denied", {
        userId: authentication.identity.userId, clientId: authentication.identity.clientId,
        status: result.status,
      })
    }
    return result
  } catch {
    // Provider/configuration failures never fall back to the static token.
    return { ok: false, status: 503, error: "Connection authorization is temporarily unavailable" }
  }
}
