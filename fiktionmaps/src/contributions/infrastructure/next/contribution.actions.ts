"use server"

import { revalidatePath, updateTag } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import { uuidSchema } from "@/lib/validation/primitives"
import { zodErrorMessage } from "@/lib/validation/http"
import { getFictionScopeContributorContributionsUseCase } from "@/src/contributions/application/get-fiction-scope-contributor-contributions.usecase"
import { getContributorEntityScopeCountsUseCase } from "@/src/contributions/application/get-contributor-entity-scope-counts.usecase"
import { approveContributionUseCase } from "@/src/contributions/application/approve-contribution.usecase"
import { createContributionUseCase } from "@/src/contributions/application/create-contribution.usecase"
import { deleteContributionUseCase } from "@/src/contributions/application/delete-contribution.usecase"
import { ensureUserIsModeratorUseCase } from "@/src/contributions/application/ensure-user-is-moderator.usecase"
import { getContributionByIdUseCase } from "@/src/contributions/application/get-contribution-by-id.usecase"
import { listAdminContributionsPageUseCase } from "@/src/contributions/application/list-admin-contributions-page.usecase"
import { rejectContributionUseCase } from "@/src/contributions/application/reject-contribution.usecase"
import { isUserAdminUseCase } from "@/src/users/application/is-user-admin.usecase"
import { createUsersSupabaseAdapter } from "@/src/users/infrastructure/supabase/user.repository.impl"
import { getPlaceByIdUseCase } from "@/src/places/application/get-place-by-id.usecase"
import { parseImageFocusFromFormData } from "@/lib/asset-images/image-focus"
import { uploadEntityImage, validateImageFile } from "@/lib/asset-images/image-variant-service"
import { PERSON_AVATAR_UPLOAD_VARIANTS } from "@/lib/asset-images/variant-sizes"
import { submitPlaceAddPhotoContributionUseCase } from "@/src/contributions/application/submit-place-add-photo-contribution.usecase"
import { submitFictionAddPhotoContributionUseCase } from "@/src/contributions/application/submit-fiction-add-photo-contribution.usecase"
import { submitAddPlaceToSceneContributionUseCase } from "@/src/contributions/application/submit-add-place-to-scene-contribution.usecase"
import { submitAddCreditsContributionUseCase } from "@/src/contributions/application/submit-add-credits-contribution.usecase"
import { submitLinkPlaceRelationshipContributionUseCase } from "@/src/contributions/application/submit-link-place-relationship-contribution.usecase"
import { MODERATOR_ROLES } from "@/src/contributions/domain/contribution.config"
import type { ContributionEntityType } from "@/src/contributions/domain/contribution.entity"
import {
  approveContributionSchema,
  createContributionSchema,
  rejectContributionSchema,
  submitPlaceAddPhotoContributionSchema,
  submitFictionAddPhotoContributionSchema,
  submitAddPlaceToSceneContributionSchema,
  submitAddCreditsContributionSchema,
  submitLinkPlaceRelationshipContributionSchema,
} from "@/src/contributions/domain/contribution.schemas"
import { supabaseRepositoryAdapter as placesRepo } from "@/src/places/infrastructure/supabase/place.repository.impl"
import { supabaseRepositoryAdapter as fictionsRepo } from "@/src/fictions/infrastructure/supabase/fiction.repository.impl"
import { placeRelationshipsSupabaseAdapter } from "@/src/place-relationships/infrastructure/supabase/place-relationship.repository.impl"
import { scenesSupabaseAdapter as scenesRepo } from "@/src/scenes/infrastructure/supabase/scene.repository.impl"
import { supabaseRepositoryAdapter as contributionsRepo } from "@/src/contributions/infrastructure/supabase/contribution.repository.impl"
import { supabaseRepositoryAdapter as personsRepo } from "@/src/persons/infrastructure/supabase/person.repository.impl"
import { profilesReaderSupabaseAdapter } from "@/src/contributions/infrastructure/supabase/profiles-reader.supabase"
import {
  getProfileContributionsPageForViewer,
  getStaffContributionsTablePageForStaffSession,
} from "@/src/contributions/infrastructure/next/contribution.queries"
import { STAFF_CONTRIBUTIONS_TABLE_PAGE_SIZE } from "@/src/contributions/domain/contribution.config"
import type { StaffFictionContributionsFeedStatusTab } from "@/src/contributions/domain/contribution.entity"
import type {
  ApproveContributionResult,
  CreateContributionResult,
  DeleteContributionResult,
  ListAdminContributionsResult,
  ListProfileContributionsPageActionResult,
  ListStaffContributionsTablePageResult,
  RejectContributionResult,
  GetFictionScopeContributorContributionsResult,
} from "./contribution.actions.types"
import type { ApproveContributionData, CreateContributionData, RejectContributionData } from "@/src/contributions/domain/contribution.schemas"

