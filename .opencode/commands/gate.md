---
description: Run the mechanical PR gate against origin/main and summarise
agent: rcf-reviewer
subagent: true
---
Use the `rcf_pr_gate` tool with mode diff and base origin/main (the same command as `python scripts/ai/pr_gate.py --base origin/main`). Report every check's status. MISSING-DEP is a failure, not a skip. $ARGUMENTS
