# AGENTS.md

Guidelines for coding agents working in `opencode-antigravity-gateway`.

## Repository Layout

- `index.js`: Thin OpenCode v2 plugin entry point using `Plugin.define({ id: "antigravity-gateway", setup: createSetup() })` from `@opencode/plugin`.
- `src/shaper.js`: Zero-dependency core request-shaping and hook setup logic using only `node:*` built-ins.
- `test/shaper.test.js`: Unit and integration-style tests using `node:test` and `node:assert/strict`.
- `package.json`: Public npm package manifest (`type: "module"`, `@opencode/plugin` as `peerDependencies`).
- `.github/workflows/ci.yml`: GitHub Actions CI running `npm test` on Node 20 and 22.

## Conventions & Guardrails

1. **Keep `src/shaper.js` zero-dependency.** Do not import `@opencode/plugin` or external npm packages inside `src/shaper.js` so unit tests run cleanly with Node's built-in test runner without installing OpenCode.
2. **Preserve OpenCode v2 plugin API.** `index.js` must export `Plugin.define(...)` from `@opencode/plugin` (not v1 `@opencode-ai/plugin`).
3. **Keep official Google traffic untouched.** Never rewrite requests targeting `googleapis.com` or `*.googleapis.com`, or endpoints other than `:(stream)?[Gg]enerateContent`.
4. **Never log unredacted credentials.** Any new header or field written via `debugFile` must respect `SENSITIVE_HEADERS` redaction.
5. **Update docs and tests together.** When adding or changing plugin options or wire shaping behavior, update `test/shaper.test.js`, `README.md`, `README.zh-CN.md`, and `CHANGELOG.md`.

## Verification

Run the test suite with Node.js `>= 20`:

```bash
npm test
```

Before publishing to npm, verify the tarball contents:

```bash
npm pack --dry-run
```
