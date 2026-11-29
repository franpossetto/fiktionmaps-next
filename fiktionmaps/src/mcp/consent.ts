import { z } from "zod"
import { createClient } from "@/lib/supabase/server"

/** Supabase OAuth authorization ids are opaque strings, not UUIDs. */
export const oauthAuthorizationId = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/)

export async function getOAuthConsent(authorizationId: string) {
  if (!oauthAuthorizationId.safeParse(authorizationId).success) return { status: "invalid" as const }
  const supabase = await createClient()
  const { data: userData, error: userError } = await supabase.auth.getUser()
  if (userError || !userData.user) return { status: "login" as const }
  try {
    const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId)
    if (error || !data) return { status: "invalid" as const }
    if ("redirect_url" in data) return { status: "back" as const, url: data.redirect_url }
    return {
      status: "consent" as const,
      client: data.client.name || "Connected app",
      hostname: new URL(data.redirect_uri).hostname,
      scopes: data.scope,
      email: userData.user.email,
    }
  } catch {
    return { status: "invalid" as const }
  }
}
