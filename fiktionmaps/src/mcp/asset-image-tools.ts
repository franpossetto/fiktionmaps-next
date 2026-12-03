import { z } from "zod"
import { after } from "next/server"
import { revalidateTag } from "next/cache"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import type { EntityType } from "@/lib/asset-images/image-variant-service"
import { uploadEntityImage } from "@/lib/asset-images/image-variant-service"
import { createFictionExternalIdsSupabaseAdapter } from "@/src/fiction-external-ids/infrastructure/supabase/fiction-external-ids.repository.impl"
import { createFictionsSupabaseAdapter } from "@/src/fictions/infrastructure/supabase/fiction.repository.impl"
import { createPlaceImportSupabaseAdapter } from "@/src/places/infrastructure/supabase/place-import.repository.impl"
import { getTmdbProvider } from "@/src/tmdb/infrastructure/get-tmdb-provider"
import {
  repairCatalogImageUseCase,
  type UploadAllVariantsInput,
} from "@/src/asset-images/application/repair-catalog-image.usecase"
import { catalogToolResult } from "@/src/mcp/catalog-tool-result"
import { downloadRemoteImageFile } from "@/src/mcp/download-remote-image"
import { downloadPlaceImage } from "@/src/mcp/place-image-jobs"
import type { CatalogMcpContext } from "@/src/mcp/register-catalog-tools"

const REPAIR_IMAGE_TOOL = "repair_image"

/** Places need a short side of at least 800px (same rule as attach_place_image). */
async function loadImage(url: string, entityType: EntityType): Promise<File> {
  const file =
    entityType === "place"
      ? await downloadPlaceImage(url, "place-image.jpg")
      : await downloadRemoteImageFile(url, "fiction-image.jpg")
  if (!file) throw new Error("Could not download the image")
  return file
}

export function registerAssetImageTools(server: McpServer, ctx: CatalogMcpContext): void {
  const getSession = async () => ctx.supabase

  server.registerTool(
    REPAIR_IMAGE_TOOL,
    {
      title: "Repair catalog image",
      annotations: { readOnlyHint: false, destructiveHint: false },
      description:
        "Rebuild the photos of a fiction or of one of its places when their variants failed to generate. Requires an authorized administrator. Finds the original image again and regenerates every variant from it, replacing the current ones. Fiction (cover and banner): by default takes the original poster and backdrop from TMDB; if the original cannot be downloaded, it uses the size the import used and reports source tmdb-fallback. Or pass imageUrl with role (cover or banner) to use another https image. Place (avatar): the original is not stored, so imageUrl is required (at least 800px on its short side). The download runs in this call, so a bad image is reported at once; encoding runs after the response and returns status queued with the source used; check the image on the site afterwards.",
      inputSchema: {
        fictionSlug: z.string().trim().min(1).describe("Fiction slug, for example inception"),
        placeSlug: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Place slug within that fiction. Omit to repair the fiction's images."),
        role: z
          .enum(["cover", "banner"])
          .optional()
          .describe("Fiction image to repair. Omit to repair both. Required with imageUrl when placeSlug is omitted."),
        imageUrl: z
          .string()
          .trim()
          .url()
          .optional()
          .describe("https URL of the original image. Required for a place. For a fiction, replaces the TMDB image."),
      },
    },
    async (input) => {
      const result = await repairCatalogImageUseCase(input, {
        fictions: createFictionsSupabaseAdapter(getSession),
        places: createPlaceImportSupabaseAdapter(getSession),
        externalIds: createFictionExternalIdsSupabaseAdapter(getSession),
        tmdb: getTmdbProvider(),
        loadImage,
        uploadAllVariants: async (upload: UploadAllVariantsInput) => {
          const uploaded = await uploadEntityImage({
            entityType: upload.entityType,
            entityId: upload.entityId,
            role: upload.role,
            variants: upload.variants,
            file: upload.file,
            replace: true,
            focus: upload.focus,
            codec: "avif",
            supabase: ctx.supabase,
          })
          if (!uploaded.success) return { success: false, error: uploaded.error }
          // Runs after the new objects exist. Cached pages keep the old URLs until their tag is invalidated.
          revalidateTag(upload.entityType === "place" ? "places" : "fictions", { expire: 0 })
          return { success: true }
        },
        schedule: (job) => {
          after(job)
        },
      })

      console.info("[mcp] repair image", {
        userId: ctx.userId,
        tool: REPAIR_IMAGE_TOOL,
        fictionSlug: result.fiction.slug,
        placeSlug: result.place?.slug ?? null,
        targets: result.targets.map((target) => ({ role: target.role, status: target.status })),
      })

      return catalogToolResult({
        success: result.targets.every((target) => target.status === "queued"),
        ...result,
      })
    },
  )
}
