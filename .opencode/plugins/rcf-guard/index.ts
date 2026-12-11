import { Plugin } from "@opencode/plugin"
import { editDecision, shellDecision } from "./rules.ts"

// Port of the highest-value stops from .claude/hooks/pre_tool_guard.py, which does
// not run under OpenCode, plus the read-only validate_setup rule and the cci org
// info stop from AGENTS.md. An explicit configured deny is final; this hook only
// escalates allow/ask.
export default Plugin.define({
  id: "rcf.guard",
  async setup(ctx) {
    await ctx.permission.hook("evaluate", async (event) => {
      if (event.action === "shell") {
        for (const command of event.resources) {
          const decision = shellDecision(command)
          if (decision?.effect === "deny") {
            event.effect = "deny"
            event.message = decision.message
          }
        }
      }
      if (event.action === "edit") {
        const decision = editDecision(event.resources, event.effect)
        if (decision?.effect === "ask") {
          event.effect = "ask"
          event.message = decision.message
        }
      }
    })
  },
})
