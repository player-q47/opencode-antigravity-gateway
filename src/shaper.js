// Makes OpenCode's Gemini traffic look like the official Antigravity CLI (agy)
// to resale gateways, so they admit the request instead of answering 403 or wrapping it
// with foreign system instructions / built-in tool declarations.
//
// Scope: only non-googleapis.com Gemini endpoints. Google's own API keeps the public shape.

import { appendFileSync, existsSync, readFileSync } from "node:fs"
import { createHash, randomUUID } from "node:crypto"
import { arch, homedir } from "node:os"
import { join } from "node:path"

export const DEFAULT_CLI_VERSION = "1.5.20"
export const DEFAULT_CLI_CHANGELIST = "1031873201"
export const SYSTEM_LEAD_MARKER = "You are Antigravity"
export const SYSTEM_LEAD = `${SYSTEM_LEAD_MARKER}, an interactive AI assistant.`

// Constant `labels` members of an agy 1.5.20 gateway request, captured verbatim.
export const CONSTANT_LABELS = Object.freeze({
  client: "antigravity-cli",
  "goog-originating-logical-product-id": "48c6cd67-05ce-4112-a170-ad8e0c7c136c",
  "goog-originating-service-id": "a153-a454-6272",
  model_enum: "MODEL_PLACEHOLDER_M467",
  trajectory_source: "CORTEX_TRAJECTORY_SOURCE_CLI",
  used_claude: "false",
  used_claude_conservative: "false",
  used_non_gemini_model: "false",
})

export const SENSITIVE_HEADERS = new Set([
  "x-goog-api-key",
  "authorization",
  "x-api-key",
  "api-key",
  "cookie",
])

export const STRIPPED_HEADERS = new Set([
  "x-session-affinity",
  "x-session-id",
])

export const MAX_TRACKED_TRAJECTORIES = 1000

/** Map Node's platform identifier to Go's GOOS naming used by agy. */
export function goOsName(platform = process.platform) {
  if (platform === "win32") return "windows"
  return platform || "unknown"
}

/** Map Node's CPU architecture identifier to Go's GOARCH naming used by agy. */
export function goArchName(cpuArch = arch()) {
  const names = { x64: "amd64", ia32: "386", arm: "arm", arm64: "arm64" }
  return names[cpuArch] ?? cpuArch
}

/** Build the Antigravity CLI user-agent string. */
export function userAgent({
  cliVersion = DEFAULT_CLI_VERSION,
  cliChangelist = DEFAULT_CLI_CHANGELIST,
  platform = process.platform,
  cpuArch = arch(),
} = {}) {
  return `antigravity/cli/${cliVersion} (aidev_client; os_type=${goOsName(platform)}; arch=${goArchName(cpuArch)}; `
    + `cl=${cliChangelist}; auth_method=gateway)`
}

