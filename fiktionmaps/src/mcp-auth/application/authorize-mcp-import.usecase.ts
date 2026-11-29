import type { McpIdentity, McpOAuthAuthorization } from "../domain/mcp-authorization"
import type { UsersRepositoryPort } from "@/src/users/domain/user.repository"
import { isUserAdminUseCase } from "@/src/users/application/is-user-admin.usecase"

/** Initial delegation is deliberately import-only, not all administrator powers. */
export async function authorizeMcpImportUseCase(
  identity: McpIdentity,
  deps: {
    allowedClientIds: string[]
    hasActiveSession: (userId: string) => Promise<boolean>
    users: UsersRepositoryPort
  },
): Promise<McpOAuthAuthorization> {
  if (!deps.allowedClientIds.includes(identity.clientId)) {
    return { ok: false, status: 403, error: "This connection is not permitted to import" }
  }
  if (!await deps.hasActiveSession(identity.userId)) {
    return { ok: false, status: 401, error: "Connection authorization is missing or revoked" }
  }
  if (!await isUserAdminUseCase(identity.userId, deps.users)) {
    return { ok: false, status: 403, error: "Administrator access is required to import" }
  }
  return { ok: true, adminUserId: identity.userId, clientId: identity.clientId }
}
