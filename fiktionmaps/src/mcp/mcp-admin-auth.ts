import { z } from "zod"
import { mcpAuthMode } from "./oauth/config"

/**
 * MCP write tools: shared bearer token + admin profile id.
 * Set MCP_ADMIN_TOKEN and MCP_ADMIN_USER_ID in the server env.
 * Compatibility for existing clients configured with a fixed Authorization header.
 */
export type McpAdminAuth =
  | { ok: true; adminUserId: string }
  | { ok: false; error: string }

export function resolveMcpAdminAuth(req: Request): McpAdminAuth {
  if (mcpAuthMode() !== "legacy") return { ok: false, error: "Legacy MCP authorization is disabled" }
  const expected = process.env.MCP_ADMIN_TOKEN?.trim()
  const adminUserId = process.env.MCP_ADMIN_USER_ID?.trim()
  if (!expected || !adminUserId) {
    return { ok: false, error: "MCP admin auth is not configured on the server" }
  }

  const header = req.headers.get("authorization")?.trim() ?? ""
  const match = /^Bearer\s+(.+)$/i.exec(header)
  const token = match?.[1]?.trim() ?? ""
  if (!token || token !== expected) {
    return { ok: false, error: "Unauthorized" }
  }

  if (!z.string().uuid().safeParse(adminUserId).success) {
    return { ok: false, error: "MCP_ADMIN_USER_ID must be a valid profile UUID" }
  }

  return { ok: true, adminUserId }
}
