import { spawn } from "node:child_process"
import { Plugin } from "@opencode/plugin"
import {
  ArgvError,
  buildHarnessReport,
  buildOrgReadiness,
  buildPrGate,
  buildQueryErd,
  buildTxnPlan,
  buildValidateSetup,
  parseGateChecks,
  projectName,
  redact,
  repoRoot,
  TARGET_STAGES,
  type HarnessReportInput,
  type PrGateInput,
  type QueryErdInput,
  type ReadinessInput,
  type TxnPlanInput,
} from "./argv.ts"

interface ToolOutput {
  tool: string
  argv: string[]
  exitCode: number | null
  ok: boolean
  stdout: string
  stderr: string
  truncated: boolean
  json?: unknown
  checks?: { name: string; status: string }[]
  note?: string
}

const OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["tool", "argv", "exitCode", "ok", "stdout", "stderr", "truncated"],
  properties: {
    tool: { type: "string" },
    argv: { type: "array", items: { type: "string" } },
    exitCode: { type: ["integer", "null"] },
    ok: { type: "boolean" },
    stdout: { type: "string" },
    stderr: { type: "string" },
    truncated: { type: "boolean" },
    json: {},
    checks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "status"],
        properties: { name: { type: "string" }, status: { type: "string" } },
      },
    },
    note: { type: "string" },
  },
} as const

const CLIP = 100_000

function clip(text: string): { text: string; truncated: boolean } {
  if (text.length <= CLIP) return { text, truncated: false }
  return { text: text.slice(0, CLIP) + "\n[truncated]", truncated: true }
}

function emptyObject() {
  return { type: "object", additionalProperties: false, properties: {} }
}

function refused(tool: string, message: string): ToolOutput {
  return {
    tool,
    argv: [],
    exitCode: null,
    ok: false,
    stdout: "",
    stderr: message,
    truncated: false,
    note: "Refused before execution.",
  }
}

interface RunOptions {
  cwd: string
  signal?: AbortSignal
  timeoutMs: number
}

function run(argv: readonly string[], options: RunOptions): Promise<{ exitCode: number | null; stdout: string; stderr: string; cancelled: boolean }> {
  return new Promise((resolvePromise) => {
    const timeout = AbortSignal.timeout(options.timeoutMs)
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
    let stdout = ""
    let stderr = ""
    let settled = false
    const child = spawn(argv[0], argv.slice(1), { cwd: options.cwd, signal, env: process.env })
    const finish = (exitCode: number | null, cancelled: boolean) => {
      if (settled) return
      settled = true
      resolvePromise({ exitCode, stdout, stderr, cancelled })
    }
    child.stdout?.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8")
    })
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8")
    })
    child.on("error", (error) => {
      stderr += error.message
      finish(null, signal.aborted)
    })
    child.on("close", (code) => finish(code, signal.aborted && code === null))
  })
}

function asOutput(tool: string, argv: readonly string[], result: { exitCode: number | null; stdout: string; stderr: string; cancelled: boolean }): ToolOutput {
  const stdout = clip(redact(result.stdout))
  const stderr = clip(redact(result.stderr))
  const output: ToolOutput = {
    tool,
    argv: [...argv],
    exitCode: result.exitCode,
    ok: result.exitCode === 0 && !result.cancelled,
    stdout: stdout.text,
    stderr: stderr.text,
    truncated: stdout.truncated || stderr.truncated,
  }
  if (result.cancelled) output.note = "The command was cancelled or timed out."
  if (tool === "pr_gate") {
    output.checks = parseGateChecks(stdout.text)
    if (output.checks.some((check) => check.status === "MISSING-DEP")) {
      output.note = "MISSING-DEP is a failure, not a skip."
    }
  }
  const parsed = stdout.text.trim()
  if (parsed.startsWith("{") || parsed.startsWith("[")) {
    try {
      output.json = JSON.parse(parsed)
    } catch {
      // Text commands are not JSON. Leave json unset.
    }
  }
  return output
}

function render(output: ToolOutput): string {
  return JSON.stringify(output)
}

interface ToolContext {
  sessionID: string
  agent?: string
  messageID?: string
  id?: string
  signal?: AbortSignal
}

