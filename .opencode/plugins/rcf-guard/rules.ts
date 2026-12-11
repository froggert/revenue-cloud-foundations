// Pure decisions for rcf-guard. OpenCode evaluates permissions first; this hook can
// only escalate allow/ask to deny (or allow to ask). It cannot grant a command the
// configured rules denied.

export type Effect = "deny" | "ask"

export interface Decision {
  effect: Effect
  message: string
}

const PROTECTED = /(^|\s|:|\/)(main|preview\/[^\s]+|release\/[^\s]+)(\s|$)/

function collapse(command: string): string {
  return command.replace(/\s+/g, " ").trim()
}

function lastOption(command: string, name: string): string | undefined {
  const re = new RegExp(String.raw`(?:^|\s)${name}(?:=|\s+)(\S+)`, "g")
  let last: string | undefined
  for (const match of command.matchAll(re)) last = match[1]
  return last?.replace(/[,;]+$/, "")
}

function isFalse(value: string | undefined): boolean {
  return value !== undefined && /^(false|0|no)$/i.test(value)
}

export function shellDecision(command: string): Decision | undefined {
  const cmd = collapse(command)
  if (/\bgit\b.*\bpush\b/.test(cmd) && PROTECTED.test(cmd)) {
    return {
      effect: "deny",
      message:
        "AGENTS.md DO NOT 8: push to main, preview/*, or release/* is forbidden. Use a feature branch and a pull request.",
    }
  }
  if (/\bcci\b.*\borg\b.*\binfo\b/.test(cmd)) {
    return {
      effect: "deny",
      message:
        "Do not run cci org info. When no live org exists it creates one. Check state with sf org display.",
    }
  }
  if (/\bcci\b.*\btask\b.*\brun\b.*\bvalidate_setup\b/.test(cmd)) {
    const fix = lastOption(cmd, "auto_fix")
    const robot = lastOption(cmd, "auto_fix_robot")
    const urllib = lastOption(cmd, "auto_fix_urllib3")
    if (!isFalse(fix) || !isFalse(robot) || (urllib !== undefined && !isFalse(urllib))) {
      return {
        effect: "deny",
        message:
          "validate_setup defaults auto_fix and auto_fix_robot to true and will change the local toolchain. Re-run with -o auto_fix false -o auto_fix_robot false.",
      }
    }
  }
  return undefined
}

export function editDecision(resources: readonly string[], effect: string): Decision | undefined {
  const touchesPlan = resources.some((resource) => /(^|\/)datasets\/.*export\.json$/.test(resource))
  if (touchesPlan && effect === "allow") {
    return {
      effect: "ask",
      message:
        "SFDMU plan edit: confirm it does not set deleteOldData:true or change Upsert to Insert (AGENTS.md DO NOT 4).",
    }
  }
  return undefined
}