export type {
  ApproveContributionResult,
  CreateContributionResult,
  DeleteContributionResult,
  ListAdminContributionsResult,
  ListProfileContributionsPageActionResult,
  ListStaffContributionsTablePageResult,
  RejectContributionResult,
  GetFictionScopeContributorContributionsResult,
} from "./contribution.actions.types"

export async function listProfileContributionsPageAction(
  profileUserId: string,
  page: number,
): Promise<ListProfileContributionsPageActionResult> {
  const parsed = uuidSchema.safeParse(profileUserId)
  if (!parsed.success) return { success: false, error: "Invalid profile" }

  const result = await getProfileContributionsPageForViewer(parsed.data, page)
  return { success: true, items: result.items, totalCount: result.totalCount }
}

function parseStaffTableStatusTab(raw: string): StaffFictionContributionsFeedStatusTab {
  const s = raw.trim().toLowerCase()
  if (s === "pending" || s === "approved" || s === "rejected") return s
  return "all"
}

/** Staff contributions table: filter/page without full RSC navigation. */
export async function listStaffContributionsTablePageAction(
  statusTabRaw: string,
  page: number,
): Promise<ListStaffContributionsTablePageResult> {
  const statusTab = parseStaffTableStatusTab(statusTabRaw)
  const safePage = Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1
  const result = await getStaffContributionsTablePageForStaffSession({
    page: safePage,
    statusTab,
    pageSize: STAFF_CONTRIBUTIONS_TABLE_PAGE_SIZE,
  })
  return {
    success: true,
    items: result.items,
    hasMore: result.hasMore,
    page: safePage,
  }
}

const usersRepo = createUsersSupabaseAdapter(createClient)

const ADMIN_CONTRIBUTIONS_PAGE_SIZE = 50

async function revalidateContributionEntityTags(entityType: ContributionEntityType, entityId: string) {
  switch (entityType) {
    case "fiction":
      updateTag("fictions")
      updateTag(`fiction-${entityId}`)
      break
    case "place": {
      updateTag("places")
      updateTag(`place-${entityId}`)
      const place = await getPlaceByIdUseCase(entityId, placesRepo)
      if (place?.fictionId) {
        updateTag("fictions")
        updateTag(`fiction-${place.fictionId}`)
      }
      break
    }
    case "scene":
      updateTag("scenes")
      updateTag(`scene-${entityId}`)
      break
    default: {
      const _exhaustive: never = entityType
      void _exhaustive
    }
  }
}

