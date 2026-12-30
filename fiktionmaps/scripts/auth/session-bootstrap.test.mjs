// Run from the app root with optional esbuild, playwright and Chromium installed:
// node --test scripts/auth/session-bootstrap.test.mjs
import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { build } from "esbuild"
import { chromium } from "playwright"

let browser
let bundle
const name = "sb-project-auth-token"
const url = "https://app.example.test/en"

before(async () => {
  // Exercise the real provider in development Strict Mode. Keep all I/O synthetic.
  const result = await build({
    bundle: true,
    write: false,
    define: {
      "process.env.NODE_ENV": '"development"',
      "process.env.NEXT_PUBLIC_SUPABASE_URL": '"https://project.supabase.co"',
    },
    plugins: [{
      name: "stub-actions",
      setup(builder) {
        builder.onResolve({ filter: /\/(auth|user)\.actions$/ }, () => ({
          path: "actions", namespace: "mock",
        }))
        builder.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
          contents: `
            export const getSessionBootstrapAction = () =>
              new Promise((resolve, reject) => window.pending.push({ resolve, reject }))
            export const signInAction = async email => email === "invalid@example.test"
              ? { data: null, error: "Invalid credentials", profile: null }
              : { data: { id: "member", email }, error: null, profile: { role: "user", onboardingCompleted: true } }
            export const signUpAction = null, signOutAction = null
            export const completeOnboardingAction = null
          `,
        }))
      },
    }],
    stdin: {
      loader: "tsx",
      resolveDir: process.cwd(),
      contents: `
        import React from "react"
        import { createRoot } from "react-dom/client"
        import { AuthProvider, useAuth } from "./context/auth-context"
        window.pending = []
        function Probe() {
          const { isAuthReady, user, isStaffModerator, login } = useAuth()
          window.login = login
          return <output>{isAuthReady ? (user?.id ?? "guest") : "pending"}:{String(isStaffModerator)}</output>
        }
        const root = createRoot(document.getElementById("root"))
        window.mount = key => root.render(
          <React.StrictMode><AuthProvider key={key}><Probe /></AuthProvider></React.StrictMode>
        )
        window.mount(1)
      `,
    },
  })
  bundle = result.outputFiles[0].text
  browser = await chromium.launch()
})

after(async () => browser?.close())

async function start(t) {
  const page = await browser.newPage()
  t.after(() => page.close())
  const errors = []
  page.on("pageerror", error => errors.push(error.message))
  t.after(() => assert.deepEqual(errors, []))
  await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: '<div id="root"></div>' }))
  await page.context().addCookies([{ name, value: "first", url }])
  await page.goto(url)
  await page.addScriptTag({ content: bundle })
  await page.waitForFunction(() => window.pending.length === 1, null, { timeout: 2000 })
  return page
}

async function resolve(page, index, id) {
  await page.evaluate(([i, userId]) => {
    window.pending[i].resolve({
      user: { id: userId, email: userId + "@example.test" },
      profile: { role: "moderator", onboardingCompleted: true },
      error: null,
    })
  }, [index, id])
}

async function expectState(page, state, count = 1) {
  await page.waitForFunction(value => document.querySelector("output")?.textContent === value,
    state, { timeout: 2000 })
  assert.equal(await page.evaluate(() => window.pending.length), count)
}

test("a failed bootstrap settles as guest", async t => {
  const page = await start(t)
  await page.evaluate(() => { window.pending[0].reject(new TypeError("offline")) })
  await expectState(page, "guest:false")
})

test("changing the session discards a pending moderator response", async t => {
  const page = await start(t)
  await page.context().addCookies([{ name, value: "second", url }])
  await resolve(page, 0, "first")
  await expectState(page, "guest:false")
})

test("a remount never shares the previous session's promise", async t => {
  const page = await start(t)
  await page.context().addCookies([{ name, value: "second", url }])
  await page.evaluate(() => window.mount(2))
  await page.waitForFunction(() => window.pending.length === 2, null, { timeout: 2000 })
  await resolve(page, 1, "second")
  await expectState(page, "second:true", 2)
  await resolve(page, 0, "first")
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
  await expectState(page, "second:true", 2)
})

for (const valid of [true, false]) {
  test(`a pending bootstrap cannot replace a ${valid ? "successful" : "failed"} login`, async t => {
    const page = await start(t)
    const error = await page.evaluate(async email => {
      try {
        await window.login(email, "fixture-password")
        return null
      } catch (err) {
        return err.message
      }
    }, valid ? "member@example.test" : "invalid@example.test")
    assert.equal(error, valid ? null : "Invalid credentials")
    const expected = valid ? "member:false" : "guest:false"
    await expectState(page, expected)
    // Even if the cookie snapshot is identical, the old result must be discarded.
    await resolve(page, 0, "stale-moderator")
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
    await expectState(page, expected)
  })
}
