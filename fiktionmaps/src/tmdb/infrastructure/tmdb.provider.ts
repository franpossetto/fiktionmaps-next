import type { TmdbPort } from "@/src/tmdb/domain/tmdb.port"
import type { TmdbMovieDetails, TmdbMovieSearchHit } from "@/src/tmdb/domain/tmdb.types"

const BASE_URL = "https://api.themoviedb.org/3"
const IMAGE_BASE = "https://image.tmdb.org/t/p"
const TIMEOUT_MS = 12_000
const DEFAULT_SEARCH_LIMIT = 20

type TmdbSearchMovieRow = {
  id?: number
  title?: string
  original_title?: string
  overview?: string
  release_date?: string
  original_language?: string
  poster_path?: string | null
  backdrop_path?: string | null
  popularity?: number
}

type TmdbMovieDetailsRow = {
  id?: number
  title?: string
  original_title?: string
  overview?: string
  release_date?: string
  runtime?: number | null
  original_language?: string
  imdb_id?: string | null
  poster_path?: string | null
  backdrop_path?: string | null
  genres?: Array<{ id?: number; name?: string }>
  credits?: {
    crew?: Array<{ name?: string | null; job?: string | null }> | null
  } | null
}

function directorsFromCrew(
  crew: Array<{ name?: string | null; job?: string | null }> | null | undefined,
): string[] {
  const seen = new Set<string>()
  const names: string[] = []
  for (const member of crew ?? []) {
    if (member.job?.trim() !== "Director") continue
    const name = member.name?.trim() ?? ""
    if (!name) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    names.push(name)
  }
  return names
}

function yearFromReleaseDate(releaseDate: string | null | undefined): number | null {
  if (!releaseDate || releaseDate.length < 4) return null
  const year = Number(releaseDate.slice(0, 4))
  return Number.isFinite(year) ? year : null
}

function imageUrl(size: "w500" | "w780" | "original", path: string | null | undefined): string | null {
  const trimmed = path?.trim()
  if (!trimmed) return null
  return `${IMAGE_BASE}/${size}${trimmed.startsWith("/") ? trimmed : `/${trimmed}`}`
}

function authHeaders(): HeadersInit | null {
  const token = process.env.TMDB_ACCESS_TOKEN?.trim()
  const apiKey = process.env.TMDB_API_KEY?.trim()
  if (token) {
    return { Authorization: `Bearer ${token}`, Accept: "application/json" }
  }
  if (apiKey) {
    return { Accept: "application/json" }
  }
  return null
}

function withApiKey(url: URL): void {
  const apiKey = process.env.TMDB_API_KEY?.trim()
  const token = process.env.TMDB_ACCESS_TOKEN?.trim()
  if (!token && apiKey) url.searchParams.set("api_key", apiKey)
}

async function tmdbGet<T>(path: string, params?: Record<string, string>): Promise<T | null> {
  const headers = authHeaders()
  if (!headers) {
    throw new Error("TMDB is not configured: set TMDB_ACCESS_TOKEN or TMDB_API_KEY")
  }

  const url = new URL(`${BASE_URL}${path}`)
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value) url.searchParams.set(key, value)
  }
  withApiKey(url)

  let res: Response
  try {
    res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    throw new Error("TMDB request failed (network error or timeout). Try again.")
  }
  if (res.status === 404 && path.startsWith("/movie/")) return null
  if (res.status === 401 || res.status === 403) {
    throw new Error("TMDB rejected the API credentials. Check TMDB_ACCESS_TOKEN or TMDB_API_KEY.")
  }
  if (res.status === 429) throw new Error("TMDB rate limit reached. Try again later.")
  if (!res.ok) throw new Error(`TMDB request failed (HTTP ${res.status}). Try again.`)
  try {
    return (await res.json()) as T
  } catch {
    throw new Error("TMDB returned invalid JSON")
  }
}

function mapSearchHit(row: TmdbSearchMovieRow): TmdbMovieSearchHit | null {
  if (typeof row.id !== "number" || !Number.isFinite(row.id)) return null
  const title = row.title?.trim() || row.original_title?.trim()
  if (!title) return null
  const releaseDate = row.release_date?.trim() || null
  return {
    tmdbId: row.id,
    title,
    originalTitle: row.original_title?.trim() || title,
    overview: row.overview?.trim() ?? "",
    releaseDate,
    year: yearFromReleaseDate(releaseDate),
    originalLanguage: row.original_language?.trim() || null,
    posterPath: row.poster_path ?? null,
    posterUrl: imageUrl("w500", row.poster_path),
    backdropPath: row.backdrop_path ?? null,
    backdropUrl: imageUrl("w780", row.backdrop_path),
    popularity: typeof row.popularity === "number" ? row.popularity : 0,
  }
}

function mapDetails(row: TmdbMovieDetailsRow): TmdbMovieDetails | null {
  if (typeof row.id !== "number" || !Number.isFinite(row.id)) return null
  const title = row.title?.trim() || row.original_title?.trim()
  if (!title) return null
  const releaseDate = row.release_date?.trim() || null
  const imdbRaw = row.imdb_id?.trim() || null
  const imdbId = imdbRaw && /^tt\d{7,}$/i.test(imdbRaw) ? imdbRaw.toLowerCase() : null
  return {
    tmdbId: row.id,
    title,
    originalTitle: row.original_title?.trim() || title,
    overview: row.overview?.trim() ?? "",
    releaseDate,
    year: yearFromReleaseDate(releaseDate),
    runtimeMinutes: typeof row.runtime === "number" && row.runtime > 0 ? row.runtime : null,
    originalLanguage: row.original_language?.trim() || null,
    genres: (row.genres ?? [])
      .map((g) => g.name?.trim() ?? "")
      .filter(Boolean),
    imdbId,
    posterPath: row.poster_path ?? null,
    posterUrl: imageUrl("w500", row.poster_path),
    backdropPath: row.backdrop_path ?? null,
    backdropUrl: imageUrl("w780", row.backdrop_path),
    directors: directorsFromCrew(row.credits?.crew),
  }
}

export class TmdbProvider implements TmdbPort {
  readonly name = "tmdb"

  async searchMovies(query: string, limit = DEFAULT_SEARCH_LIMIT): Promise<TmdbMovieSearchHit[]> {
    const trimmed = query.trim()
    if (!trimmed) return []
    const safeLimit = Math.min(20, Math.max(1, Math.floor(limit)))

    const data = await tmdbGet<{ results?: TmdbSearchMovieRow[] }>("/search/movie", {
      query: trimmed,
      include_adult: "false",
      language: "en-US",
    })
    if (!data || !Array.isArray(data.results)) throw new Error("TMDB returned an invalid search response")

    const hits: TmdbMovieSearchHit[] = []
    for (const row of data.results) {
      const hit = mapSearchHit(row)
      if (hit) hits.push(hit)
      if (hits.length >= safeLimit) break
    }
    return hits
  }

  async getMovie(tmdbId: number): Promise<TmdbMovieDetails | null> {
    if (!Number.isFinite(tmdbId) || tmdbId <= 0) return null
    const data = await tmdbGet<TmdbMovieDetailsRow>(`/movie/${Math.floor(tmdbId)}`, {
      language: "en-US",
      append_to_response: "credits",
    })
    if (!data) return null
    const movie = mapDetails(data)
    if (!movie) throw new Error("TMDB returned invalid movie details")
    return movie
  }
}
