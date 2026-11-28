import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { GET_FICTION_TOOL, registerFictionCatalogTools } from "@/src/mcp/fiction-catalog-tools"
import {
  GET_PLACE_TOOL,
  LIST_FICTION_PLACES_TOOL,
  SEARCH_CATALOG_TOOL,
  registerPlaceCatalogTools,
} from "@/src/mcp/place-catalog-tools"
import { LIST_SCENES_TOOL, registerSceneCatalogTools } from "@/src/mcp/scene-catalog-tools"
import {
  IMPORT_TMDB_MOVIES_TOOL,
  PREVIEW_TMDB_MOVIES_TOOL,
  registerTmdbCatalogTools,
} from "@/src/mcp/tmdb-catalog-tools"

export const CATALOG_TOOL_NAMES = [
  SEARCH_CATALOG_TOOL,
  GET_FICTION_TOOL,
  LIST_FICTION_PLACES_TOOL,
  GET_PLACE_TOOL,
  LIST_SCENES_TOOL,
  PREVIEW_TMDB_MOVIES_TOOL,
  IMPORT_TMDB_MOVIES_TOOL,
] as const

export type CreateCatalogMcpServerOptions = {
  request: Request
}

export function createCatalogMcpServer(options: CreateCatalogMcpServerOptions): McpServer {
  const server = new McpServer({
    name: "fiktionmaps",
    version: "0.1.0",
  })
  registerFictionCatalogTools(server)
  registerPlaceCatalogTools(server)
  registerSceneCatalogTools(server)
  registerTmdbCatalogTools(server, { request: options.request })
  return server
}
