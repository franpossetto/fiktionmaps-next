import type { ContributionsRepositoryPort } from "@/src/contributions/domain/contribution.repository"
import { createContributionUseCase } from "@/src/contributions/application/create-contribution.usecase"
import { getFictionPrimaryCreditRole } from "@/src/fictions/domain/fiction-primary-credit"
import { generateSlug } from "@/src/fictions/domain/fiction-slug"
import type { FictionImportRepositoryPort } from "@/src/fictions/domain/fiction-import.repository"
import { createFictionFormSchema, type CreateFictionData } from "@/src/fictions/domain/fiction.schemas"
import type { FictionsRepositoryPort } from "@/src/fictions/domain/fiction.repository"
import {
  FICTION_LANGUAGE_CODES,
  type FictionLanguageCode,
} from "@/lib/constants/fiction-languages"
import { resolveOrCreatePerson } from "@/src/persons/application/resolve-or-create-person.usecase"
import type { Person } from "@/src/persons/domain/person.entity"
import type { PersonsRepositoryPort } from "@/src/persons/domain/person.repository"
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
  personsRepo: Pick<PersonsRepositoryPort, "findByNormalizedName" | "create" | "setForFiction">
  fictionsRepo: Pick<FictionsRepositoryPort, "update">
  uploadFictionImage: (input: {
    fictionId: string
    role: "cover" | "banner"
    file: File
    focus: { x: number; y: number }
  }) => Promise<void>
  downloadImageFile: (url: string, fileName: string) => Promise<File | null>
}

function uniqueDirectorNames(names: string[]): string[] {
  const seen = new Set<string>()
  const unique: string[] = []
  for (const raw of names) {
    const name = raw.trim()
    if (!name) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(name)
  }
  return unique
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/** Download and attach one image. A failure is a warning; the fiction already exists. */
async function attachMovieImage(
  fictionId: string,
  tmdbId: number,
  url: string | null,
  role: "cover" | "banner",
  deps: ImportTmdbMoviesDeps,
): Promise<string | null> {
  if (!url) return null
  const label = role === "cover" ? "cover" : "banner"
  const missing = role === "cover" ? "Could not download the poster" : "Could not download the backdrop"
  try {
    const file = await deps.downloadImageFile(url, `tmdb-${tmdbId}-${role}.jpg`)
    if (!file) throw new Error(missing)
    await deps.uploadFictionImage({
      fictionId,
      role,
      file,
      focus: { x: 50, y: 50 },
    })
    return null
  } catch (err) {
    return `Fiction saved; ${label} failed: ${errorMessage(err)}`
  }
}

/**
 * One fiction_persons row per director. setForFiction deletes credits omitted from
 * this list, so every director is sent together and only for a fiction just created.
 */
async function attachMovieDirectors(
  fictionId: string,
  names: string[],
  deps: ImportTmdbMoviesDeps,
): Promise<string[]> {
  const directors = uniqueDirectorNames(names)
  if (directors.length === 0) return []

  const warnings: string[] = []
  const resolved: Person[] = []
  const failures: string[] = []
  for (const name of directors) {
    try {
      const person = await resolveOrCreatePerson(name, deps.personsRepo)
      if (!person) failures.push(`Could not save director ${name}`)
      else resolved.push(person)
    } catch (err) {
      failures.push(errorMessage(err))
    }
  }

  if (resolved.length === 0) {
    warnings.push(`Fiction saved; directors failed: ${failures.join("; ")}`)
    return warnings
  }

  let linked: Person[] = []
  try {
    await deps.personsRepo.setForFiction(
      fictionId,
      resolved.map((person, sortOrder) => ({
        person_id: person.id,
        role: getFictionPrimaryCreditRole("movie"),
        sort_order: sortOrder,
      })),
    )
    linked = resolved
  } catch (err) {
    warnings.push(`Fiction saved; directors failed: ${errorMessage(err)}`)
    return warnings
  }

  if (failures.length > 0) {
    warnings.push(`Fiction saved; directors failed: ${failures.join("; ")}`)
  }

  const displayName = linked[0]?.name.trim() ?? ""
  if (!displayName) return warnings
  try {
    const updated = await deps.fictionsRepo.update(fictionId, { author: displayName })
    if (!updated) warnings.push("Fiction saved; director name failed")
  } catch (err) {
    warnings.push(`Fiction saved; director name failed: ${errorMessage(err)}`)
  }
  return warnings
}

function mapLanguage(code: string | null): FictionLanguageCode {
  const normalized = code?.trim().toLowerCase() ?? ""
  if ((FICTION_LANGUAGE_CODES as readonly string[]).includes(normalized)) {
    return normalized as FictionLanguageCode
  }
  return "en"
}

function toCreateData(movie: TmdbMovieDetails, userId: string): CreateFictionData {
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
    created_by: userId,
    original_language: mapLanguage(movie.originalLanguage),
    content_language: "en",
  })
}

/** Persist identity before optional media; failures after persistence are warnings, not retries of INSERT. */
export async function importTmdbMoviesUseCase(
  tmdbIds: number[],
  userId: string,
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
        data: toCreateData(movie, userId),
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
          userId,
          type: "create_fiction",
          entityType: "fiction",
          entityId: fiction.id,
        }, deps.contributionsRepo, true)
        if (!contribution?.autoApproved) warnings.push("Fiction saved; contribution requires review")
      } catch (err) {
        warnings.push(`Fiction saved; contribution failed: ${err instanceof Error ? err.message : String(err)}`)
      }

      for (const role of ["cover", "banner"] as const) {
        const url = role === "cover" ? movie.posterUrl : movie.backdropUrl
        const warning = await attachMovieImage(fiction.id, tmdbId, url, role, deps)
        if (warning) warnings.push(warning)
      }
      warnings.push(...await attachMovieDirectors(fiction.id, movie.directors, deps))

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
