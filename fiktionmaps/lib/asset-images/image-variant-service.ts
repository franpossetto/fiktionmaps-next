import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/supabase/database.types"
import { createClient } from "@/lib/supabase/server"
import { encodeImageVariant } from "./encode-image-variant"
import {
  DEFAULT_IMAGE_FOCUS,
  normalizeImageFocus,
  type ImageFocus,
} from "./image-focus"
import {
  ASSET_IMAGES_BUCKET,
  VARIANT_SIZES,
  type ImageCodec,
  type ImageVariant,
} from "./variant-sizes"

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024 // 10 MB
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"]

export type EntityType = "fiction" | "city" | "location" | "scene" | "profile" | "place" | "person"
export type ImageRole = "cover" | "banner" | "avatar" | "hero"

export interface UploadImageOptions {
  entityType: EntityType
  entityId: string
  role: ImageRole
  /** Variants to generate (e.g. ['sm', 'lg'] for cover; ['lg'] for banner). */
  variants: readonly ImageVariant[]
  file: File | Buffer
  /**
   * When true, replace existing rows for this (entity_type, entity_id, role) only
   * after the new variants are staged. On prepare failure the current avatar is kept.
   */
  replace?: boolean
  /** Focal point for object-position (0–100). Defaults to center. */
  focus?: ImageFocus
  /** Output codec. Defaults to webp (e.g. profile); fiction/place/contributions use avif. */
  codec?: ImageCodec
  /** Optional privileged/session client. Defaults to cookie `createClient()`. */
  supabase?: SupabaseClient<Database>
}

function storagePathFromPublicUrl(url: string | null | undefined): string | null {
  const pathMatch = url?.match(/\/storage\/v1\/object\/public\/[^/]+\/(.+)$/)
  return pathMatch?.[1] ?? null
}

async function removeStoragePaths(
  supabase: SupabaseClient<Database>,
  paths: readonly string[],
): Promise<void> {
  const unique = [...new Set(paths.filter(Boolean))]
  if (!unique.length) return
  try {
    await supabase.storage.from(ASSET_IMAGES_BUCKET).remove(unique)
  } catch {
    // Best-effort cleanup; ignore storage errors.
  }
}

/**
 * Generates image variants, uploads to Supabase Storage, and upserts asset_images rows.
 * Call from a Server Action with the user's uploaded file.
 *
 * With `replace: true`, new objects are staged first; DB rows switch only after that
 * succeeds, then old storage objects are removed. Prepare failures leave the prior avatar.
 */
export async function uploadEntityImage(options: UploadImageOptions): Promise<
  | { success: true; urls: Record<ImageVariant, string> }
  | { success: false; error: string }
> {
  const {
    entityType,
    entityId,
    role,
    variants,
    file,
    replace = true,
    codec = "webp",
    supabase: supabaseOverride,
  } = options
  const focus = normalizeImageFocus(
    options.focus?.x ?? DEFAULT_IMAGE_FOCUS.x,
    options.focus?.y ?? DEFAULT_IMAGE_FOCUS.y,
  )

  const buffer = Buffer.isBuffer(file) ? file : Buffer.from(await file.arrayBuffer())
  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    return { success: false, error: "File too large (max 10 MB)" }
  }

  const supabase = supabaseOverride ?? (await createClient())
  const basePath = `${entityType}/${entityId}/${role}`

  let existing: { id: string; url: string; variant: string }[] = []
  if (replace) {
    const { data } = await supabase
      .from("asset_images")
      .select("id, url, variant")
      .eq("entity_type", entityType)
      .eq("entity_id", entityId)
      .eq("role", role)
    existing = data ?? []
  }

  const version = Date.now()
  const stagedPaths: string[] = []

  try {
    const prepared = await Promise.all(
      variants.map(async (variant) => {
        const encoded = await encodeImageVariant(buffer, variant, codec)
        const fileName =
          variant === "xs"
            ? `xs_${VARIANT_SIZES.xs}_${version}.${encoded.extension}`
            : `${variant}_${version}.${encoded.extension}`
        const storagePath = `${basePath}/${fileName}`

        const { error: uploadError } = await supabase.storage
          .from(ASSET_IMAGES_BUCKET)
          .upload(storagePath, encoded.buffer, {
            contentType: encoded.contentType,
            upsert: true,
            cacheControl: "31536000",
          })

        if (uploadError) {
          throw new Error(`Upload failed: ${uploadError.message}`)
        }

        stagedPaths.push(storagePath)
        const { data: urlData } = supabase.storage.from(ASSET_IMAGES_BUCKET).getPublicUrl(storagePath)
        return {
          variant,
          url: urlData.publicUrl,
          insert: {
            entity_type: entityType,
            entity_id: entityId,
            role,
            variant,
            url: urlData.publicUrl,
            focus_x: focus.x,
            focus_y: focus.y,
          },
        }
      }),
    )

    const urls = Object.fromEntries(prepared.map((item) => [item.variant, item.url])) as Record<
      ImageVariant,
      string
    >
    const inserts = prepared.map((item) => item.insert)

    if (inserts.length) {
      const write = replace
        ? supabase.from("asset_images").upsert(inserts, {
            onConflict: "entity_type,entity_id,role,variant",
          })
        : supabase.from("asset_images").insert(inserts)
      const { error: writeError } = await write
      if (writeError) {
        await removeStoragePaths(supabase, stagedPaths)
        return { success: false, error: `Failed to save image records: ${writeError.message}` }
      }
    }

    if (replace) {
      const keptVariants = new Set(variants.map(String))
      const obsoleteIds = existing.filter((row) => !keptVariants.has(row.variant)).map((row) => row.id)
      if (obsoleteIds.length) {
        await supabase.from("asset_images").delete().in("id", obsoleteIds)
      }

      const newUrls = new Set(prepared.map((item) => item.url))
      const pathsToRemove = existing
        .filter((row) => !newUrls.has(row.url))
        .map((row) => storagePathFromPublicUrl(row.url))
        .filter((path): path is string => Boolean(path))
      await removeStoragePaths(supabase, pathsToRemove)
    }

    return { success: true, urls }
  } catch (err) {
    await removeStoragePaths(supabase, stagedPaths)
    return {
      success: false,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

/**
 * Validate file type and size for image upload (use before calling uploadEntityImage).
 */
export function validateImageFile(file: File): string | null {
  if (!ALLOWED_TYPES.includes(file.type)) {
    return "Invalid file type. Use JPEG, PNG, WebP or GIF."
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return "File too large (max 10 MB)."
  }
  return null
}
