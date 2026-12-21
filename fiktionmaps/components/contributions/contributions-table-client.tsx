"use client"

import { useEffectEvent, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { ChevronLeft, ChevronRight } from "lucide-react"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { ContributionsFeedTab } from "@/components/contributions/contributions-feed-href"
import { buildContributionsTableHref } from "@/components/contributions/contributions-table-href"
import { ContributionsTable } from "@/components/contributions/contributions-table"
import { listStaffContributionsTablePageAction } from "@/src/contributions/infrastructure/next/contribution.actions"
import type { StaffContributionsTableItem } from "@/src/contributions/domain/contribution.entity"

function syncUrl(locale: string, statusTab: ContributionsFeedTab, page: number) {
  const path = buildContributionsTableHref(statusTab, page > 1 ? page : undefined)
  window.history.replaceState(null, "", `/${locale}${path}`)
}

export function ContributionsTableClient({
  initialItems,
  initialHasMore,
  initialStatusTab,
  initialPage,
}: {
  initialItems: StaffContributionsTableItem[]
  initialHasMore: boolean
  initialStatusTab: ContributionsFeedTab
  initialPage: number
}) {
  const t = useTranslations("Contributions")
  const locale = useLocale()
  const [statusTab, setStatusTab] = useState<ContributionsFeedTab>(initialStatusTab)
  const [page, setPage] = useState(initialPage)
  const [items, setItems] = useState(initialItems)
  const [hasMore, setHasMore] = useState(initialHasMore)
  const [isLoading, setIsLoading] = useState(false)

  const load = useEffectEvent(async (nextStatus: ContributionsFeedTab, nextPage: number) => {
    setIsLoading(true)
    try {
      const result = await listStaffContributionsTablePageAction(nextStatus, nextPage)
      if (!result.success) return
      setStatusTab(nextStatus)
      setPage(result.page)
      setItems(result.items)
      setHasMore(result.hasMore)
      syncUrl(locale, nextStatus, result.page)
    } finally {
      setIsLoading(false)
    }
  })

  const showPagination = page > 1 || hasMore

  return (
    <div className="w-full min-w-0">
      <div className="mb-4 flex items-center gap-2">
        <Select
          value={statusTab}
          disabled={isLoading}
          onValueChange={(value) => {
            void load(value as ContributionsFeedTab, 1)
          }}
        >
          <SelectTrigger className="h-9 w-[220px]" aria-label={t("feedTabsNavAria")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("feedTab_all")}</SelectItem>
            <SelectItem value="pending">{t("feedTab_pending")}</SelectItem>
            <SelectItem value="approved">{t("feedTab_approved")}</SelectItem>
            <SelectItem value="rejected">{t("feedTab_rejected")}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <ContributionsTable items={items} locale={locale} pending={isLoading} />

      {showPagination ? (
        <nav
          className="mt-6 flex flex-col items-center gap-3 border-t border-border/60 pt-6 sm:flex-row sm:justify-between"
          aria-label={t("feedPaginationNavAria")}
        >
          <p className="text-sm text-muted-foreground">{t("tablePaginationPage", { current: page })}</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isLoading || page <= 1}
              onClick={() => void load(statusTab, page - 1)}
              className={cn(
                buttonVariants({ variant: page <= 1 ? "ghost" : "outline", size: "sm" }),
                "gap-1.5 pl-2",
                page <= 1 && "pointer-events-none opacity-40",
              )}
              aria-label={t("feedPaginationPrevAria")}
            >
              <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden />
              {t("feedPaginationPrev")}
            </button>
            <button
              type="button"
              disabled={isLoading || !hasMore}
              onClick={() => void load(statusTab, page + 1)}
              className={cn(
                buttonVariants({ variant: !hasMore ? "ghost" : "outline", size: "sm" }),
                "gap-1.5 pr-2",
                !hasMore && "pointer-events-none opacity-40",
              )}
              aria-label={t("feedPaginationNextAria")}
            >
              {t("feedPaginationNext")}
              <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
            </button>
          </div>
        </nav>
      ) : null}
    </div>
  )
}
