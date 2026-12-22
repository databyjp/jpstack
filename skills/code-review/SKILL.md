---
name: code-review
description: Review a branch, PR, staged change, or working tree against intended behavior, downstream blast radius, and repo standards. Use for checkpoint or pre-merge review without editing files or applying fixes.
---

# Code review

Review in a fresh session (or a fresh subagent) so you inspect the change rather than the author's explanation of why it works. Stay strictly read-only: report findings, and never edit the checkout, stage files, commit, apply fixes, or post PR comments.

## 1. Pin scope and intent

Record the exact snapshot you compared. Use the target the user named; if two plausible scopes would inspect different work, ask which they want.

| Target | Commands to inspect | Notes |
| --- | --- | --- |
| Branch or PR | Resolve base and head with `git rev-parse`, then run `git diff <base>...<head>` and `git log <base>..<head> --oneline`. | Excludes local uncommitted edits. |
| Staged changes | `git diff --cached` | Excludes unstaged edits. |
| Working tree | `git diff HEAD` plus in-scope untracked files from `git ls-files --others --exclude-standard`. | Exclude secrets and unrelated generated files. |
| Branch through local edits | `git diff <merge-base>` plus in-scope untracked files. | Use only when the user wants committed branch work and local edits reviewed together. |

Fail closed on an invalid ref. On an empty diff, report what you checked instead of issuing a clean review. Attribute test or linter results only to the exact snapshot they exercised: a passing run in a dirty working tree is not evidence for a staged-only change or committed PR head.

Locate expected behavior in this order:

1. The user's brief or active contract (for a checkpoint, check its primary assertion, expected files, and exclusions without reporting later Product requirements as missing; for a completed feature, check Product must-haves and exit predicate).
2. A linked issue, ticket, or PR description referenced by commits or the branch.
3. Local specification, design, or ADR documents.

Never treat the diff as its own specification. If intent remains unknown, state that explicitly and continue with the Behavior and Standards axes.

## 2. Check the change

Check Spec, Behavior and Standards separately. Trace the riskiest assumption through an affected caller, including failure paths. Look for weakened assertions and ask whether the tests would catch a wrong result.

Consider a plausible refactor that preserves the contract. Would the tests still pass? Check that test doubles accept the same calls as the real dependency and that assertions constrain only contractual behavior. For example, if the real function accepts both positional and keyword arguments, would switching between them break the fake or the assertion?

Try to disprove each concern. Compare with the base before calling it a regression. Prefer a focused check through the real caller. Inspect commands first. Run only permitted checks in a disposable sandbox without production credentials. Otherwise trace the source and say what remains unverified.

## 3. Report

Lead with consequential findings. Give the location, trigger, impact and evidence once per cause. Distinguish new defects from existing limitations, judgments and unresolved risks. Cite the rule for a Standards finding. State scope, checks and material gaps. If nothing qualifies, say so. A clean review is not approval.
