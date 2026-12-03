import { z } from "zod"
import { DEFAULT_IMAGE_FOCUS } from "@/lib/asset-images/image-focus"
import type { EntityType, ImageRole } from "@/lib/asset-images/image-variant-service"
import {
  BANNER_UPLOAD_VARIANTS,
  THUMB_UPLOAD_VARIANTS,
  type ImageVariant,
} from "@/lib/asset-images/variant-sizes"
import { FICTION_EXTERNAL_ID_PROVIDER } from "@/src/fiction-external-ids/domain/fiction-external-id.entity"
import type { FictionExternalIdsRepositoryPort } from "@/src/fiction-external-ids/domain/fiction-external-ids.repository"
import type { FictionsRepositoryPort } from "@/src/fictions/domain/fiction.repository"
import type { PlaceImportRepositoryPort } from "@/src/places/domain/place-import.repository"
import type { TmdbPort } from "@/src/tmdb/domain/tmdb.port"

const repairCatalogImageSchema = z
  .object({
    fictionSlug: z.string().trim().min(1).max(200),
    placeSlug: z.string().trim().min(1).max(200).optional(),
    role: z.enum(["cover", "banner"]).optional(),
    imageUrl: z
      .string()
      .trim()
      .max(2000)
      .url()
      .refine((value) => value.startsWith("https://"), "Image URL must be https")
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.placeSlug && value.role) {
      ctx.addIssue({
        code: "custom",
        message: "role applies only to fiction images; omit it when placeSlug is set",
      })
    }
    if (value.placeSlug && !value.imageUrl) {
      ctx.addIssue({
        code: "custom",
        message: "imageUrl is required for a place: its original image is not stored",
      })
    }
    if (value.imageUrl && !value.placeSlug && !value.role) {
      ctx.addIssue({
        code: "custom",
        message: "imageUrl for a fiction needs role (cover or banner)",
      })
    }
  })

export type ImageSource = "imageUrl" | "tmdb-original" | "tmdb-fallback"

export type UploadAllVariantsInput = {
  entityType: EntityType
  entityId: string
  role: ImageRole
  variants: readonly ImageVariant[]
  file: File
  focus: { x: number; y: number }
}

export type RepairCatalogImageDeps = {
  fictions: Pick<FictionsRepositoryPort, "getBySlug">
  places: Pick<PlaceImportRepositoryPort, "assertAdministrator" | "findByFictionIdAndSlug">
  externalIds: Pick<FictionExternalIdsRepositoryPort, "listForFiction">
  tmdb: Pick<TmdbPort, "getMovie" | "getTv">
  /** Download and validate the image. Throws when it cannot be used. */
  loadImage: (url: string, entityType: EntityType) => Promise<File>
  /** Encode and store every variant of the role, replacing the previous set. */
  uploadAllVariants: (
    input: UploadAllVariantsInput,
  ) => Promise<{ success: true } | { success: false; error: string }>
  /** Runs the encode work after the response is sent. */
  schedule: (job: () => Promise<void>) => void
}

export type RepairCatalogImageTargetResult =
  | {
      entityType: EntityType
      role: ImageRole
      /** Image downloaded; variants are being generated after the response. */
      status: "queued"
      source: ImageSource
    }
  | { entityType: EntityType; role: ImageRole; status: "error"; error: string }

export type RepairCatalogImageResult = {
  fiction: { title: string; slug: string }
  place: { name: string; slug: string } | null
  targets: RepairCatalogImageTargetResult[]
}

type Candidate = { url: string; source: ImageSource }

type RepairTarget = {
  entityType: EntityType
  entityId: string
  role: ImageRole
  /** Tried in order; the first one that downloads wins. */
  candidates: Candidate[]
}

