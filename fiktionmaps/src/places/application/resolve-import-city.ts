export type ImportCityMatch = {
  id: string
  name: string
  country: string
  slug: string
  lat: number
  lng: number
}

export type ResolvedImportCityLookup = {
  name: string
  country: string
  region: string | null
  city: ImportCityMatch | null
}

function cityKey(name: string, country: string): string {
  return `${name.trim().toLowerCase()}|${country.trim().toLowerCase()}`
}

/**
 * Prefer a catalog city that matches the geocoder, then one that matches the
 * researched names. Otherwise keep the geocoder names so a later import can create it.
 */
export async function resolveImportCity(
  geocoded: { city: string | null; country: string | null; region: string | null },
  claimed: { city: string; country: string },
  lookup: (name: string, country: string) => Promise<ImportCityMatch | null>,
): Promise<ResolvedImportCityLookup> {
  const region = geocoded.region?.trim() || null
  const pairs: Array<{ name: string; country: string }> = []
  const geoName = geocoded.city?.trim() ?? ""
  const geoCountry = geocoded.country?.trim() ?? ""
  if (geoName && geoCountry) pairs.push({ name: geoName, country: geoCountry })

  const claimedName = claimed.city.trim()
  const claimedCountry = claimed.country.trim()
  if (
    claimedName &&
    claimedCountry &&
    cityKey(claimedName, claimedCountry) !== cityKey(geoName, geoCountry)
  ) {
    pairs.push({ name: claimedName, country: claimedCountry })
  }

  for (const pair of pairs) {
    const city = await lookup(pair.name, pair.country)
    if (city) return { name: city.name, country: city.country, region, city }
  }

  const fallback = pairs[0] ?? { name: claimedName, country: claimedCountry }
  return { name: fallback.name, country: fallback.country, region, city: null }
}
