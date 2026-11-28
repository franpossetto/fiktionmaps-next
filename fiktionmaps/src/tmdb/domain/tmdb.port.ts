import type { TmdbMovieDetails, TmdbMovieSearchHit } from "./tmdb.types"

export interface TmdbPort {
  readonly name: string
  searchMovies(query: string, limit?: number): Promise<TmdbMovieSearchHit[]>
  getMovie(tmdbId: number): Promise<TmdbMovieDetails | null>
}
