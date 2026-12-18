---
id: TASK-0005
title: >-
  Compare explicit TDD with current and caller-focused guidance on full SDK
  fixes
status: Done
assignee:
  - '@pi'
created_date: '2026-12-18T18:19:00Z'
updated_date: '2026-12-18T19:42:00Z'
labels: []
dependencies: []
type: spike
ordinal: 12000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
JP approved this comparison in TASK-0002 after the evidence review. Earlier workers observed expected failures before changing code but their tests missed wrong caller results. Determine whether the full tdd skill adds enough value to justify requiring it. Recommendations only, no live instruction changes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Isolated, matched full-fix runs cover #2174 and two fresh SDK bugs with frozen briefs, controls and safeguards.
- [x] #2 Independent checks separate implementation correctness from generated-test sensitivity to wrong results and tolerance of equivalent implementations. Execution order, skill use and token counts are backed by run evidence.
- [x] #3 JP has a blind comparison for judging review effort and test maintenance, with implementation and test preferences separable.
- [x] #4 After blind feedback, record preferences and a guidance recommendation with limitations.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Preflight the named-vector, iterator exhaustion and backup/export completion cases on archived SDK bases, upstream production fixes, harmless refactors and wrong results. Freeze briefs, scoring, randomization, controls and instructions.
2. Use fresh GPT-6.3 Astra/high agents for nine fixes and three blind factual reviews. Recover actual test phases, skill reads and usage from retained evidence.
3. Check production against independent controls and replay each test patch against known implementations. Give JP a blind comparison; pause before unblinding.
4. Record preferences and weigh the added workflow against shorter guidance. Do not edit live policy.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Frozen before generation: SHA-256 86bbda5624c22f6b44d9365a3e868f034d355c1ae55edcf42a3b9355006c82f8 of sorted JSON frozen object in tests/test-writing/results/2026-12-18-tdd/run.json. Verified nine pristine archive tree hashes and 29 files per skill catalog. The 48 checks reproduced 20 expected failures and 28 passing controls on PR bases, passed on all three production fixes and refactors, and detected each of five seeded faults. Controls include real SDK sync and async calls with offline transport.

Workflow 3bafb36a-5d4d-4553-9612-48cf77624a8a: all 9 workers and 3 blind reviewers completed. Verified prompts, roles, skill contents, commands, edit histories, patches and token totals against transcripts. All nine workers observed expected red before production edits. Five read tdd, two voluntarily. Five split the work into multiple red-green cycles. No policy changes.

tests/test-writing/results/2026-12-18-tdd/: 144/144 independent checks passed on worker fixes, 39 affected-file cases passed on their own fixes. Replayed 42 test-only combinations; scores reproduced byte for byte. Vector suites all missed a dropped result and failed on a positional RPC; iterator suites caught both defects; one timestamp suite caught the wrong result after parsing, including isolated backup-only and export-only probes. Checked nine anonymous patches, excerpt text, original requests, downloads and notes in Docker Playwright (Chromium 1320 and 320, WebKit 390; actual downloads on desktop). Ruff, LSP diagnostics, links and git diff --check passed.

Blind feedback pn-e2b15b, case 3 tests only, tentative before discussing upstream precedent: "I think personally 3C seems like a more holistic solution. 3A / 3B approach is fine, but it tests the model - which is a) less likely to be wrong, and b) obviously has a lot of blind spots?" JP asked what would be more acceptable or common. No implementation ranking or decision on 3C setup. The merged #2217 used model tests and assertions in existing integration tests. Workers had an offline-only constraint.

Follow-up pn-17e876, after discussing #2217, not a new blind ranking: JP recalls an external contribution with guidance from Dirk. Treat its merge as evidence of one accepted solution, not team-wide convention. JP sees value in extending real integration coverage and cautions that a controlled mock can hide problems. On adding tests: "additional tests should be justified by either a reasonable or more likelihood of bug occurrence, or a somewhat significant or non-trivial consequence if so." Consider frequency and impact separately, accounting for existing coverage. The first paragraph of pi-agent/AGENTS.md#tests already expresses this trade-off. An injected fault demonstrates sensitivity, not its likelihood.

Recorded the tentative timestamp coverage preference and later risk discussion separately in tests/test-writing/results/2026-12-18-tdd/run.json. No ranking for the other cases, production code or mock setup. Verified the two quotes, assignments, per-policy usage totals, frozen design, score and patch hashes. Updated the README and audit reference with the recommendation given to JP.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: @pi
created: 2026-12-18T18:39:00Z

---

Blind review: tests/test-writing/results/2026-12-18-tdd/show-me-sdk-tests.html. Start with timestamps. Which tests would you maintain and which implementation would you keep? Ties, neither and partial rankings welcome. Hold back assignments, per-condition usage and recommendation until JP has replied.

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Keep the existing risk-based testing and regression-first instructions. Leave tdd optional. All nine fixes passed the independent checks and all workers reproduced the regression first. Explicit TDD led to more cycles and 19% more output tokens than current guidance without a consistent improvement in retained tests. One client-level timestamp test caught an additional fault, but that does not establish its likelihood. Two workers loaded tdd voluntarily; removing the skill was not tested.
<!-- SECTION:FINAL_SUMMARY:END -->
