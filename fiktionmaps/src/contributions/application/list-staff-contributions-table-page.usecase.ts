import type {
  StaffContributionsTablePageInput,
  StaffContributionsTablePageResult,
} from "@/src/contributions/domain/contribution.entity"
import type { ContributionsRepositoryPort } from "@/src/contributions/domain/contribution.repository"

export async function listStaffContributionsTablePageUseCase(
  input: StaffContributionsTablePageInput,
  repo: ContributionsRepositoryPort,
): Promise<StaffContributionsTablePageResult> {
  return repo.listStaffContributionsTablePage(input)
}
