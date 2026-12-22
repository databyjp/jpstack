---
id: TASK-0013
title: Compare edge-to-edge testing guidance on two SDK fixes and file sync
status: Done
assignee:
  - '@pi'
created_date: '2026-12-22T09:56:00Z'
updated_date: '2026-12-22T10:54:00Z'
labels: []
dependencies: []
type: spike
ordinal: 16000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Prior SDK tests sometimes missed wrong results and failed after valid refactors. JP wants to judge whether brief guidance or worked examples improve the tests agents write on ordinary implementation tasks.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Freeze inputs, assignments and scoring before running 18 fresh workers: two per guidance variant and task.
- [x] #2 Replay generated tests against faulty and correct implementations, distinguish real failures from setup problems, and assess what test doubles bypass.
- [x] #3 Provide anonymous test code and evidence for JP to review without changing installed guidance or using weval.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Pin both prior SDK briefs and revisions. Add a small file-sync bug with two valid implementations. Freeze six anonymous labels per task, two per condition, and the scoring controls before dispatch.
2. Give 18 fresh workers the same model, role and isolated offline projects. Change only the local testing guidance. Save their patches and verify the controls independently.
3. Replay each test patch on the original, fix, correct refactor and targeted faults. Review failure causes, dependency choices, and production changes.
4. Present anonymized code and checks separately from the key. Stop for JP to review before any changes to the active guidance.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Before launch: design.json SHA-256 15cc8342a765cf3d32a3597483aa91724938f9ae28b333ddcd4caaccc9c56850. Offline preflight reproduced the nine prior SDK controls, distinguished silent refetches, and verified six sync variants. Both correct builds per task passed. Same fresh worker role, GPT-6.3 Astra/high, three concurrent at most. Conditions are supplements to the same installed guidance, not a skill activation test.

Workflow a198e2ed-f662-40e5-993f-116f685f55c5 completed all 18 workers. Distinct sessions, intended model and full local instruction reads verified. All 18 original defects reproduced on final offline suites. All 192 independent checks passed on worker fixes. Tests alone: 96 combinations across reference, original, alternate and faulty implementations. Captured assertion causes separately from the blind key.

Blind review ready in tests/test-writing/results/2026-12-22-edges/show-me-tests.html, with the mapping in key.md only after review. Repeated the documented replay and matched scores.json exactly. Verified all 18 candidate selections, test/production toggles, score rows and notes via a DOM script. Checked 31 local links and patch hashes. Awaiting JP’s blind feedback; installed instructions untouched.

JP reviewed the SDK comparisons and declined a separate blind file-sync review. No change to active testing guidance was requested.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Compared three sets of testing instructions in 18 fresh sessions. The documented replay reproduced all 96 test/implementation comparisons. Both named-vector suites given worked examples caught the lost result and tolerated the refactor, versus one detection with brief guidance and none with current guidance. All iterator and file-sync suites caught every seeded fault. Two draws per condition and task limit generalisation. Evidence: tests/test-writing/results/2026-12-22-edges/. Installed guidance and weval remain untouched.
<!-- SECTION:FINAL_SUMMARY:END -->
