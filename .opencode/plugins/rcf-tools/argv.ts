// Argv builders for the read-only rcf-tools plugin. Every command is an argument
// array: nothing here is passed through a shell. The builders refuse mutating
// modes (cci org info, validate_setup auto-fix, txn harness run, harness prune).

import { existsSync, readFileSync, statSync } from "node:fs"
import { isAbsolute, relative, resolve } from "node:path"

export class ArgvError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ArgvError"
  }
}

export const TARGET_STAGES = [
  "opportunity_created",
  "quote_placed",
  "order_draft",
  "order_activated",
  "usage_upload",
  "invoice_draft",
  "invoice_posted",
  "credit_applied",
  "payment_applied",
] as const

export type TargetStage = (typeof TARGET_STAGES)[number]

export interface PrGateInput {
  mode: "list" | "diff" | "all"
  base?: string
}

export interface ReadinessInput {
  cciAlias: string
  sfTarget?: string
  strict?: boolean
}

export interface QueryErdInput {
  command: "describe" | "relationships" | "domain" | "path" | "search" | "stats"
  subject?: string
  related?: string
}

export interface TxnPlanInput {
  org: string
  config?: string
  targetStage?: TargetStage
  account?: string
  product?: string
  opportunityStage?: string
  count?: number
  withOpportunity?: boolean
  apiVersion?: string
  transport?: "requests" | "cli"
}

export interface HarnessReportInput {
  runId: string
}

const ALIAS = /^[A-Za-z0-9][A-Za-z0-9_-]{0,40}$/
const SF_TARGET = /^[A-Za-z0-9][A-Za-z0-9._%+@-]{0,200}$/
const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/
const GIT_REF = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,120}$/
const TEXT = /^[^\r\n\0-][^\r\n\0]{0,200}$/
const ERD_COMMANDS = ["describe", "relationships", "domain", "path", "search", "stats"] as const

export function readProjectName(cumulusciYaml: string): string {
  const lines = cumulusciYaml.split(/\r?\n/)
  let inProject = false
  for (const line of lines) {
    if (!inProject) {
      if (line === "project:") inProject = true
      continue
    }
    if (/^\S/.test(line)) break
    const match = /^ {2}name:\s*([A-Za-z0-9_-]+)\s*$/.exec(line)
    if (match) return match[1]
  }
  throw new ArgvError("cumulusci.yml has no project.name")
}

export function repoRoot(start: string): string {
  let dir = resolve(start)
  for (let i = 0; i < 8; i++) {
    if (existsSync(resolve(dir, "AGENTS.md")) && existsSync(resolve(dir, "cumulusci.yml"))) return dir
    const parent = resolve(dir, "..")
    if (parent === dir) break
    dir = parent
  }
  return resolve(start)
}

export function projectName(root: string): string {
  return readProjectName(readFileSync(resolve(root, "cumulusci.yml"), "utf8"))
}

function token(value: string, pattern: RegExp, label: string): string {
  const cleaned = value.trim()
  if (!pattern.test(cleaned) || cleaned.includes("..")) {
    throw new ArgvError(`${label} is not a safe value`)
  }
  return cleaned
}

function optionalText(value: string | undefined, label: string): string | undefined {
  if (value === undefined || value === "") return undefined
  return token(value, TEXT, label)
}

export function assertNoForbiddenCommand(argv: readonly string[]): void {
  if (argv[0] === "cci" && argv[1] === "org" && argv[2] === "info") {
    throw new ArgvError("refusing to run cci org info")
  }
  if (argv.includes("prepare_rlm_org")) throw new ArgvError("refusing to run prepare_rlm_org")
  const harness = argv.indexOf("scripts/build_harness/harness.py")
  if (harness !== -1) {
    if (argv[harness + 1] !== "report") {
      throw new ArgvError("refusing to run a harness command other than report")
    }
    if (argv.includes("--prune-older-than")) throw new ArgvError("refusing to prune harness runs")
  }
  const txn = argv.indexOf("scripts.txn_data_harness.cli")
  if (txn !== -1 && argv[txn + 1] !== "plan") {
    throw new ArgvError("refusing to run the transaction harness")
  }
}

function finish(argv: string[]): string[] {
  assertNoForbiddenCommand(argv)
  return argv
}

export function buildPrGate(input: PrGateInput): string[] {
  if (input.mode === "list") return finish(["python", "scripts/ai/pr_gate.py", "--list"])
  if (input.mode === "all") return finish(["python", "scripts/ai/pr_gate.py", "--all"])
  if (input.mode !== "diff") throw new ArgvError("pr_gate mode must be list, diff, or all")
  const base = token(input.base ?? "origin/main", GIT_REF, "base")
  if (base.startsWith("-")) throw new ArgvError("base is not a safe value")
  return finish(["python", "scripts/ai/pr_gate.py", "--base", base])
}

export function buildValidateSetup(): string[] {
  return finish([
    "cci",
    "task",
    "run",
    "validate_setup",
    "-o",
    "auto_fix",
    "false",
    "-o",
    "auto_fix_robot",
    "false",
    "-o",
    "auto_fix_urllib3",
    "false",
  ])
}

