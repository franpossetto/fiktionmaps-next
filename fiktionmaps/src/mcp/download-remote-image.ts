import type { LookupAddress, LookupOptions } from "node:dns"
import { lookup } from "node:dns/promises"
import https from "node:https"
import { isIP } from "node:net"
import { Readable } from "node:stream"

const TIMEOUT_MS = 15_000
const MAX_BYTES = 10 * 1024 * 1024
const MAX_REDIRECTS = 3
const IMAGE_USER_AGENT = "fiktionmaps/1.0 (https://fiktions.com)"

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

type HostAddress = { address: string; family: number }
type CheckedUrl = { url: URL; address: string }
type ResolveHost = (hostname: string) => Promise<HostAddress[]>

const resolvePublicHost: ResolveHost = (hostname) => lookup(hostname, { all: true })

function pinConnectionLookup(address: string) {
  const family = isIP(address)
  return (_hostname: string, options: LookupOptions, callback: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void) => {
    if (family === 0 || isBlockedIpAddress(address)) {
      const error = new Error("Image host is not allowed") as NodeJS.ErrnoException
      error.code = "ECONNREFUSED"
      ;(callback as (err: NodeJS.ErrnoException) => void)(error)
      return
    }
    if (options.all) callback(null, [{ address, family }])
    else callback(null, address, family)
  }
}

async function assertPublicHttpsUrl(raw: string, resolveHost: ResolveHost): Promise<CheckedUrl> {
  const url = new URL(raw)
  if (url.protocol !== "https:") throw new Error("Image URL must be https")
  if (url.username || url.password) throw new Error("Image URL cannot include credentials")
  if (isBlockedHostname(url.hostname)) throw new Error("Image host is not allowed")
  if (isIP(url.hostname)) {
    if (isBlockedIpAddress(url.hostname)) throw new Error("Image host is not allowed")
    return { url, address: url.hostname }
  }
  const addresses = await resolveHost(url.hostname)
  if (addresses.length === 0 || addresses.some((address) => isBlockedIpAddress(address.address))) {
    throw new Error("Image host is not allowed")
  }
  const chosen = addresses.find((address) => address.family === 4) ?? addresses[0]
  return { url, address: chosen.address }
}

function fetchPinned(target: CheckedUrl): Promise<Response> {
  const agent = new https.Agent({ keepAlive: false })
  const hostname = target.url.hostname
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        agent,
        protocol: "https:",
        hostname,
        port: target.url.port || 443,
        method: "GET",
        path: `${target.url.pathname}${target.url.search}`,
        servername: isIP(hostname) ? undefined : hostname,
        headers: {
          host: target.url.host,
          accept: "image/*,*/*;q=0.8",
          "User-Agent": IMAGE_USER_AGENT,
        },
        setHost: false,
        lookup: pinConnectionLookup(target.address),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
      (incoming) => {
        incoming.on("close", () => agent.destroy())
        const headers = new Headers()
        for (const [key, value] of Object.entries(incoming.headers)) {
          if (value === undefined) continue
          const items = Array.isArray(value) ? value : [value]
          for (const item of items) headers.append(key, item)
        }
        const body = Readable.toWeb(incoming) as ReadableStream<Uint8Array>
        resolve(new Response(body, { status: incoming.statusCode ?? 0, headers }))
      },
    )
    req.on("error", (error) => {
      agent.destroy()
      reject(error)
    })
    req.end()
  })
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
  resolveHost: ResolveHost = resolvePublicHost,
): Promise<File | null> {
  const trimmed = url.trim()
  if (!trimmed) return null
  try {
    let current = trimmed
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const target = await assertPublicHttpsUrl(current, resolveHost)
      const response = await fetchPinned(target)
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location")
        await response.body?.cancel()
        if (!location || hop === MAX_REDIRECTS) return null
        current = new URL(location, target.url).href
        continue
      }
      if (!response.ok) {
        await response.body?.cancel()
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
