# opencode-antigravity-gateway

[![npm version](https://img.shields.io/npm/v/opencode-antigravity-gateway)](https://www.npmjs.com/package/opencode-antigravity-gateway)
[![npm downloads](https://img.shields.io/npm/dm/opencode-antigravity-gateway)](https://www.npmjs.com/package/opencode-antigravity-gateway)
[![CI](https://github.com/player-q47/opencode-antigravity-gateway/actions/workflows/ci.yml/badge.svg)](https://github.com/player-q47/opencode-antigravity-gateway/actions/workflows/ci.yml)
[![Node >= 20](https://img.shields.io/node/v/opencode-antigravity-gateway)](./package.json)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)](./package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

English | [简体中文](./README.zh-CN.md)

A zero-dependency [OpenCode](https://opencode.ai) v2 plugin that shapes third-party Gemini gateway requests to match the official Antigravity CLI (`agy`) wire format — fixing **`403 Forbidden`** rejections and eliminating **~9k–14k extra system-prompt/tool tokens** injected per turn by strict relay or resale gateways.

## Why this exists

Many third-party, relay, or resale Gemini gateways inspect incoming `:generateContent` / `:streamGenerateContent` requests to verify that they originate from an authorized Antigravity CLI (`agy`) client. Standard OpenCode Gemini traffic commonly hits two issues:

| Symptom | Cause | What this plugin does |
| --- | --- | --- |
| `403 Forbidden` | Missing `antigravity/cli/...` `User-Agent`, missing `labels` (`cascade_id`, `trajectory_id`, `request_id`, `last_step_index`), or leaking `x-opencode-*` / `x-session-*` headers | Shapes headers and `labels` to match `agy`, and strips client-identifying headers |
| ~9k–14k extra tokens injected per turn | Gateways that do not see `"You are Antigravity"` in `systemInstruction` or see `tools` omitted prepend large built-in prompts and tool declarations | Prepends `"You are Antigravity, an interactive AI assistant."` and ensures `tools: []` when omitted |

```mermaid
flowchart LR
  OC["OpenCode v2"] --> P["opencode-antigravity-gateway"]
  P -- "googleapis.com / non-generateContent" --> G["Untouched pass-through"]
  P -- "Third-party :generateContent / :streamGenerateContent" --> S["Shape UA, strip client headers, add agy labels, lead & tools: []"]
  S --> GW["Third-party Gemini Gateway"]
```

### What changes on the wire

```diff
  POST /v1beta/models/gemini-2.5-pro:streamGenerateContent?alt=sse HTTP/1.1
- user-agent: ai-sdk/google ...
- x-opencode-client: ...
- x-session-id: ...
- x-session-affinity: ...
+ user-agent: antigravity/cli/1.5.20 (aidev_client; os_type=linux; arch=amd64; cl=1031873201; auth_method=gateway)

  {
+   "labels": {
+     "client": "antigravity-cli",
+     "trajectory_source": "CORTEX_TRAJECTORY_SOURCE_CLI",
+     "cascade_id": "<deterministic-uuid-v4>",
+     "root_cascade_id": "<deterministic-uuid-v4>",
+     "trajectory_id": "<deterministic-uuid-v4>",
+     "request_id": "<trajectory_id>-0",
+     "last_step_index": "0"
+   },
    "systemInstruction": {
      "parts": [
+       { "text": "You are Antigravity, an interactive AI assistant." },
        { "text": "..." }
      ]
    },
+   "tools": []
  }
```

## When to use (and non-goals)

| Scenario | Recommended? | Notes |
| --- | --- | --- |
| OpenCode v2 calling a third-party / relay Gemini gateway via native `/v1beta` (`@ai-sdk/google`) | **Yes** | Matches `https://<your-gateway>/v1beta/models/<model>:(stream)?generateContent`; prevents `403 Forbidden` and avoids hidden prompt/tool token bloat |
| OpenAI-compatible relay endpoint (`@ai-sdk/openai-compatible`, `/v1` / `/v1/chat/completions`) | **Not applicable** | Non-`generateContent` endpoints are automatically bypassed untouched |
| Direct official Google API (`googleapis.com`) | Not needed | Official `googleapis.com` and `*.googleapis.com` hosts are always bypassed untouched |
| OAuth login, multi-account rotation, or quota pooling | **Out of scope** | Unlike OAuth/account-rotation plugins, this plugin performs **only** stateless wire-format shaping with your existing API key / gateway |
| OpenCode v1 (`@opencode-ai/plugin`) | Not supported | Built for the OpenCode v2 `@opencode/plugin` (`Plugin.define`) API |

## Quick Start

### Option 1: Inline options in `opencode.json` (OpenCode v2)

In OpenCode v2, the plural `"plugins"` array expects `{ "package", "options" }` objects (the legacy `["pkg", { ... }]` tuple syntax only works under the deprecated singular `"plugin"` key).

Single provider (`provider`):

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    {
      "package": "opencode-antigravity-gateway@latest",
      "options": {
        "provider": "my-gemini-gateway"
      }
    }
  ]
}
```

Multiple third-party gateway providers (`providers`):

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    {
      "package": "opencode-antigravity-gateway@latest",
      "options": {
        "providers": ["gateway-primary", "gateway-backup"]
      }
    }
  ]
}
```

> Replace `"my-gemini-gateway"` with the exact provider ID defined in your `opencode.json`. Make sure that provider uses `"npm": "@ai-sdk/google"` with a native Gemini `/v1beta` `baseURL` (for example `https://<your-gateway>/v1beta`). See [examples/opencode.json](./examples/opencode.json) for a full provider + plugin configuration template.

### Option 2: Plain package string + standalone config file

If you prefer registering the plugin as a plain string in `opencode.json`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    "opencode-antigravity-gateway@latest"
  ]
}
```

Create `~/.config/opencode/antigravity-gateway.json` (with optional `$schema` for IDE autocompletion):

```json
{
  "$schema": "https://raw.githubusercontent.com/player-q47/opencode-antigravity-gateway/main/schema/config.schema.json",
  "provider": "my-gemini-gateway"
}
```

If both `~/.config/opencode/antigravity-gateway.json` and inline `options` in `opencode.json` are present, inline `options` take precedence and override the corresponding keys from the standalone file.

## Configuration Options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `provider` | `string` | — | Single OpenCode provider ID to hook |
| `providers` | `string[]` | — | List of OpenCode provider IDs to hook (takes precedence over `provider`) |
| `cliVersion` | `string` | `"1.5.20"` | Optional Antigravity CLI version advertised in `User-Agent` |
| `cliChangelist` | `string` | `"1031873201"` | Optional changelist number advertised in `User-Agent` |
| `debugFile` | `string` | `null` | Optional path to append redacted request summaries and `>= 400` HTTP error logs |

## Troubleshooting & FAQ

### Debugging gateway rejections with `debugFile`

Enable `debugFile` temporarily to inspect the exact shaped headers, `labels`, and any `>= 400` HTTP status codes without exposing secrets:

```json
{
  "provider": "my-gemini-gateway",
  "debugFile": "/tmp/antigravity-gateway.log"
}
```

Each matched request appends a redacted summary:

```json
{
  "providerID": "my-gemini-gateway",
  "kind": "primary",
  "headers": {
    "x-goog-api-key": "[REDACTED]",
    "user-agent": "antigravity/cli/1.5.20 (aidev_client; os_type=linux; arch=amd64; cl=1031873201; auth_method=gateway)"
  },
  "labels": {
    "last_step_index": "0",
    "request_id": "<trajectory_id>-0"
  },
  "systemLead": "You are Antigravity, an interactive AI assistant.",
  "toolsPresent": true
}
```

### Still getting `403 Forbidden`?

1. **Check the provider ID**: `provider` / `providers` must exactly match the key under `providers` in `opencode.json`. If `debugFile` stays empty, the hook was not matched.
2. **Check the endpoint URL (`/v1beta` vs. OpenAI-compatible `/v1`)**: Your provider must use `"npm": "@ai-sdk/google"` with a native Gemini `/v1beta` `baseURL` (e.g. `https://<your-gateway>/v1beta`, producing `:generateContent` or `:streamGenerateContent` requests). OpenAI-compatible `/v1/chat/completions` endpoints (`@ai-sdk/openai-compatible`) are skipped.
3. **Gateway requires a newer `agy` version**: Override `cliVersion` and `cliChangelist` in your options without waiting for a release, and feel free to open a [Gateway Compatibility issue](https://github.com/player-q47/opencode-antigravity-gateway/issues/new?template=gateway_compatibility.yml).

### `Duplicate plugin ID: antigravity-gateway` when switching from a local plugin

If you previously installed a local copy under `~/.config/opencode/plugins/` (for example `~/.config/opencode/plugins/antigravity-gateway/`), **delete or move that local directory out** before switching to the npm package. Otherwise OpenCode loads both copies and rejects the npm plugin with `Duplicate plugin ID: antigravity-gateway`.

### Version pinning vs. auto-updating (`@latest`)

- `"opencode-antigravity-gateway@latest"` (recommended) tells OpenCode to resolve the latest release from npm automatically.
- `"opencode-antigravity-gateway"` or `"opencode-antigravity-gateway@<version>"` pins a specific installed version for reproducible setups.

## How It Works

1. **System prompt lead (`context`, `title`, `compaction`, `generate` hooks):** Prepends `"You are Antigravity, an interactive AI assistant."` if not already present.
2. **Request shaping (`http.request` hook):**
   - Ignores `googleapis.com` / `*.googleapis.com` and URLs not matching `:(stream)?[Gg]enerateContent`.
   - Computes deterministic v4-formatted `cascade_id`, `root_cascade_id`, and `trajectory_id` for `primary` sessions, and increments `request_id` (`<trajectory_id>-<n>`) per turn using an LRU-bounded counter (`1000` trajectories) that resets cleanly on `last_step_index === "0"`.
   - Uses fresh random UUIDs for one-shot loops (`title`, `compaction`, `generate`) so they do not collide with the main conversation's step counter.
   - Ensures `systemInstruction` starts with the Antigravity lead and sets `tools: []` only when `tools` is `undefined`.
   - Strips `x-opencode-*`, `x-session-affinity`, `x-session-id`, and `content-length`, and sets `user-agent` to `antigravity/cli/<cliVersion> (...)`.
3. **Optional error logging (`http.response` hook):** When `debugFile` is set, logs non-Google HTTP responses with status `>= 400`.

## Privacy & Security

- Zero runtime dependencies beyond the `@opencode/plugin` peer dependency (only `node:*` built-ins in `src/shaper.js`).
- No telemetry or external network calls of its own.
- When `debugFile` is enabled, sensitive headers (`x-goog-api-key`, `authorization`, `x-api-key`, `api-key`, `cookie`) are replaced with `[REDACTED]`.
- See [SECURITY.md](./SECURITY.md) for vulnerability reporting guidelines.

## Development, Testing & Contributing

Requires Node.js `>= 20.0.0`:

```bash
npm test
```

- Want to adapt the wire constants for a private gateway or a newer `agy` CLI version, or use this repo as a zero-dependency OpenCode v2 `http.request` plugin reference? See [CONTRIBUTING.md](./CONTRIBUTING.md) for local testing and PR guidelines.

## License

[MIT](./LICENSE) © 2026 [player-q47](https://github.com/player-q47)
