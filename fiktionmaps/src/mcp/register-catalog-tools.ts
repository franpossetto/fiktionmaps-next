import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/supabase/database.types"
import { registerFictionCatalogTools } from "@/src/mcp/fiction-catalog-tools"
import { registerPlaceCatalogTools } from "@/src/mcp/place-catalog-tools"
import { registerSceneCatalogTools } from "@/src/mcp/scene-catalog-tools"
import { registerPlaceImportTools } from "@/src/mcp/place-import-tools"
import { registerTmdbCatalogTools } from "@/src/mcp/tmdb-catalog-tools"
import { registerAssetImageTools } from "@/src/mcp/asset-image-tools"

export const CATALOG_TOOL_NAMES = [
  "search_catalog",
  "get_fiction",
  "list_fiction_places",
  "get_place",
  "list_scenes",
  "preview_tmdb_movies",
  "import_tmdb_movies",
  "preview_fiction_places",
  "import_fiction_places",
  "attach_place_image",
  "repair_image",
] as const

/** The signed-in Supabase session. Tools that write use this client, so RLS applies. */
export type CatalogMcpContext = {
  supabase: SupabaseClient<Database>
  userId: string
}

export function createCatalogMcpServer(ctx: CatalogMcpContext): McpServer {
  const server = new McpServer({
    name: "fiktionmaps",
    version: "0.1.0",
  })
  registerFictionCatalogTools(server)
  registerPlaceCatalogTools(server)
  registerSceneCatalogTools(server)
  registerTmdbCatalogTools(server, ctx)
  registerPlaceImportTools(server, ctx)
  registerAssetImageTools(server, ctx)
  return server
}