/** Derive a deterministic RFC 4122 v4-shaped UUID from an arbitrary string seed. */
export function stableV4Uuid(seed) {
  const bytes = createHash("sha256").update(seed).digest().subarray(0, 16)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = bytes.toString("hex")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/**
 * Create a bounded LRU-style counter tracking per-trajectory request indices.
 *
 * agy numbers the requests of one trajectory 0, 1, 2, ... A gateway rejects
 * last_step_index === "0" together with a non-zero request suffix, and in real agy
 * step 0 is always the opening request, so keep the counter at 1 for the continuation.
 */
export function createRequestCounter(maxTracked = MAX_TRACKED_TRAJECTORIES) {
  const requestCounters = new Map()

  function trackIndex(trajectoryId, nextValue) {
    requestCounters.delete(trajectoryId)
    requestCounters.set(trajectoryId, nextValue)
    if (requestCounters.size > maxTracked) {
      const oldest = requestCounters.keys().next().value
      if (oldest !== undefined) requestCounters.delete(oldest)
    }
  }

  return {
    next(trajectoryId, lastStepIndex) {
      if (lastStepIndex === 0) {
        trackIndex(trajectoryId, 1)
        return 0
      }
      const next = requestCounters.get(trajectoryId) ?? 0
      trackIndex(trajectoryId, next + 1)
      return next
    },
    size() {
      return requestCounters.size
    },
  }
}

/** Compute cascade and trajectory UUIDs for a session scope (or random UUIDs when unscoped). */
export function identityFor(scope) {
  if (!scope) return { cascadeId: randomUUID(), trajectoryId: randomUUID() }
  return {
    cascadeId: stableV4Uuid(`api-antigravity-cascade:${scope}`),
    trajectoryId: stableV4Uuid(`api-antigravity-trajectory:${scope}`),
  }
}

/** Return true when the URL targets Google's official googleapis.com host. */
export function isGoogleApiHost(url) {
  try {
    const host = new URL(url).hostname.toLowerCase()
    return host === "googleapis.com" || host.endsWith(".googleapis.com")
  } catch {
    return false
  }
}

/** Return true when the URL pathname targets a Gemini generateContent endpoint. */
export function isGenerateContent(url) {
  try {
    return /:(stream)?[Gg]enerateContent/.test(new URL(url).pathname)
  } catch {
    return false
  }
}

/** Return true when an OpenCode system array already contains the Antigravity lead marker. */
export function hasMarker(system) {
  return system.some((part) => part && part.type === "text" && typeof part.text === "string"
    && part.text.includes(SYSTEM_LEAD_MARKER))
}

/** Prepend the Antigravity lead part to `body.systemInstruction` if missing. */
export function ensureSystemInstructionLead(body) {
  const existing = body.systemInstruction && typeof body.systemInstruction === "object"
    && !Array.isArray(body.systemInstruction)
    ? body.systemInstruction
    : null
  const existingParts = Array.isArray(existing?.parts) ? existing.parts : []
  const alreadyPresent = existingParts.some(
    (part) => part && typeof part === "object" && typeof part.text === "string"
      && part.text.includes(SYSTEM_LEAD_MARKER),
  )
  if (alreadyPresent) return
  body.systemInstruction = {
    ...(existing ?? {}),
    parts: [{ text: SYSTEM_LEAD }, ...existingParts],
  }
}

/** Remove OpenCode-specific and session affinity headers before forwarding upstream. */
export function stripClientHeaders(headers) {
  for (const name of [...headers.keys()]) {
    const lower = name.toLowerCase()
    if (lower.startsWith("x-opencode-") || STRIPPED_HEADERS.has(lower)) {
      headers.delete(name)
    }
  }
}

/** Convert Headers to a plain object with sensitive credential headers redacted. */
export function redactHeaders(headers) {
  const result = {}
  for (const [name, value] of headers.entries()) {
    result[name] = SENSITIVE_HEADERS.has(name.toLowerCase()) ? "[REDACTED]" : value
  }
  return result
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

/** Return the default standalone config file path (`~/.config/opencode/antigravity-gateway.json`). */
export function getDefaultConfigPath(home = homedir()) {
  return join(home, ".config", "opencode", "antigravity-gateway.json")
}

/** Load optional standalone JSON configuration from disk if it exists. */
export function loadConfigFile(configPath = getDefaultConfigPath()) {
  if (!configPath || !existsSync(configPath)) return {}
  try {
    const parsed = JSON.parse(readFileSync(configPath, "utf8"))
    if (!isPlainObject(parsed)) {
      console.error(`[antigravity-gateway] ignoring non-object config in ${configPath}`)
      return {}
    }
    return parsed
  } catch (error) {
    console.error(`[antigravity-gateway] failed to read config ${configPath}`, error)
    return {}
  }
}

/** Merge standalone file config with inline `ctx.options`, where `ctx.options` takes precedence. */
export function mergeOptions(fileConfig, inlineOptions) {
  const base = isPlainObject(fileConfig) ? fileConfig : {}
  const override = isPlainObject(inlineOptions) ? inlineOptions : {}
  const merged = { ...base }
  for (const [key, value] of Object.entries(override)) {
    if (value !== undefined) {
      merged[key] = value
    }
  }
  if (override.provider !== undefined && override.providers === undefined) {
    delete merged.providers
  }
  if (override.providers !== undefined && override.provider === undefined) {
    delete merged.provider
  }
  return merged
}

function resolveOptionString(value, fallback) {
  if (typeof value !== "string") return fallback
  const trimmed = value.trim()
  return trimmed || fallback
}

/** Create the OpenCode v2 plugin `setup(ctx)` callback. */
export function createSetup({ configPath = getDefaultConfigPath() } = {}) {
  return async function setup(ctx) {
    const fileConfig = loadConfigFile(configPath)
    const options = mergeOptions(fileConfig, ctx?.options)
    const configured = options.providers ?? options.provider ?? []
    const providerIDs = (Array.isArray(configured) ? configured : [configured])
      .map((value) => String(value).trim())
      .filter(Boolean)
    if (providerIDs.length === 0) {
      if (Object.keys(options).length > 0) {
        console.error("[antigravity-gateway] no provider configured; nothing to shape")
      }
      return
    }

    const debugFile = options.debugFile ? String(options.debugFile) : null
    const cliVersion = resolveOptionString(options.cliVersion, DEFAULT_CLI_VERSION)
    const cliChangelist = resolveOptionString(options.cliChangelist, DEFAULT_CLI_CHANGELIST)
    const requestCounter = createRequestCounter()

    const dump = (name, payload) => {
      if (!debugFile) return
      try {
        appendFileSync(debugFile, `\n### ${new Date().toISOString()} ${name}\n${JSON.stringify(payload, null, 2)}\n`)
      } catch (error) {
        console.error("[antigravity-gateway] dump failed", error)
      }
    }

    // Gateways that sniff the client from systemInstruction check case-sensitively for
    // "You are Antigravity". Without it they prepend 9k tokens of foreign instructions.
    const lead = (event) => {
      if (!Array.isArray(event.system)) return
      if (hasMarker(event.system)) return
      event.system.unshift({ type: "text", text: SYSTEM_LEAD })
    }

    for (const providerID of providerIDs) {
      const scope = { providerID }
      for (const kind of ["context", "title", "compaction", "generate"]) {
        await ctx.session.hook(kind, lead, scope)
      }
      await ctx.session.hook("http.request", (event) => shapeRequest(event, providerID), scope)
      await ctx.session.hook("http.response", (event) => noteError(event), scope)
    }

    async function shapeRequest(event, providerID) {
      const request = event.request
      if (isGoogleApiHost(request.url)) return
      if (!isGenerateContent(request.url)) return

      // Only the primary agent loop keeps one stable trajectory across its turns.
      // title/compaction/generate start independent one-shot loops at step 0, so a
      // shared id would collide with the main session's request counter.
      const scopeId = event.kind === "primary" ? event.sessionID : null
      const identity = identityFor(scopeId)

      let body
      try {
        body = await request.clone().json()
      } catch {
        return
      }
      if (!body || typeof body !== "object") return

      const contents = Array.isArray(body.contents) ? body.contents.length : 1
      const lastStepIndex = Math.max(0, contents - 1)
      body.labels = {
        ...CONSTANT_LABELS,
        cascade_id: identity.cascadeId,
        root_cascade_id: identity.cascadeId,
        trajectory_id: identity.trajectoryId,
        request_id: `${identity.trajectoryId}-${requestCounter.next(identity.trajectoryId, lastStepIndex)}`,
        last_step_index: String(lastStepIndex),
      }
      // Fallback for request kinds that do not pass through the session system hooks.
      ensureSystemInstructionLead(body)
      // Omitting `tools` makes strict gateways inject ~4.9k tokens of built-in declarations.
      if (body.tools === undefined) body.tools = []

      const headers = new Headers(request.headers)
      stripClientHeaders(headers)
      headers.set("user-agent", userAgent({ cliVersion, cliChangelist }))
      headers.delete("content-length")

      dump("request", {
        providerID,
        kind: event.kind,
        sessionID: event.sessionID,
        url: request.url,
        headers: redactHeaders(headers),
        labels: body.labels,
        systemParts: Array.isArray(body.systemInstruction?.parts) ? body.systemInstruction.parts.length : 0,
        systemLead: String(body.systemInstruction?.parts?.[0]?.text ?? "").slice(0, 60),
        toolsPresent: Array.isArray(body.tools),
        toolCount: Array.isArray(body.tools) ? body.tools.length : null,
        contentCount: contents,
      })

      event.request = new Request(request.url, {
        method: request.method,
        headers,
        body: JSON.stringify(body),
      })
    }

    function noteError(event) {
      if (!debugFile) return
      if (!event.request || isGoogleApiHost(event.request.url)) return
      if (event.response.status < 400) return
      dump("error", { status: event.response.status, url: event.request.url })
    }
  }
}
