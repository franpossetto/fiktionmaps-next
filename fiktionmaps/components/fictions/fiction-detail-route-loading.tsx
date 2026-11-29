"use client"

import { useParams } from "next/navigation"
import { useTranslations } from "next-intl"
import { AppDetailRailsShell } from "@/components/layout/app-detail-rails-shell"
import { Skeleton } from "@/components/ui/skeleton"

function slugSegmentToDisplayTitle(slug: string): string | null {
  if (!slug) return null
  try {
    return decodeURIComponent(slug).replace(/-/g, " ").trim() || null
  } catch {
    return slug.replace(/-/g, " ").trim() || null
  }
}

function PlaceRowSkeleton() {
  return (
    <div className="flex items-center gap-2 px-3 py-3 sm:gap-4 sm:px-5 sm:py-5">
      <Skeleton className="hidden h-4 w-6 sm:block" />
      <Skeleton className="h-14 w-18 shrink-0 rounded-md sm:h-18 sm:w-24" />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-5 w-2/3 max-w-xs" />
        <Skeleton className="h-3.5 w-1/2 max-w-[16rem]" />
      </div>
      <Skeleton className="hidden h-9 w-16 sm:block" />
      <Skeleton className="h-9 w-9 shrink-0 rounded-md" />
    </div>
  )
}

function LeftRailSkeleton() {
  return (
    <div className="flex justify-end py-10 pr-5">
      <div className="w-[148px] space-y-3.5">
        <Skeleton className="aspect-[2/3] w-full rounded-lg" />
        <Skeleton className="h-6 w-full" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-16 w-full" />
        <div className="space-y-2 border-t border-border/60 pt-3">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-4/5" />
          <Skeleton className="h-3.5 w-3/5" />
        </div>
      </div>
    </div>
  )
}

function RightRailSkeleton() {
  return (
    <div className="w-full space-y-4">
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-7 w-16 rounded-full" />
        <Skeleton className="h-7 w-20 rounded-full" />
        <Skeleton className="h-7 w-14 rounded-full" />
      </div>
      <div className="space-y-2 border-t border-border/60 pt-4">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-4 w-28" />
      </div>
      <Skeleton className="h-28 w-full rounded-lg" />
    </div>
  )
}

/** Full fiction detail frame shown by `loading.tsx` while the slug page resolves. */
export function FictionDetailRouteLoading() {
  const params = useParams<{ slug?: string }>()
  const t = useTranslations("Fictions")
  const slug = typeof params?.slug === "string" ? params.slug : ""
  const titleFromSlug = slugSegmentToDisplayTitle(slug)
  const label =
    titleFromSlug != null ? t("loadingFictionDetail", { title: titleFromSlug }) : t("loadingFictionFallback")

  return (
    <AppDetailRailsShell leftAside={<LeftRailSkeleton />} rightAside={<RightRailSkeleton />}>
      <main className="px-6 py-8 sm:px-8 lg:px-10" aria-busy="true">
        <p className="sr-only">{label}</p>
        <div className="mx-auto w-full max-w-[920px]">
          <div className="mb-6 flex items-center justify-between gap-3">
            <Skeleton className="h-4 w-40" />
            <div className="flex items-center gap-2">
              <Skeleton className="h-9 w-24" />
              <Skeleton className="h-9 w-32" />
            </div>
          </div>

          <div className="space-y-5 border-b border-border/60 pb-8">
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-6 w-16 rounded-full" />
              <Skeleton className="h-6 w-24 rounded-full" />
              <Skeleton className="h-4 w-12" />
            </div>
            {titleFromSlug ? (
              <h1 className="w-full text-balance break-words text-4xl font-bold capitalize leading-tight tracking-tight text-foreground sm:text-5xl xl:text-[3.25rem]">
                {titleFromSlug}
              </h1>
            ) : (
              <div className="space-y-3">
                <Skeleton className="h-12 w-4/5 max-w-xl" />
                <Skeleton className="h-12 w-2/5 max-w-sm" />
              </div>
            )}
            <Skeleton className="aspect-[21/9] w-full rounded-xl" />
            <div className="space-y-2.5">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
            </div>
          </div>

          <section className="mt-8 space-y-5">
            <div className="flex items-center gap-3">
              <Skeleton className="h-7 w-1 rounded-full" />
              <Skeleton className="h-8 w-56" />
              <Skeleton className="h-5 w-6" />
            </div>
            <Skeleton className="h-4 w-48" />
            <div className="divide-y divide-border/60 rounded-xl border border-border/40 bg-card/30">
              {Array.from({ length: 4 }, (_, index) => (
                <PlaceRowSkeleton key={index} />
              ))}
            </div>
          </section>
        </div>
      </main>
    </AppDetailRailsShell>
  )
}
