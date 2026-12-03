/** TMDB catalog media kind used by search/import tools. */
export type TmdbMediaType = "movie" | "tv"

/** Search hit from TMDB movie or TV search (list payload). */
export type TmdbMovieSearchHit = {
  tmdbId: number
  title: string
  originalTitle: string
  overview: string
  releaseDate: string | null
  year: number | null
  originalLanguage: string | null
  posterPath: string | null
  posterUrl: string | null
  backdropPath: string | null
  backdropUrl: string | null
  popularity: number
}

/** Full movie details used to create a fiction. */
export type TmdbMovieDetails = {
  tmdbId: number
  title: string
  originalTitle: string
  overview: string
  releaseDate: string | null
  year: number | null
  runtimeMinutes: number | null
  originalLanguage: string | null
  genres: string[]
  imdbId: string | null
  posterPath: string | null
  posterUrl: string | null
  backdropPath: string | null
  backdropUrl: string | null
  /** Full-size poster and backdrop, for rebuilding variants (not for listings). */
  posterOriginalUrl: string | null
  backdropOriginalUrl: string | null
  /** Crew with job Director, in credit order, one entry per name. */
  directors: string[]
}

/** Full TV series details used to create a fiction. */
export type TmdbTvDetails = {
  tmdbId: number
  title: string
  originalTitle: string
  overview: string
  firstAirDate: string | null
  year: number | null
  originalLanguage: string | null
  genres: string[]
  imdbId: string | null
  posterPath: string | null
  posterUrl: string | null
  backdropPath: string | null
  backdropUrl: string | null
  /** Full-size poster and backdrop, for rebuilding variants (not for listings). */
  posterOriginalUrl: string | null
  backdropOriginalUrl: string | null
  /** `created_by` names, in credit order, one entry per name. */
  creators: string[]
}
