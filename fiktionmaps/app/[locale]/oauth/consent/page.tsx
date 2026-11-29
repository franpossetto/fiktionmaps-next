import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { getOAuthConsent } from "@/src/mcp/consent"
import { decideOAuthConsent } from "./actions"

export const dynamic = "force-dynamic"
export const metadata = { robots: { index: false, follow: false } }

export default async function OAuthConsentPage({ params, searchParams }: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ authorization_id?: string; error?: string }>
}) {
  const { locale } = await params
  const { authorization_id: id = "", error } = await searchParams
  const t = await getTranslations("McpOAuth")
  const consent = await getOAuthConsent(id)
  if (consent.status === "login") {
    const next = `/oauth/consent?authorization_id=${encodeURIComponent(id)}`
    redirect(`/${locale}/login?next=${encodeURIComponent(next)}`)
  }
  return (
    <main className="mx-auto max-w-lg space-y-6 px-6 py-16">
      <h1 className="text-2xl font-semibold">{consent.status === "back" ? t("backTitle") : t("title")}</h1>
      {consent.status === "back" ? (
        <>
          <p>{t("backBody")}</p>
          <a href={consent.url} className="inline-block rounded bg-primary px-4 py-2 text-primary-foreground">{t("backLink")}</a>
        </>
      ) : consent.status !== "consent" || error ? (
        <p role="alert">{t("invalid")}</p>
      ) : (
        <>
          <p>{t("account", { email: consent.email ?? "" })}</p>
          <dl className="space-y-2 break-words">
            <dt className="font-semibold">{t("client")}</dt><dd>{consent.client}</dd>
            <dt className="font-semibold">{t("destination")}</dt><dd>{consent.hostname}</dd>
            <dt className="font-semibold">{t("scopes")}</dt><dd>{consent.scopes}</dd>
          </dl>
          <p>{t("permission")}</p>
          <form action={decideOAuthConsent} className="flex gap-4">
            <input type="hidden" name="authorization_id" value={id} />
            <input type="hidden" name="locale" value={locale} />
            <button name="decision" value="approve" className="rounded bg-primary px-4 py-2 text-primary-foreground">{t("approve")}</button>
            <button name="decision" value="deny" className="rounded border px-4 py-2">{t("deny")}</button>
          </form>
        </>
      )}
    </main>
  )
}
