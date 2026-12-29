// Runs before the page scripts, using the navigation's performance time origin.
function installObservers() {
  const metrics = window.benchmark = { lcpMs: null, cls: 0, usableMs: null }
  new PerformanceObserver(list => {
    metrics.lcpMs = list.getEntries().at(-1).startTime
  }).observe({ type: "largest-contentful-paint", buffered: true })

  let first = 0, last = 0, score = 0
  new PerformanceObserver(list => {
    for (const shift of list.getEntries()) {
      if (shift.hadRecentInput) continue
      const time = shift.startTime
      if (!score || time - last >= 1000 || time - first >= 5000) {
        first = time
        score = 0
      }
      last = time
      score += shift.value
      metrics.cls = Math.max(metrics.cls, score)
    }
  }).observe({ type: "layout-shift", buffered: true })

  function check() {
    const filter = document.querySelector('button[aria-label="Filter contributions queue"]:enabled')
    if (filter?.textContent.trim() === "Pending review" && filter.getClientRects().length) {
      const row = document.querySelector('main tbody tr td a[href*="/contributions/"]')
      const content = row ?? Array.from(document.querySelectorAll("main p")).find(
        p => p.textContent.trim() === "Nothing to show")
      if (content?.getClientRects().length && (!row || row.textContent.trim() === "Pending review")) {
        metrics.usableMs = performance.now()
        metrics.rows = document.querySelectorAll("main tbody tr").length
        return
      }
    }
    requestAnimationFrame(check)
  }
  requestAnimationFrame(check)
}

export async function navigate(context, target, serverBusy) {
  const page = await context.newPage()
  try {
    const cdp = await context.newCDPSession(page)
    await cdp.send("Network.enable")
    const requests = new Map()
    const issues = []
    let requestCount = 0, bytes = 0, failed = 0, pageErrors = 0, httpErrors = 0
    page.on("pageerror", () => pageErrors++)
    cdp.on("Network.requestWillBeSent", ({ requestId, request, redirectResponse }) => {
      if (!/^https?:/.test(request.url)) return
      requests.set(requestId, 0)
      requestCount++
      if (redirectResponse) bytes += redirectResponse.encodedDataLength
    })
    cdp.on("Network.dataReceived", ({ requestId, encodedDataLength }) => {
      if (requests.has(requestId)) requests.set(requestId, requests.get(requestId) + encodedDataLength)
    })
    cdp.on("Network.responseReceived", ({ requestId, response, type }) => {
      if (requests.has(requestId)) requests.set(requestId, response.encodedDataLength)
      if (response.status >= 400) {
        httpErrors++
        const analytics = new URL(response.url).pathname === "/_vercel/insights/script.js"
        issues.push({ type, status: response.status, analytics })
      }
    })
    cdp.on("Network.loadingFinished", ({ requestId, encodedDataLength }) => {
      if (requests.delete(requestId)) bytes += encodedDataLength
    })
    cdp.on("Network.loadingFailed", ({ requestId, type, canceled, errorText }) => {
      if (requests.has(requestId)) {
        bytes += requests.get(requestId)
        requests.delete(requestId)
        failed++
        issues.push({ type, canceled, error: /^net::ERR_[A-Z_]+$/.test(errorText) ? errorText : "other" })
      }
    })
    // One server action can make several sequential Auth / REST calls. Keep
    // the whole action open across gaps between the individual requests.
    const actions = new Set()
    let actionFinished = false
    page.on("request", request => {
      if (request.headers()["next-action"]) actions.add(request)
    })
    page.on("requestfinished", request => {
      if (actions.delete(request)) actionFinished = true
    })
    page.on("requestfailed", request => actions.delete(request))
    await page.addInitScript(installObservers)
    const response = await page.goto(target, { waitUntil: "commit" })
    if (response.status() !== 200 || response.url() !== target || response.request().redirectedFrom()) {
      throw Error("Expected the staff queue without redirects")
    }
    await page.waitForFunction(() => window.benchmark.usableMs !== null, undefined, { timeout: 20000 })
    await page.waitForLoadState("load")
    // Deferred check-in starts 1.5 s after bootstrap. Browser network idle can
    // happen before that action, or be delayed by speculative resource loads.
    const deadline = Date.now() + 30000
    const waitUntil = async ready => {
      while (!ready()) {
        if (Date.now() > deadline) throw Error("Timed out waiting for action or server calls")
        await new Promise(resolve => setTimeout(resolve, 25))
      }
    }
    await waitUntil(() => actionFinished)
    await new Promise(resolve => setTimeout(resolve, 2000))
    await waitUntil(() => !actions.size && !serverBusy())
    const metrics = await page.evaluate(() => ({
      ...window.benchmark, ttfbMs: performance.getEntriesByType("navigation")[0].responseStart,
    }))
    if (page.url() !== target || metrics.lcpMs === null || pageErrors) {
      throw Error("Incomplete navigation: " + JSON.stringify({ metrics, pageErrors, pending: requests.size }))
    }
    for (const received of requests.values()) bytes += received
    return { ...metrics, requests: requestCount, bytes, pending: requests.size, failed, httpErrors, issues }
  } finally {
    await page.close()
  }
}
