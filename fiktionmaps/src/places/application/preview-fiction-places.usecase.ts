import type { CitiesRepositoryPort } from "@/src/cities/domain/city.repository"
import type { FictionsRepositoryPort } from "@/src/fictions/domain/fiction.repository"
import { assessResearchedPlace } from "@/src/places/domain/place-import-assessment"
import type { PlacePointWithSource } from "@/src/places/domain/place-import-assessment"
import type { PlaceGeocoderPort } from "@/src/places/domain/place-geocoder.port"
import type { PlaceRelationKind } from "@/src/places/domain/place-relation-kind"
import type { FictionPlacePoint, PlaceImportRepositoryPort } from "@/src/places/domain/place-import.repository"
import {
  fictionPlaceImportBatchSchema,
  type ResearchedFictionPlace,
} from "@/src/places/domain/place-import.schemas"
import type { PlaceShootEnvironment } from "@/src/places/domain/place-shoot-environment"
import { resolveImportCity } from "@/src/places/application/resolve-import-city"

export type PreviewFictionPlaceCandidate = {
  ref: string
  name: string
  description: string
  imageUrl: string | null
  relationKind: PlaceRelationKind
  shootEnvironment: PlaceShootEnvironment | null
  importable: boolean
  alreadyInCatalog: boolean
  validationError: string | null
  latitude: number | null
  longitude: number | null
  formattedAddress: string | null
  city: string | null
  country: string | null
  cityExists: boolean
  citySlug: string | null
  warnings: string[]
  existingPlace: { name: string; slug: string; published: boolean } | null
}

export type PreviewFictionPlacesResult = {
  fiction: { id: string; title: string; slug: string } | null
  error: string | null
  candidates: PreviewFictionPlaceCandidate[]
}

export type PreviewFictionPlacesDeps = {
  fictions: Pick<FictionsRepositoryPort, "getBySlug" | "isApprovedActiveFiction">
  cities: Pick<CitiesRepositoryPort, "findByNameAndCountry">
  places: Pick<PlaceImportRepositoryPort, "listFictionPlacePoints" | "listCityPlacePoints">
  geocoder: PlaceGeocoderPort
}

function candidateBase(place: ResearchedFictionPlace, ref: string): PreviewFictionPlaceCandidate {
  return {
    ref,
    name: place.name,
    description: place.description,
    imageUrl: place.imageUrl ?? null,
    relationKind: place.relationKind,
    shootEnvironment: place.shootEnvironment ?? null,
    importable: false,
    alreadyInCatalog: false,
    validationError: null,
    latitude: null,
    longitude: null,
    formattedAddress: null,
    city: null,
    country: null,
    cityExists: false,
    citySlug: null,
    warnings: [],
    existingPlace: null,
  }
}

export async function previewFictionPlacesUseCase(
  input: unknown,
  deps: PreviewFictionPlacesDeps,
): Promise<PreviewFictionPlacesResult> {
  const parsed = fictionPlaceImportBatchSchema.safeParse(input)
  if (!parsed.success) throw new Error("Invalid place preview")

  const fiction = await deps.fictions.getBySlug(parsed.data.fictionSlug)
  if (!fiction) return { fiction: null, error: "Fiction not found", candidates: [] }
  const published = await deps.fictions.isApprovedActiveFiction(fiction.id)
  if (!published) {
    return {
      fiction: { id: fiction.id, title: fiction.title, slug: fiction.slug },
      error: "Fiction is not published",
      candidates: [],
    }
  }

  const existing = await deps.places.listFictionPlacePoints(fiction.id)
  const points: PlacePointWithSource[] = existing.map((point) => ({ ...point, source: "catalog" }))
  const cityPoints = new Map<string, FictionPlacePoint[]>()
  const candidates: PreviewFictionPlaceCandidate[] = []

  for (const [index, place] of parsed.data.places.entries()) {
    const ref = place.ref?.trim() || String(index + 1)
    const geocoded = await deps.geocoder.geocode(place.locationQuery)
    const resolved = geocoded
      ? await resolveImportCity(geocoded, place, (name, country) => deps.cities.findByNameAndCountry(name, country))
      : null
    let otherFictionPlaces: FictionPlacePoint[] = []
    if (resolved?.city) {
      const cached = cityPoints.get(resolved.city.id)
      otherFictionPlaces = cached ?? (await deps.places.listCityPlacePoints(resolved.city.id))
      if (!cached) cityPoints.set(resolved.city.id, otherFictionPlaces)
    }
    const assessment = assessResearchedPlace({
      fictionId: fiction.id,
      placeName: place.name,
      claimedLat: place.latitude,
      claimedLng: place.longitude,
      geocoded,
      city: resolved
        ? {
            name: resolved.name,
            country: resolved.country,
            region: resolved.region,
            id: resolved.city?.id ?? null,
            slug: resolved.city?.slug ?? null,
            lat: resolved.city?.lat ?? null,
            lng: resolved.city?.lng ?? null,
          }
        : null,
      existing: points,
      otherFictionPlaces,
    })

    const row = candidateBase(place, ref)
    row.importable = assessment.importable
    row.alreadyInCatalog = assessment.alreadyInCatalog
    row.validationError = assessment.validationError
    row.warnings = assessment.warnings
    row.existingPlace = assessment.existing
      ? {
          name: assessment.existing.name,
          slug: assessment.existing.slug,
          published: assessment.existing.published,
        }
      : null
    if (assessment.verified) {
      row.latitude = assessment.verified.latitude
      row.longitude = assessment.verified.longitude
      row.formattedAddress = assessment.verified.formattedAddress
      row.city = assessment.verified.cityName
      row.country = assessment.verified.country
      row.cityExists = Boolean(assessment.verified.cityId)
      row.citySlug = assessment.verified.citySlug
    }
    candidates.push(row)

    if (assessment.importable && assessment.verified) {
      points.push({
        id: `batch:${ref}`,
        fictionId: fiction.id,
        name: place.name,
        slug: "",
        lat: assessment.verified.latitude,
        lng: assessment.verified.longitude,
        active: false,
        status: "pending",
        source: "batch",
      })
    }
  }

  return {
    fiction: { id: fiction.id, title: fiction.title, slug: fiction.slug },
    error: null,
    candidates,
  }
}
