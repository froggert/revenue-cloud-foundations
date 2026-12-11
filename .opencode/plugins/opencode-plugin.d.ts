declare module "@opencode/plugin" {
  export interface PermissionEvent {
    action: string
    resources: string[]
    effect: string
    message?: string
  }

  export interface ToolEditor {
    namespace(namespace: { name: string; description: string }): void
    add(tool: {
      name: string
      description: string
      input: unknown
      output?: unknown
      options?: { namespace?: string; codemode?: boolean }
      execute: (input: any, context: ToolCallContext) => Promise<{ content: string; output?: unknown }>
    }): void
  }

  export interface ToolCallContext {
    sessionID: string
    agent?: string
    messageID?: string
    id?: string
    signal?: AbortSignal
  }

  export interface PluginContext {
    location: { directory: string }
    permission: {
      hook(name: "evaluate", fn: (event: PermissionEvent) => Promise<void> | void): Promise<void>
      assert(input: {
        sessionID: string
        agent?: string
        source: { type: "tool"; messageID?: string; id?: string }
        action: string
        resources: string[]
      }): Promise<void>
    }
    tool: {
      transform(callback: (editor: ToolEditor) => void): Promise<unknown>
    }
  }

  export const Plugin: {
    define(definition: { id: string; setup(ctx: PluginContext): Promise<void> }): unknown
  }
}
