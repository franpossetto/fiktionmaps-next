import { execFileSync } from "node:child_process"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { cpus, platform, arch } from "node:os"
import { chromium } from "playwright"
import { startServer, targetFor, origin } from "./server.mjs"
import { navigate } from "./browser-metrics.mjs"

const round = n => Number(n.toFixed(4))
const sum = (calls, key) => round(calls.reduce((n, call) => n + call[key], 0))

function serverMetrics(events) {
  const renders = events.filter(e => e.type === "render")
  const auth = events.filter(e => e.type === "auth")
  const queries = events.filter(e => e.type === "rest")
  if (renders.length !== 1 || !auth.length || !queries.length ||
    events.filter(e => e.type === "begin").length !== auth.length + queries.length) {
    throw Error("Incomplete server telemetry: " + JSON.stringify(events))
  }
  const calls = [...auth, ...queries]
  if (calls.some(c => !c.status || c.status >= 400)) throw Error("Supabase call failed: " + JSON.stringify(calls))
  return {
    renderMs: round(renders[0].ms),
    authCalls: auth.length, authMs: sum(auth, "ms"),
    queryCalls: queries.length, queryMs: sum(queries, "ms"),
    dbMs: queries.every(c => Number.isFinite(c.dbMs)) ? sum(queries, "dbMs") : null,
    calls: calls.map(c => ({ ...c, ms: round(c.ms) })),
  }
}

export function summarize(samples) {
  const metrics = {}
  for (const key of Object.keys(samples[0])) {
    if (["index", "mode", "calls", "issues"].includes(key)) continue
    const values = samples.map(s => s[key]).filter(Number.isFinite).sort((a, b) => a - b)
    const percentile = p => values[Math.ceil(values.length * p / 100) - 1] ?? null
    metrics[key] = { n: values.length, p50: percentile(50), p75: percentile(75), p95: percentile(95) }
  }
  return metrics
}

async function measure(cookies, phase, directory, target) {
  const count = phase === "smoke" ? 3 : 100
  let events = []
  let inFlight = 0
  let lastEvent = 0
  const stop = await startServer(event => {
    lastEvent = Date.now()
    if (event.type === "begin") inFlight++
    else if (event.type !== "render") inFlight--
    events.push(event)
  })
  let browser
  try {
    browser = await chromium.launch()
    const viewport = { width: 1440, height: 900 }
    const report = {
      phase, path: target.slice(origin.length), started: new Date().toISOString(),
      revision: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
      build: readFileSync(".next/BUILD_ID", "utf8").trim(),
      backend: "production Supabase", node: process.version, chromium: browser.version(),
      viewport, os: platform(), arch: arch(), cpu: cpus()[0].model, samples: [],
    }
    const output = `${directory}/${phase}.json`
    const save = () => writeFileSync(output, JSON.stringify(report, null, 2) + "\n")
    let context
    for (let i = 0; i < count; i++) {
      const cold = i % 2 === 0
      if (cold) {
        await context?.close()
        context = await browser.newContext({ viewport, locale: "en-US", timezoneId: "UTC" })
        await context.addCookies(cookies)
      }
      events = []
      const busy = () => inFlight !== 0 || Date.now() - lastEvent < 200
      const metrics = await navigate(context, target, busy)
      // Allow any last IPC messages sent during page teardown to arrive.
      const deadline = Date.now() + 30000
      while (busy() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 25))
      const sample = { index: i + 1, mode: cold ? "cold" : "warm", ...metrics, ...serverMetrics(events) }
      report.samples.push(sample)
      save()
      if (phase === "smoke" || (i + 1) % 10 === 0) console.log(phase, i + 1, "of", count)
    }
    report.finished = new Date().toISOString()
    report.summary = Object.fromEntries(["cold", "warm"].map(mode => [
      mode, summarize(report.samples.filter(sample => sample.mode === mode)),
    ]))
    save()
  } finally {
    await browser?.close()
    await stop()
  }
}

export async function runRoute(cookies, pathname, directory, smokeOnly = false) {
  const target = targetFor(pathname)
  const name = pathname.split("?")[0].replace(/^\/en\//, "").replace(/^\/es\//, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "home"
  const routeDirectory = `${directory}/${name}`
  mkdirSync(routeDirectory, { recursive: true })
  await measure(cookies, "smoke", routeDirectory, target)
  if (!smokeOnly) await measure(cookies, "baseline", routeDirectory, target)
}

export async function run(cookies, directory, smokeOnly = false) {
  await runRoute(cookies, "/en/contributions?status=pending&kind=place", directory, smokeOnly)
}
