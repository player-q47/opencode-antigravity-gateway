# AGENTS.md

Guidelines for coding agents working in `opencode-antigravity-gateway`.

## Scope & Non-Goals

- **In scope**: Shaping third-party Gemini gateway requests from OpenCode v2 to match the official Antigravity CLI (`agy`) wire format.
- **Out of scope**: OAuth login, multi-account rotation, quota tracking, intercepting official `googleapis.com` traffic, or adding runtime/dev npm dependencies.

## Repository Layout

- `index.js`: Thin OpenCode v2 plugin entry point using `Plugin.define({ id: "antigravity-gateway", setup: createSetup() })` from `@opencode/plugin`.
- `src/shaper.js`: Zero-dependency core request-shaping and hook setup logic using only `node:*` built-ins.
- `test/shaper.test.js`: Unit and integration-style tests using `node:test` and `node:assert/strict`.
- `package.json`: Public npm package manifest (`type: "module"`, `@opencode/plugin` as `peerDependencies`).
- `.github/workflows/ci.yml`: GitHub Actions CI running `npm test` on Node 20 and 22.

## Wire-Format Invariants

Do not "refactor" or alter these load-bearing protocol details in `src/shaper.js` unless updating for a newly captured `agy` version:

1. **Verbatim constants**: `CONSTANT_LABELS`, `DEFAULT_CLI_VERSION`, `DEFAULT_CLI_CHANGELIST`, and `SYSTEM_LEAD_MARKER` are captured from real `agy` traffic.
2. **Step-0 counter reset**: `createRequestCounter` must reset the per-trajectory counter when `last_step_index === "0"` (otherwise gateways reject the request).
3. **Header hygiene & identity**: Always strip `STRIPPED_HEADERS` (`x-session-affinity`, `x-session-id`) and preserve deterministic UUID derivation in `identityFor`.
4. **Graceful pass-through**: Never throw on non-matching hosts, non-JSON bodies, or missing fields; leave them untouched so OpenCode never breaks.

## Conventions & Guardrails

1. **Keep `src/shaper.js` zero-dependency.** Do not import `@opencode/plugin` or external npm packages inside `src/shaper.js` so unit tests run cleanly with Node's built-in test runner without installing OpenCode.
2. **Preserve OpenCode v2 plugin API.** `index.js` must export `Plugin.define(...)` from `@opencode/plugin` (not v1 `@opencode-ai/plugin`).
3. **Keep official Google traffic untouched.** Never rewrite requests targeting `googleapis.com` or `*.googleapis.com`, or endpoints other than `:(stream)?[Gg]enerateContent`.
4. **Never log unredacted credentials.** Any new header or field written via `debugFile` must respect `SENSITIVE_HEADERS` redaction.
5. **Update docs and tests together.** When adding or changing plugin options or wire shaping behavior, update `test/shaper.test.js`, `README.md`, `README.zh-CN.md`, and `CHANGELOG.md`. Do not commit draft/WIP docs.
6. **Incident-driven evolution.** Encode newly discovered gateway quirks as unit tests in `test/shaper.test.js` first; only add a line here if tests cannot express the rule. Keep this file concise (~60 lines).
7. **Commits & PR issue linking.** Use Conventional Commits (`feat:`, `fix:`, `refac:`, `docs:`, `test:`, `chore:`, `style:`). When working on an issue, append `Refs #<id>` in commit messages (do not use `Closes`/`Fixes` in commits), and include `Closes #<id>` in the PR description when the PR fully resolves it (use `Refs #<id>` for partial PRs).

## Verification & Release Gate

Run tests with Node.js `>= 20`:

```bash
npm test
node --test --test-name-pattern="<pattern>"
```

Before publishing to npm, verify the tarball contents:

```bash
npm pack --dry-run
```

Always confirm with the user before bumping `package.json` versions, creating git tags, running `npm publish`, or force-pushing.