export async function createContributionAction(data: CreateContributionData): Promise<CreateContributionResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return { success: false, error: "Unauthorized" }
  }

  const parsed = createContributionSchema.safeParse(data)
  if (!parsed.success) return { success: false, error: zodErrorMessage(parsed.error) }

  const autoApprove = await ensureUserIsModeratorUseCase(
    user.id,
    profilesReaderSupabaseAdapter,
    MODERATOR_ROLES,
  )

  const result = await createContributionUseCase(
    { ...parsed.data, userId: user.id },
    contributionsRepo,
    autoApprove,
  )
  if (!result) return { success: false, error: "Failed to create contribution" }

  revalidatePath("/admin")
  revalidatePath("/contributions")
  updateTag("contributions")
  await revalidateContributionEntityTags(parsed.data.entityType, parsed.data.entityId)
  if (result.autoApproved) {
    updateTag("profiles")
  }
  return { success: true, contributionId: result.contributionId, autoApproved: result.autoApproved }
}

export type SubmitPlaceAddPhotoContributionResult =
  | { success: true; contributionId: string; autoApproved: boolean; previewUrl: string }
  | { success: false; error: string }

export async function submitPlaceAddPhotoContributionAction(
  formData: FormData,
): Promise<SubmitPlaceAddPhotoContributionResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return { success: false, error: "Unauthorized" }
  }

  const placeId = formData.get("placeId")
  const file = formData.get("imageFile")

  const parsed = submitPlaceAddPhotoContributionSchema.safeParse({
    placeId: typeof placeId === "string" ? placeId : "",
  })
  if (!parsed.success) return { success: false, error: zodErrorMessage(parsed.error) }
  if (!(file instanceof File) || file.size === 0) {
    return { success: false, error: "No image file provided" }
  }

  const autoApprove = await ensureUserIsModeratorUseCase(
    user.id,
    profilesReaderSupabaseAdapter,
    MODERATOR_ROLES,
  )

  const result = await submitPlaceAddPhotoContributionUseCase(
    {
      userId: user.id,
      placeId: parsed.data.placeId,
      imageFile: file,
      autoApprove,
      focus: parseImageFocusFromFormData(formData),
    },
    contributionsRepo,
    placesRepo,
  )

  if (!result.success) return result

  revalidatePath("/contributions")
  revalidatePath("/profile/contribute")
  updateTag("contributions")
  updateTag("places")
  updateTag(`place-${parsed.data.placeId}`)
  if (result.autoApproved) updateTag("profiles")

  return result
}

export type SubmitFictionAddPhotoContributionResult =
  | { success: true; contributionId: string; autoApproved: boolean; previewUrl: string }
  | { success: false; error: string }

export async function submitFictionAddPhotoContributionAction(
  formData: FormData,
): Promise<SubmitFictionAddPhotoContributionResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return { success: false, error: "Unauthorized" }
  }

  const fictionId = formData.get("fictionId")
  const targetRole = formData.get("targetRole")
  const photoFile = formData.get("photoFile")

  const parsed = submitFictionAddPhotoContributionSchema.safeParse({
    fictionId: typeof fictionId === "string" ? fictionId : "",
    targetRole: typeof targetRole === "string" ? targetRole : "",
  })
  if (!parsed.success) return { success: false, error: zodErrorMessage(parsed.error) }
  if (!(photoFile instanceof File) || photoFile.size === 0) {
    return { success: false, error: "No image provided" }
  }

  const autoApprove = await ensureUserIsModeratorUseCase(
    user.id,
    profilesReaderSupabaseAdapter,
    MODERATOR_ROLES,
  )

  const result = await submitFictionAddPhotoContributionUseCase(
    {
      userId: user.id,
      fictionId: parsed.data.fictionId,
      targetRole: parsed.data.targetRole,
      file: photoFile,
      autoApprove,
      focus: parseImageFocusFromFormData(formData),
    },
    contributionsRepo,
    fictionsRepo,
  )

  if (!result.success) return result

  revalidatePath("/contributions")
  revalidatePath("/profile/contribute")
  updateTag("contributions")
  updateTag("fictions")
  updateTag(`fiction-${parsed.data.fictionId}`)
  if (result.autoApproved) updateTag("profiles")

  return result
}

export type SubmitAddPlaceToSceneContributionResult =
  | { success: true; contributionIds: string[]; autoApproved: boolean }
  | { success: false; error: string }

