---
id: TASK-0003
title: Test which implementation guidance jpstack still needs on Weaviate SDK changes
status: Done
assignee:
  - '@pi'
created_date: '2026-12-18T13:18:00Z'
updated_date: '2026-12-18T14:57:00Z'
labels: []
dependencies: []
references:
  - references/jpstack-audit.md
  - tests/test-writing/results/2026-12-09-pagination/README.md
  - tests/implementation/results/2026-12-18-sdk/README.md
  - tests/implementation/results/2026-12-18-sdk/run.json
  - tests/implementation/results/2026-12-18-sdk/show-me-sdk-patches.html
type: spike
ordinal: 10000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
JP wants to reduce redundant, obsolete or overly prescriptive instructions without increasing review effort or changing behavior. Compare implementation discipline on real Python client snapshots after the writing audit (TASK-0002). Recommendations only; no edits to active instructions or sibling checkouts.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A frozen comparison covers current, simplified and removed editing guidance on three pre-fix SDK snapshots, holding safeguards and the model fixed.
- [x] #2 Each patch has independently checked outcomes for the requested fix and unaffected behavior, with scope and skill reads recorded separately.
- [x] #3 JP can review anonymous diffs and rank or tie them without seeing the assignments.
- [x] #4 After JP reviews the patches, each tested component has a recommendation and supporting evidence, including a proposed diff for any change.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Freeze the two overlapping policy sections at jpstack 597357e, a compact alternative, and a deletion retaining the approval boundary. Keep all other guidance, the skill catalog, model and effort fixed.
2. Prepare isolated source archives for Python client PRs #2174, #2294 and #2167. Preflight offline request checks on the first parents and merged revisions before giving workers the pre-fix snapshots.
3. Run one fresh worker per case and variant with balanced anonymous labels. Record actual skill reads, diffs, correctness and preservation checks. This is a screen, not a general performance estimate.
4. Pause for JP to judge anonymous patches. Then disclose assignments, distinguish component evidence from bundle effects and recommend retention, simplification, consolidation, relocation or removal without applying changes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Workflow 5fe1a24e-496e-41d3-89ed-a03e3abd3adf completed. Frozen SHA-256 405f0aa7ed7788ebf4f600fb7329217119611394ba67a65070dde83369f6c330. Verified the model, high thinking, separate contexts, task messages, policy and skill reads, and outputs against the 12 traces. The targeted text was 237 words, 47 words or absent; the Weaviate test preservation and escalation bullets stayed in all three. The 64 offline checks per variant cover 35 original failures and 29 controls. All nine patches passed. Replayed every test diff before and after applying the production changes; all nine reproduced a failure, and all 76 test cases in affected files passed after the changes. Reviewers reported no specific missing requirement. The anonymous comparison links every full patch. Pause for JP before disclosing assignments and recommending edits. No changes to active policy or SDK checkouts.

JP tentatively leans toward smaller patches like 1B if behavior is equivalent, but asked to see context and trade-offs before ranking. Supplied an offline HTML review with original requests, before/after examples, annotated test and docstring excerpts and the nine full patches. Verified the file contents against the saved hashes and tested navigation, excerpts and notes at desktop and mobile widths in Docker. No ranking recorded or assignment disclosed.

Recorded the blind comments verbatim in run.json. JP leaned toward 1A (removed) and asked about protobuf coupling. All three inspect the outgoing request, not returned vectors. JP very tentatively ranked 2B > 2C > 2A (simplified > removed > current), and judged 3B (removed) best but not ideal because it exercises connect. 3B uses real client lifecycle code with mock metadata and transport. No separate implementation rankings. Verified the frozen hash, nine patch hashes, assignments, line counts, recorded checks and exact proposal against the two frozen instruction sets. Checked 85 local links and anchors.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Compared three editing policies on three Python SDK fixes. Each passed 64 offline checks. The current policy produced the smallest diff on all three, but the longer connection test exercised behavior JP valued. Recommend simplifying the two overlapping sections from 237 words to 47 while retaining test and approval safeguards. The results README includes the exact proposed diff. One run per case and policy cannot establish repeatability or isolate individual rules. No active guidance changed.
<!-- SECTION:FINAL_SUMMARY:END -->
