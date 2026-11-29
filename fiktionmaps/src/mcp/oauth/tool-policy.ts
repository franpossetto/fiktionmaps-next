import { mcpAuthMode } from "./config"

export const SEARCH_CATALOG_TOOL = "search_catalog"
export const GET_FICTION_TOOL = "get_fiction"
export const LIST_FICTION_PLACES_TOOL = "list_fiction_places"
export const GET_PLACE_TOOL = "get_place"
export const LIST_SCENES_TOOL = "list_scenes"
export const PREVIEW_TMDB_MOVIES_TOOL = "preview_tmdb_movies"
export const IMPORT_TMDB_MOVIES_TOOL = "import_tmdb_movies"

const publicTools = [
  SEARCH_CATALOG_TOOL, GET_FICTION_TOOL, LIST_FICTION_PLACES_TOOL,
  GET_PLACE_TOOL, LIST_SCENES_TOOL, PREVIEW_TMDB_MOVIES_TOOL,
] as const
export const CATALOG_TOOL_NAMES = [...publicTools, IMPORT_TMDB_MOVIES_TOOL] as const

export function toolRequiresOAuth(name: string): boolean {
  return !(publicTools as readonly string[]).includes(name)
}

export function toolSecurityMeta(name: typeof CATALOG_TOOL_NAMES[number]) {
  if (!toolRequiresOAuth(name)) return { securitySchemes: [{ type: "noauth" }] }
  return mcpAuthMode() === "oauth"
    ? { securitySchemes: [{ type: "oauth2", scopes: ["email"] }] }
    : {}
}
