import { z } from "zod"
import type { OAuthAuthorizationDetails } from "@supabase/supabase-js"

const httpsUrl = z.string().url().refine((value) => {
  const url = new URL(value)
  return url.protocol === "https:" && !url.username && !url.password && !url.hash && !url.search
})

const clientSchema = z.object({
  id: z.string().uuid(),
  label: z.string().trim().min(1).max(100),
  redirectUris: z.array(httpsUrl).min(1),
}).strict()

export type McpOAuthClient = z.infer<typeof clientSchema>
export type McpOAuthConfig = {
  issuer: string
  resource: string
  metadataUrl: string
  publishableKey: string
  clients: McpOAuthClient[]
}

/** Explicit cutover: OAuth mode never falls back to the legacy shared secret. */
export function mcpAuthMode(): "legacy" | "oauth" | "disabled" {
  const mode = process.env.MCP_AUTH_MODE ?? "legacy"
  return mode === "legacy" || mode === "oauth" ? mode : "disabled"
}

export function getMcpOAuthConfig(): McpOAuthConfig {
  const origin = httpsUrl.parse(process.env.NEXT_PUBLIC_SITE_URL)
  const project = httpsUrl.parse(process.env.NEXT_PUBLIC_SUPABASE_URL)
  if (new URL(origin).pathname !== "/" || new URL(project).pathname !== "/") {
    throw new Error("OAuth requires canonical site/project origins")
  }
  const clients = z.array(clientSchema).min(1).parse(JSON.parse(process.env.MCP_OAUTH_CLIENTS ?? "[]"))
  if (new Set(clients.map((client) => client.id)).size !== clients.length) {
    throw new Error("OAuth client IDs must be unique")
  }
  return {
    issuer: `${new URL(project).origin}/auth/v1`,
    resource: `${new URL(origin).origin}/api/mcp`,
    metadataUrl: `${new URL(origin).origin}/.well-known/oauth-protected-resource/api/mcp`,
    publishableKey: z.string().min(1).parse(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    clients,
  }
}

export function oauthChallenge(config: McpOAuthConfig, toolResult = false): string {
  const challenge = `Bearer resource_metadata="${config.metadataUrl}", scope="email"`
  return toolResult
    ? `${challenge}, error="invalid_token", error_description="Connect your FiktionMaps account to import movies"`
    : challenge
}

export function protectedResourceMetadata(config: McpOAuthConfig) {
  return {
    resource: config.resource,
    authorization_servers: [config.issuer],
    bearer_methods_supported: ["header"],
    scopes_supported: ["email"],
  }
}

/** Client callbacks are configured, not supplied through tool arguments/forms. */
export function isAllowedOAuthRedirect(url: string, config: McpOAuthConfig, clientId?: string): boolean {
  try {
    const target = new URL(url)
    if (target.protocol !== "https:" || target.username || target.password || target.hash) return false
    return config.clients.some((client) => (!clientId || client.id === clientId) &&
      client.redirectUris.some((uri) => {
        const allowed = new URL(uri)
        return allowed.origin === target.origin && allowed.pathname === target.pathname
      }))
  } catch {
    return false
  }
}

export function matchConsentClient(
  details: OAuthAuthorizationDetails,
  authorizationId: string,
  userId: string,
  config: McpOAuthConfig,
): McpOAuthClient | null {
  const client = config.clients.find((entry) => entry.id === details.client.id)
  return client && details.user.id === userId && details.authorization_id === authorizationId &&
    client.redirectUris.includes(details.redirect_uri) && details.scope.split(/\s+/).includes("email")
    ? client : null
}
