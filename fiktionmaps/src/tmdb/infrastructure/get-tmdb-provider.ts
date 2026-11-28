import type { TmdbPort } from "@/src/tmdb/domain/tmdb.port"
import { TmdbProvider } from "./tmdb.provider"

export function getTmdbProvider(): TmdbPort {
  return new TmdbProvider()
}
