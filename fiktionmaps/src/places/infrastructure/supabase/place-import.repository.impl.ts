import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/supabase/database.types"
import type { FictionPlacePoint, PlaceImportRepositoryPort } from "@/src/places/domain/place-import.repository"
import { fictionPlaceImportResultSchema } from "@/src/places/domain/place-import.schemas"

type PlacePointRow = {
  id: string
  fiction_id?: string
  name: string
  slug: string
  active: boolean
  status: FictionPlacePoint["status"]
  locations:
    | { latitude: number; longitude: number }
    | Array<{ latitude: number; longitude: number }>
    | null
}

function locationOf(row: PlacePointRow): { latitude: number; longitude: number } | null {
  const raw = row.locations
  const location = Array.isArray(raw) ? raw[0] : raw
  if (!location || typeof location.latitude !== "number" || typeof location.longitude !== "number") {
    return null
  }
  return location
}

function toPoints(rows: PlacePointRow[], fallbackFictionId?: string): FictionPlacePoint[] {
  const points: FictionPlacePoint[] = []
  for (const row of rows) {
    const location = locationOf(row)
    const fictionId = row.fiction_id ?? fallbackFictionId
    if (!location || !fictionId) continue
    points.push({
      id: row.id,
      fictionId,
      name: row.name,
      slug: row.slug,
      lat: location.latitude,
      lng: location.longitude,
      active: row.active,
      status: row.status,
    })
  }
  return points
}

export function createPlaceImportSupabaseAdapter(
  getSupabase: () => Promise<SupabaseClient<Database>>,
): PlaceImportRepositoryPort {
  return {
    async assertAdministrator() {
      const supabase = await getSupabase()
      const { data, error } = await supabase.rpc("is_admin_profile")
      if (error) throw new Error(error.message)
      if (data !== true) throw new Error("Administrator access is required to import")
    },

    async listFictionPlacePoints(fictionId) {
      const supabase = await getSupabase()
      const { data, error } = await supabase
        .from("places")
        .select("id, fiction_id, name, slug, active, status, locations!inner(latitude, longitude)")
        .eq("fiction_id", fictionId)
      if (error) throw new Error(error.message)
      return toPoints((data ?? []) as PlacePointRow[], fictionId)
    },

    async listCityPlacePoints(cityId) {
      const supabase = await getSupabase()
      const { data, error } = await supabase
        .from("places")
        .select("id, fiction_id, name, slug, active, status, locations!inner(latitude, longitude)")
        .eq("locations.city_id", cityId)
      if (error) throw new Error(error.message)
      return toPoints((data ?? []) as PlacePointRow[])
    },

    async findBySlug(slug) {
      const supabase = await getSupabase()
      const trimmed = slug.trim()
      const { data, error } = await supabase
        .from("places")
        .select("id, slug, name")
        .eq("slug", trimmed)
        .limit(2)
      if (error) throw new Error(error.message)
      if (!data?.length) return null
      if (data.length > 1) {
        throw new Error("Multiple places share that slug")
      }
      const row = data[0]
      return { id: row.id, slug: row.slug, name: row.name }
    },

    async importPlace(input) {
      const supabase = await getSupabase()
      const { data, error } = await supabase.rpc("import_fiction_place", {
        p_fiction_id: input.fictionId,
        p_data: input.data,
      })
      if (error?.code === "PGRST202") {
        throw new Error("Place import requires migration 083 in Supabase")
      }
      if (error) throw new Error(error.message)
      return fictionPlaceImportResultSchema.parse(data)
    },
  }
}
