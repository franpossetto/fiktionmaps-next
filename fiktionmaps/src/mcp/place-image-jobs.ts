import sharp from "sharp"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/supabase/database.types"
import { THUMB_UPLOAD_VARIANTS } from "@/lib/asset-images/variant-sizes"
import { uploadEntityImage } from "@/lib/asset-images/image-variant-service"
import type { PlaceImageJob } from "@/src/places/application/import-fiction-places.usecase"
import { downloadRemoteImageFile } from "@/src/mcp/download-remote-image"

const PLACE_IMAGE_MIN_SHORT_SIDE = 800

export async function downloadPlaceImage(url: string, fileName: string): Promise<File | null> {
  const file = await downloadRemoteImageFile(url, fileName)
  if (!file) return null
  const meta = await sharp(Buffer.from(await file.arrayBuffer())).metadata()
  const shortSide = Math.min(meta.width ?? 0, meta.height ?? 0)
  if (shortSide < PLACE_IMAGE_MIN_SHORT_SIDE) {
    throw new Error("Image is smaller than 800px on its short side")
  }
  return file
}

export async function processPlaceImageJob(
  job: PlaceImageJob,
  supabase: SupabaseClient<Database>,
): Promise<void> {
  const file = await downloadPlaceImage(job.imageUrl, `place-${job.placeSlug}.jpg`)
  if (!file) throw new Error("Could not download the image")
  const uploaded = await uploadEntityImage({
    entityType: "place",
    entityId: job.placeId,
    role: "avatar",
    variants: THUMB_UPLOAD_VARIANTS,
    file,
    replace: true,
    focus: { x: 50, y: 50 },
    codec: "avif",
    supabase,
  })
  if (!uploaded.success) throw new Error(uploaded.error)
}

/** Run jobs one place at a time; variants inside each job use Promise.all. */
export async function processPlaceImageJobs(
  jobs: readonly PlaceImageJob[],
  supabase: SupabaseClient<Database>,
): Promise<void> {
  for (const job of jobs) {
    try {
      await processPlaceImageJob(job, supabase)
    } catch (err) {
      console.warn("[mcp] place image failed", {
        placeId: job.placeId,
        placeSlug: job.placeSlug,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }
}
