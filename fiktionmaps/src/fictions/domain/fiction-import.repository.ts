import { z } from "zod"
import type { CreateFictionData } from "./fiction.schemas"

export const fictionImportResultSchema = z.object({
  created: z.boolean(),
  fiction: z.object({
    id: z.string().uuid(),
    slug: z.string(),
    title: z.string(),
    year: z.number().int(),
    active: z.boolean(),
    status: z.enum(["pending", "approved", "rejected"]),
  }),
})

export interface FictionImportRepositoryPort {
  /** Atomically resolve TMDB/IMDb (including inactive rows), or create fiction + IDs. */
  importMovie(input: {
    tmdbId: number
    imdbId: string | null
    adminUserId: string
    data: CreateFictionData
  }): Promise<z.infer<typeof fictionImportResultSchema>>
}
