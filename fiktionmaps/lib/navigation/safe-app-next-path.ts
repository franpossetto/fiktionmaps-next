import { routing } from "@/i18n/routing"

/** Return a locale-free app path for next-intl, including any query and fragment. */
export function getLoginDestination(next: string | string[] | undefined): string {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//")) return "/map"
  if (next.includes("\\") || /[\r\n\t]/.test(next)) return "/map"

  const url = new URL(next, "https://app.invalid")
  let path = url.pathname
  // Middleware supplies a localized redirectTo. App links usually pass an unprefixed next.
  for (const locale of routing.locales) {
    const prefix = "/" + locale
    if (path === prefix || path.startsWith(prefix + "/")) {
      path = path.slice(prefix.length) || "/"
      break
    }
  }
  if (path.startsWith("//") || /^\/(login|auth)(\/|$)/.test(path)) return "/map"
  return path + url.search + url.hash
}
