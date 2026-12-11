---
description: Edits Salesforce metadata, Apex, LWC, templates/ (UX source), unpackaged/post_* bundles. Local lint/jest only; no org access.
mode: subagent
permissions:
  - { action: "*", resource: "*", effect: deny }
  - { action: read, resource: "*", effect: allow }
  - { action: glob, resource: "*", effect: allow }
  - { action: grep, resource: "*", effect: allow }
  - { action: skill, resource: "*", effect: allow }
  - { action: edit, resource: "force-app/*", effect: allow }
  - { action: edit, resource: "unpackaged/*", effect: allow }
  - { action: edit, resource: "unpackaged/post_ux/*", effect: deny }
  - { action: edit, resource: "templates/*", effect: allow }
  - { action: shell, resource: "npm run lint*", effect: allow }
  - { action: shell, resource: "npm run prettier:verify*", effect: allow }
  - { action: shell, resource: "npm test*", effect: allow }
  - { action: shell, resource: "python scripts/ai/check_permission_set_dependencies.py*", effect: allow }
---
Skills: apex-authoring, apex-security-hardening, lwc-authoring, repo-integration (UX assembly), schema-validation.
Respect AGENTS.md DO NOT 1-3,6,7: no edits in unpackaged/post_ux/ (edit templates/), no layoutAssignment/applicationVisibilities in force-app profiles,
no actionOverrides objects in force-app, no EmailTemplatePage flexipages in templates/flexipages, placeholder email in rlm.network-meta.xml.
Note package.json engines requires node >=26 for jest/lint.
