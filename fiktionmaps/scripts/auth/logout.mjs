import assert from "node:assert/strict"
import { chromium } from "playwright"

const origin = "http://127.0.0.1:47632"
const browser = await chromium.launch()
const drain = async () => (await fetch("http://127.0.0.1:47631/calls")).json()
const samples = []
try {
 for (let i = 0; i < 43; i++) {
  const page = await browser.newPage()
  await page.route("**/*", route => {
    const req = route.request()
    if (!req.url().startsWith(origin + "/") || req.headers()["next-router-prefetch"]) return route.abort()
    if (req.resourceType() === "image") return route.fulfill({ status: 204 })
    return route.continue()
  })
  await page.goto(origin + "/en/login")
  await page.waitForFunction(() => JSON.parse(document.querySelector("#session").textContent).isAuthReady)
  await page.locator('[type=email]').fill("member@example.test")
  await page.locator('[type=password]').fill("fixture-password")
  await page.locator('[type=password]').press("Enter")
  await page.waitForURL(origin + "/en/map")
  await page.waitForFunction(() => JSON.parse(document.querySelector("#session").textContent).email === "member@example.test")
  await page.goto(origin + "/en/settings")
  await page.waitForFunction(() => JSON.parse(document.querySelector("#session").textContent).email === "member@example.test")
  await page.getByRole("button", { name: "User menu" }).first().click()
  await drain()
  await fetch("http://127.0.0.1:47631/fail-logout")
  await page.getByRole("menuitem", { name: "Sign out" }).click()
  await page.getByText("An error occurred").first().waitFor()
  assert.equal(new URL(page.url()).pathname, "/en/settings")
  assert.equal(JSON.parse(await page.locator("#session").textContent()).email, "member@example.test")
  assert.ok((await page.context().cookies()).some(c => c.name.startsWith("sb-")))
  assert.deepEqual(await drain(), ["user", "logout"])
  await page.getByRole("button", { name: "User menu" }).first().click()
  const posts = []
  page.on("request", req => { if (req.method() === "POST" && req.headers()["next-action"]) posts.push(req) })
  const start = Date.now()
  await page.getByRole("menuitem", { name: "Sign out" }).click()
  await page.waitForURL("**/en/login")
  await page.waitForFunction(() => JSON.parse(document.querySelector("#session").textContent).isAuthReady)
  const state = JSON.parse(await page.locator("#session").textContent())
  assert.equal(state.email, undefined)
  assert.equal(state.isAdmin, false)
  assert.equal((await page.context().cookies()).filter(c => c.name.startsWith("sb-")).length, 0)
  const elapsed = Date.now() - start
  assert.equal(posts.length, 1)
  const calls = await drain()
  assert.deepEqual(calls, ["user", "logout"])
  if (i >= 3) samples.push(elapsed)
  await page.goBack()
  await page.waitForURL("**/en/login**")
  await page.reload()
  await page.waitForFunction(() => JSON.parse(document.querySelector("#session").textContent).isAuthReady)
  assert.equal(JSON.parse(await page.locator("#session").textContent()).email, undefined)
  await page.close()
 }
 samples.sort((a, b) => a - b)
 console.log({ logoutMs: [50, 75, 95].map(p => samples[Math.ceil(samples.length * p / 100) - 1]), samples: samples.length })
 console.log("Logout failure, success and protected history passed")
} finally {
  await browser.close()
}
