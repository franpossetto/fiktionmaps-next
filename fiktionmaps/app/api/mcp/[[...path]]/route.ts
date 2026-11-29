import { handleMcp } from "@/src/mcp/http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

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
