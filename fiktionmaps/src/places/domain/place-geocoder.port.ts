import type { GeocodedPlaceLocation } from "@/src/places/domain/place-import-assessment"

export type PlaceGeocoderPort = {
  geocode(query: string): Promise<GeocodedPlaceLocation | null>
}
