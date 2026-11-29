import { lookup } from "node:dns/promises"
import { isIP } from "node:net"

const TIMEOUT_MS = 15_000
const MAX_BYTES = 10 * 1024 * 1024
const MAX_REDIRECTS = 3

type ImageType = "image/jpeg" | "image/png" | "image/webp" | "image/gif"

/** Classify a buffer by magic bytes. Ignores the Content-Type header. */
export function imageFormatFromBytes(buffer: Buffer): ImageType | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg"
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "image/png"
  }
  if (buffer.length >= 6 && buffer.subarray(0, 6).toString("ascii").startsWith("GIF8")) {
    return "image/gif"
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp"
  }
  return null
}

/** True for loopback, private, link-local and cloud metadata addresses. */
export function isBlockedIpAddress(ip: string): boolean {
  const normalized = ip.toLowerCase().replace(/^\[|\]$/g, "")
  if (normalized.startsWith("::ffff:")) return isBlockedIpAddress(normalized.slice(7))
  if (isIP(normalized) === 6) {
    return normalized === "::1" || normalized === "::" || normalized.startsWith("fc") || normalized.startsWith("fd") || normalized.startsWith("fe80")
  }
  const parts = normalized.split(".").map((part) => Number(part))
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false
  }
  const [a, b] = parts
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  return false
}

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "")
  return host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host === "metadata.google.internal"
}

async function assertPublicHttpsUrl(raw: string): Promise<URL> {
  const url = new URL(raw)
  if (url.protocol !== "https:") throw new Error("Image URL must be https")
  if (url.username || url.password) throw new Error("Image URL cannot include credentials")
  if (isBlockedHostname(url.hostname)) throw new Error("Image host is not allowed")
  if (isIP(url.hostname)) {
    if (isBlockedIpAddress(url.hostname)) throw new Error("Image host is not allowed")
    return url
  }
  const addresses = await lookup(url.hostname, { all: true })
  if (addresses.length === 0 || addresses.some((address) => isBlockedIpAddress(address.address))) {
    throw new Error("Image host is not allowed")
  }
  return url
}

async function readLimited(response: Response): Promise<Buffer | null> {
  if (!response.body) return null
  const reader = response.body.getReader()
  const chunks: Buffer[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > MAX_BYTES) {
      await reader.cancel()
      return null
    }
    chunks.push(Buffer.from(value))
  }
  if (total === 0) return null
  return Buffer.concat(chunks)
}

/** Download a remote https image into a File. Rejects private hosts, extra redirects and non-images. */
export async function downloadRemoteImageFile(
  url: string,
  fileName: string,
): Promise<File | null> {
  const trimmed = url.trim()
  if (!trimmed) return null
  try {
    let current = trimmed
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const target = await assertPublicHttpsUrl(current)
      const response = await fetch(target, {
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location")
        if (!location || hop === MAX_REDIRECTS) return null
        current = new URL(location, target).href
        continue
      }
      if (!response.ok) {
        console.warn(`[mcp/image] ${trimmed} → HTTP ${response.status}`)
        return null
      }
      const buffer = await readLimited(response)
      if (!buffer) return null
      const contentType = imageFormatFromBytes(buffer)
      if (!contentType) return null
      return new File([new Uint8Array(buffer)], fileName, { type: contentType })
    }
    return null
  } catch (err) {
    console.error(`[mcp/image] ${trimmed} failed:`, err)
    return null
  }
}
