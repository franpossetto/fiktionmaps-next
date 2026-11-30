import { z } from "zod"
import { after } from "next/server"
import { revalidateTag } from "next/cache"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { createCitiesSupabaseAdapter } from "@/src/cities/infrastructure/supabase/city.repository.impl"
import { createFictionsSupabaseAdapter } from "@/src/fictions/infrastructure/supabase/fiction.repository.impl"
import { getGeocodingProvider } from "@/src/hunts/infrastructure/geocoding/get-geocoding-provider"
import type { HuntGeocodingResult } from "@/src/hunts/domain/geocoding.port"
import { attachPlaceImageUseCase } from "@/src/places/application/attach-place-image.usecase"
import {
  importFictionPlacesUseCase,
  type PlaceImageJob,
} from "@/src/places/application/import-fiction-places.usecase"
import { previewFictionPlacesUseCase } from "@/src/places/application/preview-fiction-places.usecase"
import type { PlaceGeocoderPort } from "@/src/places/domain/place-geocoder.port"
import { researchedFictionPlaceSchema } from "@/src/places/domain/place-import.schemas"
import { createPlaceImportSupabaseAdapter } from "@/src/places/infrastructure/supabase/place-import.repository.impl"
import { briefText, catalogToolResult } from "@/src/mcp/catalog-tool-result"
import { placeCatalogUrl } from "@/src/mcp/catalog-urls"
import { processPlaceImageJobs } from "@/src/mcp/place-image-jobs"
import type { CatalogMcpContext } from "@/src/mcp/register-catalog-tools"

const PREVIEW_FICTION_PLACES_TOOL = "preview_fiction_places"
const IMPORT_FICTION_PLACES_TOOL = "import_fiction_places"
const ATTACH_PLACE_IMAGE_TOOL = "attach_place_image"

function placeGeocoder(): PlaceGeocoderPort {
  const geocoder = getGeocodingProvider()
  return {
    async geocode(query: string): Promise<HuntGeocodingResult | null> {
      return geocoder.geocode(query)
    },
  }
}

function scheduleJobsAfterResponse(jobs: PlaceImageJob[], ctx: CatalogMcpContext): void {
  if (jobs.length === 0) return
  const queued = [...jobs]
  after(async () => {
    await processPlaceImageJobs(queued, ctx.supabase)
  })
}