export function defaultSfTarget(project: string, cciAlias: string): string {
  return `${token(project, /^[A-Za-z0-9_-]{1,40}$/, "project")}__${token(cciAlias, ALIAS, "cciAlias")}`
}

export function buildOrgDisplay(sfTarget: string): string[] {
  return finish(["sf", "org", "display", "--target-org", token(sfTarget, SF_TARGET, "sfTarget"), "--json"])
}

export function buildOrgReadiness(input: ReadinessInput, project: string): { preflight: string[]; flow: string[] } {
  const cciAlias = token(input.cciAlias, ALIAS, "cciAlias")
  const sfTarget = input.sfTarget
    ? token(input.sfTarget, SF_TARGET, "sfTarget")
    : defaultSfTarget(project, cciAlias)
  const flow = ["cci", "flow", "run", "check_org_readiness", "--org", cciAlias]
  if (input.strict) {
    flow.push(
      "-o",
      "check_decision_table_freshness__param1",
      "strict",
      "-o",
      "check_search_index_readiness__strict",
      "true",
    )
  }
  return { preflight: buildOrgDisplay(sfTarget), flow: finish(flow) }
}

export function buildQueryErd(input: QueryErdInput): string[] {
  if (!ERD_COMMANDS.includes(input.command)) throw new ArgvError("command is not a query_erd command")
  const argv = ["python", "scripts/ai/query_erd.py", input.command]
  if (input.command === "stats") {
    if (input.subject || input.related) throw new ArgvError("stats takes no subject")
    return finish(argv)
  }
  const subject = optionalText(input.subject, "subject")
  if (!subject) throw new ArgvError(`${input.command} requires subject`)
  if (input.command === "path") {
    const related = optionalText(input.related, "related")
    if (!related) throw new ArgvError("path requires related")
    argv.push(subject, related)
    return finish(argv)
  }
  if (input.related) throw new ArgvError(`${input.command} does not take related`)
  argv.push(subject)
  return finish(argv)
}

export function resolveConfigPath(root: string, config: string): string {
  if (config.includes("\0") || config.trim().startsWith("-")) {
    throw new ArgvError("config must be a path inside the repository")
  }
  const abs = resolve(root, config)
  const rel = relative(root, abs)
  if (rel.startsWith("..") || isAbsolute(rel)) {
    throw new ArgvError("config must stay inside the repository")
  }
  if (!existsSync(abs) || !statSync(abs).isFile()) {
    throw new ArgvError("config file not found")
  }
  return abs
}

export function buildTxnPlan(input: TxnPlanInput, root: string): string[] {
  const argv = [
    "python",
    "-m",
    "scripts.txn_data_harness.cli",
    "plan",
    "--org",
    token(input.org, SF_TARGET, "org"),
  ]
  if (input.config) argv.push("--config", resolveConfigPath(root, input.config))
  if (input.targetStage) {
    if (!TARGET_STAGES.includes(input.targetStage)) throw new ArgvError("targetStage is not a harness stage")
    argv.push("--target-stage", input.targetStage)
  }
  const account = optionalText(input.account, "account")
  const product = optionalText(input.product, "product")
  const opportunityStage = optionalText(input.opportunityStage, "opportunityStage")
  if (account) argv.push("--account", account)
  if (product) argv.push("--product", product)
  if (opportunityStage) argv.push("--opportunity-stage", opportunityStage)
  if (input.count !== undefined) {
    if (!Number.isInteger(input.count) || input.count < 1 || input.count > 500) {
      throw new ArgvError("count must be an integer from 1 to 500")
    }
    argv.push("--count", String(input.count))
  }
  if (input.withOpportunity) argv.push("--with-opportunity")
  if (input.apiVersion) {
    const version = token(input.apiVersion, /^(?:latest|\d+\.\d+)$/, "apiVersion")
    argv.push("--api-version", version)
  }
  if (input.transport) {
    if (input.transport !== "requests" && input.transport !== "cli") {
      throw new ArgvError("transport must be requests or cli")
    }
    argv.push("--transport", input.transport)
  }
  return finish(argv)
}

export function buildHarnessReport(input: HarnessReportInput): string[] {
  const runId = token(input.runId, RUN_ID, "runId")
  return finish([
    "python",
    "scripts/build_harness/harness.py",
    "report",
    "--run-id",
    runId,
    "--format",
    "json",
  ])
}

export interface GateCheck {
  name: string
  status: string
}

export function parseGateChecks(stdout: string): GateCheck[] {
  const checks: GateCheck[] = []
  for (const line of stdout.split(/\r?\n/)) {
    const match = /^\[([A-Z][A-Z-]*)\s*\]\s+(\S+)/.exec(line)
    if (match) checks.push({ status: match[1], name: match[2] })
  }
  return checks
}

export function redact(text: string): string {
  return text
    .replace(
      /"(accessToken|access_token|refreshToken|refresh_token|sfdxAuthUrl|clientSecret|client_secret|password|sessionId|session_id)"\s*:\s*"(?:\\.|[^"\\])*"/gi,
      '"$1": "[redacted]"',
    )
    .replace(/\b(access_token|refresh_token|client_secret)=([^\s&]+)/gi, "$1=[redacted]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/g, "Bearer [redacted]")
    .replace(/\bforce:\/\/\S+/g, "force://[redacted]")
}
