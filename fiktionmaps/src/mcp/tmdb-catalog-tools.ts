import { z } from "zod"
import { revalidateTag } from "next/cache"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { createAnonymousClient } from "@/lib/supabase/server"
import { BANNER_UPLOAD_VARIANTS, THUMB_UPLOAD_VARIANTS } from "@/lib/asset-images/variant-sizes"
import { uploadEntityImage } from "@/lib/asset-images/image-variant-service"
import { createContributionsSupabaseAdapter } from "@/src/contributions/infrastructure/supabase/contribution.repository.impl"
import { createFictionExternalIdsSupabaseAdapter } from "@/src/fiction-external-ids/infrastructure/supabase/fiction-external-ids.repository.impl"
import { createFictionImportSupabaseAdapter } from "@/src/fictions/infrastructure/supabase/fiction-import.repository.impl"
import { createFictionsSupabaseAdapter } from "@/src/fictions/infrastructure/supabase/fiction.repository.impl"
import { previewTmdbMoviesUseCase } from "@/src/fictions/application/preview-tmdb-movies.usecase"
import { importTmdbMoviesUseCase } from "@/src/fictions/application/import-tmdb-movies.usecase"
import { createPersonsSupabaseAdapter } from "@/src/persons/infrastructure/supabase/person.repository.impl"
import { getTmdbProvider } from "@/src/tmdb/infrastructure/get-tmdb-provider"
import { downloadRemoteImageFile } from "@/src/mcp/download-remote-image"
import { briefText, catalogToolResult } from "@/src/mcp/catalog-tool-result"
import { fictionCatalogUrl } from "@/src/mcp/catalog-urls"
import type { CatalogMcpContext } from "@/src/mcp/register-catalog-tools"

const PREVIEW_TMDB_MOVIES_TOOL = "preview_tmdb_movies"
const IMPORT_TMDB_MOVIES_TOOL = "import_tmdb_movies"

const tmdbMediaTypeSchema = z
  .enum(["movie", "tv"])
  .optional()
  .describe('TMDB media kind: "movie" (default) or "tv" for series')

const fictionExternalIdsRepoPublic = createFictionExternalIdsSupabaseAdapter(
  async () => createAnonymousClient(),
)

export function registerTmdbCatalogTools(
  server: McpServer,
  ctx: CatalogMcpContext,
): void {
  server.registerTool(
    PREVIEW_TMDB_MOVIES_TOOL,
    {
      title: "Preview TMDB titles",
      description:
        "Search TMDB for movies or TV series to import. Pass type \"tv\" for series (default movie). Returns title, year, overview, poster, backdropUrl and import eligibility. alreadyInCatalog checks visible TMDB links only; import also checks IMDb and inactive fictions. Does not create anything. After the user confirms, call import_tmdb_movies with the chosen tmdbIds and the same type.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        query: z
          .string()
          .trim()
          .min(1)
          .describe("Title or franchise search text, for example Harry Potter or Fargo"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .describe("Max candidates to return (default 20)"),
        type: tmdbMediaTypeSchema,
      },
    },
    async ({ query, limit, type }) => {
      const mediaType = type ?? "movie"
      const candidates = await previewTmdbMoviesUseCase(
        query,
        {
          tmdb: getTmdbProvider(),
          fictionExternalIds: fictionExternalIdsRepoPublic,
        },
        limit ?? 20,
        mediaType,
      )

      return catalogToolResult({
        query,
        type: mediaType,
        count: candidates.length,
        candidates: candidates.map((c) => ({
          tmdbId: c.tmdbId,
          title: c.title,
          year: c.year,
          overview: briefText(c.overview),
          posterUrl: c.posterUrl,
          backdropUrl: c.backdropUrl,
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
      title: "Import TMDB titles",
      description:
        "Create published fictions from confirmed TMDB ids. Pass type \"tv\" for series (default movie); use the same type as preview_tmdb_movies. Requires an authorized administrator connection. Resolves TMDB/IMDb duplicates including inactive fictions without reactivating them. TV series are stored under provider tmdb_tv so they never collide with a movie of the same numeric id. Saves the poster as cover and the backdrop as banner, and links directors (movies) or creators (series). Cover, banner, credit, or contribution failures return created with warnings; retrying skips the saved fiction. Call preview_tmdb_movies first and only pass tmdbIds the user confirmed.",
      annotations: { readOnlyHint: false, destructiveHint: false },
      inputSchema: {
        tmdbIds: z
          .array(z.number().int().positive())
          .min(1)
          .max(20)
          .describe("TMDB ids confirmed by the user from preview_tmdb_movies"),
        type: tmdbMediaTypeSchema,
      },
    },
    async ({ tmdbIds, type }) => {
      const mediaType = type ?? "movie"
      const getSession = async () => ctx.supabase
      const fictionImportRepo = createFictionImportSupabaseAdapter(getSession)
      const contributionsRepo = createContributionsSupabaseAdapter(getSession)
      const personsRepo = createPersonsSupabaseAdapter(getSession)
      const fictionsRepo = createFictionsSupabaseAdapter(getSession)

      const results = await importTmdbMoviesUseCase(tmdbIds, ctx.userId, {
        tmdb: getTmdbProvider(),
        fictionImportRepo,
        contributionsRepo,
        personsRepo,
        fictionsRepo,
        downloadImageFile: downloadRemoteImageFile,
        uploadFictionImage: async (input) => {
          const uploaded = await uploadEntityImage({
            entityType: "fiction",
            entityId: input.fictionId,
            role: input.role,
            variants: input.role === "cover" ? THUMB_UPLOAD_VARIANTS : BANNER_UPLOAD_VARIANTS,
            file: input.file,
            replace: true,
            focus: input.focus,
            codec: "avif",
            supabase: ctx.supabase,
          })
          if (!uploaded.success) {
            throw new Error(uploaded.error)
          }
        },
      }, mediaType)

      const created = results.filter((r) => r.status === "created")
      if (created.length > 0) {
        revalidateTag("fictions", { expire: 0 })
        revalidateTag("contributions", { expire: 0 })
        revalidateTag("profiles", { expire: 0 })
        revalidateTag("persons", { expire: 0 })
      }

      const failed = results.filter((r) => r.status === "error").length
      console.info("[mcp] import completed", {
        userId: ctx.userId,
        tool: IMPORT_TMDB_MOVIES_TOOL,
        type: mediaType,
        imported: created.length,
        failed,
      })
      return catalogToolResult({
        success: failed === 0,
        type: mediaType,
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
