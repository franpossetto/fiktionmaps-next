// Offline integrity checks and a document-only breakdown from the raw calls.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { origin, target } from "./server.mjs"
import { summarize } from "./run.mjs"

const directory = process.argv[2] ?? "performance-results"
const load = phase => JSON.parse(readFileSync(`${directory}/${phase}.json`, "utf8"))
const smoke = load("smoke")
const baseline = load("baseline")
assert.equal(smoke.build, baseline.build)
assert.ok(Date.parse(smoke.finished) <= Date.parse(baseline.started))

for (const [report, count] of [[smoke, 3], [baseline, 100]]) {
  assert.equal(report.path, target.slice(origin.length))
  assert.ok(Date.parse(report.started) < Date.parse(report.finished))
  assert.equal(report.samples.length, count)
  for (const [i, sample] of report.samples.entries()) {
    assert.equal(sample.index, i + 1)
    assert.equal(sample.mode, i % 2 ? "warm" : "cold")
    for (const key of ["ttfbMs", "usableMs", "lcpMs", "cls", "renderMs", "requests", "bytes"]) {
      assert.ok(Number.isFinite(sample[key]) && sample[key] >= 0, key)
    }
    for (const [type, key] of [["auth", "auth"], ["rest", "query"]]) {
      const calls = sample.calls.filter(call => call.type === type)
      assert.equal(calls.length, sample[key + "Calls"])
      assert.ok(calls.every(call => call.status >= 200 && call.status < 400 && call.ms >= 0))
      const total = calls.reduce((n, call) => n + call.ms, 0)
      // Individual calls and their sum are rounded independently to four decimals.
      assert.ok(Math.abs(total - sample[key + "Ms"]) <= (calls.length + 1) * 0.0001)
    }
  }
  for (const mode of ["cold", "warm"]) {
    const samples = report.samples.filter(s => s.mode === mode)
    assert.deepEqual(report.summary[mode], summarize(samples))
    if (report === baseline) {
      console.log(mode, "document PostgREST reads")
      console.table(summarize(samples.map(sample => {
        const reads = sample.calls.filter(c => c.type === "rest" && c.source === "document")
        return {
          count: reads.length,
          totalMs: reads.reduce((n, c) => n + c.ms, 0),
          contributionsMs: reads.find(c => c.endpoint === "contributions")?.ms,
        }
      })))
    }
  }
}
console.log("Verified 3 smoke and 100 baseline samples")
