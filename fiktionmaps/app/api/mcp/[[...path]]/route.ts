import { handleMcp } from "@/src/mcp/http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
/** Enough for deferred AVIF variants after the MCP response (see after()). */
export const maxDuration = 300

export function GET(req: Request): Promise<Response> {
  return handleMcp(req)
}

export function POST(req: Request): Promise<Response> {
  return handleMcp(req)
}

export function DELETE(req: Request): Promise<Response> {
  return handleMcp(req)
}

export function OPTIONS(req: Request): Promise<Response> {
  return handleMcp(req)
}
