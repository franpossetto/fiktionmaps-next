"use server"

import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { oauthAuthorizationId } from "@/src/mcp/consent"

/** Approve or deny the OAuth grant Supabase already bound to this browser session. */
export async function decideOAuthConsent(form: FormData): Promise<void> {
  const locale = form.get("locale") === "es" ? "es" : "en"
  const authorizationId = oauthAuthorizationId.safeParse(form.get("authorization_id"))
  const decision = form.get("decision")
  if (!authorizationId.success || (decision !== "approve" && decision !== "deny")) {
    redirect(`/${locale}/oauth/consent?error=invalid`)
  }
  const next = `/oauth/consent?authorization_id=${encodeURIComponent(authorizationId.data)}`
  const supabase = await createClient()
  const { data: userData, error: userError } = await supabase.auth.getUser()
  if (userError || !userData.user) {
    redirect(`/${locale}/login?next=${encodeURIComponent(next)}`)
  }
  const response = decision === "approve"
    ? await supabase.auth.oauth.approveAuthorization(authorizationId.data, { skipBrowserRedirect: true })
    : await supabase.auth.oauth.denyAuthorization(authorizationId.data, { skipBrowserRedirect: true })
  if (response.error || !response.data?.redirect_url) {
    redirect(`/${locale}/oauth/consent?authorization_id=${authorizationId.data}&error=invalid`)
  }
  redirect(response.data.redirect_url)
}
