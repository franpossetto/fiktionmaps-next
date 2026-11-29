import { z } from "zod"
import { getMcpOAuthConfig, isAllowedOAuthRedirect, matchConsentClient, mcpAuthMode } from "@/src/mcp/oauth/config"
import { getOAuthWebSession, isOAuthWebAdmin } from "./oauth-session"

export async function getOAuthConsent(authorizationId: string) {
  if (mcpAuthMode() !== "oauth") return { status: "disabled" as const }
  if (!z.string().uuid().safeParse(authorizationId).success) return { status: "invalid" as const }
  try {
    const config = getMcpOAuthConfig()
    const session = await getOAuthWebSession()
    if (!session) return { status: "login" as const }
    if (!await isOAuthWebAdmin(session)) return { status: "forbidden" as const }
    const { data, error } = await session.supabase.auth.oauth.getAuthorizationDetails(authorizationId)
    if (error || !data) return { status: "invalid" as const }
    if ("redirect_url" in data) {
      // Supabase has already consumed this authorization_id. Use its callback once.
      return isAllowedOAuthRedirect(data.redirect_url, config)
        ? { status: "redirect" as const, url: data.redirect_url }
        : { status: "invalid" as const }
    }
    const client = matchConsentClient(data, authorizationId, session.user.id, config)
    if (!client) return { status: "invalid" as const }
    return {
      status: "consent" as const,
      client: client.label,
      hostname: new URL(data.redirect_uri).hostname,
      scopes: data.scope,
      email: session.user.email,
    }
  } catch {
    return { status: "unavailable" as const }
  }
}
