"use server"

import { redirect } from "next/navigation"
import { z } from "zod"
import { getMcpOAuthConfig, isAllowedOAuthRedirect, matchConsentClient, mcpAuthMode } from "@/src/mcp/oauth/config"
import { getOAuthWebSession, isOAuthWebAdmin } from "./oauth-session"

/** Next Server Actions enforce same-origin POSTs. All authorization is rechecked here. */
export async function decideOAuthConsent(form: FormData): Promise<void> {
  const locale = form.get("locale") === "es" ? "es" : "en"
  const authorizationId = z.string().uuid().safeParse(form.get("authorization_id"))
  const decision = form.get("decision")
  if (!authorizationId.success || !["approve", "deny"].includes(String(decision)) || mcpAuthMode() !== "oauth") {
    redirect(`/${locale}/oauth/consent?error=invalid`)
  }
  let destination: string | null = null
  try {
    const config = getMcpOAuthConfig()
    const session = await getOAuthWebSession()
    if (session && await isOAuthWebAdmin(session)) {
      const { data, error } = await session.supabase.auth.oauth.getAuthorizationDetails(authorizationId.data)
      if (!error && data) {
        if ("redirect_url" in data) {
          // No new grant is created. Never follow an approval redirect after Deny.
          if (decision === "approve" && isAllowedOAuthRedirect(data.redirect_url, config)) destination = data.redirect_url
        } else {
          const client = matchConsentClient(data, authorizationId.data, session.user.id, config)
          if (client) {
            const response = decision === "approve"
              ? await session.supabase.auth.oauth.approveAuthorization(authorizationId.data, { skipBrowserRedirect: true })
              : await session.supabase.auth.oauth.denyAuthorization(authorizationId.data, { skipBrowserRedirect: true })
            if (!response.error && response.data && isAllowedOAuthRedirect(response.data.redirect_url, config, client.id)) {
              destination = response.data.redirect_url
            }
          }
        }
      }
    }
  } catch {
    // Never expose provider errors containing URLs/codes or tokens.
  }
  redirect(destination ?? `/${locale}/oauth/consent?error=invalid`)
}

