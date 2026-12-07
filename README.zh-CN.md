# opencode-antigravity-gateway

[![npm version](https://img.shields.io/npm/v/opencode-antigravity-gateway)](https://www.npmjs.com/package/opencode-antigravity-gateway)
[![CI](https://github.com/player-q47/opencode-antigravity-gateway/actions/workflows/ci.yml/badge.svg)](https://github.com/player-q47/opencode-antigravity-gateway/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

[English](./README.md) | 简体中文

一个 [OpenCode](https://opencode.ai) v2 插件：将发往第三方 Gemini 网关的请求调整为与官方 Antigravity CLI（`agy`）一致的请求形态。

## 为什么需要这个插件

许多第三方或中转 Gemini 网关会校验请求是否来自官方 Antigravity CLI。直接使用 OpenCode 的默认 Gemini 请求通常会遇到两类问题：

| 现象 | 原因 | 本插件的处理方式 |
| --- | --- | --- |
| 返回 `403 Forbidden` | 缺少 `antigravity/cli/...` 的 `User-Agent`、缺少 `labels`（`cascade_id`、`trajectory_id`、`request_id`、`last_step_index`），或携带了 `x-opencode-*` / `x-session-*` 请求头 | 自动补全与 `agy` 一致的请求头和 `labels`，并清理暴露客户端身份的请求头 |
| 每轮被额外注入约 9k–14k tokens | 网关在 `systemInstruction` 中未检测到 `"You are Antigravity"` 或发现未传 `tools` 时，会注入大量内置系统指令和工具声明 | 自动在系统提示最前补充 `"You are Antigravity, an interactive AI assistant."`，并在未传 `tools` 时补齐 `tools: []` |

> **作用范围：** 仅处理非 `googleapis.com` 的 `:generateContent` / `:streamGenerateContent` 请求，Google 官方 API 请求保持原样不改。

## 快速开始

在 `opencode.json` 或 `opencode.jsonc` 中添加插件并指定需要接管的 `provider`（或 `providers`）：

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

如果需要同时对多个第三方网关生效：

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

> 请将 `"my-gemini-gateway"` 替换为你实际在 `opencode.json` 中配置的 provider ID。

## 配置项说明

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `provider` | `string` | — | 需要接管的单个 OpenCode provider ID |
| `providers` | `string[]` | — | 需要接管的多个 OpenCode provider ID 列表（优先级高于 `provider`） |
| `cliVersion` | `string` | `"1.5.20"` | 可选，覆盖 `User-Agent` 中上报的 Antigravity CLI 版本号 |
| `cliChangelist` | `string` | `"1031873201"` | 可选，覆盖 `User-Agent` 中上报的 changelist 编号 |
| `debugFile` | `string` | `null` | 可选，指定调试日志文件路径，记录脱敏后的请求摘要和 `>= 400` 的响应状态 |

## 工作原理

1. **系统提示前缀（`context`、`title`、`compaction`、`generate` 钩子）：** 若不存在则自动在最前插入 `"You are Antigravity, an interactive AI assistant."`。
2. **请求改写（`http.request` 钩子）：**
   - 跳过 `googleapis.com` / `*.googleapis.com` 以及非 `:(stream)?[Gg]enerateContent` 请求。
   - 为 `primary` 主会话生成稳定的 v4 格式 `cascade_id`、`root_cascade_id` 和 `trajectory_id`，并用容量为 `1000` 的 LRU 计数器递增维护 `request_id`（`<trajectory_id>-<n>`）。
   - 为 `title`、`compaction`、`generate` 等一次性请求使用独立的随机 UUID，避免与主会话的步数计数器冲突。
   - 兜底确保 `systemInstruction` 包含 Antigravity 前缀，并在 `tools === undefined` 时补上 `tools: []`。
   - 清理 `x-opencode-*`、`x-session-affinity`、`x-session-id`、`content-length` 请求头，并设置 `user-agent` 为 `antigravity/cli/<cliVersion> (...)`。
3. **错误记录（`http.response` 钩子）：** 配置了 `debugFile` 时，记录非 Google 域名下状态码 `>= 400` 的请求日志。

## 隐私与安全

- 除 `@opencode/plugin`（peerDependency）外，无任何第三方运行时依赖。
- 不收集遥测数据，不主动发起任何额外网络请求。
- 开启 `debugFile` 时会自动将 `x-goog-api-key`、`authorization`、`x-api-key`、`api-key`、`cookie` 等敏感请求头脱敏为 `[REDACTED]`。

## 开发与测试

需要 Node.js `>= 20.0.0`：

```bash
npm test
```

## 开源协议

[MIT](./LICENSE) © 2026 [player-q47](https://github.com/player-q47)
