const $ = id => document.getElementById(id)
const fmt = n => n == null ? "—" : new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 }).format(n)
const display = (n, unit) => n == null ? "—" : fmt(n) + (unit ? " " + unit : "")
let catalog, generation = 0
function options(element, entries, selected) {
  element.replaceChildren(...entries.map(([value, label]) => new Option(label, value)))
  if (entries.some(([value]) => value === selected)) element.value = selected
}
function cell(row, value, cls) {
  const td = row.insertCell()
  td.textContent = value
  if (cls) td.className = cls
}
function runsForRoute() { return catalog.runs.filter(r => r.path === $("route").value) }
function runOptions() {
  const runs = runsForRoute()
  const entries = runs.map(r => [r.id, new Date(r.finished).toLocaleString("es-AR") + " · " + r.build])
  options($("current"), entries, $("current").value)
  options($("baseline"), entries, runs.at(-1)?.id)
}
async function report(id) {
  if (!id) return null
  const response = await fetch("/api/run?id=" + encodeURIComponent(id))
  if (!response.ok) throw Error("Corrida no disponible")
  return response.json()
}
async function render() {
  const token = ++generation
  try {
    const [current, baseline] = await Promise.all([report($("current").value), report($("baseline").value)])
    if (token !== generation || !current) return
    const mode = $("mode").value, s = current.summary[mode]
    const compare = baseline?.path === current.path && baseline.backend === current.backend ? baseline.summary[mode] : null
    const goalsApply = current.path.startsWith("/en/contributions?") || current.path.startsWith("/es/contributions?")
    $("status").textContent = current.samples.filter(x => x.mode === mode).length + " cargas · " +
      (compare ? "Comparación disponible" : "Sin baseline comparable") + " · Build " + current.build
    $("cards").replaceChildren()
    for (const [key, label, unit] of [["usableMs","Útil p95","ms"],["lcpMs","LCP p75","ms"],["authCalls","Auth p50",""],["queryCalls","REST p50",""]]) {
      const card = document.createElement("article")
      card.className = "card"
      const title = document.createElement("div"), value = document.createElement("div")
      title.textContent = label
      value.className = "value"
      value.textContent = display(s[key][label.split(" ").at(-1)], unit)
      card.append(title, value)
      $("cards").append(card)
    }
    $("metrics").replaceChildren()
    for (const [key, meta] of Object.entries(catalog.metrics)) {
      const metric = s[key], row = $("metrics").insertRow()
      const goals = goalsApply ? Object.entries(meta.goals ?? {}) : []
      const passed = goals.every(([q, limit]) => metric[q] != null && metric[q] <= limit)
      cell(row, meta.label)
      for (const q of ["p50","p75","p95"]) cell(row, display(metric[q], meta.unit))
      cell(row, goals.map(([q, limit]) => q + " ≤ " + display(limit, meta.unit)).join(" · ") || "—")
      cell(row, goals.length ? (passed ? "Cumple" : "Fuera de meta") : "—", goals.length ? (passed ? "good" : "bad") : "")
      const old = compare?.[key]?.p95, now = metric.p95
      const delta = old > 0 && now != null ? (now - old) / old * 100 : null
      cell(row, delta == null ? "—" : (delta > 0 ? "+" : "") + fmt(delta) + "% (p95)")
    }
    $("samples").replaceChildren()
    for (const sample of current.samples.filter(x => x.mode === mode)) {
      const row = $("samples").insertRow()
      for (const value of [sample.index, display(sample.usableMs,"ms"), display(sample.lcpMs,"ms"),
        display(sample.renderMs,"ms"), sample.authCalls, sample.queryCalls, display(sample.bytes,"B")]) cell(row, value)
    }
  } catch (error) { if (token === generation) $("status").textContent = error.message }
}
async function load() {
  try {
    const response = await fetch("/api/catalog")
    if (!response.ok) throw Error("No se pudo leer el catálogo")
    catalog = await response.json()
    options($("route"), [...new Set(catalog.runs.map(r => r.path))].map(p => [p,p]), $("route").value)
    runOptions()
    if (!catalog.runs.length) { $("status").textContent = "No hay corridas completas."; return }
    await render()
  } catch (error) { $("status").textContent = error.message }
}
$("route").onchange = () => { runOptions(); render() }
for (const id of ["current","baseline","mode"]) $(id).onchange = render
$("reload").onclick = load
load()
