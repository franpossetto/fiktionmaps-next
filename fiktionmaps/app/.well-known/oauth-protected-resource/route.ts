import { asProtectedResourceMetadata, handleMcp } from "@/src/mcp/http"

export const dynamic = "force-dynamic"

export function GET(req: Request): Promise<Response> {
  return handleMcp(asProtectedResourceMetadata(req))
}

export function OPTIONS(req: Request): Promise<Response> {
  return handleMcp(asProtectedResourceMetadata(req))
}
