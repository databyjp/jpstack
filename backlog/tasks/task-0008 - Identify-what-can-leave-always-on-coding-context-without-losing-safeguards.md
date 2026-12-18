---
id: TASK-0008
title: Identify what can leave always-on coding context without losing safeguards
status: Done
assignee:
  - '@pi'
created_date: '2026-12-18T20:27:00Z'
updated_date: '2026-12-18T20:31:00Z'
labels: []
dependencies: []
type: spike
ordinal: 15000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
JP agreed to inspect always-on guidance after TASK-0007 showed the fresh reviewer inherits the whole global AGENTS.md but not APPEND_SYSTEM.md. Find the smallest practical reduction for the current stack, separating necessary behavior from duplication and task-specific examples. Recommendations only.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Quantify the applicable instruction text and identify delivery differences among terminal Pi, fresh roles and the Pocket profile.
- [x] #2 Identify what to keep, simplify, move or remove, and check whether the proposed destinations and remaining safeguards reach affected callers.
- [x] #3 Show a scoped proposal and reproducible checks with limitations, without editing active instructions, profiles or skills.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Count the tracked and installed instruction sections. Trace direct Pi, fresh role and Pocket delivery against settings, transcripts and the Pocket generator. 2. Identify true overlaps, dependencies and rules needed before any skill is read. Start with the exact earlier editing proposal and isolate further reductions. 3. Check an in-memory candidate through the real section selector, verify safeguards and scope, and record the proposed diff and limits. No active edits.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Counted global sources at 597357e and compared workstation links, effective role settings, Pi 1.10.0 prompt rendering and prior reviewer transcripts. Rendered reviewer project context matched the saved digest. The workstation addendum lacked the two approved principles (63 words); AGENTS matched. Compared frozen current and simplified texts, then overlaid only the proposed documentation and tooling cuts. Verified section names, changed section boundaries, byte-identical safeguards, 12 size totals and generated Pocket content via sync_pi_pocket.load_profile. Pocket changed only in Editing discipline. Three installer/profile tests, 80 link and anchor checks, path diagnostics and git diff --check passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Recommend the tested 190-word editing reduction first. A separate 114-word documentation and tooling reduction brings tracked global instructions to 1925 from 2229 words without a new skill. The second proposal is structurally verified but not behaviorally tested. Keep authority, environment, test and code style guidance in place. Evidence and proposed text: references/jpstack-audit.md#what-needs-to-load-in-every-session. No live edits or deployment.
<!-- SECTION:FINAL_SUMMARY:END -->
