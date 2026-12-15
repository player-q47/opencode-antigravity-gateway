import test from "node:test"
import assert from "node:assert/strict"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  CONSTANT_LABELS,
  DEFAULT_CLI_CHANGELIST,
  DEFAULT_CLI_VERSION,
  SYSTEM_LEAD,
  createRequestCounter,
  createSetup,
  ensureSystemInstructionLead,
  getDefaultConfigPath,
  hasMarker,
  identityFor,
  isGenerateContent,
  isGoogleApiHost,
  loadConfigFile,
  mergeOptions,
  redactHeaders,
  stableV4Uuid,
  stripClientHeaders,
  userAgent,
} from "../src/shaper.js"

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function createMockContext(options = {}) {
  const hooks = []
  return {
    options,
    hooks,
    session: {
      async hook(kind, handler, scope) {
        hooks.push({ kind, handler, scope })
      },
    },
  }
}

test("isGoogleApiHost matches googleapis.com and subdomains only", () => {
  assert.equal(isGoogleApiHost("https://googleapis.com/v1/models"), true)
  assert.equal(isGoogleApiHost("https://generativelanguage.googleapis.com/v1beta/models/gemini:generateContent"), true)
  assert.equal(isGoogleApiHost("https://GENERATIVE.GOOGLEAPIS.COM/v1"), true)
  assert.equal(isGoogleApiHost("https://gateway.example.com/v1beta/models/gemini:generateContent"), false)
  assert.equal(isGoogleApiHost("https://notgoogleapis.com/v1"), false)
  assert.equal(isGoogleApiHost("not-a-valid-url"), false)
})

test("isGenerateContent matches generateContent and streamGenerateContent safely", () => {
  assert.equal(isGenerateContent("https://gw.example.com/v1beta/models/gemini-2.5-pro:generateContent"), true)
  assert.equal(isGenerateContent("https://gw.example.com/v1beta/models/gemini-2.5-pro:streamGenerateContent?alt=sse"), true)
  assert.equal(isGenerateContent("https://gw.example.com/v1beta/models/gemini-2.5-pro:GenerateContent"), true)
  assert.equal(isGenerateContent("https://gw.example.com/v1beta/models"), false)
  assert.equal(isGenerateContent("https://gw.example.com/v1/chat/completions"), false)
  assert.equal(isGenerateContent("://bad-url"), false)
})

test("stableV4Uuid and identityFor produce deterministic v4 UUIDs when scoped", () => {
  const id1 = stableV4Uuid("seed-a")
  const id2 = stableV4Uuid("seed-a")
  const id3 = stableV4Uuid("seed-b")

  assert.match(id1, UUID_V4_RE)
  assert.equal(id1, id2)
  assert.notEqual(id1, id3)

  const scopedA = identityFor("session-123")
  const scopedB = identityFor("session-123")
  assert.deepEqual(scopedA, scopedB)
  assert.notEqual(scopedA.cascadeId, scopedA.trajectoryId)
  assert.match(scopedA.cascadeId, UUID_V4_RE)
  assert.match(scopedA.trajectoryId, UUID_V4_RE)

  const unscopedA = identityFor(null)
  const unscopedB = identityFor(null)
  assert.match(unscopedA.cascadeId, UUID_V4_RE)
  assert.match(unscopedA.trajectoryId, UUID_V4_RE)
  assert.notEqual(unscopedA.cascadeId, unscopedB.cascadeId)
})

test("createRequestCounter tracks, resets on step 0, and evicts oldest trajectories", () => {
  const counter = createRequestCounter(2)

  assert.equal(counter.next("traj-1", 0), 0)
  assert.equal(counter.next("traj-1", 1), 1)
  assert.equal(counter.next("traj-1", 3), 2)
  // Step 0 resets counter to 0 and arms next continuation at 1.
  assert.equal(counter.next("traj-1", 0), 0)
  assert.equal(counter.next("traj-1", 2), 1)

  assert.equal(counter.next("traj-2", 1), 0)
  assert.equal(counter.size(), 2)

  // Adding traj-3 touches traj-2? No, traj-1 was touched before traj-2, so traj-1 is evicted.
  assert.equal(counter.next("traj-3", 1), 0)
  assert.equal(counter.size(), 2)

  // traj-1 was evicted, so its next non-zero request starts back at 0.
  assert.equal(counter.next("traj-1", 2), 0)
})