export async function submitAddPlaceToSceneContributionAction(
  formData: FormData,
): Promise<SubmitAddPlaceToSceneContributionResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return { success: false, error: "Unauthorized" }
  }

  const sceneId = formData.get("sceneId")
  const placeIdsRaw = formData.get("placeIds")
  let placeIds: string[] = []
  if (typeof placeIdsRaw === "string" && placeIdsRaw.trim()) {
    try {
      const parsedJson = JSON.parse(placeIdsRaw) as unknown
      if (Array.isArray(parsedJson)) {
        placeIds = parsedJson.filter((v): v is string => typeof v === "string" && v.trim().length > 0)
      }
    } catch {
      placeIds = []
    }
  }
  if (placeIds.length === 0) {
    const legacy = formData.get("placeId")
    if (typeof legacy === "string" && legacy.trim()) placeIds = [legacy.trim()]
  }

  const parsed = submitAddPlaceToSceneContributionSchema.safeParse({
    sceneId: typeof sceneId === "string" ? sceneId : "",
    placeIds,
  })
  if (!parsed.success) return { success: false, error: zodErrorMessage(parsed.error) }

  const autoApprove = await ensureUserIsModeratorUseCase(
    user.id,
    profilesReaderSupabaseAdapter,
    MODERATOR_ROLES,
  )

  const result = await submitAddPlaceToSceneContributionUseCase(
    {
      userId: user.id,
      sceneId: parsed.data.sceneId,
      placeIds: parsed.data.placeIds,
      autoApprove,
    },
    {
      contributionsRepo,
      scenesRepo,
      placesRepo,
    },
  )

  if (!result.success) return result

  revalidatePath("/contributions")
  revalidatePath("/profile/contribute")
  updateTag("contributions")
  updateTag("scenes")
  updateTag(`scene-${parsed.data.sceneId}`)
  updateTag("places")
  for (const placeId of parsed.data.placeIds) updateTag(`place-${placeId}`)
  if (result.autoApproved) updateTag("profiles")

  return result
}

export type SubmitAddCreditsContributionResult =
  | { success: true; contributionId: string; autoApproved: boolean }
  | { success: false; error: string }

export async function submitAddCreditsContributionAction(
  formData: FormData,
): Promise<SubmitAddCreditsContributionResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return { success: false, error: "Unauthorized" }
  }

  const fictionId = formData.get("fictionId")
  const role = formData.get("role")
  const personIdRaw = formData.get("personId")
  const personNameRaw = formData.get("personName")
  const photoFile = formData.get("photo")

  const parsed = submitAddCreditsContributionSchema.safeParse({
    fictionId: typeof fictionId === "string" ? fictionId : "",
    role: typeof role === "string" ? role : "",
    personId:
      typeof personIdRaw === "string" && personIdRaw.trim() ? personIdRaw.trim() : undefined,
    personName:
      typeof personNameRaw === "string" && personNameRaw.trim() ? personNameRaw.trim() : undefined,
  })
  if (!parsed.success) return { success: false, error: zodErrorMessage(parsed.error) }

  const wantsPhoto =
    photoFile instanceof File &&
    photoFile.size > 0 &&
    !parsed.data.personId
  if (wantsPhoto) {
    const validationError = validateImageFile(photoFile)
    if (validationError) return { success: false, error: validationError }
  }

  const autoApprove = await ensureUserIsModeratorUseCase(
    user.id,
    profilesReaderSupabaseAdapter,
    MODERATOR_ROLES,
  )

  const result = await submitAddCreditsContributionUseCase(
    {
      userId: user.id,
      fictionId: parsed.data.fictionId,
      role: parsed.data.role,
      personId: parsed.data.personId,
      personName: parsed.data.personName,
      autoApprove,
    },
    {
      contributionsRepo,
      fictionsRepo,
      personsRepo,
    },
  )

  if (!result.success) return result

  if (wantsPhoto && result.personWasCreated && photoFile instanceof File) {
    const uploaded = await uploadEntityImage({
      entityType: "person",
      entityId: result.personId,
      role: "avatar",
      variants: PERSON_AVATAR_UPLOAD_VARIANTS,
      file: photoFile,
      replace: true,
      focus: parseImageFocusFromFormData(formData),
      codec: "avif",
    })
    if (uploaded.success) {
      const photoUrl = uploaded.urls.sm ?? uploaded.urls.xs ?? uploaded.urls.lg ?? null
      if (photoUrl) {
        const person = await personsRepo.getById(result.personId)
        if (person) {
          await personsRepo.update(result.personId, { name: person.name, photo_url: photoUrl })
        }
      }
    }
  }

  revalidatePath("/contributions")
  revalidatePath("/profile/contribute")
  updateTag("contributions")
  updateTag("fictions")
  updateTag(`fiction-${parsed.data.fictionId}`)
  updateTag("persons")
  if (result.autoApproved) updateTag("profiles")

  return {
    success: true,
    contributionId: result.contributionId,
    autoApproved: result.autoApproved,
  }
}

