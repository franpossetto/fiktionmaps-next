export type McpIdentity = {
  userId: string
  clientId: string
}

export type McpOAuthAuthorization =
  | { ok: true; adminUserId: string; clientId: string }
  | { ok: false; status: 401 | 403 | 503; error: string }