test("hasMarker and ensureSystemInstructionLead prepend once and preserve existing parts", () => {
  assert.equal(hasMarker([{ type: "text", text: "Hello" }]), false)
  assert.equal(hasMarker([{ type: "text", text: SYSTEM_LEAD }]), true)

  const body = {
    systemInstruction: {
      role: "user",
      parts: [{ text: "Existing instructions" }],
    },
  }
  ensureSystemInstructionLead(body)
  assert.equal(body.systemInstruction.role, "user")
  assert.deepEqual(body.systemInstruction.parts, [
    { text: SYSTEM_LEAD },
    { text: "Existing instructions" },
  ])

  // Idempotent on second call.
  ensureSystemInstructionLead(body)
  assert.equal(body.systemInstruction.parts.length, 2)

  // Works when systemInstruction is missing.
  const emptyBody = {}
  ensureSystemInstructionLead(emptyBody)
  assert.deepEqual(emptyBody.systemInstruction.parts, [{ text: SYSTEM_LEAD }])
})

test("stripClientHeaders and redactHeaders handle client and credential headers", () => {
  const headers = new Headers({
    "x-opencode-session": "abc",
    "X-OpenCode-Trace": "1",
    "x-session-affinity": "node-1",
    "x-session-id": "sess-1",
    "x-goog-api-key": "secret-google-key",
    authorization: "Bearer top-secret",
    "content-type": "application/json",
  })

  stripClientHeaders(headers)
  assert.equal(headers.has("x-opencode-session"), false)
  assert.equal(headers.has("x-opencode-trace"), false)
  assert.equal(headers.has("x-session-affinity"), false)
  assert.equal(headers.has("x-session-id"), false)
  assert.equal(headers.get("x-goog-api-key"), "secret-google-key")

  const redacted = redactHeaders(headers)
  assert.equal(redacted["x-goog-api-key"], "[REDACTED]")
  assert.equal(redacted.authorization, "[REDACTED]")
  assert.equal(redacted["content-type"], "application/json")
})

test("userAgent formats default and overridden CLI metadata", () => {
  const defaultUa = userAgent({ platform: "win32", cpuArch: "x64" })
  assert.equal(
    defaultUa,
    `antigravity/cli/${DEFAULT_CLI_VERSION} (aidev_client; os_type=windows; arch=amd64; cl=${DEFAULT_CLI_CHANGELIST}; auth_method=gateway)`,
  )

  const customUa = userAgent({
    cliVersion: "1.6.0",
    cliChangelist: "999999999",
    platform: "linux",
    cpuArch: "arm64",
  })
  assert.equal(
    customUa,
    "antigravity/cli/1.6.0 (aidev_client; os_type=linux; arch=arm64; cl=999999999; auth_method=gateway)",
  )
})

test("setup registers no hooks when no provider is configured", async () => {
  const setup = createSetup({ configPath: null })
  const ctx = createMockContext({})
  await setup(ctx)
  assert.equal(ctx.hooks.length, 0)
})

test("setup supports provider string and providers array", async () => {
  const setup = createSetup({ configPath: null })

  const singleCtx = createMockContext({ provider: "my-gateway" })
  await setup(singleCtx)
  assert.equal(singleCtx.hooks.length, 6)
  assert.deepEqual(singleCtx.hooks.map((h) => h.kind), [
    "context",
    "title",
    "compaction",
    "generate",
    "http.request",
    "http.response",
  ])
  assert.deepEqual(singleCtx.hooks[0].scope, { providerID: "my-gateway" })

  const multiCtx = createMockContext({ providers: ["gw-a", " gw-b ", ""] })
  await setup(multiCtx)
  assert.equal(multiCtx.hooks.length, 12)
})

test("system hooks prepend Antigravity lead once", async () => {
  const setup = createSetup({ configPath: null })
  const ctx = createMockContext({ provider: "gw" })
  await setup(ctx)

  const contextHook = ctx.hooks.find((h) => h.kind === "context")
  const event = { system: [{ type: "text", text: "User prompt" }] }
  contextHook.handler(event)
  contextHook.handler(event)

  assert.deepEqual(event.system, [
    { type: "text", text: SYSTEM_LEAD },
    { type: "text", text: "User prompt" },
  ])
})

