/**
 * Configuration options for the `opencode-antigravity-gateway` OpenCode v2 plugin.
 *
 * Can be supplied inline under `plugins[].options` in `opencode.json` or in the
 * standalone config file `~/.config/opencode/antigravity-gateway.json`.
 */
export interface AntigravityGatewayOptions {
  /** Single OpenCode provider ID to hook. */
  provider?: string
  /** List of OpenCode provider IDs to hook (takes precedence over `provider`). */
  providers?: string[]
  /** Optional Antigravity CLI version advertised in the `User-Agent` header. */
  cliVersion?: string
  /** Optional Antigravity CLI changelist number advertised in the `User-Agent` header. */
  cliChangelist?: string
  /** Optional file path to append redacted request summaries and `>= 400` HTTP error logs. */
  debugFile?: string | null
}

/**
 * OpenCode v2 plugin definition exported by `opencode-antigravity-gateway`.
 */
export interface AntigravityGatewayPlugin {
  readonly id: "antigravity-gateway"
  setup(ctx: {
    options?: AntigravityGatewayOptions
    session: {
      hook(
        kind: string,
        handler: (event: Record<string, unknown>) => unknown,
        scope?: { providerID?: string },
      ): Promise<unknown> | unknown
    }
  }): Promise<void>
}

declare const plugin: AntigravityGatewayPlugin
export default plugin
