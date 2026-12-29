import { readdirSync, readFileSync, existsSync } from "node:fs"
import { join, relative } from "node:path"
import { createHash } from "node:crypto"

export const metrics = {
  usableMs: { label: "Tiempo útil", unit: "ms", goals: { p75: 1000, p95: 1500 } },
  lcpMs: { label: "LCP", unit: "ms", goals: { p75: 1000 } },
  cls: { label: "CLS", unit: "", goals: { p75: 0.1 } },
  authCalls: { label: "Llamadas Auth", unit: "", goals: { p50: 1 } },
  queryCalls: { label: "Llamadas REST", unit: "", goals: { p50: 5 } },
  ttfbMs: { label: "TTFB", unit: "ms" },
  renderMs: { label: "Render", unit: "ms" },
  authMs: { label: "Auth acumulado", unit: "ms" },
  queryMs: { label: "REST acumulado", unit: "ms" },
  bytes: { label: "Transferencia", unit: "B" },
  requests: { label: "Solicitudes", unit: "" },
}

export function quantile(values, p) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
  return sorted[Math.ceil(sorted.length * p / 100) - 1] ?? null
}

export function completed(report) {
  if (!report || report.phase !== "baseline" || !report.finished ||
    !Number.isFinite(Date.parse(report.started)) || !Number.isFinite(Date.parse(report.finished)) ||
    Date.parse(report.finished) < Date.parse(report.started) ||
    typeof report.path !== "string" || !report.path.startsWith("/") ||
    !report.build || !Array.isArray(report.samples) || report.samples.length !== 100) return false
  return report.samples.every((s, i) => s.index === i + 1 &&
    s.mode === (i % 2 ? "warm" : "cold") &&
    ["usableMs", "lcpMs", "cls", "ttfbMs", "renderMs", "authCalls", "queryCalls"].every(k => Number.isFinite(s[k]) && s[k] >= 0)) &&
    ["cold", "warm"].every(mode => Object.keys(metrics).every(key => {
      const values = report.samples.filter(s => s.mode === mode).map(s => s[key]).filter(Number.isFinite)
      const summary = report.summary?.[mode]?.[key]
      return summary && summary.n === values.length &&
        [50, 75, 95].every(p => summary["p" + p] === quantile(values, p))
    }))
}

// Scan known result locations only. Paths are never accepted from HTTP clients.
export function catalog(root) {
  if (!existsSync(root)) return []
  const files = []
  function add(file) {
    try {
      const report = JSON.parse(readFileSync(file, "utf8"))
      if (!completed(report)) return
      const name = relative(root, file)
      const id = createHash("sha256").update(name).digest("hex").slice(0, 20)
      files.push({ id, path: report.path, started: report.started, finished: report.finished,
        build: report.build, revision: report.revision, backend: report.backend, file, report })
    } catch { /* In-progress or invalid files are excluded. */ }
  }
  add(join(root, "baseline.json"))
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith("run-incomplete")) continue
    const dir = join(root, entry.name)
    if (existsSync(join(dir, "baseline.json"))) add(join(dir, "baseline.json"))
    if (entry.name.startsWith("run-") || entry.name.startsWith("compare-")) {
      for (const child of readdirSync(dir, { withFileTypes: true })) {
        if (child.isDirectory()) add(join(dir, child.name, "baseline.json"))
      }
    }
  }
  // The original canonical file may also be exposed through a symlink.
  const unique = new Map()
  for (const item of files.sort((a, b) => Date.parse(b.finished) - Date.parse(a.finished) || a.file.localeCompare(b.file))) {
    const fingerprint = JSON.stringify([item.path, item.started, item.build])
    if (!unique.has(fingerprint)) unique.set(fingerprint, item)
  }
  return [...unique.values()]
}

export function publicCatalog(items) {
  return items.map(({ id, path, started, finished, build, revision, backend }) =>
    ({ id, path, started, finished, build, revision, backend }))
}
