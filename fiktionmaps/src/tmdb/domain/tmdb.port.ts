import type {
  TmdbMovieDetails,
  TmdbMovieSearchHit,
  TmdbTvDetails,
} from "./tmdb.types"

export interface TmdbPort {
  readonly name: string
  searchMovies(query: string, limit?: number): Promise<TmdbMovieSearchHit[]>
  getMovie(tmdbId: number): Promise<TmdbMovieDetails | null>
  searchTv(query: string, limit?: number): Promise<TmdbMovieSearchHit[]>
  getTv(tmdbId: number): Promise<TmdbTvDetails | null>
}