async function executeCommand(
  ctx: {
    permission: {
      assert(input: {
        sessionID: string
        agent?: string
        source: { type: "tool"; messageID?: string; id?: string }
        action: string
        resources: string[]
      }): Promise<void>
    }
  },
  context: ToolContext,
  tool: string,
  argv: readonly string[],
  cwd: string,
  timeoutMs: number,
): Promise<ToolOutput> {
  await ctx.permission.assert({
    sessionID: context.sessionID,
    agent: context.agent,
    source: { type: "tool", messageID: context.messageID, id: context.id },
    action: "shell",
    resources: [argv.join(" ")],
  })
  const result = await run(argv, { cwd, signal: context.signal, timeoutMs })
  return asOutput(tool, argv, result)
}

export default Plugin.define({
  id: "rcf.tools",
  async setup(ctx) {
    const root = repoRoot(ctx.location.directory)
    await ctx.tool.transform((editor) => {
      editor.namespace({
        name: "rcf",
        description:
          "Read-only Revenue Cloud Foundations commands. They do not create orgs, load data, deploy metadata, or pass access tokens.",
      })

      editor.add({
        name: "pr_gate",
        description:
          "Run scripts/ai/pr_gate.py. mode list prints the matrix and runs nothing. mode diff selects checks against a git ref (default origin/main). mode all runs every check. MISSING-DEP is a failure. The cci reference check may rewrite generated reference files in the worktree; nothing here touches an org. Do not pass a numbered branch as base.",
        input: {
          type: "object",
          additionalProperties: false,
          required: ["mode"],
          properties: {
            mode: { type: "string", enum: ["list", "diff", "all"] },
            base: { type: "string", description: "Git ref for mode diff. Defaults to origin/main." },
          },
        },
        output: OUTPUT_SCHEMA,
        options: { namespace: "rcf", codemode: false },
        execute: async (input: PrGateInput, context: ToolContext) => {
          try {
            const argv = buildPrGate(input)
            const output = await executeCommand(ctx, context, "pr_gate", argv, root, input.mode === "list" ? 60_000 : 45 * 60_000)
            return { output, content: render(output) }
          } catch (error) {
            if (!(error instanceof ArgvError)) throw error
            const output = refused("pr_gate", error.message)
            return { output, content: render(output) }
          }
        },
      })

      editor.add({
        name: "validate_setup",
        description:
          "Run cci task run validate_setup with auto_fix, auto_fix_robot, and auto_fix_urllib3 all false. This only checks the local toolchain. It does not pass --org and does not install or upgrade SFDMU, Robot, or urllib3.",
        input: emptyObject(),
        output: OUTPUT_SCHEMA,
        options: { namespace: "rcf", codemode: false },
        execute: async (_input: Record<string, never>, context: ToolContext) => {
          const argv = buildValidateSetup()
          const output = await executeCommand(ctx, context, "validate_setup", argv, root, 180_000)
          return { output, content: render(output) }
        },
      })

      editor.add({
        name: "org_readiness",
        description:
          "Read-only post-spin check: sf org display on the sf alias, then cci flow run check_org_readiness --org <cci alias>. Never runs cci org info. cciAlias is the CCI alias (beta); sfTarget is the sf alias or username. When sfTarget is omitted it is <project.name>__<cciAlias> (rlm-base__beta). Pass sfTarget when the sf alias differs, as with some Trialforce aliases. strict adds the flow's strict options and still writes nothing. If display fails, the flow is not run.",
        input: {
          type: "object",
          additionalProperties: false,
          required: ["cciAlias"],
          properties: {
            cciAlias: { type: "string" },
            sfTarget: { type: "string", description: "sf CLI alias or username. Not a CCI alias." },
            strict: { type: "boolean" },
          },
        },
        output: OUTPUT_SCHEMA,
        options: { namespace: "rcf", codemode: false },
        execute: async (input: ReadinessInput, context: ToolContext) => {
          try {
            const plan = buildOrgReadiness(input, projectName(root))
            const preflight = await executeCommand(ctx, context, "org_readiness", plan.preflight, root, 60_000)
            if (!preflight.ok) {
              preflight.note =
                "sf org display failed, so check_org_readiness was not run. cci org info was not used. If the sf alias is not <project>__<cci alias>, pass sfTarget."
              return { output: preflight, content: render(preflight) }
            }
            const flow = await executeCommand(ctx, context, "org_readiness", plan.flow, root, 180_000)
            flow.stdout = [preflight.stdout, flow.stdout].filter(Boolean).join("\n")
            return { output: flow, content: render(flow) }
          } catch (error) {
            if (!(error instanceof ArgvError)) throw error
            const output = refused("org_readiness", error.message)
            return { output, content: render(output) }
          }
        },
      })

      editor.add({
        name: "query_erd",
        description:
          "Query the checked-in Revenue Cloud and Contracts ERD via scripts/ai/query_erd.py. command is describe, relationships, domain, path, search, or stats. path needs subject and related. This reads docs/erds JSON only.",
        input: {
          type: "object",
          additionalProperties: false,
          required: ["command"],
          properties: {
            command: {
              type: "string",
              enum: ["describe", "relationships", "domain", "path", "search", "stats"],
            },
            subject: { type: "string" },
            related: { type: "string", description: "Second object for command path." },
          },
        },
        output: OUTPUT_SCHEMA,
        options: { namespace: "rcf", codemode: false },
        execute: async (input: QueryErdInput, context: ToolContext) => {
          try {
            const argv = buildQueryErd(input)
            const output = await executeCommand(ctx, context, "query_erd", argv, root, 30_000)
            return { output, content: render(output) }
          } catch (error) {
            if (!(error instanceof ArgvError)) throw error
            const output = refused("query_erd", error.message)
            return { output, content: render(output) }
          }
        },
      })

      editor.add({
        name: "txn_plan",
        description:
          "Run python -m scripts.txn_data_harness.cli plan, which is the harness dry run (auth and discovery, no records created). org is an sf CLI alias or username, not a CCI alias. config must be a file inside this repository. This tool cannot invoke cli run or any command that writes records.",
        input: {
          type: "object",
          additionalProperties: false,
          required: ["org"],
          properties: {
            org: { type: "string" },
            config: { type: "string", description: "Repo-relative scenario YAML or JSON." },
            targetStage: { type: "string", enum: [...TARGET_STAGES] },
            account: { type: "string" },
            product: { type: "string" },
            opportunityStage: { type: "string" },
            count: { type: "integer", minimum: 1, maximum: 500 },
            withOpportunity: { type: "boolean" },
            apiVersion: { type: "string" },
            transport: { type: "string", enum: ["requests", "cli"] },
          },
        },
        output: OUTPUT_SCHEMA,
        options: { namespace: "rcf", codemode: false },
        execute: async (input: TxnPlanInput, context: ToolContext) => {
          try {
            const argv = buildTxnPlan(input, root)
            const output = await executeCommand(ctx, context, "txn_plan", argv, root, 180_000)
            return { output, content: render(output) }
          } catch (error) {
            if (!(error instanceof ArgvError)) throw error
            const output = refused("txn_plan", error.message)
            return { output, content: render(output) }
          }
        },
      })

      editor.add({
        name: "harness_report",
        description:
          "Run python scripts/build_harness/harness.py report --run-id <id> --format json. Report rewrites that run's local files under .harness/runs/<id>/ (report.md and analysis). It does not pass --prune-older-than, does not run or resume a build, and does not touch an org.",
        input: {
          type: "object",
          additionalProperties: false,
          required: ["runId"],
          properties: { runId: { type: "string" } },
        },
        output: OUTPUT_SCHEMA,
        options: { namespace: "rcf", codemode: false },
        execute: async (input: HarnessReportInput, context: ToolContext) => {
          try {
            const argv = buildHarnessReport(input)
            const output = await executeCommand(ctx, context, "harness_report", argv, root, 60_000)
            return { output, content: render(output) }
          } catch (error) {
            if (!(error instanceof ArgvError)) throw error
            const output = refused("harness_report", error.message)
            return { output, content: render(output) }
          }
        },
      })
    })
  },
})

