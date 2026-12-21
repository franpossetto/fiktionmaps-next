"use client"

import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"
import type { StaffContributionsTableItem } from "@/src/contributions/domain/contribution.entity"
import { contributionTypeMessageKey } from "@/components/contributions/contribution-type-label"
import { UserAvatar } from "@/components/ui/user-avatar"
import { cn } from "@/lib/utils"

function contributorHandle(c: StaffContributionsTableItem["contributor"]): string {
  if (c.username?.trim()) return `@${c.username.trim()}`
  return `·${c.id.slice(0, 8)}`
}

function statusBadgeClass(status: StaffContributionsTableItem["status"]): string {
  switch (status) {
    case "pending":
      return "bg-amber-100 text-amber-950 ring-1 ring-amber-200/90 dark:bg-amber-950/55 dark:text-amber-100 dark:ring-amber-700/50"
    case "approved":
      return "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
    case "rejected":
      return "bg-destructive/10 text-destructive"
  }
}

function formatCreatedAt(iso: string, locale: string): string {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return "—"
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(d)
}

export function ContributionsTable({
  items,
  locale,
  pending,
}: {
  items: StaffContributionsTableItem[]
  locale: string
  pending?: boolean
}) {
  const t = useTranslations("Contributions")

  if (items.length === 0) {
    return (
      <div className="border-t border-border/60 py-8 text-center">
        <p className="text-sm font-medium text-foreground">{t("tableEmptyTitle")}</p>
        <p className="mt-1 text-sm text-muted-foreground">{t("tableEmpty")}</p>
      </div>
    )
  }

  return (
    <div
      className={cn(
        "overflow-x-auto rounded-lg border border-border/60 transition-opacity",
        pending && "opacity-60",
      )}
      aria-busy={pending || undefined}
    >
      <table className="w-full min-w-[640px] border-collapse text-left text-sm">
        <thead className="border-b border-border/60 bg-muted/30 text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-3 py-2.5 font-medium">{t("tableColStatus")}</th>
            <th className="px-3 py-2.5 font-medium">{t("tableColType")}</th>
            <th className="px-3 py-2.5 font-medium">{t("tableColEntity")}</th>
            <th className="px-3 py-2.5 font-medium">{t("tableColSubmitter")}</th>
            <th className="px-3 py-2.5 font-medium">{t("tableColCreated")}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const title =
              item.entityLabel?.trim() ||
              (item.entityType === "place"
                ? t("feedCard_untitledPlace")
                : item.entityType === "scene"
                  ? t("feedCard_untitledScene")
                  : t("feedCard_untitledFiction"))
            return (
              <tr
                key={item.id}
                className={cn(
                  "border-b border-border/50 last:border-b-0",
                  item.status === "pending"
                    ? "bg-amber-50/70 dark:bg-amber-950/15"
                    : "bg-background",
                )}
              >
                <td className="px-3 py-2.5 align-middle">
                  <Link
                    href={`/contributions/${item.id}`}
                    className="inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide hover:opacity-90"
                  >
                    <span className={cn("rounded px-1.5 py-0.5", statusBadgeClass(item.status))}>
                      {t(`status_${item.status}`)}
                    </span>
                  </Link>
                </td>
                <td className="px-3 py-2.5 align-middle">
                  <Link
                    href={`/contributions/${item.id}`}
                    className="font-medium text-foreground hover:text-primary"
                  >
                    {t(contributionTypeMessageKey(item.type))}
                  </Link>
                </td>
                <td className="px-3 py-2.5 align-middle">
                  <Link
                    href={`/contributions/${item.id}`}
                    className="line-clamp-2 text-foreground hover:text-primary"
                  >
                    {title}
                  </Link>
                </td>
                <td className="px-3 py-2.5 align-middle">
                  <span className="inline-flex min-w-0 max-w-[10rem] items-center gap-1.5">
                    <UserAvatar
                      avatarId={item.contributor.avatarUrl}
                      fallback={(
                        item.contributor.username?.trim().charAt(0) || item.contributor.id.charAt(0)
                      ).toUpperCase()}
                      className="h-5 w-5 shrink-0 border border-border/60 text-[8px]"
                    />
                    <span className="truncate text-muted-foreground" title={item.contributor.id}>
                      {contributorHandle(item.contributor)}
                    </span>
                  </span>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 align-middle text-muted-foreground tabular-nums">
                  {formatCreatedAt(item.createdAt, locale)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
