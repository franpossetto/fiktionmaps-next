import type { ReactNode } from "react"
import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { getIsUserStaff } from "@/src/users/infrastructure/next/user.queries"

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
}

export default async function ContributionsLayout({ children }: { children: ReactNode }) {
  // Cookie JWT only — avoid Auth `getUser()` round-trip (middleware already refreshed session).
  const supabase = await createClient()
  const {
    data: { session },
  } = await supabase.auth.getSession()
  if (!session?.user?.id) {
    redirect("/login")
  }
  const staff = await getIsUserStaff(session.user.id)
  if (!staff) {
    redirect("/map")
  }
  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-1 flex-col bg-background">
      {children}
    </div>
  )
}