test("http.request skips googleapis.com and non-generateContent URLs", async () => {
  const setup = createSetup({ configPath: null })
  const ctx = createMockContext({ provider: "gw" })
  await setup(ctx)
  const reqHook = ctx.hooks.find((h) => h.kind === "http.request")

  const googleReq = new Request("https://generativelanguage.googleapis.com/v1beta/models/gemini:generateContent", {
    method: "POST",
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "hi" }] }] }),
  })
  const googleEvent = { request: googleReq, kind: "primary", sessionID: "s1" }
  await reqHook.handler(googleEvent)
  assert.equal(googleEvent.request, googleReq)

  const modelsReq = new Request("https://gw.example.com/v1beta/models", { method: "GET" })
  const modelsEvent = { request: modelsReq, kind: "primary", sessionID: "s1" }
  await reqHook.handler(modelsEvent)
  assert.equal(modelsEvent.request, modelsReq)
})

test("http.request shapes third-party streamGenerateContent requests and tracks trajectory", async () => {
  const setup = createSetup({ configPath: null })
  const ctx = createMockContext({
    provider: "gw",
    cliVersion: "1.6.1",
    cliChangelist: "123456",
  })
  await setup(ctx)
  const reqHook = ctx.hooks.find((h) => h.kind === "http.request")

  // Turn 1 (primary, 1 content -> last_step_index = 0)
  const ev1 = {
    kind: "primary",
    sessionID: "sess-1",
    request: new Request("https://gw.example.com/v1beta/models/gemini:streamGenerateContent", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "content-length": "999",
        "x-opencode-client": "desktop",
        "x-session-id": "old-sess",
        "x-goog-api-key": "secret",
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: "step 0" }] }],
      }),
    }),
  }
  await reqHook.handler(ev1)

  assert.equal(ev1.request.headers.has("x-opencode-client"), false)
  assert.equal(ev1.request.headers.has("x-session-id"), false)
  assert.equal(ev1.request.headers.has("content-length"), false)
  assert.equal(ev1.request.headers.get("x-goog-api-key"), "secret")
  assert.match(ev1.request.headers.get("user-agent"), /^antigravity\/cli\/1\.6\.1 .* cl=123456; auth_method=gateway\)$/)

  const body1 = await ev1.request.json()
  assert.deepEqual(body1.tools, [])
  assert.equal(body1.systemInstruction.parts[0].text, SYSTEM_LEAD)
  assert.equal(body1.labels.client, CONSTANT_LABELS.client)
  assert.equal(body1.labels.last_step_index, "0")
  assert.equal(body1.labels.request_id, `${body1.labels.trajectory_id}-0`)

  // Turn 2 (primary, 3 contents -> same trajectory, request_id suffix 1)
  const ev2 = {
    kind: "primary",
    sessionID: "sess-1",
    request: new Request("https://gw.example.com/v1beta/models/gemini:streamGenerateContent", {
      method: "POST",
      body: JSON.stringify({
        contents: [{}, {}, {}],
        tools: [{ functionDeclarations: [{ name: "read" }] }],
      }),
    }),
  }
  await reqHook.handler(ev2)
  const body2 = await ev2.request.json()
  assert.equal(body2.labels.trajectory_id, body1.labels.trajectory_id)
  assert.equal(body2.labels.cascade_id, body1.labels.cascade_id)
  assert.equal(body2.labels.last_step_index, "2")
  assert.equal(body2.labels.request_id, `${body1.labels.trajectory_id}-1`)
  assert.deepEqual(body2.tools, [{ functionDeclarations: [{ name: "read" }] }])

  // One-shot title request uses an independent random trajectory instead of colliding.
  const titleEv = {
    kind: "title",
    sessionID: "sess-1",
    request: new Request("https://gw.example.com/v1beta/models/gemini:generateContent", {
      method: "POST",
      body: JSON.stringify({ contents: [{}] }),
    }),
  }
  await reqHook.handler(titleEv)
  const titleBody = await titleEv.request.json()
  assert.notEqual(titleBody.labels.trajectory_id, body1.labels.trajectory_id)
  assert.equal(titleBody.labels.request_id, `${titleBody.labels.trajectory_id}-0`)
})

