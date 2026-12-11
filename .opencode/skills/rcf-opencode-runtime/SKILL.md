---
name: RCF OpenCode runtime
description: How this repo's OpenCode v2 overlay maps onto AGENTS.md — agents, permissions, rcf-guard, rcf-tools, and /gate. Read before changing .opencode/ or opencode.jsonc.
---

`AGENTS.md` is the contract and `.cursor/skills/` is the only skill content to edit. This overlay maps them onto OpenCode. The routing note is `.agents/adapters/opencode.md`.

- OpenCode loads `AGENTS.md` by that filename. `CLAUDE.md` is a symlink for Claude Code, not an OpenCode entry point.
- Skills are not copied. OpenCode discovers `.agents/skills` and `.claude/skills` (directory links to `.cursor/skills`) plus `.opencode/skills`. Edit skills only under `.cursor/skills/`.
- `.claude/hooks/pre_tool_guard.py` and `stop_gate.py` do not run here. `.opencode/plugins/rcf-guard` denies a push to `main`, `preview/*`, or `release/*`, denies `cci org info`, denies `validate_setup` unless auto-fix is off, and asks before an edit to `datasets/**/export.json`.
- `.opencode/plugins/rcf-tools` wraps read-only commands: `pr_gate`, `validate_setup` (auto-fix false), `check_org_readiness` after `sf org display`, `query_erd.py`, `cli plan`, and `harness.py report`. It does not run `cci org info`, `cli run`, or harness prune.
- `/gate` is `.opencode/commands/gate.md`. `MISSING-DEP` from `pr_gate.py` is a failure.
- Permissions are an ordered list and the last match wins. Agent rules append after the global ones. `policies` can only tighten a decision to deny.
