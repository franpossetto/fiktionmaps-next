import { z } from "zod"
import type { FictionsRepositoryPort } from "@/src/fictions/domain/fiction.repository"
import type { PlaceImageJob } from "@/src/places/application/import-fiction-places.usecase"
import type { PlaceImportRepositoryPort } from "@/src/places/domain/place-import.repository"

const attachPlaceImageSchema = z.object({
  fictionSlug: z.string().trim().min(1).max(200),
  placeSlug: z.string().trim().min(1).max(200),
  imageUrl: z
    .string()
    .trim()
    .max(2000)
    .url()
    .refine((value) => value.startsWith("https://"), "Image URL must be https"),
})

export type AttachPlaceImageResult = {
  placeId: string
  placeSlug: string
  fictionSlug: string
  name: string
  image: "pending"
}

export type AttachPlaceImageDeps = {
  fictions: Pick<FictionsRepositoryPort, "getBySlug">
  places: Pick<PlaceImportRepositoryPort, "assertAdministrator" | "findByFictionIdAndSlug">
  schedulePlaceImage: (job: PlaceImageJob) => void
}

export async function attachPlaceImageUseCase(
  input: unknown,
  _userId: string,
  deps: AttachPlaceImageDeps,
): Promise<AttachPlaceImageResult> {
  const parsed = attachPlaceImageSchema.safeParse(input)
  if (!parsed.success) throw new Error("Provide fictionSlug, placeSlug, and an https imageUrl")

  await deps.places.assertAdministrator()
  const fiction = await deps.fictions.getBySlug(parsed.data.fictionSlug)
  if (!fiction) throw new Error("Fiction not found")

  const place = await deps.places.findByFictionIdAndSlug(fiction.id, parsed.data.placeSlug)
  if (!place) throw new Error("Place not found")

  deps.schedulePlaceImage({
    placeId: place.id,
    placeSlug: place.slug,
    imageUrl: parsed.data.imageUrl,
  })

  return {
    placeId: place.id,
    placeSlug: place.slug,
    fictionSlug: fiction.slug,
    name: place.name,
    image: "pending",
  }
}
