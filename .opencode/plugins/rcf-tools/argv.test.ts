import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { resolve } from "node:path"
import {
  buildHarnessReport,
  buildOrgReadiness,
  buildPrGate,
  buildQueryErd,
  buildTxnPlan,
  buildValidateSetup,
  parseGateChecks,
  readProjectName,
  redact,
} from "./argv.ts"

const root = resolve(import.meta.dirname, "../../..")

test("pr_gate list, diff, and all stay on the documented script", () => {
  assert.deepEqual(buildPrGate({ mode: "list" }), ["python", "scripts/ai/pr_gate.py", "--list"])
  assert.deepEqual(buildPrGate({ mode: "diff" }), [
    "python",
    "scripts/ai/pr_gate.py",
    "--base",
    "origin/main",
  ])
  assert.deepEqual(buildPrGate({ mode: "all" }), ["python", "scripts/ai/pr_gate.py", "--all"])
  assert.throws(() => buildPrGate({ mode: "diff", base: "-evil" }))
  assert.throws(() => buildPrGate({ mode: "diff", base: "origin/main;rm" }))
})

test("validate_setup forces the read-only options and passes no org", () => {
  const argv = buildValidateSetup()
  assert.deepEqual(argv.slice(0, 4), ["cci", "task", "run", "validate_setup"])
  assert.ok(!argv.includes("--org"))
  assert.ok(!argv.includes("info"))
  assert.deepEqual(argv.slice(4), [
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
})

test("org readiness preflights with sf org display and never calls cci org info", () => {
  const plan = buildOrgReadiness({ cciAlias: "beta" }, "rlm-base")
  assert.deepEqual(plan.preflight, [
    "sf",
    "org",
    "display",
    "--target-org",
    "rlm-base__beta",
    "--json",
  ])
  assert.deepEqual(plan.flow, ["cci", "flow", "run", "check_org_readiness", "--org", "beta"])
  assert.ok(!plan.flow.includes("info"))
  const strict = buildOrgReadiness({ cciAlias: "beta", sfTarget: "user@example.com", strict: true }, "rlm-base")
  assert.equal(strict.preflight[4], "user@example.com")
  assert.ok(strict.flow.includes("check_decision_table_freshness__param1"))
  assert.ok(strict.flow.includes("check_search_index_readiness__strict"))
  assert.throws(() => buildOrgReadiness({ cciAlias: "beta;info" }, "rlm-base"))
})

test("project.name is read from the project block", () => {
  const yaml = "orgs:\n  scratch:\n    beta:\n      days: 1\nproject:\n  name: rlm-base\n  package:\n    name: other\n"
  assert.equal(readProjectName(yaml), "rlm-base")
  assert.equal(readProjectName("project:\n  name: rlm-base\n"), "rlm-base")
  assert.equal(readProjectName(readFileSync(resolve(root, "cumulusci.yml"), "utf8")), "rlm-base")
})

test("query_erd matches the script's commands", () => {
  assert.deepEqual(buildQueryErd({ command: "stats" }), ["python", "scripts/ai/query_erd.py", "stats"])
  assert.deepEqual(buildQueryErd({ command: "path", subject: "Product2", related: "Invoice" }), [
    "python",
    "scripts/ai/query_erd.py",
    "path",
    "Product2",
    "Invoice",
  ])
  assert.deepEqual(buildQueryErd({ command: "search", subject: "usage resource" }), [
    "python",
    "scripts/ai/query_erd.py",
    "search",
    "usage resource",
  ])
  assert.throws(() => buildQueryErd({ command: "describe" }))
  assert.throws(() => buildQueryErd({ command: "stats", subject: "Product2" }))
  assert.throws(() => buildQueryErd({ command: "describe", subject: "-Product2" }))
})

test("txn plan is dry-run only and keeps config inside the repo", () => {
  const argv = buildTxnPlan(
    {
      org: "rlm-base__beta",
      config: "scripts/txn_data_harness/scenarios/sales_txn_quote/01-smoke-test.yaml",
      targetStage: "quote_placed",
      count: 1,
    },
    root,
  )
  assert.equal(argv[3], "plan")
  assert.ok(!argv.includes("run"))
  assert.ok(argv.includes("--org"))
  assert.ok(argv.includes("--config"))
  assert.throws(() => buildTxnPlan({ org: "rlm-base__beta", config: "../secrets.yaml" }, root))
  assert.throws(() =>
    buildTxnPlan({ org: "rlm-base__beta", targetStage: "not-a-stage" as "quote_placed" }, root),
  )
})

test("harness report is json and cannot prune", () => {
  assert.deepEqual(buildHarnessReport({ runId: "run-20261211T000000Z" }), [
    "python",
    "scripts/build_harness/harness.py",
    "report",
    "--run-id",
    "run-20261211T000000Z",
    "--format",
    "json",
  ])
  assert.throws(() => buildHarnessReport({ runId: "../run" }))
  assert.throws(() => buildHarnessReport({ runId: "run --prune-older-than 7d" }))
})

test("gate output keeps MISSING-DEP as its own status", () => {
  const checks = parseGateChecks(
    "[PASS       ] agent_tooling   1.0s\n[MISSING-DEP] private_refs          missing: git\n[SKIPPED    ] sfdmu\n",
  )
  assert.deepEqual(checks, [
    { status: "PASS", name: "agent_tooling" },
    { status: "MISSING-DEP", name: "private_refs" },
    { status: "SKIPPED", name: "sfdmu" },
  ])
})

test("sf display secrets are redacted", () => {
  const raw = '{"accessToken":"00Dxx","refresh_token":"abc","sfdxAuthUrl":"force://user:secret@host"} Bearer abc.def'
  const cleaned = redact(raw)
  assert.equal(cleaned.includes("00Dxx"), false)
  assert.equal(cleaned.includes("force://user"), false)
  assert.match(cleaned, /\[redacted\]/)
})
