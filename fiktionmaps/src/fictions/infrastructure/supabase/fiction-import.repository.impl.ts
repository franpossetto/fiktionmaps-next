import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/supabase/database.types"
import {
  fictionImportResultSchema,
  type FictionImportRepositoryPort,
} from "@/src/fictions/domain/fiction-import.repository"

export function createFictionImportSupabaseAdapter(
  getSupabase: () => Promise<SupabaseClient<Database>>,
): FictionImportRepositoryPort {
  return {
    async importMovie(input) {
      const supabase = await getSupabase()
      const { data, error } = await supabase.rpc("import_tmdb_movie", {
        p_tmdb_id: String(input.tmdbId),
        p_imdb_id: input.imdbId,
        p_admin_user_id: input.adminUserId,
        p_data: input.data,
      })
      if (error?.code === "PGRST202") {
        throw new Error("TMDB import requires migration 081_import_tmdb_movie.sql in Supabase")
      }
      if (error) throw new Error(error.message)
      return fictionImportResultSchema.parse(data)
    },
  }
}
