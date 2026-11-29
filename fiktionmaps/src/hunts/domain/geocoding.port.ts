export interface HuntGeocodingResult {
  lat: number
  lng: number
  formattedAddress: string
  provider: "mapbox" | "google"
  /** POI or street name when the provider returns one. */
  name: string | null
  city: string | null
  region: string | null
  country: string | null
}

export interface HuntGeocodingPort {
  readonly name: string
  geocode(query: string): Promise<HuntGeocodingResult | null>
}
