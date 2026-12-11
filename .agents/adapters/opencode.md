# OpenCode Adapter

OpenCode v2 should use this repository's shared instruction stack. This file
maps OpenCode's config, agents, and plugins onto that stack.

## Instruction mapping

- **Native instructions:** OpenCode loads repo-root `AGENTS.md` by that
  filename. It does not use `CLAUDE.md` as a fallback. `CLAUDE.md` is a symlink
  to `AGENTS.md` for Claude Code; edit only `AGENTS.md`.
- **Extra instructions:** `opencode.jsonc` `instructions` also loads
  `.cursor/skills/README.md`, `REVIEW.md`, and this adapter.
- **Native skill discovery:** OpenCode searches `.opencode/skills/`,
  `.claude/skills/`, and `.agents/skills/`. The last two are relative directory
  links to `.cursor/skills/<name>`. See the
  [discovery guide](../../docs/guides/agent-skill-discovery.md). Both
  compatibility roots point at the same files; `.agents/skills` is registered
  later, so it supplies the loaded skill when an ID collides. Edit skill
  content only under `.cursor/skills/`. `.opencode/skills/rcf-opencode-runtime/`
  describes this overlay and is not a second copy of a canonical skill.
- **Task-specific skills:** pick a skill by task in the router,
  `.cursor/skills/README.md` (the `AGENTS.md` Skill Index lists every skill by
  area), then read the relevant `.cursor/skills/**` Markdown files.
- **File-specific guidance:** when editing file types covered by
  `.cursor/rules/*.mdc`, read the matching rule file as reusable guidance.
  OpenCode does not auto-inject those rules.
- **Permissions and policies:** `opencode.jsonc` `permissions` is an ordered
  list and the last match wins. Agent rules append after the global rules.
  `policies` use `tool.use` and can only tighten an allow or ask into a deny.
  Hard denies include `cci org info` (it creates a scratch org when none is
  live), a bare `cci flow run prepare_rlm_org`, org delete, and a push whose
  ref is `main`, `preview/*`, or `release/*`. `*` is a whole-value wildcard.
- **rcf-guard:** `.opencode/plugins/rcf-guard` is the precise hook for those
  push and `cci org info` stops, asks before an edit to `datasets/**/export.json`
  (AGENTS.md DO NOT 4), and denies `cci task run validate_setup` unless
  `-o auto_fix false` and `-o auto_fix_robot false` are set. Those options
  default to true and change the local toolchain.
- **rcf-tools:** `.opencode/plugins/rcf-tools` registers read-only tools in the
  `rcf` namespace. Each one builds an argument array (no shell), asserts the
  `shell` permission for that exact command, and returns JSON with `exitCode`,
  `ok`, and redacted output. The tools are `rcf_pr_gate`, `rcf_validate_setup`,
  `rcf_org_readiness`, `rcf_query_erd`, `rcf_txn_plan`, and `rcf_harness_report`.
  Readiness runs `sf org display` and, only when that succeeds,
  `cci flow run check_org_readiness`. It never runs `cci org info`. The plan
  tool runs `python -m scripts.txn_data_harness.cli plan` only. The harness
  tool runs `harness.py report --format json` and does not pass
  `--prune-older-than`. `report` still rewrites that run's local files under
  `.harness/runs/<run-id>/`.
- **`/gate`:** `.opencode/commands/gate.md` sends `rcf-reviewer` to `rcf_pr_gate`
  (`python scripts/ai/pr_gate.py --base origin/main`). `MISSING-DEP` is a
  failure, not a skip.
- **Model IDs:** set the root `model` as `provider/model`. That key does not
  keep a `#variant`. An agent file may set `provider/model#variant`. The
  committed `rcf` agent uses `anthropic/claude-sonnet-5-5#high`; replace it
  with a model this OpenCode install has. A config string may use
  `{env:OPENCODE_MODEL}`.
- **Optional MCP:** `mcp.servers.revenue-cloud` ships `disabled`. The gateway
  is not the org's My Domain host. Read the `mcp-integration` skill and
  `scripts/mcp/README.md`. `python scripts/mcp/write_connector_config.py <sf-alias>`
  writes a gitignored `.mcp.json`. Paste the org-pinned gateway URL into the
  server entry and set `disabled` to false only when you mean to connect. Do
  not commit a consumer secret or token.
- **Cross-repo discovery:** use `.claude/skill-manifest.yml` and
  `scripts/ai/skill_manifest.py` when a task needs PMOS or Foundations skill
  resolution.
- **Automated PR reviews:** drive review threads to **zero unresolved** using
  `python scripts/ai/pr_review.py` (`status` / `handle` / `verify`), per
  `AGENTS.md` §"Responding to Automated PR Reviews".

## Authoritative files

1. `AGENTS.md`
2. Relevant `.cursor/skills/**` files
3. Relevant `.cursor/rules/*.mdc` files
4. `.claude/skill-manifest.yml` for cross-repo skill resolution

This adapter is only a routing note; it does not override `AGENTS.md`.
The agents under `.opencode/agents/` and the commands under `.opencode/commands/`
are OpenCode's routing. They do not replace a skill.
