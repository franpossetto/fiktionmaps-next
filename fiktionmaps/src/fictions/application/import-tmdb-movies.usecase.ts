import type { ContributionsRepositoryPort } from "@/src/contributions/domain/contribution.repository"
import { createContributionUseCase } from "@/src/contributions/application/create-contribution.usecase"
import { generateSlug } from "@/src/fictions/domain/fiction-slug"
import type { FictionImportRepositoryPort } from "@/src/fictions/domain/fiction-import.repository"
import { createFictionFormSchema, type CreateFictionData } from "@/src/fictions/domain/fiction.schemas"
import {
  FICTION_LANGUAGE_CODES,
  type FictionLanguageCode,
} from "@/lib/constants/fiction-languages"
import type { TmdbPort } from "@/src/tmdb/domain/tmdb.port"
import type { TmdbMovieDetails } from "@/src/tmdb/domain/tmdb.types"

export type ImportTmdbMovieResultItem =
  | {
      tmdbId: number
      status: "created"
      fictionId: string
      fictionSlug: string
      title: string
      year: number
      warnings: string[]
    }
  | {
      tmdbId: number
      status: "skipped"
      reason: string
      fictionId?: string
      fictionSlug?: string
      title?: string
      published: boolean
    }
  | {
      tmdbId: number
      status: "error"
      error: string
    }

export type ImportTmdbMoviesDeps = {
  tmdb: Pick<TmdbPort, "getMovie">
  fictionImportRepo: FictionImportRepositoryPort
  contributionsRepo: ContributionsRepositoryPort
  uploadFictionImage: (input: {
    fictionId: string
    role: "cover" | "banner"
    file: File
    focus: { x: number; y: number }
  }) => Promise<void>
  downloadImageFile: (url: string, fileName: string) => Promise<File | null>
}

function mapLanguage(code: string | null): FictionLanguageCode {
  const normalized = code?.trim().toLowerCase() ?? ""
  if ((FICTION_LANGUAGE_CODES as readonly string[]).includes(normalized)) {
    return normalized as FictionLanguageCode
  }
  return "en"
}

function toCreateData(movie: TmdbMovieDetails, adminUserId: string): CreateFictionData {
  if (movie.year == null) throw new Error("Movie is missing a release year")
  const slugBase = generateSlug(movie.title) || `movie-${movie.tmdbId}`
  const genre = movie.genres.slice(0, 3).join(", ").trim() || "Other"
  const description =
    movie.overview.trim() || `${movie.title} (${movie.year}).`
  return createFictionFormSchema.parse({
    title: movie.title,
    type: "movie",
    year: movie.year,
    genre,
    description,
    active: true,
    duration_sec: movie.runtimeMinutes != null ? movie.runtimeMinutes * 60 : null,
    slug: slugBase,
    author: null,
    status: "approved",
    created_by: adminUserId,
    original_language: mapLanguage(movie.originalLanguage),
    content_language: "en",
  })
}

/** Persist identity before optional media; failures after persistence are warnings, not retries of INSERT. */
export async function importTmdbMoviesUseCase(
  tmdbIds: number[],
  adminUserId: string,
  deps: ImportTmdbMoviesDeps,
): Promise<ImportTmdbMovieResultItem[]> {
  if (tmdbIds.length === 0 || tmdbIds.length > 20 || tmdbIds.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
    throw new Error("Provide between 1 and 20 positive integer TMDB IDs")
  }
  const uniqueIds = [...new Set(tmdbIds)]
  const results: ImportTmdbMovieResultItem[] = []

  for (const tmdbId of uniqueIds) {
    try {
      const movie = await deps.tmdb.getMovie(tmdbId)
      if (!movie) {
        results.push({ tmdbId, status: "error", error: "TMDB movie not found" })
        continue
      }

      if (movie.tmdbId !== tmdbId) throw new Error("TMDB returned a different movie ID")
      const imported = await deps.fictionImportRepo.importMovie({
        tmdbId,
        imdbId: movie.imdbId,
        adminUserId,
        data: toCreateData(movie, adminUserId),
      })
      const { fiction } = imported
      if (!imported.created) {
        const published = fiction.active && fiction.status === "approved"
        results.push({
          tmdbId,
          status: "skipped",
          reason: published ? "already_in_catalog" : "existing_unpublished_fiction",
          fictionId: fiction.id,
          fictionSlug: fiction.slug,
          title: fiction.title,
          published,
        })
        continue
      }

      const warnings: string[] = []
      try {
        const contribution = await createContributionUseCase({
          userId: adminUserId,
          type: "create_fiction",
          entityType: "fiction",
          entityId: fiction.id,
        }, deps.contributionsRepo, true)
        if (!contribution?.autoApproved) warnings.push("Fiction saved; contribution requires review")
      } catch (err) {
        warnings.push(`Fiction saved; contribution failed: ${err instanceof Error ? err.message : String(err)}`)
      }

      if (movie.posterUrl) {
        try {
          const file = await deps.downloadImageFile(movie.posterUrl, `tmdb-${tmdbId}-cover.jpg`)
          if (!file) throw new Error("Could not download the poster")
          await deps.uploadFictionImage({
            fictionId: fiction.id,
            role: "cover",
            file,
            focus: { x: 50, y: 50 },
          })
        } catch (err) {
          warnings.push(`Fiction saved; cover failed: ${err instanceof Error ? err.message : String(err)}`)
        }
      }

      results.push({
        tmdbId,
        status: "created",
        fictionId: fiction.id,
        fictionSlug: fiction.slug,
        title: fiction.title,
        year: fiction.year,
        warnings,
      })
    } catch (err) {
      results.push({
        tmdbId,
        status: "error",
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }

  return results
}
