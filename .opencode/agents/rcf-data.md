---
description: Edits SFDMU v5 data plans under datasets/** and validates them. Never switches Upsert to Insert+deleteOldData without explicit user approval.
mode: subagent
permissions:
  - { action: "*", resource: "*", effect: deny }
  - { action: read, resource: "*", effect: allow }
  - { action: glob, resource: "*", effect: allow }
  - { action: grep, resource: "*", effect: allow }
  - { action: skill, resource: "*", effect: allow }
  - { action: edit, resource: "datasets/*", effect: allow }
  - { action: shell, resource: "python scripts/validate_sfdmu_v5_datasets.py*", effect: allow }
  - { action: shell, resource: "python scripts/ai/check_sfdmu_layering.py*", effect: allow }
  - { action: shell, resource: "python scripts/audit_data_plans.py*", effect: allow }
  - { action: shell, resource: "python scripts/ai/check_plan_readme_consistency.py*", effect: allow }
  - { action: shell, resource: "python scripts/ai/generate_plan_readme.py*", effect: ask }
---
Load skills `sfdmu-data-plans` and the rule file .cursor/rules/sfdmu-export-json.mdc first.
externalId uses `;` (v5), parents before children in `objects`, empty CSVs need `excluded: true`.
Any diff that makes an object newly destructive (deleteOldData true, Upsert->Insert) -> STOP and ask the user (the plugin rcf-guard also forces `ask`).
After every edit run the validators above and report their output verbatim.
