import type { Metadata } from "next"
import { Suspense } from "react"
import { getTranslations } from "next-intl/server"
import { FictionContributeLayout } from "@/components/contribute/fiction/fiction-contribute-layout"
import type { ContributionsFeedTab } from "@/components/contributions/contributions-feed-href"
import { ContributionsRightRail } from "@/components/contributions/contributions-right-rail"
import { ContributionsTableClient } from "@/components/contributions/contributions-table-client"
import { STAFF_CONTRIBUTIONS_TABLE_PAGE_SIZE } from "@/src/contributions/domain/contribution.config"
import {
  getStaffContributionsTablePageForStaffSession,
  getTopContributorsCached,
} from "@/src/contributions/infrastructure/next/contribution.queries"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Contributions")
  return { title: t("metaTitle") }
}

function parseStatusTab(raw: string | undefined): ContributionsFeedTab {
  const s = raw?.trim().toLowerCase() ?? ""
  if (s === "pending" || s === "approved" || s === "rejected") return s
  return "all"
}

function parsePage(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? "1", 10)
  if (!Number.isFinite(n) || n < 1) return 1
  return n
}

function ContributionsRailFallback() {
  return (
    <div className="w-full min-w-0 max-w-full space-y-4" aria-hidden>
      <div className="h-5 w-28 animate-pulse rounded bg-muted" />
      <div className="h-7 w-44 animate-pulse rounded bg-muted" />
      <div className="h-12 w-full animate-pulse rounded bg-muted" />
      <div className="border-t border-border/60 pt-6 space-y-3">
        <div className="h-4 w-36 animate-pulse rounded bg-muted" />
        <div className="h-10 w-full animate-pulse rounded bg-muted" />
        <div className="h-10 w-full animate-pulse rounded bg-muted" />
      </div>
    </div>
  )
}

async function ContributionsFeedRightRail() {
  const topContributors = await getTopContributorsCached(14)
  return <ContributionsRightRail contributors={topContributors} variant="feed" />
}

export default async function ContributionsStaffPage({
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ status?: string; page?: string }>
}) {
  const { status: statusParam, page: pageParam } = await searchParams
  const statusTab = parseStatusTab(statusParam)
  const requestedPage = parsePage(pageParam)
  const pageSize = STAFF_CONTRIBUTIONS_TABLE_PAGE_SIZE

  // Table only on the critical path; right rail streams in via Suspense.
  const { items, hasMore } = await getStaffContributionsTablePageForStaffSession({
    page: requestedPage,
    statusTab,
    pageSize,
  })

  return (
    <FictionContributeLayout
      leftAside={null}
      rightAside={
        <Suspense fallback={<ContributionsRailFallback />}>
          <ContributionsFeedRightRail />
        </Suspense>
      }
    >
      <div className="w-full min-w-0 px-4 pb-8 sm:px-5">
        <ContributionsTableClient
          initialItems={items}
          initialHasMore={hasMore}
          initialStatusTab={statusTab}
          initialPage={requestedPage}
        />
      </div>
    </FictionContributeLayout>
  )
}
