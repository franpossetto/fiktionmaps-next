import { createClient } from "@/lib/supabase/server"
import { isUserAdminUseCase } from "@/src/users/application/is-user-admin.usecase"
import { createUsersSupabaseAdapter } from "@/src/users/infrastructure/supabase/user.repository.impl"

/** Only the first-party cookie session may approve/manage delegation. */
export async function getOAuthWebSession() {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) return null
  const claims = await supabase.auth.getClaims()
  if (claims.error || !claims.data || claims.data.claims.client_id ||
    claims.data.claims.sub !== data.user.id || claims.data.claims.aud !== "authenticated") return null
  return { supabase, user: data.user }
}

export async function isOAuthWebAdmin(session: NonNullable<Awaited<ReturnType<typeof getOAuthWebSession>>>) {
  return isUserAdminUseCase(session.user.id, createUsersSupabaseAdapter(async () => session.supabase))
}
