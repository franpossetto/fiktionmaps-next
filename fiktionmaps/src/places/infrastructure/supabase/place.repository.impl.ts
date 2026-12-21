import { cache } from "react"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/supabase/database.types"
import { createClient } from "@/lib/supabase/server"
import { ASSET_IMAGES_BUCKET } from "@/lib/asset-images/variant-sizes"
import { normalizeImageFocus, type ImageFocus } from "@/lib/asset-images/image-focus"
import type { MapBbox } from "@/lib/validation/map-query"
import type { Place } from "@/src/places/domain/place.entity"
import type { CreatePlaceRepoInput, UpdatePlaceData } from "@/src/places/domain/place.schemas"
import type {
  GetByBboxInput,
  GetClustersInBboxInput,
  PlaceImageRoleUrls,
  PlacesRepositoryPort,
} from "@/src/places/domain/place.repository"
import type { MapCluster } from "@/src/places/domain/map-cluster.entity"
import { WORLD_MAX_CLUSTERS, WORLD_MAX_PLACES } from "@/lib/map/world-map"
import type { SitemapPlaceEntry } from "@/src/places/domain/place-sitemap.entity"
import type { PublicCatalogPlaceMatch } from "@/src/places/domain/public-catalog-search"
import type { SuggestedPlace } from "@/src/places/domain/suggested-place.entity"
import type { Fiction } from "@/src/fictions/domain/fiction.entity"
import { ilikeContainsPattern } from "@/src/shared/infrastructure/supabase/ilike"
import {
  type StreetViewReference,
  LOCATION_VIEW_REFERENCE_PROVIDER,
} from "@/src/locations/domain/location-view-reference.schemas"
import {
  parsePlaceRelationKind,
  type PlaceRelationKind,
} from "@/src/places/domain/place-relation-kind"
import {
  parsePlaceShootEnvironment,
  type PlaceShootEnvironment,
} from "@/src/places/domain/place-shoot-environment"

type PlaceAvatarAsset = { url: string; focus: ImageFocus }

type PlaceAvatarThumbVariant = "xs" | "sm" | "lg"

/** Default and fiction-list order is pin-sized (xs → sm). Pass `["lg", "sm", "xs"]` when a larger file is needed. */
async function loadPlaceAvatarThumbs(
  supabase: SupabaseClient<Database>,
  placeIds: string[],
  prefer: readonly PlaceAvatarThumbVariant[] = ["xs", "sm"],
): Promise<Map<string, PlaceAvatarAsset>> {
  const map = new Map<string, PlaceAvatarAsset>()
  if (placeIds.length === 0) return map
  const { data } = await supabase
    .from("asset_images")
    .select("entity_id, url, variant, focus_x, focus_y")
    .eq("entity_type", "place")
    .eq("role", "avatar")
    .in("variant", [...prefer])
    .in("entity_id", placeIds)
  for (const variant of prefer) {
    for (const r of data ?? []) {
      if (r.variant !== variant || !r.entity_id || !r.url || map.has(r.entity_id as string)) continue
      map.set(r.entity_id as string, {
        url: r.url as string,
        focus: normalizeImageFocus(r.focus_x, r.focus_y),
      })
    }
  }
  return map
}

function str(row: Record<string, unknown>, snake: string, camel: string): string {
  const v = row[snake] ?? row[camel]
  return typeof v === "string" ? v : ""
}

