import {
  distanceMeters,
  PLACE_CITY_CENTER_WARNING_METERS,
  PLACE_DUPLICATE_RADIUS_METERS,
  PLACE_LOCATION_VERIFY_RADIUS_METERS,
} from "@/src/places/domain/place-proximity"
import type { FictionPlacePoint } from "@/src/places/domain/place-import.repository"

export type GeocodedPlaceLocation = {
  lat: number
  lng: number
  formattedAddress: string
  provider: "mapbox" | "google"
  name: string | null
  city: string | null
  region: string | null
  country: string | null
}

export type ResolvedImportCity = {
  name: string
  country: string
  region: string | null
  id: string | null
  slug: string | null
  lat: number | null
  lng: number | null
}

export type PlacePointWithSource = FictionPlacePoint & { source: "catalog" | "batch" }

export type VerifiedFictionPlace = {
  latitude: number
  longitude: number
  formattedAddress: string
  locationName: string
  provider: "mapbox" | "google"
  cityName: string
  country: string
  region: string | null
  cityId: string | null
  citySlug: string | null
}

export type PlaceImportAssessment = {
  importable: boolean
  alreadyInCatalog: boolean
  validationError: string | null
  warnings: string[]
  verified: VerifiedFictionPlace | null
  existing: {
    id: string
    name: string
    slug: string
    status: FictionPlacePoint["status"]
    published: boolean
  } | null
}

export function isPublishedPlacePoint(point: Pick<FictionPlacePoint, "active" | "status">): boolean {
  return point.active && point.status === "approved"
}

function isBlockedDuplicate(point: PlacePointWithSource): boolean {
  return point.status !== "rejected"
}

function nearest(
  lat: number,
  lng: number,
  points: PlacePointWithSource[],
): PlacePointWithSource | null {
  let best: { point: PlacePointWithSource; meters: number } | null = null
  for (const point of points) {
    if (!isBlockedDuplicate(point)) continue
    const meters = distanceMeters(lat, lng, point.lat, point.lng)
    if (meters >= PLACE_DUPLICATE_RADIUS_METERS) continue
    if (!best || meters < best.meters) best = { point, meters }
  }
  return best?.point ?? null
}

function nearestOtherFiction(
  lat: number,
  lng: number,
  fictionId: string,
  points: FictionPlacePoint[],
): FictionPlacePoint | null {
  let best: { point: FictionPlacePoint; meters: number } | null = null
  for (const point of points) {
    if (point.fictionId === fictionId || point.status === "rejected") continue
    const meters = distanceMeters(lat, lng, point.lat, point.lng)
    if (meters >= PLACE_DUPLICATE_RADIUS_METERS) continue
    if (!best || meters < best.meters) best = { point, meters }
  }
  return best?.point ?? null
}

/**
 * Compare the researched coordinates with the geocoder, then with places already
 * on the fiction. A rejected place does not occupy the point. The geocoder point
 * is the one that would be saved.
 */
export function assessResearchedPlace(input: {
  fictionId: string
  placeName: string
  claimedLat: number
  claimedLng: number
  geocoded: GeocodedPlaceLocation | null
  city: ResolvedImportCity | null
  existing: PlacePointWithSource[]
  otherFictionPlaces?: FictionPlacePoint[]
}): PlaceImportAssessment {
  const reject = (validationError: string): PlaceImportAssessment => ({
    importable: false,
    alreadyInCatalog: false,
    validationError,
    warnings: [],
    verified: null,
    existing: null,
  })

  if (input.claimedLat === 0 && input.claimedLng === 0) return reject("Coordinates 0,0 are not a place")
  if (!input.geocoded) return reject("Could not verify the location")
  if (input.geocoded.lat === 0 && input.geocoded.lng === 0) return reject("Coordinates 0,0 are not a place")

  const mismatch = distanceMeters(
    input.claimedLat,
    input.claimedLng,
    input.geocoded.lat,
    input.geocoded.lng,
  )
  if (mismatch > PLACE_LOCATION_VERIFY_RADIUS_METERS) {
    return reject("Coordinates do not match the verified address")
  }

  const cityName = input.city?.name.trim() ?? ""
  const country = input.city?.country.trim() ?? ""
  if (!cityName || !country) return reject("City and country are required")

  const locationName = input.geocoded.name?.trim() || input.placeName.trim()
  const formattedAddress = input.geocoded.formattedAddress.trim() || locationName
  const verified: VerifiedFictionPlace = {
    latitude: input.geocoded.lat,
    longitude: input.geocoded.lng,
    formattedAddress,
    locationName,
    provider: input.geocoded.provider,
    cityName,
    country,
    region: input.city?.region?.trim() || null,
    cityId: input.city?.id ?? null,
    citySlug: input.city?.slug ?? null,
  }

  const warnings: string[] = []
  if (
    input.city?.id &&
    input.city.lat != null &&
    input.city.lng != null &&
    distanceMeters(verified.latitude, verified.longitude, input.city.lat, input.city.lng) >
      PLACE_CITY_CENTER_WARNING_METERS
  ) {
    warnings.push("Verified location is more than 100km from the city center")
  }
  const other = nearestOtherFiction(
    verified.latitude,
    verified.longitude,
    input.fictionId,
    input.otherFictionPlaces ?? [],
  )
  if (other) warnings.push(`Within 100m of ${other.name} on another fiction`)

  const match = nearest(verified.latitude, verified.longitude, input.existing)
  if (!match) {
    return {
      importable: true,
      alreadyInCatalog: false,
      validationError: null,
      warnings,
      verified,
      existing: null,
    }
  }

  if (match.source === "batch") {
    return {
      importable: false,
      alreadyInCatalog: false,
      validationError: `Duplicates ${match.name} in this request`,
      warnings,
      verified,
      existing: null,
    }
  }

  const published = isPublishedPlacePoint(match)
  return {
    importable: false,
    alreadyInCatalog: true,
    validationError:
      match.status === "pending" ? "Matches a place waiting for review" : null,
    warnings,
    verified,
    existing: { id: match.id, name: match.name, slug: match.slug, status: match.status, published },
  }
}
