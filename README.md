# opencode-antigravity-gateway

[![npm version](https://img.shields.io/npm/v/opencode-antigravity-gateway)](https://www.npmjs.com/package/opencode-antigravity-gateway)
[![CI](https://github.com/player-q47/opencode-antigravity-gateway/actions/workflows/ci.yml/badge.svg)](https://github.com/player-q47/opencode-antigravity-gateway/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

English | [简体中文](./README.zh-CN.md)

An [OpenCode](https://opencode.ai) v2 plugin that shapes third-party Gemini gateway requests to match the official Antigravity CLI (`agy`) wire format.

## Why this exists

Many third-party or resale Gemini gateways inspect incoming requests to decide whether they come from an authorized Antigravity CLI client. Standard OpenCode Gemini traffic can hit two issues:

| Symptom | Cause | What this plugin does |
| --- | --- | --- |
| `403 Forbidden` | Missing `antigravity/cli/...` `User-Agent`, missing `labels` (`cascade_id`, `trajectory_id`, `request_id`, `last_step_index`), or leaking `x-opencode-*` / `x-session-*` headers | Shapes headers and `labels` to match `agy`, and strips client-identifying headers |
| ~9k–14k extra tokens injected per turn | Gateways that do not see `"You are Antigravity"` in `systemInstruction` or see `tools` omitted prepend large built-in prompts and tool declarations | Prepends `"You are Antigravity, an interactive AI assistant."` and ensures `tools: []` when omitted |

> **Scope:** Official Google endpoints (`googleapis.com` and `*.googleapis.com`) and non-`generateContent` paths are never modified.

## Quick Start

Add `opencode-antigravity-gateway` and configure the target `provider` (or `providers`) in your `opencode.json` / `opencode.jsonc`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    ["opencode-antigravity-gateway", {
      "provider": "my-gemini-gateway"
    }]
  ]
}
```

If you use multiple third-party gateway providers:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    ["opencode-antigravity-gateway", {
      "providers": ["gateway-primary", "gateway-backup"]
    }]
  ]
}
```

> Replace `"my-gemini-gateway"` with the exact provider ID defined in your `opencode.json`.

## Configuration Options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `provider` | `string` | — | Single OpenCode provider ID to hook |
| `providers` | `string[]` | — | List of OpenCode provider IDs to hook (takes precedence over `provider`) |
| `cliVersion` | `string` | `"1.5.20"` | Optional Antigravity CLI version advertised in `User-Agent` |
| `cliChangelist` | `string` | `"1031873201"` | Optional changelist number advertised in `User-Agent` |
| `debugFile` | `string` | `null` | Optional path to append redacted request and `>= 400` HTTP error logs |

## How It Works

1. **System prompt lead (`context`, `title`, `compaction`, `generate` hooks):** Prepends `"You are Antigravity, an interactive AI assistant."` if not already present.
2. **Request shaping (`http.request` hook):**
   - Ignores `googleapis.com` / `*.googleapis.com` and URLs not matching `:(stream)?[Gg]enerateContent`.
   - Computes deterministic v4-formatted `cascade_id`, `root_cascade_id`, and `trajectory_id` for `primary` sessions, and increments `request_id` (`<trajectory_id>-<n>`) per turn using an LRU-bounded counter (`1000` trajectories).
   - Uses fresh random UUIDs for one-shot loops (`title`, `compaction`, `generate`) so they do not collide with the main conversation's step counter.
   - Ensures `systemInstruction` starts with the Antigravity lead and sets `tools: []` only when `tools` is `undefined`.
   - Strips `x-opencode-*`, `x-session-affinity`, `x-session-id`, and `content-length`, and sets `user-agent` to `antigravity/cli/<cliVersion> (...)`.
3. **Optional error logging (`http.response` hook):** When `debugFile` is set, logs non-Google HTTP responses with status `>= 400`.

## Privacy & Security

- Zero runtime dependencies beyond the `@opencode/plugin` peer dependency.
- No telemetry or external network calls of its own.
- When `debugFile` is enabled, sensitive headers (`x-goog-api-key`, `authorization`, `x-api-key`, `api-key`, `cookie`) are replaced with `[REDACTED]`.

## Development & Testing

Requires Node.js `>= 20.0.0`:

```bash
npm test
```

## License

[MIT](./LICENSE) © 2026 [player-q47](https://github.com/player-q47)
