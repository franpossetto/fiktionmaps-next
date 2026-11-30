import { FICTION_EXTERNAL_ID_PROVIDER } from "@/src/fiction-external-ids/domain/fiction-external-id.entity"
import type { FictionExternalIdsRepositoryPort } from "@/src/fiction-external-ids/domain/fiction-external-ids.repository"
import type { TmdbPort } from "@/src/tmdb/domain/tmdb.port"
import type { TmdbMediaType } from "@/src/tmdb/domain/tmdb.types"
import { createFictionFormSchema } from "@/src/fictions/domain/fiction.schemas"

export type PreviewTmdbMovieCandidate = {
  tmdbId: number
  title: string
  year: number | null
  overview: string
  posterUrl: string | null
  backdropUrl: string | null
  alreadyInCatalog: boolean
  existingFictionId: string | null
  existingFictionSlug: string | null
  importable: boolean
  validationError: string | null
}

export type PreviewTmdbMoviesDeps = {
  tmdb: Pick<TmdbPort, "searchMovies" | "searchTv">
  fictionExternalIds: Pick<FictionExternalIdsRepositoryPort, "findActiveFictionByExternalId">
}

/** Search TMDB movies or TV series and mark ones already linked in the catalog. No writes. */
export async function previewTmdbMoviesUseCase(
  query: string,
  deps: PreviewTmdbMoviesDeps,
  limit = 20,
  mediaType: TmdbMediaType = "movie",
): Promise<PreviewTmdbMovieCandidate[]> {
  const trimmed = query.trim()
  if (!trimmed) return []

  const hits = mediaType === "tv"
    ? await deps.tmdb.searchTv(trimmed, limit)
    : await deps.tmdb.searchMovies(trimmed, limit)
  const provider = mediaType === "tv"
    ? FICTION_EXTERNAL_ID_PROVIDER.TMDB_TV
    : FICTION_EXTERNAL_ID_PROVIDER.TMDB
  const missingYearMessage = mediaType === "tv"
    ? "Series is missing a first air year"
    : "Movie is missing a release year"
  const candidates: PreviewTmdbMovieCandidate[] = []

  for (const hit of hits) {
    const year = hit.year === null ? null : createFictionFormSchema.shape.year.safeParse(hit.year)
    const validationError = year === null
      ? missingYearMessage
      : year.success ? null : year.error.issues.map((issue) => issue.message).join("; ")
    const existing = await deps.fictionExternalIds.findActiveFictionByExternalId(
      provider,
      String(hit.tmdbId),
    )
    candidates.push({
      tmdbId: hit.tmdbId,
      title: hit.title,
      year: hit.year,
      overview: hit.overview,
      posterUrl: hit.posterUrl,
      backdropUrl: hit.backdropUrl,
      alreadyInCatalog: Boolean(existing),
      existingFictionId: existing?.id ?? null,
      existingFictionSlug: existing?.slug ?? null,
      importable: validationError === null,
      validationError,
    })
  }

  return candidates
}