export type SubmitLinkPlaceRelationshipContributionResult =
  | { success: true; contributionId: string; autoApproved: boolean }
  | { success: false; error: string }

export async function submitLinkPlaceRelationshipContributionAction(
  input: unknown,
): Promise<SubmitLinkPlaceRelationshipContributionResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return { success: false, error: "Unauthorized" }
  }

  const parsed = submitLinkPlaceRelationshipContributionSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: zodErrorMessage(parsed.error) }

  const autoApprove = await ensureUserIsModeratorUseCase(
    user.id,
    profilesReaderSupabaseAdapter,
    MODERATOR_ROLES,
  )

  const result = await submitLinkPlaceRelationshipContributionUseCase(
    {
      ...parsed.data,
      userId: user.id,
      autoApprove,
    },
    {
      contributionsRepo,
      placesRepo,
      relationshipsRepo: placeRelationshipsSupabaseAdapter,
      fictionsRepo,
    },
  )

  if (!result.success) return result

  revalidatePath("/contributions")
  revalidatePath("/profile/contribute")
  updateTag("contributions")
  updateTag("places")
  if (parsed.data.kind === "shared_clone") {
    updateTag(`place-${parsed.data.sourcePlaceId}`)
    updateTag("fictions")
    updateTag(`fiction-${parsed.data.targetFictionId}`)
  } else {
    updateTag(`place-${parsed.data.placeAId}`)
    updateTag(`place-${parsed.data.placeBId}`)
  }
  if (result.autoApproved) {
    updateTag("place-relationships")
    updateTag("profiles")
  }

  return result
}

export async function approveContributionAction(data: ApproveContributionData): Promise<ApproveContributionResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return { success: false, error: "Unauthorized" }
  }

  const moderatorOk = await ensureUserIsModeratorUseCase(
    user.id,
    profilesReaderSupabaseAdapter,
    MODERATOR_ROLES,
  )
  if (!moderatorOk) {
    return { success: false, error: "Unauthorized" }
  }

  const parsed = approveContributionSchema.safeParse(data)
  if (!parsed.success) return { success: false, error: zodErrorMessage(parsed.error) }

  const contributionBefore = await getContributionByIdUseCase(parsed.data.id, contributionsRepo)
  if (!contributionBefore) return { success: false, error: "Contribution not found" }

  const ok = await approveContributionUseCase({ ...parsed.data, moderatorId: user.id }, contributionsRepo)
  if (!ok) return { success: false, error: "Approve failed or contribution is not pending" }

  revalidatePath("/admin")
  revalidatePath("/contributions")
  updateTag("contributions")
  updateTag("profiles")
  if (contributionBefore.type === "link_place_relationship") {
    updateTag("place-relationships")
  }
  await revalidateContributionEntityTags(contributionBefore.entityType, contributionBefore.entityId)
  return { success: true }
}

