import { z } from "zod"
import { latitudeSchema, longitudeSchema } from "@/lib/validation/primitives"
import {
  PLACE_RELATION_KIND_DEFAULT,
  placeRelationKindSchema,
} from "@/src/places/domain/place-relation-kind"
import { placeShootEnvironmentSchema } from "@/src/places/domain/place-shoot-environment"

const httpsUrlSchema = z
  .string()
  .trim()
  .max(2000)
  .url()
  .refine((value) => value.startsWith("https://"), "Image URL must be https")

/** Street View pose. Heading matches the database check: 0 inclusive, 360 exclusive. */
export const importStreetViewSchema = z.object({
  latitude: latitudeSchema,
  longitude: longitudeSchema,
  heading: z.number().gte(0).lt(360),
  pitch: z.number().gte(-90).lte(90),
  fov: z.number().gte(10).lte(120),
  panoId: z.string().trim().min(1).max(200).nullable().optional(),
})

/** A filming location the assistant researched on the web. The server verifies it. */
export const researchedFictionPlaceSchema = z.object({
  ref: z.string().trim().min(1).max(80).optional(),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(5000),
  locationQuery: z.string().trim().min(1).max(500),
  city: z.string().trim().min(1).max(120),
  country: z.string().trim().min(1).max(120),
  latitude: latitudeSchema,
  longitude: longitudeSchema,
  imageUrl: httpsUrlSchema.nullable().optional(),
  relationKind: placeRelationKindSchema.optional().default(PLACE_RELATION_KIND_DEFAULT),
  shootEnvironment: placeShootEnvironmentSchema.nullable().optional(),
  streetView: importStreetViewSchema.nullable().optional(),
})

export const fictionPlaceImportBatchSchema = z.object({
  fictionSlug: z.string().trim().min(1).max(200),
  places: z.array(researchedFictionPlaceSchema).min(1).max(20),
})

export type ResearchedFictionPlace = z.infer<typeof researchedFictionPlaceSchema>
export type FictionPlaceImportBatch = z.infer<typeof fictionPlaceImportBatchSchema>
export type ImportStreetView = z.infer<typeof importStreetViewSchema>

export const fictionPlaceImportResultSchema = z.object({
  created: z.boolean(),
  contributionId: z.string().uuid().nullable(),
  cityId: z.string().uuid().nullable(),
  place: z.object({
    id: z.string().uuid(),
    slug: z.string(),
    name: z.string(),
    active: z.boolean(),
    status: z.enum(["pending", "approved", "rejected"]),
  }),
})

export type FictionPlaceImportResult = z.infer<typeof fictionPlaceImportResultSchema>
