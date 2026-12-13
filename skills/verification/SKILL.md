---
name: verification
description: Independently check a reported software defect, proposed fix or review finding with a focused reproduction and controls.
---

# Verify a claim

This skill supplies a method, not permission to edit, execute untrusted code, delegate or publish. For `/gh-verify-issue` and `/gh-review-pr`, first read [the GitHub investigation rules](references/github.md).

1. **Define what would settle the claim.** State the input, environment, expected observable result and what would contradict it. Derive expectations independently of the proposed implementation. Check the actual contract, callers and existing tests. For cross-repo Weaviate questions, use `weaviate-context` to find the relevant producer or consumer and pin its version.
2. **Try to reproduce it.** By default, run the smallest safe check through the closest practical interface. Hold inputs, dependencies and environment constant across revisions. Verify which code the runner actually loaded. Use a control that should behave differently if the explanation is right. A test missing on the baseline, an import failure or an unavailable service is not a reproduced bug.
3. **Bound the conclusion.** Distinguish confirmed, contradicted and unresolved claims. Separate observed behavior from the inferred cause. A failed reproduction under different conditions does not refute the report. Say exactly which boundary a mock, serialization check or integration test exercised.

Inspect commands, fixtures and setup hooks before running them. Use disposable state in a permitted sandbox. A separate checkout isolates files, not permissions. Never expose credentials, private files or live services to untrusted code. If safe execution is unavailable, trace the source instead and name the smallest outstanding check.

Report the revision, relevant environment, command or minimal input, expected versus observed result and decisive `file:line` citations. Distinguish your executions from source analysis, CI and other people's reports. Record evidence before removing only the temporary resources you created.
