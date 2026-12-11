import assert from "node:assert/strict"
import { test } from "node:test"
import { editDecision, shellDecision } from "./rules.ts"

test("denies a push that names main, preview, or release", () => {
  assert.equal(shellDecision("git push origin main")?.effect, "deny")
  assert.equal(shellDecision("git push origin HEAD:main")?.effect, "deny")
  assert.equal(shellDecision("git push origin preview/266")?.effect, "deny")
  assert.equal(shellDecision("git push origin release/264")?.effect, "deny")
  assert.equal(shellDecision("git push origin feature/main-fix"), undefined)
  assert.equal(shellDecision("git status"), undefined)
})

test("denies cci org info in any spacing", () => {
  assert.equal(shellDecision("cci org info beta")?.effect, "deny")
  assert.equal(shellDecision("cci   org   info")?.effect, "deny")
  assert.match(shellDecision("cci org info")?.message ?? "", /sf org display/)
})

test("validate_setup is allowed only with both auto-fix flags false", () => {
  assert.equal(shellDecision("cci task run validate_setup")?.effect, "deny")
  assert.equal(
    shellDecision("cci task run validate_setup -o auto_fix false")?.effect,
    "deny",
  )
  assert.equal(
    shellDecision(
      "cci task run validate_setup -o auto_fix false -o auto_fix_robot false",
    ),
    undefined,
  )
  assert.equal(
    shellDecision(
      "cci task run validate_setup -o auto_fix false -o auto_fix_robot false -o auto_fix true",
    )?.effect,
    "deny",
  )
  assert.equal(
    shellDecision(
      "cci task run validate_setup -o auto_fix false -o auto_fix_robot false -o auto_fix_urllib3 true",
    )?.effect,
    "deny",
  )
})

test("an allowed export.json edit is escalated to ask", () => {
  const decision = editDecision(["datasets/sfdmu/qb/en-US/qb-pricing/export.json"], "allow")
  assert.equal(decision?.effect, "ask")
  assert.match(decision?.message ?? "", /deleteOldData/)
  assert.equal(editDecision(["datasets/sfdmu/qb/en-US/qb-pricing/export.json"], "ask"), undefined)
  assert.equal(editDecision(["templates/flexipages/Quote.flexipage-meta.xml"], "allow"), undefined)
})
