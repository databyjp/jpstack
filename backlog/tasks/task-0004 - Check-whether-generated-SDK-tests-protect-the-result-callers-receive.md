---
id: TASK-0004
title: Check whether generated SDK tests protect the result callers receive
status: Done
assignee:
  - '@pi'
created_date: '2026-12-18T15:24:00Z'
updated_date: '2026-12-18T15:38:00Z'
labels: []
dependencies: []
references:
  - tests/implementation/results/2026-12-18-sdk/README.md
  - tests/test-writing/results/2026-12-09-pagination/README.md
  - tests/test-writing/results/2026-12-18-vectors/README.md
  - tests/test-writing/results/2026-12-18-vectors/run.json
  - tests/test-writing/results/2026-12-18-vectors/scores.json
type: spike
ordinal: 11000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In the TASK-0003 blind SDK review all three named-vector suites inspected request metadata. JP wants to validate a test against the intended effect before relying on its result. Try that distinction on real Python client code and compare less or more specific test guidance in isolation. Recommendations only.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A repeatable offline comparison distinguishes the original bug, a second correct implementation and an incorrect returned vector despite a correct request, with independent controls for each.
- [x] #2 Existing SDK suites and fresh matched test-writing samples are evaluated on the same implementations. Record the intended assertions, failures and false positives independently of the patch authors.
- [x] #3 Report what the evidence supports about retaining, replacing or removing the targeted guidance, preserve the owner safeguards and leave active instructions untouched.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Replay the archived test changes from 1A/1B/1C against four source trees for Python client #2174: pre-fix, upstream production fix, equivalent positional RPC invocation, and correct request with the string-selected vector dropped at return. Verify requests, responses and caller results independently with a request-sensitive offline transport.
2. Freeze the task, implementations, scoring and three versions of just the observable-behavior sentence. Give two fresh workers per version the identical fixed SDK snapshot without upstream test changes. Keep other instructions, safeguards, model and tools fixed.
3. Run each test patch independently on each implementation. Check failure reasons, including false alarms from mock call shapes. Have a fresh reviewer inspect the assertions blind.
4. Publish a replayable record, separate factual results from preferences and bring JP a decision without editing active instructions.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Frozen pre-generation design SHA-256 6a6151055c798edc54782641181473d75bf150f251b1ba06515c0389e756cda3. Verified all six SDK trees, upstream production diff, 16 skill hashes and policy inputs. Before/after wrapper preflight passed. Archived suites 1A/B/C pass the fix, detect the original, miss the dropped string result and raise KeyError on a positional call. Independent sync/async controls verify the serialized requests, offline replies and public results. The two hidden changes are not shown to the workers.

Workflow 5837c67c-1d44-46dc-9419-b505dd4675c6 failed role discovery before any generation. Verified unchanged snapshots and supplied the frozen role per working directory. Retry be65e359-04c0-4625-b501-0a2206fb0c8e completed all six workers and the blind reviewer. Verified tasks, GPT-6.3 Astra high, identical worker preambles, exact policy loads, skill reads, before/after test results, outputs and all patch hashes. Replaying all 36 affected-file runs and the sync/async control traces matched scores.json byte for byte. Ruff, primary diagnostics, link checks and git diff --check passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The three earlier named-vector suites missed a wrong result and rejected a correct refactor. All six focused test-writing suites caught both faults and passed both correct implementations, including two with the observable-behavior sentence removed. The new brief explicitly named the desired result, supplied the fix and asked only for tests. Keep the short rule provisionally rather than expanding it. Test deletion under a normal implementation request before changing policy. Evidence and replay in tests/test-writing/results/2026-12-18-vectors/. Active instructions unchanged.
<!-- SECTION:FINAL_SUMMARY:END -->
