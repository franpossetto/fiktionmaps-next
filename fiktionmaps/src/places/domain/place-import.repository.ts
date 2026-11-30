import type { PlaceRelationKind } from "@/src/places/domain/place-relation-kind"
import type { PlaceShootEnvironment } from "@/src/places/domain/place-shoot-environment"
import type { FictionPlaceImportResult, ImportStreetView } from "@/src/places/domain/place-import.schemas"

export type FictionPlacePoint = {
  id: string
  fictionId: string
  name: string
  slug: string
  lat: number
  lng: number
  active: boolean
  status: "pending" | "approved" | "rejected"
}

export type ImportFictionPlaceData = {
  slug: string
  name: string
  description: string
  relation_kind: PlaceRelationKind
  shoot_environment: PlaceShootEnvironment | null
  city_id: string | null
  city_name: string | null
  city_country: string | null
  city_slug: string | null
  latitude: number
  longitude: number
  location_name: string
  formatted_address: string
  provider: "mapbox" | "google"
  street_view: ImportStreetView | null
}

export type PlaceImportLookup = {
  id: string
  slug: string
  name: string
}

export interface PlaceImportRepositoryPort {
  /** Rejects the import before any city or place is written. */
  assertAdministrator(): Promise<void>
  /** Every located place of the fiction this session can read, including inactive rows. */
  listFictionPlacePoints(fictionId: string): Promise<FictionPlacePoint[]>
  /** Located places in a city, any fiction, including rows this session can read. */
  listCityPlacePoints(cityId: string): Promise<FictionPlacePoint[]>
  /**
   * Resolve a place by fiction + slug for admin image attach, including pending rows.
   * Slugs are unique per fiction, not globally.
   */
  findByFictionIdAndSlug(fictionId: string, slug: string): Promise<PlaceImportLookup | null>
  /**
   * Lock the fiction, skip a pending or approved place within 100m, or create the
   * city, location, street view, pending place and mcp contribution together.
   */
  importPlace(input: {
    fictionId: string
    data: ImportFictionPlaceData
  }): Promise<FictionPlaceImportResult>
}
