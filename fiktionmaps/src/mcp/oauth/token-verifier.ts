import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose"
import { z } from "zod"
import type { McpIdentity } from "@/src/mcp-auth/domain/mcp-authorization"
import type { McpOAuthConfig } from "./config"

const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>()
const claimsSchema = z.object({
  sub: z.string().uuid(),
  client_id: z.string().uuid(),
  session_id: z.string().uuid(),
  role: z.literal("authenticated"),
  iat: z.number().int().nonnegative(),
  exp: z.number().int().positive(),
})

export async function verifyMcpAccessToken(
  token: string,
  config: McpOAuthConfig,
  keys?: JWTVerifyGetKey,
): Promise<McpIdentity> {
  let trustedKeys = keys ?? keySets.get(config.issuer)
  if (!trustedKeys) {
    const remoteKeys = createRemoteJWKSet(new URL(`${config.issuer}/.well-known/jwks.json`), {
      timeoutDuration: 5000,
    })
    keySets.set(config.issuer, remoteKeys)
    trustedKeys = remoteKeys
  }
  const { payload } = await jwtVerify(token, trustedKeys, {
    issuer: config.issuer,
    audience: config.resource,
    algorithms: ["ES256", "RS256"],
    requiredClaims: ["iss", "aud", "sub", "iat", "exp", "client_id", "session_id"],
    maxTokenAge: "1h",
  })
  const claims = claimsSchema.parse(payload)
  // Do not accept a multi-purpose web+MCP token with multiple audiences.
  if (payload.aud !== config.resource || claims.exp <= claims.iat || claims.exp - claims.iat > 3600) {
    throw new Error("Invalid MCP token binding or lifetime")
  }
  return { userId: claims.sub, clientId: claims.client_id }
}
