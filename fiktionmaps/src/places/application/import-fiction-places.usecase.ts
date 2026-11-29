import { citySlugCandidates } from "@/src/cities/domain/city-slug"
import type { CitiesRepositoryPort } from "@/src/cities/domain/city.repository"
import type { FictionsRepositoryPort } from "@/src/fictions/domain/fiction.repository"
import { assessResearchedPlace } from "@/src/places/domain/place-import-assessment"
import type { PlacePointWithSource } from "@/src/places/domain/place-import-assessment"
import type { FictionPlacePoint, PlaceImportRepositoryPort } from "@/src/places/domain/place-import.repository"
import { fictionPlaceImportBatchSchema } from "@/src/places/domain/place-import.schemas"
import type { PlaceGeocoderPort } from "@/src/places/domain/place-geocoder.port"
import { slugBaseFromPlaceName } from "@/src/places/domain/place-slug"
import { resolveImportCity, type ImportCityMatch } from "@/src/places/application/resolve-import-city"

const IMPORT_CITY_ZOOM = 12

export type ImportFictionPlaceResultItem =
  | {
      ref: string
      status: "created"
      placeId: string
      placeSlug: string
      fictionSlug: string
      name: string
      contributionId: string
      published: false
      warnings: string[]
    }
  | {
      ref: string
      status: "skipped"
      reason: string
      placeId?: string
      placeSlug?: string
      fictionSlug: string
      name?: string
      published: boolean
    }
  | {
      ref: string
      status: "error"
      name?: string
      error: string
    }

export type ImportFictionPlacesDeps = {
  fictions: Pick<FictionsRepositoryPort, "getBySlug" | "isApprovedActiveFiction">
  cities: Pick<CitiesRepositoryPort, "findByNameAndCountry">
  places: PlaceImportRepositoryPort
  geocoder: PlaceGeocoderPort
  downloadImageFile: (url: string, fileName: string) => Promise<File | null>
  uploadPlaceImage: (input: { placeId: string; file: File }) => Promise<void>
}

function cityKey(name: string, country: string): string {
  return `${name.trim().toLowerCase()}|${country.trim().toLowerCase()}`
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function skipReason(status: "pending" | "approved" | "rejected", published: boolean): string {
  if (status === "pending") return "existing_pending_place"
  return published ? "already_in_catalog" : "existing_unpublished_place"
}

export async function importFictionPlacesUseCase(
  input: unknown,
  _userId: string,
  deps: ImportFictionPlacesDeps,
): Promise<ImportFictionPlaceResultItem[]> {
  const parsed = fictionPlaceImportBatchSchema.safeParse(input)
  if (!parsed.success) throw new Error("Provide between 1 and 20 places")

  const fiction = await deps.fictions.getBySlug(parsed.data.fictionSlug)
  if (!fiction) throw new Error("Fiction not found")
  if (!(await deps.fictions.isApprovedActiveFiction(fiction.id))) {
    throw new Error("Fiction is not published")
  }
  await deps.places.assertAdministrator()

  const knownCities = new Map<string, ImportCityMatch>()
  const lookupCity = async (name: string, country: string): Promise<ImportCityMatch | null> => {
    const key = cityKey(name, country)
    const known = knownCities.get(key)
    if (known) return known
    const found = await deps.cities.findByNameAndCountry(name, country)
    if (!found) return null
    const match = {
      id: found.id,
      name: found.name,
      country: found.country,
      slug: found.slug,
      lat: found.lat,
      lng: found.lng,
    }
    knownCities.set(key, match)
    return match
  }

  const points: PlacePointWithSource[] = (await deps.places.listFictionPlacePoints(fiction.id)).map(
    (point) => ({ ...point, source: "catalog" as const }),
  )
  const cityPoints = new Map<string, FictionPlacePoint[]>()
  const results: ImportFictionPlaceResultItem[] = []

  for (const [index, place] of parsed.data.places.entries()) {
    const ref = place.ref?.trim() || String(index + 1)
    try {
      const geocoded = await deps.geocoder.geocode(place.locationQuery)
      const resolved = geocoded ? await resolveImportCity(geocoded, place, lookupCity) : null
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

      if (!assessment.importable || !assessment.verified) {
        if (assessment.alreadyInCatalog && assessment.existing) {
          results.push({
            ref,
            status: "skipped",
            reason: skipReason(assessment.existing.status, assessment.existing.published),
            placeId: assessment.existing.id,
            placeSlug: assessment.existing.slug,
            fictionSlug: fiction.slug,
            name: assessment.existing.name,
            published: assessment.existing.published,
          })
        } else {
          results.push({
            ref,
            status: "error",
            name: place.name,
            error: assessment.validationError ?? "Place is not importable",
          })
        }
        continue
      }

      const verified = assessment.verified
      const citySlug = verified.cityId
        ? null
        : citySlugCandidates({
            name: verified.cityName,
            country: verified.country,
            region: verified.region,
          })[0]
      const imported = await deps.places.importPlace({
        fictionId: fiction.id,
        data: {
          slug: slugBaseFromPlaceName(place.name),
          name: place.name,
          description: place.description,
          relation_kind: place.relationKind,
          shoot_environment: place.shootEnvironment ?? null,
          city_id: verified.cityId,
          city_name: verified.cityId ? null : verified.cityName,
          city_country: verified.cityId ? null : verified.country,
          city_slug: citySlug,
          location_name: verified.locationName,
          formatted_address: verified.formattedAddress,
          latitude: verified.latitude,
          longitude: verified.longitude,
          provider: verified.provider,
          street_view: place.streetView ?? null,
        },
      })

      if (imported.cityId) {
        knownCities.set(cityKey(verified.cityName, verified.country), {
          id: imported.cityId,
          name: verified.cityName,
          country: verified.country,
          slug: verified.citySlug ?? citySlug ?? imported.cityId,
          lat: verified.latitude,
          lng: verified.longitude,
        })
      }

      points.push({
        id: imported.place.id,
        fictionId: fiction.id,
        name: imported.place.name,
        slug: imported.place.slug,
        lat: verified.latitude,
        lng: verified.longitude,
        active: imported.place.active,
        status: imported.place.status,
        source: "catalog",
      })

      if (!imported.created) {
        const published = imported.place.active && imported.place.status === "approved"
        results.push({
          ref,
          status: "skipped",
          reason: skipReason(imported.place.status, published),
          placeId: imported.place.id,
          placeSlug: imported.place.slug,
          fictionSlug: fiction.slug,
          name: imported.place.name,
          published,
        })
        continue
      }

      if (!imported.contributionId) {
        results.push({
          ref,
          status: "error",
          name: place.name,
          error: "Place was saved without a contribution",
        })
        continue
      }

      const warnings = [...assessment.warnings]
      const imageUrl = place.imageUrl?.trim() || ""
      if (imageUrl) {
        try {
          const file = await deps.downloadImageFile(imageUrl, `place-${imported.place.slug}.jpg`)
          if (!file) throw new Error("Could not download the image")
          await deps.uploadPlaceImage({ placeId: imported.place.id, file })
        } catch (err) {
          warnings.push(`Place saved; image failed: ${errorMessage(err)}`)
        }
      }

      results.push({
        ref,
        status: "created",
        placeId: imported.place.id,
        placeSlug: imported.place.slug,
        fictionSlug: fiction.slug,
        name: imported.place.name,
        contributionId: imported.contributionId,
        published: false,
        warnings,
      })
    } catch (err) {
      results.push({ ref, status: "error", name: place.name, error: errorMessage(err) })
    }
  }

  return results
}