export function registerPlaceImportTools(server: McpServer, ctx: CatalogMcpContext): void {
  const getSession = async () => ctx.supabase

  server.registerTool(
    PREVIEW_FICTION_PLACES_TOOL,
    {
      title: "Preview researched places",
      annotations: { readOnlyHint: true },
      description:
        "Verify filming locations the assistant already researched on the web for one published fiction. Does not write. Geocodes each locationQuery and accepts the place only when the supplied coordinates are within 500m of that result. Rejects 0,0. alreadyInCatalog means a pending or approved place of this fiction is within 100m; a rejected place does not block. A place on another fiction within 100m is a warning. A missing city is reported and created later, still unpublished for the place. After the user confirms, call import_fiction_places with the same places.",
      inputSchema: {
        fictionSlug: z.string().trim().min(1).describe("Slug of a published fiction, for example inception"),
        places: z
          .array(researchedFictionPlaceSchema)
          .min(1)
          .max(20)
          .describe(
            "Places found on the web. Include the real name (80 characters max), why it belongs to the fiction, the address query, city, country, coordinates, an https image URL when one was found, and a Street View pose when one was found.",
          ),
      },
    },
    async ({ fictionSlug, places }) => {
      const result = await previewFictionPlacesUseCase(
        { fictionSlug, places },
        {
          fictions: createFictionsSupabaseAdapter(getSession),
          cities: createCitiesSupabaseAdapter(getSession),
          places: createPlaceImportSupabaseAdapter(getSession),
          geocoder: placeGeocoder(),
        },
      )
      return catalogToolResult({
        fiction: result.fiction
          ? { title: result.fiction.title, slug: result.fiction.slug }
          : null,
        error: result.error,
        count: result.candidates.length,
        candidates: result.candidates.map((candidate) => ({
          ...candidate,
          description: briefText(candidate.description),
          existingPlace: candidate.existingPlace
            ? {
                ...candidate.existingPlace,
                url:
                  result.fiction && candidate.existingPlace.published
                    ? placeCatalogUrl(result.fiction.slug, candidate.existingPlace.slug)
                    : null,
              }
            : null,
        })),
      })
    },
  )

  server.registerTool(
    IMPORT_FICTION_PLACES_TOOL,
    {
      title: "Import researched places",
      annotations: { readOnlyHint: false, destructiveHint: false },
      description:
        "Create a pending place and an mcp contribution from locations the user confirmed after preview_fiction_places. Requires an authorized administrator. Does not publish: the place stays inactive until it is approved in /contributions. Geocodes and compares again. A pending or approved place of that fiction within 100m is skipped. A rejected place does not block. A missing city is created in the same operation. Image download and AVIF variants run after the response; created places with an imageUrl return image: \"pending\". Check later with get_place or retry with attach_place_image. Pass only places the user confirmed.",
      inputSchema: {
        fictionSlug: z.string().trim().min(1).describe("Slug of the published fiction from the preview"),
        places: z
          .array(researchedFictionPlaceSchema)
          .min(1)
          .max(20)
          .describe("The confirmed places, with the same fields sent to preview_fiction_places"),
      },
    },
    async ({ fictionSlug, places }) => {
      const imageJobs: PlaceImageJob[] = []
      const results = await importFictionPlacesUseCase({ fictionSlug, places }, ctx.userId, {
        fictions: createFictionsSupabaseAdapter(getSession),
        cities: createCitiesSupabaseAdapter(getSession),
        places: createPlaceImportSupabaseAdapter(getSession),
        geocoder: placeGeocoder(),
        schedulePlaceImage: (job) => {
          imageJobs.push(job)
        },
      })

      scheduleJobsAfterResponse(imageJobs, ctx)

      const created = results.filter((result) => result.status === "created")
      if (created.length > 0) {
        revalidateTag("places", { expire: 0 })
        revalidateTag("cities", { expire: 0 })
        revalidateTag("contributions", { expire: 0 })
      }

      const failed = results.filter((result) => result.status === "error").length
      console.info("[mcp] import completed", {
        userId: ctx.userId,
        tool: IMPORT_FICTION_PLACES_TOOL,
        imported: created.length,
        failed,
        pendingImages: imageJobs.length,
      })

      return catalogToolResult({
        success: failed === 0,
        imported: created.length,
        skipped: results.filter((result) => result.status === "skipped").length,
        failed,
        results: results.map((result) => {
          if (result.status === "skipped" && result.placeSlug && result.published) {
            return { ...result, url: placeCatalogUrl(result.fictionSlug, result.placeSlug) }
          }
          return result
        }),
      })
    },
  )

  server.registerTool(
    ATTACH_PLACE_IMAGE_TOOL,
    {
      title: "Attach place image",
      annotations: { readOnlyHint: false, destructiveHint: false },
      description:
        "Attach or replace the avatar image of an existing place (including pending imports). Identify the place by fictionSlug + placeSlug (slugs are unique per fiction). Requires an authorized administrator. Downloads an https image of at least 800px on its short side and encodes AVIF variants after the response. Returns image: \"pending\" immediately. Use when import left a place without an image, or to retry a failed background upload.",
      inputSchema: {
        fictionSlug: z
          .string()
          .trim()
          .min(1)
          .describe("Fiction slug from import_fiction_places or the catalog"),
        placeSlug: z.string().trim().min(1).describe("Place slug within that fiction"),
        imageUrl: z
          .string()
          .trim()
          .url()
          .describe("https URL of the source image (short side at least 800px)"),
      },
    },
    async ({ fictionSlug, placeSlug, imageUrl }) => {
      const imageJobs: PlaceImageJob[] = []
      const result = await attachPlaceImageUseCase({ fictionSlug, placeSlug, imageUrl }, ctx.userId, {
        fictions: createFictionsSupabaseAdapter(getSession),
        places: createPlaceImportSupabaseAdapter(getSession),
        schedulePlaceImage: (job) => {
          imageJobs.push(job)
        },
      })

      scheduleJobsAfterResponse(imageJobs, ctx)

      console.info("[mcp] attach place image queued", {
        userId: ctx.userId,
        tool: ATTACH_PLACE_IMAGE_TOOL,
        placeId: result.placeId,
        fictionSlug: result.fictionSlug,
        placeSlug: result.placeSlug,
      })

      return catalogToolResult({
        success: true,
        ...result,
      })
    },
  )
}
