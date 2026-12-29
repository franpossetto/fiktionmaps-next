import { createServer } from "node:http"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { catalog, publicCatalog, metrics } from "./dashboard-data.mjs"

const root = resolve(process.cwd())
const port = Number(process.env.PERF_DASHBOARD_PORT ?? 4187)
const assets = new Map([
  ["/", ["scripts/performance/dashboard.html", "text/html"]],
  ["/dashboard.js", ["scripts/performance/dashboard.js", "text/javascript"]],
])

const server = createServer((request, response) => {
  const url = new URL(request.url, "http://localhost")
  const send = (status, type, body) => {
    response.writeHead(status, { "content-type": type + "; charset=utf-8", "cache-control": "no-store" })
    response.end(body)
  }
  const json = (status, value) => send(status, "application/json", JSON.stringify(value))
  try {
    if (request.method !== "GET") return json(405, { error: "Method not allowed" })
    if (url.pathname === "/api/catalog") {
      return json(200, { runs: publicCatalog(catalog(resolve(root, "performance-results"))), metrics })
    }
    if (url.pathname === "/api/run") {
      const run = catalog(resolve(root, "performance-results")).find(item => item.id === url.searchParams.get("id"))
      return run ? json(200, run.report) : json(404, { error: "Corrida no disponible" })
    }
    const asset = assets.get(url.pathname)
    if (asset) return send(200, asset[1], readFileSync(resolve(root, asset[0])))
    return json(404, { error: "Not found" })
  } catch {
    return json(500, { error: "No se pudo leer el dashboard" })
  }
})
server.listen(port, "127.0.0.1", () => console.log(`Dashboard: http://127.0.0.1:${port}`))
