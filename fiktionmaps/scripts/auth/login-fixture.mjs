import { createServer } from "node:http"
import { setTimeout as delay } from "node:timers/promises"

const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url")
const users = ["member", "moderator", "admin", "new", "missing", "denied", "contributor"]
const sessions = users.map((name, i) => {
  const id = "11111111-1111-4111-8111-11111111111" + i
  const exp = Math.floor(Date.now() / 1000) + 3600
  return {
    user: { id, email: name + "@example.test", user_metadata: {} },
    access_token: [
      encode({ alg: "HS256", typ: "JWT" }),
      encode({ sub: id, exp, role: "authenticated" }),
      "YWJj",
    ].join("."),
    refresh_token: name,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: exp,
  }
})

let calls = []
let failLogout = false
createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost")
  const path = url.pathname.split("/").at(-1)
  res.setHeader("Content-Type", "application/json")
  if (path === "fail-logout") {
    failLogout = true
    res.end("{}")
    return
  }
  if (path === "calls") {
    res.end(JSON.stringify(calls))
    calls = []
    return
  }
  const session = sessions.find(s => req.headers.authorization === "Bearer " + s.access_token)
  const name = session?.refresh_token
  const select = url.searchParams.get("select")
  const access = select === "role,onboarding_completed"
  calls.push(path === "profiles" ? "profiles:" + select : path)
  await delay(12)
  let data = []
  if (path === "logout" && failLogout) {
    failLogout = false
    res.statusCode = 400
    data = { message: "Logout failed" }
  } else if (path === "token") {
    let body = ""
    for await (const part of req) body += part
    const { email, password, refresh_token } = JSON.parse(body)
    const grant = url.searchParams.get("grant_type")
    const match = grant === "refresh_token"
      ? sessions.find(s => s.refresh_token === refresh_token)
      : sessions.find(s => s.user.email === email)
    if (match && (grant === "refresh_token" || (password === "fixture-password" && grant === "password"))) {
      data = match
    } else {
      res.statusCode = 400
      data = { error: "invalid_grant", message: "Invalid login credentials" }
    }
  } else if (path === "user") {
    if (!session) res.statusCode = 401
    data = session?.user ?? { message: "Unknown session" }
  } else if (path === "profiles" && url.searchParams.has("id")) {
    if (!session || url.searchParams.get("id") !== "eq." + session.user.id || name === "denied") {
      res.statusCode = 403
      data = { message: "Access denied" }
    } else if (name === "missing") {
      res.statusCode = 406
      data = { message: "Missing profile" }
    } else {
      data = {
        role: ["moderator", "admin", "contributor"].includes(name) ? name : "user",
        onboarding_completed: name !== "new",
        ...(access ? {} : { id: session.user.id, username: name, phone: "private-phone" }),
      }
    }
  }
  res.end(JSON.stringify(data))
}).listen(47631, "127.0.0.1")