test("debugFile logs redacted requests and >= 400 HTTP errors", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ag-gw-test-"))
  const debugFile = join(dir, "gateway.log")

  try {
    const setup = createSetup({ configPath: null })
    const ctx = createMockContext({ provider: "gw", debugFile })
    await setup(ctx)

    const reqHook = ctx.hooks.find((h) => h.kind === "http.request")
    const resHook = ctx.hooks.find((h) => h.kind === "http.response")

    const req = new Request("https://gw.example.com/v1beta/models/gemini:generateContent", {
      method: "POST",
      headers: { authorization: "Bearer very-secret" },
      body: JSON.stringify({ contents: [{}] }),
    })
    await reqHook.handler({ kind: "primary", sessionID: "s-log", request: req })

    // 200 responses are ignored; 403 responses are logged.
    resHook.handler({ request: req, response: { status: 200 } })
    resHook.handler({ request: req, response: { status: 403 } })

    assert.equal(existsSync(debugFile), true)
    const log = readFileSync(debugFile, "utf8")
    assert.match(log, /### .* request/)
    assert.match(log, /"authorization": "\[REDACTED\]"/)
    assert.doesNotMatch(log, /very-secret/)
    assert.match(log, /### .* error/)
    assert.match(log, /"status": 403/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("getDefaultConfigPath, loadConfigFile, and mergeOptions handle standalone config and precedence", async () => {
  assert.equal(
    getDefaultConfigPath("/home/tester"),
    join("/home/tester", ".config", "opencode", "antigravity-gateway.json"),
  )

  const dir = mkdtempSync(join(tmpdir(), "ag-gw-cfg-"))
  const configPath = join(dir, "antigravity-gateway.json")

  try {
    // Missing config file yields empty object.
    assert.deepEqual(loadConfigFile(configPath), {})

    // Malformed JSON and non-object JSON fall back safely to empty object.
    writeFileSync(configPath, "{not-valid-json", "utf8")
    assert.deepEqual(loadConfigFile(configPath), {})
    writeFileSync(configPath, '["array-not-object"]', "utf8")
    assert.deepEqual(loadConfigFile(configPath), {})

    // Valid standalone config loads and works when ctx.options is empty (plain-string plugin entry).
    writeFileSync(
      configPath,
      JSON.stringify({
        providers: ["gw-file-1", "gw-file-2"],
        cliVersion: "1.5.99",
      }),
      "utf8",
    )
    assert.deepEqual(loadConfigFile(configPath), {
      providers: ["gw-file-1", "gw-file-2"],
      cliVersion: "1.5.99",
    })

    const setup = createSetup({ configPath })
    const fileOnlyCtx = createMockContext(undefined)
    await setup(fileOnlyCtx)
    assert.equal(fileOnlyCtx.hooks.length, 12)
    assert.deepEqual(
      fileOnlyCtx.hooks.filter((h) => h.kind === "http.request").map((h) => h.scope.providerID),
      ["gw-file-1", "gw-file-2"],
    )

    // Inline ctx.options overrides standalone file config (including provider overriding providers).
    const merged = mergeOptions(
      { providers: ["gw-file-1", "gw-file-2"], cliVersion: "1.5.99" },
      { provider: "gw-inline", cliChangelist: "888888", cliVersion: undefined },
    )
    assert.deepEqual(merged, {
      provider: "gw-inline",
      cliVersion: "1.5.99",
      cliChangelist: "888888",
    })

    const overrideCtx = createMockContext({
      provider: "gw-inline",
      cliChangelist: "888888",
    })
    await setup(overrideCtx)
    assert.equal(overrideCtx.hooks.length, 6)
    assert.equal(overrideCtx.hooks[0].scope.providerID, "gw-inline")

    const reqHook = overrideCtx.hooks.find((h) => h.kind === "http.request")
    const ev = {
      kind: "primary",
      sessionID: "s-merge",
      request: new Request("https://gw.example.com/v1beta/models/gemini:generateContent", {
        method: "POST",
        body: JSON.stringify({ contents: [{}] }),
      }),
    }
    await reqHook.handler(ev)
    assert.match(ev.request.headers.get("user-agent"), /^antigravity\/cli\/1\.5\.99 .* cl=888888; auth_method=gateway\)$/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("config schema and example opencode.json stay valid and aligned with defaults", () => {
  const schema = JSON.parse(readFileSync(new URL("../schema/config.schema.json", import.meta.url), "utf8"))
  assert.equal(schema.type, "object")
  assert.equal(schema.additionalProperties, false)
  for (const key of ["$schema", "provider", "providers", "cliVersion", "cliChangelist", "debugFile"]) {
    assert.ok(key in schema.properties, `missing schema property: ${key}`)
  }
  assert.equal(schema.properties.cliVersion.default, DEFAULT_CLI_VERSION)
  assert.equal(schema.properties.cliChangelist.default, DEFAULT_CLI_CHANGELIST)

  const example = JSON.parse(readFileSync(new URL("../examples/opencode.json", import.meta.url), "utf8"))
  assert.equal(Array.isArray(example.plugins), true)
  const pluginEntry = example.plugins[0]
  assert.equal(pluginEntry.package, "opencode-antigravity-gateway@latest")
  assert.ok(pluginEntry.options.provider in example.providers)
})
