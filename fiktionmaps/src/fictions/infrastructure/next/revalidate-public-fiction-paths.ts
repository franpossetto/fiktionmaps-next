import { revalidatePath } from "next/cache"
import { routing } from "@/i18n/routing"

/**
 * Drop the prerendered catalog (and one slug page) immediately.
 * `revalidateTag` alone leaves Vercel serving the previous HTML as STALE.
 */
export function revalidatePublicFictionPaths(slug?: string | null) {
  const trimmed = slug?.trim()
  for (const locale of routing.locales) {
    revalidatePath(`/${locale}/fictions`)
    if (trimmed) revalidatePath(`/${locale}/fictions/${trimmed}`)
  }
}
