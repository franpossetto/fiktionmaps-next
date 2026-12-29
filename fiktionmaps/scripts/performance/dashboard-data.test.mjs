import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { catalog, completed, quantile, metrics } from "./dashboard-data.mjs"

function fixture(path, started) {
  const samples = Array.from({ length: 100 }, (_, i) => ({
    index: i + 1, mode: i % 2 ? "warm" : "cold",
    ...Object.fromEntries(Object.keys(metrics).map(key => [key, i + 1])),
  }))
  const summary = Object.fromEntries(["cold","warm"].map(mode => [mode,
    Object.fromEntries(Object.keys(metrics).map(key => {
      const values = samples.filter(s => s.mode === mode).map(s => s[key])
      return [key, { n: values.length, ...Object.fromEntries([50,75,95].map(p => ["p" + p, quantile(values,p)])) }]
    })),
  ]))
  return { phase: "baseline", path, started, finished: started, build: "test", backend: "test", samples, summary }
}
test("percentiles use nearest rank and ignore missing values", () => {
  assert.equal(quantile([1,2,3,4], 50), 2)
  assert.equal(quantile([null,NaN], 95), null)
})
test("incomplete or inconsistent reports are rejected", () => {
  const report = fixture("/en/a", "2026-01-01T00:00:00Z")
  assert.equal(completed(report), true)
  report.samples.pop()
  assert.equal(completed(report), false)
  report.samples.push({ index: 100, mode: "warm" })
  assert.equal(completed(report), false)
})
test("catalog orders by date, preserves query variants and ignores partial runs", () => {
  const root = mkdtempSync(join(tmpdir(), "perf-catalog-"))
  try {
    for (const [dir, path, date, partial] of [
      ["run-z/a","/en/a?x=1","2026-01-01T00:00:00Z",false],
      ["compare-a/a","/en/a?x=1","2026-02-01T00:00:00Z",false],
      ["run-b/a","/en/a?x=2","2026-01-02T00:00:00Z",false],
      ["run-c/a","/en/a","2026-03-01T00:00:00Z",true],
    ]) {
      mkdirSync(join(root, dir), { recursive: true })
      const report = fixture(path,date)
      if (partial) delete report.finished
      writeFileSync(join(root,dir,"baseline.json"), JSON.stringify(report))
    }
    assert.deepEqual(catalog(root).map(r => r.path), ["/en/a?x=1","/en/a?x=2","/en/a?x=1"])
    assert.equal(new Set(catalog(root).map(r => r.id)).size, 3)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
