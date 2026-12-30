import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { getAuthenticatedUser } from "@/lib/auth/auth.service"
import { AuthPage } from "@/components/auth/auth-page"
import { getLoginDestination } from "@/lib/navigation/safe-app-next-path"

export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ next?: string | string[]; redirectTo?: string | string[] }>
}) {
  const { next, redirectTo } = await searchParams
  const afterLogin = getLoginDestination(next ?? redirectTo)

  // Cookie writes re-render this public page inside the action. Let AuthPage
  // choose onboarding or the return path from the complete sign-in result.
  if (!(await headers()).has("next-action")) {
    const { data: user } = await getAuthenticatedUser()
    if (user) redirect(`/${(await params).locale}${afterLogin}`)
  }

  return <AuthPage afterLogin={afterLogin} />
}
