---
description: Explain a GitHub PR, get a fresh review and independently verify the change against its baseline.
argument-hint: "<pr-number-or-url> [focus]"
---

PR: $1
Focus: ${@:2}

Read the `verification` skill and its `references/github.md` first. This command authorizes read-only investigation, disposable experiments and one fresh `reviewer`. Do not apply fixes, submit a review or merge.

1. Establish intent from the PR, linked issues, discussion and project contract. Check for overlapping changes. Resolve the current target branch tip (`base`) separately from the PR head (`head`) and compute their merge base. Pin all three SHAs. Review `git diff <base>...<head>` and `git log <base>..<head> --oneline`, not local edits or a synthetic merge. Identify which functional tests actually ran, on which revision, and what failed, was skipped or is still pending.
2. Prepare the exact diff, log, readable source snapshots and relevant evidence for the reviewer. Stop on an unresolved ref, mismatched snapshot or empty diff. Use the pinned evidence and requested focus to prepare the user's explanation. Read and follow only the "Explanation" section of `~/.pi/agent/prompts/gh-explain-pr.md`.
3. Dispatch the fresh reviewer as described in the GitHub reference. Ask it to load `code-review`, inspect the diff and tests independently, trace affected callers and sibling paths, and identify the key assumption and the smallest check that could disprove it. Supply the focus and facts, not your explanation or verdict. Present the explanation in chat as you return control after dispatch, without waiting for the reviewer.
4. Independently test the central claim. For a fix, run the same regression case on the merge base and head, using the PR's new test on both when applicable. Look for the expected failure before the change and a pass afterwards. Run relevant existing tests and probe consequential gaps. If the target branch has advanced, distinguish compatibility with its current tip from the submitted diff.
5. Check the reviewer's findings against the pinned source and experiment results. Separate pre-existing problems from regressions. Recheck the PR head before reporting. If it moved, mark the review stale rather than transferring the verdict.

Lead the final review with a maintainer recommendation and blockers. Give the compared SHAs, CI coverage, independent results, and separate Spec, Behavior and Standards findings per `code-review`. Cite the trigger and consequence for each finding. Keep unverified risks and process requirements distinct from code defects. A clean review is not approval.
