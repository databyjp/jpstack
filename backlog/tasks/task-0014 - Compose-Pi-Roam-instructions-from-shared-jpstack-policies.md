---
id: TASK-0014
title: Compose Pi Roam instructions from shared jpstack policies
status: Done
assignee:
  - '@ar-woodhouse'
created_date: '2026-12-30T03:36:00Z'
updated_date: '2026-12-30T03:43:00Z'
labels: []
dependencies: []
ordinal: 17000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The standalone Pi Roam AGENTS.md in PR #7 duplicates the workstation rules. Changes to shared instructions should reach Roam through a reviewed update without maintaining a second copy.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Roam selects shared sections and adds its tooling and delegation policy without conflicting workstation rules.
- [x] #2 Preview shows the generated changes without activation. Apply uses the reviewed commit and protects local instructions.
- [x] #3 Tests and documentation cover the Roam workflow and existing Pocket behavior remains intact.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reuse Pocket composition and Git revision validation, and isolate environment-specific rules.
2. Add a Roam manifest, review/apply command and migration instructions.
3. Exercise both profiles with temporary homes and verify the live file is unchanged.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The generated profile uses the same delegation policy as the live configuration: GPT-6.2 Sol handles all implementation by default, including mechanical edits.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Roam now composes instructions from shared Markdown sections and a small Roam-specific policy. Preview compares the fetched profile with the installed file. Apply checks the pinned revision and preserves unmanaged or edited instructions. All 58 Python tests passed. A temporary-home migration also verified refusal to overwrite a manual file, first install after preserving it, and idempotent reapply.
<!-- SECTION:FINAL_SUMMARY:END -->
