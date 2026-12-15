# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.1] - 2026-12-15

### Added

- TypeScript declaration file (`index.d.ts`) with `types` export in `package.json`.
- JSON Schema (`schema/config.schema.json`) for `~/.config/opencode/antigravity-gateway.json` editor autocompletion and validation, plus a full provider + plugin template at `examples/opencode.json`.
- Community health and contribution files (`CONTRIBUTING.md`, `SECURITY.md`, PR template, and Gateway Compatibility issue template).
- Unit test verifying `schema/config.schema.json` and `examples/opencode.json` stay aligned with plugin defaults.

### Changed

- Expanded `README.md` and `README.zh-CN.md` with a request-flow diagram, before/after wire diff, `/v1beta` (`@ai-sdk/google`) vs. OpenAI-compatible (`/v1`) scope table, and `debugFile` troubleshooting guide.
- Expanded `package.json` description and npm `keywords` for discoverability.
- Updated `.github/ISSUE_TEMPLATE/bug_report.yml` placeholder version.

## [0.2.0] - 2026-12-15

### Added

- Support for standalone configuration at `~/.config/opencode/antigravity-gateway.json` (`getDefaultConfigPath`, `loadConfigFile`, `mergeOptions`), enabling plain-string plugin registration in OpenCode v2 `plugins` while keeping inline `ctx.options` as higher priority.

### Changed

- Updated `README.md` and `README.zh-CN.md` with OpenCode v2 `{ "package", "options" }` syntax, standalone config file usage, and installation FAQ (`Duplicate plugin ID`, `@latest` vs. version pinning).
- Added explicit `"readme": "README.md"` field to `package.json`.

## [0.1.0] - 2026-12-04

### Added

- OpenCode v2 plugin (`antigravity-gateway`) built on `@opencode/plugin` (`Plugin.define`).
- Request shaping for third-party Gemini `:generateContent` and `:streamGenerateContent` endpoints (`googleapis.com` untouched):
  - Injects official Antigravity CLI (`agy`) `user-agent` and `labels` (`cascade_id`, `root_cascade_id`, `trajectory_id`, `request_id`, `last_step_index`).
  - Tracks per-session trajectory request indices with an LRU-bounded counter for `primary` loops while isolating one-shot `title` / `compaction` / `generate` requests.
  - Prepends `"You are Antigravity, an interactive AI assistant."` to system instructions and initializes `tools: []` when omitted.
  - Strips `x-opencode-*`, `x-session-affinity`, and `x-session-id` headers.
- Optional `cliVersion`, `cliChangelist`, and redacted `debugFile` plugin options.
- Zero-dependency `src/shaper.js` core module, `node --test` unit test suite, bilingual documentation, MIT license, and GitHub Actions CI.
