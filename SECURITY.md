# Security Policy

## Security Model

`opencode-antigravity-gateway` runs inside your local OpenCode v2 process to shape outgoing HTTP requests to user-configured third-party Gemini gateways:

- **Zero external dependencies**: Core shaping logic in `src/shaper.js` uses only Node.js built-in modules (`node:*`).
- **No telemetry or hidden network calls**: The plugin never initiates outbound requests of its own.
- **Official Google endpoints untouched**: Requests targeting `googleapis.com` or `*.googleapis.com` are bypassed without modification or logging.
- **Credential redaction**: When `debugFile` is enabled, sensitive headers (`x-goog-api-key`, `authorization`, `x-api-key`, `api-key`, `cookie`) are replaced with `[REDACTED]` before writing to disk.

## Reporting a Vulnerability

If you discover a security issue — such as credential leakage in `debugFile`, unexpected interception of `googleapis.com` traffic, or prototype/header injection — please report it responsibly:

- Prefer [GitHub Private Vulnerability Reporting](https://github.com/player-q47/opencode-antigravity-gateway/security/advisories/new) on this repository.
- **Do not** paste live API keys, Bearer tokens, or cookies in public issues or pull requests.

We aim to acknowledge reports promptly and release fixes with regression tests.
