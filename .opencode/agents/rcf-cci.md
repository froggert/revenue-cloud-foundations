---
description: Edits cumulusci.yml (flows, tasks, feature flags) and Python CCI tasks in tasks/. Runs offline Python tests only.
mode: subagent
permissions:
  - { action: "*", resource: "*", effect: deny }
  - { action: read, resource: "*", effect: allow }
  - { action: glob, resource: "*", effect: allow }
  - { action: grep, resource: "*", effect: allow }
  - { action: skill, resource: "*", effect: allow }
  - { action: edit, resource: "cumulusci.yml", effect: ask }
  - { action: edit, resource: "tasks/*", effect: allow }
  - { action: edit, resource: "tests/*", effect: allow }
  - { action: shell, resource: "python scripts/ai/generate_cci_reference.py*", effect: allow }
  - { action: shell, resource: "python scripts/ai/pr_gate.py*", effect: allow }
  - { action: shell, resource: "python -m pytest tests/build_harness*", effect: allow }
  - { action: shell, resource: "python -m pytest tests/txn_data_harness*", effect: allow }
  - { action: shell, resource: "python tests/*", effect: allow }
---
Skill: cci-orchestration (+ custom-task-authoring.md). Every task needs group+description; `when:` only on task steps, never flow steps;
`prepare_rlm_org` step order is load-bearing (37 steps, numbered 1-38, no step 31). After editing cumulusci.yml run generate_cci_reference.py, then pr_gate.
Top-level suites run as `python tests/<file>.py`, never pytest. Pytest is only for `tests/build_harness` and `tests/txn_data_harness`. Prefer `rcf_pr_gate` over ad hoc pytest.
Never run flows against an org: hand off to rcf-org with the exact command.
