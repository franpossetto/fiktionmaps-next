// Loaded only by the benchmark's next start child. Never transmit URLs, headers or payloads.
import { AsyncLocalStorage } from "node:async_hooks"
import { subscribe } from "node:diagnostics_channel"
import { trace } from "@opentelemetry/api"
import { BasicTracerProvider } from "@opentelemetry/sdk-trace-base"

const scope = new AsyncLocalStorage()
const send = benchmark => process.send?.({ benchmark })
subscribe("http.server.request.start", ({ request }) => {
  const headers = request.headers
  scope.enterWith(headers["sec-fetch-dest"] === "document" ? "document"
    : headers["next-action"] ? "action" : headers.rsc ? "rsc" : "other")
})

const renders = new WeakSet()
trace.setGlobalTracerProvider(new BasicTracerProvider({
  spanProcessors: [{
    onStart(span) {
      if (scope.getStore() === "document" && span.attributes["next.span_type"] === "AppRender.getBodyResult") {
        renders.add(span)
      }
    },
    onEnd(span) {
      if (renders.has(span)) {
        const [seconds, ns] = span.duration
        send({ type: "render", ms: seconds * 1000 + ns / 1e6 })
      }
    },
    async forceFlush() {},
    async shutdown() {},
  }],
}))

const calls = new WeakMap()
subscribe("undici:request:create", ({ request }) => {
  const project = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!project || new URL(project).origin !== String(request.origin)) return
  const match = /^\/(auth|rest)\/v1\/([\w.-]+)/.exec(request.path)
  if (!match) return
  const [, type, endpoint] = match
  const call = { type, endpoint, source: scope.getStore() ?? "unknown", start: performance.now() }
  calls.set(request, call)
  send({ type: "begin" })
})
subscribe("undici:request:headers", ({ request, response }) => {
  const call = calls.get(request)
  if (!call) return
  call.status = response.statusCode
  const headers = response.headers
  for (let i = 0; i < headers.length; i += 2) {
    if (String(headers[i]).toLowerCase() !== "server-timing") continue
    const db = /(?:^|,\s*)db;dur=([\d.]+)/i.exec(String(headers[i+1]))
    if (db) call.dbMs = Number(db[1])
  }
})
function finish({ request, error }) {
  const call = calls.get(request)
  if (!call) return
  calls.delete(request)
  const { start, ...details } = call
  send({ ...details, ms: performance.now() - start, status: error ? 0 : call.status })
}
subscribe("undici:request:trailers", finish)
subscribe("undici:request:error", finish)
