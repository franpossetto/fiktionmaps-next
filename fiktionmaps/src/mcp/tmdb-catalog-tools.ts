import { z } from "zod"
import { revalidateTag } from "next/cache"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { createAnonymousClient } from "@/lib/supabase/server"
import { createServiceClient } from "@/lib/supabase/service"
import { THUMB_UPLOAD_VARIANTS } from "@/lib/asset-images/variant-sizes"
import { uploadEntityImage } from "@/lib/asset-images/image-variant-service"
import { createContributionsSupabaseAdapter } from "@/src/contributions/infrastructure/supabase/contribution.repository.impl"
import { createFictionExternalIdsSupabaseAdapter } from "@/src/fiction-external-ids/infrastructure/supabase/fiction-external-ids.repository.impl"
import { createFictionImportSupabaseAdapter } from "@/src/fictions/infrastructure/supabase/fiction-import.repository.impl"
import { previewTmdbMoviesUseCase } from "@/src/fictions/application/preview-tmdb-movies.usecase"
import { importTmdbMoviesUseCase } from "@/src/fictions/application/import-tmdb-movies.usecase"
import { getTmdbProvider } from "@/src/tmdb/infrastructure/get-tmdb-provider"
import { resolveMcpAdminAuth } from "@/src/mcp/mcp-admin-auth"
import { downloadRemoteImageFile } from "@/src/mcp/download-remote-image"
import { briefText, catalogToolResult } from "@/src/mcp/catalog-tool-result"
import { fictionCatalogUrl } from "@/src/mcp/catalog-urls"
import { authorizeOAuthRequest } from "@/src/mcp/oauth/authorize-request"
import { getMcpOAuthConfig, mcpAuthMode, oauthChallenge } from "@/src/mcp/oauth/config"
import { PREVIEW_TMDB_MOVIES_TOOL, IMPORT_TMDB_MOVIES_TOOL, toolSecurityMeta } from "@/src/mcp/oauth/tool-policy"
import type { McpOAuthAuthorization } from "@/src/mcp-auth/domain/mcp-authorization"

export { PREVIEW_TMDB_MOVIES_TOOL, IMPORT_TMDB_MOVIES_TOOL }

export type TmdbCatalogToolsContext = {
  request: Request
  authorizeOAuth?: () => Promise<McpOAuthAuthorization>
}

const fictionExternalIdsRepoPublic = createFictionExternalIdsSupabaseAdapter(
  async () => createAnonymousClient(),
)

export function registerTmdbCatalogTools(
  server: McpServer,
  ctx: TmdbCatalogToolsContext,
): void {
  server.registerTool(
    PREVIEW_TMDB_MOVIES_TOOL,
    {
      title: "Preview TMDB movies",
      _meta: toolSecurityMeta(PREVIEW_TMDB_MOVIES_TOOL),
      description:
        "Search TMDB for movies to import. Returns title, year, overview, poster and import eligibility. alreadyInCatalog checks visible TMDB links only; import also checks IMDb and inactive fictions. Does not create anything. After the user confirms, call import_tmdb_movies with the chosen tmdbIds.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        query: z
          .string()
          .trim()
          .min(1)
          .describe("Movie or franchise search text, for example Harry Potter"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .describe("Max candidates to return (default 20)"),
      },
    },
    async ({ query, limit }) => {
      const candidates = await previewTmdbMoviesUseCase(
        query,
        {
          tmdb: getTmdbProvider(),
          fictionExternalIds: fictionExternalIdsRepoPublic,
        },
        limit ?? 20,
      )

      return catalogToolResult({
        query,
        count: candidates.length,
        candidates: candidates.map((c) => ({
          tmdbId: c.tmdbId,
          title: c.title,
          year: c.year,
          overview: briefText(c.overview),
          posterUrl: c.posterUrl,
          alreadyInCatalog: c.alreadyInCatalog,
          importable: c.importable,
          validationError: c.validationError,
          existingUrl: c.existingFictionSlug ? fictionCatalogUrl(c.existingFictionSlug) : null,
        })),
      })
    },
  )

  server.registerTool(
    IMPORT_TMDB_MOVIES_TOOL,
    {
      title: "Import TMDB movies",
      _meta: toolSecurityMeta(IMPORT_TMDB_MOVIES_TOOL),
      description:
        "Create published fictions from confirmed TMDB movie ids. Requires an authorized administrator connection. Resolves TMDB/IMDb duplicates including inactive fictions without reactivating them. Cover/contribution failures return created with warnings; retrying skips the saved fiction. Call preview_tmdb_movies first and only pass tmdbIds the user confirmed.",
      annotations: { readOnlyHint: false, destructiveHint: false },
      inputSchema: {
        tmdbIds: z
          .array(z.number().int().positive())
          .min(1)
          .max(20)
          .describe("TMDB movie ids confirmed by the user from preview_tmdb_movies"),
      },
    },
    async ({ tmdbIds }) => {
      const mode = mcpAuthMode()
      const auth = mode === "oauth"
        ? await (ctx.authorizeOAuth?.() ?? authorizeOAuthRequest(ctx.request))
        : mode === "legacy" ? resolveMcpAdminAuth(ctx.request)
          : { ok: false as const, error: "MCP imports are disabled" }
      if (!auth.ok) {
        const result = { ...catalogToolResult({ success: false, error: auth.error }), isError: true }
        if (mode === "oauth" && "status" in auth && auth.status === 401) {
          return { ...result, _meta: { "mcp/www_authenticate": [oauthChallenge(getMcpOAuthConfig(), true)] } }
        }
        return result
      }

      const service = createServiceClient()
      const getService = async () => service
      const fictionImportRepo = createFictionImportSupabaseAdapter(getService)
      const contributionsRepo = createContributionsSupabaseAdapter(getService)

      const results = await importTmdbMoviesUseCase(tmdbIds, auth.adminUserId, {
        tmdb: getTmdbProvider(),
        fictionImportRepo,
        contributionsRepo,
        downloadImageFile: downloadRemoteImageFile,
        uploadFictionImage: async (input) => {
          const uploaded = await uploadEntityImage({
            entityType: "fiction",
            entityId: input.fictionId,
            role: input.role,
            variants: THUMB_UPLOAD_VARIANTS,
            file: input.file,
            replace: true,
            focus: input.focus,
            codec: "avif",
            supabase: service,
          })
          if (!uploaded.success) {
            throw new Error(uploaded.error)
          }
        },
      })

      const created = results.filter((r) => r.status === "created")
      if (created.length > 0) {
        revalidateTag("fictions", { expire: 0 })
        revalidateTag("contributions", { expire: 0 })
        revalidateTag("profiles", { expire: 0 })
      }

      const failed = results.filter((r) => r.status === "error").length
      if (mode === "oauth" && "clientId" in auth) {
        console.info("[mcp] import completed", {
          requestId: crypto.randomUUID(), userId: auth.adminUserId, clientId: auth.clientId,
          tool: IMPORT_TMDB_MOVIES_TOOL, imported: created.length, failed,
        })
      }
      return catalogToolResult({
        success: failed === 0,
        imported: created.length,
        skipped: results.filter((r) => r.status === "skipped").length,
        failed,
        results: results.map((r) => {
          if (r.status === "created") {
            return {
              ...r,
              url: fictionCatalogUrl(r.fictionSlug),
            }
          }
          if (r.status === "skipped" && r.fictionSlug && r.published) {
            return {
              ...r,
              url: fictionCatalogUrl(r.fictionSlug),
            }
          }
          return r
        }),
      })
    },
  )
}