export async function rejectContributionAction(data: RejectContributionData): Promise<RejectContributionResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return { success: false, error: "Unauthorized" }
  }

  const moderatorOk = await ensureUserIsModeratorUseCase(
    user.id,
    profilesReaderSupabaseAdapter,
    MODERATOR_ROLES,
  )
  if (!moderatorOk) {
    return { success: false, error: "Unauthorized" }
  }

  const parsed = rejectContributionSchema.safeParse(data)
  if (!parsed.success) return { success: false, error: zodErrorMessage(parsed.error) }

  const contributionBefore = await getContributionByIdUseCase(parsed.data.id, contributionsRepo)
  if (!contributionBefore) return { success: false, error: "Contribution not found" }

  const ok = await rejectContributionUseCase({ ...parsed.data, moderatorId: user.id }, contributionsRepo)
  if (!ok) return { success: false, error: "Reject failed or contribution is not pending" }

  revalidatePath("/admin")
  revalidatePath("/contributions")
  updateTag("contributions")
  updateTag("profiles")
  await revalidateContributionEntityTags(contributionBefore.entityType, contributionBefore.entityId)
  return { success: true }
}

export async function getFictionScopeContributorContributionsAction(
  fictionId: string,
  userId: string,
): Promise<GetFictionScopeContributorContributionsResult> {
  if (!uuidSchema.safeParse(fictionId).success || !uuidSchema.safeParse(userId).success) {
    return { success: false, error: "Invalid id" }
  }

  try {
    const [items, scopeCounts] = await Promise.all([
      getFictionScopeContributorContributionsUseCase(fictionId, userId, contributionsRepo),
      getContributorEntityScopeCountsUseCase(userId, contributionsRepo),
    ])
    return { success: true, items, scopeCounts }
  } catch {
    return { success: false, error: "Failed to load contributor details" }
  }
}

export async function listAdminContributionsAction(
  statusTab: "pending" | "rejected" | "approved",
  offset = 0,
): Promise<ListAdminContributionsResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return { success: false, error: "Unauthorized" }
  }

  const isAdmin = await isUserAdminUseCase(user.id, usersRepo)
  if (!isAdmin) {
    return { success: false, error: "Unauthorized" }
  }

  if (statusTab !== "pending" && statusTab !== "rejected" && statusTab !== "approved") {
    return { success: false, error: "Invalid status" }
  }

  const page = await listAdminContributionsPageUseCase(
    {
      statusTab,
      limit: ADMIN_CONTRIBUTIONS_PAGE_SIZE,
      offset: Math.max(0, offset),
    },
    contributionsRepo,
  )
  return { success: true, page }
}

export async function deleteContributionAction(id: string): Promise<DeleteContributionResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return { success: false, error: "Unauthorized" }
  }

  const isAdmin = await isUserAdminUseCase(user.id, usersRepo)
  if (!isAdmin) {
    return { success: false, error: "Unauthorized" }
  }

  const parsedId = uuidSchema.safeParse(id)
  if (!parsedId.success) {
    return { success: false, error: "Invalid id" }
  }

  const contributionBefore = await getContributionByIdUseCase(parsedId.data, contributionsRepo)
  if (!contributionBefore) {
    return { success: false, error: "Contribution not found" }
  }
  if (contributionBefore.status === "approved") {
    return { success: false, error: "Approved contributions cannot be deleted" }
  }

  const ok = await deleteContributionUseCase(parsedId.data, contributionsRepo)
  if (!ok) {
    return { success: false, error: "Failed to delete contribution" }
  }

  revalidatePath("/admin")
  revalidatePath("/contributions")
  updateTag("contributions")
  updateTag("profiles")
  await revalidateContributionEntityTags(contributionBefore.entityType, contributionBefore.entityId)
  return { success: true }
}
