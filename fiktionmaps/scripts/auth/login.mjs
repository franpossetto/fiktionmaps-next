import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { chromium } from "playwright"

const origin = "http://127.0.0.1:47632"
const drain = async () => (await fetch("http://127.0.0.1:47631/calls")).json()
const browser = await chromium.launch()

const baseline = process.argv.includes("--baseline")

async function attempt(name, {
  invalid = false,
  query = "?next=/contributors",
  destination = "/en/contributors",
  modal = false,
  reload = false,
  verifyAdmin = false,
  trace = false,
} = {}) {
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  const errors = []
  page.on("pageerror", error => errors.push(error.message))
  await page.route("**/*", route => {
    const request = route.request()
    if (request.headers()["next-router-prefetch"] || !request.url().startsWith(origin + "/")) return route.abort()
    if (request.resourceType() === "image") return route.fulfill({ status: 204 })
    return route.continue()
  })
  const email = name + "@example.test"
  const posts = []
  const navigation = []
  try {
    await page.goto(origin + (modal ? destination : "/en/login" + query))
    await page.waitForFunction(() => JSON.parse(document.querySelector("#session").textContent).isAuthReady)
    if (modal) {
      await page.getByRole("button", { name: "User menu" }).first().click()
      await page.getByRole("menuitem", { name: "Sign in" }).click()
    }
    await page.locator('[type=email]').fill(email)
    await page.locator('[type=password]').fill(invalid ? "incorrect" : "fixture-password")
    const logOffset = trace ? readFileSync("server.log").length : 0
    page.on("request", request => {
      if (request.method() === "POST" && request.url().includes("/login")) posts.push(request)
      else if (!request.headers()["next-router-prefetch"] && (request.isNavigationRequest() || request.headers().rsc)) {
        navigation.push(new URL(request.url()).pathname)
      }
    })
    // Measure the DOM commit directly, independent of Playwright's animation-frame polling.
    const start = await page.evaluate(({ email, invalid, destination }) => {
      const observer = new MutationObserver(() => {
        const state = JSON.parse(document.querySelector("#session").textContent)
        const done = invalid ? document.body.innerText.includes("Invalid login credentials")
          : location.pathname === destination && state.email === email &&
            (destination.endsWith("/onboarding") || destination.endsWith("/map") ||
              document.querySelector('[aria-label="User menu"]'))
        if (done && state.isAuthReady && !state.isLoading) {
          window.readyAt = performance.now()
          observer.disconnect()
        }
      })
      observer.observe(document.body, { childList: true, subtree: true, characterData: true })
      const start = performance.now()
      document.querySelector("[type=password]").form.requestSubmit()
      return start
    }, { email, invalid, destination })
    const end = await page.waitForFunction(() => window.readyAt && [window.readyAt, performance.now()])
    const [ready, frame] = await end.jsonValue()
    const total = ready - start
    const state = await page.locator("#session").textContent()
    const cookies = (await page.context().cookies()).filter(c => c.name.startsWith("sb-"))
    assert.equal(cookies.length, invalid ? 0 : 1)
    assert.deepEqual(JSON.parse(state), {
      ...(invalid ? {} : { email }),
      isAuthReady: true,
      isLoading: false,
      isAdmin: !invalid && name === "admin",
      isStaffModerator: !invalid && ["moderator", "admin"].includes(name),
      isContributor: !invalid && ["contributor", "moderator", "admin"].includes(name),
      needsOnboarding: !invalid && ["new", "missing", "denied"].includes(name),
    })
    if (invalid) {
      assert.equal(new URL(page.url()).pathname, "/en/login")
      assert.deepEqual(navigation, [])
    }
    if (modal) assert.equal(await page.getByRole("dialog").count(), 0)
    else assert.equal(posts.length, baseline && !invalid ? 2 : 1)
    if (destination.endsWith("/onboarding")) assert.ok(!navigation.includes("/en/contributors"))
    const timings = posts.map(r => r.timing().responseEnd)
    const result = { total, frame: frame - start, timings, navigation, state }
    if (trace) {
      const log = readFileSync("server.log").subarray(logOffset).toString()
      result.cookieReads = {
        server: log.match(/trace:server-read/g)?.length ?? 0,
        edge: log.match(/trace:edge-read/g)?.length ?? 0,
      }
      result.cookieWrites = log.match(/trace:server-write/g)?.length ?? 0
      result.claims = log.match(/trace:claims .*/g) ?? []
      assert.equal(result.cookieWrites, invalid ? 0 : 1)
    }
    for (const post of posts) {
      const body = await (await post.response()).text()
      assert.doesNotMatch(body, /access_token|refresh_token/)
      if (!baseline) assert.doesNotMatch(body, /private-phone/)
    }
    if (reload) {
      await page.reload()
      await page.waitForFunction(expected => document.querySelector("#session")?.textContent === expected, state)
      await page.goto(origin + "/es/login?next=/contributors%3Fpage%3D2")
      await page.waitForURL(origin + "/es/contributors?page=2")
    }
    if (verifyAdmin) {
      await page.goto(origin + "/en/admin")
      await page.waitForURL(origin + (name === "admin" ? "/en/admin" : "/en/map") + "**")
    }
    assert.deepEqual(errors, [])
    return result
  } catch (error) {
    console.error(name, page.url(), navigation, posts.map(r => r.url()), errors, await page.locator("body").innerText().then(v => v.slice(0, 300)), await drain())
    throw error
  } finally {
    await page.close()
  }
}

