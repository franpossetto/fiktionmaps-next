const TIMEOUT_MS = 15_000
const MAX_BYTES = 10 * 1024 * 1024

/** Download a remote image into a File for asset upload. */
export async function downloadRemoteImageFile(
  url: string,
  fileName: string,
): Promise<File | null> {
  const trimmed = url.trim()
  if (!trimmed) return null
  try {
    const res = await fetch(trimmed, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!res.ok) {
      console.warn(`[mcp/image] ${trimmed} → HTTP ${res.status}`)
      return null
    }
    const buffer = Buffer.from(await res.arrayBuffer())
    if (buffer.length === 0 || buffer.length > MAX_BYTES) return null
    const contentType = res.headers.get("content-type")?.split(";")[0]?.trim() || "image/jpeg"
    if (!contentType.startsWith("image/")) return null
    return new File([buffer], fileName, { type: contentType })
  } catch (err) {
    console.error(`[mcp/image] ${trimmed} failed:`, err)
    return null
  }
}
