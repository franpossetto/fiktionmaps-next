import type { ContributionsFeedTab } from "@/components/contributions/contributions-feed-href"

export function buildContributionsTableHref(
  tab: ContributionsFeedTab,
  page?: number,
): string {
  const params = new URLSearchParams()
  if (tab !== "all") params.set("status", tab)
  if (page != null && page > 1) params.set("page", String(page))
  const qs = params.toString()
  return qs ? `/contributions?${qs}` : "/contributions"
}
