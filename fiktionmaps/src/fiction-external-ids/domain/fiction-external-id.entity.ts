export const FICTION_EXTERNAL_ID_PROVIDER = {
  IMDB: "imdb",
  TMDB: "tmdb",
  /** TMDB TV ids — separate from movies; the same number can exist in both catalogs. */
  TMDB_TV: "tmdb_tv",
} as const

export type FictionExternalIdProvider =
  (typeof FICTION_EXTERNAL_ID_PROVIDER)[keyof typeof FICTION_EXTERNAL_ID_PROVIDER]

export interface FictionExternalId {
  id: string
  fictionId: string
  provider: FictionExternalIdProvider | string
  externalId: string
  createdAt: string
  updatedAt: string
}
