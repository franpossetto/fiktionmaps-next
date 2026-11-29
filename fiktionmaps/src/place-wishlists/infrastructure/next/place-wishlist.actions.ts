"use server"

import { revalidatePath } from "next/cache"
import { createAnonymousClient, createClient } from "@/lib/supabase/server"
import { uuidSchema } from "@/lib/validation/primitives"
import { listSuggestedPlacesForWishlistUseCase } from "@/src/places/application/list-suggested-places-for-wishlist.usecase"
import { createPlacesSupabaseAdapter } from "@/src/places/infrastructure/supabase/place.repository.impl"
import { getSessionUserId } from "@/lib/auth/auth.service"
import { listWishlistedPlaceIdsUseCase } from "@/src/place-wishlists/application/list-wishlisted-place-ids.usecase"
import { togglePlaceWishlistUseCase } from "@/src/place-wishlists/application/toggle-place-wishlist.usecase"
import { createPlaceWishlistsSupabaseAdapter } from "@/src/place-wishlists/infrastructure/supabase/place-wishlist.repository.impl"
import type {
  ListSuggestedPlacesForWishlistActionResult,
  ListWishlistedPlaceIdsActionResult,
  TogglePlaceWishlistActionResult,
} from "./place-wishlist.actions.types"

export type {
  ListSuggestedPlacesForWishlistActionResult,
  ListWishlistedPlaceIdsActionResult,
  TogglePlaceWishlistActionResult,
} from "./place-wishlist.actions.types"

const suggestedPlacesRepo = createPlacesSupabaseAdapter(async () => createAnonymousClient())

export async function listSuggestedPlacesForWishlistAction(): Promise<ListSuggestedPlacesForWishlistActionResult> {
  try {
    const items = await listSuggestedPlacesForWishlistUseCase(suggestedPlacesRepo, 8)
    return { success: true, items }
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : "Failed to load suggestions",
    }
  }
}

/** Session wishlist flags for a fiction's places. Runs after paint so the page can stay cached. */
export async function listWishlistedPlaceIdsAction(
  placeIds: string[],
): Promise<ListWishlistedPlaceIdsActionResult> {
  const unique = [...new Set(placeIds.filter((id) => uuidSchema.safeParse(id).success))]
  if (unique.length === 0) return { success: true, placeIds: [] }

  const userId = await getSessionUserId()
  if (!userId) return { success: true, placeIds: [] }

  try {
    const wishlisted = await listWishlistedPlaceIdsUseCase(
      userId,
      unique,
      createPlaceWishlistsSupabaseAdapter(createClient),
    )
    return { success: true, placeIds: wishlisted }
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : "Failed to load wishlist",
    }
  }
}

export async function togglePlaceWishlistAction(
  placeId: string,
): Promise<TogglePlaceWishlistActionResult> {
  const parsed = uuidSchema.safeParse(placeId)
  if (!parsed.success) return { success: false, error: "Invalid placeId" }

  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) return { success: false, error: "Unauthorized" }

  try {
    const result = await togglePlaceWishlistUseCase(
      user.id,
      parsed.data,
      createPlaceWishlistsSupabaseAdapter(createClient),
      createPlacesSupabaseAdapter(createClient),
    )
    if (!result.success) return result
    revalidatePath("/profile")
    return result
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Failed to update wishlist" }
  }
}
