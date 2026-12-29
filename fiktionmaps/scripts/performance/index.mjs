import { mkdirSync, mkdtempSync, readFileSync } from "node:fs"
import { parseArgs } from "node:util"
import { login } from "./server.mjs"
import { runRoute } from "./run.mjs"

const { values } = parseArgs({
  options: {
    "allow-production-backend": { type: "boolean" },
    "smoke-only": { type: "boolean" },
    routes: { type: "string" },
    compare: { type: "string" },
  },
})
if (!values["allow-production-backend"]) {
  console.error("This project uses production Supabase. Obtain approval before passing --allow-production-backend.")
  process.exit(1)
}

const cookies = await login()
mkdirSync("performance-results", { recursive: true })
const directory = mkdtempSync(values.compare ? `performance-results/compare-${values.compare.replace(/[^a-z0-9-]/gi, "-")}-` : "performance-results/run-")
console.log("Writing to", directory)
const routes = values.routes ? values.routes.split(",").map(route => route.trim()).filter(Boolean) : JSON.parse(readFileSync("scripts/performance/ROUTES.json", "utf8"))
if (routes.some(route => !route.startsWith("/en/") && !route.startsWith("/es/"))) {
  console.error("Each route must start with /en/ or /es/.")
  process.exit(1)
}
for (const route of routes) await runRoute(cookies, route, directory, values["smoke-only"])
