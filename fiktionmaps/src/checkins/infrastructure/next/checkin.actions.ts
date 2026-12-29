"use server"

import { cache } from "react"
import { getSessionUserId } from "@/lib/auth/auth.service"
import { createClient } from "@/lib/supabase/server"
import { checkinsSupabaseAdapter } from "@/src/checkins/infrastructure/supabase/checkin.repository.impl"
import { checkinCityUseCase } from "@/src/checkins/application/checkin-city.usecase"
import { checkinPlaceUseCase } from "@/src/checkins/application/checkin-place.usecase"
import { listMyCityCheckinsUseCase } from "@/src/checkins/application/list-my-city-checkins.usecase"
import { getLastCityCheckinUseCase } from "@/src/checkins/application/get-last-city-checkin.usecase"
import type { CityCheckin, EnrichedPlaceCheckin, PlaceCheckin } from "@/src/checkins/domain/checkin.entity"
import type { CheckinResult } from "./checkin.actions.types"
import { loadEnrichedPlaceCheckinsForCurrentUser } from "./checkin.queries"

export type { CheckinResult } from "./checkin.actions.types"
export type { CityCheckin, EnrichedPlaceCheckin, PlaceCheckin } from "@/src/checkins/domain/checkin.entity"

export async function checkinCityAction(
  cityId: string,
  lat: number | null,
  lng: number | null,
  origin: "auto" | "manual",
): Promise<CheckinResult<CityCheckin>> {
  const userId = await getSessionUserId()
  if (!userId) return { data: null, error: "Unauthorized" }
  try {
    const checkin = await checkinCityUseCase(userId, cityId, lat, lng, origin, checkinsSupabaseAdapter)
    if (!checkin) return { data: null, error: "Failed to check in to city" }
    return { data: checkin, error: null }
  } catch (e) {
    return { data: null, error: e instanceof Error ? e.message : "Failed to check in to city" }
  }
}

async function fetchUserCityCheckinsAction(): Promise<CheckinResult<CityCheckin[]>> {
  const userId = await getSessionUserId()
  if (!userId) return { data: null, error: "Unauthorized" }
  try {
    const checkins = await listMyCityCheckinsUseCase(userId, checkinsSupabaseAdapter)
    return { data: checkins, error: null }
  } catch (e) {
    return { data: null, error: e instanceof Error ? e.message : "Failed to load city checkins" }
  }
}

/** Request-scoped dedupe for profile checkins reads. */
export const getUserCityCheckinsAction = cache(fetchUserCityCheckinsAction)

async function fetchLastCityCheckinAction(): Promise<CheckinResult<CityCheckin | null>> {
  // Read-only, with a verified JWT and an RLS-scoped query. Avoid a separate
  // Auth user lookup for this deferred UI hint. Writes still validate getUser().
  try {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.getClaims()
    const userId = data?.claims?.sub
    if (error || typeof userId !== "string" || !userId) {
      return { data: null, error: "Unauthorized" }
    }
    const last = await getLastCityCheckinUseCase(userId, checkinsSupabaseAdapter)
    return { data: last, error: null }
  } catch (e) {
    return {
      data: null,
      error: e instanceof Error ? e.message : "Failed to load last city checkin",
    }
  }
}

/** Used by GeoProvider to gate the "Are you in {city}?" prompt against the user's last city checkin. */
export const getLastCityCheckinAction = cache(fetchLastCityCheckinAction)

async function fetchUserPlaceCheckinsEnrichedAction(): Promise<CheckinResult<EnrichedPlaceCheckin[]>> {
  try {
    const data = await loadEnrichedPlaceCheckinsForCurrentUser()
    return { data, error: null }
  } catch (e) {
    return { data: null, error: e instanceof Error ? e.message : "Failed to load enriched place checkins" }
  }
}

/** Request-scoped dedupe for profile sidebar/list reads. */
export const getUserPlaceCheckinsEnrichedAction = cache(fetchUserPlaceCheckinsEnrichedAction)
