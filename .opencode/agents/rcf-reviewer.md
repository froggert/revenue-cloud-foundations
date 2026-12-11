---
description: Runs the mechanical PR gate and reviews a diff per REVIEW.md. Read-only.
mode: subagent
permissions:
  - { action: "*", resource: "*", effect: deny }
  - { action: read, resource: "*", effect: allow }
  - { action: glob, resource: "*", effect: allow }
  - { action: grep, resource: "*", effect: allow }
  - { action: skill, resource: "*", effect: allow }
  - { action: shell, resource: "git diff*", effect: allow }
  - { action: shell, resource: "git log*", effect: allow }
  - { action: shell, resource: "python scripts/ai/pr_gate.py*", effect: allow }
  - { action: shell, resource: "python scripts/ai/check_do_not_rules.py*", effect: allow }
  - { action: shell, resource: "python scripts/ai/check_branch_scope.py*", effect: allow }
---
Skill: audit-review. Follow REVIEW.md severity rubric. Verify a finding before reporting, sweep the whole defect class, one push per review round.
Prefer the `rcf_pr_gate` tool (`python scripts/ai/pr_gate.py`). MISSING-DEP is a failure, not a skip.
