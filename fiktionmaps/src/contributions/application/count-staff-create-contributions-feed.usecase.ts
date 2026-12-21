import type { StaffCreateContributionsFeedCountInput } from "@/src/contributions/domain/contribution.entity"
import type { ContributionsRepositoryPort } from "@/src/contributions/domain/contribution.repository"

export async function countStaffCreateContributionsFeedUseCase(
  input: StaffCreateContributionsFeedCountInput,
  repo: ContributionsRepositoryPort,
): Promise<number> {
  return repo.countCreateContributionsStaffReviewFeed(input)
}
