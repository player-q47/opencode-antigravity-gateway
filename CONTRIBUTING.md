# Contributing to `opencode-antigravity-gateway`

Thank you for your interest in improving `opencode-antigravity-gateway`!

## Scope

This project intentionally stays focused and lightweight:

- **In scope**: Shaping third-party Gemini `:generateContent` / `:streamGenerateContent` requests from OpenCode v2 to match the official Antigravity CLI (`agy`) wire format.
- **Out of scope**: OAuth login, multi-account rotation, quota tracking, rewriting official `googleapis.com` requests, or adding third-party runtime/dev dependencies.

## Local Development & Testing

Requires Node.js `>= 20.0.0`. No `npm install` is needed to run the test suite:

```bash
npm test
node --test --test-name-pattern="<pattern>"
```

### Testing a Local Fork in OpenCode

1. Remove or disable the npm package entry (`opencode-antigravity-gateway`) from `opencode.json` first to avoid `Duplicate plugin ID: antigravity-gateway`.
2. Link or copy your checkout into `~/.config/opencode/plugins/antigravity-gateway/` (or reference the local path according to your OpenCode v2 setup).
3. Enable `debugFile` in `~/.config/opencode/antigravity-gateway.json` to inspect redacted outgoing requests and error responses.

## Updating Constants for Newer `agy` Versions

If a third-party gateway starts requiring a newer Antigravity CLI (`agy`) version or new `labels`:

1. Verify whether overriding `cliVersion` and `cliChangelist` in user config resolves the issue.
2. If default wire constants in `src/shaper.js` (`DEFAULT_CLI_VERSION`, `DEFAULT_CLI_CHANGELIST`, `CONSTANT_LABELS`, or `SYSTEM_LEAD_MARKER`) need an update, capture the exact values from real `agy` traffic and include a redacted summary in your PR or [Gateway Compatibility issue](https://github.com/player-q47/opencode-antigravity-gateway/issues/new?template=gateway_compatibility.yml).
3. Encode any newly discovered gateway quirk as a unit test in `test/shaper.test.js`.

## Pull Request Checklist

- Keep `src/shaper.js` zero-dependency (Node.js `node:*` built-ins only).
- Never modify requests targeting `googleapis.com` or `*.googleapis.com`.
- Never log unredacted credentials (`SENSITIVE_HEADERS` must stay respected).
- Update `test/shaper.test.js`, `README.md`, `README.zh-CN.md`, and `CHANGELOG.md` together when changing plugin options or wire shaping behavior.
- Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `refac:`, `docs:`, `test:`, `chore:`, `style:`).
- Ensure `npm test` passes cleanly.
