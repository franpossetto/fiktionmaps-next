import type { UsersRepositoryPort } from "@/src/users/domain/user.repository"
import type { SessionAccess } from "@/src/users/domain/user.views"

export async function getSessionAccessUseCase(
  userId: string,
  repo: UsersRepositoryPort
): Promise<SessionAccess | null> {
  return repo.getSessionAccess(userId)
}
