---
id: TASK-0007
title: >-
  Trace reviewer skill activation and redundant instructions in the workstation
  workflow
status: Done
assignee:
  - '@pi'
created_date: '2026-12-18T19:57:00Z'
updated_date: '2026-12-18T20:04:00Z'
labels: []
dependencies: []
type: spike
ordinal: 14000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
JP approved checking activation and redundancy in TASK-0002, starting with the workstation reviewer. TASK-0006 isolated the ordinary skill with a shell-capable neutral role, but the installed role has its own instructions and cannot run those checks. Recommendations only.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Identify the actual reviewer model, tools, context and skill content from a fresh workstation handoff, distinguishing configured defaults from observed behavior.
- [x] #2 Determine whether the role, workflow and task load extra copies or impose distinct requirements. Check which consumers rely on them.
- [x] #3 Recommend the smallest justified simplification and a repeatable way to verify it, without modifying active guidance or settings.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Compare the installed reviewer and skill resolution with the tracked settings, workflow, consumers and tests. 2. Use one known SDK working-tree diff in a disposable archive to compare a real reviewer handoff with default selection and a control that removes the extra workflow hints. Inspect transcripts, not self-reports. 3. Record configuration versus observed activation, role conflicts, the smallest safe proposal and a repeatable verification recipe in the audit. Do not change the live stack.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
pi-subagents 0.90.0, workflow 3cac8816-23f1-4858-be34-25023eb558d7. Captured the review call from the installed implement-review.js with a stub worker report, then ran four fresh user-scope reviewers on identical disposable SDK #2181 diffs. Verified the role, model (Sol/xhigh), tools, global AGENTS context, task, skill and diff tool results, reports, usage, unchanged HEAD and diff hashes. No APPEND_SYSTEM sections or general skill catalog. With or without the explicit selection and reminder, A–C got identical preambles and each read the full skill once. D disabled it and did not read it. All four blocked the omitted offset reset based on source. Evidence and repeat instructions: tests/code-review/results/2026-12-18-sdk/{activation.json,README.md}.

Verified defaults, explicit overrides and disabled selection with the installed resolver, including no role skills and an unrelated role skill in memory. All four installed workflow tests passed. Verified the table, baseline hashes, 89 local links and anchors, changed-path diagnostics and git diff --check. No active stack edits.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Keep explicit selection in the workflow: it replaces the default rather than duplicating the skill, and the installer leaves settings alone. The reviewer already imposes a report format and cannot execute checks, so reduce the shared template and retain caller and evidence guidance. Recommend model-neutral wording in the advertised description rather than changing the configured model. One TTL case does not show general selection reliability or validate the proposed shorter skill.
<!-- SECTION:FINAL_SUMMARY:END -->