function percentiles(values) {
  values.sort((a, b) => a - b)
  return [50, 75, 95].map(p => values[Math.ceil(values.length * p / 100) - 1].toFixed(1))
}

async function benchmark(invalid) {
  const samples = []
  for (let i = -3; i < 40; i++) {
    await drain()
    const trace = i === 0 || process.argv.includes("--trace")
    const row = await attempt("member", { invalid, trace })
    const calls = await drain()
    assert.equal(calls.filter(c => c === "token").length, 1)
    if (!baseline) {
      assert.equal(calls.filter(c => c === "profiles:role,onboarding_completed").length, invalid ? 0 : 1)
      assert.ok(!calls.includes("profiles:*") && !calls.includes("asset_images"))
    }
    if (invalid) assert.deepEqual(calls, ["token"])
    else if (!baseline) {
      assert.deepEqual(calls.slice(0, 2), ["token", "profiles:role,onboarding_completed"])
      assert.deepEqual(row.navigation, ["/en/contributors"])
    }
    if (trace) console.log({ ...row, calls })
    if (process.argv.includes("--trace")) return
    if (i >= 0) samples.push(row)
  }
  console.log(invalid ? "invalid" : "valid", {
    total: percentiles(samples.map(r => r.total)),
    frame: percentiles(samples.map(r => r.frame)),
    action: percentiles(samples.map(r => r.timings[0])),
    actionsTotal: percentiles(samples.map(r => r.timings.reduce((a, b) => a + b, 0))),
    posts: samples[0].timings.length,
  })
}

async function cases() {
  for (const name of ["new", "missing", "denied"]) {
    await attempt(name, { destination: "/en/onboarding" })
  }
  await Promise.all([
    attempt("member", { reload: true, verifyAdmin: true }),
    attempt("admin", { reload: true, verifyAdmin: true }),
    attempt("moderator", { reload: true }),
    attempt("admin", { invalid: true }),
  ])
  await attempt("contributor", { modal: true })
  await attempt("member", { query: "?redirectTo=/en/settings", destination: "/en/settings" })
  for (const query of ["", "?next=//example.test", "?next=/%5Cexample.test", "?next=/en/login", "?next=/auth/callback", "?next=/a&next=/b"]) {
    await attempt("member", { query, destination: "/en/map" })
  }
  console.log("Login scenarios passed")
}

try {
  if (!process.argv.includes("--cases")) {
    await benchmark(false)
    await benchmark(true)
  }
  if (!baseline && !process.argv.includes("--trace")) await cases()
} finally {
  await browser.close()
}
