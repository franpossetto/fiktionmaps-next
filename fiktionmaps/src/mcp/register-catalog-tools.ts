import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import type { McpOAuthAuthorization } from "@/src/mcp-auth/domain/mcp-authorization"
import { registerFictionCatalogTools } from "@/src/mcp/fiction-catalog-tools"
import { registerPlaceCatalogTools } from "@/src/mcp/place-catalog-tools"
import { registerSceneCatalogTools } from "@/src/mcp/scene-catalog-tools"
import { registerTmdbCatalogTools } from "@/src/mcp/tmdb-catalog-tools"

export { CATALOG_TOOL_NAMES } from "@/src/mcp/oauth/tool-policy"

export type CreateCatalogMcpServerOptions = {
  request: Request
  authorizeOAuth?: () => Promise<McpOAuthAuthorization>
}

export function createCatalogMcpServer(options: CreateCatalogMcpServerOptions): McpServer {
  const server = new McpServer({
    name: "fiktionmaps",
    version: "0.1.0",
  })
  registerFictionCatalogTools(server)
  registerPlaceCatalogTools(server)
  registerSceneCatalogTools(server)
  registerTmdbCatalogTools(server, options)
  return server
}
