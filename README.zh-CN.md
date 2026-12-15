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

### 方式一：在 `opencode.json` 中内联配置（OpenCode v2 标准格式）

在 OpenCode v2 中，复数键 `"plugins"` 需要使用 `{ "package", "options" }` 对象格式（`["pkg", { options }]` 元组写法仅兼容旧版单数键 `"plugin"`）。

单个 provider（`provider`）：

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    {
      "package": "opencode-antigravity-gateway@latest",
      "options": {
        "provider": "zhongzhuanzhan-1"
      }
    }
  ]
}
```

同时接管多个第三方中转站（`providers`）：

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    {
      "package": "opencode-antigravity-gateway@latest",
      "options": {
        "providers": ["zhongzhuanzhan-1", "zhongzhuanzhan-2"]
      }
    }
  ]
}
```

> 请将 `zhongzhuanzhan-1` 替换为你实际在 `opencode.json` 中配置的 provider ID。

### 方式二：纯字符串引入 + 独立配置文件

如果你更喜欢在 `opencode.json` 中直接用纯字符串引入插件：

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    "opencode-antigravity-gateway@latest"
  ]
}
```

然后在 `~/.config/opencode/antigravity-gateway.json` 中写入配置：

```json
{
  "provider": "zhongzhuanzhan-1"
}
```

当 `~/.config/opencode/antigravity-gateway.json` 与 `opencode.json` 中的内联 `options` 同时存在时，内联 `options` 会覆盖独立配置文件中的同名配置项。

## 配置项说明

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `provider` | `string` | — | 需要接管的单个 OpenCode provider ID |
| `providers` | `string[]` | — | 需要接管的多个 OpenCode provider ID 列表（优先级高于 `provider`） |
| `cliVersion` | `string` | `"1.5.20"` | 可选，覆盖 `User-Agent` 中上报的 Antigravity CLI 版本号 |
| `cliChangelist` | `string` | `"1031873201"` | 可选，覆盖 `User-Agent` 中上报的 changelist 编号 |
| `debugFile` | `string` | `null` | 可选，指定调试日志文件路径，记录脱敏后的请求摘要和 `>= 400` 的响应状态 |

## 安装说明与常见问题

### 从本地插件切换到 npm 包时报错 `Duplicate plugin ID: antigravity-gateway`

如果你此前在 `~/.config/opencode/plugins/` 下安装过本地版本（例如 `~/.config/opencode/plugins/antigravity-gateway/`），切换到 npm 包之前**必须先删除或移出该本地目录**；否则 OpenCode 会同时加载两份插件，并因插件 ID 重复导致 npm 版本加载失败。

### 版本号固定与自动追新写法

- `"opencode-antigravity-gateway@latest"`（推荐）：每次按 OpenCode 的插件更新策略自动拉取最新 npm 版本。
- `"opencode-antigravity-gateway"` 或 `"opencode-antigravity-gateway@<version>"`：固定到指定版本，适合需要严格可复现环境的场景。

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
