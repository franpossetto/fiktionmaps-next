import { fork } from "node:child_process"
import { existsSync } from "node:fs"
import { createRequire } from "node:module"
import { once } from "node:events"
import { chromium } from "playwright"

const require = createRequire(import.meta.url)
export const origin = "http://127.0.0.1:3219"
export const targetFor = pathname => origin + pathname
export const target = targetFor("/en/contributions?status=pending&kind=place")
const queue = "/contributions?status=pending&kind=place"

export async function startServer(observe) {
  if (!existsSync(".next/BUILD_ID")) throw Error("Run npm run build first")
  const server = fork(require.resolve("next/dist/bin/next"), ["start", "-H", "127.0.0.1", "-p", "3219"], {
    env: { ...process.env, TZ: "UTC", NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" },
    execArgv: observe ? ["--import", "./scripts/performance/observe.mjs"] : [],
    silent: true,
  })
  if (observe) server.on("message", message => {
    if (message.benchmark) observe(message.benchmark)
  })
  // Do not copy application logs or potentially sensitive errors into benchmark output.
  server.stderr.resume()
  const timeout = setTimeout(() => server.kill(), 30000)
  try {
    await new Promise((resolve, reject) => {
      server.stdout.on("data", chunk => {
        if (chunk.toString().includes("Ready in")) resolve()
      })
      server.once("error", reject)
      server.once("exit", () => reject(Error("Next start failed. Check build and port 3219.")))
    })
    return async () => {
      if (server.exitCode === null && !server.signalCode) {
        const stopped = once(server, "exit")
        server.kill()
        await stopped
      }
    }
  } finally {
    clearTimeout(timeout)
  }
}

export async function login() {
  const stop = await startServer()
  let browser
  try {
    browser = await chromium.launch({ headless: false })
    const page = await browser.newPage()
    await page.goto(origin + "/en/login?next=" + encodeURIComponent(queue))
    console.log("Sign in as staff in Chromium. The window will close automatically.")
    await page.waitForFunction(() => document.cookie.split("; ").some(c => /^sb-.*-auth-token(\.\d+)?=/.test(c)),
      undefined, { timeout: 600000 })
    const cookies = (await page.context().cookies(origin)).filter(c => /^sb-.*-auth-token(\.\d+)?$/.test(c.name))
    if (!cookies.length) throw Error("No session cookies")
    return cookies
  } finally {
    await browser?.close()
    await stop()
  }
}
