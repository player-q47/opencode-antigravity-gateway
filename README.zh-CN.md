# opencode-antigravity-gateway

[![npm version](https://img.shields.io/npm/v/opencode-antigravity-gateway)](https://www.npmjs.com/package/opencode-antigravity-gateway)
[![npm downloads](https://img.shields.io/npm/dm/opencode-antigravity-gateway)](https://www.npmjs.com/package/opencode-antigravity-gateway)
[![CI](https://github.com/player-q47/opencode-antigravity-gateway/actions/workflows/ci.yml/badge.svg)](https://github.com/player-q47/opencode-antigravity-gateway/actions/workflows/ci.yml)
[![Node >= 20](https://img.shields.io/node/v/opencode-antigravity-gateway)](./package.json)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)](./package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

[English](./README.md) | 简体中文

一个零第三方依赖的 [OpenCode](https://opencode.ai) v2 插件：将发往第三方 / 中转 Gemini 网关的请求调整为与官方 Antigravity CLI（`agy`）一致的请求形态，解决 **`403 Forbidden` 拒签** 与每轮被额外注入 **约 9k–14k tokens** 的问题。

## 为什么需要这个插件

许多第三方或中转 Gemini 网关会校验 `:generateContent` / `:streamGenerateContent` 请求是否来自官方 Antigravity CLI（`agy`）。直接使用 OpenCode 的默认 Gemini 请求通常会遇到两类问题：

| 现象 | 原因 | 本插件的处理方式 |
| --- | --- | --- |
| 返回 `403 Forbidden` | 缺少 `antigravity/cli/...` 的 `User-Agent`、缺少 `labels`（`cascade_id`、`trajectory_id`、`request_id`、`last_step_index`），或携带了 `x-opencode-*` / `x-session-*` 请求头 | 自动补全与 `agy` 一致的请求头和 `labels`，并清理暴露客户端身份的请求头 |
| 每轮被额外注入约 9k–14k tokens | 网关在 `systemInstruction` 中未检测到 `"You are Antigravity"` 或发现未传 `tools` 时，会注入大量内置系统指令和工具声明 | 自动在系统提示最前补充 `"You are Antigravity, an interactive AI assistant."`，并在未传 `tools` 时补齐 `tools: []` |

```mermaid
flowchart LR
  OC["OpenCode v2"] --> P["opencode-antigravity-gateway"]
  P -- "googleapis.com 或非 generateContent" --> G["原样直通不修改"]
  P -- "第三方 :generateContent / :streamGenerateContent" --> S["改写 UA、清理客户端头、注入 agy labels / 前缀 / tools: []"]
  S --> GW["第三方 Gemini 中转网关"]
```

### 请求改写对比（Before / After）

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

## 适用范围与定位

| 使用场景 | 是否适用 | 说明 |
| --- | --- | --- |
| OpenCode v2 通过原生 `/v1beta` 协议（`@ai-sdk/google`）接入第三方 Gemini 中转站 | **适用** | 匹配 `https://<your-gateway>/v1beta/models/<model>:(stream)?generateContent`，解决 `403 Forbidden` 与隐藏提示词/工具 token 膨胀 |
| OpenAI 兼容协议中转接口（`@ai-sdk/openai-compatible`，`/v1` 或 `/v1/chat/completions`） | **不适用** | 非 `:generateContent` 路径会自动跳过，不做修改 |
| 直连 Google 官方 API（`googleapis.com`） | 无需使用 | 所有 `googleapis.com` 及子域名请求均保持原样跳过 |
| OAuth 登录、多账号轮询、配额管理 | **不在范围内** | 与 OAuth/换号类插件不同，本插件**仅做无状态的请求形态改写**，直接复用你已有的网关和 API Key |
| OpenCode v1（`@opencode-ai/plugin`） | 不支持 | 基于 OpenCode v2 的 `@opencode/plugin`（`Plugin.define`）API 实现 |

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

> 请将 `zhongzhuanzhan-1` 替换为你实际在 `opencode.json` 中配置的 provider ID，并确认该 provider 使用 `"npm": "@ai-sdk/google"` 且 `baseURL` 指向中转站的原生 Gemini `/v1beta` 路径（例如 `https://<your-gateway>/v1beta`）。完整的 provider + plugins 端到端配置模板可参考 [examples/opencode.json](./examples/opencode.json)。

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

然后在 `~/.config/opencode/antigravity-gateway.json` 中写入配置（可附带 `$schema` 获得编辑器自动补全与校验）：

```json
{
  "$schema": "https://raw.githubusercontent.com/player-q47/opencode-antigravity-gateway/main/schema/config.schema.json",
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

## 排障与常见问题

### 开启 `debugFile` 排查网关报错

临时配置 `debugFile` 可以查看改写后的请求头、`labels` 以及状态码 `>= 400` 的错误记录（敏感凭证会自动脱敏）：

```json
{
  "provider": "zhongzhuanzhan-1",
  "debugFile": "/tmp/antigravity-gateway.log"
}
```

脱敏后的日志摘要示例：

```json
{
  "providerID": "zhongzhuanzhan-1",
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

### 启用插件后依然返回 `403 Forbidden`？

1. **核对 provider ID**：`provider` / `providers` 必须与 `opencode.json` 中定义的 provider 键名完全一致；如果 `debugFile` 没有产生任何日志，通常说明未命中 hook。
2. **核对接口路径（`/v1beta` vs. OpenAI 兼容 `/v1`）**：对应 provider 需配置 `"npm": "@ai-sdk/google"` 且 `baseURL` 指向中转站的原生 `/v1beta` 路径（例如 `https://<your-gateway>/v1beta`，发出 `:generateContent` / `:streamGenerateContent` 请求）；走 `@ai-sdk/openai-compatible`（`/v1/chat/completions`）的请求会被自动跳过。
3. **网关要求更新的 `agy` 版本号**：可以直接在配置里覆盖 `cliVersion` 和 `cliChangelist`，也欢迎提交 [网关兼容性反馈 Issue](https://github.com/player-q47/opencode-antigravity-gateway/issues/new?template=gateway_compatibility.yml)。

### 从本地插件切换到 npm 包时报错 `Duplicate plugin ID: antigravity-gateway`

如果你此前在 `~/.config/opencode/plugins/` 下安装过本地版本（例如 `~/.config/opencode/plugins/antigravity-gateway/`），切换到 npm 包之前**必须先删除或移出该本地目录**；否则 OpenCode 会同时加载两份插件，并因插件 ID 重复导致 npm 版本加载失败。

### 版本号固定与自动追新写法

- `"opencode-antigravity-gateway@latest"`（推荐）：每次按 OpenCode 的插件更新策略自动拉取最新 npm 版本。
- `"opencode-antigravity-gateway"` 或 `"opencode-antigravity-gateway@<version>"`：固定到指定版本，适合需要严格可复现环境的场景。

## 工作原理

1. **系统提示前缀（`context`、`title`、`compaction`、`generate` 钩子）：** 若不存在则自动在最前插入 `"You are Antigravity, an interactive AI assistant."`。
2. **请求改写（`http.request` 钩子）：**
   - 跳过 `googleapis.com` / `*.googleapis.com` 以及非 `:(stream)?[Gg]enerateContent` 请求。
   - 为 `primary` 主会话生成稳定的 v4 格式 `cascade_id`、`root_cascade_id` 和 `trajectory_id`，并用容量为 `1000` 的 LRU 计数器递增维护 `request_id`（`<trajectory_id>-<n>`），在 `last_step_index === "0"` 时自动复位。
   - 为 `title`、`compaction`、`generate` 等一次性请求使用独立的随机 UUID，避免与主会话的步数计数器冲突。
   - 兜底确保 `systemInstruction` 包含 Antigravity 前缀，并在 `tools === undefined` 时补上 `tools: []`。
   - 清理 `x-opencode-*`、`x-session-affinity`、`x-session-id`、`content-length` 请求头，并设置 `user-agent` 为 `antigravity/cli/<cliVersion> (...)`。
3. **错误记录（`http.response` 钩子）：** 配置了 `debugFile` 时，记录非 Google 域名下状态码 `>= 400` 的请求日志。

## 隐私与安全

- 除 `@opencode/plugin`（peerDependency）外，无任何第三方运行时依赖（`src/shaper.js` 仅使用 Node.js 内置模块）。
- 不收集遥测数据，不主动发起任何额外网络请求。
- 开启 `debugFile` 时会自动将 `x-goog-api-key`、`authorization`、`x-api-key`、`api-key`、`cookie` 等敏感请求头脱敏为 `[REDACTED]`。
- 安全漏洞上报规范请参阅 [SECURITY.md](./SECURITY.md)。

## 开发、测试与贡献

需要 Node.js `>= 20.0.0`：

```bash
npm test
```

- 如需针对私有网关定制协议常量、跟进新版 `agy` 版本号，或参考本仓库编写零依赖的 OpenCode v2 `http.request` 插件，欢迎查看 [CONTRIBUTING.md](./CONTRIBUTING.md)。

## 开源协议

[MIT](./LICENSE) © 2026 [player-q47](https://github.com/player-q47)
