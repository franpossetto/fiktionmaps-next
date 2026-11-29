import { z } from "zod"
import type { McpOAuthConfig } from "@/src/mcp/oauth/config"

// Supabase revokes the client's sessions when the user revokes the grant.
// UserInfo includes email only when the session exists and has the email scope.
const userInfo = z.object({ sub: z.string().uuid(), email: z.string().min(1) })

export async function hasActiveOAuthSession(config: McpOAuthConfig, token: string, userId: string) {
  const response = await fetch(`${config.issuer}/oauth/userinfo`, {
    headers: { Authorization: `Bearer ${token}`, apikey: config.publishableKey },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  })
  if (response.status === 401 || response.status === 403) return false
  if (!response.ok) throw new Error("OAuth provider unavailable")
  const result = userInfo.safeParse(await response.json())
  return result.success && result.data.sub === userId
}