function variantsForRole(role: ImageRole): readonly ImageVariant[] {
  return role === "banner" ? BANNER_UPLOAD_VARIANTS : THUMB_UPLOAD_VARIANTS
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/** TMDB poster and backdrop of a fiction: full size first, then the size the import used. */
async function tmdbImagesForFiction(
  fictionId: string,
  deps: Pick<RepairCatalogImageDeps, "externalIds" | "tmdb">,
): Promise<Record<"cover" | "banner", Candidate[]>> {
  const ids = await deps.externalIds.listForFiction(fictionId)
  const tv = ids.find((item) => item.provider === FICTION_EXTERNAL_ID_PROVIDER.TMDB_TV)
  const movie = ids.find((item) => item.provider === FICTION_EXTERNAL_ID_PROVIDER.TMDB)
  const link = tv ?? movie
  const tmdbId = link ? Number(link.externalId) : NaN
  if (!link || !Number.isInteger(tmdbId)) {
    throw new Error("This fiction has no TMDB id; pass imageUrl and role")
  }
  const details = tv ? await deps.tmdb.getTv(tmdbId) : await deps.tmdb.getMovie(tmdbId)
  if (!details) throw new Error("TMDB no longer has this title; pass imageUrl and role")

  const candidatesFor = (
    original: string | null,
    fallback: string | null,
  ): Candidate[] => {
    if (!original) return []
    const list: Candidate[] = [{ url: original, source: "tmdb-original" }]
    if (fallback && fallback !== original) list.push({ url: fallback, source: "tmdb-fallback" })
    return list
  }
  return {
    cover: candidatesFor(details.posterOriginalUrl, details.posterUrl),
    banner: candidatesFor(details.backdropOriginalUrl, details.backdropUrl),
  }
}

/**
 * Finds the original image again and rebuilds every variant from it.
 * Fiction: TMDB original (falls back to the import size only when the original cannot be downloaded),
 * or imageUrl with role. Place: imageUrl (the original is not stored).
 * The download runs in the request, so a bad image is reported at once; encoding runs after the response.
 */
export async function repairCatalogImageUseCase(
  input: unknown,
  deps: RepairCatalogImageDeps,
): Promise<RepairCatalogImageResult> {
  const parsed = repairCatalogImageSchema.safeParse(input)
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Invalid input")
  }
  const { fictionSlug, placeSlug, role, imageUrl } = parsed.data

  await deps.places.assertAdministrator()
  const fiction = await deps.fictions.getBySlug(fictionSlug)
  if (!fiction) throw new Error("Fiction not found")

  let place: { id: string; slug: string; name: string } | null = null
  let targets: RepairTarget[]
  if (placeSlug) {
    place = await deps.places.findByFictionIdAndSlug(fiction.id, placeSlug)
    if (!place) throw new Error("Place not found")
    targets = [
      {
        entityType: "place",
        entityId: place.id,
        role: "avatar",
        candidates: imageUrl ? [{ url: imageUrl, source: "imageUrl" }] : [],
      },
    ]
  } else if (imageUrl && role) {
    targets = [
      {
        entityType: "fiction",
        entityId: fiction.id,
        role,
        candidates: [{ url: imageUrl, source: "imageUrl" }],
      },
    ]
  } else {
    const tmdb = await tmdbImagesForFiction(fiction.id, deps)
    const roles: Array<"cover" | "banner"> = role ? [role] : ["cover", "banner"]
    targets = roles.map((r) => ({
      entityType: "fiction",
      entityId: fiction.id,
      role: r,
      candidates: tmdb[r],
    }))
  }

  const results: RepairCatalogImageTargetResult[] = []
  const jobs: Array<() => Promise<void>> = []

  for (const target of targets) {
    const { entityType, entityId, role: targetRole } = target
    if (target.candidates.length === 0) {
      results.push({
        entityType,
        role: targetRole,
        status: "error",
        error:
          entityType === "fiction"
            ? `TMDB has no image for ${targetRole}; pass imageUrl and role`
            : "No image; pass imageUrl",
      })
      continue
    }

    const failures: string[] = []
    let loaded: { file: File; source: ImageSource } | null = null
    for (const candidate of target.candidates) {
      try {
        loaded = { file: await deps.loadImage(candidate.url, entityType), source: candidate.source }
        break
      } catch (err) {
        failures.push(`${candidate.source}: ${errorMessage(err)}`)
      }
    }

    if (!loaded) {
      results.push({ entityType, role: targetRole, status: "error", error: failures.join("; ") })
      continue
    }

    const { file, source } = loaded
    jobs.push(async () => {
      const outcome = await deps.uploadAllVariants({
        entityType,
        entityId,
        role: targetRole,
        variants: variantsForRole(targetRole),
        file,
        focus: { x: DEFAULT_IMAGE_FOCUS.x, y: DEFAULT_IMAGE_FOCUS.y },
      })
      if (!outcome.success) throw new Error(outcome.error)
    })
    results.push({ entityType, role: targetRole, status: "queued", source })
  }

  if (jobs.length > 0) {
    deps.schedule(async () => {
      for (const job of jobs) {
        try {
          await job()
        } catch (err) {
          console.warn("[mcp] repair image failed", {
            fictionSlug: fiction.slug,
            placeSlug: place?.slug ?? null,
            error: errorMessage(err),
          })
        }
      }
    })
  }

  return {
    fiction: { title: fiction.title, slug: fiction.slug },
    place: place ? { name: place.name, slug: place.slug } : null,
    targets: results,
  }
}
