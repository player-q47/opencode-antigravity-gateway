# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