function num(row: Record<string, unknown>, snake: string, camel: string): number {
  const v = row[snake] ?? row[camel]
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function optStr(row: Record<string, unknown>, snake: string, camel: string): string | null {
  const v = row[snake] ?? row[camel]
  if (v == null || v === "") return null
  return typeof v === "string" ? v : null
}

function optNum(row: Record<string, unknown>, snake: string, camel: string): number | null {
  const v = row[snake] ?? row[camel]
  if (v == null || v === "") return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function mapStreetViewReferenceFromViewReferenceRow(
  row: Record<string, unknown>,
): StreetViewReference | null {
  const latitude = optNum(row, "camera_latitude", "cameraLatitude")
  const longitude = optNum(row, "camera_longitude", "cameraLongitude")
  const heading = optNum(row, "heading", "heading")
  const pitch = optNum(row, "pitch", "pitch")
  const fov = optNum(row, "fov", "fov")
  if (latitude == null || longitude == null || heading == null || pitch == null || fov == null) {
    return null
  }
  const panoId = optStr(row, "external_pano_id", "externalPanoId")
  return {
    latitude,
    longitude,
    heading,
    pitch,
    fov,
    panoId,
  }
}

function parseStreetViewReferenceFromLocationEmbed(
  loc: Record<string, unknown>,
): StreetViewReference | null {
  const raw = loc.location_view_references
  const row = Array.isArray(raw) ? raw[0] : raw
  if (!row || typeof row !== "object" || Array.isArray(row)) return null
  return mapStreetViewReferenceFromViewReferenceRow(row as Record<string, unknown>)
}

function viewReferenceToInsertRow(
  locationId: string,
  ref: StreetViewReference,
): Database["public"]["Tables"]["location_view_references"]["Insert"] {
  return {
    location_id: locationId,
    provider: LOCATION_VIEW_REFERENCE_PROVIDER.googleStreetView,
    camera_latitude: ref.latitude,
    camera_longitude: ref.longitude,
    heading: ref.heading,
    pitch: ref.pitch,
    fov: ref.fov,
    external_pano_id: ref.panoId?.trim() || null,
  }
}

async function upsertLocationViewReference(
  supabase: SupabaseClient<Database>,
  locationId: string,
  ref: StreetViewReference,
): Promise<boolean> {
  const { error } = await supabase
    .from("location_view_references")
    .upsert(viewReferenceToInsertRow(locationId, ref), { onConflict: "location_id" })
  if (error) {
    console.error("[places repo] upsert location_view_references failed:", error.message)
    return false
  }
  return true
}

async function deleteLocationViewReference(
  supabase: SupabaseClient<Database>,
  locationId: string,
): Promise<boolean> {
  const { error } = await supabase
    .from("location_view_references")
    .delete()
    .eq("location_id", locationId)
  if (error) {
    console.error("[places repo] delete location_view_references failed:", error.message)
    return false
  }
  return true
}

function optShootEnvironment(row: Record<string, unknown>): PlaceShootEnvironment | null {
  return parsePlaceShootEnvironment(row.shoot_environment ?? row.shootEnvironment)
}

function optRelationKind(row: Record<string, unknown>): PlaceRelationKind {
  return parsePlaceRelationKind(row.relation_kind ?? row.relationKind)
}

const LOCATION_EMBED_SELECT =
  "id, name, formatted_address, latitude, longitude, city_id, is_landmark, type, location_view_references(provider, camera_latitude, camera_longitude, heading, pitch, fov, external_pano_id)"

/** List/picker embeds: geo only — skip street-view join (detail pages keep full embed). */
const LOCATION_LIST_EMBED_SELECT =
  "id, name, formatted_address, latitude, longitude, city_id, is_landmark, type"

/** Embed column may appear as `location`, `locations`, object or single-element array. */
function parseLocationEmbedFromPlaceRow(row: Record<string, unknown>): Record<string, unknown> | null {
  const rawLoc = row.location ?? row.locations
  const locRow = Array.isArray(rawLoc) ? rawLoc[0] : rawLoc
  if (locRow && typeof locRow === "object" && !Array.isArray(locRow)) {
    return locRow as Record<string, unknown>
  }
  return null
}

function mapPlaceRowsToPlaces(
  placeRows: Record<string, unknown>[],
  avatarByPlaceId: Map<string, PlaceAvatarAsset>
): Place[] {
  return placeRows.map((p) => {
    const placeId = (p.id as string) ?? ""
    const fictionId = (p.fiction_id ?? p.fictionId) as string
    const description = (p.description as string) ?? ""

    const raw = p.locations
    const locRow = Array.isArray(raw) ? raw[0] : raw
    const loc =
      locRow && typeof locRow === "object" && !Array.isArray(locRow)
        ? (locRow as Record<string, unknown>)
        : null

    const geoName = loc ? str(loc, "name", "name") || "Unknown place" : "Unknown place"
    const address = loc ? str(loc, "formatted_address", "formattedAddress") : ""
    const lat = loc ? num(loc, "latitude", "latitude") : 0
    const lng = loc ? num(loc, "longitude", "longitude") : 0
    const cityId = loc ? str(loc, "city_id", "cityId") : ""
    const locationType = loc ? optStr(loc, "type", "type") : null
    const isLandmark = loc ? Boolean(loc.is_landmark ?? loc.isLandmark) : false
    const streetViewReference = loc ? parseStreetViewReferenceFromLocationEmbed(loc) : null

    const placeName = str(p, "name", "name") || "Place"
    const placeSlug = str(p, "slug", "slug") || placeId
    const shootEnvironment = optShootEnvironment(p)
    const relationKind = optRelationKind(p)
    const avatar = avatarByPlaceId.get(placeId)

    return {
      id: placeId,
      placeId,
      name: placeName,
      slug: placeSlug,
      fictionId,
      location: {
        name: geoName,
        address,
        lat,
        lng,
        cityId,
        locationType,
        isLandmark,
        streetViewReference,
      },
      image: avatar?.url ?? "/placeholder.svg",
      imageFocus: avatar?.focus ?? null,
      videoUrl: "",
      description,
      sceneDescription: "",
      sceneQuote: undefined,
      visitTip: undefined,
      relationKind,
      shootEnvironment,
    }
  })
}

const PUBLIC_PLACE_SEARCH_SELECT = `
  id, name, slug, description,
  fictions!inner ( id, title, slug, year, type, description, status, active ),
  locations!inner ( latitude, longitude, cities!inner ( name, country ) )
`

function clampSearchLimit(limit: number): number {
  if (!Number.isFinite(limit)) return 20
  return Math.min(20, Math.max(1, Math.floor(limit)))
}

function asFictionType(value: string | null | undefined): Fiction["type"] | null {
  if (value === "movie" || value === "book" || value === "tv-series") return value
  return null
}

function firstEmbed<T>(value: T | T[] | null | undefined): T | null {
  if (value == null) return null
  return Array.isArray(value) ? (value[0] ?? null) : value
}

type PublicPlaceSearchFiction = {
  id: string | null
  title: string | null
  slug: string | null
  year: number | null
  type: string | null
  description: string | null
  status: string | null
  active: boolean | null
}

type PublicPlaceSearchCity = { name: string | null; country: string | null }

type PublicPlaceSearchRow = {
  id: string
  name: string | null
  slug: string | null
  description: string | null
  fictions: PublicPlaceSearchFiction | PublicPlaceSearchFiction[] | null
  locations:
    | {
        latitude: number | null
        longitude: number | null
        cities: PublicPlaceSearchCity | PublicPlaceSearchCity[] | null
      }
    | {
        latitude: number | null
        longitude: number | null
        cities: PublicPlaceSearchCity | PublicPlaceSearchCity[] | null
      }[]
    | null
}

function mapPublicPlaceSearchRows(rows: PublicPlaceSearchRow[]): PublicCatalogPlaceMatch[] {
  const matches: PublicCatalogPlaceMatch[] = []
  for (const row of rows) {
    const fiction = firstEmbed(row.fictions)
    const location = firstEmbed(row.locations)
    const city = firstEmbed(location?.cities)
    const fictionType = asFictionType(fiction?.type)
    if (!row.id || !fiction?.id || !fiction.title || !fiction.slug || fictionType == null) continue
    if (fiction.status !== "approved" || fiction.active !== true) continue
    if (!city?.name || !city.country) continue
    const lat = location?.latitude
    const lng = location?.longitude
    matches.push({
      placeId: row.id,
      placeName: row.name?.trim() || "Place",
      placeSlug: row.slug?.trim() || row.id,
      description: row.description?.trim() ?? "",
      lat: typeof lat === "number" && Number.isFinite(lat) ? lat : null,
      lng: typeof lng === "number" && Number.isFinite(lng) ? lng : null,
      cityName: city.name,
      country: city.country,
      fictionId: fiction.id,
      fictionTitle: fiction.title,
      fictionSlug: fiction.slug,
      fictionYear: typeof fiction.year === "number" ? fiction.year : 0,
      fictionType,
      fictionDescription: fiction.description?.trim() ?? "",
    })
  }
  return matches
}

async function searchPublicPlaces(
  getSupabase: () => Promise<SupabaseClient<Database>>,
  match: "name" | "city",
  query: string,
  limit: number,
): Promise<PublicCatalogPlaceMatch[]> {
  const pattern = ilikeContainsPattern(query)
  if (!pattern) return []
  const supabase = await getSupabase()
  let request = supabase
    .from("places")
    .select(PUBLIC_PLACE_SEARCH_SELECT)
    .eq("status", "approved")
    .eq("active", true)
    .eq("fictions.status", "approved")
    .eq("fictions.active", true)
    .limit(clampSearchLimit(limit))

  // City lives on the locations embed, so the filter path is `locations.cities.name`.
  request =
    match === "name" ? request.ilike("name", pattern) : request.ilike("locations.cities.name", pattern)

  const { data, error } = await request
  if (error) {
    console.error(`[places repo] searchApprovedActiveBy${match === "name" ? "Name" : "CityName"}:`, error.message)
    return []
  }
  return mapPublicPlaceSearchRows((data ?? []) as PublicPlaceSearchRow[])
}

export function createPlacesSupabaseAdapter(
  getSupabase: () => Promise<SupabaseClient<Database>>
): PlacesRepositoryPort {
  const port: PlacesRepositoryPort = {
    listFictionIdsWithApprovedPlaces: cache(async (): Promise<string[]> => {
      const supabase = await getSupabase()
      const fictionIds = new Set<string>()
      const pageSize = 1000

      for (let from = 0; ; from += pageSize) {
        const to = from + pageSize - 1
        const { data, error } = await supabase
          .from("places")
          .select("fiction_id")
          .eq("status", "approved")
          .eq("active", true)
          .range(from, to)

        if (error) {
          console.error("[places repo] listFictionIdsWithApprovedPlaces:", error.message)
          return []
        }

        for (const row of data ?? []) {
          if (row.fiction_id) fictionIds.add(row.fiction_id)
        }

        if (!data || data.length < pageSize) break
      }

      return [...fictionIds]
    }),

    isApprovedActivePlace: async (placeId: string): Promise<boolean> => {
      const supabase = await getSupabase()
      const { data, error } = await supabase
        .from("places")
        .select("id")
        .eq("id", placeId)
        .eq("status", "approved")
        .eq("active", true)
        .maybeSingle()
      if (error) {
        console.error("[places repo] isApprovedActivePlace:", error.message)
        return false
      }
      return Boolean(data?.id)
    },

    countApprovedActive: cache(async (): Promise<number> => {
      const supabase = await getSupabase()
      const { count, error } = await supabase
        .from("places")
        .select("*", { count: "exact", head: true })
        .eq("status", "approved")
        .eq("active", true)
      if (error) {
        console.error("[places repo] countApprovedActive:", error.message)
        return 0
      }
      return count ?? 0
    }),

    getPlaceImageUrlsByRole: async (
      placeId: string,
      variant: "sm" | "lg" | "xl" = "lg",
    ): Promise<PlaceImageRoleUrls> => {
      const supabase = await getSupabase()
      const out: PlaceImageRoleUrls = { avatar: null, hero: null }
      const fallbackOrder =
        variant === "xl" ? (["xl", "lg", "sm"] as const) : variant === "lg" ? (["lg", "sm"] as const) : (["sm"] as const)
      for (const role of ["avatar", "hero"] as const) {
        for (const v of fallbackOrder) {
          const { data, error } = await supabase
            .from("asset_images")
            .select("url")
            .eq("entity_type", "place")
            .eq("entity_id", placeId)
            .eq("role", role)
            .eq("variant", v)
            .limit(1)
          if (error) {
            console.error("[places repo] getPlaceImageUrlsByRole:", error.message)
            break
          }
          const url = data?.[0]?.url?.trim()
          if (url) {
            out[role] = url
            break
          }
        }
      }
      return out
    },

    listAllPlaces: cache(async (): Promise<Place[]> => {
      const supabase = await getSupabase()
      const { data: placeRows, error: placesError } = await supabase
        .from("places")
        .select(
          `id, fiction_id, description, active, location_id, name, slug, shoot_environment, relation_kind, locations(${LOCATION_EMBED_SELECT})`
        )
        .order("created_at", { ascending: false })
        .range(0, 9999)

      if (placesError) {
        console.error("[places repo] listAllPlaces query error:", placesError.message)
        return []
      }

      const places = (placeRows ?? []) as Record<string, unknown>[]
      const placeIds = places.map((p) => (p.id as string)).filter(Boolean)

      const avatarByPlaceId = await loadPlaceAvatarThumbs(supabase, placeIds)

      return mapPlaceRowsToPlaces(places, avatarByPlaceId)
    }),

    listSuggestedApprovedActive: cache(async (limit: number): Promise<SuggestedPlace[]> => {
      const supabase = await getSupabase()
      const safeLimit = Math.max(1, Math.min(40, Math.floor(limit)))
      const { data, error } = await supabase
        .from("places")
        .select(
          `
          id,
          name,
          slug,
          fiction_id,
          fictions!inner ( id, title, slug, status, active ),
          locations!inner ( city_id )
        `,
        )
        .eq("status", "approved")
        .eq("active", true)
        .order("created_at", { ascending: false })
        .limit(safeLimit)

      if (error) {
        console.error("[places repo] listSuggestedApprovedActive:", error.message)
        return []
      }

      type SuggestedRow = {
        id: string
        name: string | null
        slug: string | null
        fiction_id: string | null
        fictions:
          | {
              id: string | null
              title: string | null
              slug: string | null
              status: string | null
              active: boolean | null
            }
          | {
              id: string | null
              title: string | null
              slug: string | null
              status: string | null
              active: boolean | null
            }[]
        locations:
          | { city_id: string | null }
          | { city_id: string | null }[]
      }

      const rows = ((data ?? []) as SuggestedRow[]).filter((row) => {
        const fiction = Array.isArray(row.fictions) ? row.fictions[0] : row.fictions
        return fiction?.status === "approved" && fiction.active !== false
      })
      const firstOrSelf = <T,>(value: T | T[] | null | undefined): T | undefined => {
        if (!value) return undefined
        return Array.isArray(value) ? value[0] : value
      }

      const cityIds = [
        ...new Set(
          rows
            .map((row) => firstOrSelf(row.locations)?.city_id ?? undefined)
            .filter((id): id is string => !!id),
        ),
      ]
      const placeIds = rows.map((row) => row.id).filter(Boolean)

      const [citiesRes, avatarByPlaceId] = await Promise.all([
        cityIds.length
          ? supabase.from("cities").select("id, name").in("id", cityIds)
          : Promise.resolve({ data: [] as { id: string; name: string }[], error: null }),
        loadPlaceAvatarThumbs(supabase, placeIds),
      ])

      const cityById = new Map((citiesRes.data ?? []).map((c) => [c.id, c.name]))

      return rows.map((row) => {
        const fiction = firstOrSelf(row.fictions)
        const cityId = firstOrSelf(row.locations)?.city_id ?? undefined
        return {
          placeId: row.id,
          placeSlug: row.slug ?? row.id,
          placeName: row.name?.trim() || "Unknown place",
          placeImage: avatarByPlaceId.get(row.id)?.url ?? null,
          fictionId: row.fiction_id ?? fiction?.id ?? "",
          fictionSlug: fiction?.slug ?? "",
          fictionTitle: fiction?.title ?? "",
          cityName: cityId ? cityById.get(cityId) ?? null : null,
        }
      })
    }),

    getCountsByFictionIds: cache(async (fictionIds: string[]): Promise<Record<string, number>> => {
      if (fictionIds.length === 0) return {}
      const supabase = await getSupabase()
      const counts: Record<string, number> = {}

      const pageSize = 1000
      for (let from = 0; ; from += pageSize) {
        const to = from + pageSize - 1
        const { data, error } = await supabase
          .from("places")
          .select("fiction_id")
          .in("fiction_id", fictionIds)
          .eq("active", true)
          .range(from, to)

        if (error || !data) return {}

        for (const row of data) {
          const fictionId = row.fiction_id
          if (!fictionId) continue
          counts[fictionId] = (counts[fictionId] ?? 0) + 1
        }

        if (data.length < pageSize) break
      }

      return counts
    }),

    listApprovedByFictionId: cache(async (fictionId: string): Promise<Place[]> => {
      const supabase = await getSupabase()
      const { data: placeRows, error } = await supabase
        .from("places")
        .select(
          `id, fiction_id, description, active, location_id, name, slug, shoot_environment, relation_kind, locations(${LOCATION_LIST_EMBED_SELECT})`
        )
        .eq("fiction_id", fictionId)
        .eq("status", "approved")
        .eq("active", true)
        .order("created_at", { ascending: false })

      if (error || !placeRows) return []
      const places = placeRows as Record<string, unknown>[]
      const placeIds = places.map((p) => p.id as string).filter(Boolean)
      const avatarByPlaceId = await loadPlaceAvatarThumbs(supabase, placeIds, ["xs", "sm"])
      return mapPlaceRowsToPlaces(places, avatarByPlaceId)
    }),

    getByFictionId: cache(async (fictionId: string): Promise<Place[]> => {
      const supabase = await getSupabase()
      const { data: placeRows, error } = await supabase
        .from("places")
        .select(
          `id, fiction_id, description, active, location_id, name, slug, shoot_environment, relation_kind, locations(${LOCATION_EMBED_SELECT})`
        )
        .eq("fiction_id", fictionId)
        .order("created_at", { ascending: false })

      if (error || !placeRows) return []
      const places = placeRows as Record<string, unknown>[]
      const placeIds = places.map((p) => p.id as string).filter(Boolean)
      const avatarByPlaceId = await loadPlaceAvatarThumbs(supabase, placeIds)
      return mapPlaceRowsToPlaces(places, avatarByPlaceId)
    }),

    getByCityId: cache(async (cityId: string): Promise<Place[]> => {
      const supabase = await getSupabase()
      const { data: placeRows, error } = await supabase
        .from("places")
        .select(
          `id, fiction_id, description, active, location_id, name, slug, shoot_environment, relation_kind, locations!inner(${LOCATION_EMBED_SELECT})`
        )
        .eq("locations.city_id", cityId)
        .order("created_at", { ascending: false })

      if (error || !placeRows) return []
      const places = placeRows as Record<string, unknown>[]
      const placeIds = places.map((p) => p.id as string).filter(Boolean)
      const avatarByPlaceId = await loadPlaceAvatarThumbs(supabase, placeIds)
      return mapPlaceRowsToPlaces(places, avatarByPlaceId)
    }),

    getFictionIdsByCityId: cache(async (cityId: string): Promise<string[]> => {
      const supabase = await getSupabase()
      const { data: rows, error } = await supabase
        .from("places")
        .select("fiction_id, locations!inner(id)")
        .eq("locations.city_id", cityId)

      if (error) return []
      return [...new Set((rows ?? []).map((r) => r.fiction_id).filter(Boolean))]
    }),

    listCityIdsWithPlaces: cache(async (): Promise<string[]> => {
      const supabase = await getSupabase()
      const ids = new Set<string>()
      const pageSize = 1000
      for (let from = 0; ; from += pageSize) {
        const { data, error } = await supabase
          .from("places")
          .select("locations!inner(city_id)")
          .order("id", { ascending: true })
          .range(from, from + pageSize - 1)

        if (error) {
          console.error("[places repo] listCityIdsWithPlaces:", error.message)
          break
        }
        if (!data?.length) break

        for (const row of data as Record<string, unknown>[]) {
          const rawLoc = row.locations
          const loc = Array.isArray(rawLoc) ? rawLoc[0] : rawLoc
          if (loc && typeof loc === "object" && loc !== null && "city_id" in loc) {
            const cid = (loc as { city_id?: string }).city_id
            if (typeof cid === "string" && cid) ids.add(cid)
          }
        }

        if (data.length < pageSize) break
      }

      return [...ids]
    }),

    listDistinctFictionCityPairs: cache(async () => {
      const supabase = await getSupabase()
      const seen = new Set<string>()
      const pairs: { fictionId: string; cityId: string }[] = []
      const pageSize = 1000

      for (let from = 0; ; from += pageSize) {
        const { data, error } = await supabase
          .from("places")
          .select("fiction_id, locations!inner(city_id)")
          .eq("active", true)
          .order("id", { ascending: true })
          .range(from, from + pageSize - 1)

        if (error) {
          console.error("[places repo] listDistinctFictionCityPairs:", error.message)
          break
        }
        if (!data?.length) break

        for (const row of data as Record<string, unknown>[]) {
          const fictionId = row.fiction_id
          if (typeof fictionId !== "string" || !fictionId) continue
          const rawLoc = row.locations
          const loc = Array.isArray(rawLoc) ? rawLoc[0] : rawLoc
          const cityId =
            loc && typeof loc === "object" && loc !== null && "city_id" in loc
              ? (loc as { city_id?: string }).city_id
              : undefined
          if (typeof cityId !== "string" || !cityId) continue
          const key = `${fictionId}:${cityId}`
          if (seen.has(key)) continue
          seen.add(key)
          pairs.push({ fictionId, cityId })
        }

        if (data.length < pageSize) break
      }

      return pairs
    }),

    getById: cache(async (placeId: string, avatarVariant: "sm" | "lg" | "xl" = "sm"): Promise<Place | null> => {
      const supabase = await getSupabase()
      const { data: row, error } = await supabase
        .from("places")
        .select(
          `id, fiction_id, description, active, name, slug, shoot_environment, relation_kind,
           location:locations!inner (
             ${LOCATION_EMBED_SELECT}
           )`
        )
        .eq("id", placeId)
        .maybeSingle()

      if (error || !row) return null

      const loc = parseLocationEmbedFromPlaceRow(row as Record<string, unknown>)

      const fetchAvatar = async (
        variant: "sm" | "lg" | "xl",
      ): Promise<PlaceAvatarAsset | null> => {
        const { data: avatarRows } = await supabase
          .from("asset_images")
          .select("url, focus_x, focus_y")
          .eq("entity_type", "place")
          .eq("role", "avatar")
          .eq("variant", variant)
          .eq("entity_id", placeId)
          .limit(1)
        const row = avatarRows?.[0] as
          | { url?: string; focus_x?: number | null; focus_y?: number | null }
          | undefined
        const url = row?.url?.trim()
        if (!url) return null
        return { url, focus: normalizeImageFocus(row?.focus_x, row?.focus_y) }
      }

      let avatar: PlaceAvatarAsset | null = null
      if (avatarVariant === "sm") {
        // Map / list thumbs: prefer xs, fall back to sm.
        const thumbs = await loadPlaceAvatarThumbs(supabase, [placeId])
        avatar = thumbs.get(placeId) ?? null
      } else if (avatarVariant === "xl") {
        // Place page: xl → lg → sm.
        avatar =
          (await fetchAvatar("xl")) ?? (await fetchAvatar("lg")) ?? (await fetchAvatar("sm"))
      } else {
        const { data: avatarRows } = await supabase
          .from("asset_images")
          .select("url, focus_x, focus_y, variant")
          .eq("entity_type", "place")
          .eq("role", "avatar")
          .in("variant", ["lg", "sm"])
          .eq("entity_id", placeId)
        const rows = (avatarRows ?? []) as {
          url?: string
          focus_x?: number | null
          focus_y?: number | null
          variant?: string
        }[]
        const picked =
          rows.find((row) => row.variant === "lg" && row.url?.trim()) ??
          rows.find((row) => row.variant === "sm" && row.url?.trim())
        const url = picked?.url?.trim()
        avatar = url
          ? { url, focus: normalizeImageFocus(picked?.focus_x, picked?.focus_y) }
          : null
      }

      const pid = row.id as string

      const rowRec = row as Record<string, unknown>
      const placeName = str(rowRec, "name", "name") || "Place"
      const placeSlug = str(rowRec, "slug", "slug") || pid

      return {
        id: pid,
        placeId: pid,
        name: placeName,
        slug: placeSlug,
        fictionId: row.fiction_id as string,
        location: {
          name: loc ? str(loc, "name", "name") || "Unknown place" : "Unknown place",
          address: loc ? str(loc, "formatted_address", "formattedAddress") : "",
          lat: loc ? num(loc, "latitude", "latitude") : 0,
          lng: loc ? num(loc, "longitude", "longitude") : 0,
          cityId: loc ? str(loc, "city_id", "cityId") : "",
          locationType: loc ? optStr(loc, "type", "type") : null,
          isLandmark: loc ? Boolean(loc.is_landmark ?? loc.isLandmark) : false,
          streetViewReference: loc ? parseStreetViewReferenceFromLocationEmbed(loc) : null,
        },
        image: avatar?.url ?? "/placeholder.svg",
        imageFocus: avatar?.focus ?? null,
        videoUrl: "",
        description: (row.description as string | null) ?? "",
        sceneDescription: "",
        sceneQuote: undefined,
        visitTip: undefined,
        relationKind: optRelationKind(rowRec),
        shootEnvironment: optShootEnvironment(rowRec),
      }
    }),

    getByIds: cache(async (placeIds: string[], avatarVariant: "sm" | "lg" | "xl" = "sm"): Promise<Place[]> => {
      const uniqueIds = [...new Set(placeIds.filter(Boolean))]
      if (uniqueIds.length === 0) return []

      const supabase = await getSupabase()
      const { data: rows, error } = await supabase
        .from("places")
        .select(
          `id, fiction_id, description, active, name, slug, shoot_environment, relation_kind,
           location:locations!inner (
             ${LOCATION_EMBED_SELECT}
           )`
        )
        .in("id", uniqueIds)

      if (error) {
        console.error("[places repo] getByIds:", error.message)
        return []
      }
      if (!rows?.length) return []

      let avatarByPlaceId = new Map<string, PlaceAvatarAsset>()
      if (avatarVariant === "sm") {
        avatarByPlaceId = await loadPlaceAvatarThumbs(
          supabase,
          rows.map((r) => r.id as string),
        )
      } else {
        const ids = rows.map((r) => r.id as string)
        const variants =
          avatarVariant === "xl" ? (["xl", "lg", "sm"] as const) : (["lg", "sm"] as const)
        const { data: avatarRows } = await supabase
          .from("asset_images")
          .select("entity_id, url, variant, focus_x, focus_y")
          .eq("entity_type", "place")
          .eq("role", "avatar")
          .in("variant", [...variants])
          .in("entity_id", ids)
        for (const preferred of variants) {
          for (const r of avatarRows ?? []) {
            if (
              r.variant === preferred &&
              r.entity_id &&
              r.url &&
              !avatarByPlaceId.has(r.entity_id as string)
            ) {
              avatarByPlaceId.set(r.entity_id as string, {
                url: r.url as string,
                focus: normalizeImageFocus(r.focus_x, r.focus_y),
              })
            }
          }
        }
      }

      return (rows as Record<string, unknown>[]).map((row) => {
        const loc = parseLocationEmbedFromPlaceRow(row)
        const pid = row.id as string
        const placeName = str(row, "name", "name") || "Place"
        const placeSlug = str(row, "slug", "slug") || pid
        const avatar = avatarByPlaceId.get(pid)
        return {
          id: pid,
          placeId: pid,
          name: placeName,
          slug: placeSlug,
          fictionId: row.fiction_id as string,
          location: {
            name: loc ? str(loc, "name", "name") || "Unknown place" : "Unknown place",
            address: loc ? str(loc, "formatted_address", "formattedAddress") : "",
            lat: loc ? num(loc, "latitude", "latitude") : 0,
            lng: loc ? num(loc, "longitude", "longitude") : 0,
            cityId: loc ? str(loc, "city_id", "cityId") : "",
            locationType: loc ? optStr(loc, "type", "type") : null,
            isLandmark: loc ? Boolean(loc.is_landmark ?? loc.isLandmark) : false,
            streetViewReference: loc ? parseStreetViewReferenceFromLocationEmbed(loc) : null,
          },
          image: avatar?.url ?? "/placeholder.svg",
          imageFocus: avatar?.focus ?? null,
          videoUrl: "",
          description: (row.description as string | null) ?? "",
          sceneDescription: "",
          sceneQuote: undefined,
          visitTip: undefined,
          relationKind: optRelationKind(row),
          shootEnvironment: optShootEnvironment(row),
        }
      })
    }),

    async getByBboxAndFictionIds(fictionIds: string[], bbox: MapBbox): Promise<Place[]> {
      if (fictionIds.length === 0) return []
      return port.getByBbox({ bbox, fictionIds, limit: WORLD_MAX_PLACES })
    },

    async getByBbox(input: GetByBboxInput): Promise<Place[]> {
      const { bbox, fictionIds, limit = WORLD_MAX_PLACES } = input
      const capped = Math.max(1, Math.min(limit, WORLD_MAX_PLACES))
      const supabase = await getSupabase()
      let query = supabase
        .from("places")
        .select(
          `id, fiction_id, description, active, name, slug, shoot_environment, relation_kind,
           location:locations!inner (
             ${LOCATION_EMBED_SELECT}
           )`,
        )
        .eq("active", true)
        .eq("status", "approved")
        .gte("locations.latitude", bbox.south)
        .lte("locations.latitude", bbox.north)
        .gte("locations.longitude", bbox.west)
        .lte("locations.longitude", bbox.east)
        .limit(capped)

      if (fictionIds && fictionIds.length > 0) {
        query = query.in("fiction_id", fictionIds)
      }

      const { data: rows, error } = await query

      if (error) {
        console.error("[places repo] getByBbox:", error.message)
        return []
      }

      const placeIds = (rows ?? []).map((r) => r.id as string)
      if (placeIds.length === 0) return []
      const avatarByPlaceId = await loadPlaceAvatarThumbs(supabase, placeIds)

      return (rows ?? []).map((r) => {
        const rRec = r as Record<string, unknown>
        const loc = parseLocationEmbedFromPlaceRow(rRec)
        const pid = r.id as string
        const placeName = str(rRec, "name", "name") || "Place"
        const placeSlug = str(rRec, "slug", "slug") || pid
        const avatar = avatarByPlaceId.get(pid)

        return {
          id: pid,
          placeId: pid,
          name: placeName,
          slug: placeSlug,
          fictionId: (r.fiction_id as string) ?? "",
          location: {
            name: loc ? str(loc, "name", "name") || "Unknown place" : "Unknown place",
            address: loc ? str(loc, "formatted_address", "formattedAddress") : "",
            lat: loc ? num(loc, "latitude", "latitude") : 0,
            lng: loc ? num(loc, "longitude", "longitude") : 0,
            cityId: loc ? str(loc, "city_id", "cityId") : "",
            locationType: loc ? optStr(loc, "type", "type") : null,
            isLandmark: loc ? Boolean(loc.is_landmark ?? loc.isLandmark) : false,
            streetViewReference: loc ? parseStreetViewReferenceFromLocationEmbed(loc) : null,
          },
          image: avatar?.url ?? "/placeholder.svg",
          imageFocus: avatar?.focus ?? null,
          videoUrl: "",
          description: (r.description as string | null) ?? "",
          sceneDescription: "",
          sceneQuote: undefined,
          visitTip: undefined,
          relationKind: optRelationKind(rRec),
          shootEnvironment: optShootEnvironment(rRec),
        }
      })
    },

    async getClustersInBbox(input: GetClustersInBboxInput): Promise<MapCluster[]> {
      const { bbox, gridDeg, fictionIds, maxClusters = WORLD_MAX_CLUSTERS } = input
      if (!(gridDeg > 0)) return []
      const supabase = await getSupabase()
      const capped = Math.max(1, Math.min(maxClusters, 500))

      const { data: rows, error } = await supabase.rpc("map_place_clusters", {
        p_west: bbox.west,
        p_south: bbox.south,
        p_east: bbox.east,
        p_north: bbox.north,
        p_grid_deg: gridDeg,
        p_fiction_ids: fictionIds?.length ? fictionIds : null,
        p_max_clusters: capped,
      })

      if (error) {
        console.error("[places repo] getClustersInBbox rpc:", error.message)
        return []
      }

      // Hot path: RPC aggregates only — no fiction cover/title round-trip. Nothing renders
      // fictionCovers today (WorldClusterPin is a text/count pill); wiring a real consumer
      // back in later should fetch covers lazily (e.g. on hover) instead of blocking every
      // viewport fetch on two extra Supabase round-trips for unused data (docs/plans/2026-07-26-free-world-perf.md P1.3).
      const clusters: MapCluster[] = []

      for (const row of rows ?? []) {
        const lat = Number(row.lat)
        const lng = Number(row.lng)
        const count = Number(row.place_count) || 0
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || !(count > 0)) continue

        clusters.push({
          id: String(row.cluster_id ?? `${lat}:${lng}`),
          lat,
          lng,
          count,
          cityCount: Number(row.city_count) || 0,
          dominantCityId: row.dominant_city_id ? String(row.dominant_city_id) : null,
          dominantShare: Number(row.dominant_share) || 0,
          fictionTotal: Number(row.fiction_total) || 0,
          fictionCovers: [],
        })
      }

      return clusters
    },

    getByFictionIdAndSlug: cache(
      async (fictionId: string, slug: string, avatarVariant: "sm" | "lg" | "xl" = "sm"): Promise<Place | null> => {
        const supabase = await getSupabase()
        const { data: row, error } = await supabase
          .from("places")
          .select(
            `id, fiction_id, description, active, name, slug, shoot_environment, relation_kind,
             location:locations!inner (
               ${LOCATION_EMBED_SELECT}
             )`
          )
          .eq("fiction_id", fictionId)
          .eq("slug", slug.trim())
          .eq("active", true)
          .eq("status", "approved")
          .maybeSingle()

        if (error || !row) {
          if (error) console.error("[places repo] getByFictionIdAndSlug:", error.message)
          return null
        }
        // Reuse getById for avatar variants (single code path; avoids a second geo join).
        return port.getById(row.id as string, avatarVariant)
      },
    ),

    listSlugsByFictionId: cache(async (fictionId: string): Promise<string[]> => {
      const supabase = await getSupabase()
      const { data, error } = await supabase.from("places").select("slug").eq("fiction_id", fictionId)
      if (error) return []
      return (data ?? []).map((r) => String(r.slug)).filter(Boolean)
    }),

    listActivePlacesForSitemap: cache(async (): Promise<SitemapPlaceEntry[]> => {
      const supabase = await getSupabase()
      const { data, error } = await supabase
        .from("places")
        .select("slug, updated_at, fictions!inner ( slug, active )")
        .eq("active", true)
        .eq("status", "approved")

      if (error || !data) return []

      return (data as Record<string, unknown>[])
        .map((row) => {
          const rawFiction = row.fictions
          const fiction = Array.isArray(rawFiction) ? rawFiction[0] : rawFiction
          if (!fiction || typeof fiction !== "object") return null
          const f = fiction as Record<string, unknown>
          if (!f.active) return null
          const fictionSlug = typeof f.slug === "string" ? f.slug.trim() : ""
          const placeSlug = typeof row.slug === "string" ? row.slug.trim() : ""
          if (!fictionSlug || !placeSlug) return null
          return {
            placeSlug,
            fictionSlug,
            updatedAt: String(row.updated_at ?? new Date().toISOString()),
          }
        })
        .filter((e): e is SitemapPlaceEntry => e != null)
    }),

    async searchApprovedActiveByName(query, limit): Promise<PublicCatalogPlaceMatch[]> {
      return searchPublicPlaces(getSupabase, "name", query, limit)
    },

    async searchApprovedActiveByCityName(query, limit): Promise<PublicCatalogPlaceMatch[]> {
      return searchPublicPlaces(getSupabase, "city", query, limit)
    },

    async create(data: CreatePlaceRepoInput): Promise<{ placeId: string; slug: string } | null> {
      const supabase = await getSupabase()

      const locationName = data.locationName.trim()
      const placeName = data.placeName.trim()

      const { data: locationRow, error: locationError } = await supabase
        .from("locations")
        .insert({
          city_id: data.cityId,
          name: locationName,
          formatted_address: data.formattedAddress?.trim() || locationName,
          post_code: null,
          latitude: data.latitude,
          longitude: data.longitude,
          external_id: null,
          provider: "mapbox",
          is_landmark: !!data.isLandmark,
          type: data.locationType?.trim() || null,
        })
        .select("id")
        .single()

      if (locationError || !locationRow) {
        console.error("[places repo] create location failed:", locationError?.message)
        return null
      }

      const locationId = locationRow.id as string

      if (data.streetViewReference) {
        const viewOk = await upsertLocationViewReference(
          supabase,
          locationId,
          data.streetViewReference,
        )
        if (!viewOk) return null
      }

      const { data: placeRow, error: placeError } = await supabase
        .from("places")
        .insert({
          fiction_id: data.fictionId,
          location_id: locationId,
          name: placeName,
          slug: data.slug,
          description: data.description.trim(),
          active: data.status !== "pending",
          status: data.status,
          created_by: data.created_by,
          relation_kind: data.relationKind,
          shoot_environment: data.shootEnvironment ?? null,
        })
        .select("id, slug")
        .single()

      if (placeError || !placeRow) {
        console.error("[places repo] create place failed:", placeError?.message)
        return null
      }

      return {
        placeId: placeRow.id as string,
        slug: String(placeRow.slug),
      }
    },

    async update(placeId: string, data: UpdatePlaceData): Promise<boolean> {
      const supabase = await getSupabase()

      const { data: placeRow, error: placeFetchError } = await supabase
        .from("places")
        .select("location_id")
        .eq("id", placeId)
        .single()

      if (placeFetchError || !placeRow?.location_id) return false

      const locationName = data.locationName.trim()
      const placeName = data.placeName.trim()
      const locationId = placeRow.location_id as string
      const locationUpdate: Record<string, unknown> = {
        name: locationName,
        formatted_address: data.formattedAddress?.trim() || locationName,
        latitude: data.latitude,
        longitude: data.longitude,
        city_id: data.cityId,
        is_landmark: !!data.isLandmark,
      }
      if (data.locationType !== undefined) {
        locationUpdate.type = data.locationType?.trim() || null
      }

      const { error: locationError } = await supabase
        .from("locations")
        .update(locationUpdate)
        .eq("id", locationId)

      if (locationError) return false

      if (data.streetViewReference !== undefined) {
        if (data.streetViewReference) {
          const viewOk = await upsertLocationViewReference(
            supabase,
            locationId,
            data.streetViewReference,
          )
          if (!viewOk) return false
        } else {
          const viewOk = await deleteLocationViewReference(supabase, locationId)
          if (!viewOk) return false
        }
      }

      const { error: placeError } = await supabase
        .from("places")
        .update({
          fiction_id: data.fictionId,
          name: placeName,
          description: data.description.trim(),
          relation_kind: data.relationKind,
          shoot_environment: data.shootEnvironment ?? null,
        })
        .eq("id", placeId)

      return !placeError
    },

    async delete(placeId: string): Promise<boolean> {
      const supabase = await getSupabase()

      const { data: assetRows } = await supabase
        .from("asset_images")
        .select("url")
        .eq("entity_type", "place")
        .eq("entity_id", placeId)

      if (assetRows?.length) {
        const paths: string[] = []
        for (const row of assetRows) {
          const pathMatch = row.url?.match(/\/storage\/v1\/object\/public\/[^/]+\/(.+)$/)
          if (pathMatch?.[1]) paths.push(pathMatch[1])
        }
        if (paths.length) {
          try {
            await supabase.storage.from(ASSET_IMAGES_BUCKET).remove(paths)
          } catch {
            // continue even if storage remove fails (e.g. bucket missing)
          }
        }
        await supabase
          .from("asset_images")
          .delete()
          .eq("entity_type", "place")
          .eq("entity_id", placeId)
      }

      const { data, error } = await supabase
        .from("places")
        .delete()
        .eq("id", placeId)
        .select("id")
      if (error) return false
      return Array.isArray(data) && data.length === 1
    },
  }
  return port
}

export const supabaseRepositoryAdapter = createPlacesSupabaseAdapter(createClient)
