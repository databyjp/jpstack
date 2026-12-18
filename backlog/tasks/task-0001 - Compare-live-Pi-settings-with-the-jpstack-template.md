---
id: TASK-0001
title: Compare live Pi settings with the jpstack template
status: Done
assignee:
  - '@pi'
created_date: '2026-12-18T09:43:00Z'
updated_date: '2026-12-18T09:44:00Z'
labels: []
dependencies: []
ordinal: 8000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Manual comparison makes it hard to spot configuration changes among Pi changelog updates.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A read-only command shows nested settings and list differences with live and template clearly labeled.
- [x] #2 The default comparison ignores device and changelog state; --all includes it.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Add a standalone Python script and a README usage note. Run both modes against the existing settings without adding tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Ran both modes against the live settings and template. Inspected the flattened scout tools list. git diff --check passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added a read-only Python comparison command and README usage. The default comparison found no differences. With --all, only changelog state differed.
<!-- SECTION:FINAL_SUMMARY:END -->
