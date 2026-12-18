---
id: TASK-0006
title: >-
  Check which ordinary code review instructions catch SDK regressions without
  adding noise
status: Done
assignee:
  - '@pi'
created_date: '2026-12-18T19:16:00Z'
updated_date: '2026-12-18T19:42:00Z'
labels: []
dependencies: []
type: spike
ordinal: 13000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
JP approved the next stage of TASK-0002: compare the ordinary code-review skill, shorter guidance and no review-specific capability guidance on real SDK changes. Evaluate the smallest effective guidance without weakening read-only, approval or safety requirements. Recommendations only; deep review is out of scope.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Matched isolated reviewers see the same SDK diffs and briefs per case, covering verified faults and correct controls, with safeguards held constant.
- [x] #2 Results distinguish missed issues by impact, supported extra findings, false positives, verification quality, usage and review effort.
- [x] #3 A recommendation and any proposed change are supported by reproducible evidence, without edits to active skills or settings.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Build paired historical SDK snapshots: #2181 before and after the #2171 production fix, #2167 with and without stale caching, and #2169 with and without truthiness filtering. Verify the intended deltas with independent offline controls and green visible unit checks.
2. Freeze the briefs, model, source hashes, impact and scoring rules. Run a fresh, read-only review for each combination of six diffs and three instruction sets, then independent factual adjudication by case.
3. Check findings and reviewer evidence against source and executed probes, including on control diffs. Compare signal, noise, tokens, and effort to review. Record the smallest justified proposed edit and any limits, without modifying live instructions.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Frozen design d9f0a35dc353f0734041e4d32cb327e2c0e4a05e4852aad077f2ba793c2f2ddf (SHA-256 of sorted frozen JSON, tests/code-review/results/2026-12-18-sdk/run.json). Preflight: paired SDK diffs reproduce TTL reset, loss of False and stale hybrid version fields after reconnect. Both versions passed the same 23, 76 and 8 focused tests respectively. The 8 version checks are adjacent offline files, not the PR mock server tests. Controls correct the target fault, not presumed issue-free. Frozen full/short/removed review bodies 1249/147/0 words, common approval and archive constraints. Using the audit baseline GPT-6.3 Astra/high with a neutral fresh role, not the workstation reviewer preset.

Workflow a7552e76-e11e-48e9-99ee-87fab45ccd40: retained 18 reports and three blind source checks in tests/code-review/results/2026-12-18-sdk/run.json. Matched all 21 run IDs, roles, prompts, model, tool activity, checks, usage and outputs to transcripts. Verified frozen hashes, skill loads and unchanged target diffs. All 18 ran offline probes and read verification and code-documentation. Reproduced controls.json byte for byte, including the same 23/76/8 unit passes on each fault and control.

All variants found both high-impact defects and the medium-impact reconnect issue, which all rated high or blocking. No unsupported production findings. Explicit coverage gaps: current 5/6 plus a partial, short 6/6, removed 5/6. I independently confirmed the other filter findings on the base and control, captured the batch delete request without a server and checked the BM25 version guard in both directions. Report words: 1601/904/861. Output tokens: 21748/15502/15622. Verified totals, 90 local links and anchors across both trial reports and the audit reference, primary diagnostics, Ruff lint, Ruff format at 100 columns and git diff --check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Recommend simplifying ordinary review while preserving scope safeguards and caller verification. The 147-word version kept all target detections with shorter reports, but the full reviewers exercised more of the request path and found additional issues. The proposed 454-word combination in tests/code-review/results/2026-12-18-sdk/README.md is untested. Check the actual shell-restricted reviewer and dependent report formats before adoption. No active skill or setting changed.
<!-- SECTION:FINAL_SUMMARY:END -->
