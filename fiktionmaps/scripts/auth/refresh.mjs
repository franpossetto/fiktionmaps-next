import assert from "node:assert/strict"
import { chromium } from "playwright"

const origin = "http://127.0.0.1:47632"
const drain = async () => (await fetch("http://127.0.0.1:47631/calls")).json()
const browser = await chromium.launch()

async function run(kind) {
  const context = await browser.newContext()
  const page = await context.newPage()
  try {
    if (kind !== "anonymous") {
      await page.goto(origin + "/en/login")
      await page.waitForFunction(() => JSON.parse(document.querySelector("#session").textContent).isAuthReady)
      await page.locator('[type=email]').fill("member@example.test")
      await page.locator('[type=password]').fill("fixture-password")
      await page.locator('[type=password]').press("Enter")
      await page.waitForURL(origin + "/en/map")
      await page.waitForFunction(() => JSON.parse(document.querySelector("#session").textContent).email)
      const cookies = (await context.cookies()).filter(c => c.name.includes("auth-token"))
      assert.ok(cookies.length)
      if (kind !== "valid") {
        const value = cookies.map(c => c.value).join("")
        const session = JSON.parse(Buffer.from(value.slice("base64-".length), "base64url").toString())
        session.expires_at = Math.floor(Date.now() / 1000) - 600
        const parts = session.access_token.split(".")
        const payload = JSON.parse(Buffer.from(parts[1], "base64url"))
        payload.exp = session.expires_at
        parts[1] = Buffer.from(JSON.stringify(payload)).toString("base64url")
        session.access_token = parts.join(".")
        if (kind === "invalid") session.refresh_token = "invalid"
        const encoded = "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url")
        await context.clearCookies()
        const name = cookies[0].name.replace(/\.\d+$/, "")
        const chunks = kind === "chunked"
          ? [encoded.slice(0, 1000), encoded.slice(1000)]
          : encoded.match(/.{1,3000}/g)
        await context.addCookies(chunks.map((value, i) => ({
          name: chunks.length > 1 || kind === "chunked" ? name + "." + i : name,
          value, url: origin,
        })))
      }
    }
    await drain()
    const start = Date.now()
    const response = await page.goto(origin + "/en/settings")
    await page.waitForFunction(() => JSON.parse(document.querySelector("#session").textContent).isAuthReady)
    const state = JSON.parse(await page.locator("#session").textContent())
    const calls = await drain()
    const allowed = ["valid", "renewable", "chunked"].includes(kind)
    assert.equal(new URL(page.url()).pathname, allowed ? "/en/settings" : "/en/login")
    assert.equal(state.email, allowed ? "member@example.test" : undefined)
    if (kind === "invalid") {
      assert.equal((await context.cookies()).filter(c => c.name.includes("auth-token")).length, 0)
    }
    if (["renewable", "chunked"].includes(kind)) {
      assert.equal(calls.filter(c => c === "token").length, 1)
      assert.ok(calls.includes("token"), "expired session must refresh")
      await page.reload()
      await page.waitForFunction(() => JSON.parse(document.querySelector("#session").textContent).email === "member@example.test")
    }
    return { kind, status: response.status(), ms: Date.now() - start, calls }
  } finally {
    await context.close()
  }
}
try {
  for (const kind of ["anonymous", "valid", "renewable", "chunked", "invalid"]) {
    const samples = []
    for (let i = 0; i < 43; i++) {
      const result = await run(kind)
      if (i === 3) console.log({ trace: result })
      if (i >= 3) samples.push(result.ms)
    }
    samples.sort((a, b) => a - b)
    console.log({ kind, samples: samples.length, p50: samples[19], p75: samples[29], p95: samples[37] })
  }
} finally {
  await browser.close()
}
